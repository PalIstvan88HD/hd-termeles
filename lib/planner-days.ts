import type { Plan, State } from './model.ts';
import { arms, monday, weekDays } from './model.ts';
import { planRows, stabilizeRows, rowKey } from './planner-rows.ts';
import { weekendDays, weekdayIndex } from './planner-calendar.ts';
export function planDayTargets(state: State, draft: Plan, dates: string[]) {
  if (!/^20\d\d-\d\d-\d\d$/.test(draft.date) || Number.isNaN(Date.parse(draft.date)))
    throw Error('Válassz érvényes napot.');
  const week = monday(draft.date),
    allowed = weekDays(week),
    selected = [...new Set(dates)].sort();
  if (!selected.length) throw Error('Legalább egy gyártási napot jelölj ki.');
  if (selected.some(d => !allowed.includes(d))) throw Error('Csak a kiválasztott hét napjaira tervezhetsz.');
  if (!arms.some(a => a.id === draft.arm)) throw Error('Ismeretlen öntőkar.');
  const layout = planRows(state.plans, allowed, draft.arm, state.plannerRows?.[rowKey(week, draft.arm)] ?? 1);
  const row = draft.row ?? layout.positions.get(draft.id) ?? 0;
  if (!Number.isInteger(row) || row < 0 || row > 99) throw Error('Érvénytelen szerszámhely.');
  return {
    week,
    row,
    selected,
    layout,
    targets: selected.map(date => ({
      date,
      // szerszámcserés (fél) csempénél csak az azonos fél vagy egy egész csempe számít foglaltnak
      existing: state.plans.find(
        p =>
          p.arm === draft.arm &&
          p.date === date &&
          layout.positions.get(p.id) === row &&
          (!draft.half || !p.half || p.half === draft.half),
      ),
    })),
  };
}
/**
 * Tervtétel mentése a kijelölt napokra. mode:
 *  - 'replace': a kijelölt szerszámhelyen lévő tételt lecseréli;
 *  - 'stack': a meglévő mellé teszi (két szerszám egymásra szerelve, ugyanazon a szerszámhelyen; a csempe
 *    kettéoszlik, de nem csere). Ahol a hely üres, ott egész csempe lesz.
 */
export function savePlanDays(
  state: State,
  draft: Plan,
  dates: string[],
  at = new Date().toISOString(),
  mode: 'replace' | 'stack' = 'replace',
): { state: State; overwritten: number; stacked: number } {
  if (!draft.product.trim()) throw Error('Válassz terméket.');
  if (mode === 'stack') return stackPlanDays(state, draft, dates, at);
  const target = planDayTargets(state, draft, dates);
  const original = state.plans.find(p => p.id === draft.id);
  let stable = state.plans;
  if (original) stable = stabilizeRows(stable, weekDays(monday(original.date)), original.arm);
  stable = stabilizeRows(stable, weekDays(target.week), draft.arm);
  const sourceDate = target.selected.includes(original?.date ?? '') ? original!.date : target.selected[0];
  const replaced = new Set(target.targets.flatMap(t => (t.existing ? [t.existing.id] : [])));
  replaced.add(draft.id);
  const setup = (p: Plan) => JSON.stringify([p.product, p.productId ?? '', p.mold, p.side, p.arm, p.date, p.change]);
  const plans = target.targets.map(({ date, existing }, index) => {
    const id = date === sourceDate ? draft.id : (existing?.id ?? crypto.randomUUID());
    const next = {
      ...draft,
      prepHidden: false,
      id,
      date,
      row: target.row,
      // a fél csempe csak a csere napján fél; a további napokon egész
      // egymásra szerelt szerszám minden napon fél csempe; szerszámcsere-fél csak a csere napján
      half: draft.stacked || date === sourceDate ? draft.half : undefined,
      change: draft.change && (target.selected.length === 1 || index === 0),
      updatedAt: at,
    };
    const previous = existing ? stable.find(p => p.id === existing.id) : undefined;
    return previous && setup(previous) === setup(next)
      ? { ...next, prepHidden: previous.prepHidden, prep: previous.prep, done: previous.done }
      : { ...next, prep: 'Előkészítendő', done: false };
  });
  const retained = stable.filter(p => !replaced.has(p.id));
  const key = rowKey(target.week, draft.arm);
  const display = weekendDays(state, target.week);
  const plannerWorkdays = {
    ...state.plannerWorkdays,
    [target.week]: {
      saturday: display.saturday || target.selected.some(d => weekdayIndex(d) === 5),
      sunday: display.sunday || target.selected.some(d => weekdayIndex(d) === 6),
    },
  };
  const nextState = {
    ...state,
    plans: [...retained, ...plans],
    plannerWorkdays,
    plannerRows: { ...state.plannerRows, [key]: Math.max(target.layout.count, target.row + 1) },
    products: [...new Set([...state.products, draft.product])],
  };
  return {
    state: nextState,
    overwritten: target.targets.filter(t => t.existing && t.existing.id !== draft.id).length,
    stacked: 0,
  };
}

/** Egymásra szerelés: a meglévő tétel az „a” fél, az új a „b” fél – mindkettő `stacked`, egész nap együtt. */
function stackPlanDays(state: State, draft: Plan, dates: string[], at: string) {
  const target = planDayTargets(state, { ...draft, half: undefined }, dates);
  let plans = stabilizeRows(state.plans, weekDays(target.week), draft.arm).filter(p => p.id !== draft.id);
  let stacked = 0;
  const added: Plan[] = [];
  target.targets.forEach(({ date }, index) => {
    const here = plans.filter(p => p.arm === draft.arm && p.date === date && (p.row ?? 0) === target.row);
    if (here.length > 1)
      throw Error(`${date}: ezen a szerszámhelyen már két tétel van (${here.map(p => p.product).join(' + ')}).`);
    const base = {
      ...draft,
      prepHidden: false,
      id: index === 0 && !state.plans.some(p => p.id === draft.id) ? draft.id : crypto.randomUUID(),
      date,
      row: target.row,
      change: draft.change && (target.selected.length === 1 || index === 0),
      prep: 'Előkészítendő',
      done: false,
      updatedAt: at,
    };
    if (here.length === 1) {
      stacked++;
      plans = plans.map(p => (p.id === here[0].id ? { ...p, half: 'a' as const, stacked: true, updatedAt: at } : p));
      added.push({ ...base, half: 'b', stacked: true });
    } else added.push({ ...base, half: undefined, stacked: undefined });
  });
  const key = rowKey(target.week, draft.arm);
  const display = weekendDays(state, target.week);
  return {
    state: {
      ...state,
      plans: [...plans, ...added],
      plannerWorkdays: {
        ...state.plannerWorkdays,
        [target.week]: {
          saturday: display.saturday || target.selected.some(d => weekdayIndex(d) === 5),
          sunday: display.sunday || target.selected.some(d => weekdayIndex(d) === 6),
        },
      },
      plannerRows: { ...state.plannerRows, [key]: Math.max(target.layout.count, target.row + 1) },
      products: [...new Set([...state.products, draft.product])],
    },
    overwritten: 0,
    stacked,
  };
}
