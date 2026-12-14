// Karelőzmény: a régi Excel-alapú öntéstervekből (pl. „Öntésterv 2026.xlsx”, „ÖNTÉS 2022.xlsx”) kiolvassa,
// melyik termék melyik öntőkaron volt. A szürke karoszlopokban a kar kódja áll (F1–F5 = Ferry-1–5, O1–O3 = Orex-1–3,
// RA–RC = RisingSun-A–C); a kód sorától a következő kódig tartó sorok a kar szerszámhelyei, a tőle jobbra lévő
// cellák (a következő karoszlopig) a napi termékek. Erre épül az öntéstervező automatikus beosztása.
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { arms, monday, weekDays, type Plan, type State } from './model';
import { catalogItems, searchKey, type CatalogItem } from './catalog';
import type { DemandResult } from './orders';
import { planRows, rowKey } from './planner-rows';
import { productKey } from './plan-align';

XLSX.set_cptable(cptable);
import { rankedArms, usableArms, type ArmCounts } from './arm-rank';
export { armShapes, rankedArms, usableArms, type ArmCounts } from './arm-rank';
const CODE = /^\s*(ferry|f|orex|o|rising\s*sun|risingsun|rs|r)\s*[-.]?\s*([1-5a-c])\s*$/i;
/** Kar kódja (F1, Ferry 1, O3, RA…) → a program karazonosítója (Ferry-1, Orex-3, RisingSun-A…). */
export function armFromCode(value: unknown): string | null {
  const m = String(value ?? '').match(CODE);
  if (!m) return null;
  const machine = m[1].toLowerCase(),
    n = m[2].toUpperCase();
  const id = machine.startsWith('f')
    ? 'Ferry-' + n
    : machine.startsWith('o')
      ? 'Orex-' + n
      : 'RisingSun-' + (/\d/.test(n) ? 'ABC'[Number(n) - 1] : n);
  return arms.some(a => a.id === id) ? id : null;
}
/** Név-kulcs a párosításhoz: ékezet, írásjel, szóköz és „TEST ” előtag nélkül. */
export const armNameKey = (s: string) =>
  searchKey(
    s
      .replace(/õ/g, 'ő')
      .replace(/û/g, 'ű')
      .replace(/^\s*test\s+/i, ''),
  ).replace(/[^a-z0-9]/g, '');
const skip = (v: string) => !v || v.length < 3 || /^[\d\s.,/x×-]*(kg|db)?$/i.test(v) || !/[a-z]/i.test(v);

export type ArmHistory = Map<string, { name: string; arms: ArmCounts; total: number }>;
/** Egy munkalap rácsa → termék (névkulcs) → karonkénti előfordulás. */
export function parseArmGrid(grid: unknown[][], into: ArmHistory = new Map()): ArmHistory {
  const width = Math.max(0, ...grid.map(r => r.length));
  const codeCols: number[] = [];
  for (let c = 0; c < width; c++) if (grid.filter(r => armFromCode(r[c])).length >= 2) codeCols.push(c);
  codeCols.forEach((col, k) => {
    const end = codeCols[k + 1] ?? width;
    let arm: string | null = null;
    for (const row of grid) {
      arm = armFromCode(row[col]) ?? arm;
      if (!arm) continue;
      for (let c = col + 1; c < end; c++) {
        const name = String(row[c] ?? '')
          .replace(/\s+/g, ' ')
          .trim();
        if (skip(name) || armFromCode(name)) continue;
        const key = armNameKey(name);
        if (!key) continue;
        const e = into.get(key) ?? { name, arms: {}, total: 0 };
        e.arms[arm] = (e.arms[arm] ?? 0) + 1;
        e.total++;
        into.set(key, e);
      }
    }
  });
  return into;
}
/** Excel-fájl(ok) → karelőzmény (minden munkalap). */
export function readArmHistoryWorkbook(bytes: ArrayBuffer, into: ArmHistory = new Map()): ArmHistory {
  const book = XLSX.read(bytes, { type: 'array', cellDates: false });
  const before = into.size;
  let found = false;
  for (const sn of book.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sn], { header: 1, defval: '', raw: false });
    const n = [...into.values()].reduce((s, e) => s + e.total, 0);
    parseArmGrid(grid, into);
    if ([...into.values()].reduce((s, e) => s + e.total, 0) > n) found = true;
  }
  if (!found && into.size === before) throw Error('Nem találtam karoszlopot (F1, F2… O1… RA…) az öntésterv-Excelben.');
  return into;
}

export type ArmImportPlan = {
  items: CatalogItem[];
  matched: { name: string; arms: [string, number][] }[];
  unmatched: string[];
  names: number;
  cells: number;
};
/** Párosítás a termékekkel név szerint; a karelőzmény a termék „arms” mezőjébe kerül (felülírja a régit). */
export function planArmImport(
  state: Pick<State, 'catalog' | 'products' | 'orderData'>,
  history: ArmHistory,
  newId: () => string,
): ArmImportPlan {
  const current = state.catalog ?? [],
    items: CatalogItem[] = [],
    matched: ArmImportPlan['matched'] = [],
    unmatched: string[] = [];
  for (const p of catalogItems(state.catalog, state.products).filter(x => x.kind === 'product')) {
    const h = history.get(armNameKey(p.name));
    if (!h) {
      unmatched.push(p.name);
      continue;
    }
    const isNew = !current.some(c => c.id === p.id);
    items.push({
      ...(isNew ? { id: newId(), kind: 'product' as const, toolIds: [], note: '', attachments: [] } : p),
      name: p.name,
      sku: p.sku,
      arms: { ...h.arms },
    });
    matched.push({ name: p.name, arms: rankedArms(h.arms) });
  }
  // a jóváhagyott gyártási lista még törzsadat nélküli tételei új termékként, karelőzménnyel
  const known = new Set(catalogItems(state.catalog, state.products).map(p => armNameKey(p.name))),
    usedSku = new Set(current.filter(p => p.kind === 'product' && p.sku).map(p => searchKey(p.sku)));
  for (const row of state.orderData?.active?.rows ?? []) {
    const key = armNameKey(row.name),
      h = history.get(key);
    if (!h || known.has(key)) continue;
    known.add(key);
    const sku = row.skus.find(s => s && !usedSku.has(searchKey(s))) ?? '';
    if (sku) usedSku.add(searchKey(sku));
    items.push({
      id: newId(),
      kind: 'product',
      sku,
      name: row.name,
      toolIds: [],
      note: '',
      attachments: [],
      arms: { ...h.arms },
    });
    matched.push({ name: row.name + ' (új termék a gyártási listáról)', arms: rankedArms(h.arms) });
  }
  return {
    items,
    matched,
    unmatched,
    names: history.size,
    cells: [...history.values()].reduce((n, e) => n + e.total, 0),
  };
}

import { defaultDailyQty } from './arm-rank';
export { defaultDailyQty } from './arm-rank';
export type AutoCastingResult = {
  plans: Plan[];
  placed: { name: string; arm: string; row: number; dates: string[]; qty: number; continued: boolean }[];
  partial: { name: string; missing: number }[];
  skipped: { name: string; reason: string }[];
};
const dayBefore = (d: string, n: number) =>
  new Date(Date.parse(d + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
/**
 * Automatikus beosztás a hétre: a kijelölt (vagy minden pipálatlan), még tervezendő tétel
 * 1. ha az elmúlt két hétben már ment valamelyik karon, ugyanazon a karon és szerszámhelyen folytatódik (nincs
 *    szerszámcsere, ha a hely közben szabad maradt);
 * 2. különben a karelőzmény szerinti karra, szabad szerszámhelyre, egymást követő napokra kerül.
 * Napi darab: a sorban megadott érték, különben RisingSun 3, Ferry/Orex 7. Egy szerszám egy napon csak egy helyen.
 * Szerszámcsere csak délelőtt: egy szerszámhelyen egy napon egy termék, az új termék mindig nap elején (délelőtt)
 * kezd, a délutáni műszakra nem kerül csere. A meglévő tervtételek nem változnak.
 */
export function autoCastingPlan(
  state: State,
  week: string,
  dates: string[],
  results: DemandResult[],
  opts: {
    from: string;
    checked?: Record<string, boolean>;
    keys?: string[];
    dailyQty?: Record<string, number>;
    at?: string;
    newId?: () => string;
  } = { from: week },
): AutoCastingResult {
  const days = dates.filter(d => d >= opts.from && monday(d) === week).sort();
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const at = opts.at ?? new Date().toISOString();
  const tools = (state.catalog ?? []).filter(t => t.kind === 'tool');
  const occupied = new Set<string>(),
    moldBusy = new Set<string>(),
    rows = new Map<string, number>();
  for (const arm of arms) {
    const layout = planRows(state.plans, weekDays(week), arm.id, state.plannerRows?.[rowKey(week, arm.id)] ?? 1);
    rows.set(arm.id, layout.count);
    for (const p of state.plans)
      if (p.arm === arm.id && layout.positions.has(p.id))
        occupied.add(arm.id + '|' + layout.positions.get(p.id) + '|' + p.date);
  }
  for (const p of state.plans) if (p.mold) moldBusy.add(p.mold + '|' + p.date);
  const selected = opts.keys ? new Set(opts.keys) : null;
  const out: AutoCastingResult = { plans: [], placed: [], partial: [], skipped: [] };
  if (!days.length) return out;
  const lookback = dayBefore(days[0], 14);
  // a termelésből frissített tétel „TEST …” néven és 2-es cikkszámmal szerepel, a gyártási lista sima néven:
  // a név a „TEST” előtag nélkül is egyezik
  const matcher = (r: DemandResult) => {
    const name = r.product?.name ?? r.row.name;
    return (p: Plan) =>
      p.demandKey === r.row.key ||
      (r.product ? p.productId === r.product.id : false) ||
      p.product === name ||
      productKey(p.product) === productKey(name);
  };
  // előbb a folytatódó termékek (a szerszámuk a helyén marad), utána az újak – így új termék nem foglalja el
  // egy már futó termék szerszámhelyét
  const running = (r: DemandResult) => {
    const m = matcher(r);
    return state.plans.some(p => m(p) && p.date >= lookback && p.date <= days.at(-1)!);
  };
  const ordered = [...results.filter(running), ...results.filter(r => !running(r))];
  for (const r of ordered) {
    const name = r.product?.name ?? r.row.name;
    if (selected ? !selected.has(r.row.key) : opts.checked?.[r.row.key]) continue;
    if (!r.remaining || r.remaining <= 0) {
      if (selected) out.skipped.push({ name, reason: 'nincs még tervezendő mennyiség' });
      continue;
    }
    const product = r.product;
    const mine = matcher(r);
    // folytatás: a termék legutóbbi tervtétele az elmúlt két hétben (a hét első tervezhető napja előtt vagy aznap)
    const prev = [...state.plans, ...out.plans]
      .filter(p => mine(p) && p.date >= lookback && p.date <= days.at(-1)!)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const prevRow = prev
      ? (planRows(state.plans, weekDays(monday(prev.date)), prev.arm).positions.get(prev.id) ?? prev.row ?? 0)
      : -1;
    const ranked = usableArms(product?.arms);
    const candidates: [string, number][] = prev
      ? [[prev.arm, 0], ...ranked.filter(([a]) => a !== prev.arm).map(([a], i): [string, number] => [a, i + 1])]
      : ranked.map(([a], i): [string, number] => [a, i]);
    if (!candidates.length) {
      out.skipped.push({ name, reason: 'nincs karelőzmény és előző heti terv sem' });
      continue;
    }
    const tool = product?.toolIds.length === 1 ? tools.find(t => t.id === product.toolIds[0]) : undefined;
    const mold = prev?.mold || (tool ? tool.sku + ' · ' + tool.name : '');
    const qtyFor = (arm: string) => Math.max(1, Math.min(500, opts.dailyQty?.[r.row.key] ?? defaultDailyQty(arm)));
    // a folytatás akkor csere nélküli, ha a szerszámhely az előző tervtétel óta szabad maradt
    const firstAfterPrev = prev ? days.find(d => d > prev.date) : undefined;
    const slotStayedFree = (arm: string, row: number, start: string) =>
      !!prev &&
      arm === prev.arm &&
      row === prevRow &&
      start === firstAfterPrev &&
      !state.plans.some(p => p.arm === arm && (p.row ?? 0) === row && p.date > prev.date && p.date < start && !mine(p));
    let best: { arm: string; row: number; run: string[]; score: number; continued: boolean } | null = null;
    for (const [arm, rank] of candidates) {
      const need = Math.ceil(r.remaining / qtyFor(arm));
      for (let row = 0; row < (rows.get(arm) ?? 1); row++)
        for (let i = 0; i < days.length; i++) {
          const run: string[] = [];
          for (let j = i; j < days.length && run.length < need; j++) {
            const d = days[j];
            if (occupied.has(arm + '|' + row + '|' + d) || (mold && moldBusy.has(mold + '|' + d))) break;
            run.push(d);
          }
          if (!run.length) continue;
          const continued = slotStayedFree(arm, row, run[0]);
          const score = (continued ? 100000 : 0) + run.length * 1000 - rank * 50 - i;
          if (!best || score > best.score) best = { arm, row, run, score, continued };
        }
    }
    if (!best) {
      out.partial.push({ name, missing: r.remaining });
      continue;
    }
    const { arm, row, run, continued } = best as NonNullable<typeof best>;
    const qty = qtyFor(arm);
    let left = r.remaining;
    run.forEach((date, i) => {
      const q = Math.min(qty, left);
      left -= q;
      const change = i === 0 && !continued;
      out.plans.push({
        id: newId(),
        row,
        date,
        arm,
        side: prev && continued ? prev.side : '1. oldal',
        product: name,
        ...(product
          ? { productId: product.id, sku: product.sku }
          : r.row.skus.length === 1
            ? { sku: r.row.skus[0] }
            : {}),
        mold,
        qty: q,
        change,
        note: change
          ? 'Automatikus beosztás · szerszámcsere délelőtt'
          : continued && i === 0
            ? 'Automatikus beosztás · folytatás (' + prev!.date + ')'
            : 'Automatikus beosztás',
        prep: change ? 'Előkészítendő' : (prev?.prep ?? 'Előkészítendő'),
        done: false,
        demandDetached: false,
        demandKey: r.row.key,
        demandSkus: r.row.skus,
        updatedAt: at,
      });
      occupied.add(arm + '|' + row + '|' + date);
      if (mold) moldBusy.add(mold + '|' + date);
    });
    out.placed.push({ name, arm, row, dates: run, qty, continued });
    if (left > 0) out.partial.push({ name, missing: left });
  }
  return out;
}
