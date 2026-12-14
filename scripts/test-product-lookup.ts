import assert from 'node:assert/strict';
import { productStats } from '../lib/product-lookup';

const r = (date: string, arm: string, product: string, qty: number, kind = 'Termék') => ({ date, arm, product, kind, qty, scrap: 0 });
const p = { id: 'a', kind: 'product' as const, sku: '300123', name: '1M3 Állóhengeres tartály', toolIds: [], note: '', attachments: [], weightKg: 40 };
const s = productStats(p, [
  r('2026-11-03', 'Ferry-1', 'TEST 1M3 Állóhengeres tartály', 2),
  r('2026-11-20', 'Orex-3', '1M3 Állóhengeres tartály', 1),
  r('2026-10-05', 'Ferry-1', 'TEST 1M3 Állóhengeres tartály', 3),
  r('2025-12-01', 'Ferry-1', 'TEST 1M3 Állóhengeres tartály', 4),
  r('2026-11-03', 'Ferry-1', 'TEST 3M3 Állóhengeres tartály', 9), // más méret
  r('2026-11-03', 'Utómunka-1', 'TEST 1M3 Állóhengeres tartály', 5, 'Utómunka'), // nem öntés
]);
assert.deepEqual(s.months, [
  { month: '2026-11', qty: 3, kg: 120 },
  { month: '2026-10', qty: 3, kg: 120 },
  { month: '2025-12', qty: 4, kg: 160 },
]);
assert.deepEqual(s.years, [
  { year: '2026', qty: 6, kg: 240 },
  { year: '2025', qty: 4, kg: 160 },
]);
assert.deepEqual(s.arms, [{ arm: 'Ferry-1', qty: 9 }, { arm: 'Orex-3', qty: 1 }]);
assert.equal(s.total, 10);
assert.equal(s.last, '2026-11-20');
// súly nélkül a kg üres; fekete + natúr töltet összege is súly
assert.equal(productStats({ ...p, weightKg: null }, [r('2026-11-03', 'Ferry-1', p.name, 1)]).months[0].kg, null);
assert.equal(productStats({ ...p, weightKg: null, blackKg: 10, naturalKg: 5 }, [r('2026-11-03', 'Ferry-1', p.name, 2)]).months[0].kg, 30);
console.log('PASS: product lookup');

// alapanyag
import { materialKind, materialOptions, materialUsage, orderNeed } from '../lib/material-lookup';
const batch = (id: string, from: string, to: string, records: { date: string; sku: string; group: string; kg: number; off?: true }[], names = {}) =>
  ({ id, name: id, at: from, hash: id, from, to, sourceRows: 0, materialRows: 0, excludedRows: 0, names, records });
const mb = [
  batch('a', '2025-12-01', '2026-01-31', [
    { date: '2025-12-10', sku: '1010', group: 'PE', kg: 100 },
    { date: '2026-01-05', sku: '1010', group: 'PE', kg: 50 },
    { date: '2026-01-06', sku: '1020', group: 'PE', kg: 999 },
  ], { '1010': 'Moharam MDPE MP3450U Black' }),
  // újabb export ugyanarra a napra: ez számít
  batch('b', '2026-01-05', '2026-01-05', [{ date: '2026-01-05', sku: '1010', group: 'PE', kg: 70 }]),
];
assert.deepEqual(materialOptions(mb as never), [{ sku: '1010', name: 'Moharam MDPE MP3450U Black' }, { sku: '1020', name: 'PE' }]);
const u = materialUsage(mb as never, '1010', '2025-01-01', '2026-12-31');
assert.equal(u.total, 170);
assert.deepEqual(u.years, [{ year: '2026', kg: 70 }, { year: '2025', kg: 100 }]);
assert.deepEqual(materialUsage(mb as never, '1010', '2026-01-01', '2026-12-31').months, [{ month: '2026-01', kg: 70 }]);
assert.equal(materialKind('Moharam MDPE MP3450U Black'), 'black');
assert.equal(materialKind('Roto Prime LL650P Natural'), 'natural');
assert.equal(materialKind('ICORENE 3855 ORANGE 3418'), null);
const st = {
  catalog: [{ ...p, sku: '200123', name: 'TEST 1M3 Állóhengeres tartály', blackKg: 30, naturalKg: 10 }],
  products: [],
  manufacturing: { orders: { rows: [
    { sku: '300123', name: '1M3 Állóhengeres tartály', qty: 3, row: 1 },
    { sku: '399999', name: 'Ismeretlen akna 50', qty: 2, row: 2 },
    { sku: '300123', name: '1M3 Állóhengeres tartály', qty: 0, row: 3 },
  ] } },
};
const nb = orderNeed(st as never, 'Fekete');
assert.equal(nb.kg, 90); // 3 db × 30 kg (a 2xxx/3xxx pár szerint)
assert.equal(nb.pieces, 3);
assert.deepEqual(nb.missing, ['Ismeretlen akna 50']);
assert.equal(orderNeed(st as never, 'Natúr').kg, 30);
console.log('PASS: material lookup');

// készlet
import { materialStock } from '../lib/material-lookup';
const stockState = {
  materialInventory: { items: [], snapshot: { id: 's', name: 's', at: '', hash: 's', date: '2026-12-01', rows: [
    { sku: '1010099', name: 'Moharam MDPE MP3450U Black', qty: 1.5, unit: 't' },
    { sku: '1010100', name: 'Roto Prime LL650P Natural', qty: 800, unit: 'kg' },
    { sku: '1010101', name: 'ICORENE 3855 ORANGE 3418', qty: null, unit: 'kg' },
  ] } },
};
const ms = materialStock(stockState as never);
assert.equal(ms.date, '2026-12-01');
assert.equal(ms.bySku.get('1010099'), 1500);
assert.equal(ms.bySku.get('1010100'), 800);
assert.equal(ms.bySku.get('1010101'), null);
assert.equal(ms.bySku.get('9999'), undefined);
assert.deepEqual(materialOptions([], [{ sku: '1010100', name: 'Roto Prime LL650P Natural' }]), [{ sku: '1010100', name: 'Roto Prime LL650P Natural' }]);
console.log('PASS: material stock');

// termék színe: szöveg → palettaszín (a palettán kattintva a szöveg a palettaszín neve lesz)
import { paletteColor } from '../lib/material-lookup';
import { importCatalog } from '../lib/catalog';
assert.equal(paletteColor('narancssárga'), 'Narancs');
assert.equal(paletteColor('Narancs'), 'Narancs');
assert.equal(paletteColor(' kék '), 'Kék');
assert.equal(paletteColor('lila'), '');
assert.equal(paletteColor(''), '');
// a cikkszám-táblázat újraimportja nem törli a kézzel megadott színt
const colors = [{ color: 'Natúr', material: '1010100', kg: 10 }, { color: 'Fekete', material: '1010200', kg: 1.5 }];
const colored = { id: 'a', kind: 'product' as const, sku: '3001', name: 'Tartály', toolIds: [], note: '', attachments: [], colors, ovenMinutes: 32, ovenTempC: 290, toolChangeNote: '10 cm magasítás' };
const re = importCatalog([['Cikkszám', 'Név'], ['3001', 'Tartály']], 'product', [colored]).items[0];
assert.deepEqual([re.colors, re.ovenMinutes, re.ovenTempC, re.toolChangeNote], [colors, 32, 290, '10 cm magasítás']);
console.log('PASS: product color');

// színenkénti rendelési igény a töltetsorokból (név szerinti rendelési sor); a töltetsor felülírja a régi mezőt
const so = (name: string, sku: string, colors: object[], extra = {}) => ({ id: sku, kind: 'product', sku, name, toolIds: [], note: '', attachments: [], colors, ...extra });
const cs = {
  catalog: [
    so('AJG-SÓSZÓRÓ 125L', '3101', [{ color: 'Narancs', kg: 8 }]),
    so('AJG-SÓSZÓRÓ 250L', '3102', [{ color: 'narancssárga', material: '101050100', kg: 12 }, { color: 'Fekete', kg: 1 }], { blackKg: 99 }),
    so('Kék hordó', '3103', [{ color: 'Kék', kg: 5 }]),
    so('Régi akna', '3104', [], { blackKg: 4, naturalKg: 10 }),
  ],
  manufacturing: { orders: { rows: [
    { sku: '', name: 'AJG-SÓSZÓRÓ 125L', qty: 35 },
    { sku: '', name: 'AJG-SÓSZÓRÓ 250L', qty: 75 },
    { sku: '', name: 'Kék hordó', qty: 10 },
    { sku: '', name: 'Régi akna', qty: 2 },
    { sku: '', name: 'Ismeretlen', qty: 1 },
  ] } },
};
const cn = orderNeed(cs as never, 'Narancs');
assert.equal(cn.kg, 35 * 8 + 75 * 12);
assert.equal(cn.lines, 2);
assert.deepEqual(cn.missing, ['Régi akna', 'Ismeretlen']);
assert.equal(orderNeed(cs as never, 'Kék').kg, 50);
assert.equal(orderNeed(cs as never, 'Fekete').kg, 75 * 1 + 2 * 4); // töltetsor (nem a 99-es régi mező) + régi mező
assert.equal(orderNeed(cs as never, 'Natúr').kg, 20);
assert.equal(orderNeed({} as never, 'Narancs').kg, 0);
assert.equal(paletteColor('ANTHRACITE alappor 2.kat'), 'Antracit');
assert.equal(paletteColor('Citrom polietilén'), 'Sárga');
console.log('PASS: color need');

// rendelések blokk: rendelt, készleten, gyártandó a Tervező igénylistájából, töltettel
import { orderLines } from '../lib/material-lookup';
import { defaultManufacturing } from '../lib/manufacturing';
const ol = {
  catalog: cs.catalog,
  plans: [],
  manufacturing: {
    ...defaultManufacturing('2026-12-03'),
    orders: { rows: [{ sku: '3101', name: 'AJG-SÓSZÓRÓ 125L', qty: 35 }, { sku: '3103', name: 'Kék hordó', qty: 10 }, { sku: '', name: 'Ismeretlen', qty: 1 }] },
    stock: { rows: [{ sku: '3101', name: 'AJG-SÓSZÓRÓ 125L', qty: 5 }] },
  },
};
const lo = orderLines(ol as never, ['Narancs']);
assert.deepEqual(lo.map(l => [l.name, l.ordered, l.stock, l.toMake, l.kg]), [['AJG-SÓSZÓRÓ 125L', 35, 5, 30, { Narancs: 8 }]]);
assert.deepEqual(orderLines(ol as never, ['Kék']).map(l => [l.name, l.stock, l.toMake]), [['Kék hordó', null, null]]);
console.log('PASS: order lines');

// rendelés-Excel Munka1 Kész oszlopa: gyártandó = rendelt − kész (több kész = többlet, gyártandó 0), elsőbb a SharePointnál
import * as XLSX from 'xlsx';
import { readyFromWorkbook } from '../lib/manufacturing-import';
const wbk = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wbk, XLSX.utils.aoa_to_sheet([
  ['', 'Adatok'],
  ['Megnevezés', 'Összeg / Rendelési darabszám', 'Összeg / Kell', 'IGEN/NEM', 'Félkész', 'Kész'],
  ['AJG-SÓSZÓRÓ 125L', 35, 0, 'IGEN', '', 12],
  ['Kék  hordó', 10, 4, 'NEM', '', 14],
  ['Ismeretlen', 1, 1, 'NEM', '', ''],
  ['Végösszeg', 46, 5, 'NEM', '', ''],
]), 'Munka1');
const ready = readyFromWorkbook(XLSX.write(wbk, { type: 'array', bookType: 'xlsx' }));
assert.deepEqual(ready, { 'ajg-sószóró 125l': 12, 'kék hordó': 14, ismeretlen: 0 });
const olr = { ...ol, manufacturing: { ...ol.manufacturing, orders: { ...ol.manufacturing.orders, ready } } };
assert.deepEqual(
  orderLines(olr as never, ['Narancs', 'Kék']).map(l => [l.name, l.ordered, l.stock, l.toMake]),
  [['AJG-SÓSZÓRÓ 125L', 35, 12, 23], ['Kék hordó', 10, 14, 0]],
);
console.log('PASS: ready from Munka1');

// alapanyagrendelés (PDF): színenként rendelt / gyártandó kg, a gyártandó a Kész után
import { materialOrderReport } from '../lib/material-lookup';
const rep = materialOrderReport(olr as never).colors.find(c => c.color === 'Narancs')!;
assert.deepEqual([rep.ordered, rep.toMake, rep.stock, rep.noStock], [35 * 8, 23 * 8, 0, 0]);
console.log('PASS: material order report');
