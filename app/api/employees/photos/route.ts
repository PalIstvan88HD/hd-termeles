import { env } from 'cloudflare:workers';
import archive from '../../../../lib/employee-history.json';
import { siteUser } from '../../../../lib/server-workspace';
export async function GET() {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const rows = await env
      .DB!.prepare('SELECT key,name,updated_at AS updatedAt FROM employee_photos')
      .all<{ key: string; name: string; updatedAt: string }>();
    return Response.json(
      { photos: Object.fromEntries(rows.results.map(p => [p.key, p])), employees: archive.names },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A dolgozói képek listája nem tölthető be.' }, { status: 500 });
  }
}
