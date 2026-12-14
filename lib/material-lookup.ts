// Terméklekérdezés · Alapanyag: egy alapanyag felhasználása (az alapanyag-exportokból, cikkszám és nap szerint)
// választható időszakra, évente és havonta; és az aktív (nyitott) rendelésekhez szükséges mennyiség.
// A termékeknél csak fekete és natúr töltet (kg/db) van megadva, színre bontás nincs: a rendelési igény ezért a
// fekete, illetve a natúr alapanyagokra számolható (a színes alapanyagnál nincs adat).
import type { State } from './model';
import { norm } from './model';
import { mergeMaterials, type MaterialBatch } from './materials';
import { catalogItems, searchKey, type CatalogItem } from './catalog';
import { bestSalesMatches } from './sales-product-match';
import { currentInventory, inventorySource, materialColor } from './material-stock';
import { manufacturingDemands } from './manufacturing';

export type MaterialOption = { sku: string; name: string };
/** A betöltött alapanyag-exportokban szereplő alapanyagok (a legfrissebb export megnevezésével), és a készletlista alapanyagai. */
export function materialOptions(batches: MaterialBatch[] = [], stock: MaterialOption[] = []): MaterialOption[] {
  const names = new Map<string, string>();
  for (const s of stock) if (s.sku) names.set(s.sku, s.name || s.sku);
  for (const b of batches) {
    for (const r of b.records) if (!names.has(r.sku)) names.set(r.sku, r.group || r.sku);
    for (const [sku, name] of Object.entries(b.names ?? {})) if (name) names.set(sku, name);
  }
  return [...names].map(([sku, name]) => ({ sku, name })).sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}

export type MaterialUsage = {
  total: number;
  years: { year: string; kg: number }[];
  months: { month: string; kg: number }[];
};
/** Felhasználás (kg) az időszakban: összesen, évente és havonta (újabb elöl). */
export function materialUsage(batches: MaterialBatch[] = [], sku: string, from: string, to: string): MaterialUsage {
  const rows = mergeMaterials(batches).filter(r => r.sku === sku && r.date >= from && r.date <= to);
  const sum = (len: number) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.date.slice(0, len), (m.get(r.date.slice(0, len)) ?? 0) + r.kg);
    return [...m].sort((a, b) => b[0].localeCompare(a[0]));
  };
  return {
    total: rows.reduce((n, r) => n + r.kg, 0),
    years: sum(4).map(([year, kg]) => ({ year, kg })),
    months: sum(7).map(([month, kg]) => ({ month, kg })),
  };
}

/** Fekete vagy natúr alapanyag a megnevezés szerint; színesnél null. */
export function materialKind(name: string): 'black' | 'natural' | null {
  const n = norm(name);
  return /\bblack\b|fekete/.test(n) ? 'black' : /\bnatural\b|natur/.test(n) ? 'natural' : null;
}

/** A rendelési sor terméke(i): cikkszám szerint, különben név (és a 2xxx/3xxx pár) szerint. */
function orderRowProducts(items: CatalogItem[], row: { sku: string; name: string }): CatalogItem[] {
  const exact = items.filter(p => p.sku && searchKey(p.sku) === searchKey(row.sku));
  return exact.length
    ? exact
    : bestSalesMatches({ name: row.name, skus: row.sku ? [row.sku] : [] }, items, p => ({ name: p.name, skus: p.sku ? [p.sku] : [] }));
}

/** A találatok közül a töltetsoros, különben a fekete/natúr töltetes termék. */
const filledProduct = (match: CatalogItem[]) =>
  match.find(x => x.colors?.length) ?? match.find(x => x.blackKg != null || x.naturalKg != null);
/**
 * Egy termék töltete egy színre (kg/db): a töltetsorok (kg nélküli sor 0), töltetsor nélkül Feketére/Natúrra a régi mező.
 * undefined: nincs ilyen színű töltet; null: a régi mező üres.
 */
function colorKg(p: CatalogItem | undefined, color: string): number | null | undefined {
  if (p?.colors?.length) {
    const rows = p.colors.filter(c => paletteColor(c.color) === color);
    return rows.length ? rows.reduce((n, c) => n + (c.kg ?? 0), 0) : undefined;
  }
  const v = color === 'Fekete' ? p?.blackKg : color === 'Natúr' ? p?.naturalKg : undefined;
  return v ?? undefined;
}

export type OrderLine = {
  name: string;
  sku: string;
  /** rendelt, készleten, gyártandó (db); null: nincs készletadat */
  ordered: number;
  stock: number | null;
  toMake: number | null;
  /** töltet kg/db színenként (csak a kért színek közül, amelyik a terméknek van) */
  kg: Record<string, number>;
};
/**
 * Rendelt tételek a kért színek töltetével: a Tervező igénylistája (rendelt db, SharePoint-készlet, gyártandó =
 * rendelt − készlet), termékenként. Csak az a tétel kerül bele, amelynek van a kért színek közül töltete.
 */
export function orderLines(state: State, colors: string[]): OrderLine[] {
  const items = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product');
  const out: OrderLine[] = [];
  for (const g of manufacturingDemands(state)) {
    if (!(g.qty > 0) || g.hidden || g.kind === 'ignore') continue;
    const p =
      filledProduct(g.product ? [g.product] : []) ?? filledProduct(orderRowProducts(items, { sku: g.skus[0] ?? '', name: g.name }));
    const kg: Record<string, number> = {};
    for (const c of colors) {
      const v = colorKg(p, c);
      if (v != null) kg[c] = v;
    }
    if (Object.keys(kg).length)
      out.push({ name: g.name, sku: g.skus.join(', '), ordered: g.qty, stock: g.stock, toMake: g.need, kg });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}

export type OrderNeed = { kg: number; pieces: number; lines: number; missing: string[]; products: string[] };
/**
 * Egy szín (pl. Fekete, Natúr, Narancs) igénye az aktív rendelésekhez (a betöltött rendelésállomány nyitott
 * mennyisége): darab × a termék ilyen színű töltetsorainak kg-ja (Szerkesztés → Töltet; a sor színe a palettaszín).
 * Töltetsor nélküli terméknél Feketére a régi fekete, Natúrra a natúr töltet mező számít. A termék a cikkszám, illetve
 * a 2xxx/3xxx-es párja vagy a név szerint keresve. Töltetadat nélküli (vagy kg nélküli sorú) termék a „missing” listába
 * kerül; aminek van töltete, de ilyen színű nincs, az nem kell hozzá.
 */
export function orderNeed(state: State, color: string): OrderNeed {
  const items = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product');
  const legacy = color === 'Fekete' ? 'blackKg' : color === 'Natúr' ? 'naturalKg' : null;
  const out: OrderNeed = { kg: 0, pieces: 0, lines: 0, missing: [], products: [] };
  const miss = (n: string) => !out.missing.includes(n) && out.missing.push(n);
  for (const row of state.manufacturing?.orders?.rows ?? []) {
    if (!(row.qty > 0)) continue;
    const p = filledProduct(orderRowProducts(items, row));
    let kg: number | null | undefined;
    if (p?.colors?.length) {
      kg = colorKg(p, color);
      if (kg === undefined) continue;
      if (p.colors.some(c => paletteColor(c.color) === color && c.kg == null)) miss(p.name);
    } else kg = p && legacy ? p[legacy] : undefined;
    if (kg == null) {
      miss(row.name);
      continue;
    }
    out.kg += row.qty * kg;
    out.pieces += row.qty;
    out.lines++;
    if (!out.products.includes(p!.name)) out.products.push(p!.name);
  }
  return out;
}

/** A szín (a megnevezés szerint, lib/material-stock.ts materialColor) és a hozzá tartozó minta-színkód a palettához. */
export const swatchHex: Record<string, string> = {
  Natúr: '#e9e1cc',
  Fekete: '#1f2328',
  Fehér: '#ffffff',
  Narancs: '#f07c1b',
  Sárga: '#f3c623',
  Zöld: '#2f9e44',
  Kék: '#1c6fd1',
  Szürke: '#8a929b',
  Piros: '#d63a2f',
  Barna: '#7b4a26',
  Gránit: '#9c8f80',
  Antracit: '#3b4045',
  'Nincs besorolva': 'transparent',
};
/** A begépelt szín palettaszíne (pl. „narancssárga” → Narancs); ismeretlennél üres. */
export const paletteColor = (text: string) => {
  const c = text.trim() ? materialColor({ name: text }) : '';
  return c in swatchHex && c !== 'Nincs besorolva' ? c : '';
};

export type MaterialStock = { date: string; bySku: Map<string, number | null> };
/** Alapanyagkészlet kg-ban cikkszámonként (az Alapanyag menü készletéből); t és g átváltva, más egységnél null. */
export function materialStock(state: State): MaterialStock {
  const bySku = new Map<string, number | null>();
  for (const r of currentInventory(state)) {
    if (!r.sku || !r.present) continue;
    const kg = r.qty == null ? null : r.unit === 'kg' ? r.qty : r.unit === 't' ? r.qty * 1000 : r.unit === 'g' ? r.qty / 1000 : null;
    const prev = bySku.get(r.sku);
    bySku.set(r.sku, prev === undefined ? kg : prev == null || kg == null ? null : prev + kg);
  }
  return { date: inventorySource(state)?.date ?? '', bySku };
}

export type ColorPlan = {
  color: string;
  /** töltet kg a rendelt, illetve a gyártandó darabokhoz */
  ordered: number;
  toMake: number;
  /** az ilyen színű alapanyagok készlete (kg) */
  stock: number;
  /** tétel készletadat nélkül: a gyártandó ott a teljes rendelt db */
  noStock: number;
  lines: OrderLine[];
  materials: { sku: string; name: string; kg: number | null }[];
  /** töltet nélküli termékek a rendelésekben (ehhez a színhez nem számolható) */
  missing: string[];
};
/**
 * Alapanyagrendelés: színenként a rendelt és a gyártandó darabok töltetigénye, a készlet és a különbözet; alatta az
 * alapanyagok készlete és a tételek. A gyártandó a Tervező igénylistájából (rendelt − Kész / készlet).
 */
export function materialOrderReport(state: State): { date: string; colors: ColorPlan[] } {
  const stock = materialStock(state),
    options = materialOptions(state.materialImports, currentInventory(state).filter(r => r.present).map(r => ({ sku: r.sku, name: r.name })));
  const out: ColorPlan[] = [];
  for (const color of Object.keys(swatchHex).filter(c => c !== 'Nincs besorolva')) {
    const lines = orderLines(state, [color]),
      materials = options
        .filter(o => materialColor({ name: o.name }) === color && stock.bySku.has(o.sku))
        .map(o => ({ sku: o.sku, name: o.name, kg: stock.bySku.get(o.sku) ?? null }));
    if (!lines.length && !materials.length) continue;
    out.push({
      color,
      ordered: lines.reduce((n, l) => n + l.ordered * l.kg[color], 0),
      toMake: lines.reduce((n, l) => n + (l.toMake ?? l.ordered) * l.kg[color], 0),
      stock: materials.reduce((n, m) => n + (m.kg ?? 0), 0),
      noStock: lines.filter(l => l.toMake == null).length,
      lines,
      materials,
      missing: orderNeed(state, color).missing,
    });
  }
  return { date: stock.date, colors: out };
}
