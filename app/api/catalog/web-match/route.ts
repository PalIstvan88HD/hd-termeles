// Termékképek név szerint a HD-Rotatech weboldalairól (tartalydepo.hu, nagytartaly.hu, tartalyazonnal.hu, rapidpince.hu).
// A biztos találat képe betöltődik; a bizonytalané javaslatként jön vissza (a gépen pirossal jelölve, kézi jóváhagyással).
import { env } from 'cloudflare:workers';
import { siteUser } from '../../../../lib/server-workspace';
import { photoContentType } from '../../../../lib/photo-validation';
import {
  bestWebMatch,
  ogImage,
  ogTitle,
  parseSitemapUrls,
  parseUnasSitemap,
  parseWeight,
  webSites,
  type WebEntry,
} from '../../../../lib/web-match';

/** needImage: nincs képe; needWeight: nincs súlya (alapból mindkettő kell) */
type Item = { id: string; name: string; sku: string; needImage?: boolean; needWeight?: boolean };
const TIMEOUT = 15000;
async function get(url: string, accept = '*/*') {
  const ctrl = new AbortController(),
    t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: accept, 'User-Agent': 'HD-Termeles-kepkereso' } });
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
async function text(url: string) {
  let b = await get(url, 'text/html,application/xml');
  if (!b) return null;
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return new TextDecoder().decode(b);
}
/** Sitemap-index feloldása (WordPress: post-, page-sitemap; UNAS: .xml.gz). */
async function sitemapEntries(site: string): Promise<WebEntry[]> {
  const root = await text(`https://${site}/sitemap.xml`);
  if (!root) return [];
  const xmls = root.includes('<sitemapindex')
    ? [...root.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim()).filter(u => !/author|category|tag-sitemap/.test(u)).slice(0, 8)
    : [];
  const docs = xmls.length ? (await Promise.all(xmls.map(u => text(u.replace(/^http:/, 'https:'))))).filter(Boolean) : [root];
  return docs.flatMap(d => (d!.includes('<image:title>') ? parseUnasSitemap(d!, site) : parseSitemapUrls(d!, site)));
}
let cache: { at: number; entries: WebEntry[] } | null = null;
async function index() {
  if (cache && Date.now() - cache.at < 30 * 60_000) return cache.entries;
  const entries = (await Promise.all(webSites.map(s => sitemapEntries(s).catch(() => [])))).flat();
  if (entries.length) cache = { at: Date.now(), entries };
  return entries;
}
async function image(url: string) {
  const bytes = await get(url, 'image/*');
  if (!bytes || bytes.length < 3000 || bytes.length > 4_000_000) return null;
  const type = photoContentType(bytes);
  return type ? { bytes, type } : null;
}

export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return new Response(null, { status: 403 });
    const body = (await req.json()) as { items?: Item[] };
    const items = (body.items ?? [])
      .filter(i => i && typeof i.id === 'string' && typeof i.name === 'string' && typeof i.sku === 'string')
      .slice(0, 400);
    const entries = await index();
    if (!entries.length) return Response.json({ error: 'A weboldalak most nem érhetők el.' }, { status: 502 });
    const found: {
      id: string;
      sure: boolean;
      score: number;
      title: string;
      page: string;
      attachment: { key: string; name: string; type: string; size: number } | null;
      weightKg: number | null;
    }[] = [];
    const missing: string[] = [];
    let next = 0;
    async function worker() {
      while (next < items.length) {
        const item = items[next++];
        const m = bestWebMatch(item, entries);
        if (!m) {
          missing.push(item.name);
          continue;
        }
        const needImage = item.needImage !== false,
          needWeight = item.needWeight !== false;
        let img = m.entry.image ?? null,
          title = m.entry.title,
          weightKg: number | null = null;
        // a termékoldal: kép (ha a sitemapban nincs), pontos cím és tömeg
        if ((needImage && !img) || needWeight) {
          const html = await text(m.entry.url);
          if (html) {
            img ??= ogImage(html);
            title = ogTitle(html) || title;
            if (needWeight) weightKg = parseWeight(html);
          }
        }
        const file = needImage && img ? await image(new URL(img, m.entry.url).href) : null;
        if (!file && weightKg === null) {
          missing.push(item.name);
          continue;
        }
        let attachment: { key: string; name: string; type: string; size: number } | null = null;
        if (file) {
          const key = 'catalog-files/' + crypto.randomUUID();
          await env.BUCKET!.put(key, file.bytes, { httpMetadata: { contentType: file.type } });
          attachment = { key, name: (m.entry.site + ' · ' + title).slice(0, 250), type: file.type, size: file.bytes.length };
        }
        found.push({
          id: item.id,
          sure: m.sure,
          score: Math.round(m.score * 100) / 100,
          title,
          page: m.entry.url,
          attachment,
          weightKg,
        });
      }
    }
    await Promise.all([1, 2, 3, 4].map(worker));
    return Response.json({ found, missing, indexed: entries.length });
  } catch (e) {
    console.error('Webes képkeresés:', e);
    return Response.json({ error: 'A weboldalak képei most nem érhetők el.' }, { status: 500 });
  }
}
