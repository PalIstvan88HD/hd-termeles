import { productionColumn } from './model';
export const productionFields = [
  ['date', 'Dátum'],
  ['arm', 'Gép költséghely'],
  ['phase', 'Munkafázis'],
  ['qty', 'Beírt darabszám'],
  ['product', 'Munkalap neve / termék'],
  ['employee', 'Alkalmazott'],
  ['scrap', 'Selejt'],
  ['start', 'Munka kezdete (időpont, nem kötelező)'],
  ['customer', 'Megrendelő (utómunkához, nem kötelező)'],
] as const;
export type ProductionField = (typeof productionFields)[number][0];
export type ProductionColumns = Record<ProductionField, number>;
export type ProductionColumnMapping = { sheet: string; headerRow: number; columns: ProductionColumns };
export type ProductionSheetInfo = { name: string; rowCount: number; preview: unknown[][]; headerRow: number };
export type ProductionWorkbookInfo = { name: string; bytes: number; sheets: ProductionSheetInfo[] };
const aliases: Record<ProductionField, string[]> = {
  date: ['datum', 'nap', 'termeles datuma', 'rogzites datuma', 'munkavegzes datuma', 'beiras datuma', 'date'],
  arm: ['gep koltseghely', 'gep', 'koltseghely', 'gep megnevezese', 'gep neve', 'gep koltseghely neve', 'machine'],
  phase: ['munkafazis', 'munkafazis neve', 'munkafazis megnevezese', 'muvelet', 'muvelet neve', 'work phase'],
  qty: [
    'beirt darabszam',
    'beirt db',
    'rogzitett darabszam',
    'napi beirt darabszam',
    'beirt mennyiseg',
    'reported quantity',
  ],
  product: ['munkalap neve', 'munkalap megnevezese', 'termek', 'termeknev', 'termek neve', 'product'],
  employee: [
    'alkalmazott',
    'dolgozo',
    'dolgozo neve',
    'alkalmazott neve',
    'munkavallalo',
    'munkavallalo neve',
    'employee',
  ],
  scrap: ['selejt', 'selejt db', 'selejt darabszam', 'scrap'],
  start: ['munka kezdete', 'kezdes', 'kezdes ideje', 'munka kezdes', 'start'],
  customer: ['megrendelo', 'megrendelo neve', 'vevo', 'vevo neve', 'customer'],
};
// Exported labels may contain HTML spacing, unit suffixes or zero-width characters.
const key = (v: unknown) =>
  productionColumn(v)
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[()[\].:_\-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ (?:db|darab|pcs)$/, '');
const aliasKeys = Object.fromEntries(
  productionFields.map(([field]) => [field, new Set(aliases[field].map(key))]),
) as Record<ProductionField, Set<string>>;
export function suggestProductionColumns(row: unknown[]): ProductionColumns {
  const keys = row.map(key);
  return Object.fromEntries(
    productionFields.map(([field]) => {
      const indices = keys.flatMap((v, i) => (aliasKeys[field].has(v) ? [i] : []));
      // Duplicate labels must never silently select a different quantity column.
      return [field, indices.length === 1 ? indices[0] : -1];
    }),
  ) as ProductionColumns;
}
export function bestProductionHeader(rows: unknown[][]) {
  let best = 0,
    score = -1;
  rows.slice(0, 200).forEach((r, i) => {
    const c = suggestProductionColumns(r),
      value = (validProductionColumns(c) ? 100 : 0) + Object.values(c).filter(n => n >= 0).length;
    if (value > score) {
      best = i;
      score = value;
    }
  });
  return best;
}
export function validProductionColumns(c: ProductionColumns) {
  if (!c || typeof c !== 'object') return false;
  // a „Munka kezdete” nem kötelező (régi mentett leképezésben nincs), és lehet ugyanaz az oszlop, mint a dátumé
  const used = productionFields
    .filter(([f]) => f !== 'start')
    .map(([f]) => c[f])
    .filter(n => n >= 0);
  return (
    ['date', 'arm', 'phase', 'qty'].every(
      f => Number.isInteger(c[f as ProductionField]) && c[f as ProductionField] >= 0,
    ) &&
    productionFields.every(
      // a „Munka kezdete” és a „Megrendelő” régi mentett leképezésben hiányozhat
      ([f]) => ((f === 'start' || f === 'customer') && c[f] === undefined) || (Number.isInteger(c[f]) && c[f] >= -1 && c[f] < 200),
    ) &&
    new Set(used).size === used.length
  );
}
