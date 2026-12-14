import products from '../../../../lib/product-history.json';
import employees from '../../../../lib/employee-history.json';
import afterwork from '../../../../lib/afterwork-history.json';
import seed from '../../../../lib/seed.json';
import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { validReportRange } from '../../../../lib/report';
import { arms } from '../../../../lib/model';
import { mergeAfterwork } from '../../../../lib/afterwork';
import { employeeRange, productRange, buildToplists, buildLidReport, teamRank } from '../../../../lib/toplists';
import type { CompactEmployeeRow } from '../../../../lib/employees';
import { isActiveEmployee } from '../../../../lib/employee-directory';
import { teamFor } from '../../../../lib/production-teams';
import { retroTeamState } from '../../../../lib/executive-report';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const q = new URL(req.url).searchParams,
      from = q.get('from') ?? '',
      to = q.get('to') ?? '',
      machine = q.get('machine') ?? 'Mind',
      arm = q.get('arm') ?? 'Mind';
    if (
      !validReportRange(from, to) ||
      !['Mind', 'Ferry', 'Orex', 'RisingSun'].includes(machine) ||
      (arm !== 'Mind' && !arms.some(a => a.id === arm && (machine === 'Mind' || a.machine === machine)))
    )
      return Response.json({ error: 'Érvénytelen időszak vagy gépszűrő.' }, { status: 400 });
    const state = await readWorkspace(),
      seedIds = seed.imports.map(b => b.id),
      base = (employees.records as CompactEmployeeRow[]).map(([date, employee, arm, kind, qty]) => ({
        date,
        employee,
        arm,
        kind,
        qty,
      }));
    const productRows = productRange(products.records, state.imports, from, to, seedIds),
      afterRows = mergeAfterwork(afterwork.records, state.imports, seedIds),
      workers = employeeRange(base, state.imports, from, to, seedIds),
      lists = buildToplists(productRows, afterRows, workers, from, to, machine, arm),
      lids = buildLidReport(productRows, afterRows, from, to, machine, arm);
    // személyzeti toplisták: csak a jelenlegi kollégák (a rangsor előtt szűrve, hogy 10 aktív kolléga legyen)
    const active = isActiveEmployee(state),
      people = new Set(['employees', 'afterwork-employees', 'employee-loads', 'tool-employees']),
      activeLists = buildToplists(
        productRows,
        afterRows.filter(r => !r.employee || active(r.employee)),
        workers.filter(r => active(r.employee)),
        from,
        to,
        machine,
        arm,
      ),
      // csapatok: a dolgozó csapata az adott napon (a később létrehozott csapatok visszamenőleg érvényesek)
      teamState = retroTeamState(state),
      teamOf = (r: { date: string; arm: string; employee: string }) =>
        teamFor(teamState, r.date, arms.find(a => a.id === r.arm)?.machine ?? '', r.employee)?.name,
      teams = [
        teamRank(workers, from, to, 'Termék', teamOf, 'team-products', 'Top csapatok · öntött termék', 'db', machine),
        teamRank(workers, from, to, 'Kemencébe küldés', teamOf, 'team-loads', 'Top csapatok · karszám', 'kar', machine),
        teamRank(
          workers,
          from,
          to,
          'Szerszámcsere',
          teamOf,
          'team-tools',
          'Top csapatok · szerszámcsere',
          'csere',
          machine,
        ),
      ],
      shown = [...lists.map(l => (people.has(l.id) ? activeLists.find(x => x.id === l.id)! : l)), ...teams];
    return Response.json({ lists: shown, lids }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A toplisták most nem tölthetők be.' }, { status: 500 });
  }
}
