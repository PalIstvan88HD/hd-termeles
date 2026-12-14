// Termékképek a HD-Rotatech weboldalairól név szerint (tartalydepo.hu, nagytartaly.hu, tartalyazonnal.hu, rapidpince.hu).
// A termékek listája az oldalak sitemap.xml-jéből jön (UNAS: termékcím + kép; Shoprenter, WordPress: a cím a webcímből),
// a katalógus nevéhez a legjobban hasonlító találat kerül: biztos találat → kép betöltése, bizonytalan → kézi jóváhagyás.
import { searchKey } from './catalog';

export const webSites = ['www.tartalydepo.hu', 'nagytartaly.hu', 'tartalyazonnal.hu', 'rapidpince.hu'] as const;
export type WebEntry = { site: string; url: string; title: string; image?: string; sku?: string };
export type WebMatch = { entry: WebEntry; score: number; sure: boolean };

const STOP = new Set(['es', 'a', 'az', 'test', 'tipusu', 'db', 'cm', 'mm', 'kg', 'hu', 'html', 'php']);
/** Szavak és mérettokenek: „1024X524X620”, „DN800”, „1m3” (az „1 m3”, „1m3-es” alak is), ékezet nélkül. */
export function tokens(s: string): string[] {
  const t = searchKey(s)
    .replace(/(\d)\s*[,.](\d)/g, '$1.$2')
    .replace(/(\d)\s+(m3|l|liter|literes)\b/g, '$1$2')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/\b(dn)\s+(\d)/g, '$1$2');
  return t
    .split(/[^a-z0-9.x]+/)
    .map(w => w.replace(/^\.+|\.+$/g, '').replace(/(m3|l)(es|as|os)$/, '$1'))
    .filter(w => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w)));
}
const numeric = (w: string) => /\d/.test(w);
const weight = (w: string) => (numeric(w) ? 2 : 1);
/** Szóegyezés: azonos, vagy (betűs szónál) az egyik a másik eleje legalább 5 betűvel (tartály ~ tartályok). */
const same = (a: string, b: string) =>
  a === b || (!numeric(a) && !numeric(b) && Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Hasonlóság 0..1: a súlyozott (méret = 2) közös tokenek pontossága és teljessége (F1). Biztos: ≥ 0,8, és a
 * méretek mindkét irányban egyeznek. Bizonytalan (kézi jóváhagyás): ≥ 0,45, és legalább egy szó egyezik, valamint ha a
 * névben van méret, legalább egy méret is (különben csak a „DN600” egyezne egy egészen más terméknél).
 */
export function similarity(name: string, title: string) {
  const a = [...new Set(tokens(name))],
    b = [...new Set(tokens(title))];
  if (!a.length || !b.length) return { score: 0, sure: false };
  const wa = a.reduce((n, w) => n + weight(w), 0),
    wb = b.reduce((n, w) => n + weight(w), 0);
  const ma = a.filter(w => b.some(x => same(w, x))).reduce((n, w) => n + weight(w), 0),
    mb = b.filter(w => a.some(x => same(w, x))).reduce((n, w) => n + weight(w), 0);
  const p = mb / wb,
    r = ma / wa,
    score = p + r ? (2 * p * r) / (p + r) : 0;
  const na = a.filter(numeric),
    nb = b.filter(numeric);
  const numbersAgree = na.every(w => nb.includes(w)) && nb.every(w => na.includes(w));
  const wordHit = a.some(w => !numeric(w) && b.some(x => same(w, x))),
    numHit = !na.length || na.some(w => nb.includes(w));
  if (!wordHit || !numHit) return { score: 0, sure: false };
  return { score, sure: score >= 0.8 && numbersAgree && (na.length > 0 || score >= 0.95) };
}

/** A legjobb találat a webes termékek közül (cikkszám-egyezés a legerősebb, a 2…-es gyártotthoz a 3…-as is). */
export function bestWebMatch(item: { name: string; sku: string }, entries: WebEntry[]): WebMatch | null {
  const sku = item.sku.trim(),
    skus = sku ? [sku, ...(/^2\d{5,}$/.test(sku) ? ['3' + sku.slice(1)] : [])] : [];
  const bySku = entries.find(e => e.sku && skus.includes(e.sku) && e.image);
  if (bySku) return { entry: bySku, score: 1, sure: true };
  const name = item.name.replace(/^\s*test\s+/i, '');
  let best: WebMatch | null = null;
  for (const e of entries) {
    const s = similarity(name, e.title);
    if (s.score >= 0.45 && (!best || s.score > best.score || (s.score === best.score && s.sure && !best.sure)))
      best = { entry: e, ...s };
  }
  return best;
}

/** UNAS-sitemap (tartalydepo.hu): termékoldal, első kép (méretezés nélkül) és a kép címe = terméknév; cikkszám a képcímből. */
export function parseUnasSitemap(xml: string, site: string): WebEntry[] {
  const out: WebEntry[] = [];
  for (const block of xml.split('<url>').slice(1)) {
    const url = (block.match(/<loc>([^<]+)<\/loc>/) ?? [])[1];
    const img = block.match(/<image:loc>([^<]+)<\/image:loc>\s*<image:title><!\[CDATA\[([^\]]*)\]\]><\/image:title>/);
    if (!url || !img) continue;
    const image = img[1].replace(/\/\d+x\d+,r\//, '/').replace(/\?.*$/, '');
    out.push({ site, url, title: img[2].trim(), image, sku: (image.match(/\/img\/\d+\/(\d{6,12})\//) ?? [])[1] });
  }
  return out;
}
/** Általános sitemap (Shoprenter, WordPress): a webcímek, a név a cím utolsó tagjából (a záró azonosítószám nélkül). */
export function parseSitemapUrls(xml: string, site: string): WebEntry[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(m => m[1].trim())
    .filter(u => !/\.xml(\.gz)?$/.test(u))
    .map(url => {
      const slug = decodeURIComponent(url.replace(/\/+$/, '').split('/').pop() ?? '');
      return { site, url, title: slug.replace(/-\d+$/, '').replace(/[-_]+/g, ' ').trim() };
    })
    // a nyitólap és az oldalak egymásra mutató aloldalai (pl. „tartalyazonnal”) nem termékek
    .filter(
      e =>
        e.title &&
        !new URL(e.url).pathname.match(/^\/?$/) &&
        !/tartalydepo|tartalyazonnal|nagytartaly|rapidpince/.test(e.title),
    );
}
/** og:image a termékoldalról. */
export function ogImage(html: string): string | null {
  const m =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  return m ? m[1].replace(/&amp;/g, '&') : null;
}
export function ogTitle(html: string): string | null {
  const m = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  return m ? m[1].replace(/&amp;/g, '&').trim() : null;
}
/**
 * Termék tömege a termékoldalról (kg): a „Tömeg” / „Súly” adatsor (UNAS: <div>Tömeg</div><div>130 kg/db</div>,
 * Shoprenter: <td>Tömeg</td><td><strong>235 kg</strong></td>), különben a leírásban „tömeg: kb. 130 kg”.
 */
export function parseWeight(html: string): number | null {
  const num = (s: string) => {
    const v = Number(s.replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(v) && v > 0 && v < 100000 ? v : null;
  };
  const row = html.match(
    /(?:Tömeg|Súly|Tomeg|Suly)\s*(?::)?\s*<\/(?:div|td|th|span|dt|strong|b)>\s*<(?:div|td|dd|span)[^>]*>\s*(?:<(?:strong|b|span)[^>]*>\s*)?(?:kb\.?\s*)?([\d][\d\s.,]*)\s*kg/i,
  );
  if (row) return num(row[1]);
  const text = html.match(/(?:tömeg|súly)\s*:?\s*(?:kb\.?|kb|cca\.?|kb:)?\s*([\d][\d\s.,]*)\s*kg/i);
  return text ? num(text[1]) : null;
}
