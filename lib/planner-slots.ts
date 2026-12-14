import { arms, weekDays, type State } from './model';
import { planRows, rowKey } from './planner-rows';
export function plannerSlotChoices(state: State, week: string, dates: string[], editingId?: string) {
  return arms.flatMap(arm => {
    const layout = planRows(state.plans, weekDays(week), arm.id, state.plannerRows?.[rowKey(week, arm.id)] ?? 1);
    return Array.from({ length: layout.count }, (_, row) => {
      const occupied = state.plans.filter(
        p => p.id !== editingId && p.arm === arm.id && dates.includes(p.date) && layout.positions.get(p.id) === row,
      );
      return { key: arm.id + '|' + row, arm: arm.id, row, occupied, free: occupied.length === 0 };
    });
  });
}
