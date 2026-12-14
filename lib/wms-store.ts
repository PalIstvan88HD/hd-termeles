// Raktárkezelés tárolása D1-ben, a munkaterület-állapottól függetlenül (mint a MEO-tételek).
// - wms_moves: könyvelt mozgássorok (a készlet ezek összege); a sor azonosítója a PDA által adott művelet-azonosítóból
//   képződik, így az újraküldött vagy kétszer jóváhagyott mozgás csak egyszer könyvelődik.
// - a forráskészlet ellenőrzése és a könyvelés egy SQL-utasítás: két raktáros közül a második már a friss egyenleget látja.
import { env } from 'cloudflare:workers';
import {
  countDiffs,
  countSheet,
  defaultConfig,
  progressTask,
  reservations,
  round,
  stockSummary,
  TRANSIT,
  VALUE_REDUCED,
  type CountLine,
  type Move,
  type MoveLineInput,
  type MoveType,
  type StockRow,
  type TaskInput,
  type WmsConfig,
  type WmsCount,
  type WmsRole,
  type WmsTask,
} from './wms';
import { normText } from './field';

let setup: Promise<unknown> | undefined;
function ensure() {
  return (setup ??= env
    .DB!.batch([
      env.DB!.prepare('CREATE TABLE IF NOT EXISTS wms_config (id TEXT PRIMARY KEY, data TEXT NOT NULL)'),
      env.DB!.prepare(
        `CREATE TABLE IF NOT EXISTS wms_moves (
          id TEXT PRIMARY KEY, batch TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL, type TEXT NOT NULL,
          task_id TEXT NOT NULL DEFAULT '', doc TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
          unit TEXT NOT NULL DEFAULT 'db', lot TEXT NOT NULL DEFAULT '', qty REAL NOT NULL,
          from_wh TEXT NOT NULL DEFAULT '', from_loc TEXT NOT NULL DEFAULT '', to_wh TEXT NOT NULL DEFAULT '',
          to_loc TEXT NOT NULL DEFAULT '', manual INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '')`,
      ),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS wms_moves_sku ON wms_moves(sku, lot)'),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS wms_moves_batch ON wms_moves(batch)'),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS wms_moves_at ON wms_moves(at)'),
      env.DB!.prepare(
        'CREATE TABLE IF NOT EXISTS wms_lots (lot TEXT PRIMARY KEY, sku TEXT NOT NULL, blocked INTEGER NOT NULL, source TEXT NOT NULL, at TEXT NOT NULL)',
      ),
      env.DB!.prepare(
        `CREATE TABLE IF NOT EXISTS wms_tasks (id TEXT PRIMARY KEY, no INTEGER NOT NULL, type TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT '', open INTEGER NOT NULL, updated_at TEXT NOT NULL, data TEXT NOT NULL)`,
      ),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS wms_tasks_open ON wms_tasks(open, type)'),
      env.DB!.prepare('CREATE INDEX IF NOT EXISTS wms_tasks_source ON wms_tasks(source)'),
      env.DB!.prepare(
        `CREATE TABLE IF NOT EXISTS wms_counts (id TEXT PRIMARY KEY, no INTEGER NOT NULL, open INTEGER NOT NULL,
          updated_at TEXT NOT NULL, data TEXT NOT NULL)`,
      ),
    ])
    .catch(e => {
      setup = undefined;
      throw e;
    }));
}
const fail = (message: string, status = 409) => Object.assign(Error(message), { status });

// ---------- Beállítások és jogosultság ----------
export async function getConfig(): Promise<WmsConfig> {
  await ensure();
  const r = await env.DB!.prepare("SELECT data FROM wms_config WHERE id='main'").first<{ data: string }>();
  const c: WmsConfig = r ? { ...defaultConfig, ...JSON.parse(r.data) } : defaultConfig;
  // a korábban mentett beállításból hiányzó Értékcsökkent raktár pótlása (a MEO-könyvelés célja)
  if (!c.warehouses.some(w => w.code === VALUE_REDUCED) && !c.removed?.includes(VALUE_REDUCED))
    return { ...c, warehouses: [...c.warehouses, defaultConfig.warehouses.find(w => w.code === VALUE_REDUCED)!] };
  return c;
}
export async function saveConfig(config: WmsConfig) {
  await ensure();
  // az Úton raktár mindig megmarad (az indított áttárolások ide kerülnek)
  if (!config.warehouses.some(w => w.code === TRANSIT))
    config = { ...config, warehouses: [...config.warehouses, defaultConfig.warehouses.at(-1)!] };
  await env
    .DB!.prepare("INSERT INTO wms_config(id,data) VALUES('main',?) ON CONFLICT(id) DO UPDATE SET data=excluded.data")
    .bind(JSON.stringify(config))
    .run();
  return config;
}
export const roleKey = (name: string) => normText(name);
/** Szerepkörök a belépési név alapján. Amíg senkinek nincs szerepköre, mindenki mindent végezhet (bevezetés). */
export function rolesOf(config: WmsConfig, name: string): WmsRole[] {
  if (!Object.values(config.roles).some(r => r.length)) return ['meo', 'store', 'approver'];
  return config.roles[roleKey(name)] ?? [];
}
export function requireRole(config: WmsConfig, name: string, ...need: WmsRole[]) {
  const have = rolesOf(config, name);
  if (!need.some(r => have.includes(r)))
    throw fail(
      `Ehhez ${need.map(r => ({ meo: 'MEO', store: 'raktáros', approver: 'jóváhagyó' })[r]).join(' vagy ')} szerepkör kell.`,
      403,
    );
}

// ---------- Készlet ----------
type MoveRow = {
  id: string;
  batch: string;
  at: string;
  by: string;
  type: MoveType;
  task_id: string;
  doc: string;
  sku: string;
  name: string;
  unit: string;
  lot: string;
  qty: number;
  from_wh: string;
  from_loc: string;
  to_wh: string;
  to_loc: string;
  manual: number;
  note: string;
};
const toMove = (r: MoveRow): Move => ({
  id: r.id,
  batch: r.batch,
  at: r.at,
  by: r.by,
  type: r.type,
  taskId: r.task_id,
  doc: r.doc,
  sku: r.sku,
  name: r.name,
  unit: r.unit,
  lot: r.lot,
  qty: r.qty,
  fromWh: r.from_wh,
  fromLoc: r.from_loc,
  toWh: r.to_wh,
  toLoc: r.to_loc,
  manual: !!r.manual,
  note: r.note,
});
/** A készlet raktár, tárhely és tétel szerint (SQL-ben összegezve). */
export async function stockRows(sku?: string): Promise<StockRow[]> {
  await ensure();
  const where = sku ? 'WHERE sku=?' : '';
  const sql = `SELECT sku, MAX(name) AS name, MAX(unit) AS unit, lot, wh, loc, ROUND(SUM(q), 3) AS qty FROM (
      SELECT sku, name, unit, lot, to_wh AS wh, to_loc AS loc, qty AS q FROM wms_moves ${where} ${where ? 'AND' : 'WHERE'} to_wh<>''
      UNION ALL
      SELECT sku, name, unit, lot, from_wh AS wh, from_loc AS loc, -qty AS q FROM wms_moves ${where} ${where ? 'AND' : 'WHERE'} from_wh<>''
    ) GROUP BY sku, lot, wh, loc HAVING ABS(SUM(q)) > 0.0005`;
  const st = env.DB!.prepare(sql);
  const r = await (sku ? st.bind(sku, sku) : st).all<StockRow>();
  return r.results;
}
export async function blockedLots(): Promise<Set<string>> {
  await ensure();
  const r = await env.DB!.prepare('SELECT lot FROM wms_lots WHERE blocked=1').all<{ lot: string }>();
  return new Set(r.results.map(x => x.lot));
}
export async function stockView() {
  const [rows, blocked, tasks, config] = await Promise.all([stockRows(), blockedLots(), listTasks(true), getConfig()]);
  return stockSummary(rows, blocked, reservations(tasks), config);
}
export async function listMoves(limit = 300, q = ''): Promise<Move[]> {
  await ensure();
  const like = '%' + q + '%';
  const r = await env
    .DB!.prepare(
      `SELECT * FROM wms_moves ${q ? 'WHERE sku LIKE ? OR name LIKE ? OR lot LIKE ? OR doc LIKE ? OR by LIKE ?' : ''} ORDER BY at DESC, id LIMIT ?`,
    )
    .bind(...(q ? [like, like, like, like, like] : []), limit)
    .all<MoveRow>();
  return r.results.map(toMove);
}

/** Egy már könyvelt köteg sorai (ismételt küldésnél ezt adjuk vissza, minden további ellenőrzés nélkül). */
export async function batchMoves(batch: string): Promise<Move[]> {
  await ensure();
  const r = await env.DB!.prepare('SELECT * FROM wms_moves WHERE batch=? ORDER BY id').bind(batch).all<MoveRow>();
  return r.results.map(toMove);
}
/**
 * Mozgás könyvelése (egy köteg több sorral). Soronként: a forrásnál legalább a mozgatott mennyiség legyen, a tétel ne
 * legyen zárolva (kivéve selejtraktárba, leltárkorrekciónál és ellenmozgásnál). Ha bármelyik sor nem teljesül, a teljes
 * köteg visszavonódik. Ugyanazzal a köteg-azonosítóval érkező ismételt kérés a már könyvelt sorokat adja vissza.
 */
export async function postMoves(
  batch: string,
  type: MoveType,
  lines: MoveLineInput[],
  by: string,
  extra: { doc?: string; note?: string; at?: string; allowBlocked?: boolean; checkSource?: boolean } = {},
): Promise<{ moves: Move[]; duplicate: boolean }> {
  await ensure();
  const existing = await env
    .DB!.prepare('SELECT * FROM wms_moves WHERE batch=? ORDER BY id')
    .bind(batch)
    .all<MoveRow>();
  if (existing.results.length) return { moves: existing.results.map(toMove), duplicate: true };
  const at = extra.at ?? new Date().toISOString();
  const check = extra.checkSource ?? true;
  const statements = lines.map((l, i) => {
    const values = [
      batch + ':' + String(i).padStart(3, '0'),
      batch,
      at,
      by,
      type,
      l.taskId,
      extra.doc ?? '',
      l.sku,
      l.name,
      l.unit,
      l.lot,
      round(l.qty),
      l.fromWh,
      l.fromLoc,
      l.toWh,
      l.toLoc,
      l.manual ? 1 : 0,
      extra.note ?? '',
    ];
    const insert = `INSERT INTO wms_moves(id,batch,at,by,type,task_id,doc,sku,name,unit,lot,qty,from_wh,from_loc,to_wh,to_loc,manual,note)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?`;
    if (!l.fromWh || !check) return env.DB!.prepare(insert).bind(...values);
    // forrásegyenleg (ugyanabban a tranzakcióban az előző sorok is beleszámítanak) és zárolás
    return env
      .DB!.prepare(
        `${insert} WHERE (SELECT COALESCE(SUM(CASE WHEN to_wh=? AND to_loc=? THEN qty ELSE 0 END),0)
            - COALESCE(SUM(CASE WHEN from_wh=? AND from_loc=? THEN qty ELSE 0 END),0)
           FROM wms_moves WHERE sku=? AND lot=?) >= ? - 0.0005
         ${extra.allowBlocked ? '' : "AND NOT EXISTS (SELECT 1 FROM wms_lots WHERE lot=? AND lot<>'' AND blocked=1)"}`,
      )
      .bind(
        ...values,
        l.fromWh,
        l.fromLoc,
        l.fromWh,
        l.fromLoc,
        l.sku,
        l.lot,
        round(l.qty),
        ...(extra.allowBlocked ? [] : [l.lot]),
      );
  });
  // atomi köteg: ha bármely sor nem került be (nincs készlet / zárolt), a záró ellenőrzés hibát dob, és a D1-köteg
  // tranzakciója mindent visszagörget – így nem marad részköteg, és közben más mozgás sem könyvelhet „fantomkészletből”
  const guard = env
    .DB!.prepare(
      `SELECT CASE WHEN (SELECT COUNT(*) FROM wms_moves WHERE batch=?) = ? THEN 1 ELSE json('wms-köteg') END`,
    )
    .bind(batch, lines.length);
  let ok = true;
  try {
    await env.DB!.batch([...statements, guard]);
  } catch (e) {
    if (!/malformed JSON/i.test(String((e as Error)?.message ?? e))) throw e;
    ok = false;
  }
  if (!ok) {
    const l = await firstShortLine(lines, check, !!extra.allowBlocked);
    const blocked = l.lot ? (await blockedLots()).has(l.lot) : false;
    throw fail(
      blocked
        ? `${l.lot}: a tétel zárolt (MEO-ban nincs jóváhagyva), nem mozgatható.`
        : `${l.sku}${l.lot ? ' · ' + l.lot : ''}: a ${l.fromWh}${l.fromLoc ? '/' + l.fromLoc : ''} helyen nincs ennyi szabad készlet. Frissítsd a készletet.`,
    );
  }
  const r = await env.DB!.prepare('SELECT * FROM wms_moves WHERE batch=? ORDER BY id').bind(batch).all<MoveRow>();
  return { moves: r.results.map(toMove), duplicate: false };
}
/** Visszagördült köteg után: az első sor, amelyhez (a köteg korábbi soraival együtt) nincs elég készlet vagy zárolt. */
async function firstShortLine(lines: MoveLineInput[], check: boolean, allowBlocked: boolean) {
  const blocked = allowBlocked ? new Set<string>() : await blockedLots();
  const used = new Map<string, number>();
  for (const l of lines) {
    if (!l.fromWh || !check) continue;
    if (l.lot && blocked.has(l.lot)) return l;
    const key = [l.sku, l.lot, l.fromWh, l.fromLoc].join('|');
    const row = await env
      .DB!.prepare(
        `SELECT COALESCE(SUM(CASE WHEN to_wh=? AND to_loc=? THEN qty ELSE 0 END),0)
            - COALESCE(SUM(CASE WHEN from_wh=? AND from_loc=? THEN qty ELSE 0 END),0) AS q
           FROM wms_moves WHERE sku=? AND lot=?`,
      )
      .bind(l.fromWh, l.fromLoc, l.fromWh, l.fromLoc, l.sku, l.lot)
      .first<{ q: number }>();
    const need = (used.get(key) ?? 0) + round(l.qty);
    if ((row?.q ?? 0) < need - 0.0005) return l;
    used.set(key, need);
  }
  return lines[0];
}
/** Egy könyvelt köteg javítása: ellenmozgás (forrás és cél felcserélve), az eredeti sorok megmaradnak. */
export async function reverseBatch(batch: string, by: string) {
  const orig = await env.DB!.prepare('SELECT * FROM wms_moves WHERE batch=? ORDER BY id').bind(batch).all<MoveRow>();
  if (!orig.results.length) throw fail('A mozgás nem található.', 404);
  if (orig.results.some(m => m.type === 'reversal')) throw fail('Ellenmozgást nem lehet visszavonni.');
  return postMoves(
    'rev:' + batch,
    'reversal',
    orig.results.map(m => ({
      sku: m.sku,
      name: m.name,
      unit: m.unit,
      lot: m.lot,
      qty: m.qty,
      fromWh: m.to_wh,
      fromLoc: m.to_loc,
      toWh: m.from_wh,
      toLoc: m.from_loc,
      taskId: m.task_id,
      manual: false,
    })),
    by,
    { note: 'Ellenmozgás: ' + batch, allowBlocked: true },
  );
}
/** Egy tétel (lot) könyvelt kötegei: a saját (pl. „meo:<id>”-vel kezdődő) és a többi (raktári mozgatás) külön. */
export async function lotBatches(lot: string, ownPrefix: string): Promise<{ own: string[]; foreign: number }> {
  await ensure();
  const r = await env
    .DB!.prepare('SELECT batch, MIN(at) AS at FROM wms_moves WHERE lot=? GROUP BY batch ORDER BY at')
    .bind(lot)
    .all<{ batch: string }>();
  const all = r.results.map(x => x.batch);
  const mine = (b: string) => b.startsWith(ownPrefix) || b.startsWith('rev:' + ownPrefix);
  const reversed = new Set(all.filter(b => b.startsWith('rev:')).map(b => b.slice(4)));
  return {
    own: all.filter(b => b.startsWith(ownPrefix) && !reversed.has(b)),
    foreign: all.filter(b => !mine(b)).length,
  };
}
export async function setLot(lot: string, sku: string, blocked: boolean, source: string) {
  await ensure();
  await env
    .DB!.prepare(
      'INSERT INTO wms_lots(lot,sku,blocked,source,at) VALUES(?,?,?,?,?) ON CONFLICT(lot) DO UPDATE SET blocked=excluded.blocked',
    )
    .bind(lot, sku, blocked ? 1 : 0, source, new Date().toISOString())
    .run();
}

// ---------- Feladatok ----------
type TaskRow = { id: string; no: number; type: string; source: string; open: number; updated_at: string; data: string };
const toTask = (r: TaskRow): WmsTask => ({ ...JSON.parse(r.data), id: r.id, no: r.no });
export async function listTasks(openOnly = false, days = 14): Promise<WmsTask[]> {
  await ensure();
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const r = await env
    .DB!.prepare(
      `SELECT * FROM wms_tasks WHERE open=1 ${openOnly ? '' : 'OR updated_at>=?'} ORDER BY no DESC LIMIT 2000`,
    )
    .bind(...(openOnly ? [] : [since]))
    .all<TaskRow>();
  return r.results.map(toTask);
}
export async function getTask(id: string): Promise<WmsTask | null> {
  await ensure();
  const r = await env.DB!.prepare('SELECT * FROM wms_tasks WHERE id=?').bind(id).first<TaskRow>();
  return r ? toTask(r) : null;
}
export async function taskBySource(source: string): Promise<WmsTask | null> {
  await ensure();
  const r = await env
    .DB!.prepare('SELECT * FROM wms_tasks WHERE source=? ORDER BY no DESC')
    .bind(source)
    .first<TaskRow>();
  return r ? toTask(r) : null;
}
/** Új feladat; ugyanazzal a forrással (pl. „meo:<id>”) nem jön létre kétszer. */
export async function createTask(
  input: TaskInput,
  by: string,
  source = '',
  id = crypto.randomUUID(),
): Promise<WmsTask> {
  await ensure();
  if (source) {
    const existing = await taskBySource(source);
    if (existing) return existing;
  }
  const dup = await getTask(id);
  if (dup) return dup;
  const at = new Date().toISOString();
  const task: Omit<WmsTask, 'no'> = {
    id,
    type: input.type,
    status: 'open',
    createdAt: at,
    updatedAt: at,
    by,
    source,
    doc: input.doc,
    partner: input.partner,
    fromWh: input.fromWh,
    toWh: input.toWh,
    note: input.note,
    lines: input.lines.map((l, i) => ({ ...l, key: String(i), done: 0, picks: [] })),
    events: [{ at, by, text: 'Létrehozva' }],
  };
  await env
    .DB!.prepare(
      `INSERT INTO wms_tasks(id,no,type,source,open,updated_at,data)
       SELECT ?,COALESCE(MAX(no),0)+1,?,?,1,?,? FROM wms_tasks WHERE type=?`,
    )
    .bind(id, input.type, source, at, JSON.stringify(task), input.type)
    .run();
  return (await getTask(id))!;
}
/** Feladat módosítása optimista zárolással (párhuzamos írásnál újraolvas és újra alkalmazza). */
export async function patchTask(id: string, f: (t: WmsTask) => WmsTask | null): Promise<WmsTask> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await env.DB!.prepare('SELECT * FROM wms_tasks WHERE id=?').bind(id).first<TaskRow>();
    if (!r) throw fail('A feladat nem található.', 404);
    const next = f(toTask(r));
    if (!next) return toTask(r);
    const open = next.status === 'open' || next.status === 'ready' ? 1 : 0;
    const res = await env
      .DB!.prepare('UPDATE wms_tasks SET data=?, open=?, updated_at=? WHERE id=? AND updated_at=?')
      .bind(JSON.stringify(next), open, next.updatedAt, id, r.updated_at)
      .run();
    if (res.meta.changes) return next;
  }
  throw fail('A feladatot közben más is módosította. Próbáld újra.');
}
/** A könyvelt sorok beszámítása a hozzájuk tartozó feladatokba. */
export async function progressTasks(moves: Move[], by: string) {
  const byTask = new Map<string, Move[]>();
  for (const m of moves) if (m.taskId) byTask.set(m.taskId, [...(byTask.get(m.taskId) ?? []), m]);
  const done: WmsTask[] = [];
  for (const [id, list] of byTask) {
    const t = await patchTask(id, task => progressTask(task, list, by, new Date().toISOString()));
    done.push(t);
  }
  return done;
}

// ---------- Leltár ----------
type CountRow = { id: string; no: number; open: number; updated_at: string; data: string };
const toCount = (r: CountRow): WmsCount => ({ ...JSON.parse(r.data), id: r.id, no: r.no });
export async function listCounts(): Promise<WmsCount[]> {
  await ensure();
  const since = new Date(Date.now() - 60 * 864e5).toISOString();
  const r = await env
    .DB!.prepare('SELECT * FROM wms_counts WHERE open=1 OR updated_at>=? ORDER BY no DESC LIMIT 200')
    .bind(since)
    .all<CountRow>();
  return r.results.map(toCount);
}
export async function startCount(wh: string, loc: string, by: string, id = crypto.randomUUID()): Promise<WmsCount> {
  await ensure();
  const existing = await env.DB!.prepare('SELECT * FROM wms_counts WHERE id=?').bind(id).first<CountRow>();
  if (existing) return toCount(existing);
  const at = new Date().toISOString();
  const count: Omit<WmsCount, 'no'> = {
    id,
    wh,
    loc,
    status: 'open',
    round: 1,
    createdAt: at,
    updatedAt: at,
    by,
    lines: countSheet(await stockRows(), wh, loc),
    events: [{ at, by, text: 'Leltár indítva' }],
  };
  await env
    .DB!.prepare(
      'INSERT INTO wms_counts(id,no,open,updated_at,data) SELECT ?,COALESCE(MAX(no),0)+1,1,?,? FROM wms_counts',
    )
    .bind(id, at, JSON.stringify(count))
    .run();
  return toCount((await env.DB!.prepare('SELECT * FROM wms_counts WHERE id=?').bind(id).first<CountRow>())!);
}
export async function patchCount(id: string, f: (c: WmsCount) => WmsCount | null): Promise<WmsCount> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await env.DB!.prepare('SELECT * FROM wms_counts WHERE id=?').bind(id).first<CountRow>();
    if (!r) throw fail('A leltár nem található.', 404);
    const next = f(toCount(r));
    if (!next) return toCount(r);
    const open = next.status === 'open' || next.status === 'submitted' ? 1 : 0;
    const res = await env
      .DB!.prepare('UPDATE wms_counts SET data=?, open=?, updated_at=? WHERE id=? AND updated_at=?')
      .bind(JSON.stringify(next), open, next.updatedAt, id, r.updated_at)
      .run();
    if (res.meta.changes) return next;
  }
  throw fail('A leltárt közben más is módosította. Próbáld újra.');
}
/** Leltár törlése (gépről): a könyvelt, jóváhagyott leltár nem törölhető, mert korrekció tartozik hozzá. */
export async function deleteCount(id: string) {
  const r = await env.DB!.prepare('SELECT * FROM wms_counts WHERE id=?').bind(id).first<CountRow>();
  if (!r) throw fail('A leltár nem található.', 404);
  if (toCount(r).status === 'approved') throw fail('Jóváhagyott, könyvelt leltár nem törölhető.');
  await env.DB!.prepare('DELETE FROM wms_counts WHERE id=?').bind(id).run();
}
export function mergeCountLines(lines: CountLine[], input: CountLine[]) {
  const map = new Map(lines.map(l => [l.key, l]));
  for (const l of input) map.set(l.key, { ...(map.get(l.key) ?? l), ...l });
  return [...map.values()];
}
/** Jóváhagyás: az eltérések egy kötegben, leltárkorrekcióként könyvelődnek (a leltár azonosítójával: csak egyszer). */
export async function approveCount(id: string, by: string) {
  const count = (await listCounts()).find(c => c.id === id);
  if (!count) throw fail('A leltár nem található.', 404);
  if (count.status !== 'submitted') throw fail('Csak beküldött leltár hagyható jóvá.');
  const diffs = countDiffs(count, await stockRows());
  if (diffs.length)
    await postMoves(
      'count:' + id + ':' + count.round,
      'adjust',
      diffs.map(d => ({
        sku: d.sku,
        name: d.name,
        unit: d.unit,
        lot: d.lot,
        qty: Math.abs(d.diff),
        fromWh: d.diff < 0 ? count.wh : '',
        fromLoc: d.diff < 0 ? d.loc : '',
        toWh: d.diff > 0 ? count.wh : '',
        toLoc: d.diff > 0 ? d.loc : '',
        taskId: '',
        manual: d.manual,
      })),
      by,
      { note: 'Leltár L-' + count.no, allowBlocked: true },
    );
  const at = new Date().toISOString();
  return patchCount(id, c => ({
    ...c,
    status: 'approved',
    updatedAt: at,
    events: [...c.events, { at, by, text: `Jóváhagyva, ${diffs.length} eltérés könyvelve` }],
  }));
}
