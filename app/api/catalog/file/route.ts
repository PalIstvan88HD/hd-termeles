import { env } from 'cloudflare:workers';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { photoContentType } from '../../../../lib/photo-validation';
export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return new Response(null, { status: 403 });
    if (Number(req.headers.get('content-length') ?? 0) > 10020000)
      return Response.json({ error: 'Legfeljebb 10 MB tölthető fel.' }, { status: 413 });
    const body = await req.arrayBuffer();
    if (body.byteLength > 10020000) return Response.json({ error: 'Legfeljebb 10 MB tölthető fel.' }, { status: 413 });
    const form = await new Response(body, {
      headers: { 'Content-Type': req.headers.get('content-type') ?? '' },
    }).formData();
    const file = form.get('file'),
      id = form.get('id');
    const state = await readWorkspace();
    if (!(file instanceof File) || !state.catalog?.some(p => p.id === id))
      return Response.json({ error: 'Előbb mentsd el a terméket vagy szerszámot.' }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sig = new TextDecoder().decode(bytes.slice(0, 5));
    const type = bytes.length <= 10000000 ? (sig === '%PDF-' ? 'application/pdf' : photoContentType(bytes)) : null;
    if (!type)
      return Response.json(
        { error: 'JPEG, PNG, WebP kép (max. 2 MB), vagy PDF rajz (max. 10 MB) választható.' },
        { status: 400 },
      );
    const key = 'catalog-files/' + crypto.randomUUID();
    await env.BUCKET!.put(key, bytes, { httpMetadata: { contentType: type } });
    return Response.json({ attachment: { key, name: file.name.slice(0, 250), type, size: bytes.length } });
  } catch {
    return Response.json({ error: 'A fájl feltöltése nem sikerült.' }, { status: 500 });
  }
}
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    const key = new URL(req.url).searchParams.get('key') ?? '';
    const state = await readWorkspace();
    // a csatolmányok és a jóváhagyásra váró webes képjavaslatok
    const a = state.catalog
      ?.flatMap(p => {
        const s = p.webSuggestion;
        return s?.key && s.type && s.name ? [...p.attachments, { key: s.key, type: s.type, name: s.name, size: s.size ?? 0 }] : p.attachments;
      })
      .find(a => a.key === key);
    if (!a) return new Response(null, { status: 404 });
    const object = await env.BUCKET!.get(key);
    if (!object) return new Response(null, { status: 404 });
    return new Response(object.body, {
      headers: {
        'Content-Type': a.type,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      },
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
