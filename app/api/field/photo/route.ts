// Fotó a MEO-tételhez vagy hibabejelentéshez: feltöltés (POST, a telefonon előre kicsinyítve) és megtekintés (GET).
import { env } from 'cloudflare:workers';
import { siteUser } from '../../../../lib/server-workspace';
import { MAX_PHOTO_BYTES, limitedForm, photoContentType, readLimited } from '../../../../lib/photo-validation';
import { photoInUse } from '../../../../lib/field-store';

export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return new Response(null, { status: 403 });
    const bytes = await readLimited(req, MAX_PHOTO_BYTES);
    if (!bytes)
      return Response.json({ error: 'A kép túl nagy (legfeljebb 2 MB).' }, { status: 413 });
    const type = photoContentType(bytes);
    if (!type) return Response.json({ error: 'Csak JPEG, PNG vagy WebP kép tölthető fel.' }, { status: 400 });
    const key = 'field-photos/' + crypto.randomUUID();
    await env.BUCKET!.put(key, bytes, { httpMetadata: { contentType: type } });
    return Response.json({ photo: { key, at: new Date().toISOString() } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A fotó feltöltése nem sikerült.' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    const key = new URL(req.url).searchParams.get('key') ?? '';
    if (!/^field-photos\/[a-f0-9-]{36}$/.test(key) || !(await photoInUse(key)))
      return new Response(null, { status: 404 });
    const object = await env.BUCKET!.get(key);
    if (!object) return new Response(null, { status: 404 });
    return new Response(object.body, {
      headers: {
        'Content-Type': object.httpMetadata?.contentType ?? 'image/jpeg',
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
