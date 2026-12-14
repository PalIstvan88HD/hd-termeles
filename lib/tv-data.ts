// Üzemi TV – szerveroldali adat-előkészítés: csak a gépkezelő csapatok, szervezeti felépítés diánként.
import type { State } from './model';
import type { TeamReport } from './team-report';
import type { TeamScore } from './production-teams';
import { employeeProfile } from './employee-profiles';
import { organizationTree, type OrganizationNode } from './organization';

/** Nem gépkezelő munkakörök: ezek csapatai nem jelennek meg a TV teljesítménydiáin. */
const NON_MACHINE = /utomunk|karbantart|raktar|minoseg/;
const roleKey = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('hu');

/** Gépkezelő csapat: van gépkezelő tagja, vagy (munkakör nélkül) öntött ténylegesen. */
export function isMachineTeam(state: State, t: Pick<TeamScore, 'members' | 'loads'>) {
  const roles = t.members.map(m => roleKey(employeeProfile(state, m).role ?? ''));
  if (roles.some(r => r.includes('gepkezelo'))) return true;
  if (roles.some(r => r && NON_MACHINE.test(r))) return false;
  return t.loads > 0;
}

const byPercent = (a: TeamScore, b: TeamScore) =>
  (b.percent ?? -1) - (a.percent ?? -1) || b.loads - a.loads || a.name.localeCompare(b.name, 'hu');

/** A csapatjelentés a TV-hez: csak gépkezelő csapatok; a havi és éves rangsor ebből. */
export function tvTeamReport(state: State, report: TeamReport) {
  const keep = (rows: TeamScore[]) => rows.filter(t => isMachineTeam(state, t));
  const ranking = keep(report.ranking);
  return {
    ...report,
    daily: { ...report.daily, teams: keep(report.daily.teams) },
    monthly: { ...report.monthly, teams: keep(report.monthly.teams) },
    yearly: {
      ...report.yearly,
      teams: keep(report.yearly.teams)
        .filter(t => t.days > 0)
        .sort(byPercent),
    },
    ranking,
    leader: ranking[0] ?? null,
  };
}
export type TvTeamReport = ReturnType<typeof tvTeamReport>;

/** Gépenkénti vezetői adatok a TV-hez (hatékonyság, kollégák, előrejelzés) – csak a szükséges mezők. */
export type TvMachineExec = Pick<
  import('./executive-report').ExecutiveReport,
  'ratios' | 'people' | 'forecast' | 'kpis'
> & { machine: string };

export type OrgSlide = {
  manager: { name: string; role: string };
  reports: { name: string; role: string; group?: string }[];
};
/** Szervezeti felépítés diánként: minden vezető a közvetlen beosztottaival (a műszakcsoportok kibontva). */
export function orgSlides(state: State): OrgSlide[] {
  const { roots } = organizationTree(state);
  const out: OrgSlide[] = [];
  const direct = (n: OrganizationNode) =>
    n.children.flatMap(c =>
      c.role === 'Műszakcsoport'
        ? c.children.map(g => ({ node: g, group: c.name }))
        : [{ node: c, group: undefined as string | undefined }],
    );
  const walk = (n: OrganizationNode) => {
    const reports = direct(n);
    if (reports.length)
      out.push({
        manager: { name: n.name, role: n.role },
        reports: reports.map(r => ({ name: r.node.name, role: r.node.role, ...(r.group ? { group: r.group } : {}) })),
      });
    for (const r of reports) walk(r.node);
  };
  for (const r of roots) walk(r);
  return out;
}
