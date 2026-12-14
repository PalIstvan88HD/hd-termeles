import archive from '../../../../lib/employee-history.json';
import seed from '../../../../lib/seed.json';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { employeeDayStats, resolveEmployeeDay, type CompactEmployeeRow } from '../../../../lib/employees';
import { validReportRange } from '../../../../lib/report';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const url = new URL(req.url),
      date = url.searchParams.get('date') ?? '',
      machine = url.searchParams.get('machine') ?? 'Mind';
    if (!validReportRange(date, date) || !['Mind', 'Ferry', 'Orex', 'RisingSun', 'Utómunka'].includes(machine))
      return Response.json({ error: 'Érvénytelen dátum vagy gépszűrő.' }, { status: 400 });
    const state = await readWorkspace();
    const base = (archive.records as CompactEmployeeRow[])
      .filter(r => r[0] === date)
      .map(([date, employee, arm, kind, qty]) => ({ date, employee, arm, kind, qty }));
    const resolved = resolveEmployeeDay(
      base,
      state.imports,
      date,
      seed.imports.map(b => b.id),
    );
    return Response.json(
      { ...employeeDayStats(resolved.records, date, machine), source: resolved.source },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A dolgozói napi adatok most nem érhetők el.' }, { status: 500 });
  }
}
