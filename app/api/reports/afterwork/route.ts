import archive from '../../../../lib/afterwork-history.json';
import seed from '../../../../lib/seed.json';
import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { mergeAfterwork, afterworkRows } from '../../../../lib/afterwork';
import { validReportRange } from '../../../../lib/report';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const u = new URL(req.url),
      from = u.searchParams.get('from') ?? '',
      to = u.searchParams.get('to') ?? '';
    if (!validReportRange(from, to)) return Response.json({ error: 'Érvénytelen időszak.' }, { status: 400 });
    const state = await readWorkspace();
    const records = afterworkRows(
      mergeAfterwork(
        archive.records,
        state.imports,
        seed.imports.map(b => b.id),
      ),
      from,
      to,
    );
    return Response.json(
      { records, inactive: state.inactiveEmployees ?? [] },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Az utómunka adatai most nem érhetők el.' }, { status: 500 });
  }
}
