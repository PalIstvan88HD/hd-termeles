import { dateAdd, monday, arms, weekDays, type State } from './model';
import { demandResults } from './orders';
import { cleanKey } from './manufacturing';
import { rowKey, planRows } from './planner-rows';
import { weekendDays } from './planner-calendar';
export function copyPlanWeek(state: State, week: string, armId?: string): State {
  if (!/^20\d\d-\d\d-\d\d$/.test(week) || Number.isNaN(Date.parse(week)) || monday(week) !== week)
    throw Error('Érvénytelen tervezési hét.');
  if (armId && !arms.some(a => a.id === armId)) throw Error('Ismeretlen öntőkar.');
  const previous = dateAdd(week, -7),
    source = state.plans.filter(p => monday(p.date) === previous && (!armId || p.arm === armId));
  if (!source.length)
    throw Error(armId ? armId + ' karra az előző héten nincs öntésterv.' : 'Az előző hétre még nincs öntésterv.');
  if (state.plans.some(p => monday(p.date) === week && (!armId || p.arm === armId)))
    throw Error(
      armId
        ? armId + ' kar célhetén már van terv. A másolás nem írja felül; előbb ürítsd ki a kar célheti tervét.'
        : 'A célhéten már van terv. Az ismétlődés elkerülésére a másolást nem hajtottam végre.',
    );
  const approved = demandResults(state, true, week);
  const layouts = new Map(
    arms
      .filter(a => !armId || a.id === armId)
      .map(a => [
        a.id,
        planRows(state.plans, weekDays(previous), a.id, state.plannerRows?.[rowKey(previous, a.id)] ?? 1),
      ]),
  );
  const plans = source.map(p => {
    const direct = !p.demandDetached && approved.find(r => r.row.key === p.demandKey);
    const matches = direct
      ? [direct]
      : approved.filter(
          r =>
            (!!p.productId && p.productId === r.product?.id) ||
            [p.sku, ...(p.demandSkus ?? [])].some(s => s && r.row.skus.some(k => cleanKey(s) === cleanKey(k))) ||
            cleanKey(p.product) === cleanKey(r.row.name) ||
            (!!r.product && cleanKey(p.product) === cleanKey(r.product.name)),
        );
    const match = matches.length === 1 ? matches[0] : undefined;
    return {
      ...p,
      row: layouts.get(p.arm)?.positions.get(p.id) ?? p.row,
      id: crypto.randomUUID(),
      date: dateAdd(p.date, 7),
      qty: p.qty ?? 7,
      change: false,
      done: false,
      prep: 'Előkészítendő',
      prepHidden: false,
      ...(match ? { demandDetached: false, demandKey: match.row.key, demandSkus: match.row.skus } : {}),
    };
  });
  const plannerRows = { ...state.plannerRows };
  for (const a of arms.filter(a => !armId || a.id === armId)) {
    const count = layouts.get(a.id)?.count ?? 1;
    plannerRows[rowKey(week, a.id)] = armId ? Math.max(count, state.plannerRows?.[rowKey(week, a.id)] ?? 1) : count;
  }
  const before = weekendDays(state, previous),
    target = weekendDays(state, week),
    workdays = armId
      ? {
          saturday: target.saturday || before.saturday || plans.some(p => p.date === dateAdd(week, 5)),
          sunday: target.sunday || before.sunday || plans.some(p => p.date === dateAdd(week, 6)),
        }
      : before;
  return {
    ...state,
    plannerWorkdays: { ...state.plannerWorkdays, [week]: workdays },
    plannerRows,
    plans: [...state.plans, ...plans],
  };
}
