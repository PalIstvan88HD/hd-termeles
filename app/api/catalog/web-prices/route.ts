// Termékárak a cég webáruházából (tartalydepo.hu) cikkszám alapján: a /spd/<cikkszám>/ termékoldal ármezői.
import { siteUser } from '../../../../lib/server-workspace';
import { parseShopPrice, shopPageUrls } from '../../../../lib/web-product-images';

type Item = { name: string; sku: string };
async function fetchPage(url: string) {
  try {
    const r = await fetch(url, { redirect: 'follow' });
    if (!r.ok) return null;
    return { url: r.url || url, html: await r.text() };
  } catch {
    return null;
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
    const at = new Date().toISOString(),
      found: { name: string; sku: string; price: Record<string, unknown> }[] = [],
      missing: string[] = [];
    let next = 0;
    async function worker() {
      while (next < items.length) {
        const item = items[next++],
          sku = item.sku.trim();
        let hit: Record<string, unknown> | null = null;
        for (const c of shopPageUrls(sku)) {
          const page = await fetchPage(c.url);
          const price = page && parseShopPrice(page.html, c.sku);
          if (page && price) {
            hit = { sku: c.sku, url: page.url, ...price, at };
            break;
          }
        }
        if (hit) found.push({ name: item.name, sku, price: hit });
        else missing.push(item.name);
      }
    }
    await Promise.all([1, 2, 3, 4].map(worker));
    return Response.json({ found, missing });
  } catch {
    return Response.json({ error: 'A webáruház árai most nem érhetők el.' }, { status: 500 });
  }
}
