import { monday, type State, type Shift } from './model';
import { employeeKey } from './employees';
import { activeEmployees, validateInactiveAssignments } from './employee-directory';
import { employeeProfile, roleFits, roleForArea, validateProfileAssignments, type EmployeeRole } from './employee-profiles';
import { morningOnly, shiftAreas, shiftLayout, shiftRowsFor, validateShiftEdits } from './shift-planning';
import { plannerDates } from './planner-calendar';
import { calendarDay, shiftWeekend, type WorkCalendar } from './work-calendar';
import { groupShift } from './shift-groups';
import { teamOn, type ProductionTeam } from './production-teams';
const flip = (shift: string) => (shift === 'Délelőtt' ? 'Délután' : 'Délelőtt');
export function automaticShiftFill(
  state: State,
  week: string,
  extra: string[] = [],
  calendar: Record<string, WorkCalendar> = {},
  /** jóváhagyott szabadság: „nap:kolléga-kulcs” → „Szabadság”; betegnap: „sick:nap:kolléga-kulcs” → „Beteg” */
  leave: Set<string> = new Set(),
) {
  if (!/^20\d\d-\d\d-\d\d$/.test(week) || Number.isNaN(Date.parse(week)) || monday(week) !== week)
    throw Error('Válassz érvényes beosztási hetet.');
  const names = activeEmployees(state, extra),
    missingProfiles = names.filter(n => !employeeProfile(state, n).role),
    eligible = names.filter(n => !!employeeProfile(state, n).role);
  const days = plannerDates(week, shiftWeekend(state, week, calendar)).filter(
    d => !['holiday', 'rest'].includes(calendarDay(d, calendar).type),
  );
  // 1 műszakos hét (Műszakbeosztás › Műszakok): mindenki délelőtt
  const single = state.shiftModes?.[week] === 1,
    shiftsUsed = single ? ['Délelőtt'] : ['Délelőtt', 'Délután'];
  const away = (date: string, key: string) => leave.has(date + ':' + key) || leave.has('sick:' + date + ':' + key);
  const areas = shiftAreas(state.shifts, week),
    slots = areas.flatMap(a =>
      shiftsUsed.flatMap(shift => {
        const layout = shiftLayout(state.shifts, week, a.area, shiftRowsFor(state, week, a.area, shift), shift);
        return Array.from({ length: layout.count }, (_, row) => ({
          area: a.area,
          row,
          shift,
          role: roleForArea(a.area),
        }));
      }),
    );
  const choice = new Map<string, string>(),
    cohorts = new Map<EmployeeRole, number>();
  for (const name of eligible) {
    const p = employeeProfile(state, name),
      key = employeeKey(name);
    if (single || p.shiftCount === 1 || roleFits(roleForArea('Iroda'), p.role)) {
      choice.set(key, 'Délelőtt');
      continue;
    }
    if (p.shiftGroup) {
      choice.set(key, groupShift(state, p.shiftGroup, week));
      continue;
    }
    const current = state.shifts.filter(
      s => employeeKey(s.name) === key && monday(s.date) === week && s.status === 'Beosztva',
    );
    if (current.length) {
      choice.set(
        key,
        current.filter(s => s.shift === 'Délelőtt').length >= current.filter(s => s.shift === 'Délután').length
          ? 'Délelőtt'
          : 'Délután',
      );
      continue;
    }
    // A prior roster is the rotation reference, even when weeks were skipped.
    const past = state.shifts
      .filter(s => employeeKey(s.name) === key && s.date < week && s.status === 'Beosztva')
      .sort((a, b) => b.date.localeCompare(a.date));
    if (past.length) {
      const lastWeek = monday(past[0].date),
        inWeek = past.filter(s => monday(s.date) === lastWeek),
        counts = (shift: string) => inWeek.filter(s => s.shift === shift).length;
      const base = counts('Délelőtt') >= counts('Délután') ? 'Délelőtt' : 'Délután',
        distance = Math.round((Date.parse(week) - Date.parse(lastWeek)) / 604800000);
      choice.set(key, distance % 2 ? flip(base) : base);
    } else {
      const cohort = cohorts.get(p.role as EmployeeRole) ?? 0;
      cohorts.set(p.role as EmployeeRole, cohort + 1);
      choice.set(
        key,
        (cohort + Math.round((Date.parse(week) - Date.parse('2026-11-09')) / 604800000)) % 2 === 0
          ? 'Délelőtt'
          : 'Délután',
      );
    }
  }
  const location = (date: string, shift: string, area: string, row: number) => JSON.stringify([date, shift, area, row]);
  const occupied = new Set<string>(),
    assigned = new Set(state.shifts.map(s => s.date + ':' + employeeKey(s.name)));
  for (const area of areas)
    for (const shift of ['Délelőtt', 'Délután']) {
      const layout = shiftLayout(state.shifts, week, area.area, shiftRowsFor(state, week, area.area, shift), shift);
      for (const s of state.shifts.filter(s => monday(s.date) === week && s.area === area.area && s.shift === shift))
        occupied.add(location(s.date, s.shift, s.area, layout.positions.get(s.id)!));
    }
  let shifts = [...state.shifts];
  const created: Shift[] = [],
    unplaced: { name: string; shift: string; dates: string[] }[] = [];
  const place = (name: string, date: string, shift: string, area: string, row: number) => {
    const record: Shift = {
      id: crypto.randomUUID(),
      date,
      area,
      shift,
      row,
      slot: row + 1 + '. hely',
      name,
      status: 'Beosztva',
      hours: 8,
      actual: null,
      moved: false,
    };
    shifts.push(record);
    created.push(record);
    occupied.add(location(date, shift, area, row));
    assigned.add(date + ':' + employeeKey(name));
  };
  // ---- Gépkezelő csapatok: a tagok mindig együtt, ugyanazon a gépen és műszakban (elsősorban a csapat gépén) ----
  const byKey = new Map(eligible.map(n => [employeeKey(n), n]));
  const firstVersion = new Map<string, ProductionTeam>();
  for (const t of state.productionTeams ?? [])
    if (!firstVersion.has(t.teamId ?? t.id) || t.from < firstVersion.get(t.teamId ?? t.id)!.from)
      firstVersion.set(t.teamId ?? t.id, t);
  // a napra érvényes csapatok; a később létrehozott csapat visszamenőleg is érvényes
  const teamsOn = (date: string) =>
    (state.productionTeams ?? []).filter(
      t => teamOn(t, date) || (firstVersion.get(t.teamId ?? t.id) === t && t.from > date),
    );
  const teamOf = (date: string, key: string) =>
    teamsOn(date).find(
      t => t.members.filter(m => byKey.has(employeeKey(m))).length >= 2 && t.members.some(m => employeeKey(m) === key),
    );
  const teamMissed = new Map<string, { shift: string; dates: string[] }>();
  for (const date of days)
    for (const t of teamsOn(date)) {
      const members = t.members.map(m => byKey.get(employeeKey(m))).filter((n): n is string => !!n);
      if (members.length < 2) continue;
      const todo = members.filter(n => !assigned.has(date + ':' + employeeKey(n)) && !away(date, employeeKey(n)));
      if (!todo.length) continue;
      // ha a társ már be van osztva aznap, mellé kerül; különben az első tag heti műszakja
      const partner = shifts.find(
        s => s.date === date && s.status === 'Beosztva' && members.some(m => employeeKey(m) === employeeKey(s.name)),
      );
      const shift =
        partner?.shift ??
        (single || members.some(m => employeeProfile(state, m).shiftCount === 1)
          ? 'Délelőtt'
          : choice.get(employeeKey(members[0]))!);
      const order = partner ? [partner.area] : [t.machine, ...areas.map(a => a.area).filter(a => a !== t.machine)];
      let done = false;
      for (const area of order) {
        // minden tag a saját munkakörének megfelelő szabad helyre, egymás mellé
        const free = slots.filter(
          s => s.area === area && s.shift === shift && !occupied.has(location(date, shift, area, s.row)),
        );
        const picks: number[] = [];
        for (const name of todo) {
          const role = employeeProfile(state, name).role;
          const slot = free.find(s => roleFits(s.role, role) && !picks.includes(s.row));
          if (!slot) break;
          picks.push(slot.row);
        }
        if (picks.length === todo.length) {
          todo.forEach((name, i) => place(name, date, shift, area, picks[i]));
          done = true;
          break;
        }
      }
      if (!done)
        for (const name of todo) {
          const m = teamMissed.get(name) ?? { shift, dates: [] };
          m.dates.push(date);
          teamMissed.set(name, m);
        }
    }
  for (const [name, m] of teamMissed) unplaced.push({ name, ...m });
  // Single-shift staff have priority for the morning vacancies.
  for (const name of [...eligible].sort(
    (a, b) =>
      employeeProfile(state, a).shiftCount - employeeProfile(state, b).shiftCount || a.localeCompare(b, 'hu-HU'),
  )) {
    const key = employeeKey(name),
      p = employeeProfile(state, name),
      shift = choice.get(key)!;
    const missed: string[] = [];
    for (const date of days) {
      // szabadságon / betegen lévő kolléga nem kerül betervezésre (a Szabadságon lévők mezőben látszik)
      if (assigned.has(date + ':' + key) || away(date, key)) continue;
      // csapattagot nem osztunk be egyedül, a társától elválasztva
      if (teamOf(date, key)) continue;
      const free = slots.find(
        slot =>
          slot.shift === shift && roleFits(slot.role, p.role) && !occupied.has(location(date, shift, slot.area, slot.row)),
      );
      if (!free) {
        missed.push(date);
        continue;
      }
      place(name, date, shift, free.area, free.row);
    }
    if (missed.length) unplaced.push({ name, shift, dates: missed });
  }
  // akinek nem jutott hely a saját munkakörében, az Utómunka szakaszba kerül (szükség szerint új sorral)
  const office = (name: string) => roleFits(roleForArea('Iroda'), employeeProfile(state, name).role);
  const overflow = unplaced.filter(u => !office(u.name));
  for (const u of overflow)
    for (const date of u.dates) {
      let row = 0;
      while (occupied.has(location(date, u.shift, 'Utómunka', row))) row++;
      place(u.name, date, u.shift, 'Utómunka', row);
    }
  unplaced.splice(0, unplaced.length, ...unplaced.filter(u => office(u.name)));
  const next = { ...state, shifts };
  validateShiftEdits(shifts, state.shifts);
  validateInactiveAssignments(shifts, state.shifts, state.inactiveEmployees);
  validateProfileAssignments(next, state.shifts);
  const vacancies = days.reduce(
    // az Iroda nem létszámigény: üres sorai nem számítanak betöltetlen helynek
    (n, date) =>
      n + slots.filter(slot => slot.area !== 'Iroda' && !occupied.has(location(date, slot.shift, slot.area, slot.row))).length,
    0,
  );
  const groupConflicts = state.shifts
    .filter(s => monday(s.date) === week && s.status === 'Beosztva')
    .flatMap(s => {
      const p = employeeProfile(state, s.name);
      if (p.shiftCount !== 2 || !p.shiftGroup) return [];
      const expected = groupShift(state, p.shiftGroup, week);
      return expected === s.shift ? [] : [{ name: s.name, date: s.date, expected, actual: s.shift }];
    });
  return { state: next, created, missingProfiles, unplaced, overflow, vacancies, days, groupConflicts };
}
