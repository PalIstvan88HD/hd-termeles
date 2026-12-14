import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
XLSX.set_cptable(cptable);
import { demandKey, orderNameKey, type DemandRow, type OrderSnapshot } from './orders.ts';
export type OrderImportPreview = { snapshot: OrderSnapshot; errors: string[]; warnings: string[]; ignored: number };
const headerKey = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('hu')
    .replace(/[^a-z0-9]/g, '');
export function parseOrderWorkbook(bytes: ArrayBuffer | Uint8Array, name: string, today: string): OrderImportPreview {
  if (bytes.byteLength > 10000000) throw Error('Legfeljebb 10 MB-os Excel-fájlt válassz.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, cellNF: true, sheetRows: 10002 });
  const sheetName = book.SheetNames.find(s => s.trim().toLocaleLowerCase('hu') === 'munka1');
  if (!sheetName)
    throw Error(
      'A fájlban nincs Munka1 munkalap. A kézzel kiegészített, IGEN/NEM és Kész oszlopokat tartalmazó fájlt válaszd.',
    );
  const sheet = book.Sheets[sheetName];
  const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
  if (range.e.r >= 10000 || range.e.c > 100)
    throw Error('A Munka1 munkalap túl nagy. Legfeljebb 10 000 sor és 100 oszlop olvasható be.');
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 });
  let header = -1,
    ni = -1,
    oi = -1,
    ai = -1,
    ri = -1,
    si = -1,
    ki = -1,
    ci = -1;
  for (let r = 0; r < Math.min(30, grid.length); r++) {
    const h = grid[r].map(headerKey);
    const n = h.findIndex(x => ['megnevezes', 'termeknev', 'nev'].includes(x)),
      o = h.findIndex(x => x.includes('rendelesidarabszam')),
      a = h.findIndex(x => x === 'igennem' || x === 'aktiv');
    if (n >= 0 && o >= 0 && a >= 0) {
      header = r;
      ni = n;
      oi = o;
      ai = a;
      ri = h.findIndex(x => x === 'kesz' || x === 'keszdb');
      si = h.findIndex(x => x === 'felkesz');
      ki = h.findIndex(x => x === 'osszegkell' || x === 'kell');
      ci = h.findIndex(x => x === 'cikkszam');
      break;
    }
  }
  if (header < 0 || ri < 0) throw Error('Nem található a Megnevezés, Rendelési darabszám, IGEN/NEM és Kész fejléc.');
  const skuByName = new Map<string, Set<string>>();
  const rawName = book.SheetNames.find(s => headerKey(s) === 'tetelesexcelexport');
  if (rawName) {
    const rawSheet = book.Sheets[rawName];
    const rawRange = XLSX.utils.decode_range(rawSheet['!fullref'] ?? rawSheet['!ref'] ?? 'A1');
    if (rawRange.e.r >= 10000 || rawRange.e.c > 100)
      throw Error(
        'A részletes export túl nagy a teljes cikkszám-ellenőrzéshez. Legfeljebb 10 000 soros exportot tölts fel.',
      );
    const raw = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[rawName], {
      header: 1,
      raw: true,
      defval: null,
      range: 0,
    });
    let nh = -1,
      ch = -1,
      start = -1;
    for (let r = 0; r < Math.min(30, raw.length); r++) {
      const h = raw[r].map(headerKey);
      const n = h.indexOf('megnevezes'),
        c = h.indexOf('cikkszam');
      if (n >= 0 && c >= 0) {
        nh = n;
        ch = c;
        start = r;
        break;
      }
    }
    if (start >= 0)
      for (const row of raw.slice(start + 1)) {
        const n = String(row[nh] ?? '').trim(),
          code = String(row[ch] ?? '').trim();
        if (!n || !code) continue;
        const key = orderNameKey(n),
          codes = skuByName.get(key) ?? new Set<string>();
        codes.add(code);
        skuByName.set(key, codes);
      }
  }
  let stockDate = today,
    foundStockDate = false;
  for (let r = 0; r < header; r++)
    for (let c = 0; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      const v = cell?.v;
      if (cell?.t === 'n' && typeof v === 'number' && v >= 30000 && v < 100000 && XLSX.SSF.is_date(cell.z ?? '')) {
        const d = XLSX.SSF.parse_date_code(v, { date1904: !!book.Workbook?.WBProps?.date1904 });
        if (d) {
          stockDate = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
          foundStockDate = true;
        }
      }
    }
  const errors: string[] = [],
    warnings: string[] = [],
    rows: DemandRow[] = [],
    seen = new Set<string>();
  let ignored = 0;
  const number = (v: unknown, label: string, row: number, required = false): number | null => {
    if (v === null || v === undefined || String(v).trim() === '') {
      if (required) errors.push(`${row}. sor: hiányzó ${label}.`);
      return null;
    }
    const n = typeof v === 'number' ? v : Number(String(v).trim().replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > 10000000) {
      errors.push(`${row}. sor: hibás ${label}.`);
      return null;
    }
    return n;
  };
  grid.slice(header + 1).forEach((row, index) => {
    if (
      String(row[ai] ?? '')
        .trim()
        .toLocaleUpperCase('hu') !== 'IGEN'
    ) {
      if (row[ni] != null) ignored++;
      return;
    }
    const sourceRow = header + index + 2,
      n = String(row[ni] ?? '').trim();
    if (!n || n.length > 500) {
      errors.push(`${sourceRow}. sor: hiányzó vagy túl hosszú terméknév.`);
      return;
    }
    const key = demandKey(n);
    if (seen.has(key)) {
      errors.push(`${sourceRow}. sor: ismétlődő aktív termék (${n}). A készletet nem összegezzük találgatással.`);
      return;
    }
    seen.add(key);
    const ordered = number(row[oi], 'rendelési darabszám', sourceRow, true),
      ready = number(row[ri], 'Kész érték', sourceRow),
      semi = si < 0 ? null : number(row[si], 'Félkész érték', sourceRow),
      kell = ki < 0 ? null : number(row[ki], 'Kell érték', sourceRow);
    const direct = ci < 0 ? '' : String(row[ci] ?? '').trim();
    const skus = direct ? [direct] : [...(skuByName.get(orderNameKey(n)) ?? [])].sort();
    if (ordered !== null) rows.push({ key, name: n, ordered, ready, semi, kell, skus, sourceRow });
  });
  if (!foundStockDate)
    warnings.push('Nem található készletdátum a fejlécben. Ellenőrizd az előre kitöltött mai dátumot.');
  if (rows.length > 2000) errors.push('Egyszerre legfeljebb 2000 aktív termék importálható.');
  if (!rows.length && !errors.length)
    warnings.push('Nincs IGEN jelölésű aktív termék. Betöltéskor az aktuális gyártási igénylista üresre vált.');
  const missing = rows.filter(r => r.ready === null).length;
  if (missing) warnings.push(`${missing} terméknél hiányzik a Kész adat; ezeknél nem számolunk gyártási hiányt.`);
  const ambiguous = rows.filter(r => r.skus.length > 1).length;
  if (ambiguous)
    warnings.push(
      `${ambiguous} terméknév több cikkszámhoz tartozik. Ezeket csak egyértelmű név vagy kézi összerendelés alapján azonosítjuk.`,
    );
  if (stockDate < today)
    warnings.push(`A fájl készletdátuma korábbi: ${stockDate}. Ellenőrizd a készletszámlálás dátumát.`);
  return {
    snapshot: {
      id: crypto.randomUUID(),
      name: name.slice(0, 250),
      hash: '',
      stockDate,
      planningFrom: stockDate > today ? stockDate : today,
      importedAt: new Date().toISOString(),
      rows,
    },
    errors,
    warnings,
    ignored,
  };
}
