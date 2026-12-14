import { dateAdd, type State } from './model';
import { employeeKey, machineForArm, type EmployeeRecord } from './employees';
import { validReportRange, productionTotal } from './report';
export const productionMachines = ['Ferry', 'Orex', 'RisingSun'] as const;
export type ProductionMachine = (typeof productionMachines)[number];
export type ProductionTeam = {
  id: string;
  teamId: string;
  name: string;
  machine: ProductionMachine;
  members: string[];
  from: string;
  to: string | null;
  targetLoads: number | null;
};
/**
 * Gépnorma műszakonként (kar / csapat / műszak): values = délelőtt, pm = délután. A régi, csak `values`-t tartalmazó
 * beállításnál a délután is a `values` értéke (a gépkezelő páros egy műszakban dolgozik, a norma eddig is erre szólt).
 */
export type NormShift = 'Délelőtt' | 'Délután';
export type MachineTeamNorms = {
  from: string;
  values: Record<ProductionMachine, number | null>;
  pm?: Record<ProductionMachine, number | null>;
};
export function machineTeamNorm(state: State, date: string, machine: ProductionMachine, shift: NormShift = 'Délelőtt') {
  const n = [...(state.machineTeamNorms ?? [])]
    .filter(n => n.from <= date)
    .sort((a, b) => b.from.localeCompare(a.from))[0];
  if (!n) return null;
  return (shift === 'Délután' && n.pm && machine in n.pm ? n.pm[machine] : n.values[machine]) ?? null;
}
const onDuty = (status: string) => status === 'Beosztva' || status === 'Próbanap';
/** A páros műszakja az adott napon a műszakbeosztásból (ha nincs beosztva: délelőtt). */
export function teamShift(state: State, team: Pick<ProductionTeam, 'members'>, date: string): NormShift {
  const keys = new Set(team.members.map(employeeKey));
  const s = state.shifts.find(s => s.date === date && onDuty(s.status) && keys.has(employeeKey(s.name)));
  return s?.shift === 'Délután' ? 'Délután' : 'Délelőtt';
}
/**
 * Havi normateljesítés gépre: a kemencébe küldött kar a napi normához képest. Napi norma gépenként = a beosztásban
 * azon a gépen dolgozó műszakok (délelőtt / délután) normájának összege; ha a géphez aznap nincs beosztás, egy
 * délelőtti műszakkal számolunk. Ahol nincs érvényes norma, az a nap-gép kimarad (a tényadata is).
 */
export function normFulfilment(
  state: State,
  actual: { date: string; arm: string; kind: string; qty: number }[],
  machine: string = 'Mind',
) {
  const loads = new Map<string, number>();
  for (const r of actual) {
    const m = machineForArm(r.arm);
    if (r.kind !== 'Kemencébe küldés' || !productionMachines.includes(m as ProductionMachine)) continue;
    if (machine !== 'Mind' && m !== machine) continue;
    loads.set(r.date + '|' + m, (loads.get(r.date + '|' + m) ?? 0) + r.qty);
  }
  let actualLoads = 0,
    expected = 0,
    skipped = 0;
  const days = new Set<string>();
  for (const [k, qty] of loads) {
    const [date, m] = k.split('|') as [string, ProductionMachine];
    const staffed = [
      ...new Set(state.shifts.filter(s => s.date === date && s.area === m && onDuty(s.status)).map(s => s.shift)),
    ].filter((s): s is NormShift => s === 'Délelőtt' || s === 'Délután');
    const norms = (staffed.length ? staffed : (['Délelőtt'] as NormShift[])).map(s =>
      machineTeamNorm(state, date, m, s),
    );
    if (norms.some(n => n === null)) {
      skipped++;
      continue;
    }
    actualLoads += qty;
    expected += norms.reduce<number>((a, n) => a + (n ?? 0), 0);
    days.add(date);
  }
  return {
    loads: actualLoads,
    expected,
    diff: actualLoads - expected,
    percent: expected > 0 ? (actualLoads / expected) * 100 : null,
    days: days.size,
    skipped,
  };
}
export type TeamMaterial = { id: string; date: string; assignmentId: string; kg: number };
export type QualityEntry = {
  id: string;
  date: string;
  assignmentId: string;
  machine?: ProductionMachine;
  product: string;
  defect: string;
  qty: number;
  at: string;
};
export type TvSettings = {
  machines: boolean;
  teams: boolean;
  norms: boolean;
  monthly: boolean;
  quality: boolean;
  monthlyMachines?: boolean;
  teamRanking?: boolean;
  workforce?: boolean;
  materials?: boolean;
  /** Vezetői összefoglaló az előző teljes hónapról (főmutatók, top termékek, előrejelzés). */
  executive?: boolean;
  /** Öntésterv a heti nézetben (alapból be). */
  castingPlan?: boolean;
  /** Műszakbeosztás a heti nézetben (alapból be). */
  shiftPlan?: boolean;
  /** A következő hét kiadott öntésterve / műszakbeosztása (alapból be). */
  castingPlanNext?: boolean;
  shiftPlanNext?: boolean;
  /** A hét szerszámcseréi napokra bontva, előkészítési állapottal (alapból be). */
  toolChanges?: boolean;
  /** Ha a hétre nincs kiadott terv/beosztás, a szerkesztés alatti változat jelenjen meg „nem kiadott” jelöléssel. */
  unreleased?: boolean;
  /** MEO: nyitott selejt (piros) és javítandó (sárga) tételek, tételenként egy dián (alapból be). */
  meoItems?: boolean;
  /** MEO-összesítő: a hónap selejtje darabban és értékben, csapatonként, hibánként (alapból be). */
  meoStats?: boolean;
  /** Karbantartás: bent lévő hibabejelentések, egyenként egy dián, állapottal (alapból be). */
  maintenance?: boolean;
  /** Napi MEO-mérleg: ma ellenőrzött, megfelelt %, selejt, javítandó (alapból be). */
  meoDaily?: boolean;
  /** MEO-hibatábla: a hónap hibái képpel, súllyal, értékkel, gyártóval és személyes rangsor (alapból be). */
  meoBoard?: boolean;
  /** Biztonság: napok baleset nélkül (csak ha az utolsó baleset napja meg van adva). */
  safety?: boolean;
  /** az utolsó munkahelyi baleset napja (ÉÉÉÉ-HH-NN) */
  lastAccident?: string;
  /** eddigi leghosszabb baleset nélküli időszak napban (kézzel; ha a mostani hosszabb, az számít) */
  accidentRecord?: number;
  /** Születésnapok (a héten) és új kollégák (az elmúlt 30 napban) (alapból be). */
  celebrations?: boolean;
  seconds: number;
};
export const defaultTvSettings: TvSettings = {
  machines: true,
  teams: true,
  norms: true,
  monthly: true,
  quality: true,
  monthlyMachines: false,
  teamRanking: false,
  workforce: false,
  materials: false,
  executive: false,
  castingPlan: true,
  shiftPlan: true,
  castingPlanNext: true,
  shiftPlanNext: true,
  toolChanges: true,
  unreleased: false,
  meoItems: true,
  meoStats: true,
  maintenance: true,
  meoDaily: true,
  meoBoard: true,
  safety: true,
  celebrations: true,
  seconds: 20,
};
export const teamOn = (t: ProductionTeam, date: string) => t.from <= date && (!t.to || t.to >= date);
export function teamFor(state: State, date: string, machine: string, employee: string) {
  return productionMachines.includes(machine as ProductionMachine)
    ? (state.productionTeams ?? []).find(
        t => teamOn(t, date) && t.members.some(n => employeeKey(n) === employeeKey(employee)),
      )
    : undefined;
}
export function validateProductionTeams(state: State) {
  if (new Set((state.machineTeamNorms ?? []).map(n => n.from)).size !== (state.machineTeamNorms ?? []).length)
    throw Error('Egy kezdőnaphoz egy gépnorma-beállítás menthető.');
  for (const n of state.machineTeamNorms ?? [])
    if (
      !validReportRange(n.from, n.from) ||
      [n.values, n.pm ?? n.values].some(v =>
        productionMachines.some(m => v[m] !== null && (!Number.isFinite(v[m]) || v[m]! <= 0)),
      )
    )
      throw Error('Érvénytelen gépnorma.');
  for (const rows of [state.teamMaterials ?? [], state.qualityEntries ?? []])
    if (new Set(rows.map(r => r.id)).size !== rows.length) throw Error('Ismétlődő naplóbejegyzés.');
  const teams = state.productionTeams ?? [],
    ids = new Set<string>();
  for (const t of teams) {
    if (ids.has(t.id)) throw Error('Ismétlődő csapatverzió.');
    ids.add(t.id);
    if (
      !t.id ||
      !t.teamId ||
      !t.name.trim() ||
      !productionMachines.includes(t.machine) ||
      !validReportRange(t.from, t.to ?? t.from) ||
      t.members.length !== 2 ||
      t.members.some(n => !employeeKey(n)) ||
      new Set(t.members.map(employeeKey)).size !== 2 ||
      (t.targetLoads !== null && (!Number.isFinite(t.targetLoads) || t.targetLoads <= 0))
    )
      throw Error('A csapathoz két különböző kolléga, gép és érvényes időszak szükséges.');
  }
  for (let i = 0; i < teams.length; i++)
    for (let j = i + 1; j < teams.length; j++) {
      const a = teams[i],
        b = teams[j];
      if (a.from > (b.to ?? '9999-12-31') || b.from > (a.to ?? '9999-12-31')) continue;
      if (a.teamId === b.teamId || a.members.some(n => b.members.some(m => employeeKey(n) === employeeKey(m))))
        throw Error(
          'Egy kolléga egy napon csak egy gépkezelő csapatban szerepelhet. Az előző párosítás időszakát előbb zárd le.',
        );
    }
  for (const r of [...(state.teamMaterials ?? []), ...(state.qualityEntries ?? [])]) {
    const t = teams.find(t => t.id === r.assignmentId);
    if (!validReportRange(r.date, r.date) || !t || !teamOn(t, r.date))
      throw Error('A felhasználás vagy minőségügyi tétel napjára nincs érvényes csapatbesorolás.');
  }
  if (
    new Set((state.teamMaterials ?? []).map(r => r.assignmentId + '|' + r.date)).size !==
    (state.teamMaterials ?? []).length
  )
    throw Error('Egy csapathoz egy napon egy alapanyag-összesítés menthető.');
}
export function saveTeamVersion(state: State, input: ProductionTeam) {
  const previous = (state.productionTeams ?? [])
    .filter(t => t.teamId === input.teamId && t.from < input.from)
    .sort((a, b) => b.from.localeCompare(a.from))[0];
  if ((state.productionTeams ?? []).some(t => t.teamId === input.teamId && t.from >= input.from))
    throw Error('Új összetételt az előző verzió kezdőnapja utáni naptól adj meg.');
  const shares = (t: ProductionTeam) =>
    t.teamId !== input.teamId &&
    t.members.some(n => input.members.some(m => employeeKey(n) === employeeKey(m))) &&
    (!t.to || t.to >= input.from);
  // Egy kolléga egyszerre csak egy csapatban lehet: az új csapat kezdőnapjától a régi, közös tagú csapat lezárul.
  // Azonos kezdőnapú régi csapat lecserélődik (ha nem hivatkozik rá bejegyzés); később induló csapattal ütközés hiba.
  const referenced = new Set(
    [...(state.teamMaterials ?? []), ...(state.qualityEntries ?? [])].map(r => r.assignmentId),
  );
  const kept: ProductionTeam[] = [];
  for (const t of state.productionTeams ?? []) {
    if (t.id === previous?.id && (!t.to || t.to >= input.from)) kept.push({ ...t, to: dateAdd(input.from, -1) });
    else if (shares(t) && t.from < input.from) kept.push({ ...t, to: dateAdd(input.from, -1) });
    else if (shares(t) && t.from > input.from)
      throw Error(
        `Egy kolléga egy napon csak egy gépkezelő csapatban szerepelhet: a(z) ${t.name} csapat ${t.from}-tól már érvényes.`,
      );
    else if (shares(t)) {
      if (referenced.has(t.id))
        throw Error(
          `A(z) ${t.name} csapat ${t.from}-tól már rögzített adatokkal rendelkezik; ennél későbbi kezdőnapot adj meg.`,
        );
    } else kept.push(t);
  }
  const next = { ...state, productionTeams: [...kept, input] };
  validateProductionTeams(next);
  return next;
}
/** Csapatverzió törlése (csak ha nincs rá hivatkozó alapanyag- vagy minőségügyi bejegyzés). */
export function deleteTeamVersion(state: State, id: string) {
  if ([...(state.teamMaterials ?? []), ...(state.qualityEntries ?? [])].some(r => r.assignmentId === id))
    throw Error('A csapathoz alapanyag- vagy minőségügyi bejegyzés tartozik; törlés helyett zárd le az időszakát.');
  return { ...state, productionTeams: (state.productionTeams ?? []).filter(t => t.id !== id) };
}
/**
 * Gépes páros-e: kimarad a csapatteljesítményből, ha minden tagnak van munkaköre és egyik sem gépkezelő
 * (pl. két raktáros, mint Bernula Tamás és Fazakas Mihály). Munkakör nélküli tag esetén marad (nem tudjuk).
 */
export function machineTeam(state: Pick<State, 'employeeProfiles'>, t: Pick<ProductionTeam, 'members'>) {
  const roles = t.members.map(m => state.employeeProfiles?.[employeeKey(m)]?.role);
  return !roles.length || roles.some(r => !r || r === 'Gépkezelő');
}
export type TeamScore = {
  id: string;
  name: string;
  machine: string;
  members: string[];
  loads: number;
  products: number;
  changes: number;
  arms: string[];
  days: number;
  expected: number | null;
  percent: number | null;
  kg: number | null;
  defects: number;
  hasData: boolean;
  machines?: { machine: string; loads: number; products: number; expected: number | null; percent: number | null }[];
  memberTotals?: { name: string; loads: number; products: number }[];
  /** a páros műszakjai a rögzített napokon (a norma ehhez igazodik) */
  shifts?: NormShift[];
};
export function teamScores(
  state: State,
  rows: EmployeeRecord[],
  from: string,
  to: string,
): { teams: TeamScore[]; unassignedLoads: number; unassignedProducts: number } {
  const selected = rows.filter(
      r => r.date >= from && r.date <= to && productionMachines.includes(machineForArm(r.arm) as ProductionMachine),
    ),
    buckets = new Map<string, { team: ProductionTeam; rows: EmployeeRecord[] }>(),
    unknown: EmployeeRecord[] = [];
  for (const r of selected) {
    const t = teamFor(state, r.date, machineForArm(r.arm), r.employee);
    if (!t || !machineTeam(state, t)) {
      unknown.push(r);
      continue;
    }
    const b = buckets.get(t.id) ?? { team: t, rows: [] };
    b.rows.push(r);
    buckets.set(t.id, b);
  }
  for (const t of state.productionTeams ?? [])
    if ((teamOn(t, to) || (t.from <= to && (!t.to || t.to >= from))) && machineTeam(state, t))
      if (!buckets.has(t.id)) buckets.set(t.id, { team: t, rows: [] });
  const teams = [...buckets.values()].map(({ team: t, rows: rr }) => {
    const dates = [...new Set(rr.map(r => r.date))],
      totals = productionTotal(rr.map(r => ({ ...r, product: '', scrap: 0 })));
    let expected = 0,
      complete = !!dates.length;
    const machines = productionMachines.flatMap(machine => {
      const machineRows = rr.filter(r => machineForArm(r.arm) === machine);
      if (!machineRows.length) return [];
      const mt = productionTotal(machineRows.map(r => ({ ...r, product: '', scrap: 0 })));
      let machineExpected = 0,
        known = true;
      for (const date of new Set(machineRows.map(r => r.date))) {
        const targets = (state.employeeTargets ?? []).filter(
            x =>
              x.date === date &&
              x.machine === machine &&
              t.members.some(n => employeeKey(n) === employeeKey(x.employee)),
          ),
          manual = targets.filter(x => x.manual),
          target = manual.length
            ? Math.max(...manual.map(x => x.expected))
            : (machineTeamNorm(state, date, machine, teamShift(state, t, date)) ??
              (machine === t.machine ? t.targetLoads : null) ??
              (targets.length ? Math.max(...targets.map(x => x.expected)) : null));
        if (target === null || target <= 0) {
          known = false;
          complete = false;
        } else {
          expected += target;
          machineExpected += target;
        }
      }
      return [
        {
          machine,
          loads: mt.loads,
          products: mt.products,
          expected: known ? machineExpected : null,
          percent: known && machineExpected > 0 && mt.hasLoads ? (mt.loads / machineExpected) * 100 : null,
        },
      ];
    });
    const materials = (state.teamMaterials ?? []).filter(
        r => r.assignmentId === t.id && r.date >= from && r.date <= to,
      ),
      materialDays = new Set(materials.map(r => r.date));
    const materialComplete = dates.length > 0 && dates.every(d => materialDays.has(d));
    const memberTotals = t.members.map(name => {
      const mt = productionTotal(
        rr.filter(r => employeeKey(r.employee) === employeeKey(name)).map(r => ({ ...r, product: '', scrap: 0 })),
      );
      return { name, loads: mt.loads, products: mt.products };
    });
    return {
      id: t.id,
      name: t.name,
      machine: machines.map(m => m.machine).join(' / ') || t.machine,
      members: t.members,
      loads: totals.loads,
      products: totals.products,
      changes: totals.changes,
      arms: [...new Set(rr.map(r => r.arm))].sort(),
      days: dates.length,
      expected: complete ? expected : null,
      percent: complete && expected > 0 && totals.hasLoads ? (totals.loads / expected) * 100 : null,
      kg: materialComplete ? materials.reduce((n, r) => n + r.kg, 0) : null,
      defects: (state.qualityEntries ?? [])
        .filter(q => q.assignmentId === t.id && q.date >= from && q.date <= to)
        .reduce((n, q) => n + q.qty, 0),
      hasData: totals.hasData,
      machines,
      memberTotals,
      shifts: [...new Set(dates.map(d => teamShift(state, t, d)))],
    };
  });
  const total = productionTotal(unknown.map(r => ({ ...r, product: '', scrap: 0 })));
  return { teams, unassignedLoads: total.loads, unassignedProducts: total.products };
}
