import { siteUser, readWorkspace } from '../../../lib/server-workspace';
import { loadWorkCalendar } from '../../../lib/work-calendar-server';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const q = new URL(req.url).searchParams,
      year = Number(q.get('year'));
    if (!Number.isInteger(year) || year < 2025 || year > 2040)
      return Response.json({ error: 'Érvénytelen év.' }, { status: 400 });
    const state = await readWorkspace();
    return Response.json(
      { calendar: await loadWorkCalendar(year, state, q.get('refresh') === '1') },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A naptár nem frissíthető.' }, { status: 500 });
  }
}
