import { env } from 'cloudflare:workers';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';

// Üzemi TV képdiái (pl. PowerPoint-diák képként mentve): feltöltés és megjelenítés.
import { limitedForm } from '../../../../lib/photo-validation';
const MAX = 10_000_000;
function imageType(b: Uint8Array) {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => b[i] === n)) return 'image/png';
  const s = (a: number, z: number) => String.fromCharCode(...b.slice(a, z));
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return 'image/webp';
  return null;
}
export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return new Response(null, { status: 403 });
    const form = await limitedForm(req, MAX + 100_000);
    if (!form) return Response.json({ error: 'A kép legfeljebb 10 MB lehet.' }, { status: 413 });
    const file = form.get('file');
    if (!(file instanceof File)) return Response.json({ error: 'Válassz képet.' }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = bytes.length <= MAX ? imageType(bytes) : null;
    if (!type)
      return Response.json({ error: 'JPEG, PNG vagy WebP kép választható, legfeljebb 10 MB.' }, { status: 400 });
    const key = 'tv-images/' + crypto.randomUUID();
    await env.BUCKET!.put(key, bytes, { httpMetadata: { contentType: type } });
    return Response.json({ key });
  } catch {
    return Response.json({ error: 'A kép feltöltése nem sikerült.' }, { status: 500 });
  }
}
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    const key = new URL(req.url).searchParams.get('key') ?? '';
    // Csak a TV-tartalmakban szereplő kép kérhető le; frissen feltöltött (még nem mentett) kép az előnézethez is.
    if (!/^tv-images\/[a-f0-9-]+$/.test(key)) return new Response(null, { status: 404 });
    const state = await readWorkspace();
    const known = state.tvItems?.some(i => i.imageKey === key);
    const object = await env.BUCKET!.get(key);
    if (!object) return new Response(null, { status: 404 });
    return new Response(object.body, {
      headers: {
        'Content-Type': object.httpMetadata?.contentType ?? 'image/jpeg',
        'Cache-Control': known ? 'private, max-age=3600' : 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
