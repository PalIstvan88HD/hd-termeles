import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { serverTeamReport } from '../../../../lib/team-report-server';
import { validReportRange } from '../../../../lib/report';
export async function GET(req: Request) {
  if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  const date = new URL(req.url).searchParams.get('date') ?? undefined;
  if (date && !validReportRange(date, date)) return Response.json({ error: 'Érvénytelen dátum.' }, { status: 400 });
  try {
    return Response.json(
      { report: serverTeamReport(await readWorkspace(), date) },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A csapatkimutatás nem tölthető be.' }, { status: 500 });
  }
}
