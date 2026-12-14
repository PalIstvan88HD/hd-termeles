import { arms, type Actual, type ImportBatch } from './model.ts';
import { isLidProduct } from './product-classification.ts';

export type HistoryData = {
  version: string;
  source: string;
  sourceRows: number;
  firstDate: string;
  lastDate: string;
  dates: string[];
  records: Actual[];
};
export type ProductionTotal = {
  loads: number;
  products: number;
  changes: number;
  hasData: boolean;
  hasLoads: boolean;
  hasProducts: boolean;
  hasChanges: boolean;
  days: number;
};

// A complete daily reimport replaces that date in the historical base; it never adds twice.
export function mergeActuals(history: Actual[], batches: ImportBatch[]): Actual[] {
  const overridden = new Set(batches.flatMap(b => b.dates));
  return [...history.filter(r => !overridden.has(r.date)), ...batches.flatMap(b => b.records)];
}

export function productionTotal(records: Actual[]): ProductionTotal {
  return records.reduce<ProductionTotal>(
    (v, r) => {
      if (r.kind === 'Kemencébe küldés') {
        v.loads += r.qty;
        v.hasLoads = true;
      }
      // a külön öntött fedél nem számít leöntött darabnak (a kimutatásokban csak a test szerepel)
      if (r.kind === 'Termék' && !isLidProduct(r.product)) {
        v.products += r.qty;
        v.hasProducts = true;
      }
      if (r.kind === 'Szerszámcsere') {
        v.changes += r.qty;
        v.hasChanges = true;
      }
      return v;
    },
    {
      loads: 0,
      products: 0,
      changes: 0,
      hasData: records.length > 0,
      hasLoads: false,
      hasProducts: false,
      hasChanges: false,
      days: new Set(records.map(r => r.date)).size,
    },
  );
}

export type ReportMetric = 'loads' | 'products' | 'changes';
export type ReportGrouping = 'month' | 'year';
export function metricAvailable(total: ProductionTotal, metric: ReportMetric) {
  return metric === 'loads' ? total.hasLoads : metric === 'products' ? total.hasProducts : total.hasChanges;
}
export function validReportRange(from: string, to: string) {
  const valid = (s: string) =>
    Number(s.slice(0, 4)) > 0 &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
  return valid(from) && valid(to) && from <= to;
}
export function filterProduction(records: Actual[], from: string, to: string, machine = 'Mind', arm = 'Mind') {
  if (!validReportRange(from, to)) return [];
  const ids = new Set(
    arms.filter(a => (machine === 'Mind' || a.machine === machine) && (arm === 'Mind' || a.id === arm)).map(a => a.id),
  );
  return records.filter(r => r.date >= from && r.date <= to && ids.has(r.arm));
}
export function periodRows(
  records: Actual[],
  from: string,
  to: string,
  grouping: ReportGrouping = 'month',
  machine = 'Mind',
  arm = 'Mind',
) {
  if (!validReportRange(from, to)) return [];
  const selected = filterProduction(records, from, to, machine, arm);
  const keys: string[] = [];
  if (grouping === 'year') {
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) keys.push(String(y));
  } else {
    let cursor = from.slice(0, 7) + '-01';
    while (cursor.slice(0, 7) <= to.slice(0, 7)) {
      keys.push(cursor.slice(0, 7));
      const d = new Date(cursor + 'T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + 1);
      cursor = d.toISOString().slice(0, 10);
    }
  }
  return keys.map(key => {
    const start = grouping === 'year' ? key + '-01-01' : key + '-01';
    const endDate =
      grouping === 'year'
        ? new Date(Date.UTC(Number(key) + 1, 0, 0, 12))
        : new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0, 12));
    const end = endDate.toISOString().slice(0, 10);
    const periodFrom = from > start ? from : start,
      periodTo = to < end ? to : end;
    const rows = selected.filter(r => r.date.startsWith(key));
    const dataDates = [...new Set(rows.map(r => r.date))].sort();
    return {
      key,
      from: periodFrom,
      to: periodTo,
      partial: periodFrom !== start || periodTo !== end,
      dataFrom: dataDates[0],
      dataTo: dataDates.at(-1),
      ...productionTotal(rows),
    };
  });
}
export function chartSeries(
  records: Actual[],
  from: string,
  to: string,
  grouping: ReportGrouping,
  metric: ReportMetric,
  machine = 'Mind',
  arm = 'Mind',
) {
  return periodRows(records, from, to, grouping, machine, arm).map(p => ({
    ...p,
    value: metricAvailable(p, metric) ? p[metric] : null,
  }));
}
export function rangeCsv(records: Actual[], from: string, to: string, machine = 'Mind', arm = 'Mind') {
  const quote = (v: unknown) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  const rows: unknown[][] = [
    [
      'Hónap',
      'Dátumtól',
      'Dátumig',
      'Gép',
      'Öntőkar',
      'Kemencébe küldött kar (alkalom)',
      'Leöntött termék (db)',
      'Szerszámcsere (alkalom)',
    ],
  ];
  const selected = filterProduction(records, from, to, machine, arm);
  const ids = arms.filter(a => (machine === 'Mind' || a.machine === machine) && (arm === 'Mind' || a.id === arm));
  for (const p of periodRows(selected, from, to)) {
    for (const a of ids) {
      const t = productionTotal(selected.filter(r => r.date.startsWith(p.key) && r.arm === a.id));
      rows.push([
        p.key,
        p.from,
        p.to,
        a.machine,
        a.id,
        t.hasLoads ? t.loads : '',
        t.hasProducts ? t.products : '',
        t.hasChanges ? t.changes : '',
      ]);
    }
    rows.push([
      p.key,
      p.from,
      p.to,
      'Összesen',
      '',
      p.hasLoads ? p.loads : '',
      p.hasProducts ? p.products : '',
      p.hasChanges ? p.changes : '',
    ]);
  }
  return '\uFEFF' + rows.map(r => r.map(quote).join(';')).join('\r\n');
}

export function reportingRows(records: Actual[], year: string, machine = 'Mind', arm = 'Mind') {
  const selectedArms = arms.filter(
    a => (machine === 'Mind' || a.machine === machine) && (arm === 'Mind' || a.id === arm),
  );
  const ids = new Set(selectedArms.map(a => a.id));
  const selected = records.filter(r => r.date.startsWith(year + '-') && ids.has(r.arm));
  const byMonth = Array.from({ length: 12 }, (_, i) => {
    const month = year + '-' + String(i + 1).padStart(2, '0');
    const monthRecords = selected.filter(r => r.date.startsWith(month));
    return {
      month,
      ...productionTotal(monthRecords),
      arms: selectedArms.map(a => ({ ...a, ...productionTotal(monthRecords.filter(r => r.arm === a.id)) })),
    };
  });
  return byMonth;
}

export function monthlyCsv(records: Actual[], year: string, machine = 'Mind', arm = 'Mind') {
  const quote = (v: unknown) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  const rows: unknown[][] = [['Hónap', 'Gép', 'Öntőkar', 'Kemencébe küldött kar (alkalom)', 'Leöntött termék (db)']];
  for (const m of reportingRows(records, year, machine, arm)) {
    for (const a of m.arms)
      rows.push([m.month, a.machine, a.id, a.hasLoads ? a.loads : '', a.hasProducts ? a.products : '']);
    rows.push([m.month, 'Összesen', '', m.hasLoads ? m.loads : '', m.hasProducts ? m.products : '']);
  }
  return '\uFEFF' + rows.map(r => r.map(quote).join(';')).join('\r\n');
}
