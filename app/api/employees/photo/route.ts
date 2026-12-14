import { env } from 'cloudflare:workers';
import { siteUser } from '../../../../lib/server-workspace';
import { cleanEmployeeName, employeeKey } from '../../../../lib/employees';
import { MAX_PHOTO_BYTES, limitedForm, photoContentType, readLimited } from '../../../../lib/photo-validation';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return new Response('Bejelentkezés szükséges.', { status: 401 });
    const key = employeeKey(new URL(req.url).searchParams.get('employee') ?? '');
    if (!key || key.length > 150) return new Response('Nincs kép.', { status: 404 });
    const photo = await env
      .DB!.prepare('SELECT object_key,content_type FROM employee_photos WHERE key=?')
      .bind(key)
      .first<{ object_key: string; content_type: string }>();
    if (!photo) return new Response('Nincs kép.', { status: 404 });
    const object = await env.BUCKET!.get(photo.object_key);
    if (!object) return new Response('Nincs kép.', { status: 404 });
    return new Response(object.body, {
      headers: {
        'Content-Type': photo.content_type,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A kép nem érhető el.', { status: 500 });
  }
}
export async function POST(req: Request) {
  try {
    const user = await siteUser();
    if (!user) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return Response.json({ error: 'Érvénytelen kérés.' }, { status: 403 });
    if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES + 10000)
      return Response.json({ error: 'A kép legfeljebb 2 MB lehet.' }, { status: 413 });
    const body = await readLimited(req, MAX_PHOTO_BYTES + 10000);
    if (!body)
      return Response.json({ error: 'A kép legfeljebb 2 MB lehet.' }, { status: 413 });
    const form = await new Response(body, {
      headers: { 'Content-Type': req.headers.get('content-type') ?? '' },
    }).formData();
    const rawName = form.get('name'),
      file = form.get('photo');
    const name = typeof rawName === 'string' ? cleanEmployeeName(rawName) : '';
    if (!name || name.length > 150 || !(file instanceof File))
      return Response.json({ error: 'Dolgozónév és képfájl szükséges.' }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer()),
      contentType = photoContentType(bytes);
    if (!contentType)
      return Response.json({ error: 'Legfeljebb 2 MB-os JPEG, PNG vagy WebP képet válassz.' }, { status: 400 });
    const key = employeeKey(name),
      updatedAt = new Date().toISOString(),
      objectKey = 'employee-photos/' + crypto.randomUUID();
    await env.BUCKET!.put(objectKey, bytes, { httpMetadata: { contentType } });
    await env
      .DB!.prepare(
        'INSERT INTO employee_photos (key,name,object_key,content_type,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET name=excluded.name,object_key=excluded.object_key,content_type=excluded.content_type,updated_at=excluded.updated_at',
      )
      .bind(key, name, objectKey, contentType, updatedAt)
      .run();
    return Response.json({ photo: { key, name, updatedAt } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A kép mentése nem sikerült. Próbáld újra.' }, { status: 500 });
  }
}
export async function DELETE(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return Response.json({ error: 'Érvénytelen kérés.' }, { status: 403 });
    const key = employeeKey(new URL(req.url).searchParams.get('employee') ?? '');
    if (!key || key.length > 150) return Response.json({ error: 'Hiányzó dolgozónév.' }, { status: 400 });
    await env.DB!.prepare('DELETE FROM employee_photos WHERE key=?').bind(key).run();
    // Remove the assignment only. Previously uploaded objects are retained, not purged.
    return Response.json({ removed: key });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A képhozzárendelés eltávolítása nem sikerült.' }, { status: 500 });
  }
}
