import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { norm } from './model.ts';
import { approvedMaterialName, isMaterialRow } from './material-names';
import type { MaterialBatch, MaterialRecord } from './materials';
import { findHeader } from './header-match';
XLSX.set_cptable(cptable);

type Cols = { si: number; ti: number; qi: number; di: number; gi: number; ni: number };
const NAME_HEADERS = [
  'nev',
  'megnevezes',
  'termeknev',
  'termek megnevezese',
  'anyag megnevezese',
  'anyag neve',
  'cikk megnevezese',
  'cikknev',
  'darabjegyzek nev',
];
const DATE_TEXT = /(20\d\d)[. /-]+(\d{1,2})[. /-]+(\d{1,2})/;
/** Alapanyag-jelölt (a választólistába kerülhet): raktári költség 1…-es cikkszámmal vagy alapanyag-jellegű csoporttal. */
function isMaterialCandidate(sku: string, group: string, type: unknown, name: unknown) {
  if (norm(type) !== 'raktari koltseg') return false;
  const g = norm(group) + ' ' + norm(name);
  return (
    /^1\d/.test(sku) ||
    /\(1\d{3,5}\)\s*$/.test(group) ||
    /polietil|alapanyag|granul|pigment|habosit|\bpor\b|porok|mdpe|hdpe|lldpe/.test(g)
  );
}
function headerColumns(row: unknown[]): Cols | null {
  const h = row.map(norm),
    heads = row.map(v => String(v ?? '')),
    ix = (v: string) => findHeader(heads, v);
  const c = {
    si: ix('cikkszam'),
    ti: ix('tipus'),
    qi: ix('mennyiseg'),
    di: ix('datum'),
    gi: ix('termekcsoport'),
    ni: h.findIndex(v => NAME_HEADERS.includes(v)),
  };
  if (c.ni < 0) c.ni = findHeader(heads, 'megnevezes');
  const main = [c.si, c.ti, c.qi, c.di, c.gi];
  return main.every(i => i >= 0) && new Set(main).size === main.length ? c : null;
}
/** Fejléc nélküli lap: az oszlopokat a tartalmuk alapján ismerjük fel (dátum, típus, termékcsoport, cikkszám, mennyiség). */
function detectColumns(grid: unknown[][]): Cols | null {
  const sample = grid.filter(r => r && r.some(v => v != null && v !== '')).slice(0, 400);
  if (sample.length < 3) return null;
  const width = Math.min(100, Math.max(...sample.map(r => r.length)));
  const score = (test: (v: unknown) => boolean) =>
    Array.from({ length: width }, (_, c) => sample.filter(r => test(r[c])).length / sample.length);
  const dates = score(v => (typeof v === 'number' ? v > 36000 && v < 60000 : DATE_TEXT.test(String(v ?? '')))),
    types = score(v => norm(v).includes('koltseg') || norm(v).includes('raktar')),
    groups = score(v => /\(\d{4,6}\)\s*$/.test(String(v ?? '')) || /polietil/i.test(String(v ?? ''))),
    skus = score(v => /^\d{6,12}$/.test(String(v ?? '').trim())),
    nums = score(
      v => v !== null && v !== '' && Number.isFinite(Number(String(v).replace(/\s/g, '').replace(',', '.'))),
    );
  const best = (s: number[], used: number[]) => {
    let at = -1;
    s.forEach((v, i) => {
      if (!used.includes(i) && v >= 0.5 && (at < 0 || v > s[at])) at = i;
    });
    return at;
  };
  const used: number[] = [];
  const di = best(dates, used);
  if (di < 0) return null;
  used.push(di);
  const ti = best(types, used);
  if (ti < 0) return null;
  used.push(ti);
  const gi = best(groups, used);
  if (gi < 0) return null;
  used.push(gi);
  const si = best(skus, used);
  if (si < 0) return null;
  used.push(si);
  // mennyiség: a cikkszám utáni első jellemzően számot tartalmazó oszlop (az ár ennél később szokott állni)
  let qi = -1;
  for (let c = 0; c < width; c++)
    if (!used.includes(c) && nums[c] >= 0.5 && skus[c] < 0.5) {
      qi = c;
      if (c > si) break;
    }
  if (qi < 0) return null;
  used.push(qi);
  const text = score(v => typeof v === 'string' && /[a-záéíóöőúüű]{3}/i.test(v));
  let ni = -1;
  text.forEach((v, i) => {
    if (!used.includes(i) && v >= 0.5 && (ni < 0 || v > text[ni])) ni = i;
  });
  return { si, ti, qi, di, gi, ni };
}

export function parseMaterialWorkbook(bytes: ArrayBuffer | Uint8Array, name: string, hash: string) {
  if (!/\.xlsx?$/i.test(name) || bytes.byteLength > 25000000)
    throw Error('Legfeljebb 25 MB-os XLS vagy XLSX fájlt válassz.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, sheetRows: 100002 });
  // Bármelyik munkalapon lehet az adat: a fejléces lapot keressük, ennek hiányában a tartalom alapján ismerünk fel.
  const found: { grid: unknown[][]; header: number; cols: Cols; rows: number; sheet: string }[] = [];
  for (const sn of book.SheetNames) {
    const sheet = book.Sheets[sn];
    const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
    if (range.e.r >= 100000 || range.e.c >= 100)
      throw Error('Legfeljebb 100 000 soros, 100 oszlopos munkalap olvasható be.');
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 });
    const header = grid.slice(0, 30).findIndex(r => r && headerColumns(r));
    if (header >= 0) {
      found.push({ grid, header, cols: headerColumns(grid[header])!, rows: grid.length - header - 1, sheet: sn });
      continue;
    }
    const cols = detectColumns(grid);
    if (cols) found.push({ grid, header: -1, cols, rows: grid.length, sheet: sn });
  }
  if (!found.length)
    throw Error(
      'Nem találtam alapanyag-költségexportot: Cikkszám, Típus, Mennyiség, Dátum és Termékcsoport oszlop kell (fejléccel vagy anélkül).',
    );
  // több alkalmas lapnál a fejlécesek közül, azon belül a legtöbb sort tartalmazó lap
  found.sort((a, b) => Number(b.header >= 0) - Number(a.header >= 0) || b.rows - a.rows);
  const { grid, header, cols } = found[0],
    { si, ti, qi, di, gi, ni } = cols;
  const groups = new Map<string, MaterialRecord>(),
    names: Record<string, string> = {},
    errors: string[] = [],
    warnings: string[] = [],
    excluded: Record<string, { rows: number; quantity: number }> = {},
    dates = new Set<string>();
  let materialRows = 0,
    sourceRows = 0,
    corrections = 0,
    candidateRows = 0;
  for (let i = header + 1; i < grid.length; i++) {
    const r = grid[i];
    if (!r || r.every(v => v == null || v === '')) continue;
    const sku = String(r[si] ?? '').trim();
    let group = String(r[gi] ?? '')
      .replace(/õ/g, 'ő')
      .replace(/û/g, 'ű')
      .trim();
    if (!sku && !group) continue;
    let date = '';
    const raw = r[di];
    if (typeof raw === 'number') {
      const d = XLSX.SSF.parse_date_code(raw, { date1904: !!book.Workbook?.WBProps?.date1904 });
      if (d) date = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    } else {
      const m = String(raw ?? '').match(DATE_TEXT);
      if (m) date = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    }
    if (
      !date ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date
    ) {
      // fejléc nélküli lapon az összesítő / üres sorok nem hibák
      if (header >= 0) errors.push(`${i + 1}. sor: hibás dátum.`);
      continue;
    }
    sourceRows++;
    dates.add(date);
    const kg =
      r[qi] == null || String(r[qi]).trim() === '' ? NaN : Number(String(r[qi]).replace(/\s/g, '').replace(',', '.'));
    const itemName = ni >= 0 ? String(r[ni] ?? '').trim() : '';
    const isMaterial = isMaterialRow(sku, group, r[ti], itemName);
    const candidate = !isMaterial && isMaterialCandidate(sku, group, r[ti], itemName);
    if (!isMaterial && !candidate) {
      const key = group || String(r[ti] ?? 'Egyéb');
      const v = excluded[key] ?? { rows: 0, quantity: 0 };
      v.rows++;
      if (Number.isFinite(kg)) v.quantity += kg;
      excluded[key] = v;
      continue;
    }
    if (!Number.isFinite(kg) || Math.abs(kg) > 10000000) {
      if (isMaterial) errors.push(`${i + 1}. sor: hibás alapanyag-mennyiség.`);
      else warnings.push(`${i + 1}. sor: hibás mennyiség, kihagyva.`);
      continue;
    }
    if (approvedMaterialName(itemName)) group = itemName;
    if (sku && itemName && !names[sku]) names[sku] = itemName;
    if (isMaterial) {
      materialRows++;
      if (kg < 0) corrections++;
    } else candidateRows++;
    const key = JSON.stringify([date, sku, group]),
      v = groups.get(key) ?? { date, sku, group, kg: 0, ...(candidate ? { off: true as const } : {}) };
    v.kg += kg;
    groups.set(key, v);
  }
  if (!materialRows && !candidateRows)
    errors.push(
      'Nincs felismert alapanyag raktári felhasználás. A 101… polietiléncsoportokat és a jóváhagyott anyagneveket keressük.',
    );
  const sorted = [...dates].sort();
  // Szűrt (pl. egy színre vagy vevőre leválogatott) export: kevés sor jut egy napra. Ez felülírná a teljes adatot.
  const partial = dates.size >= 5 && sourceRows / dates.size < 15;
  const batch: MaterialBatch = {
    id: crypto.randomUUID(),
    name: name.slice(0, 250),
    at: new Date().toISOString(),
    hash,
    from: sorted[0] ?? '',
    to: sorted.at(-1) ?? '',
    sourceRows,
    materialRows,
    excludedRows: sourceRows - materialRows - candidateRows,
    names,
    records: [...groups.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
  return { batch, errors, warnings, excluded, corrections, partial, headerless: header < 0, sheet: found[0].sheet };
}
