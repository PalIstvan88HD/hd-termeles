import { monday, weekDays, norm, type State } from './model';
import { employeeKey } from './employees';
import { activeEmployees } from './employee-directory';
import { validReportRange } from './report';
export type AfterworkTask = {
  id: string;
  sourceId: string;
  name: string;
  skus: string[];
  customers: string[];
  qty: number;
  date: string | null;
  assignee: string;
  note: string;
  status: 'planned' | 'progress' | 'done';
  createdAt: string;
};
export function afterworkEmployees(state: State) {
  return activeEmployees(state).filter(
    name => norm(state.employeeProfiles?.[employeeKey(name)]?.role ?? '') === 'utomunkas',
  );
}
export function afterworkDayAllowed(state: State, date: string) {
  if (!validReportRange(date, date)) return false;
  const index = weekDays(monday(date)).indexOf(date),
    extra = state.afterworkWorkdays?.[monday(date)];
  return index < 5 || (index === 5 && !!extra?.saturday) || (index === 6 && !!extra?.sunday);
}
export function validateAfterworkAssignments(state: State, previous: State) {
  const old = new Map((previous.afterworkTasks ?? []).map(t => [t.id, t])),
    people = new Set(afterworkEmployees(state).map(employeeKey));
  for (const t of state.afterworkTasks ?? []) {
    const prior = old.get(t.id);
    if (t.date && t.date !== prior?.date && !afterworkDayAllowed(state, t.date))
      throw Error(
        'Utómunkát hétvégére csak a megfelelő hét Szombat / Vasárnap jelölőnégyzetének engedélyezése után oszthatsz be.',
      );
    if (
      t.assignee &&
      employeeKey(t.assignee) !== employeeKey(prior?.assignee ?? '') &&
      !people.has(employeeKey(t.assignee))
    )
      throw Error('Utómunkára csak aktív, Utómunkás munkakörű kolléga választható.');
  }
  for (const [week, days] of Object.entries(state.afterworkWorkdays ?? {})) {
    if (!validReportRange(week, week) || monday(week) !== week)
      throw Error('Az utómunka munkanapjaihoz hétfői hétkezdet szükséges.');
    for (const [key, index] of [
      ['saturday', 5],
      ['sunday', 6],
    ] as const) {
      if (
        previous.afterworkWorkdays?.[week]?.[key] &&
        !days[key] &&
        (state.afterworkTasks ?? []).some(t => t.date === weekDays(week)[index])
      )
        throw Error('Előbb helyezd át a hétvégi feladatokat másik napra, utána kapcsold ki a napot.');
    }
  }
}
export const afterworkStatus = { planned: 'Tervezett', progress: 'Folyamatban', done: 'Elkészült' } as const;
export function validateAfterwork(tasks: AfterworkTask[]) {
  const ids = new Set<string>(),
    active = new Set<string>();
  for (const t of tasks) {
    if (ids.has(t.id)) throw Error('Ismétlődő utómunka-azonosító.');
    ids.add(t.id);
    if (!Number.isSafeInteger(t.qty) || t.qty < 1 || t.qty > 10000000)
      throw Error('Az utómunka mennyisége 1 és 10 000 000 közötti egész darab lehet.');
    if (t.date && !validReportRange(t.date, t.date)) throw Error('Érvénytelen utómunka-dátum.');
    if (t.sourceId && t.status !== 'done') {
      if (active.has(t.sourceId))
        throw Error('Ehhez a sorhoz már tartozik nyitott utómunka. Módosítsd a meglévő tételt.');
      active.add(t.sourceId);
    }
  }
}
export function afterworkExportRows(tasks: AfterworkTask[]) {
  return [
    ['Nap', 'Termék', 'Cikkszám', 'Megrendelő', 'Darab', 'Dolgozó', 'Állapot', 'Művelet / megjegyzés'],
    ...tasks.map(t => [
      t.date ?? 'Még nincs beosztva',
      t.name,
      t.skus.join(' · '),
      t.customers.join(' · '),
      t.qty,
      t.assignee,
      afterworkStatus[t.status],
      t.note,
    ]),
  ];
}
