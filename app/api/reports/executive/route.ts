import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { validReportRange } from '../../../../lib/report';
import { serverExecutive } from '../../../../lib/executive-server';

// Vezetői összefoglaló: főmutatók, trend, top termékek, kollégák, csapatok és előrejelzés egy kérésben.
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const q = new URL(req.url).searchParams,
      from = q.get('from') ?? '',
      to = q.get('to') ?? '',
      machine = q.get('machine') ?? 'Mind';
    if (!validReportRange(from, to) || !['Mind', 'Ferry', 'Orex', 'RisingSun'].includes(machine))
      return Response.json({ error: 'Érvénytelen időszak vagy gépszűrő.' }, { status: 400 });
    const report = serverExecutive(await readWorkspace(), from, to, machine);
    return Response.json({ report }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A vezetői összefoglaló most nem tölthető be.' }, { status: 500 });
  }
}
