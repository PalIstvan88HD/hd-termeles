// Raktárkezelés (PDA): raktárak, tárhelyek, tételek (raklap / gyártási tétel / sarzs), készletmozgások, raktári
// feladatok és leltár. A készlet a mozgások összege: minden változás visszakereshető sor, javítás csak ellenmozgással.
// Ez a fájl a tiszta (tárolás nélküli) logika; az adatbázis-műveletek a wms-store.ts-ben vannak.
import { z } from 'zod';

export type WhKind = 'production' | 'finished' | 'raw' | 'scrap' | 'transit';
export type Warehouse = { code: string; name: string; kind: WhKind; locations: string[] };
export type WmsRole = 'meo' | 'store' | 'approver';
/** removed: kézzel törölt alapraktárak (pl. az Értékcsökkent raktár ne kerüljön vissza magától) */
export type WmsConfig = { warehouses: Warehouse[]; roles: Record<string, WmsRole[]>; removed?: string[] };
export const TRANSIT = 'UTON';
/** Értékcsökkent (olcsóbban eladható) termékek raktára; a MEO raktári gyűjtőjéből ide is könyvelhető. */
export const VALUE_REDUCED = 'ERTEKCSOKK';
export const defaultConfig: WmsConfig = {
  warehouses: [
    { code: 'CSARNOK', name: 'Csarnokraktár', kind: 'production', locations: [] },
    { code: 'KESZ', name: 'Késztermékraktár', kind: 'finished', locations: [] },
    { code: 'ALAP', name: 'Alapanyagraktár', kind: 'raw', locations: [] },
    { code: 'SELEJT', name: 'Selejtraktár', kind: 'scrap', locations: [] },
    { code: VALUE_REDUCED, name: 'Értékcsökkent raktár', kind: 'finished', locations: [] },
    { code: TRANSIT, name: 'Úton', kind: 'transit', locations: [] },
  ],
  roles: {},
};
export const roleLabels: Record<WmsRole, string> = {
  meo: 'MEO',
  store: 'Raktáros',
  approver: 'Leltár- és korrekció-jóváhagyó',
};

export type MoveType =
  | 'opening'
  | 'production'
  | 'receipt'
  | 'transfer'
  | 'dispatch'
  | 'arrive'
  | 'issue'
  | 'return'
  | 'ship'
  | 'consume'
  | 'scrap'
  | 'adjust'
  | 'reversal';
export const moveLabels: Record<MoveType, string> = {
  opening: 'Nyitókészlet',
  production: 'Gyártásból (MEO)',
  receipt: 'Betárolás',
  transfer: 'Áttárolás',
  dispatch: 'Áttárolás indítva (úton)',
  arrive: 'Beérkezés igazolva',
  issue: 'Anyagkiadás',
  return: 'Visszatárolás',
  ship: 'Kiszállítás',
  consume: 'Gyártási felhasználás',
  scrap: 'Selejtraktárba',
  adjust: 'Leltárkorrekció',
  reversal: 'Ellenmozgás',
};
/** Egy könyvelt mozgássor. `fromWh` üres: a készlet kívülről jön; `toWh` üres: a készlet elhagyja a raktárakat. */
export type Move = {
  id: string;
  batch: string;
  at: string;
  by: string;
  type: MoveType;
  taskId: string;
  doc: string;
  sku: string;
  name: string;
  unit: string;
  lot: string;
  qty: number;
  fromWh: string;
  fromLoc: string;
  toWh: string;
  toLoc: string;
  manual: boolean;
  note: string;
};
export type StockRow = { sku: string; name: string; unit: string; lot: string; wh: string; loc: string; qty: number };

/** Mennyiségek 3 tizedesre (kg-nál a tört érték is pontos marad, a lebegőpontos maradék nem). */
export const round = (n: number) => Math.round(n * 1000) / 1000;
export const fmtQty = (n: number, unit = '') =>
  n.toLocaleString('hu-HU', { maximumFractionDigits: 3 }) + (unit ? ' ' + unit : '');
/** Magyar tizedesvessző és ezres szóköz is elfogadott: „1 250,5” → 1250.5. */
export function parseQty(s: string | number): number | null {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = s.replace(/[\s  ]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** Készlet a mozgásokból: raktár, tárhely és tétel szerinti egyenleg (a nulla sorok elhagyva). */
export function stockFrom(
  moves: Pick<Move, 'sku' | 'name' | 'unit' | 'lot' | 'qty' | 'fromWh' | 'fromLoc' | 'toWh' | 'toLoc'>[],
) {
  const map = new Map<string, StockRow>();
  const add = (m: (typeof moves)[number], wh: string, loc: string, q: number) => {
    const key = [m.sku, m.lot, wh, loc].join('\u0001');
    const row = map.get(key) ?? { sku: m.sku, name: m.name, unit: m.unit, lot: m.lot, wh, loc, qty: 0 };
    row.qty = round(row.qty + q);
    if (m.name) row.name = m.name;
    map.set(key, row);
  };
  for (const m of moves) {
    if (m.toWh) add(m, m.toWh, m.toLoc, m.qty);
    if (m.fromWh) add(m, m.fromWh, m.fromLoc, -m.qty);
  }
  return [...map.values()].filter(r => Math.abs(r.qty) > 0.0005);
}

export type StockSummary = {
  sku: string;
  name: string;
  unit: string;
  total: number;
  free: number;
  reserved: number;
  blocked: number;
  transit: number;
  available: number;
  rows: (StockRow & { blocked: boolean })[];
};
/**
 * Cikkenkénti összesítés: szabadon kiadható, foglalt (nyitott kiszállítás / anyagkiadás), zárolt (MEO-ban nem
 * jóváhagyott tétel vagy selejtraktár) és úton lévő mennyiség.
 */
export function stockSummary(
  rows: StockRow[],
  blockedLots: Set<string>,
  reservations: Map<string, number>,
  config: WmsConfig,
): StockSummary[] {
  const kind = (wh: string) => config.warehouses.find(w => w.code === wh)?.kind;
  const bySku = new Map<string, StockSummary>();
  for (const r of rows) {
    const s = bySku.get(r.sku) ?? {
      sku: r.sku,
      name: r.name,
      unit: r.unit,
      total: 0,
      free: 0,
      reserved: 0,
      blocked: 0,
      transit: 0,
      available: 0,
      rows: [],
    };
    const blocked = (!!r.lot && blockedLots.has(r.lot)) || kind(r.wh) === 'scrap';
    s.total = round(s.total + r.qty);
    if (kind(r.wh) === 'transit') s.transit = round(s.transit + r.qty);
    else if (blocked) s.blocked = round(s.blocked + r.qty);
    else s.free = round(s.free + r.qty);
    s.rows.push({ ...r, blocked });
    bySku.set(r.sku, s);
  }
  for (const s of bySku.values()) {
    s.reserved = round(Math.min(Math.max(0, s.free), reservations.get(s.sku) ?? 0));
    s.available = round(s.free - s.reserved);
    s.rows.sort((a, b) => a.wh.localeCompare(b.wh) || a.loc.localeCompare(b.loc) || a.lot.localeCompare(b.lot));
  }
  return [...bySku.values()].sort((a, b) => a.name.localeCompare(b.name, 'hu') || a.sku.localeCompare(b.sku));
}

// ---------- Raktári feladatok ----------
export type TaskType = 'transfer' | 'receipt' | 'issue' | 'ship';
export type TaskStatus = 'open' | 'ready' | 'done' | 'cancelled';
export const taskLabels: Record<TaskType, string> = {
  transfer: 'Áttárolásra vár',
  receipt: 'Várt beérkezés',
  issue: 'Anyagkiadás',
  ship: 'Kiszállítás',
};
export const taskStatusLabels: Record<TaskStatus, string> = {
  open: 'Nyitott',
  ready: 'Kiadásra kész',
  done: 'Lezárva',
  cancelled: 'Visszavonva',
};
/** Összekészítés (kiszállítás): mely tételből, honnan szedte ki a raktáros. */
export type PickLine = { lot: string; wh: string; loc: string; qty: number; manual: boolean };
export type TaskLine = {
  key: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  done: number;
  lot: string;
  picks: PickLine[];
};
export type WmsEvent = { at: string; by: string; text: string };
export type WmsTask = {
  id: string;
  no: number;
  type: TaskType;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  by: string;
  source: string;
  doc: string;
  partner: string;
  fromWh: string;
  toWh: string;
  note: string;
  lines: TaskLine[];
  events: WmsEvent[];
};
export const taskCode = (t: Pick<WmsTask, 'type' | 'no'>) =>
  ({ transfer: 'ATT-', receipt: 'BE-', issue: 'KIA-', ship: 'SZ-' })[t.type] + t.no;
export const remaining = (l: Pick<TaskLine, 'qty' | 'done'>) => round(Math.max(0, l.qty - l.done));
export const picked = (l: Pick<TaskLine, 'picks'>) => round(l.picks.reduce((n, p) => n + p.qty, 0));
/** A mozgás után a feladat sorainak teljesített mennyisége; ha minden sor kész, a feladat lezárul. */
export function progressTask(
  task: WmsTask,
  moved: { sku: string; lot: string; qty: number }[],
  by: string,
  at: string,
) {
  const lines = task.lines.map(l => ({ ...l }));
  for (const m of moved) {
    let left = m.qty;
    for (const l of lines) {
      if (left <= 0) break;
      if (l.sku !== m.sku || (l.lot && m.lot && l.lot !== m.lot)) continue;
      const take = Math.min(left, remaining(l));
      if (take <= 0) continue;
      l.done = round(l.done + take);
      left = round(left - take);
    }
    if (left > 0.0005)
      throw Object.assign(Error(`${m.sku}: a mennyiség meghaladja a feladatban hátralévőt.`), { status: 409 });
  }
  const done = lines.every(l => remaining(l) <= 0.0005);
  return {
    ...task,
    lines,
    status: done ? ('done' as const) : task.status === 'ready' ? ('open' as const) : task.status,
    updatedAt: at,
    events: [...task.events, { at, by, text: done ? 'Teljesítve' : 'Részben teljesítve' }],
  };
}
/** Foglalás: a nyitott kiszállítások és anyagkiadások hátralévő mennyisége cikkenként. */
export function reservations(tasks: WmsTask[]) {
  const m = new Map<string, number>();
  for (const t of tasks)
    if ((t.type === 'ship' || t.type === 'issue') && (t.status === 'open' || t.status === 'ready'))
      for (const l of t.lines) m.set(l.sku, round((m.get(l.sku) ?? 0) + remaining(l)));
  return m;
}

// ---------- Leltár ----------
export type CountStatus = 'open' | 'submitted' | 'approved' | 'cancelled';
export type CountLine = {
  key: string;
  sku: string;
  name: string;
  unit: string;
  lot: string;
  loc: string;
  counted: number | null;
  /** a tárhelyen talált, oda nem nyilvántartott tétel */
  found: boolean;
  manual: boolean;
};
export type WmsCount = {
  id: string;
  no: number;
  wh: string;
  loc: string;
  status: CountStatus;
  round: number;
  createdAt: string;
  updatedAt: string;
  by: string;
  lines: CountLine[];
  events: WmsEvent[];
};
export const countKey = (r: Pick<StockRow, 'sku' | 'lot' | 'loc'>) => [r.sku, r.lot, r.loc].join('|');
/** Leltárlap: a raktár (tárhely) könyv szerinti tételei, számolatlanul. */
export function countSheet(stock: StockRow[], wh: string, loc: string): CountLine[] {
  return stock
    .filter(r => r.wh === wh && (!loc || r.loc === loc))
    .map(r => ({
      key: countKey(r),
      sku: r.sku,
      name: r.name,
      unit: r.unit,
      lot: r.lot,
      loc: r.loc,
      counted: null,
      found: false,
      manual: false,
    }));
}
/** Eltérések a jelenlegi könyvi készlethez képest (a jóváhagyáskori készlettel számolva). */
export function countDiffs(count: WmsCount, stock: StockRow[]) {
  const book = new Map<string, number>();
  for (const r of stock)
    if (r.wh === count.wh && (!count.loc || r.loc === count.loc))
      book.set(countKey(r), round((book.get(countKey(r)) ?? 0) + r.qty));
  return count.lines
    .filter(l => l.counted !== null)
    .map(l => {
      const b = book.get(l.key) ?? 0;
      return { ...l, book: b, diff: round((l.counted ?? 0) - b) };
    })
    .filter(l => Math.abs(l.diff) > 0.0005);
}

// ---------- Bemenetek (API) ----------
const text = (max: number) => z.string().trim().max(max);
const code = z.string().trim().min(1).max(40);
export const moveLineInput = z.object({
  sku: text(80).min(1),
  name: text(200).default(''),
  unit: text(12).default('db'),
  lot: text(80).default(''),
  qty: z.number().positive().max(1e9),
  fromWh: text(40).default(''),
  fromLoc: text(40).default(''),
  toWh: text(40).default(''),
  toLoc: text(40).default(''),
  taskId: text(60).default(''),
  manual: z.boolean().default(false),
});
export type MoveLineInput = z.infer<typeof moveLineInput>;
export const moveInput = z.object({
  opId: z.string().uuid(),
  type: z.enum(['receipt', 'transfer', 'dispatch', 'arrive', 'issue', 'return', 'consume', 'scrap']),
  doc: text(80).default(''),
  note: text(500).default(''),
  lines: z.array(moveLineInput).min(1).max(400),
});
export const taskInput = z.object({
  type: z.enum(['receipt', 'issue', 'ship', 'transfer']),
  doc: text(80).default(''),
  partner: text(200).default(''),
  fromWh: text(40).default(''),
  toWh: text(40).default(''),
  note: text(500).default(''),
  lines: z
    .array(
      z.object({
        sku: text(80).min(1),
        name: text(200).default(''),
        unit: text(12).default('db'),
        qty: z.number().positive().max(1e9),
        lot: text(80).default(''),
      }),
    )
    .min(1)
    .max(400),
});
export type TaskInput = z.infer<typeof taskInput>;
export const configInput = z.object({
  warehouses: z
    .array(
      z.object({
        code: code.regex(/^[A-Z0-9_-]+$/, 'A raktárkód nagybetű, szám, kötőjel lehet.'),
        name: text(80).min(1),
        kind: z.enum(['production', 'finished', 'raw', 'scrap', 'transit']),
        locations: z.array(code).max(2000),
      }),
    )
    .min(2)
    .max(40),
  roles: z.record(z.array(z.enum(['meo', 'store', 'approver'])).max(3)),
});

/** Ugyanazokat a szabályokat a PDA és a szerver is ellenőrzi (kézi kiválasztásnál és vonalkódolvasásnál is). */
export function validateMove(type: z.infer<typeof moveInput>['type'], lines: MoveLineInput[], config: WmsConfig) {
  const wh = (c: string) => config.warehouses.find(w => w.code === c);
  for (const l of lines) {
    const from = l.fromWh ? wh(l.fromWh) : null,
      to = l.toWh ? wh(l.toWh) : null;
    if (l.fromWh && !from) return `Ismeretlen forrásraktár: ${l.fromWh}`;
    if (l.toWh && !to) return `Ismeretlen célraktár: ${l.toWh}`;
    if (type === 'receipt' && (!to || l.fromWh)) return 'Betárolásnál csak célraktár adható meg.';
    if (['transfer', 'dispatch', 'arrive', 'return', 'scrap'].includes(type) && (!from || !to))
      return 'Áttárolásnál forrás- és célraktár is kell.';
    if (['issue', 'consume'].includes(type) && !from) return 'Kiadásnál forrásraktár kell.';
    if (type === 'dispatch' && to?.kind !== 'transit') return 'Az indított áttárolás az Úton raktárba kerül.';
    if (type === 'arrive' && from?.kind !== 'transit') return 'Beérkezést csak úton lévő árura lehet igazolni.';
    if (type === 'scrap' && to?.kind !== 'scrap') return 'Selejtezésnél a cél a selejtraktár.';
    if (l.fromWh && l.toWh && l.fromWh === l.toWh && l.fromLoc === l.toLoc)
      return `${l.sku}: a forrás és a cél ugyanaz.`;
    if (to && to.locations.length && to.kind !== 'transit' && !l.toLoc)
      return `${to.name}: tárhelyet is meg kell adni.`;
    if (to && l.toLoc && to.locations.length && !to.locations.includes(l.toLoc))
      return `Ismeretlen tárhely: ${l.toLoc}`;
  }
  return null;
}

// ---------- Bizonylat-import (Excel) ----------
const col = (row: Record<string, unknown>, names: string[]) => {
  for (const [k, v] of Object.entries(row))
    if (
      names.includes(
        k
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .toLowerCase()
          .replace(/[^a-z]/g, ''),
      )
    )
      return v;
  return undefined;
};
/**
 * Kiszállítási vagy beérkezési bizonylatok Excelből: soronként Bizonylatszám, Vevő/Szállító, Cikkszám, Megnevezés,
 * Mennyiség, Mértékegység. Bizonylatonként egy feladat lesz.
 */
export function docsFromRows(rows: Record<string, unknown>[], type: 'ship' | 'receipt'): TaskInput[] {
  const byDoc = new Map<string, TaskInput>();
  for (const r of rows) {
    const doc = String(col(r, ['bizonylat', 'bizonylatszam', 'szallitolevel', 'rendelesszam', 'doc']) ?? '').trim();
    const sku = String(col(r, ['cikkszam', 'cikk', 'sku']) ?? '').trim();
    const qty = parseQty(String(col(r, ['mennyiseg', 'menny', 'qty', 'db']) ?? ''));
    if (!doc || !sku || !qty || qty <= 0) continue;
    const t = byDoc.get(doc) ?? {
      type,
      doc,
      partner: String(col(r, ['vevo', 'szallito', 'partner', 'ugyfel']) ?? '').trim(),
      fromWh: type === 'ship' ? 'KESZ' : '',
      toWh: type === 'receipt' ? 'ALAP' : '',
      note: '',
      lines: [],
    };
    t.lines.push({
      sku,
      name: String(col(r, ['megnevezes', 'nev', 'termek', 'name']) ?? '').trim(),
      unit: String(col(r, ['mertekegyseg', 'me', 'unit']) ?? 'db').trim() || 'db',
      qty,
      lot: '',
    });
    byDoc.set(doc, t);
  }
  return [...byDoc.values()];
}

// ---------- Áttárolásra vár: cikkenkénti összesítés ----------
export type TransferGroup = {
  key: string;
  sku: string;
  name: string;
  unit: string;
  fromWh: string;
  toWh: string;
  qty: number;
  tasks: WmsTask[];
};
/** A nyitott áttárolási feladatok cikkenként (és útvonalanként) összesítve: a raktárosnak a darabszám a lényeg. */
export function transferGroups(tasks: WmsTask[]): TransferGroup[] {
  const m = new Map<string, TransferGroup>();
  for (const t of tasks)
    if (t.type === 'transfer' && (t.status === 'open' || t.status === 'ready'))
      for (const l of t.lines) {
        const left = remaining(l);
        if (left <= 0) continue;
        const key = [l.sku, t.fromWh, t.toWh].join('|');
        const g = m.get(key) ?? {
          key,
          sku: l.sku,
          name: l.name,
          unit: l.unit,
          fromWh: t.fromWh,
          toWh: t.toWh,
          qty: 0,
          tasks: [],
        };
        g.qty = round(g.qty + left);
        if (!g.tasks.includes(t)) g.tasks.push(t);
        m.set(key, g);
      }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'hu') || a.sku.localeCompare(b.sku));
}
/** Az átvett mennyiség szétosztása a feladatok között, a legrégebbi ellenőrzéstől kezdve (tételenként egy mozgássor). */
export function allocateTransfer(g: TransferGroup, qty: number): MoveLineInput[] {
  if (qty <= 0) throw Error(`${g.sku}: add meg az átvitt mennyiséget.`);
  if (qty > g.qty + 0.0005)
    throw Error(`${g.sku}: legfeljebb ${fmtQty(g.qty, g.unit)} vihető át (ennyi van ellenőrizve).`);
  let left = round(qty);
  const out: MoveLineInput[] = [];
  for (const t of [...g.tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt)))
    for (const l of t.lines) {
      if (left <= 0 || l.sku !== g.sku) continue;
      const take = Math.min(left, remaining(l));
      if (take <= 0) continue;
      out.push({
        sku: l.sku,
        name: l.name,
        unit: l.unit,
        lot: l.lot,
        qty: take,
        fromWh: t.fromWh,
        fromLoc: '',
        toWh: t.toWh,
        toLoc: '',
        taskId: t.id,
        manual: false,
      });
      left = round(left - take);
    }
  return out;
}
