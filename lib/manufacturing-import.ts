import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { inventoryUnit } from './material-stock';
import { findHeader, hasHeader } from './header-match';
import { cleanKey, type RawDemand, type DemandFile, type StockFile, type StockRow } from './manufacturing.ts';
XLSX.set_cptable(cptable);
const customerKeys = [
  'vevo',
  'vevoneve',
  'vevonev',
  'vevomegnevezese',
  'megrendelo',
  'megrendeloneve',
  'partner',
  'partnerneve',
  'partnermegnevezese',
  'ugyfel',
  'ugyfelneve',
  'cegnev',
  'customer',
  'customername',
  'buyer',
];
const headKey = (v: unknown) =>
  cleanKey(String(v ?? ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
const nameCode = (name: string) => {
  let a = 2166136261,
    b = 5381;
  for (const c of cleanKey(name)) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ c.charCodeAt(0);
  }
  return 'NEV-' + (a >>> 0).toString(16) + (b >>> 0).toString(16);
};
const text = (v: unknown) =>
  String(v ?? '')
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .normalize('NFC')
    .trim();
export type Grid = { date1904?: boolean; headers: string[]; rows: unknown[][]; headerRow: number };
export function readManufacturingGrid(
  bytes: ArrayBuffer | Uint8Array,
  name: string,
  type: 'orders' | 'components' | 'stock',
): Grid {
  if (!/\.xlsx?$/i.test(name)) throw Error('XLS vagy XLSX Excel-fájlt válassz.');
  if (bytes.byteLength > 25000000) throw Error('Legfeljebb 25 MB-os Excel olvasható be.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, sheetRows: 20002 });
  const found: Grid[] = [];
  for (const name of book.SheetNames) {
    const sheet = book.Sheets[name],
      probe = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 'A1:CV30' });
    const hi = probe.findIndex(r => {
      const h = r.map(headKey);
      return type === 'orders'
        ? // egyes régebbi exportokban a "Rendelési darabszám" oszlop felirata "Rendelt"
          ((h.includes('rendelesidarabszam') || (h.includes('rendelt') && h.includes('rendelesikod'))) &&
            h.includes('cikkszam')) ||
            (hasHeader(r, 'cikkszam') && hasHeader(r, 'rendelesidarabszam') && hasHeader(r, 'megnevezes'))
        : type === 'components'
          ? h.includes('reszalkatreszkodja') && h.includes('kesztermekkodja')
          : h.some(x =>
              [
                'termeknev',
                'termekmegnevezese',
                'megnevezes',
                'nev',
                'cikkszam',
                'termekkod',
                'termekkodja',
                'anyagnev',
                'anyagneve',
                'alapanyag',
                'alapanyagneve',
                'anyagmegnevezese',
                'cikkmegnevezese',
                'cikknev',
              ].includes(x),
            );
    });
    if (hi < 0) continue;
    const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
    if (range.e.r >= 20000 || range.e.c >= 100) throw Error('Legfeljebb 20 000 sor és 100 oszlop importálható.');
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 });
    found.push({
      date1904: !!book.Workbook?.WBProps?.date1904,
      headers: grid[hi].map(text),
      rows: grid.slice(hi + 1),
      headerRow: hi + 1,
    });
  }
  // több alkalmas munkalapnál a legtöbb adatsort tartalmazót használjuk
  found.sort((a, b) => b.rows.length - a.rows.length);
  if (!found.length)
    throw Error(
      type === 'stock'
        ? 'Nem található készletfejléc. Terméknév vagy Cikkszám oszlop szükséges.'
        : 'Nem található a nyers export megfelelő fejléce.',
    );
  return found[0];
}
const meta = (name: string, hash: string) => ({
  id: crypto.randomUUID(),
  name: name.slice(0, 250),
  at: new Date().toISOString(),
  hash,
});
function demandDate(value: unknown, date1904 = false) {
  if (value == null || text(value) === '') return undefined;
  let date = '';
  if (typeof value === 'number') {
    const d = XLSX.SSF.parse_date_code(value, { date1904 });
    if (d) date = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  } else {
    const m = text(value).match(/(20\d\d)[. /-]+(\d{1,2})[. /-]+(\d{1,2})/);
    if (m) date = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  }
  return /^20\d\d-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) === date
    ? date
    : undefined;
}
export function parseDemandGrid(
  grid: Grid,
  name: string,
  hash: string,
  type: 'orders' | 'components',
): { file: DemandFile; errors: string[]; warnings: string[] } {
  // rugalmas fejléc-keresés: pontos kulcs, ismert változat, majd a kulcsot tartalmazó egyetlen oszlop
  const ix = (...keys: string[]) => findHeader(grid.headers, ...keys);
  const sku = type === 'orders' ? ix('cikkszam') : ix('reszalkatreszkodja'),
    ni = type === 'orders' ? ix('megnevezes') : ix('reszalkatreszmegnevezese'),
    qi =
      type === 'orders' ? (ix('rendelesidarabszam') >= 0 ? ix('rendelesidarabszam') : ix('rendelt')) : ix('mennyiseg'),
    pi = ix('kesztermekkodja'),
    pn = ix('megnevezese'),
    oi = ix('rendelesikod'),
    customer = ix(...customerKeys),
    note = ix('megjegyzes'),
    created = ix('letrehozva', 'rendelesdatuma', 'rendeleskelte', 'rendelesidatum'),
    due = ix('hatarido', 'szallitasihatarido', 'kiszallitasihatarido', 'kertszallitasidatum');
  if ([sku, ni, qi].some(i => i < 0) || (type === 'components' && [pi, pn].some(i => i < 0)))
    throw Error('Hiányzó cikkszám, megnevezés, mennyiség vagy késztermék-kapcsolat.');
  const errors: string[] = [],
    rows: RawDemand[] = [];
  let invalidDates = 0;
  grid.rows.forEach((r, index) => {
    if (r.every(v => v == null || v === '')) return;
    const row = grid.headerRow + index + 1,
      originalCode = text(r[sku]),
      name = text(r[ni]),
      code = originalCode || (type === 'orders' && name ? nameCode(name) : '');
    if (!code && !name) return;
    const raw = r[qi],
      qty = Number(text(raw).replace(/\s/g, '').replace(',', '.'));
    if (
      !code ||
      !name ||
      code.length > 100 ||
      name.length > 500 ||
      raw == null ||
      text(raw) === '' ||
      !Number.isInteger(qty) ||
      qty < 0 ||
      qty > 10000000
    ) {
      errors.push(`${row}. sor: hibás cikkszám, név vagy darabszám.`);
      return;
    }
    if (type === 'components' && !text(r[pi])) {
      errors.push(`${row}. sor: hiányzó késztermékkód.`);
      return;
    }
    const orderDate = created < 0 ? undefined : demandDate(r[created], grid.date1904),
      dueDate = due < 0 ? undefined : demandDate(r[due], grid.date1904);
    if (
      type === 'orders' &&
      [created, due].some(i => i >= 0 && r[i] != null && text(r[i]) !== '' && !demandDate(r[i], grid.date1904))
    )
      invalidDates++;
    rows.push({
      sku: code,
      name,
      qty,
      row,
      ...(customer >= 0 && text(r[customer]) ? { customer: text(r[customer]).slice(0, 300) } : {}),
      ...(type === 'orders' ? { ...(orderDate ? { orderDate } : {}), ...(dueDate ? { dueDate } : {}) } : {}),
      ...(!originalCode ? { missingSku: true } : {}),
      ...(type === 'components'
        ? { parentSku: text(r[pi]), parentName: text(r[pn]) }
        : { order: oi < 0 ? '' : text(r[oi]), note: note < 0 ? '' : text(r[note]).slice(0, 2000) }),
    });
  });
  if (rows.length > 10000) errors.push('Legfeljebb 10 000 tétel importálható.');
  if (!rows.length) errors.push('Nincs importálható tétel.');
  const warnings = [
    type === 'orders'
      ? 'Csak a Rendelési darabszámot használjuk. Az Elkészült db és a többi teljesítési mező kimarad.'
      : 'A Mennyiség már a szükséges alkatrészdarabszám. Nem szorozzuk újra a rendelési mennyiséggel. Az export raktárkészletét nem használjuk.',
  ];
  if (type === 'orders') {
    warnings.push(
      'A havi rendelési trendhez a Létrehozva / Rendelés dátuma és a Határidő oszlopokat is beolvassuk, ha szerepelnek.',
    );
    if (invalidDates)
      warnings.push(
        `${invalidDates} sorban hibás rendelési dátum vagy határidő: ezek a dátum szerinti trendből kimaradnak.`,
      );
  }
  const byCode = new Map<string, Set<string>>();
  for (const r of rows) {
    const set = byCode.get(cleanKey(r.sku)) ?? new Set<string>();
    set.add(cleanKey(r.name));
    byCode.set(cleanKey(r.sku), set);
  }
  const conflicting = [...byCode.values()].filter(v => v.size > 1).length;
  if (conflicting)
    warnings.push(
      `${conflicting} cikkszámhoz eltérő megnevezések tartoznak. Cikkszám szerint összesítünk; a forrássorok lenyitva ellenőrizhetők.`,
    );
  const missing = rows.filter(r => r.missingSku).length;
  if (missing)
    warnings.push(
      `${missing} rendelési sor cikkszám nélküli. Ezek belső névazonosítóval, az Ellenőrizendő listán jelennek meg; nem vesznek el.`,
    );
  return { file: { ...meta(name, hash), rows }, errors, warnings };
}
export function stockColumns(grid: Grid) {
  const h = grid.headers.map(headKey);
  return {
    sku: h.findIndex(k => ['cikkszam', 'termekkod', 'termekkodja', 'kod', 'cim', 'title'].includes(k)),
    name: h.findIndex(k =>
      [
        'termeknev',
        'termekmegnevezese',
        'megnevezes',
        'nev',
        'termek',
        'anyagnev',
        'anyagneve',
        'alapanyag',
        'alapanyagneve',
        'anyagmegnevezese',
        'cikkmegnevezese',
        'cikknev',
      ].includes(k),
    ),
    qty: h.findIndex(k =>
      [
        'keszlet',
        'keszletdb',
        'mennyiseg',
        'darabszam',
        'kesz',
        'osszesen',
        'osszesitettkeszlet',
        'keszletosszesen',
        'aktualiskeszlet',
        'keszletkg',
        'mennyisegkg',
        'raktarkeszlet',
        'raktarkeszletkg',
        'keszleten',
        'keszletenkg',
        'szabadkeszlet',
        'keszletmennyiseg',
      ].includes(k),
    ),
  };
}
export function parseStockGrid(
  grid: Grid,
  fileName: string,
  hash: string,
  date: string,
  cols: { sku: number; name: number; qty: number },
  sumDuplicates = false,
): { file: StockFile; errors: string[]; warnings: string[] } {
  if (cols.qty < 0 || (cols.name < 0 && cols.sku < 0))
    throw Error('Válaszd ki a készletmennyiség és a terméknév vagy cikkszám oszlopát.');
  if (
    new Set([cols.sku, cols.name, cols.qty].filter(i => i >= 0)).size !==
    [cols.sku, cols.name, cols.qty].filter(i => i >= 0).length
  )
    throw Error('Egy oszlopot csak egy szerephez válassz.');
  const errors: string[] = [],
    warnings: string[] = [],
    rows: StockRow[] = [],
    keys = new Map<string, StockRow>(),
    summed = new Set<string>();
  for (const [i, r] of grid.rows.entries()) {
    const sku = cols.sku < 0 ? '' : text(r[cols.sku]),
      name = cols.name < 0 ? '' : text(r[cols.name]);
    if (!sku && !name) continue;
    const h = grid.headers.map(headKey),
      ui = h.findIndex(k =>
        [
          'mertekegyseg',
          'me',
          'egyseg',
          'unit',
          'uom',
          'mennyisegiegyseg',
          'mertekegysege',
          'raktarimertekegyseg',
        ].includes(k),
      ),
      ci = h.findIndex(k => ['szin', 'color', 'colour'].includes(k)),
      gi = h.findIndex(k => ['anyagcsoport', 'termekcsoport', 'csoport', 'category', 'kategoria'].includes(k)),
      unit =
        (ui >= 0 ? text(r[ui]) : '') || (h[cols.qty]?.endsWith('kg') ? 'kg' : h[cols.qty]?.endsWith('db') ? 'db' : ''),
      color = ci >= 0 ? text(r[ci]) : '',
      group = gi >= 0 ? text(r[gi]) : '';
    const raw = r[cols.qty],
      qty = raw == null || text(raw) === '' ? null : Number(text(raw).replace(/\s/g, '').replace(',', '.'));
    if (
      qty !== null &&
      (!Number.isFinite(qty) ||
        Math.abs(qty) > 10000000 ||
        (!Number.isInteger(qty) && !['kg', 't', 'g', 'l', 'm³'].includes(inventoryUnit(unit))))
    ) {
      errors.push(`${grid.headerRow + i + 1}. sor: hibás készletmennyiség.`);
      continue;
    }
    const row: StockRow = {
        sku,
        name,
        qty,
        ...(unit ? { unit: unit.slice(0, 30) } : {}),
        ...(color ? { color: color.slice(0, 100) } : {}),
        ...(group ? { group: group.slice(0, 200) } : {}),
      },
      key = sku ? 'sku:' + cleanKey(sku) : 'name:' + cleanKey(name),
      prior = keys.get(key);
    if (prior) {
      if (
        (inventoryUnit(prior.unit) || cleanKey(prior.unit ?? '')) !==
          (inventoryUnit(row.unit) || cleanKey(row.unit ?? '')) ||
        cleanKey(prior.color ?? '') !== cleanKey(row.color ?? '')
      ) {
        errors.push(`Eltérő egység vagy szín ugyanazon cikkszámhoz: ${sku || name}.`);
        continue;
      }
      if (!sumDuplicates) {
        errors.push(`Ismétlődő készletsor: ${sku || name}. Összegzés csak külön engedéllyel.`);
        continue;
      }
      prior.qty = prior.qty === null || qty === null ? null : prior.qty + qty;
      summed.add(sku || name);
    } else {
      keys.set(key, row);
      rows.push(row);
    }
  }
  if (!rows.length) errors.push('Nincs készletsor.');
  if (summed.size)
    warnings.push(
      `${summed.size} ismétlődő cikkszám összeadva: ${[...summed].slice(0, 5).join(', ')}${summed.size > 5 ? ' …' : ''}.`,
    );
  if (rows.some(r => r.qty === null || r.qty < 0))
    warnings.push('A hiányzó vagy negatív készletet nem számítjuk nullának; az érintett sorok ellenőrzendők.');
  return { file: { ...meta(fileName, hash), date, rows }, errors, warnings };
}
export function parseStockQuery(content: string) {
  const match = content.match(/https:\/\/[^\s]+owssvr\.dll\?[^\s]+/i);
  if (!match) throw Error('Nem SharePoint-listalekérdezés.');
  const url = new URL(match[0]);
  if (
    url.hostname !== 'hdrotatechhukft.sharepoint.com' ||
    url.pathname !== '/sites/Minsgirnyts-Dabas/_vti_bin/owssvr.dll'
  )
    throw Error('Nem a megadott Rotatech-készletlista hivatkozása.');
  const listId = url.searchParams.get('List') ?? '',
    viewId = url.searchParams.get('View') ?? '';
  if (!/^[a-f0-9-]{36}$/i.test(listId) || !/^[a-f0-9-]{36}$/i.test(viewId)) throw Error('Hibás listaazonosító.');
  return {
    url: 'https://hdrotatechhukft.sharepoint.com/sites/Minsgirnyts-Dabas/Lists/KeszletOsszesito/AllItems.aspx' as const,
    listId,
    viewId,
  };
}

/**
 * Rendelés-Excel Munka1 lapja (kimutatás: Megnevezés, Rendelési darabszám, Kell, …, Kész): a megszámolt Kész darab
 * terméknév szerint. Üres Kész = 0 (nincs kész darab). Munka1 vagy Kész oszlop nélkül undefined.
 */
export function readyFromWorkbook(bytes: ArrayBuffer | Uint8Array): Record<string, number> | undefined {
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, sheetRows: 10002 }),
    sheetName = book.SheetNames.find(s => headKey(s) === 'munka1');
  if (!sheetName) return undefined;
  const grid = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sheetName], { header: 1, raw: true, defval: null });
  const at = grid.slice(0, 30).findIndex(r => r.some(v => headKey(v) === 'megnevezes') && r.some(v => ['kesz', 'keszdb'].includes(headKey(v))));
  if (at < 0) return undefined;
  const h = grid[at].map(headKey),
    ni = h.indexOf('megnevezes'),
    ki = h.findIndex(v => ['kesz', 'keszdb'].includes(v));
  const out: Record<string, number> = {};
  for (const r of grid.slice(at + 1)) {
    const name = text(r[ni]);
    if (!name || ['vegosszeg', 'osszesen', 'grandtotal'].includes(headKey(name))) continue;
    const n = typeof r[ki] === 'number' ? (r[ki] as number) : Number(text(r[ki]).replace(/\s/g, '').replace(',', '.') || 0);
    const k = cleanKey(name);
    out[k] = (out[k] ?? 0) + (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
  }
  return Object.keys(out).length ? out : undefined;
}
