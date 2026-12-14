import { norm } from './model.ts';
const normalized = (value: string) => norm(value).replace(/[–—_]/g, '-').replace(/\s+/g, ' ').trim();
// Bad source rows sometimes put an operation in the product-name column.
// Keep the source intact; exclude these designations from product-based reports.
export function isOperationName(name: string) {
  const compact = normalized(name).replace(/[^a-z0-9]/g, '');
  return [
    'kemencebekuldes',
    'szerszamszereles',
    'szerszambetoltes',
    'szerszamkiszereles',
    'szerszamcsere',
    'keszremunkalas',
    'munkafazis',
  ].some(word => compact.includes(word));
}
export function isLidProduct(name: string) {
  const value = normalized(name);
  if (
    isOperationName(value) ||
    /fedellel|fedlappal|fedel\s*nelkul|fedlap\s*nelkul|fedeles|\+\s*(?:fedel|fedlap)|,\s*(?:fedel|fedlap)/.test(value)
  )
    return false;
  const base = value.replace(/\([^)]*\)/g, ' ');
  return /(?:^|[^a-z])(?:fedel|fedlap|fedelek)(?:[^a-z]|$)/.test(base);
}
