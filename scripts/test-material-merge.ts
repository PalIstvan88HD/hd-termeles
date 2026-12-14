// @ts-nocheck -- Alapanyag-import: legfrissebb export nyer, szűrt export tiltva, fejléc nélküli / másik lapon lévő adat, alapanyag-választó.
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseMaterialWorkbook } from '../lib/material-import';
import { materialFromFile } from '../lib/import-actions';
import { materialTotal, materialCatalog, setMaterialSelection, mergeMaterials } from '../lib/materials';

const HEAD = ['Munkalap száma', 'Cikkszám', 'Megnevezés', 'Típus', 'Mennyiség', 'Ár', 'Dátum', 'Termékcsoport'];
function rows(days: string[], perDay: number, kg: number, extra: unknown[][] = []) {
  const out: unknown[][] = [];
  for (const d of days)
    for (let i = 0; i < perDay; i++)
      out.push([
        '2026 / D1',
        '101020101',
        'Fekete alappor',
        'Raktári költség',
        kg,
        1000,
        d.replace(/-/g, '. ') + '.',
        'Fekete polietilén (10102)',
      ]);
  return [...out, ...extra];
}
function book(sheets: Record<string, unknown[][]>) {
  const wb = XLSX.utils.book_new();
  for (const [n, g] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(g), n);
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}
const days = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-09'];
const file = (name, bytes, when) => new File([bytes], name, { lastModified: Date.parse(when) });

// Másik lapon, fejléccel (az első lap üres összesítő)
let p = parseMaterialWorkbook(
  book({ Összesítő: [['Havi összesítő'], ['semmi']], Koltsegek: [HEAD, ...rows(days, 20, 2)] }),
  'a.xlsx',
  'h1',
);
assert.equal(p.errors.length, 0);
assert.equal(p.sheet, 'Koltsegek');
assert.equal(Math.round(p.batch.records.reduce((n, r) => n + r.kg, 0)), 240);

// Fejléc nélkül, harmadik lapon
p = parseMaterialWorkbook(book({ Lap1: [['x']], Lap2: [[]], Adat: rows(days, 20, 2) }), 'b.xlsx', 'h2');
assert.equal(p.headerless, true);
assert.equal(p.errors.length, 0, p.errors.join());
assert.equal(p.batch.from, '2026-03-02');
assert.equal(Math.round(p.batch.records.reduce((n, r) => n + r.kg, 0)), 240);

// Új alapanyag-jelölt: bekerül a listába, de alapból nem számít bele
const lila = [
  ['2026 / D1', '101100001', 'Lila alappor', 'Raktári költség', 50, 1, '2026. 03. 02.', 'Lila granulátum (10110)'],
];
p = parseMaterialWorkbook(book({ K: [HEAD, ...rows(days, 20, 2, lila)] }), 'c.xlsx', 'h3');
assert.ok(p.batch.records.some(r => r.sku === '101100001' && r.off));

// Legfrissebb export nyer, betöltési sorrendtől függetlenül; nincs duplázás
let s = { materialImports: [] };
const older = file('régi.xlsx', book({ K: [HEAD, ...rows(days, 20, 1, lila)] }), '2026-04-01'),
  newer = file('új.xlsx', book({ K: [HEAD, ...rows(days, 20, 2, lila)] }), '2026-11-17');
for (const order of [
  [older, newer],
  [newer, older],
]) {
  s = { materialImports: [] };
  for (const f of order) s = (await materialFromFile(f, s)).state;
  assert.equal(
    materialTotal(s.materialImports, '2026-03-01', '2026-03-31').kg,
    240,
    'a frissebb export (2 kg/sor) számít',
  );
  // ugyanaz a fájl újra: nem dupláz
  s = (await materialFromFile(newer, s)).state;
  assert.equal(materialTotal(s.materialImports, '2026-03-01', '2026-03-31').kg, 240);
}

// Kipipálás: az új anyag a meglévő importokban is beszámít, és a későbbi importokra is érvényes
s = setMaterialSelection(s, '101100001', true);
assert.equal(materialTotal(s.materialImports, '2026-03-01', '2026-03-31').kg, 290);
assert.ok(materialCatalog(s).find(m => m.sku === '101100001').on);
s = setMaterialSelection(s, '101100001', false);
assert.equal(materialTotal(s.materialImports, '2026-03-01', '2026-03-31').kg, 240);
assert.equal(mergeMaterials(s.materialImports, true).length > mergeMaterials(s.materialImports).length, true);

// Szűrt (kevés sor/nap) export elutasítva
const filtered = file('ajg.xlsx', book({ K: [HEAD, ...rows(days, 2, 5)] }), '2026-11-20');
await assert.rejects(() => materialFromFile(filtered, s), /Szűrt/);
console.log(
  'PASS: material merge – newest export wins, no duplicates, filtered export rejected, other sheet / headerless parsing, material selection.',
);
