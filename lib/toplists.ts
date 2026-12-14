import { arms, type Actual, type ImportBatch } from './model';
import { isAfterwork } from './afterwork';
import { employeeKey, type EmployeeRecord, resolveEmployeeDay } from './employees';
import { filterProduction, periodRows } from './report';
import { isOperationName, isLidProduct } from './product-classification';
export type RankedItem = { name: string; qty: number; rank: number };
export type RankList = {
  id: string;
  title: string;
  unit: string;
  items: RankedItem[];
  missingQty: number;
  total: number;
};
const clean = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ');
function rank(rows: { name: string; qty: number }[], id: string, title: string, unit: string): RankList {
  const sums = new Map<string, { name: string; qty: number }>();
  let missingQty = 0,
    total = 0;
  for (const r of rows) {
    if (!r.qty) continue;
    total += r.qty;
    const name = clean(r.name);
    if (!name) {
      missingQty += r.qty;
      continue;
    }
    const key = employeeKey(name),
      v = sums.get(key) ?? { name, qty: 0 };
    v.qty += r.qty;
    sums.set(key, v);
  }
  return {
    id,
    title,
    unit,
    total,
    missingQty,
    items: [...sums.values()]
      .filter(r => r.qty > 0)
      .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'hu'))
      .slice(0, 10)
      .map((v, i) => ({ ...v, rank: i + 1 })),
  };
}
export function employeeRange(
  base: EmployeeRecord[],
  imports: ImportBatch[],
  from: string,
  to: string,
  seedIds: string[] = [],
) {
  const byDate = new Map<string, EmployeeRecord[]>();
  for (const r of base) {
    if (r.date < from || r.date > to) continue;
    const list = byDate.get(r.date) ?? [];
    list.push(r);
    byDate.set(r.date, list);
  }
  const dates = [
    ...new Set([...byDate.keys(), ...imports.flatMap(b => b.dates.filter(d => d >= from && d <= to))]),
  ].sort();
  return dates.flatMap(date => resolveEmployeeDay(byDate.get(date) ?? [], imports, date, seedIds).records);
}
export function productRange(base: Actual[], imports: ImportBatch[], from: string, to: string, seedIds: string[] = []) {
  const byDate = new Map<string, Actual[]>();
  for (const r of base) {
    if (r.date < from || r.date > to) continue;
    const rows = byDate.get(r.date) ?? [];
    rows.push(r);
    byDate.set(r.date, rows);
  }
  const dates = [
    ...new Set([...byDate.keys(), ...imports.flatMap(b => b.dates.filter(d => d >= from && d <= to))]),
  ].sort();
  return dates.flatMap(date => {
    const historical = byDate.get(date) ?? [],
      batch = imports.findLast(b => b.dates.includes(date));
    if (!batch) return historical;
    const rows = batch.records.filter(r => r.date === date && r.kind === 'Termék' && arms.some(a => a.id === r.arm));
    const fingerprint = (rs: Actual[]) =>
      JSON.stringify(arms.map(a => [a.id, rs.filter(r => r.arm === a.id).reduce((n, r) => n + r.qty, 0)]));
    return seedIds.includes(batch.id) &&
      rows.every(r => !r.product.trim()) &&
      fingerprint(rows) === fingerprint(historical)
      ? historical
      : rows;
  });
}
export function buildToplists(
  products: Actual[],
  afterwork: Actual[],
  employees: EmployeeRecord[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
) {
  const cast = filterProduction(products, from, to, machine, arm).filter(
      r => r.kind === 'Termék' && !isOperationName(r.product) && !isLidProduct(r.product),
    ),
    after = afterwork.filter(r => r.date >= from && r.date <= to && isAfterwork(r)),
    afterProducts = after.filter(r => !isOperationName(r.product) && !isLidProduct(r.product));
  const ids = new Set(
    arms.filter(a => (machine === 'Mind' || a.machine === machine) && (arm === 'Mind' || a.id === arm)).map(a => a.id),
  );
  const workers = employees.filter(r => r.date >= from && r.date <= to && ids.has(r.arm));
  return [
    rank(
      cast.map(r => ({ name: r.product, qty: r.qty })),
      'products',
      'Top 10 öntött termék',
      'db',
    ),
    rank(
      afterProducts.map(r => ({ name: r.product, qty: r.qty })),
      'afterwork-products',
      'Top 10 utómunka-termék',
      'műveleti db',
    ),
    rank(
      workers.filter(r => r.kind === 'Termék').map(r => ({ name: r.employee, qty: r.qty })),
      'employees',
      'Top 10 kolléga · öntött termék',
      'db',
    ),
    rank(
      after.map(r => ({ name: r.employee ?? '', qty: r.qty })),
      'afterwork-employees',
      'Top 10 kolléga · utómunka',
      'műveleti db',
    ),
    rank(
      workers.filter(r => r.kind === 'Kemencébe küldés').map(r => ({ name: r.arm, qty: r.qty })),
      'arms',
      'Top 10 öntőkar · beküldött karszám',
      'kar',
    ),
    rank(
      workers.filter(r => r.kind === 'Kemencébe küldés').map(r => ({ name: r.employee, qty: r.qty })),
      'employee-loads',
      'Top 10 kolléga · karszám',
      'kar',
    ),
    rank(
      workers.filter(r => r.kind === 'Szerszámcsere').map(r => ({ name: r.arm, qty: r.qty })),
      'tool-arms',
      'Top 10 szerszámcsere · karonként',
      'csere',
    ),
    rank(
      workers.filter(r => r.kind === 'Szerszámcsere').map(r => ({ name: r.employee, qty: r.qty })),
      'tool-employees',
      'Top 10 szerszámcsere · kollégánként',
      'csere',
    ),
  ];
}
/** Csapat szerinti toplista: a sorokat a dolgozó csapatához rendeljük (teamOf), csapat nélkül kimarad. */
export function teamRank(
  employees: EmployeeRecord[],
  from: string,
  to: string,
  kind: string,
  teamOf: (r: EmployeeRecord) => string | undefined,
  id: string,
  title: string,
  unit: string,
  machine = 'Mind',
) {
  const ids = new Set(arms.filter(a => machine === 'Mind' || a.machine === machine).map(a => a.id));
  return rank(
    employees
      .filter(r => r.date >= from && r.date <= to && r.kind === kind && ids.has(r.arm))
      .map(r => ({ name: teamOf(r) ?? '', qty: r.qty })),
    id,
    title,
    unit,
  );
}

export type LidReport = {
  castTotal: number;
  afterworkTotal: number;
  monthly: { month: string; cast: number; afterwork: number }[];
  products: { name: string; cast: number; afterwork: number }[];
};
export function buildLidReport(
  products: Actual[],
  afterwork: Actual[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
): LidReport {
  const cast = filterProduction(products, from, to, machine, arm).filter(
      r => r.kind === 'Termék' && isLidProduct(r.product),
    ),
    after = afterwork.filter(r => r.date >= from && r.date <= to && isAfterwork(r) && isLidProduct(r.product)),
    types = new Map<string, { name: string; cast: number; afterwork: number }>();
  for (const [rows, metric] of [
    [cast, 'cast'],
    [after, 'afterwork'],
  ] as const)
    for (const r of rows) {
      if (!r.qty) continue;
      const name = clean(r.product),
        key = employeeKey(name),
        v = types.get(key) ?? { name, cast: 0, afterwork: 0 };
      v[metric] += r.qty;
      types.set(key, v);
    }
  return {
    castTotal: cast.reduce((n, r) => n + r.qty, 0),
    afterworkTotal: after.reduce((n, r) => n + r.qty, 0),
    monthly: periodRows(cast, from, to, 'month', machine, arm).map(p => ({
      month: p.key,
      cast: cast.filter(r => r.date.startsWith(p.key)).reduce((n, r) => n + r.qty, 0),
      afterwork: after.filter(r => r.date.startsWith(p.key)).reduce((n, r) => n + r.qty, 0),
    })),
    products: [...types.values()].sort(
      (a, b) => b.cast - a.cast || b.afterwork - a.afterwork || a.name.localeCompare(b.name, 'hu'),
    ),
  };
}
