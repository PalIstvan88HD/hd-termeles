// MEO-tételek és karbantartási bejelentések tárolása külön D1-táblában (soronként, a munkaterület-állapottól függetlenül).
import { env } from 'cloudflare:workers';
import { applyAction, type FieldAction, type FieldItem, type FieldKind } from './field';

let setup: Promise<unknown> | undefined;
function ensure() {
  return (setup ??= env
    .DB!.batch([
      env.DB!.prepare(
        `CREATE TABLE IF NOT EXISTS field_items (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL, no INTEGER NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT NOT NULL,
          open INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL)`,
      ),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS field_items_kind ON field_items(kind, open, created_at)'),
    ])
    .catch(e => {
      setup = undefined;
      throw e;
    }));
}
type Row = {
  id: string;
  kind: FieldKind;
  no: number;
  created_at: string;
  updated_at: string;
  created_by: string;
  data: string;
};
const toItem = (r: Row): FieldItem => ({
  id: r.id,
  kind: r.kind,
  no: r.no,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  by: r.created_by,
  data: JSON.parse(r.data),
});
/** Nyitott-e (a listák és a statisztika ezen szűr). */
export const isOpen = (i: Pick<FieldItem, 'kind' | 'data'>) =>
  i.kind === 'quality'
    ? (i.data as { status: string }).status !== 'done'
    : !['done', 'rejected'].includes((i.data as { status: string }).status);

/** Lista: minden nyitott tétel + a lezártak a megadott naptól. */
export async function listFieldItems(kind: FieldKind, closedSince: string): Promise<FieldItem[]> {
  await ensure();
  const r = await env
    .DB!.prepare(
      'SELECT * FROM field_items WHERE kind=? AND (open=1 OR created_at>=?) ORDER BY created_at DESC LIMIT 3000',
    )
    .bind(kind, closedSince)
    .all<Row>();
  return r.results.map(toItem);
}
export async function getFieldItem(id: string): Promise<FieldItem | null> {
  await ensure();
  const r = await env.DB!.prepare('SELECT * FROM field_items WHERE id=?').bind(id).first<Row>();
  return r ? toItem(r) : null;
}
/** Új tétel. A telefon saját azonosítót küld (clientId): ha a kapcsolat megszakadt és újraküldi, nem lesz kétszer. */
export async function createFieldItem(
  kind: FieldKind,
  data: object,
  by: string,
  clientId?: string,
): Promise<FieldItem> {
  await ensure();
  if (clientId) {
    const existing = await getFieldItem(clientId);
    if (existing) return existing;
  }
  const id = clientId ?? crypto.randomUUID(),
    at = new Date().toISOString();
  const item = { id, kind, createdAt: at, updatedAt: at, by, data } as FieldItem;
  await env
    .DB!.prepare(
      `INSERT INTO field_items(id,kind,no,created_at,updated_at,created_by,open,data)
       SELECT ?,?,COALESCE(MAX(no),0)+1,?,?,?,?,? FROM field_items WHERE kind=?`,
    )
    .bind(id, kind, at, at, by, isOpen(item) ? 1 : 0, JSON.stringify(data), kind)
    .run();
  return (await getFieldItem(id))!;
}
/** Művelet egy tételen; párhuzamos módosításnál (más is írt közben) újraolvas és újra alkalmazza. */
export async function actOnFieldItem(id: string, action: FieldAction, by: string, opId?: string): Promise<FieldItem> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const item = await getFieldItem(id);
    if (!item) throw Object.assign(Error('A tétel nem található.'), { status: 404 });
    // ugyanaz a (telefonról újraküldött) művelet csak egyszer hajtódik végre
    const ops = (item.data as { ops?: string[] }).ops ?? [];
    if (opId && ops.includes(opId)) return item;
    const at = new Date().toISOString();
    const data = {
      ...applyAction(item.kind, item.data, action, by, at),
      ...(opId ? { ops: [...ops, opId].slice(-100) } : {}),
    };
    const next = { ...item, data, updatedAt: at };
    const r = await env
      .DB!.prepare('UPDATE field_items SET data=?, updated_at=?, open=? WHERE id=? AND updated_at=?')
      .bind(JSON.stringify(data), at, isOpen(next) ? 1 : 0, id, item.updatedAt)
      .run();
    if (r.meta.changes) return next;
  }
  throw Error('A tételt közben többen módosították. Próbáld újra.');
}
/** Tétel végleges törlése. */
export async function deleteFieldItem(id: string) {
  await ensure();
  await env.DB!.prepare('DELETE FROM field_items WHERE id=?').bind(id).run();
}
/** A legnagyobb sorrendszám (új bejelentés a sor végére kerül). */
export async function maxRank(): Promise<number> {
  await ensure();
  const r = await env
    .DB!.prepare(
      "SELECT MAX(CAST(json_extract(data,'$.rank') AS INTEGER)) AS m FROM field_items WHERE kind='maintenance'",
    )
    .first<{ m: number | null }>();
  return r?.m ?? 0;
}
/** Egy fotókulcs valamelyik tételhez tartozik-e (a fotó csak így tölthető le). */
export async function photoInUse(key: string): Promise<boolean> {
  // a tételhez rendelt fotó nem kerül át másikhoz, ezért a találat megjegyezhető: a TV és a listák fotói
  // így nem indítanak újra és újra teljes táblakeresést
  if (usedPhotos.has(key)) return true;
  await ensure();
  const r = await env
    .DB!.prepare('SELECT 1 AS x FROM field_items WHERE instr(data, ?) > 0 LIMIT 1')
    .bind('"' + key + '"')
    .first();
  if (r) {
    if (usedPhotos.size > 20000) usedPhotos.clear();
    usedPhotos.add(key);
  }
  return !!r;
}
const usedPhotos = new Set<string>();

/** Automatikusan létrehozott (forrással jelölt) karbantartási tételek, pl. „plan:” = öntéstervi szerszámcsere. */
export async function sourcedItems(prefix: string): Promise<FieldItem[]> {
  await ensure();
  const r = await env
    .DB!.prepare("SELECT * FROM field_items WHERE kind='maintenance' AND json_extract(data,'$.source') LIKE ?")
    .bind(prefix + '%')
    .all<Row>();
  return r.results.map(toItem);
}
/** Egy tétel adatainak módosítása (párhuzamos írásnál újraolvas). A `f` null-t ad, ha nincs teendő. */
export async function patchFieldItem(
  id: string,
  f: (item: FieldItem) => FieldItem['data'] | null,
): Promise<FieldItem | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const item = await getFieldItem(id);
    if (!item) return null;
    const data = f(item);
    if (!data) return item;
    const at = new Date().toISOString();
    const next = { ...item, data, updatedAt: at };
    const r = await env
      .DB!.prepare('UPDATE field_items SET data=?, updated_at=?, open=? WHERE id=? AND updated_at=?')
      .bind(JSON.stringify(data), at, isOpen(next) ? 1 : 0, id, item.updatedAt)
      .run();
    if (r.meta.changes) return next;
  }
  throw Error('A tételt közben többen módosították.');
}

/** MEO-tétel egyedi azonosító szerint (minden időszakból): ugyanaz a termék nem rögzíthető kétszer. */
export async function qualityBySerial(serial: string): Promise<FieldItem | null> {
  await ensure();
  const r = await env
    .DB!.prepare("SELECT * FROM field_items WHERE kind='quality' AND json_extract(data,'$.serial')=? LIMIT 1")
    .bind(serial)
    .first<Row>();
  return r ? toItem(r) : null;
}
/** Keresés az összes MEO-tétel között (egyedi azonosító, cikkszám, terméknév, megjegyzés), időkorlát nélkül. */
export async function searchQuality(q: string, limit = 200): Promise<FieldItem[]> {
  await ensure();
  const r = await env
    .DB!.prepare(
      "SELECT * FROM field_items WHERE kind='quality' AND instr(upper(data), upper(?)) > 0 ORDER BY created_at DESC LIMIT ?",
    )
    .bind(q, limit)
    .all<Row>();
  return r.results.map(toItem);
}
