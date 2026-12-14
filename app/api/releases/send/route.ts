import { siteUser } from '../../../../lib/server-workspace';
import { getRelease } from '../../../../lib/release-store';
import { sendReleaseEmail } from '../../../../lib/release-mail';
export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    if (req.headers.get('origin') !== new URL(req.url).origin) return new Response(null, { status: 403 });
    const body = (await req.json()) as { id?: string };
    const r = body.id ? await getRelease(body.id) : null;
    if (!r) return new Response(null, { status: 404 });
    return Response.json({ release: await sendReleaseEmail(r) });
  } catch (e) {
    return Response.json({ error: (e as Error).message || 'A küldés nem sikerült.' }, { status: 400 });
  }
}
