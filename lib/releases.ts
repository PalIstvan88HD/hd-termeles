import { shiftWeekend, calendarDay, type WorkCalendar } from './work-calendar';
import { weekendDays, snapshotDays } from './planner-calendar';
import type { Plan, Shift, State } from './model';
import { monday, weekDays } from './model';
export type ReleaseKind = 'plan' | 'shifts';
export type ReleaseMeta = {
  id: string;
  kind: ReleaseKind;
  week: string;
  version: number;
  createdAt: string;
  actor: string;
  sourceRevision: number;
  objectKey: string;
  recipient: string;
  recipientName: string;
  emailStatus: string;
  emailId: string | null;
  emailError: string | null;
  emailAt: string | null;
};
export type ReleaseSnapshot = {
  shiftRows?: Record<string, number>;
  calendarLabels?: Record<string, string>;
  showSaturday?: boolean;
  showSunday?: boolean;
  showWeekends?: boolean;
  preview?: boolean;
  kind: ReleaseKind;
  week: string;
  version: number;
  createdAt: string;
  actor: string;
  plans: Plan[];
  shifts: Shift[];
  plannerRows: Record<string, number>;
  changes: string[];
};
export const releaseLabel = (k: ReleaseKind) => (k === 'plan' ? 'Öntésterv' : 'Műszakbeosztás');
export const releaseFilename = (
  s: Pick<ReleaseSnapshot, 'kind' | 'week' | 'version'>,
  size = s.kind === 'shifts' ? 'A4' : 'A3',
) => `${s.kind === 'plan' ? 'ontesterv' : 'muszakbeosztas'}-${s.week}-v${s.version}-${size}.pdf`;
export function snapshotFor(
  state: State,
  kind: ReleaseKind,
  week: string,
  version: number,
  actor: string,
  createdAt: string,
  previous?: ReleaseSnapshot,
  calendar: Record<string, WorkCalendar> = {},
): ReleaseSnapshot {
  const dates = weekDays(week);
  const plans = kind === 'plan' ? state.plans.filter(p => dates.includes(p.date)) : [];
  const shifts = kind === 'shifts' ? state.shifts.filter(s => dates.includes(s.date)) : [];
  const label = (p: Plan | Shift) =>
    'product' in p ? `${p.date} · ${p.arm} · ${p.product}` : `${p.date} · ${p.shift} · ${p.area} · ${p.name}`;
  const content = (p: Plan | Shift) =>
    'product' in p
      ? JSON.stringify([p.date, p.arm, p.row, p.side, p.product, p.mold, p.qty, p.change, p.note])
      : JSON.stringify([p.date, p.shift, p.area, p.slot, p.name, p.status, p.hours, p.row, p.moved ?? false]);
  const current = kind === 'plan' ? plans : shifts;
  const before = previous ? (kind === 'plan' ? previous.plans : previous.shifts) : [];
  const changes: string[] = [];
  if (previous) {
    {
      const oldDays = snapshotDays(previous),
        newDays = kind === 'shifts' ? shiftWeekend(state, week, calendar) : weekendDays(state, week);
      for (const [key, label] of [
        ['saturday', 'Szombat'],
        ['sunday', 'Vasárnap'],
      ] as const)
        if (oldDays[key] !== newDays[key]) changes.push(label + ' ' + (newDays[key] ? 'engedélyezve' : 'elrejtve'));
    }
    const old = new Map(before.map(p => [p.id, p]));
    for (const p of current) {
      const prior = old.get(p.id);
      if (!prior) changes.push('Új: ' + label(p));
      else if (content(prior) !== content(p)) changes.push('Módosult: ' + label(p));
    }
    const ids = new Set(current.map(p => p.id));
    for (const p of before) if (!ids.has(p.id)) changes.push('Törölve: ' + label(p));
  }
  const selected = kind === 'shifts' ? shiftWeekend(state, week, calendar) : weekendDays(state, week);
  return {
    shiftRows: Object.fromEntries(Object.entries(state.shiftRows ?? {}).filter(([key]) => key.startsWith(week + ':'))),
    calendarLabels:
      kind === 'shifts' ? Object.fromEntries(dates.map(d => [d, calendarDay(d, calendar).label])) : undefined,
    showSaturday: selected.saturday,
    showSunday: selected.sunday,
    showWeekends: selected.saturday && selected.sunday,
    kind,
    week,
    version,
    createdAt,
    actor,
    plans,
    shifts,
    plannerRows: Object.fromEntries(
      Object.entries(state.plannerRows ?? {}).filter(([key]) => key.startsWith(week + ':')),
    ),
    changes,
  };
}
/**
 * A terv vagy a beosztás tartalmi ujjlenyomata: a piszkozat és a legutóbbi kiadás összevetéséhez (sorrendtől
 * független). Az előkészítési állapot (prep) nem számít bele: azt a karbantartás írja, nem kell miatta újrakiadni.
 */
export const releaseKey = (items: (Plan | Shift)[]) =>
  items
    .map(p =>
      JSON.stringify(
        'product' in p
          ? [
              p.id,
              p.date,
              p.arm,
              p.row,
              p.side,
              p.product,
              p.mold,
              p.qty,
              p.change,
              p.note,
              p.half ?? '',
              p.stacked ?? false,
            ]
          : [p.id, p.date, p.shift, p.area, p.slot, p.name, p.status, p.hours, p.row, p.moved ?? false],
      ),
    )
    .sort()
    .join('\n');
export const validWeek = (s: string) => /^20\d\d-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && monday(s) === s;
