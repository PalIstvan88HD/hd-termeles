import { norm, type Actual, type ImportBatch } from './model.ts';
import { validReportRange } from './report.ts';
export const isAfterwork = (r: Actual) => norm(r.arm) === 'utomunka-1';
/** Azonos jelentésű munkafázisok egy néven: „Dabas-készremunkálás” = „Készremunkálás-műanyag” = „Készremunkálás”. */
export function canonicalPhase(phase: string) {
  const k = norm(phase).replace(/[^a-z]/g, '');
  return k.includes('keszremunkalas') && (k.includes('dabas') || k.includes('muanyag')) ? 'Készremunkálás' : phase;
}
const withPhase = (r: Actual) => (r.phase ? { ...r, phase: canonicalPhase(r.phase) } : r);
export function mergeAfterwork(base: Actual[], imports: ImportBatch[], seedIds: string[] = []) {
  const dates = new Set([...base.map(r => r.date), ...imports.flatMap(b => b.dates)]);
  const result: Actual[] = [];
  const totals = (rows: Actual[]) => {
    const sums = new Map<string, number>();
    for (const r of rows) sums.set(r.kind, (sums.get(r.kind) ?? 0) + r.qty);
    return JSON.stringify([...sums].sort());
  };
  for (const date of dates) {
    const historical = base.filter(r => r.date === date),
      batch = imports.findLast(b => b.dates.includes(date));
    if (!batch) {
      result.push(...historical);
      continue;
    }
    const rows = batch.records.filter(r => r.date === date && isAfterwork(r));
    const seedMatches =
      batch.employeeColumn !== false &&
      seedIds.includes(batch.id) &&
      !rows.some(r => r.employee !== undefined) &&
      totals(historical) === totals(rows);
    result.push(...(seedMatches ? historical : rows));
  }
  return result.map(withPhase);
}
export function afterworkRows(records: Actual[], from: string, to: string, employee = '', phase = '') {
  if (!validReportRange(from, to)) return [];
  const rows = records
    .map(withPhase)
    .filter(
      r =>
        isAfterwork(r) &&
        r.date >= from &&
        r.date <= to &&
        (!employee || (r.employee?.trim() || 'Nincs megadva') === employee) &&
        (!phase || (r.phase || r.kind) === phase),
    );
  const groups = new Map<string, Actual>();
  for (const r of rows) {
    const key = JSON.stringify([r.date, r.employee?.trim() || '', r.product, r.phase || r.kind, r.customer ?? '']);
    const v = groups.get(key) ?? { ...r, qty: 0, scrap: 0 };
    v.qty += r.qty;
    v.scrap += r.scrap;
    groups.set(key, v);
  }
  return [...groups.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || (a.employee ?? '').localeCompare(b.employee ?? '', 'hu'),
  );
}
export function afterworkSeries(rows: Actual[], group: 'date' | 'employee' | 'phase') {
  const result = new Map<string, number>();
  for (const r of rows) {
    const key =
      group === 'date' ? r.date : group === 'employee' ? r.employee?.trim() || 'Nincs megadva' : r.phase || r.kind;
    result.set(key, (result.get(key) ?? 0) + r.qty);
  }
  return [...result].sort((a, b) => a[0].localeCompare(b[0], 'hu')).map(([label, value]) => ({ label, value }));
}
