// Termékképek a cég webáruházaiból: cikkszám feloldása a termék nevéből, és a képcímek.
import type { State } from './model';
import { catalogItems, searchKey } from './catalog';

/** tartalydepo.hu: a termék fő képe a cikkszámból képzett címen; a 2…-es gyártott termékhez a 3…-as kész termék képe. */
export function shopImageUrls(sku: string) {
  const skus = [sku, ...(/^2\d{5,}$/.test(sku) ? ['3' + sku.slice(1)] : [])];
  return skus.map(s => `https://www.tartalydepo.hu/img/8335/${s}/${s}.jpg`);
}
const bare = (s: string) => searchKey(s.replace(/^\s*test\s+/i, ''));

/** tartalydepo.hu: a /spd/<cikkszám>/ cím a termékoldalra visz (a 2…-es gyártott termékhez a 3…-as kész termék). */
export function shopPageUrls(sku: string) {
  const skus = [sku, ...(/^2\d{5,}$/.test(sku) ? ['3' + sku.slice(1)] : [])];
  return skus.map(s => ({ sku: s, url: `https://www.tartalydepo.hu/spd/${s}/` }));
}
const money = (s: string | undefined) => {
  const v = Number(String(s ?? '').replace(/[^\d]/g, ''));
  return Number.isFinite(v) && v > 0 ? v : undefined;
};
/** Az UNAS-termékoldal ármezői: listaár (price_net_*) és akciós ár (price_akcio_*), nettó és bruttó. */
export function parseShopPrice(html: string, sku: string) {
  const field = (name: string) => money((html.match(new RegExp(`id='price_${name}_${sku}'[^>]*>([^<]+)<`)) ?? [])[1]);
  const net = field('net_netto'),
    gross = field('net_brutto'),
    saleNet = field('akcio_netto'),
    saleGross = field('akcio_brutto');
  if (net === undefined || gross === undefined) return null;
  return { net, gross, ...(saleNet !== undefined && saleGross !== undefined ? { saleNet, saleGross } : {}) };
}
/** Minden termék, amelyhez cikkszám tartozik (árakhoz). */
export function webPriceCandidates(state: State) {
  return withSku(state, false);
}
/** Képre váró termékek: cikkszám a katalógusból, vagy név szerint a készlet- és rendelési listákból. */
export function webImageCandidates(state: State) {
  return withSku(state, true);
}
function withSku(state: State, needsImage: boolean) {
  const skuOf = new Map<string, string>();
  const rows = [...(state.manufacturing?.stock?.rows ?? []), ...(state.manufacturing?.orders?.rows ?? [])];
  for (const r of rows as { sku?: string; name?: string }[])
    if (r.sku && r.name)
      for (const k of [searchKey(r.name), bare(r.name)]) if (k && !skuOf.has(k)) skuOf.set(k, r.sku.trim());
  return catalogItems(state.catalog, state.products)
    .filter(p => p.kind === 'product' && (!needsImage || !p.attachments.some(a => a.type.startsWith('image/'))))
    .map(p => ({ id: p.id, name: p.name, sku: p.sku || skuOf.get(searchKey(p.name)) || skuOf.get(bare(p.name)) || '' }))
    .filter(p => /^\d{6,12}$/.test(p.sku));
}
