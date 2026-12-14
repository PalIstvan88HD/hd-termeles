import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseProductionWorkbook } from '../lib/excel';

// Fejléc nélküli régi NormaX-exportok: 14 oszlopos és "Munka vége" nélküli 13 oszlopos változat
const book = (rows: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Napibeirtmunkak');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
};
const r14 = (arm: string, phase: string, qty: number) => [
  1,
  '2026. 07. 16. 5:30:21',
  '2026. 07. 16. 5:31:21',
  'Tolnai Béla',
  '',
  'D1',
  'Teszttermék',
  qty,
  0,
  0.02,
  '0:01',
  phase,
  arm,
  9000,
];
const full = parseProductionWorkbook(
  book([
    r14('Ferry-4', 'Ferry-tört kar-Kemencébe küldés', 1),
    r14('Ferry-4', 'tört kar-Szerszám szerelés', 3),
    r14('Orex-1', 'Orex-tört kar-Kemencébe küldés', 1),
  ]),
  '07.16 tv.xlsx',
);
assert.deepEqual(full.dates, ['2026-07-16']);
assert.equal(
  full.records.filter(r => r.kind === 'Kemencébe küldés').reduce((n, r) => n + r.qty, 0),
  2,
);
assert.equal(
  full.records.filter(r => r.kind === 'Termék').reduce((n, r) => n + r.qty, 0),
  3,
);
assert.equal(full.records.find(r => r.kind === 'Termék')!.employee, 'Tolnai Béla');

const r13 = (arm: string, phase: string, qty: number) => [
  1,
  '2026. 08. 17. 4:36:10',
  'Rizmajer Richárd',
  '',
  'D2',
  'Teszttermék',
  qty,
  0,
  0.02,
  '0:01',
  phase,
  arm,
  9000,
];
const short = parseProductionWorkbook(
  book([r13('Orex-2', 'Orex-tört kar-Kemencébe küldés', 1), r13('Ferry-2', 'Ferry-tört kar-Kemencébe küldés', 1)]),
  '08.17 tv.xlsx',
);
assert.deepEqual(short.dates, ['2026-08-17']);
assert.equal(
  short.records.reduce((n, r) => n + r.qty, 0),
  2,
);

// ami nem NormaX-export, az továbbra is hibát ad
assert.throws(
  () =>
    parseProductionWorkbook(
      book([
        ['Valami', 'más'],
        [1, 2],
      ]),
      'x.xlsx',
    ),
  /nem ismerhetők fel/,
);

// Régi (2023-as) tagolt "Beérkezett megrendelések" export: átírt felső fejléc, rendelésfejléc + tétel-alfejléc
const legacy = book([
  ['Beérkezett megrendelések', null, '2023. 03. 10. - 2023. 03. 10.'],
  [],
  ['Rendelési kód', 'VR', 'Megrendelő', 'VEVő', 'Leírás', 'Rendelt', 'Gyártott'],
  ['2023/05120', '05120', 'TESZT KFT.', 'TESZT', 'Üzletkötő', '2023. 03. 17.', '-'],
  [' ', ' ', 'Tételszám', 'Tétel', 'Megnevezés', 'Darabszám', 'Elkészült db', 'Kiszállított db', null, 'Megjegyzés'],
  ['-', '-', '05120/1', '05120', 'Egyedi 3m3-es síkaljú tartály', '3', '-', '1', null, 'DN110-es csonk'],
  ['-', '-', '05120/2', '05120', 'DN110 GUMITÖMÍTÉS', '2', '-', '-', null, '-'],
  ['-', '-', '05120/3', '05120', '', 'x', '-', '-', null, '-'],
  ['2023/05119', '05119', 'MÁSIK BT.', 'MÁSIK', 'Üzletkötő', '2023. 03. 20.', '-', null, '2023. 03. 09.'],
  [' ', ' ', 'Tételszám', 'Tétel', 'Megnevezés', 'Darabszám', 'Elkészült db', 'Kiszállított db', null, 'Megjegyzés'],
  ['-', '-', '05119/1', '05119', 'DN600 MAGASÍTÁS 10-20CM', '4', '4', '4', null, '-'],
]);
const { parseLegacyOrderWorkbook } = await import('../lib/backlog-import');
const lp = parseLegacyOrderWorkbook(legacy, 'rendelések 03.14.xls', 'h');
assert.deepEqual(lp.errors, []);
assert.equal(lp.file.rows.length, 3);
const [a, b, c] = lp.file.rows;
assert.equal(a.order, '2023/05120');
assert.equal(a.customer, 'TESZT KFT.');
assert.equal(a.dueDate, '2023-03-17');
assert.equal(a.qty, 2); // 3 rendelt − 1 kiszállított
assert.equal(a.quantitySource, 'ordered-minus-shipped');
assert.equal(a.note, 'DN110-es csonk');
assert.ok(a.missingSku && a.sku.startsWith('NEV-'));
assert.equal(b.qty, 2);
assert.equal(b.quantitySource, 'ordered');
assert.equal(c.qty, 0);
assert.equal(c.orderDate, '2023-03-09');
assert.equal(c.dueDate, '2023-03-20');
assert.ok(lp.warnings.some(w => /1 hiányos/.test(w)));
// az új tagolt formátumot nem ez olvassa
assert.throws(() => parseLegacyOrderWorkbook(book([['Valami'], [1]]), 'x.xlsx', 'h'));

// a rendelésimport a régi formátumot is felismeri, és a trend-pillanatkép a fájl dátumához kerül
const { statisticsFromFile } = await import('../lib/import-actions');
const file = new File([legacy], 'rendelések 03.14.xls', { lastModified: Date.parse('2023-03-14T10:00:00Z') });
const res = await statisticsFromFile('orders', file, { imports: [], plans: [] } as never, '2026-11-24');
assert.match(res.message, /régi \(2023-as\)/);
assert.equal(res.state.manufacturing!.orders!.rows.length, 3);
assert.deepEqual(
  res.state.manufacturing!.orderTrendHistory!.map(p => p.date),
  ['2023-03-14'],
);
console.log('import-formats: minden teszt sikeres');
