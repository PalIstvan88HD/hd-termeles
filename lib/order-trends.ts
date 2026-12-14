import type { DemandFile, RawDemand } from './manufacturing';
export type OrderTrendSnapshot = {
  date: string;
  at: string;
  name: string;
  hash: string;
  qty: number;
  lines: number;
  orders: number | null;
};
const textKey = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');
export function orderSnapshot(file: DemandFile, fallback: string): OrderTrendSnapshot {
  const at = Number.isFinite(Date.parse(file.at)) ? file.at : fallback + 'T12:00:00Z',
    date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(at)),
    ids = new Set(file.rows.map(r => textKey(r.order ?? '')).filter(Boolean));
  return {
    date,
    at,
    name: file.name,
    hash: file.hash,
    qty: file.rows.reduce((n, r) => n + r.qty, 0),
    lines: file.rows.length,
    orders: file.rows.every(r => !!r.order?.trim()) ? ids.size : null,
  };
}
export function captureOrderSnapshot(history: OrderTrendSnapshot[], file: DemandFile, today: string) {
  const next = orderSnapshot(file, today);
  return [...history.filter(p => p.date !== next.date), next].sort((a, b) => a.date.localeCompare(b.date)).slice(-5000);
}
export function monthlyOrderSnapshots(history: OrderTrendSnapshot[]) {
  const result = new Map<string, OrderTrendSnapshot>();
  for (const row of [...history].sort((a, b) => a.at.localeCompare(b.at))) result.set(row.date.slice(0, 7), row);
  return [...result].sort(([a], [b]) => a.localeCompare(b)).map(([month, snapshot]) => ({ month, ...snapshot }));
}
export function datedOrderMonths(rows: RawDemand[], field: 'orderDate' | 'dueDate') {
  const map = new Map<string, { month: string; qty: number; lines: number; ids: Set<string>; missingIds: boolean }>();
  let undatedQty = 0,
    undatedLines = 0;
  for (const row of rows) {
    const date = row[field];
    if (!date) {
      undatedQty += row.qty;
      undatedLines++;
      continue;
    }
    const month = date.slice(0, 7),
      v = map.get(month) ?? { month, qty: 0, lines: 0, ids: new Set<string>(), missingIds: false };
    v.qty += row.qty;
    v.lines++;
    if (row.order?.trim()) v.ids.add(textKey(row.order));
    else v.missingIds = true;
    map.set(month, v);
  }
  return {
    months: [...map.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map(v => ({ month: v.month, qty: v.qty, lines: v.lines, orders: v.missingIds ? null : v.ids.size })),
    undatedQty,
    undatedLines,
  };
}
export function observedTrend(points: { qty: number }[]) {
  const last = points.slice(-3);
  if (last.length < 2) return { direction: 'Nincs elegendő előzmény', difference: null };
  const difference = last.at(-1)!.qty - last[0].qty;
  return { direction: difference > 0 ? 'Növekvő' : difference < 0 ? 'Csökkenő' : 'Változatlan', difference };
}
