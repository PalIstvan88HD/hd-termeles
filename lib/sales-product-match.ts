import { norm } from './model';
import { isLidProduct } from './product-classification';
export type ProductIdentity = { name: string; skus: string[] };
const normalized = (name: string) => norm(name).replace(/[–—_]/g, ' ').replace(/×/g, 'x');
export function isSalesAccessory(name: string) {
  if (isLidProduct(name)) return true;
  const base = normalized(name)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:fedellel|fedlappal|tomitessel)\b.*$/, '');
  return (
    /\b(?:gumitomites|tomitogyuru|gumigyuru|tomites|gumi\s+(?:tomites|gyuru))\b/.test(base) ||
    (/\bgumi\b/.test(base) && !/(?:akna|tartaly|test|uszotest|doboz|kuka)/.test(base))
  );
}
export function salesProductName(name: string) {
  return normalized(name)
    .replace(/^\s*test\b[\s:.-]*/, '')
    .replace(/\([^)]*(?:gumi|tomites|fedel|fedlap)[^)]*\)/g, ' ')
    .replace(/\b(?:fedellel|fedlappal|tomitessel)\b/g, ' ')
    .replace(/\b\d+\s*(?:db\s*)?gumi\b/g, ' ')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
const compact = (name: string) => salesProductName(name).replace(/\s/g, '');
const dimensions = (name: string) => (salesProductName(name).match(/\d+(?:x\d+)*(?:[a-z]+)?/g) ?? []).sort().join('|');
export function salesProductMatch(a: ProductIdentity, b: ProductIdentity) {
  if (isSalesAccessory(a.name) || isSalesAccessory(b.name)) return 0;
  const normSku = (s: string) => s.trim().toLocaleLowerCase('hu');
  if (a.skus.some(s => s && b.skus.some(t => normSku(s) === normSku(t)))) return 100;
  const ad = dimensions(a.name),
    bd = dimensions(b.name);
  if (ad && bd && ad !== bd) return 0;
  if (
    a.skus.some(
      s =>
        /^[23]\d{5,}$/.test(s.trim()) &&
        b.skus.some(
          t => /^[23]\d{5,}$/.test(t.trim()) && s.trim()[0] !== t.trim()[0] && s.trim().slice(1) === t.trim().slice(1),
        ),
    )
  )
    return 95;
  const an = salesProductName(a.name),
    bn = salesProductName(b.name);
  if (an.length < 6 || bn.length < 6) return 0;
  if (compact(a.name) === compact(b.name)) return 90;
  // Word order may differ, but model numbers and all non-accessory words must agree.
  return an.split(' ').sort().join(' ') === bn.split(' ').sort().join(' ') ? 85 : 0;
}
export function bestSalesMatches<T>(
  target: ProductIdentity,
  candidates: T[],
  identity: (candidate: T) => ProductIdentity,
): T[] {
  const scored = candidates.map(candidate => ({ candidate, score: salesProductMatch(target, identity(candidate)) })),
    best = Math.max(0, ...scored.map(v => v.score));
  return best ? scored.filter(v => v.score === best).map(v => v.candidate) : [];
}
