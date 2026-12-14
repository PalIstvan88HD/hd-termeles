import { employeeKey, cleanEmployeeName } from './employees';
import { activeEmployees } from './employee-directory';
import { monday, type State, type Shift } from './model';
export const employeeRoles = ['Gépkezelő', 'Műszakvezető', 'Karbantartó', 'Raktáros', 'Utómunkás', 'Egyéb'] as const;
export type EmployeeRole = string;
export const defaultJobRoles = [
  ...employeeRoles,
  'Tulajdonos',
  'Termelésvezető',
  'Karbantartás vezető',
  'Minőségügyi vezető',
];
export function jobRoles(state: Pick<State, 'jobRoles'>) {
  return state.jobRoles ?? defaultJobRoles;
}
/** A/B: kétműszakos, heti váltás · C: fix délelőttös gépkezelő · D: fix délelőttös, munkakörtől független */
export type ShiftGroup = 'A' | 'B' | 'C' | 'D';
export const shiftGroups = ['A', 'B', 'C', 'D'] as const;
/** Műszakcsoport-váltás hatása a profilra. A műszakcsoport sosem módosítja a munkakört (C és D sem). */
export function profileForGroup<P extends EmployeeProfile>(profile: P, group: ShiftGroup | ''): P {
  return {
    ...profile,
    shiftGroup: group,
    ...(group === 'C' || group === 'D'
      ? { shiftCount: 1 as const }
      : group
        ? { shiftCount: 2 as const }
        : profile.shiftCount === 1 && profile.role === 'Gépkezelő'
          ? { shiftCount: 2 as const }
          : {}),
  };
}
/** Munkakör-váltás hatása: a beállított műszakcsoport (C és D is) megmarad. */
export function profileForRole<P extends EmployeeProfile>(profile: P, role: string): P {
  return {
    ...profile,
    role,
    ...(role === 'Tulajdonos' ? { managerRole: '' } : {}),
    // az egyműszakos gépkezelő eddig automatikusan C volt: munkakörváltáskor ezt rögzítjük, hogy ne vesszen el
    ...(profile.shiftCount === 1 && !profile.shiftGroup && profile.role === 'Gépkezelő'
      ? { shiftGroup: 'C' as const }
      : {}),
  };
}
/** Műszakrend-váltás hatása: kétműszakosnál a C/D megszűnik. */
export function profileForShiftCount<P extends EmployeeProfile>(profile: P, count: 1 | 2): P {
  return {
    ...profile,
    shiftCount: count,
    ...(count === 1
      ? profile.shiftGroup === 'C' || profile.shiftGroup === 'D'
        ? {}
        : profile.role === 'Gépkezelő' || profile.shiftGroup !== undefined
          ? { shiftGroup: profile.role === 'Gépkezelő' ? ('C' as const) : ('' as const) }
          : {}
      : profile.shiftGroup === 'C' || profile.shiftGroup === 'D'
        ? { shiftGroup: '' as const }
        : {}),
  };
}
export type ShiftGroupRotation = { week: string; aShift: 'Délelőtt' | 'Délután' };
export type EmployeeProfile = {
  role: EmployeeRole | '';
  shiftCount: 1 | 2;
  manager?: string;
  managerRole?: string;
  shiftGroup?: ShiftGroup | '';
  /** születési dátum ÉÉÉÉ-HH-NN (régebbi adatnál csak HH-NN); az Üzemi TV köszönti és kiírja, hány éves lesz */
  birthday?: string;
  /** HR-adatok címke → érték (elérhetőség, munkarend, jogosítványok, lejáratok); bér, bank, TAJ, adó NEM kerül ide */
  hr?: Record<string, string>;
  /** belépés napja ÉÉÉÉ-HH-NN (üresen: az első beosztott nap számít) */
  joined?: string;
  /** 16 év alatti gyermekek száma (a pótszabadsághoz; üresen a HR-tábla „Pótszabadság gyermek után” értéke) */
  children?: number;
  /** ebből fogyatékos gyermek (gyermekenként +2 nap) */
  disabledChildren?: number;
  /** plusz szabadság évenként (temetés, beteg gyermek, szülési stb.): év → napok, megjegyzés */
  extraLeave?: Record<string, { days: number; note: string }>;
  /** igaz: a személyes adatai (születésnap, évforduló, új kolléga, szabadság) nem jelennek meg az Üzemi TV-n */
  tvHidden?: boolean;
};
export function managerRoleFor(state: Pick<State, 'employeeProfiles'>, profile: EmployeeProfile) {
  return (
    profile.managerRole ?? (profile.manager ? (state.employeeProfiles?.[employeeKey(profile.manager)]?.role ?? '') : '')
  );
}
export const emptyEmployeeProfile: EmployeeProfile = { role: '', shiftCount: 2 };
export function employeeProfile(state: Pick<State, 'employeeProfiles'>, name: string): EmployeeProfile {
  return state.employeeProfiles?.[employeeKey(name)] ?? emptyEmployeeProfile;
}
export function setEmployeeProfile(state: State, name: string, profile: EmployeeProfile, extra: string[] = []): State {
  if (!employeeKey(name) || !['', ...jobRoles(state)].includes(profile.role) || ![1, 2].includes(profile.shiftCount))
    throw Error('Érvénytelen dolgozói munkakör vagy műszakrend.');
  const people = activeEmployees(state, extra),
    manager = profile.manager ? employeeKey(profile.manager) : profile.manager;
  const managerName = people.find(n => employeeKey(n) === manager);
  if (profile.managerRole === undefined && manager && !managerName)
    throw Error('A közvetlen felettes nem aktív kolléga.');
  const employees = [
    ...new Map(
      [...state.employees, cleanEmployeeName(name), ...(managerName ? [managerName] : [])].map(n => [
        employeeKey(n),
        n,
      ]),
    ).values(),
  ];
  const derivedRole = profile.managerRole ?? (manager ? state.employeeProfiles?.[manager]?.role : undefined);
  const withRole = derivedRole && derivedRole !== profile.role ? { ...profile, managerRole: derivedRole } : profile;
  const normalized =
    profile.shiftCount === 1 &&
    profile.shiftGroup !== 'C' &&
    profile.shiftGroup !== 'D' &&
    (profile.shiftGroup !== undefined || state.employeeProfiles?.[employeeKey(name)]?.shiftGroup !== undefined)
      ? { ...withRole, shiftGroup: '' as const }
      : withRole;
  const next = {
    ...state,
    employees,
    employeeProfiles: {
      ...state.employeeProfiles,
      // a HR-adatok (pl. SharePoint-átvétel) az adatlap mentésekor megmaradnak
      [employeeKey(name)]: {
        ...(state.employeeProfiles?.[employeeKey(name)]?.hr
          ? { hr: state.employeeProfiles[employeeKey(name)].hr }
          : {}),
        ...normalized,
        ...(manager !== undefined ? { manager } : {}),
      },
    },
  };
  validateEmployeeOrganization(next);
  return next;
}
export const roleForArea = (area: string): EmployeeRole =>
  ['Ferry', 'Orex', 'RisingSun'].includes(area)
    ? 'Gépkezelő'
    : ((
        {
          Műszakvezető: 'Műszakvezető',
          Karbantartás: 'Karbantartó',
          Raktár: 'Raktáros',
          Utómunka: 'Utómunkás',
          Iroda: 'Iroda',
        } as Record<string, EmployeeRole>
      )[area] ?? 'Egyéb');
/** Termelési munkakörök (saját beosztási részlegük van); minden más munkakör az „Iroda és vezetés” részlegbe kerül. */
const productionRoles = ['Gépkezelő', 'Műszakvezető', 'Karbantartó', 'Raktáros', 'Utómunkás'];
/** A részleg munkakörébe illik-e a kolléga munkaköre (az Irodába minden nem termelési munkakör). */
export const roleFits = (areaRole: EmployeeRole, role: EmployeeRole) =>
  areaRole === role || (areaRole === 'Iroda' && !!role && !productionRoles.includes(role));
export function shiftEligibility(state: Pick<State, 'employeeProfiles'>, name: string, area: string, shift: string) {
  const p = employeeProfile(state, name);
  if (p.shiftCount === 1 && shift !== 'Délelőtt') return '1 műszakos · csak délelőtt';
  if (area === 'Iroda' && shift !== 'Délelőtt') return 'Iroda · csak délelőtt';
  // a munkakör csak az automatikus tervezést köti: kézzel bárki bármelyik pozícióba tehető
  return '';
}
export function validateProfileAssignments(state: State, previous: Shift[]) {
  const before = new Map(previous.map(s => [s.id, s]));
  for (const s of state.shifts) {
    const old = before.get(s.id);
    if (
      old &&
      employeeKey(old.name) === employeeKey(s.name) &&
      old.date === s.date &&
      old.area === s.area &&
      old.shift === s.shift
    )
      continue;
    const issue = shiftEligibility(state, s.name, s.area, s.shift);
    if (issue) throw Error(s.name + ' · ' + issue);
  }
}

export function addJobRole(state: State, input: string): State {
  const role = cleanEmployeeName(input);
  if (!role || role.length > 100) throw Error('1–100 karakteres munkakörnevet adj meg.');
  if (jobRoles(state).some(r => employeeKey(r) === employeeKey(role)))
    throw Error('Ez a munkakör már szerepel a listában.');
  return { ...state, jobRoles: [...jobRoles(state), role] };
}
export function removeJobRole(state: State, role: string): State {
  if (Object.values(state.employeeProfiles ?? {}).some(p => p.role === role || p.managerRole === role))
    throw Error('Ez a munkakör kollégához van rendelve. Előbb sorold át az érintett kollégákat.');
  return { ...state, jobRoles: jobRoles(state).filter(r => r !== role) };
}
export function validateEmployeeOrganization(state: State) {
  const rotation = state.shiftGroupRotation;
  if (
    rotation &&
    (!/^20\d\d-\d\d-\d\d$/.test(rotation.week) ||
      Number.isNaN(Date.parse(rotation.week)) ||
      monday(rotation.week) !== rotation.week ||
      !['Délelőtt', 'Délután'].includes(rotation.aShift))
  )
    throw Error('Érvénytelen A/B műszakváltási referenciahét.');
  const roles = jobRoles(state);
  if (
    roles.length > 200 ||
    roles.some(r => !r.trim() || r !== cleanEmployeeName(r) || r.length > 100) ||
    new Set(roles.map(employeeKey)).size !== roles.length
  )
    throw Error('A munkakörlista hiányos vagy ismétlődő nevet tartalmaz.');
  const inactive = new Set(state.inactiveEmployees ?? []),
    profiles = state.employeeProfiles ?? {},
    known = new Set(activeEmployees(state, Object.keys(profiles)).map(employeeKey));
  for (const [name, p] of Object.entries(profiles)) {
    if (!name || name !== employeeKey(name)) throw Error('Érvénytelen dolgozói hivatkozás.');
    if (p.shiftGroup && !(shiftGroups as readonly string[]).includes(p.shiftGroup))
      throw Error('Csak A, B, C vagy D műszakcsoport választható.');
    if (p.shiftGroup === 'D' && p.shiftCount !== 1)
      throw Error('A D műszak fix délelőttös, egyműszakos kollégáknak választható.');
    if (p.shiftGroup === 'C' && p.shiftCount !== 1)
      throw Error('A C műszak fix délelőttös, egyműszakos kollégáknak választható.');
    if ((p.shiftGroup === 'A' || p.shiftGroup === 'B') && p.shiftCount !== 2)
      throw Error('A/B műszakcsoport csak kétműszakos kollégához rendelhető.');
    if (p.role && !roles.includes(p.role)) throw Error('Ismeretlen munkakör: ' + p.role);
    if (p.managerRole !== undefined) {
      if (p.managerRole && !roles.includes(p.managerRole)) throw Error('A felettes munkaköre nem található.');
      if (p.managerRole && p.role === p.managerRole)
        throw Error('A közvetlen felettes munkaköre nem lehet azonos a saját munkakörrel.');
      if (p.role === 'Tulajdonos' && p.managerRole)
        throw Error('A tulajdonos a szervezeti fa tetején áll, nem lehet közvetlen felettese.');
      continue;
    }
    if (p.role === 'Tulajdonos' && p.manager)
      throw Error('A tulajdonos a szervezeti fa tetején áll, nem lehet közvetlen felettese.');
    if (!p.manager || inactive.has(name)) continue;
    const manager = employeeKey(p.manager);
    if (p.manager !== manager) throw Error('Érvénytelen felettesi hivatkozás.');
    if (name === manager) throw Error('Senki sem lehet a saját közvetlen felettese.');
    if (!known.has(manager) || inactive.has(manager)) throw Error('A közvetlen felettes nem aktív kolléga.');
    const seen = new Set([name]);
    let cursor: string | undefined = manager;
    while (cursor) {
      if (seen.has(cursor)) throw Error('Körkörös felettesi kapcsolat nem menthető.');
      seen.add(cursor);
      cursor = profiles[cursor]?.manager ? employeeKey(profiles[cursor].manager!) : undefined;
    }
  }
  const edges = new Map<string, Set<string>>();
  for (const p of Object.values(profiles)) {
    const parent = managerRoleFor(state, p);
    if (p.role && parent && (parent !== p.role || p.managerRole !== undefined)) {
      const parents = edges.get(p.role) ?? new Set<string>();
      parents.add(parent);
      edges.set(p.role, parents);
    }
  }
  const done = new Set<string>(),
    path = new Set<string>();
  function visit(role: string) {
    if (path.has(role)) throw Error('Körkörös felettesi munkakörkapcsolat nem menthető.');
    if (done.has(role)) return;
    path.add(role);
    for (const parent of edges.get(role) ?? []) visit(parent);
    path.delete(role);
    done.add(role);
  }
  for (const role of edges.keys()) visit(role);
}

export function employeeShiftGroup(profile: EmployeeProfile | undefined): ShiftGroup | '' {
  if ((profile?.shiftGroup === 'C' || profile?.shiftGroup === 'D') && profile.shiftCount === 1)
    return profile.shiftGroup;
  return profile?.shiftCount === 1 && profile.role === 'Gépkezelő' ? 'C' : (profile?.shiftGroup ?? '');
}
