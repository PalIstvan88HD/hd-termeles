import { bestProductionHeader, suggestProductionColumns, validProductionColumns } from './production-columns';
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { arms, parseExport } from './model';

// A NormaX "Napi beírt munkák" export oszlopsorrendje. Régebbi exportokban a fejlécsor hiányzik, csak az adatok vannak;
// ilyenkor ezt a sorrendet feltételezzük, ha a 13. oszlopban öntőkar-azonosító áll.
const NORMAX_COLUMNS = [
  'Darabszám',
  'Munka kezdete',
  'Munka vége',
  'Alkalmazott',
  'Alk.kódja',
  'Munkaszám',
  'Munkalap neve',
  'Beírt darabszám',
  'Selejt',
  'Ráfordított idő (ó.)',
  'Ráfordított idő (ó:perc)',
  'Munkafázis',
  'Gép költséghely',
  'Rezsi óradíj',
];
const isArm = (v: unknown) => {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  return arms.some(a => a.id.toLowerCase() === s) || s.startsWith('utómunka');
};
/** Fejléc nélküli NormaX-export oszlopsorrendje, vagy null. Két változat: 14 oszlopos és "Munka vége" nélküli 13 oszlopos. */
function headerlessNormax(preview: unknown[][]): string[] | null {
  const data = preview.filter(r => r.some(v => v !== null && String(v).trim() !== '')).slice(0, 20);
  if (!data.length) return null;
  const at = (i: number) => data.filter(r => isArm(r[i])).length >= Math.ceil(data.length * 0.6);
  if (at(12)) return NORMAX_COLUMNS;
  if (at(11)) return NORMAX_COLUMNS.filter(c => c !== 'Munka vége');
  return null;
}
XLSX.set_cptable(cptable);
function workbook(bytes: ArrayBuffer | Uint8Array, name: string) {
  if (!/\.xlsx?$/i.test(name)) throw Error('Excel-fájlt válassz (.xls vagy .xlsx).');
  if (bytes.byteLength > 50000000) throw Error('Legfeljebb 50 MB-os Excel-fájl tölthető fel.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, sheetRows: 150002 });
  return book;
}
function rowsOf(book: XLSX.WorkBook, name: string) {
  const sheet = book.Sheets[name];
  const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
  if (range.e.r >= 150000 || range.e.c >= 200)
    throw Error('Legfeljebb 150 000 soros és 200 oszlopos munkalap tölthető fel.');
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 });
}
export function firstExcelRows(bytes: ArrayBuffer | Uint8Array, name: string) {
  const book = workbook(bytes, name);
  return rowsOf(book, book.SheetNames[0]);
}
export function parseProductionWorkbook(bytes: ArrayBuffer | Uint8Array, name: string) {
  const book = workbook(bytes, name);
  const candidates = book.SheetNames.flatMap(sheet => {
    const preview = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sheet], {
      header: 1,
      raw: true,
      defval: null,
      range: 'A1:GR200',
    });
    const headerRow = bestProductionHeader(preview),
      columns = suggestProductionColumns(preview[headerRow] ?? []);
    if (validProductionColumns(columns)) return [{ sheet, headerRow, columns }];
    // fejléc nélküli régi export: szabványos oszlopsorrend, az első sortól adat (headerRow = -1)
    // a dátum a "Munka kezdete" oszlopból (pl. "2026. 07. 16. 4:25:42"), mert a régi exportban nincs "Dátum" oszlop
    const layout = headerlessNormax(preview);
    const standard = { ...suggestProductionColumns(layout ?? []), date: 1 };
    return layout && validProductionColumns(standard) ? [{ sheet, headerRow: -1, columns: standard }] : [];
  });
  if (!candidates.length)
    throw Error(
      'A fájl termelési oszlopai nem ismerhetők fel automatikusan. A napi beírt munkák teljes Excel-exportját töltsd fel.',
    );
  const results = candidates
    .map(mapping => parseMappedRows(book, mapping))
    .filter(result => result.rows > 0 || result.errors.length > 0);
  if (results.length !== 1)
    throw Error(
      results.length
        ? 'Több termelési munkalap tartalmaz adatot. Egyetlen napi exportot tölts fel.'
        : 'Nem található beolvasható termelési adatsor.',
    );
  return results[0];
}
export function downloadExcel(rows: unknown[][], name: string) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Munka1');
  XLSX.writeFile(book, name, { bookType: 'xlsx' });
}

export function parseMappedProductionWorkbook(
  bytes: ArrayBuffer | Uint8Array,
  name: string,
  mapping: import('./production-columns').ProductionColumnMapping,
) {
  if (
    !mapping ||
    !validProductionColumns(mapping.columns) ||
    !Number.isInteger(mapping.headerRow) ||
    mapping.headerRow < 0 ||
    mapping.headerRow >= 150000
  )
    throw Error('Válaszd ki a négy kötelező oszlopot. Egy oszlop csak egy mezőhöz tartozhat.');
  const book = workbook(bytes, name);
  if (!book.SheetNames.includes(mapping.sheet)) throw Error('A kiválasztott munkalap nem található.');
  const source = rowsOf(book, mapping.sheet);
  if (mapping.headerRow >= source.length) throw Error('Érvénytelen fejlécsor.');
  return parseMappedRows(book, mapping);
}
function parseMappedRows(book: XLSX.WorkBook, mapping: import('./production-columns').ProductionColumnMapping) {
  const source = rowsOf(book, mapping.sheet);
  const fields = ['date', 'arm', 'phase', 'qty', 'product', 'employee', 'scrap', 'start', 'customer'] as const,
    c = mapping.columns,
    headers = [
      'Dátum',
      'Gép költséghely',
      'Munkafázis',
      'Beírt darabszám',
      'Munkalap neve',
      'Alkalmazott',
      'Selejt',
      'Munka kezdete',
      'Megrendelő',
    ];
  if (c.employee < 0) headers[5] = '';
  const rows: unknown[][] = [
    ...Array.from({ length: Math.max(0, mapping.headerRow) }, () => []),
    headers,
    ...source.slice(mapping.headerRow + 1).map(row =>
      fields.map(f => {
        let value = (c[f] ?? -1) >= 0 ? row[c[f]] : null;
        if ((f === 'date' || f === 'start') && typeof value === 'number' && value > 0) {
          const d = XLSX.SSF.parse_date_code(value, { date1904: !!book.Workbook?.WBProps?.date1904 });
          if (d)
            value =
              `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` +
              (value % 1 ? ` ${d.H}:${String(d.M).padStart(2, '0')}` : '');
        }
        return value;
      }),
    ),
  ];
  return parseExport(rows);
}
