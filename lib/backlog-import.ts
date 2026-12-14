import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { norm } from './model';
import { cleanKey, type DemandFile, type RawDemand } from './manufacturing';
XLSX.set_cptable(cptable);
const key = (v: unknown) => norm(v).replace(/[^a-z0-9]/g, '');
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
const text = (v: unknown) =>
  String(v ?? '')
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .normalize('NFC')
    .trim();
function number(v: unknown) {
  const s = text(v);
  if (!s || s === '-') return null;
  return Number(s.replace(/\s/g, '').replace(',', '.'));
}
function date(v: unknown, date1904 = false) {
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v, { date1904 });
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const m = text(v).match(/(20\d\d)[. /-]+(\d{1,2})[. /-]+(\d{1,2})/);
  if (!m) return undefined;
  const s = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  return Number.isFinite(Date.parse(s)) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s ? s : undefined;
}
function missingCode(name: string) {
  let a = 2166136261,
    b = 5381;
  for (const c of cleanKey(name)) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ c.charCodeAt(0);
  }
  return 'NEV-' + (a >>> 0).toString(16) + (b >>> 0).toString(16);
}
export type BacklogReview = {
  index: number;
  row: number;
  order: string;
  lineId: string;
  name: string;
  ordered: number;
  shipped: number | null;
  reportedRemaining: number | null;
  reason: string;
};
export type BacklogPreview = {
  file: DemandFile;
  errors: string[];
  warnings: string[];
  reviews: BacklogReview[];
  headerOrders: number;
  detailedOrders: number;
  orderedTotal: number;
};
export function parseBacklogWorkbook(bytes: ArrayBuffer | Uint8Array, name: string, hash: string): BacklogPreview {
  if (!/\.xlsx?$/i.test(name) || bytes.byteLength > 25000000)
    throw Error('Legfeljebb 25 MB-os XLS vagy XLSX fájlt válassz.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, sheetRows: 30002 });
  const found: { grid: unknown[][]; main: number }[] = [];
  for (const sn of book.SheetNames) {
    const sheet = book.Sheets[sn],
      probe = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 'A1:CV30' }),
      main = probe.findIndex(r => r.some(v => key(v) === 'rendelesikod') && r.some(v => key(v) === 'letrehozva'));
    if (main < 0 || !probe.some(r => r.some(v => key(v) === 'tetelszam') && r.some(v => key(v) === 'hatralevodarab')))
      continue;
    const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
    if (range.e.r >= 30000 || range.e.c >= 100) throw Error('Legfeljebb 30 000 sor és 100 oszlop olvasható be.');
    found.push({
      grid: XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 }),
      main,
    });
  }
  if (found.length !== 1)
    throw Error(
      'Pontosan egy tagolt megrendelésállomány-lap szükséges: Rendelési kód, Tételszám, Darabszám, Hátralévő darab és Határidő oszlopokkal.',
    );
  const { grid, main } = found[0],
    mainHeader = grid[main].map(key),
    orderIx = mainHeader.indexOf('rendelesikod'),
    createdIx = mainHeader.indexOf('letrehozva'),
    customerIx = mainHeader.findIndex(h => customerKeys.includes(h)),
    date1904 = !!book.Workbook?.WBProps?.date1904,
    rows: RawDemand[] = [],
    reviews: BacklogReview[] = [],
    errors: string[] = [],
    warnings: string[] = [],
    orders = new Set<string>(),
    detailed = new Set<string>(),
    seen = new Set<string>();
  let order = '',
    customer = '',
    created: string | undefined,
    head: string[] = [],
    orderedTotal = 0,
    fallbackCount = 0,
    zeroCount = 0;
  for (let i = main + 1; i < grid.length; i++) {
    const r = grid[i];
    if (r.every(v => !text(v))) continue;
    const h = r.map(key);
    if (h.includes('tetelszam') && h.includes('hatralevodarab')) {
      head = h;
      continue;
    }
    if (h.includes('rendelesikod') && h.includes('letrehozva')) continue;
    if (key(r[0]) === 'osszesen') continue;
    const ix = (...ks: string[]) => head.findIndex(h => ks.includes(h)),
      qi = ix('darabszam'),
      rawQty = qi >= 0 ? number(r[qi]) : null,
      orderCell = text(r[orderIx]);
    if (
      (rawQty === null || !Number.isFinite(rawQty)) &&
      /^20\d\d\/\d+$/.test(orderCell) &&
      date(r[createdIx], date1904)
    ) {
      order = orderCell;
      customer = customerIx >= 0 ? text(r[customerIx]).slice(0, 300) : '';
      created = date(r[createdIx], date1904);
      orders.add(order);
      continue;
    }
    if (!head.length) {
      errors.push(`${i + 1}. sor: hiányzó tételfejléc.`);
      continue;
    }
    const nameCell = text(r[ix('megnevezes')]);
    if (!nameCell && !orderCell) continue;
    const lineId = text(r[ix('tetelszam')]),
      skuRaw = text(r[ix('cikkszam')]),
      missingSku = !skuRaw || skuRaw === '-',
      name = nameCell,
      ordered = rawQty,
      shipped = number(r[ix('kiszallitottdb')]),
      reported = number(r[ix('hatralevodarab')]);
    if (
      !order ||
      !lineId ||
      !name ||
      name.length > 500 ||
      lineId.length > 100 ||
      order.length > 100 ||
      (!missingSku && skuRaw.length > 100) ||
      ordered === null ||
      !Number.isInteger(ordered) ||
      ordered < 0 ||
      ordered > 10000000
    ) {
      errors.push(`${i + 1}. sor: érvénytelen rendelési tétel, név vagy darabszám.`);
      continue;
    }
    if (
      [shipped, reported].some(
        v => v !== null && (!Number.isInteger(v) || !Number.isFinite(v) || v < 0 || v > 10000000),
      )
    ) {
      errors.push(`${i + 1}. sor: érvénytelen kiszállított vagy hátralévő mennyiség.`);
      continue;
    }
    const unique = cleanKey(order + '|' + lineId);
    if (seen.has(unique)) {
      errors.push(`${i + 1}. sor: ismétlődő rendelési tétel (${order} · ${lineId}).`);
      continue;
    }
    seen.add(unique);
    detailed.add(order);
    orderedTotal += ordered;
    const dueRaw = r[ix('hatarido')],
      dueDate = date(dueRaw, date1904),
      orderDate = date(r[ix('megrendeleskelte')], date1904) ?? created;
    if (text(dueRaw) && text(dueRaw) !== '-' && !dueDate)
      warnings.push(`${i + 1}. sor: hibás határidő, dátum szerinti bontásból kimarad.`);
    let qty = reported ?? (shipped !== null ? Math.max(0, ordered - shipped) : ordered),
      quantitySource: 'remaining' | 'ordered-minus-shipped' | 'ordered' = 'ordered';
    if (reported !== null) quantitySource = 'remaining';
    else if (shipped !== null) quantitySource = 'ordered-minus-shipped';
    else fallbackCount++;
    const conflict =
      (shipped !== null && shipped > ordered) ||
      (reported !== null && reported > ordered) ||
      (shipped !== null && reported !== null && ordered - shipped !== reported);
    if (conflict)
      reviews.push({
        index: rows.length,
        row: i + 1,
        order,
        lineId,
        name,
        ordered,
        shipped,
        reportedRemaining: reported,
        reason: 'A rendelt, kiszállított és hátralévő mennyiség ellentmond egymásnak.',
      });
    if (qty === 0) zeroCount++;
    rows.push({
      ...(text(r[ix(...customerKeys)]) || customer
        ? { customer: (text(r[ix(...customerKeys)]) || customer).slice(0, 300) }
        : {}),
      sku: missingSku ? missingCode(name) : skuRaw,
      name,
      qty,
      row: i + 1,
      order,
      lineId,
      orderedQty: ordered,
      shippedQty: shipped,
      reportedRemaining: reported,
      quantitySource,
      ...(missingSku ? { missingSku: true } : {}),
      ...(orderDate ? { orderDate } : {}),
      ...(dueDate ? { dueDate } : {}),
      note: text(r[ix('megjegyzes')]).replace(/^-$/, '').slice(0, 2000),
    });
  }
  if (!rows.length) errors.push('Nincs importálható megrendelési tétel.');
  if (rows.length > 10000) errors.push('Legfeljebb 10 000 részletes tétel importálható.');
  warnings.unshift(
    `${orders.size} rendelésfejlécből ${detailed.size} rendelés ${rows.length} részletes tétele szerepel. A fejléc önmagában nem jelent darabszámos igényt.`,
    'Ez a feltöltés a Rendelések állapotát lecseréli; nem adódik hozzá a régi rendeléslistához. Az Elkészült db, Raktáron, Gyártásban és Megrendelve mezőket nem használjuk készletként.',
    `${fallbackCount} sornál nincs számszerű hátralévő és kiszállított adat: a teljes rendelt mennyiséget tartjuk meg. A „–” nem válik automatikusan nullává.`,
    `${zeroCount} tételnél a hátralévő mennyiség 0: ezekből nem keletkezik új igény.`,
  );
  const missing = rows.filter(r => r.missingSku).length;
  if (missing)
    warnings.push(`${missing} tétel cikkszám nélküli: név szerinti belső azonosítóval, ellenőrizendőként jelenik meg.`);
  return {
    file: {
      id: crypto.randomUUID(),
      name: name.slice(0, 250),
      at: new Date().toISOString(),
      hash,
      format: 'backlog',
      rows,
    },
    errors,
    warnings,
    reviews,
    headerOrders: orders.size,
    detailedOrders: detailed.size,
    orderedTotal,
  };
}
/**
 * Régi (2023. márc.–szept.) tagolt „Beérkezett megrendelések” export: rendelésfejléc-sorok (Rendelési kód, Megrendelő, Határidő…)
 * és alattuk tételek a „Tételszám · Megnevezés · Darabszám · Elkészült db · Kiszállított db” alfejléccel. Nincs cikkszám és
 * Hátralévő darab: a mennyiség Darabszám − Kiszállított db (ha az ismert), különben a teljes rendelt darabszám.
 * A felső fejléc feliratai sok fájlban kézzel át vannak írva, ezért a rendelésfejlécet a „ÉÉÉÉ/szám” rendelési kód ismeri fel.
 * Hibás tételsor nem akasztja meg az importot (történeti adat): figyelmeztetésként jelenik meg és kimarad.
 */
export function parseLegacyOrderWorkbook(bytes: ArrayBuffer | Uint8Array, name: string, hash: string): BacklogPreview {
  if (!/\.xlsx?$/i.test(name) || bytes.byteLength > 25000000)
    throw Error('Legfeljebb 25 MB-os XLS vagy XLSX fájlt válassz.');
  const book = XLSX.read(bytes, { type: 'array', cellDates: false, sheetRows: 30002 });
  const isItemHead = (h: string[]) => h.includes('tetelszam') && h.includes('darabszam') && h.includes('megnevezes');
  const found: { grid: unknown[][]; top: number }[] = [];
  for (const sn of book.SheetNames) {
    const sheet = book.Sheets[sn],
      probe = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 'A1:CV40' }),
      top = probe.findIndex(r => r.some(v => key(v) === 'rendelesikod'));
    if (top < 0 || !probe.some(r => isItemHead(r.map(key)))) continue;
    const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'] ?? 'A1');
    if (range.e.r >= 30000 || range.e.c >= 100) throw Error('Legfeljebb 30 000 sor és 100 oszlop olvasható be.');
    found.push({
      grid: XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, range: 0 }),
      top,
    });
  }
  if (found.length !== 1) throw Error('Nem régi tagolt „Beérkezett megrendelések” export.');
  const { grid, top } = found[0],
    topHead = grid[top].map(key),
    date1904 = !!book.Workbook?.WBProps?.date1904,
    at = (h: string) => topHead.indexOf(h),
    customerIx = at('megrendelo') >= 0 ? at('megrendelo') : 2,
    dueIx = at('hatarido'),
    createdIx = at('megrendeleskelte'),
    rows: RawDemand[] = [],
    warnings: string[] = [],
    orders = new Set<string>(),
    detailed = new Set<string>(),
    seen = new Set<string>();
  let order = '',
    customer = '',
    due: string | undefined,
    created: string | undefined,
    head: string[] = [],
    orderedTotal = 0,
    fallbackCount = 0,
    zeroCount = 0,
    skipped = 0;
  for (let i = top + 1; i < grid.length; i++) {
    const r = grid[i];
    if (r.every(v => !text(v))) continue;
    const h = r.map(key);
    if (isItemHead(h)) {
      head = h;
      continue;
    }
    if (key(r[0]) === 'osszesen') continue;
    const first = text(r[0]);
    if (/^20\d\d\/\d+$/.test(first)) {
      const dates = r.map((v, j) => (j > 0 ? date(v, date1904) : undefined)).filter((d): d is string => !!d);
      order = first;
      customer = text(r[customerIx]).replace(/^-$/, '').slice(0, 300);
      due = (dueIx > 0 ? date(r[dueIx], date1904) : undefined) ?? dates[0];
      created =
        (createdIx > 0 ? date(r[createdIx], date1904) : undefined) ?? (dates.length > 1 ? dates.at(-1) : undefined);
      orders.add(order);
      continue;
    }
    if (!head.length || !order) continue;
    const ix = (k: string) => head.indexOf(k),
      itemName = text(r[ix('megnevezes')]),
      lineId = text(r[ix('tetelszam')]);
    if (!itemName && !lineId) continue;
    const ordered = number(r[ix('darabszam')]),
      shippedRaw = ix('kiszallitottdb') >= 0 ? number(r[ix('kiszallitottdb')]) : null,
      shipped = shippedRaw !== null && Number.isInteger(shippedRaw) && shippedRaw >= 0 ? shippedRaw : null;
    if (
      !itemName ||
      !lineId ||
      itemName.length > 500 ||
      lineId.length > 100 ||
      ordered === null ||
      !Number.isInteger(ordered) ||
      ordered < 0 ||
      ordered > 10000000
    ) {
      skipped++;
      continue;
    }
    const unique = cleanKey(order + '|' + lineId);
    if (seen.has(unique)) {
      skipped++;
      continue;
    }
    seen.add(unique);
    detailed.add(order);
    orderedTotal += ordered;
    const qty = shipped !== null ? Math.max(0, ordered - shipped) : ordered;
    if (shipped === null) fallbackCount++;
    if (qty === 0) zeroCount++;
    rows.push({
      ...(customer ? { customer } : {}),
      sku: missingCode(itemName),
      name: itemName,
      qty,
      row: i + 1,
      order,
      lineId,
      orderedQty: ordered,
      shippedQty: shipped,
      reportedRemaining: null,
      quantitySource: shipped !== null ? 'ordered-minus-shipped' : 'ordered',
      missingSku: true,
      ...(created ? { orderDate: created } : {}),
      ...(due ? { dueDate: due } : {}),
      note: text(r[ix('megjegyzes')]).replace(/^-$/, '').slice(0, 2000),
    });
  }
  const errors: string[] = [];
  if (!rows.length) errors.push('Nincs importálható megrendelési tétel.');
  if (rows.length > 10000) errors.push('Legfeljebb 10 000 részletes tétel importálható.');
  warnings.push(
    `Régi (2023-as) tagolt export: ${orders.size} rendelésből ${detailed.size} rendelés ${rows.length} tétele. Cikkszám nincs benne: a termékek név szerinti belső azonosítót kapnak.`,
    `${fallbackCount} sornál nincs kiszállított mennyiség: a teljes rendelt darabszámot tartjuk meg. ${zeroCount} tétel már teljesen kiszállítva.`,
  );
  if (skipped) warnings.push(`${skipped} hiányos vagy ismétlődő tételsor kimaradt.`);
  return {
    file: {
      id: crypto.randomUUID(),
      name: name.slice(0, 250),
      at: new Date().toISOString(),
      hash,
      format: 'backlog',
      rows,
    },
    errors,
    warnings,
    reviews: [],
    headerOrders: orders.size,
    detailedOrders: detailed.size,
    orderedTotal,
  };
}
export function resolveBacklog(preview: BacklogPreview, values: Record<string, string>): DemandFile {
  if (preview.errors.length) throw Error('Az import hibás sorokat tartalmaz.');
  const rows = preview.file.rows.map(r => ({ ...r }));
  for (const issue of preview.reviews) {
    const raw = values[String(issue.index)] ?? '',
      value = Number(raw);
    if (!raw.trim() || !Number.isSafeInteger(value) || value < 0 || value > 10000000)
      throw Error(`${issue.order} · ${issue.lineId}: add meg a jóváhagyott, még teljesítendő darabszámot.`);
    rows[issue.index] = { ...rows[issue.index], qty: value, quantitySource: 'manual-reviewed' };
  }
  return { ...preview.file, rows };
}
