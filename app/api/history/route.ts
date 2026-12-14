import history from '../../../lib/history.json';
import { siteUser } from '../../../lib/server-workspace';

// A történeti NormaX-adat (lib/history.json) csak kiadással változik, ezért
// külön végponton, ETag-gel szolgáljuk ki. A böngésző ismételt betöltéskor
// csak egy rövid 304-es választ kap, a ~1,2 MB-os adatot nem tölti le újra.
const etag = `"${history.version}:${history.lastDate}:${history.records.length}"`;

export async function GET(req: Request) {
  if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  const headers = { 'Cache-Control': 'private, no-cache', ETag: etag };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return Response.json({ history }, { headers });
}
