import assert from 'node:assert/strict';
import { stockItems, filterStock, stockFileDate, stockType, defaultStockFilter, stockSnapshotDate, normalizeStockFilter } from '../lib/stock-list';
import { statisticsFromFile } from '../lib/import-actions';
// dátum a fájlnévből
assert.equal(stockFileDate('Készlet 11.24.xlsx', undefined, '2026-11-26'), '2026-11-24');
assert.equal(stockFileDate('készlet 12.02.xls', undefined, '2026-11-26'), '2025-12-02', 'jövőbe eső nap: előző év');
assert.equal(stockFileDate('keszlet 2026.03.22.xls', undefined, '2026-11-26'), '2026-03-22');
assert.equal(stockFileDate('készlet.xls', Date.parse('2026-11-20T10:00:00Z'), '2026-11-26'), '2026-11-20');
assert.equal(stockFileDate('készlet.xls', undefined, '2026-11-26'), '2026-11-26');
assert.equal(stockType('201030100'), 'cast');
assert.equal(stockType('301030100'), 'finished');
assert.equal(stockType('101000001'), 'material');
assert.equal(stockType('K-1'), 'other');
// kép: azonos cikkszám, 2→3 pár, név (TEST nélkül)
const img = (k: string) => [{ key: k, name: k, type: 'image/jpeg', size: 1 }];
const state: any = {
  products: [],
  catalog: [
    { id: 'a', kind: 'product', sku: '301030100', name: 'DN1000x1300 Vízóraakna', toolIds: [], note: '', attachments: img('k1') },
    { id: 'b', kind: 'product', sku: '', name: 'Akna B', toolIds: [], note: '', attachments: img('k2') },
  ],
  manufacturing: { stock: { id: 's', name: 'Készlet 11.24.xlsx', at: 'x', hash: 'h', date: '2026-11-24', rows: [
    { sku: '201030100', name: 'Test DN1000x1300 Vízóraakna\n', qty: 96 },
    { sku: '201999999', name: 'TEST Akna B', qty: 0 },
    { sku: '101000001', name: 'PE por fekete', qty: -5 },
  ] } },
};
const items = stockItems(state);
assert.equal(items[0].image?.key, 'k1', '2→3 cikkszám-pár');
assert.equal(items[0].name, 'Test DN1000x1300 Vízóraakna', 'sortörés levágva');
assert.equal(items[1].image?.key, 'k2', 'név szerint, TEST nélkül');
assert.equal(items[2].image, undefined);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, level: 'instock' }).map(i => i.sku), ['201030100']);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, level: 'negative' }).map(i => i.sku), ['101000001']);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, type: 'cast', sort: 'qty', dir: 'desc' }).map(i => i.qty), [96, 0]);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, search: 'vizoraakna' }).length, 1);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, image: 'without' }).map(i => i.sku), ['101000001']);
// régi import (az import napja mentve) és a fájlnév dátuma
assert.equal(stockSnapshotDate({ name: 'Készlet 11.19.xlsx', date: '2026-11-25' }), '2026-11-19');
assert.equal(stockSnapshotDate({ name: 'keszlet.xlsx', date: '2026-11-25' }), '2026-11-25');// 0 nélkül / csak 0, csökkenő rendezés bármely szempont szerint, régi mentett szűrő átalakítása
assert.deepEqual(filterStock(items, { ...defaultStockFilter, level: 'zero' }).map(i => i.sku), ['201999999']);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, level: 'nonzero', sort: 'qty', dir: 'desc' }).map(i => i.qty), [96, -5]);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, sort: 'qty', dir: 'asc' }).map(i => i.qty), [-5, 0, 96]);
assert.deepEqual(filterStock(items, { ...defaultStockFilter, sort: 'name', dir: 'desc' }).map(i => i.sku), ['201030100', '201999999', '101000001']);
assert.deepEqual(normalizeStockFilter({ level: 'empty', sort: 'qty-desc' }), { ...defaultStockFilter, level: 'zero', sort: 'qty', dir: 'desc' });console.log('PASS: stock date from file name (year rollback, full date, mtime, today), type by SKU prefix, image by SKU / 2→3 pair / name, filters (level, type, search, image) and sorting.');
