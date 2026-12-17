import type { State, Shift } from './model';
import { employeeKey, cleanEmployeeName } from './employees';
export function activeEmployees(state: State, extra: string[] = []) {
  const inactive = new Set(state.inactiveEmployees ?? []);
  return [
    ...new Map(
      [
        ...state.employees,
        ...extra,
        ...state.shifts.map(s => s.name),
        ...state.imports.flatMap(b => b.records.map(r => r.employee ?? '')),
      ]
        .map(cleanEmployeeName)
        .filter(n => !!n && !inactive.has(employeeKey(n)))
        .map(n => [employeeKey(n), n]),
    ).values(),
  ].sort((a, b) => a.localeCompare(b, 'hu-HU'));
}
/** Személyzeti kimutatásokhoz: csak a jelenlegi (nem archivált) kollégák számítanak. */
export function isActiveEmployee(state: Pick<State, 'inactiveEmployees'>) {
  const inactive = new Set(state.inactiveEmployees ?? []);
  return (name: string | undefined | null) => !!name?.trim() && !inactive.has(employeeKey(cleanEmployeeName(name)));
}
export function addEmployee(state: State, input: string, extra: string[] = []): State {
  const name = cleanEmployeeName(input);
  if (!name || name.length > 150) throw Error('1–150 karakteres dolgozónevet adj meg.');
  const key = employeeKey(name);
  if (activeEmployees(state, extra).some(n => employeeKey(n) === key))
    throw Error('Ez a kolléga már szerepel az aktív listában.');
  return {
    ...state,
    employees: [...state.employees.filter(n => employeeKey(n) !== key), name],
    inactiveEmployees: (state.inactiveEmployees ?? []).filter(k => k !== key),
  };
}
export function archiveEmployee(state: State, name: string): State {
  const key = employeeKey(name);
  if (!key || key.length > 150) throw Error('Érvényes dolgozónevet adj meg.');
  const role = state.employeeProfiles?.[key]?.role;
  if (
    !role &&
    Object.entries(state.employeeProfiles ?? {}).some(
      ([name, p]) =>
        p.managerRole === undefined && p.manager === key && !(state.inactiveEmployees ?? []).includes(name),
    )
  )
    throw Error('A kollégának közvetlen beosztottai vannak. Előbb rendeld őket másik feletteshez.');
  const profiles = Object.fromEntries(
    Object.entries(state.employeeProfiles ?? {}).map(([name, p]) => [
      name,
      role && p.managerRole === undefined && p.manager === key ? { ...p, managerRole: role } : p,
    ]),
  );
  return {
    ...state,
    ...(state.employeeProfiles ? { employeeProfiles: profiles } : {}),
    employees: state.employees.filter(n => employeeKey(n) !== key),
    inactiveEmployees: [...new Set([...(state.inactiveEmployees ?? []), key])],
  };
}
export function validateInactiveAssignments(incoming: Shift[], previous: Shift[], inactive: string[] = []) {
  const keys = new Set(inactive),
    old = new Map(previous.map(s => [s.id, s]));
  for (const s of incoming) {
    if (!keys.has(employeeKey(s.name))) continue;
    const prior = old.get(s.id);
    if (
      !prior ||
      employeeKey(prior.name) !== employeeKey(s.name) ||
      prior.date !== s.date ||
      prior.area !== s.area ||
      prior.shift !== s.shift
    )
      throw Error(
        `${s.name} már nem aktív kolléga, új beosztásba nem helyezhető. A korábbi beosztás állapota módosítható.`,
      );
  }
}

/** Ki mióta dolgozik nálunk: belépés az adatlapról, ha nincs, az első beosztott nap; a legrégebbi elöl, ismeretlen a végén. */
export function seniorityList(state: State, today: string, extra: string[] = []) {
  const first = new Map<string, string>();
  for (const s of state.shifts) {
    const k = employeeKey(s.name ?? '');
    if (k && s.date && (!first.has(k) || s.date < first.get(k)!)) first.set(k, s.date);
  }
  return activeEmployees(state, extra)
    .map(name => {
      const k = employeeKey(name),
        p = state.employeeProfiles?.[k],
        fromProfile = /^\d{4}-\d{2}-\d{2}$/.test(p?.joined ?? ''),
        joined = fromProfile ? p!.joined! : (first.get(k) ?? '');
      let months = 0;
      if (joined && joined <= today)
        months =
          (Number(today.slice(0, 4)) - Number(joined.slice(0, 4))) * 12 +
          Number(today.slice(5, 7)) -
          Number(joined.slice(5, 7)) -
          (today.slice(8) < joined.slice(8) ? 1 : 0);
      return { name, role: p?.role ?? '', joined, fromProfile, years: Math.floor(months / 12), months: months % 12 };
    })
    .sort((a, b) => (a.joined || '9').localeCompare(b.joined || '9') || a.name.localeCompare(b.name, 'hu-HU'));
}

export const tenureText = (r: { joined: string; years: number; months: number }) =>
  r.joined ? (r.years ? `${r.years} év ` : '') + `${r.months} hónap` : '';
