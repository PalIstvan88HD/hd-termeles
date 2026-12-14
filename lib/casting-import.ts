import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { castingKey, castingNameKey } from './casting-list';
import type { DemandRow, OrderSnapshot } from './orders';
XLSX.set_cptable(cptable);
const clean = (v: unknown) =>
  String(v ?? '')
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .trim();
const head = (v: unknown) =>
  clean(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
export function parseCastingWorkbook(
  bytes: ArrayBuffer | Uint8Array,
  name: string,
  today: string,
): { snapshot: OrderSnapshot; ignored: number } {
  if (bytes.byteLength > 10000000) throw Error('Legfeljebb 10 MB-os XLS vagy XLSX fájlt válassz.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, cellNF: true, sheetRows: 10002 }),
    sheetName = book.SheetNames.find(s => head(s) === 'munka1');
  if (!sheetName) throw Error('Nem található Munka1 munkalap. A gyártási listát tartalmazó Excelt töltsd fel.');
  const sheet = book.Sheets[sheetName],
    range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
  if (range.e.r >= 10000 || range.e.c > 100) throw Error('A Munka1 lap legfeljebb 10 000 sor és 100 oszlop lehet.');
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 });
  let at = -1,
    ni = -1,
    oi = -1,
    ki = -1,
    si = -1,
    ri = -1,
    ci = -1,
    ai = -1;
  for (let i = 0; i < Math.min(30, grid.length); i++) {
    const h = grid[i].map(head);
    const n = h.findIndex(v => ['megnevezes', 'termeknev', 'nev'].includes(v)),
      o = h.findIndex(v => v.includes('rendelesidarabszam') || ['rendelt', 'rendeltdb'].includes(v)),
      k = h.findIndex(v => ['kell', 'osszegkell'].includes(v));
    if (n >= 0 && o >= 0 && k >= 0) {
      at = i;
      ni = n;
      oi = o;
      ki = k;
      si = h.findIndex(v => ['felkesz', 'felkeszdb'].includes(v));
      ri = h.findIndex(v => ['kesz', 'keszdb'].includes(v));
      ci = h.indexOf('cikkszam');
      ai = h.indexOf('igennem');
      break;
    }
  }
  if (at < 0 || si < 0 || ri < 0 || ai < 0)
    throw Error(
      'A Munka1 lapon Megnevezés, Rendelt / Rendelési darabszám, Kell, IGEN/NEM, Félkész és Kész oszlop szükséges.',
    );
  const rows: DemandRow[] = [],
    seen = new Map<string, number>(),
    errors: string[] = [];
  let ignored = 0,
    products = 0,
    stockDate = today;
  for (let r = 0; r < at; r++)
    for (let c = 0; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (cell?.t === 'n' && XLSX.SSF.is_date(cell.z ?? '')) {
        const d = XLSX.SSF.parse_date_code(cell.v, { date1904: !!book.Workbook?.WBProps?.date1904 });
        if (d) stockDate = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
      }
    }
  const number = (v: unknown, label: string, row: number, required: boolean) => {
    if (v === null || v === undefined || clean(v) === '') {
      if (required) errors.push(`${row}. sor: hiányzik a ${label} értéke.`);
      return null;
    }
    const n = typeof v === 'number' ? v : Number(clean(v).replace(/\s/g, '').replace(',', '.'));
    if (!Number.isSafeInteger(n) || (label === 'Kell' ? n < -10000000 : n < 0) || n > 10000000) {
      errors.push(`${row}. sor: a ${label} nem érvényes egész darabszám.`);
      return null;
    }
    return n;
  };
  for (let i = at + 1; i < grid.length; i++) {
    const r = grid[i];
    if (r.every(v => v === null || clean(v) === '')) continue;
    const name = clean(r[ni]);
    if (['vegosszeg', 'osszesen', 'grandtotal'].includes(head(name))) {
      ignored++;
      continue;
    }
    products++;
    const normalized = castingNameKey(name),
      occurrence = (seen.get(normalized) ?? 0) + 1;
    seen.set(normalized, occurrence);
    if (clean(r[ai]).toLocaleUpperCase('hu') !== 'IGEN') {
      ignored++;
      continue;
    }
    if (!name || name.length > 500) {
      errors.push(`${i + 1}. sor: hiányzó vagy túl hosszú terméknév.`);
      continue;
    }
    const key = castingKey(name, occurrence);
    const ordered = number(r[oi], 'Rendelt', i + 1, true),
      kell = number(r[ki], 'Kell', i + 1, true),
      semi = number(r[si], 'Félkész', i + 1, false),
      ready = number(r[ri], 'Kész', i + 1, false),
      sku = ci < 0 ? '' : clean(r[ci]);
    if (sku.length > 100) errors.push(`${i + 1}. sor: túl hosszú cikkszám.`);
    if (ordered !== null && kell !== null)
      rows.push({ key, name, ordered, kell, semi, ready, skus: sku ? [sku] : [], sourceRow: i + 1 });
  }
  if (!products && !errors.length)
    throw Error('A Munka1 munkalap nem tartalmaz terméksort. A korábbi lista megmaradt.');
  if (rows.length > 2000) errors.push('Legfeljebb 2000 terméksor importálható.');
  if (errors.length) throw Error(errors.slice(0, 6).join(' '));
  return {
    snapshot: {
      mode: 'munka1',
      selection: 'igen',
      id: crypto.randomUUID(),
      name: name.slice(0, 250),
      hash: '',
      importedAt: new Date().toISOString(),
      stockDate,
      planningFrom: stockDate > today ? stockDate : today,
      rows,
    },
    ignored,
  };
}
