import { arms, type Plan } from './model.ts';
export const minimumPlanRows = (arm: string) => (arms.some(a => a.id === arm && a.shape === 'Egyenes') ? 2 : 1);
// Older plans have no row. Allocate them without overwriting explicitly placed tools.
export function planRows(plans: Plan[], dates: string[], arm: string, minimum = 1) {
  const positions = new Map<string, number>();
  let count = Math.max(minimumPlanRows(arm), minimum);
  for (const date of dates) {
    const day = plans.filter(p => p.arm === arm && p.date === date);
    // egy szerszámhely egy napon: egy egész csempe, vagy két fél (a/b) szerszámcserénél
    const used = new Set<string>();
    const parts = (row: number, half?: 'a' | 'b') => (half ? [row + half] : [row + 'a', row + 'b']);
    for (const p of [...day.filter(p => p.row !== undefined), ...day.filter(p => p.row === undefined)]) {
      let row = p.row ?? 0;
      while (parts(row, p.half).some(k => used.has(k))) row++;
      for (const k of parts(row, p.half)) used.add(k);
      positions.set(p.id, row);
      count = Math.max(count, row + 1);
    }
  }
  return { positions, count };
}
export function stabilizeRows(plans: Plan[], dates: string[], arm: string) {
  const { positions } = planRows(plans, dates, arm);
  return plans.map(p => (positions.has(p.id) ? { ...p, row: positions.get(p.id)! } : p));
}
export function rowKey(week: string, arm: string) {
  return week + ':' + arm;
}
