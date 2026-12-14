// MEO a SharePointból: állapot és adatok (GET), összekötés / frissítés / leválasztás (POST).
import { siteUser } from '../../../lib/server-workspace';
import {
  connectPoll,
  connectStart,
  disconnect,
  freshen,
  spAfterwork,
  spQuality,
  spStatus,
  syncNow,
} from '../../../lib/sp-meo';
import { normText } from '../../../lib/field';

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (e: unknown) => json({ error: (e as Error).message || 'A művelet nem sikerült.' }, 400);

export async function GET(req: Request) {
  if (!(await siteUser())) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  try {
    const q = new URL(req.url).searchParams;
    if (q.get('view') === 'status') return json(await spStatus());
    await freshen();
    const days = Math.min(400, Math.max(1, Number(q.get('days') ?? 31) || 31));
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const [items, afterwork, status] = await Promise.all([spQuality(since), spAfterwork(since), spStatus()]);
    // keresés termékre / cikkszámra / azonosítóra (pl. a termékkartonon)
    const search = normText(q.get('q') ?? '');
    if (search) {
      const hit = (...s: (string | undefined)[]) => s.some(x => x && normText(x).includes(search));
      return json({
        items: items.filter(i => hit(i.data.product, i.data.sku, i.data.serial)),
        afterwork: afterwork.filter(a => hit(a.product, a.sku, a.serial)),
        status,
      });
    }
    return json({ items, afterwork, status });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    const { action } = (await req.json()) as { action?: string };
    if (action === 'connect-start') return json(await connectStart());
    if (action === 'connect-poll') return json({ state: await connectPoll(user.displayName ?? '') });
    if (action === 'disconnect') {
      await disconnect();
      return json({ ok: true });
    }
    if (action === 'sync') {
      await syncNow();
      return json(await spStatus());
    }
    return json({ error: 'Ismeretlen művelet.' }, 400);
  } catch (e) {
    return fail(e);
  }
}
