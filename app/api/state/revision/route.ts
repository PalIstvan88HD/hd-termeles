import { env } from 'cloudflare:workers';
import { siteUser } from '../../../../lib/server-workspace';

// Könnyű változásfigyelés: csak a munkaterület revíziószámát adja vissza.
// A kliens ezzel dönti el, hogy szükséges-e a teljes állapot újratöltése,
// így a 30 másodperces frissítés nem tölti le feleslegesen a teljes adatot.
export async function GET() {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const db = env.DB!;
    const row = await db
      .prepare('SELECT revision FROM workspace WHERE id=?')
      .bind('rotatech')
      .first<{ revision: number }>();
    // A gyors jelölések (casting_checks) külön táblában vannak, nem emelik a revíziót,
    // ezért a bélyegbe a legutóbbi jelölés idejét és számát is belevesszük.
    let checks = '';
    try {
      const c = await db
        .prepare('SELECT MAX(updated_at) AS at, COUNT(*) AS n FROM casting_checks')
        .first<{ at: string | null; n: number }>();
      checks = `${c?.at ?? ''}#${c?.n ?? 0}`;
    } catch {
      // A tábla az első jelölésig nem létezik.
    }
    const revision = row?.revision ?? 0;
    return Response.json({ revision, stamp: `${revision}|${checks}` }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Az adatbázis nem érhető el. Próbáld újra.' }, { status: 500 });
  }
}
