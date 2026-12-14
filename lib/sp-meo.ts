// MEO-adatok a SharePointból (Microsoft Graph, csak olvasás). Összekötés eszközkóddal: a felhasználó a Microsoft oldalán
// lép be (a jelszó nem jut el ide), a szerver a frissítő tokent tárolja. A Microsoft saját nyilvános kliensét
// (Microsoft Graph Command Line Tools) használjuk, így nem kell külön alkalmazás-regisztráció.
// Frissítés: olvasáskor, ha az utolsó óta több mint SYNC_MS telt el, csak a változásokat kérjük le (delta).
import { env } from 'cloudflare:workers';
import { afterworkItem, jsaItem, type AfterworkRow, type SpProducts, type SpRow } from './sp-meo-map';
import type { FieldItem, QualityCheck } from './field';

const CLIENT = '14d82eec-204b-4c2f-b7e8-296a70dab67e';
const AUTH = 'https://login.microsoftonline.com/organizations/oauth2/v2.0';
const SCOPE = 'https://graph.microsoft.com/Sites.Read.All offline_access';
const SITE = 'hdrotatechhukft.sharepoint.com:/sites/Minsgirnyts-Dabas';
const GRAPH = 'https://graph.microsoft.com/v1.0';
export const SYNC_MS = 20_000;
// a termék-keresőlista a JavSelAzonosito „TermekPontosNeve” keresőoszlopából (Title = cikkszám, field_0 = megnevezés)
const LISTS = { jsa: 'JavSelAzonosito', uto: 'UtomunkaEsJavitas', prod: 'felkesz-kesz termeknev es cikkszam' } as const;
type ListKey = keyof typeof LISTS;
// csak ezek a mezők kerülnek tárolásra
const KEEP: Record<ListKey, string[]> = {
  jsa: [
    'TermekPontosNeveText',
    'TermekPontosNeveLookupId',
    'Azonosito',
    'JSA_Sorszam',
    'JSA_Azonosito',
    'IsCounter',
    'Eredmeny',
    'SelejtSuly',
    'JavitasIdeje',
    'megjegyzes',
    'JavitasSikerult',
    'JavitasNEMsikerult',
    'HibaTipusa',
    'Korrekcio',
    'Modified',
  ],
  uto: [
    'Title',
    'TermekPontosNeveLookupId',
    'UtomunkaVagyJavitas',
    'MunkaIdeje',
    'MegrendelesSzama',
    'Eredmeny',
    'Azonosito',
    'megjegyzes',
  ],
  prod: ['Title', 'field_0'],
};

let setup: Promise<unknown> | undefined;
function ensure() {
  return (setup ??= env
    .DB!.batch([
      env.DB!.prepare('CREATE TABLE IF NOT EXISTS sp_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
      env.DB!.prepare(
        'CREATE TABLE IF NOT EXISTS sp_items (list TEXT NOT NULL, id TEXT NOT NULL, created TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (list, id))',
      ),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS sp_items_created ON sp_items(list, created)'),
    ])
    .catch(e => {
      setup = undefined;
      throw e;
    }));
}
async function getMeta(key: string) {
  await ensure();
  return (
    (await env.DB!.prepare('SELECT value FROM sp_meta WHERE key=?').bind(key).first<{ value: string }>())?.value ?? ''
  );
}
const metaStmt = (key: string, value: string) =>
  env
    .DB!.prepare('INSERT INTO sp_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .bind(key, value);
async function setMeta(values: Record<string, string>) {
  await ensure();
  await env.DB!.batch(Object.entries(values).map(([k, v]) => metaStmt(k, v)));
}

const post = async (path: string, body: Record<string, string>) =>
  (await (
    await fetch(AUTH + path, { method: 'POST', body: new URLSearchParams(body), signal: AbortSignal.timeout(30_000) })
  ).json()) as Record<string, string | number>;

// ---------------- összekötés ----------------
export async function connectStart() {
  const r = await post('/devicecode', { client_id: CLIENT, scope: SCOPE });
  if (!r.user_code)
    throw Error('A Microsoft nem adott kódot: ' + (r.error_description || r.error || 'ismeretlen hiba'));
  await setMeta({ device: JSON.stringify({ code: r.device_code, until: Date.now() + Number(r.expires_in) * 1000 }) });
  return { code: String(r.user_code), url: String(r.verification_uri), expiresIn: Number(r.expires_in) };
}
/** Bejelentkezett-e már a felhasználó a kóddal; siker esetén a token tárolva és az első letöltés elindul. */
export async function connectPoll(by: string): Promise<'pending' | 'done' | 'expired'> {
  const d = JSON.parse((await getMeta('device')) || 'null') as { code: string; until: number } | null;
  if (!d || d.until < Date.now()) return 'expired';
  const r = await post('/token', {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    client_id: CLIENT,
    device_code: d.code,
  });
  if (r.error === 'authorization_pending' || r.error === 'slow_down') return 'pending';
  if (!r.refresh_token)
    throw Error('Az összekötés nem sikerült: ' + String(r.error_description || r.error).split('\r')[0]);
  token = { value: String(r.access_token), until: Date.now() + (Number(r.expires_in) - 120) * 1000 };
  await setMeta({
    refresh: String(r.refresh_token),
    device: '',
    connectedBy: by,
    connectedAt: new Date().toISOString(),
    error: '',
  });
  return 'done';
}
export async function disconnect() {
  token = null;
  await setMeta({ refresh: '', connectedBy: '', error: '' });
}

// ---------------- Graph ----------------
let token: { value: string; until: number } | null = null;
async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  const refresh = await getMeta('refresh');
  if (!refresh) throw Error('A SharePoint nincs összekötve.');
  const r = await post('/token', {
    grant_type: 'refresh_token',
    client_id: CLIENT,
    refresh_token: refresh,
    scope: SCOPE,
  });
  if (!r.access_token) {
    if (r.error === 'invalid_grant') await setMeta({ refresh: '' });
    throw Error('A SharePoint-belépés lejárt vagy visszavonták, újra össze kell kötni. (' + String(r.error) + ')');
  }
  token = { value: String(r.access_token), until: Date.now() + (Number(r.expires_in) - 120) * 1000 };
  if (r.refresh_token && r.refresh_token !== refresh) await setMeta({ refresh: String(r.refresh_token) });
  return token.value;
}
async function graph<T>(url: string): Promise<T> {
  const r = await fetch(url.startsWith('https://') ? url : GRAPH + url, {
    headers: { Authorization: 'Bearer ' + (await accessToken()) },
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await r.json()) as T & { error?: { code: string; message: string } };
  if (!r.ok)
    throw Object.assign(Error('SharePoint ' + r.status + ': ' + (j.error?.message ?? '')), { status: r.status });
  return j;
}
type GraphItem = {
  id: string;
  createdDateTime?: string;
  createdBy?: { user?: { displayName?: string } };
  fields?: Record<string, unknown>;
  deleted?: unknown;
};
type DeltaPage = { value: GraphItem[]; '@odata.nextLink'?: string; '@odata.deltaLink'?: string };

async function listId(site: string, key: ListKey) {
  const cached = await getMeta('list:' + key);
  if (cached) return cached;
  const all = await graph<{ value: { id: string; name: string; displayName: string }[] }>(
    `/sites/${site}/lists?$select=id,name,displayName&$top=200`,
  );
  const l = all.value.find(x => x.displayName === LISTS[key] || x.name === LISTS[key]);
  if (!l) throw Error('Nem található a SharePoint-lista: ' + LISTS[key]);
  await setMeta({ ['list:' + key]: l.id });
  return l.id;
}
const upsert = (key: ListKey, it: GraphItem, fields: Record<string, unknown>) => {
  const f = Object.fromEntries(
    KEEP[key].filter(k => fields[k] !== undefined && fields[k] !== null).map(k => [k, fields[k]]),
  );
  const created = it.createdDateTime ?? String(fields.Created ?? '');
  return env
    .DB!.prepare(
      'INSERT INTO sp_items (list, id, created, data) VALUES (?, ?, ?, ?) ON CONFLICT(list, id) DO UPDATE SET created=excluded.created, data=excluded.data',
    )
    .bind(key, it.id, created, JSON.stringify({ by: it.createdBy?.user?.displayName ?? '', f }));
};
const writeAll = async (stmts: D1PreparedStatement[]) => {
  for (let i = 0; i < stmts.length; i += 200) await env.DB!.batch(stmts.slice(i, i + 200));
};
/**
 * Első betöltés (vagy lejárt delta után): a változáskövetés kezdőpontja (token=latest) előbb, aztán a teljes lista
 * lapozva a mezőkkel; a delta-lapok mezők nélkül jönnek, ezért tételenkénti lekérés nélkül csak így gyors.
 */
async function fullLoad(site: string, id: string, key: ListKey) {
  const base = `/sites/${site}/lists/${id}/items`;
  const latest = (await graph<DeltaPage>(base + '/delta?token=latest'))['@odata.deltaLink'];
  if (!latest) throw Error('A SharePoint nem adott változáskövetési hivatkozást.');
  await env.DB!.prepare('DELETE FROM sp_items WHERE list=?').bind(key).run();
  let url: string | undefined = `${base}?$expand=fields($select=${[...KEEP[key], 'Created'].join(',')})&$top=999`;
  while (url) {
    const page: DeltaPage = await graph<DeltaPage>(url);
    await writeAll(page.value.map(it => upsert(key, it, it.fields ?? {})));
    url = page['@odata.nextLink'];
  }
  await setMeta({ ['delta:' + key]: latest });
}
async function syncList(site: string, key: ListKey) {
  const id = await listId(site, key);
  let url = await getMeta('delta:' + key);
  if (!url) return fullLoad(site, id, key);
  for (;;) {
    let page: DeltaPage;
    try {
      page = await graph<DeltaPage>(url);
    } catch (e) {
      // lejárt delta-hivatkozás (410): teljes újraolvasás
      if ((e as { status?: number }).status !== 410) throw e;
      return fullLoad(site, id, key);
    }
    const stmts: D1PreparedStatement[] = [];
    for (const it of page.value) {
      if (it.deleted) {
        stmts.push(env.DB!.prepare('DELETE FROM sp_items WHERE list=? AND id=?').bind(key, it.id));
        continue;
      }
      // változás után csak néhány tétel: ezeket egyenként kérjük le a mezőkkel
      const full = it.fields ? it : await graph<GraphItem>(`/sites/${site}/lists/${id}/items/${it.id}?$expand=fields`);
      stmts.push(upsert(key, { ...it, ...full }, full.fields ?? {}));
    }
    const next = page['@odata.nextLink'],
      done = page['@odata.deltaLink'];
    stmts.push(metaStmt('delta:' + key, (next ?? done)!));
    await writeAll(stmts);
    if (!next) return;
    url = next;
  }
}

let running: { job: Promise<void>; at: number } | null = null;
/**
 * Változások lekérése mindhárom listából (egyszerre egy fut). A kérés végén félbehagyott (befagyott) futást
 * 3 perc után eldobjuk, különben minden további frissítés arra várna.
 */
export function syncNow() {
  if (running && Date.now() - running.at < 180_000) return running.job;
  const me = { at: Date.now(), job: Promise.resolve() };
  me.job = (async () => {
    try {
      const site = (await getMeta('site')) || (await graph<{ id: string }>(`/sites/${SITE}?$select=id`)).id;
      await setMeta({ site });
      for (const key of ['prod', 'jsa', 'uto'] as const) {
        await setMeta({ progress: key + ' ' + new Date().toISOString() });
        await syncList(site, key);
      }
      products = null;
      await setMeta({ synced: new Date().toISOString(), error: '' });
    } catch (e) {
      await setMeta({ error: (e as Error).message, tried: new Date().toISOString() }).catch(() => {});
      throw e;
    } finally {
      if (running === me) running = null;
    }
  })();
  running = me;
  return me.job;
}
/**
 * Ha összekötve és régi az adat: frissítés, a kérés kivárja (a kérés után félbehagyott háttérmunka befagyhat).
 * Az első teljes letöltés ~30 mp, utána a változások lekérése tized másodpercek.
 */
export async function freshen() {
  const [refresh, synced, tried] = await Promise.all([getMeta('refresh'), getMeta('synced'), getMeta('tried')]);
  const last = Math.max(Date.parse(synced) || 0, Date.parse(tried) || 0);
  if (!refresh || Date.now() - last < SYNC_MS) return;
  await syncNow().catch(() => {});
}

export async function spStatus() {
  const [refresh, connectedBy, connectedAt, synced, error, progress] = await Promise.all(
    ['refresh', 'connectedBy', 'connectedAt', 'synced', 'error', 'progress'].map(getMeta),
  );
  const counts = await env
    .DB!.prepare('SELECT list, COUNT(*) AS n FROM sp_items GROUP BY list')
    .all<{ list: string; n: number }>();
  return {
    connected: !!refresh,
    connectedBy,
    connectedAt,
    synced,
    error,
    progress,
    counts: Object.fromEntries(counts.results.map(r => [r.list, r.n])),
  };
}

// ---------------- olvasás ----------------
let products: SpProducts | null = null;
async function productMap() {
  if (products) return products;
  const rows = await env
    .DB!.prepare("SELECT id, data FROM sp_items WHERE list='prod'")
    .all<{ id: string; data: string }>();
  products = new Map(
    rows.results.map(r => {
      const f = (JSON.parse(r.data) as { f: Record<string, string> }).f;
      return [r.id, { sku: String(f.Title ?? '').trim(), name: String(f.field_0 ?? '').trim() }];
    }),
  );
  return products;
}
async function rows(list: 'jsa' | 'uto', since: string): Promise<SpRow[]> {
  await ensure();
  const r = await env
    .DB!.prepare('SELECT id, created, data FROM sp_items WHERE list=? AND created>=? ORDER BY created DESC')
    .bind(list, since)
    .all<{ id: string; created: string; data: string }>();
  return r.results.map(x => ({
    id: x.id,
    created: x.created,
    ...(JSON.parse(x.data) as { by: string; f: Record<string, unknown> }),
  }));
}
/** MEO-tételek (JavSelAzonosito) `since` (ISO) óta, a legfrissebb elöl. */
export async function spQuality(since: string): Promise<FieldItem<QualityCheck>[]> {
  const p = await productMap();
  return (await rows('jsa', since)).map(r => jsaItem(r, p)).filter(x => x !== null);
}
/** Utómunka-tételek (UtomunkaEsJavitas) `since` (ISO) óta. */
export async function spAfterwork(since: string): Promise<AfterworkRow[]> {
  const p = await productMap();
  return (await rows('uto', since)).map(r => afterworkItem(r, p));
}
