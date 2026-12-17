// Automatikus kiegészítés (cikktörzs-mappa): a webes keresések (cikkszám szerinti kép és ár a webáruházból, név szerinti
// kép és súly a weboldalakról) eredményének rávezetése a katalógusra. Ugyanaz a szabály, mint a Cikktörzs gombjainál:
// a biztos névtalálat a termékhez kerül, a bizonytalan javaslat lesz (piros sor, kézi jóváhagyás); meglévő súlyt,
// árat nem ír felül. Tiszta függvény: a szerver a friss állapotra alkalmazza és menti.
import { searchKey, type Attachment, type CatalogItem, type WebPrice } from './catalog';

export type EnrichResults = {
  images: { sku: string; source: string; attachment: Attachment }[];
  prices: { sku: string; price: WebPrice }[];
  matches: {
    id: string;
    sure: boolean;
    score: number;
    title: string;
    page: string;
    attachment: Attachment | null;
    weightKg: number | null;
  }[];
};
const site = (url: string) => url.replace(/^https?:\/\//, '').split('/')[0];
const hasImage = (p: CatalogItem) => p.attachments.some(a => a.type.startsWith('image/'));

/** A `ids` termékekre a találatok; visszaadja az új katalógust és a rövid összegzést. */
export function enrichCatalog(catalog: CatalogItem[], ids: string[], r: EnrichResults) {
  const want = new Set(ids);
  let images = 0,
    prices = 0,
    weights = 0,
    unsure = 0;
  const out = catalog.map(p0 => {
    if (!want.has(p0.id) || p0.kind !== 'product') return p0;
    let p = p0;
    const img = r.images.find(i => searchKey(i.sku) === searchKey(p.sku));
    if (img && !hasImage(p)) {
      p = { ...p, note: p.note || 'Kép: ' + site(img.source), attachments: [img.attachment, ...p.attachments] };
      images++;
    }
    const price = r.prices.find(i => searchKey(i.sku) === searchKey(p.sku));
    if (price && !p.webPrice) {
      p = { ...p, webPrice: price.price };
      prices++;
    }
    const m = r.matches.find(i => i.id === p.id);
    if (m && !p.webRejected?.includes(m.page)) {
      const attachment = hasImage(p) ? null : m.attachment;
      if (m.sure) {
        if (attachment) images++;
        if (m.weightKg && !p.weightKg) weights++;
        p = {
          ...p,
          note: p.note || (attachment ? 'Kép: ' + site(m.page) : p.note),
          attachments: attachment ? [attachment, ...p.attachments] : p.attachments,
          ...(m.weightKg && !p.weightKg ? { weightKg: m.weightKg } : {}),
        };
      } else if (attachment || (m.weightKg && !p.weightKg)) {
        unsure++;
        p = {
          ...p,
          webSuggestion: {
            ...(attachment ?? {}),
            title: m.title,
            page: m.page,
            score: m.score,
            ...(m.weightKg ? { weightKg: m.weightKg } : {}),
          },
        };
      }
    }
    return p;
  });
  return {
    catalog: out,
    changed: images + prices + weights + unsure > 0,
    summary:
      `${images} kép, ${prices} ár, ${weights} súly` +
      (unsure ? `, ${unsure} bizonytalan találat jóváhagyásra vár` : ''),
  };
}
