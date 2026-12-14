// Terméklekérdezés: a termék leöntött darabjai a termelési sorokból (a szerveren a terméknév-előzményből és az importokból).
import type { Actual } from './model';
import { searchKey, type CatalogItem } from './catalog';
import { salesProductMatch } from './sales-product-match';

export const kgPerPiece = (p: Pick<CatalogItem, 'weightKg' | 'blackKg' | 'naturalKg'>) =>
  p.weightKg ?? (p.blackKg != null || p.naturalKg != null ? (p.blackKg ?? 0) + (p.naturalKg ?? 0) : null);

/** A termék öntött („Termék”) sorai név vagy cikkszám szerinti egyezéssel (a TEST előtag nem számít). */
export function productRecords(p: { name: string; sku: string }, records: Actual[]) {
  const me = { name: p.name, skus: p.sku ? [p.sku] : [] },
    bare = (s: string) => searchKey(s).replace(/^test\s*/, ''),
    hit = new Map<string, boolean>();
  return records.filter(r => {
    if (r.kind !== 'Termék' || r.qty <= 0 || !r.product) return false;
    let ok = hit.get(r.product);
    if (ok === undefined) {
      // a fedél „tartozék” (a sales-egyezés kizárja), ezért a név szerinti egyezés is kell
      ok = salesProductMatch(me, { name: r.product, skus: [] }) > 0 || bare(r.product) === bare(p.name);
      hit.set(r.product, ok);
    }
    return ok;
  });
}

export type ProductStats = {
  months: { month: string; qty: number; kg: number | null }[];
  years: { year: string; qty: number; kg: number | null }[];
  arms: { arm: string; qty: number }[];
  total: number;
  last: string;
};
/** Havi, éves és karonkénti összesítés; alapanyag kg = darab × a termék súlya (becslés, súly nélkül üres). */
export function productStats(p: CatalogItem, records: Actual[]): ProductStats {
  const per = kgPerPiece(p),
    own = productRecords(p, records);
  const sum = (key: (r: Actual) => string) => {
    const m = new Map<string, number>();
    for (const r of own) m.set(key(r), (m.get(key(r)) ?? 0) + r.qty);
    return m;
  };
  const kg = (q: number) => (per == null ? null : q * per);
  return {
    months: [...sum(r => r.date.slice(0, 7))].sort((a, b) => b[0].localeCompare(a[0])).map(([month, qty]) => ({ month, qty, kg: kg(qty) })),
    years: [...sum(r => r.date.slice(0, 4))].sort((a, b) => b[0].localeCompare(a[0])).map(([year, qty]) => ({ year, qty, kg: kg(qty) })),
    arms: [...sum(r => r.arm)].sort((a, b) => b[1] - a[1]).map(([arm, qty]) => ({ arm, qty })),
    total: own.reduce((n, r) => n + r.qty, 0),
    last: own.reduce((m, r) => (r.date > m ? r.date : m), ''),
  };
}
