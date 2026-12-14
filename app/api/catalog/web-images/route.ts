// Termékképek a cég webáruházából (tartalydepo.hu) cikkszám alapján.
// A kép címe ott a cikkszámból épül fel; nem létező cikkszámra az áruház egy kis helyettesítő GIF-et ad, ezt kiszűrjük.
// A gyártott (2…-es) termékhez a kész termék (3…-as) képét is megnézzük.
import { env } from 'cloudflare:workers';
import { siteUser } from '../../../../lib/server-workspace';
import { photoContentType } from '../../../../lib/photo-validation';
import { shopImageUrls } from '../../../../lib/web-product-images';

type Item = { name: string; sku: string };
async function fetchImage(url: string) {
  const ctrl = new AbortController(),
    t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'image/*' } });
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length < 3000 || bytes.length > 4_000_000) return null; // helyettesítő kép vagy túl nagy
    const type = photoContentType(bytes);
    return type ? { bytes, type } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return new Response(null, { status: 403 });
    const body = (await req.json()) as { items?: Item[] };
    const items = (body.items ?? [])
      .filter(i => i && typeof i.sku === 'string' && /^\d{6,12}$/.test(i.sku.trim()) && typeof i.name === 'string')
      .slice(0, 400);
    const found: { name: string; sku: string; source: string; attachment: unknown }[] = [],
      missing: string[] = [];
    let next = 0;
    async function worker() {
      while (next < items.length) {
        const item = items[next++];
        let hit: { url: string; bytes: Uint8Array; type: string } | null = null;
        for (const url of shopImageUrls(item.sku.trim())) {
          const img = await fetchImage(url);
          if (img) {
            hit = { url, ...img };
            break;
          }
        }
        if (!hit) {
          missing.push(item.name);
          continue;
        }
        const key = 'catalog-files/' + crypto.randomUUID();
        await env.BUCKET!.put(key, hit.bytes, { httpMetadata: { contentType: hit.type } });
        found.push({
          name: item.name,
          sku: item.sku.trim(),
          source: hit.url,
          attachment: {
            key,
            name: (item.sku.trim() + ' · webáruház.jpg').slice(0, 250),
            type: hit.type,
            size: hit.bytes.length,
          },
        });
      }
    }
    await Promise.all([1, 2, 3, 4].map(worker));
    return Response.json({ found, missing });
  } catch {
    return Response.json({ error: 'A webáruház képei most nem érhetők el.' }, { status: 500 });
  }
}
