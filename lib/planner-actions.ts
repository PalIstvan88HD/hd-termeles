import type { State, Plan } from './model.ts';
import { arms, monday, weekDays } from './model.ts';
import { planRows, stabilizeRows, rowKey, minimumPlanRows } from './planner-rows.ts';
export function setPlanChange(state: State, id: string, change: boolean, at = new Date().toISOString()): State {
  if (!state.plans.some(p => p.id === id)) throw Error('A tervtétel már nem található.');
  return {
    ...state,
    plans: state.plans.map(p =>
      p.id === id ? { ...p, change, prepHidden: false, prep: 'Előkészítendő', done: false, updatedAt: at } : p,
    ),
  };
}
export function movePlan(
  state: State,
  id: string,
  target: { date: string; arm: string; row: number },
  at = new Date().toISOString(),
): State {
  const original = state.plans.find(p => p.id === id);
  if (!original) throw Error('A tervtétel már nem található.');
  if (
    !arms.some(a => a.id === target.arm) ||
    !/^20\d\d-\d\d-\d\d$/.test(target.date) ||
    !Number.isInteger(target.row) ||
    target.row < 0 ||
    target.row > 99
  )
    throw Error('Érvénytelen célhely.');
  // egymásra szerelt szerszám áthelyezésekor mindkettő újra egész csempe (a társa a helyén marad)
  if (original.stacked)
    state = {
      ...state,
      plans: state.plans.map(p =>
        p.stacked && p.date === original.date && p.arm === original.arm && p.row === original.row
          ? { ...p, half: undefined, stacked: undefined }
          : p,
      ),
    };
  const sourceWeek = monday(original.date),
    targetWeek = monday(target.date);
  const sourceLayout = planRows(
    state.plans,
    weekDays(sourceWeek),
    original.arm,
    state.plannerRows?.[rowKey(sourceWeek, original.arm)] ?? 1,
  );
  if (original.date === target.date && original.arm === target.arm && sourceLayout.positions.get(id) === target.row)
    return state;
  let plans = stabilizeRows(state.plans, weekDays(sourceWeek), original.arm);
  plans = stabilizeRows(plans, weekDays(targetWeek), target.arm);
  const source = plans.find(p => p.id === id)!;
  const occupied = plans.find(
    p => p.id !== id && p.date === target.date && p.arm === target.arm && p.row === target.row,
  );
  const relocate = (p: Plan, to: { date: string; arm: string; row: number }) => {
    const changed = p.arm !== to.arm || p.date !== to.date;
    return {
      ...p,
      ...to,
      prepHidden: false,
      change: p.change || p.arm !== to.arm,
      updatedAt: at,
      ...(changed ? { prep: 'Előkészítendő', done: false } : {}),
    };
  };
  plans = plans.map(p =>
    p.id === id
      ? relocate(p, target)
      : occupied && p.id === occupied.id
        ? relocate(p, { date: source.date, arm: source.arm, row: source.row! })
        : p,
  );
  const targetMinimum =
    sourceWeek === targetWeek && original.arm === target.arm
      ? sourceLayout.count
      : (state.plannerRows?.[rowKey(targetWeek, target.arm)] ?? 1);
  const targetLayout = planRows(plans, weekDays(targetWeek), target.arm, targetMinimum);
  return {
    ...state,
    plans,
    plannerRows: {
      ...state.plannerRows,
      [rowKey(sourceWeek, original.arm)]: sourceLayout.count,
      [rowKey(targetWeek, target.arm)]: targetLayout.count,
    },
  };
}

export function setPlanQuantity(state: State, id: string, qty: number | null, at = new Date().toISOString()): State {
  if (qty !== null && (!Number.isSafeInteger(qty) || qty < 0 || qty > 10000000))
    throw Error('Érvénytelen célmennyiség.');
  const p = state.plans.find(p => p.id === id);
  if (!p) throw Error('A tervtétel már nem található.');
  if (p.qty === qty) return state;
  return { ...state, plans: state.plans.map(p => (p.id === id ? { ...p, qty, updatedAt: at } : p)) };
}

export function clearPlanWeek(state: State, week: string): State {
  if (!/^20\d\d-\d\d-\d\d$/.test(week) || Number.isNaN(Date.parse(week)) || monday(week) !== week)
    throw Error('Érvénytelen tervezési hét.');
  const dates = new Set(weekDays(week));
  return {
    ...state,
    plans: state.plans.filter(p => !dates.has(p.date)),
    plannerRows: Object.fromEntries(
      Object.entries(state.plannerRows ?? {}).filter(([key]) => !key.startsWith(week + ':')),
    ),
  };
}

export type PlanClearScope =
  | { kind: 'day'; week: string; date: string }
  | { kind: 'arm'; week: string; arm: string }
  | { kind: 'row'; week: string; arm: string; row: number };
export function planInClearScope(plan: Plan, scope: PlanClearScope) {
  return scope.kind === 'day'
    ? plan.date === scope.date
    : plan.arm === scope.arm &&
        weekDays(scope.week).includes(plan.date) &&
        (scope.kind !== 'row' || plan.row === scope.row);
}
export function plansInClearScope(plans: Plan[], scope: PlanClearScope) {
  if (scope.kind !== 'row') return plans.filter(p => planInClearScope(p, scope));
  const layout = planRows(plans, weekDays(scope.week), scope.arm);
  return plans.filter(p => layout.positions.get(p.id) === scope.row);
}
export function clearPlanScope(state: State, scope: PlanClearScope): State {
  if (
    !/^20\d\d-\d\d-\d\d$/.test(scope.week) ||
    Number.isNaN(Date.parse(scope.week)) ||
    monday(scope.week) !== scope.week
  )
    throw Error('Érvénytelen tervezési hét.');
  if (scope.kind === 'day' && !weekDays(scope.week).includes(scope.date))
    throw Error('A nap nem tartozik a kiválasztott héthez.');
  if (scope.kind !== 'day' && !arms.some(a => a.id === scope.arm)) throw Error('Ismeretlen öntőkar.');
  const plannerRows = { ...state.plannerRows };
  if (scope.kind === 'row') {
    const key = rowKey(scope.week, scope.arm);
    const dates = weekDays(scope.week);
    const layout = planRows(state.plans, dates, scope.arm, state.plannerRows?.[key] ?? 1);
    if (!Number.isInteger(scope.row) || scope.row < 0 || scope.row >= layout.count)
      throw Error('Csak meglévő szerszámhely törölhető.');
    const stable = stabilizeRows(state.plans, dates, scope.arm);
    const compact = layout.count > minimumPlanRows(scope.arm);
    plannerRows[key] = Math.max(minimumPlanRows(scope.arm), layout.count - 1);
    return {
      ...state,
      plannerRows,
      plans: stable
        .filter(p => !planInClearScope(p, scope))
        .map(p =>
          compact && p.arm === scope.arm && dates.includes(p.date) && p.row! > scope.row
            ? { ...p, row: p.row! - 1 }
            : p,
        ),
    };
  }
  if (scope.kind === 'arm') delete plannerRows[rowKey(scope.week, scope.arm)];
  return { ...state, plans: state.plans.filter(p => !planInClearScope(p, scope)), plannerRows };
}
