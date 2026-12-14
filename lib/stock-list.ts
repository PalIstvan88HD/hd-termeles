// Aktuális készlet: a legfrissebb készlet-Excel (SharePoint „KeszletOsszesito” export: Cím = cikkszám, Termeknev,
// Keszlet) sorai listában, a termék képével. A cikkszám első jegye a típus: 1 alapanyag, 2 öntött (félkész, „TEST”
// név), 3 késztermék (megrendelési cikk), egyéb. A kép a törzsadatból jön: azonos cikkszám, a 2→3 párja, vagy név.
import { catalogItems, type CatalogItem } from './catalog';
import type { State } from './model';
import type { StockRow } from './manufacturing';

export type StockType = 'material' | 'cast' | 'finished' | 'other';
export const stockTypeLabel: Record<StockType, string> = {
  material: 'Alapanyag',
  cast: 'Öntött (félkész)',
  finished: 'Késztermék',
  other: 'Egyéb',
};
export const stockType = (sku: string): StockType =>
  /^1\d/.test(sku) ? 'material' : /^2\d/.test(sku) ? 'cast' : /^3\d/.test(sku) ? 'finished' : 'other';

const nameKey = (s: string) =>
  s
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .replace(/^\s*test\s+/i, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('hu')
    .replace(/[^a-z0-9]/g, '');
const skuKey = (s: string) => s.trim().toLocaleLowerCase('hu');
const imageOf = (p: CatalogItem | undefined) => p?.attachments.find(a => a.type.startsWith('image/'));

export type StockItem = StockRow & {
  type: StockType;
  name: string;
  product?: CatalogItem;
  image?: { key: string };
};

/** A készletsorok a törzsadat termékeihez kapcsolva (kép, név). */
export function stockItems(state: Pick<State, 'catalog' | 'products' | 'manufacturing'>): StockItem[] {
  const rows = state.manufacturing?.stock?.rows ?? [];
  const products = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product');
  const bySku = new Map(products.filter(p => p.sku).map(p => [skuKey(p.sku), p]));
  const byName = new Map<string, CatalogItem>();
  for (const p of products) {
    const k = nameKey(p.name);
    // képes terméket részesítünk előnyben azonos névkulcsnál
    if (k && (!byName.has(k) || (!imageOf(byName.get(k)) && imageOf(p)))) byName.set(k, p);
  }
  return rows.map(r => {
    const name = r.name.replace(/\s+/g, ' ').trim();
    const sku = r.sku.trim();
    const candidates = [
      bySku.get(skuKey(sku)),
      /^2/.test(sku) ? bySku.get(skuKey('3' + sku.slice(1))) : undefined,
      byName.get(nameKey(name)),
    ].filter((p): p is CatalogItem => !!p);
    const product = candidates.find(p => imageOf(p)) ?? candidates[0];
    const img = imageOf(product);
    return { ...r, sku, name, type: stockType(sku), product, image: img ? { key: img.key } : undefined };
  });
}

export type StockFilter = {
  search: string;
  type: StockType | 'all';
  /** készletszint: mind; 0 nélkül (minden, ami nem 0); csak 0; van készleten (>0); negatív */
  level: 'all' | 'nonzero' | 'zero' | 'instock' | 'negative';
  image: 'all' | 'with' | 'without';
  sort: 'name' | 'qty' | 'sku';
  dir: 'asc' | 'desc';
};
export const defaultStockFilter: StockFilter = {
  search: '',
  type: 'all',
  level: 'all',
  image: 'all',
  sort: 'name',
  dir: 'asc',
};
/** Mentett (régebbi) szűrőbeállítás átalakítása az aktuális formára. */
export function normalizeStockFilter(raw: Record<string, unknown>): StockFilter {
  const f = { ...defaultStockFilter, ...raw } as Record<string, unknown>;
  if (f.level === 'empty') f.level = 'zero';
  if (f.sort === 'qty-desc') Object.assign(f, { sort: 'qty', dir: 'desc' });
  if (f.sort === 'qty-asc') Object.assign(f, { sort: 'qty', dir: 'asc' });
  const pick = <T extends string>(v: unknown, ok: readonly T[], d: T) => (ok.includes(v as T) ? (v as T) : d);
  return {
    search: typeof f.search === 'string' ? f.search : '',
    type: pick(f.type, ['all', 'material', 'cast', 'finished', 'other'] as const, 'all'),
    level: pick(f.level, ['all', 'nonzero', 'zero', 'instock', 'negative'] as const, 'all'),
    image: pick(f.image, ['all', 'with', 'without'] as const, 'all'),
    sort: pick(f.sort, ['name', 'qty', 'sku'] as const, 'name'),
    dir: pick(f.dir, ['asc', 'desc'] as const, 'asc'),
  };
}

export function filterStock(items: StockItem[], f: StockFilter) {
  const q = nameKey(f.search);
  const qty = (i: StockItem) => i.qty ?? 0;
  const out = items.filter(
    i =>
      (f.type === 'all' || i.type === f.type) &&
      (f.level === 'all' ||
        (f.level === 'nonzero' && qty(i) !== 0) ||
        (f.level === 'zero' && qty(i) === 0) ||
        (f.level === 'instock' && qty(i) > 0) ||
        (f.level === 'negative' && qty(i) < 0)) &&
      (f.image === 'all' || (f.image === 'with') === !!i.image) &&
      (!q ||
        nameKey(i.name).includes(q) ||
        i.sku.toLocaleLowerCase('hu').includes(f.search.trim().toLocaleLowerCase('hu'))),
  );
  const byName = (a: StockItem, b: StockItem) => a.name.localeCompare(b.name, 'hu');
  const sign = f.dir === 'desc' ? -1 : 1;
  // azonos érték esetén mindig név szerint növekvő (stabil, áttekinthető sorrend)
  return out.sort((a, b) =>
    f.sort === 'qty'
      ? sign * (qty(a) - qty(b)) || byName(a, b)
      : f.sort === 'sku'
        ? sign * a.sku.localeCompare(b.sku, 'hu') || byName(a, b)
        : sign * byName(a, b),
  );
}

/** A betöltött készlet napja: a fájlnévből, ha van benne dátum (a régebbi importoknál az import napja volt mentve). */
export const stockSnapshotDate = (s: { name: string; date: string }) => stockFileDate(s.name, undefined, s.date);

/**
 * A készletfájl dátuma: a fájlnévből („Készlet 11.24.xlsx”, „készlet 2026.11.24.xls”), különben a fájl módosítási
 * ideje, különben a mai nap. Évszám nélkül az aktuális év; ha az így kapott nap a jövőbe esne, az előző év.
 */
export function stockFileDate(name: string, lastModified: number | undefined, today: string): string {
  const full = name.match(/(20\d{2})[.\-_ ]+(\d{1,2})[.\-_ ]+(\d{1,2})/);
  const short = name.match(/(?:^|[^\d])(\d{1,2})[.\-_](\d{1,2})(?:[^\d]|$)/);
  const valid = (y: number, m: number, d: number) => {
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return new Date(iso + 'T12:00:00Z').toISOString().slice(0, 10) === iso ? iso : '';
  };
  if (full) {
    const iso = valid(+full[1], +full[2], +full[3]);
    if (iso) return iso;
  }
  if (short) {
    const year = +today.slice(0, 4);
    let iso = valid(year, +short[1], +short[2]);
    if (iso && iso > today) iso = valid(year - 1, +short[1], +short[2]);
    if (iso) return iso;
  }
  if (lastModified && lastModified > 0) {
    const d = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(lastModified));
    if (d <= today) return d;
  }
  return today;
}
