import { weekDays } from './model.ts';
export type WeekendDays = { saturday: boolean; sunday: boolean };
export function weekendDays(
  state: { plannerWorkdays?: Record<string, WeekendDays>; plannerWeekends?: Record<string, boolean> },
  week: string,
): WeekendDays {
  return (
    state.plannerWorkdays?.[week] ?? {
      saturday: state.plannerWeekends?.[week] ?? false,
      sunday: state.plannerWeekends?.[week] ?? false,
    }
  );
}
export function plannerDates(week: string, days: WeekendDays) {
  return weekDays(week).filter((_, i) => i < 5 || (i === 5 && days.saturday) || (i === 6 && days.sunday));
}
export function weekdayIndex(date: string) {
  return (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
}
export function dayLabel(date: string, long = false) {
  return (
    long
      ? ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap']
      : ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V']
  )[weekdayIndex(date)];
}
export function snapshotDays(snapshot: {
  showSaturday?: boolean;
  showSunday?: boolean;
  showWeekends?: boolean;
}): WeekendDays {
  return {
    saturday: snapshot.showSaturday ?? snapshot.showWeekends ?? false,
    sunday: snapshot.showSunday ?? snapshot.showWeekends ?? false,
  };
}
