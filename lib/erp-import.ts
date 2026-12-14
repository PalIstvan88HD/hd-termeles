// Cikkszám-import: a vállalatirányítási rendszer cikktörzs-exportjából (Megnevezés, Cikkszám/Kód, Tömeg,
// Termékcsoport, ME, Eladási ár) kiegészíti a meglévő termékeket. A párosítás név szerint történik
// (ékezet/írásjel nélkül, a „TEST ” előtag mindkét irányban figyelmen kívül hagyva).
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { findHeader } from './header-match';
import { catalogItems, searchKey, type CatalogItem } from './catalog';
import type { State } from './model';

export type ErpRow = {
  sku: string;
  name: string;
  weightKg: number | null;
  group: string;
  unit: string;
  net: number | null;
  gross: number | null;
};
const fixText = (v: unknown) =>
  String(v ?? '')
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .replace(/Õ/g, 'Ő')
    .replace(/Û/g, 'Ű')
    .replace(/\s+/g, ' ')
    .trim();
const num = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const bare = (s: string) => searchKey(s.replace(/^\s*test\s+/i, ''));

XLSX.set_cptable(cptable);
/** Excel-fájl → cikktörzs-sorok (bármelyik munkalapon; a legtöbb sort adó lap számít). */
export function readErpWorkbook(bytes: ArrayBuffer): ErpRow[] {
  const book = XLSX.read(bytes, { type: 'array', sheetRows: 50000 });
  let best: ErpRow[] = [],
    lastError: unknown = null;
  for (const sn of book.SheetNames) {
    try {
      const rows = parseErpRows(
        XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sn], { header: 1, defval: null, raw: true }),
      );
      if (rows.length > best.length) best = rows;
    } catch (e) {
      lastError = e;
    }
  }
  if (!best.length) throw lastError ?? Error('A fájlban nincs cikktörzs.');
  return best;
}
/** A cikktörzs sorai: a fejlécsort az első 30 sorban keressük (Megnevezés + Cikkszám). */
export function parseErpRows(grid: unknown[][]): ErpRow[] {
  const head = grid.slice(0, 30).findIndex(
    r =>
      findHeader(
        r.map(v => String(v ?? '')),
        'megnevezes',
      ) >= 0 &&
      findHeader(
        r.map(v => String(v ?? '')),
        'cikkszam',
      ) >= 0,
  );
  if (head < 0) throw Error('Nem találtam Megnevezés és Cikkszám oszlopot a cikktörzs-exportban.');
  const h = grid[head].map(v => String(v ?? '')),
    ni = findHeader(h, 'megnevezes'),
    si = findHeader(h, 'cikkszam', 'cikkszamkod'),
    wi = findHeader(h, 'tomeg', 'suly', 'sulykg'),
    gi = findHeader(h, 'termekcsoport'),
    ui = findHeader(h, 'me', 'mertekegyseg'),
    pn = findHeader(h, 'eladasiarnetto'),
    pb = findHeader(h, 'eladasiarbrutto');
  const rows: ErpRow[] = [];
  for (const r of grid.slice(head + 1)) {
    const name = fixText(r[ni]),
      sku = fixText(r[si]);
    if (!name || !sku) continue;
    rows.push({
      sku,
      name,
      weightKg: wi >= 0 ? num(r[wi]) : null,
      group: gi >= 0 ? fixText(r[gi]) : '',
      unit: ui >= 0 ? fixText(r[ui]) : '',
      net: pn >= 0 ? num(r[pn]) : null,
      gross: pb >= 0 ? num(r[pb]) : null,
    });
  }
  if (!rows.length) throw Error('A cikktörzs-exportban nincs olvasható tétel.');
  return rows;
}

export type ErpImportPlan = {
  items: CatalogItem[];
  matched: { name: string; sku: string; erpName: string }[];
  unmatched: string[];
  sameSku: string[];
  rows: number;
};
/** Párosítás a meglévő termékekkel; a mentendő katalógustételek (új vagy frissített). */
export function planErpImport(
  state: Pick<State, 'catalog' | 'products'>,
  rows: ErpRow[],
  newId: () => string,
): ErpImportPlan {
  const byKey = new Map<string, ErpRow>();
  for (const r of rows) for (const k of [searchKey(r.name), bare(r.name)]) if (k && !byKey.has(k)) byKey.set(k, r);
  const current = state.catalog ?? [],
    usedSku = new Set(current.filter(p => p.kind === 'product' && p.sku).map(p => searchKey(p.sku))),
    items: CatalogItem[] = [],
    matched: ErpImportPlan['matched'] = [],
    unmatched: string[] = [],
    sameSku: string[] = [];
  for (const p of catalogItems(state.catalog, state.products).filter(x => x.kind === 'product')) {
    const r = byKey.get(searchKey(p.name)) ?? byKey.get(bare(p.name));
    if (!r) {
      unmatched.push(p.name);
      continue;
    }
    const isNew = !current.some(c => c.id === p.id);
    const sku = p.sku || r.sku;
    // ugyanaz a cikkszám csak egy tételnél lehet (pl. kis- és nagybetűs névváltozat)
    if (isNew || !p.sku) {
      if (usedSku.has(searchKey(sku))) {
        sameSku.push(p.name + ' → ' + sku);
        continue;
      }
      usedSku.add(searchKey(sku));
    }
    items.push({
      ...(isNew ? { id: newId(), kind: 'product' as const, toolIds: [], note: '', attachments: [] } : p),
      name: p.name,
      sku,
      weightKg: p.weightKg ?? r.weightKg,
      erp: {
        name: r.name,
        group: r.group,
        unit: r.unit,
        net: r.net,
        gross: r.gross,
      },
    });
    matched.push({ name: p.name, sku, erpName: r.name });
  }
  return { items, matched, unmatched, sameSku, rows: rows.length };
}
