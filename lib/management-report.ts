import type { Actual } from './model.ts';
import { productionTotal, filterProduction, periodRows, validReportRange } from './report.ts';
import { materialTotal, type MaterialBatch } from './materials.ts';
import { isAfterwork } from './afterwork.ts';
export type ManagementMetric = 'loads' | 'products' | 'kg' | 'afterwork';
export const managementMetrics: Record<ManagementMetric, { name: string; unit: string; color: string }> = {
  loads: { name: 'Karszám', unit: 'alkalom', color: '#2275b7' },
  products: { name: 'Termékdarabszám', unit: 'db', color: '#20976b' },
  kg: { name: 'Alapanyag', unit: 'kg', color: '#9252aa' },
  afterwork: { name: 'Utómunka', unit: 'műveleti db', color: '#d48622' },
};
export function managementTotal(
  records: Actual[],
  materials: MaterialBatch[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
) {
  const total = productionTotal(filterProduction(records, from, to, machine, arm)),
    after = validReportRange(from, to) ? records.filter(r => r.date >= from && r.date <= to && isAfterwork(r)) : [],
    material = validReportRange(from, to)
      ? materialTotal(materials, from, to)
      : { kg: 0, hasData: false, partial: false, coveredDays: 0, days: 0 };
  return {
    ...total,
    kg: material.kg,
    hasKg: material.hasData,
    materialPartial: material.partial,
    materialDays: material.coveredDays,
    afterwork: after.reduce((n, r) => n + r.qty, 0),
    hasAfterwork: after.length > 0,
    afterworkDays: new Set(after.map(r => r.date)).size,
  };
}
export function managementMonths(
  records: Actual[],
  materials: MaterialBatch[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
) {
  return periodRows(records, from, to, 'month', machine, arm).map(p => {
    const t = managementTotal(records, materials, p.from, p.to, machine, arm);
    return {
      ...p,
      ...t,
      loadsValue: t.hasLoads ? t.loads : null,
      productsValue: t.hasProducts ? t.products : null,
      kgValue: t.hasKg ? t.kg : null,
      afterworkValue: t.hasAfterwork ? t.afterwork : null,
    };
  });
}
export function sameMonthYears(
  records: Actual[],
  materials: MaterialBatch[],
  from: string,
  to: string,
  month: number,
  day: number,
  machine = 'Mind',
  arm = 'Mind',
) {
  if (!validReportRange(from, to)) return [];
  const rows: ReturnType<typeof managementMonths> = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    const m = String(month).padStart(2, '0'),
      endDay = Math.min(day, new Date(Date.UTC(y, month, 0)).getUTCDate()),
      start = `${y}-${m}-01`,
      end = `${y}-${m}-${String(endDay).padStart(2, '0')}`;
    if (end < from || start > to) continue;
    const selectedFrom = start < from ? from : start,
      selectedTo = end > to ? to : end;
    rows.push(...managementMonths(records, materials, selectedFrom, selectedTo, machine, arm));
  }
  return rows;
}
/** Napi bontás (legfeljebb 92 nap): csak a tényadatos napok. */
export function managementDays(
  records: Actual[],
  materials: MaterialBatch[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
) {
  if (!validReportRange(from, to)) return [];
  const out: ReturnType<typeof managementMonths> = [];
  const dates = new Set(records.filter(r => r.date >= from && r.date <= to).map(r => r.date));
  for (const d of [...dates].sort().slice(0, 92)) {
    const base = periodRows(records, d, d, 'month', machine, arm)[0];
    if (!base) continue;
    const t = managementTotal(records, materials, d, d, machine, arm);
    if (!t.hasLoads && !t.hasProducts && !t.hasAfterwork) continue;
    out.push({
      ...base,
      key: d,
      from: d,
      to: d,
      ...t,
      loadsValue: t.hasLoads ? t.loads : null,
      productsValue: t.hasProducts ? t.products : null,
      kgValue: t.hasKg ? t.kg : null,
      afterworkValue: t.hasAfterwork ? t.afterwork : null,
    });
  }
  return out;
}
export function managementYears(
  records: Actual[],
  materials: MaterialBatch[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
) {
  return periodRows(records, from, to, 'year', machine, arm).map(p => {
    const t = managementTotal(records, materials, p.from, p.to, machine, arm);
    return {
      ...p,
      ...t,
      loadsValue: t.hasLoads ? t.loads : null,
      productsValue: t.hasProducts ? t.products : null,
      kgValue: t.hasKg ? t.kg : null,
      afterworkValue: t.hasAfterwork ? t.afterwork : null,
    };
  });
}
export function metricDifference(a: number | null, b: number | null) {
  if (a === null || b === null) return { difference: null, percent: null };
  return { difference: b - a, percent: a === 0 ? (b === 0 ? 0 : null) : ((b - a) / Math.abs(a)) * 100 };
}
