import { dateAdd, monday, type Actual, type State, type Plan } from './model';
import { productKey } from './plan-align';
/** Élő szerszámcserék egy időszakban: a tervben jelölt, a Forma-előkészítésből le nem vett tételek. */
export const activeToolChanges = (plans: Plan[], from: string, to: string) =>
  plans.filter(p => p.change && !p.prepHidden && p.date >= from && p.date <= to);
/** A napi teendők ablaka (karbantartói feladat, MEO első darab): tegnaptól a következő 7 napig. */
export const toolChangeWindow = (today: string) => ({ from: dateAdd(today, -1), to: dateAdd(today, 7) });
export function preparationTasks(state: State, week: string) {
  return state.plans
    .filter(p => monday(p.date) === week && p.change && !p.prepHidden)
    .sort((a, b) => a.date.localeCompare(b.date) || a.arm.localeCompare(b.arm));
}
export function clearPreparationList(state: State, week: string): State {
  return {
    ...state,
    plans: state.plans.map(p => (monday(p.date) === week && p.change ? { ...p, prepHidden: true } : p)),
  };
}
/** Egy szerszámcsere levétele a Forma-előkészítés listájáról (az öntésterv nem változik; a lista frissítése visszahozza). */
export function hidePreparation(state: State, id: string): State {
  return { ...state, plans: state.plans.map(p => (p.id === id ? { ...p, prepHidden: true } : p)) };
}
export function restorePreparationList(state: State, week: string): State {
  return {
    ...state,
    plans: state.plans.map(p => (monday(p.date) === week && p.change ? { ...p, prepHidden: false } : p)),
  };
}
export function reportPreparation(state: State, id: string, prep: Plan['prep']): State {
  if (!['Előkészítendő', 'Folyamatban', 'Előkészítve'].includes(prep)) throw Error('Érvénytelen előkészítési állapot.');
  if (!state.plans.some(p => p.id === id && p.change && !p.prepHidden))
    throw Error('A feladat már nem szerepel az előkészítési listán.');
  return { ...state, plans: state.plans.map(p => (p.id === id ? { ...p, prep, prepRejected: undefined } : p)) };
}
/**
 * A NormaX „Szerszámcsere” sorai alapján a tervben is „Csere elvégezve” lesz az a csere, amelynél ugyanazon a napon,
 * ugyanazon az öntőkaron ugyanarra a termékre volt csere. Csak bejelöl, visszavonni kézzel lehet.
 */
export function confirmToolChanges(state: State, records: Actual[]): { state: State; confirmed: number } {
  const done = new Set(
    records.filter(r => r.kind === 'Szerszámcsere').map(r => r.date + '|' + r.arm + '|' + productKey(r.product)),
  );
  let confirmed = 0;
  const plans = state.plans.map(p => {
    if (!p.change || p.done || !done.has(p.date + '|' + p.arm + '|' + productKey(p.product))) return p;
    confirmed++;
    return { ...p, done: true };
  });
  return { state: confirmed ? { ...state, plans } : state, confirmed };
}
/** Kész: előkészítve és a szerszámcsere is megtörtént – külön fülre kerül. */
export const preparationFinished = (p: Pick<Plan, 'prep' | 'done'>) => p.prep === 'Előkészítve' && p.done;
/** Szerszámcsere-statisztika egy időszakra (a tervben szereplő, el nem rejtett cserék alapján). */
export function preparationStats(plans: Plan[], from: string, to: string, today: string) {
  const list = activeToolChanges(plans, from, to);
  const finished = list.filter(preparationFinished),
    prepared = list.filter(p => p.prep === 'Előkészítve'),
    overdue = list.filter(p => !preparationFinished(p) && p.date < today);
  const byMachine = ['Ferry', 'Orex', 'RisingSun'].map(machine => {
    const m = list.filter(p => p.arm.startsWith(machine + '-'));
    return { machine, total: m.length, finished: m.filter(preparationFinished).length };
  });
  const molds = new Map<string, number>();
  for (const p of list) {
    const k = p.mold || p.product;
    molds.set(k, (molds.get(k) ?? 0) + 1);
  }
  return {
    total: list.length,
    finished: finished.length,
    prepared: prepared.length,
    changedOnly: list.filter(p => p.done && p.prep !== 'Előkészítve').length,
    open: list.length - finished.length,
    overdue: overdue.length,
    rate: list.length ? Math.round((finished.length / list.length) * 1000) / 10 : null,
    byMachine,
    topMolds: [...molds.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'hu')).slice(0, 8),
  };
}
