// Műszakvezetői rekordok és a PDA-csempe PIN-kódja (külön D1-táblák, a munkaterület-állapottól függetlenül).
import { env } from 'cloudflare:workers';
import { upsertKinds, type LeadInput, type LeadKind, type LeadRecord, type Leave } from './lead';

let setup: Promise<unknown> | undefined;
function ensure() {
  return (setup ??= env
    .DB!.batch([
      env.DB!.prepare(
        `CREATE TABLE IF NOT EXISTS lead_records (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL, date TEXT NOT NULL, shift TEXT NOT NULL, area TEXT NOT NULL,
          ref TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'open', reply TEXT NOT NULL DEFAULT '', data TEXT NOT NULL)`,
      ),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS lead_records_date ON lead_records(date, kind)'),
      env.DB!.prepare('CREATE TABLE IF NOT EXISTS lead_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
    ])
    .catch(e => {
      setup = undefined;
      throw e;
    }));
}
type Row = {
  id: string;
  kind: LeadKind;
  date: string;
  shift: string;
  area: string;
  ref: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  status: 'open' | 'done';
  reply: string;
  data: string;
};
const toRecord = (r: Row): LeadRecord => ({
  id: r.id,
  kind: r.kind,
  date: r.date,
  shift: r.shift,
  area: r.area,
  ref: r.ref,
  by: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  status: r.status,
  reply: r.reply,
  data: JSON.parse(r.data),
});

/** Rekordok egy időszakra (nap szerint), illetve minden nyitott visszajelzés/munkalap. */
export async function listLead(from: string, to: string, withOpen = false): Promise<LeadRecord[]> {
  await ensure();
  const r = await env
    .DB!.prepare(
      `SELECT * FROM lead_records WHERE (date BETWEEN ? AND ?)${withOpen ? " OR status='open' AND kind IN ('change','worksheet')" : ''}
       ORDER BY date DESC, created_at DESC LIMIT 5000`,
    )
    .bind(from, to)
    .all<Row>();
  return r.results.map(toRecord);
}
/** Az első műszakátadás/jelenlét napja (a teljesítést innentől számoljuk; előtte még nem volt PDA-s műszakvezetés). */
export async function leadFirstDate(): Promise<string | null> {
  await ensure();
  const r = await env.DB!.prepare("SELECT MIN(date) AS d FROM lead_records WHERE kind IN ('handover','attendance')").first<{ d: string | null }>();
  return r?.d ?? null;
}
export async function getLead(id: string): Promise<LeadRecord | null> {
  await ensure();
  const r = await env.DB!.prepare('SELECT * FROM lead_records WHERE id=?').bind(id).first<Row>();
  return r ? toRecord(r) : null;
}
/** Mentés: átadás/jelenlét felülírja a nap+műszak+terület(+kolléga) rekordját; a többi új sor. */
export async function saveLead(input: LeadInput, by: string): Promise<LeadRecord> {
  await ensure();
  const at = new Date().toISOString(),
    ref = 'ref' in input ? input.ref : '';
  const id = upsertKinds.includes(input.kind)
    ? [input.kind, input.date, input.shift, input.area, ref].join('|')
    : crypto.randomUUID();
  await env
    .DB!.prepare(
      `INSERT INTO lead_records(id,kind,date,shift,area,ref,created_by,created_at,updated_at,data)
       VALUES (?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, created_by=excluded.created_by`,
    )
    .bind(id, input.kind, input.date, input.shift, input.area, ref, by, at, at, JSON.stringify(input.data))
    .run();
  return (await getLead(id))!;
}
/** Gépen: visszajelzés átvezetve / munkalap kiadva (vagy vissza nyitottra), válasszal. */
export async function setLeadStatus(id: string, status: 'open' | 'done', reply: string) {
  await ensure();
  await env
    .DB!.prepare('UPDATE lead_records SET status=?, reply=?, updated_at=? WHERE id=?')
    .bind(status, reply, new Date().toISOString(), id)
    .run();
  return getLead(id);
}
export async function deleteLead(id: string) {
  await ensure();
  await env.DB!.prepare('DELETE FROM lead_records WHERE id=?').bind(id).run();
}

// ---------------- PIN ----------------
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function meta(key: string) {
  await ensure();
  return (await env.DB!.prepare('SELECT value FROM lead_meta WHERE key=?').bind(key).first<{ value: string }>())?.value;
}
async function setMeta(key: string, value: string | null) {
  await ensure();
  if (value === null) await env.DB!.prepare('DELETE FROM lead_meta WHERE key=?').bind(key).run();
  else
    await env
      .DB!.prepare('INSERT INTO lead_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .bind(key, value)
      .run();
}
/** A HR kolléga e-mail címe (a havi összesítő Outlook-gombjához). */
export async function getHrEmail() {
  return (await meta('hr-email')) ?? '';
}
export async function setHrEmail(email: string) {
  await setMeta('hr-email', email || null);
}
async function pinHash(pin: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100_000 }, k, 256));
}
async function hmac(text: string) {
  let secret = await meta('secret');
  if (!secret) {
    secret = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    await setMeta('secret', secret);
  }
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}
export const pinSet = async () => !!(await meta('pin'));
/** PIN beállítása (null: védelem kikapcsolása). A régi PIN-nel kiadott belépések érvénytelenné válnak. */
export async function setPin(pin: string | null) {
  if (pin === null) return setMeta('pin', null);
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  await setMeta('pin', salt + ':' + (await pinHash(pin, salt)));
}
export async function checkPin(pin: string) {
  const v = await meta('pin');
  if (!v) return true;
  const [salt, hash] = v.split(':');
  return (await pinHash(pin, salt)) === hash;
}
/** Belépőjegy a sütibe: lejárat + aláírás. A PIN megváltoztatásáig érvényes (az aláírás a PIN-hez kötött). */
export async function leadTicket(hours = 24 * 3650) {
  const exp = Date.now() + hours * 3600e3;
  return exp + '.' + (await hmac(exp + '|' + ((await meta('pin')) ?? '')));
}
/** A műszakvezetői PIN-jegy sütije. */
export const LEAD_COOKIE = 'hd_lead';
export const ticketOf = (req: Request) =>
  (req.headers.get('cookie') ?? '')
    .split(';')
    .map(c => c.trim().split('='))
    .find(([k]) => k === LEAD_COOKIE)?.[1];
export async function validTicket(ticket: string | undefined) {
  if (!(await pinSet())) return true;
  const [exp, sig] = (ticket ?? '').split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sig === (await hmac(exp + '|' + ((await meta('pin')) ?? '')));
}

// ---------------- Szabadságkeret (évente, kollégánként) ----------------
// kézi keretek; ahol nincs, a törvényi számít (lib/leave-rules.ts) · kind 'sick' = betegszabadság-keret
export async function getAllowances(year: string, kind: 'leave' | 'sick' = 'leave'): Promise<Record<string, number>> {
  return JSON.parse((await meta((kind === 'sick' ? 'sickallowance:' : 'allowance:') + year)) ?? '{}');
}
export async function setAllowance(year: string, name: string, days: number | null, kind: 'leave' | 'sick' = 'leave') {
  const all = await getAllowances(year, kind);
  if (days === null) delete all[name];
  else all[name] = days;
  await setMeta((kind === 'sick' ? 'sickallowance:' : 'allowance:') + year, JSON.stringify(all));
  return all;
}
/** Egy év szabadságkérelmei (az év napjaira eső első nappal). */
export async function leavesOf(year: string): Promise<LeadRecord<Leave>[]> {
  await ensure();
  const r = await env
    .DB!.prepare("SELECT * FROM lead_records WHERE kind='leave' AND date BETWEEN ? AND ? ORDER BY date")
    .bind(year + '-01-01', year + '-12-31')
    .all<Row>();
  return r.results.map(toRecord) as LeadRecord<Leave>[];
}
/** Szabadságkérelem javítása / döntés a gépen (kolléga, időszak, adatok). */
export async function updateLeave(id: string, ref: string, date: string, data: Leave) {
  await ensure();
  await env
    .DB!.prepare('UPDATE lead_records SET ref=?, date=?, data=?, updated_at=? WHERE id=? AND kind=?')
    .bind(ref, date, JSON.stringify(data), new Date().toISOString(), id, 'leave')
    .run();
  return getLead(id) as Promise<LeadRecord<Leave> | null>;
}
