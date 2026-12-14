// MEO a SharePointból: a JavSelAzonosito- és UtomunkaEsJavitas-sorok leképezése, utómunka-összesítő, TV-összesítő.
import assert from 'node:assert/strict';
import { afterworkItem, afterworkSummary, jsaItem, type SpProducts } from '../lib/sp-meo-map';
import { meoSummary } from '../lib/tv-field';
import { makerFinder, meoBoard } from '../lib/meo-board';
import type { CatalogItem } from '../lib/catalog';

const products: SpProducts = new Map([['7', { sku: '1001232', name: 'Lv 10 bordás hüvely' }]]);
const jsa = (f: Record<string, unknown>, id = '1', created = '2026-12-08T06:34:22Z') =>
  jsaItem({ id, created, by: 'Kiss Anna', f }, products);

// számlálósor és nem ellenőrzött tétel kimarad
assert.equal(jsa({ IsCounter: true, Eredmeny: 'Megfelelt' }), null);
assert.equal(jsa({ Eredmeny: 'Nem ellenőrzött' }), null);

const scrap = jsa({
  Eredmeny: 'Selejt',
  TermekPontosNeveText: 'TEST BOSCHUNG SZÁLLÍTÓTARTÁLY',
  Azonosito: 'D12480//90',
  JSA_Sorszam: 10741,
  HibaTipusa: 'Kezelő hiba',
  Korrekcio: 'Oktatás',
  megjegyzes: 'Nem lett meghúzva',
})!;
assert.equal(scrap.id, 'sp-1');
assert.equal(scrap.no, 10741);
assert.equal(scrap.data.result, 'scrap');
assert.equal(scrap.data.queue, 'scrap');
assert.equal(scrap.data.serial, 'D12480//90');
assert.equal(scrap.data.defect, 'Kezelő hiba');
assert.equal(scrap.data.note, 'Nem lett meghúzva · Korrekció: Oktatás');
assert.equal(scrap.by, 'Kiss Anna');

// név a keresőlistából, ha a szöveges mező üres; javított tétel lezárva; értékcsökkent a javítandók között
const fixed = jsa(
  { Eredmeny: 'Javításra', TermekPontosNeveLookupId: '7', JavitasSikerult: true, JSA_Azonosito: 'JSM_2026_12' },
  '2',
)!;
assert.equal(fixed.data.product, 'Lv 10 bordás hüvely');
assert.equal(fixed.data.sku, '1001232');
assert.equal(fixed.no, 12);
assert.equal(fixed.data.status, 'done');
assert.match(fixed.data.note, /Javítás sikerült/);
const lessValue = jsa({ Eredmeny: 'Értékcsökkent' }, '3')!;
assert.equal(lessValue.data.result, 'repair');
assert.equal(lessValue.data.status, 'open');
assert.match(lessValue.data.note, /^Értékcsökkent/);
const ok = jsa({ Eredmeny: 'Megfelelt' }, '4')!;
assert.equal(ok.data.status, 'done');

// a meglévő MEO-összesítő a leképezett tételeken
scrap.data.scrapKg = 12;
ok.data.scrapKg = 99; // megfelelt súlya nem számít
const s = meoSummary([scrap, fixed, lessValue, ok], [], '2026-12-08', '2026-12-08');
assert.deepEqual([s.checked, s.ok, s.scrap, s.repair], [4, 1, 1, 2]);
assert.equal(s.kg, 12, 'hibás súly');
assert.ok(s.defects.some(d => d.name === 'Kezelő hiba' && d.qty === 1));

// utómunka
const uto = (f: Record<string, unknown>, id: string, created = '2026-12-07T10:00:00Z') =>
  afterworkItem({ id, created, by: 'Nagy Béla', f }, products);
const a1 = uto(
  {
    UtomunkaVagyJavitas: 'Utomunka',
    MunkaIdeje: 30,
    Eredmeny: 'Megfelelt',
    TermekPontosNeveLookupId: '7',
    MegrendelesSzama: 'R-1',
  },
  '10',
);
const a2 = uto(
  { UtomunkaVagyJavitas: 'Javitas', MunkaIdeje: '45', Eredmeny: 'Selejt', Title: 'Ismeretlen termék' },
  '11',
);
const a3 = uto({ UtomunkaVagyJavitas: 'Utomunka', MunkaIdeje: 10 }, '12', '2026-11-30T10:00:00Z');
assert.equal(a1.type, 'Utómunka');
assert.equal(a1.product, 'Lv 10 bordás hüvely');
assert.equal(a2.type, 'Javítás');
assert.equal(a2.product, 'Ismeretlen termék');
assert.equal(a2.minutes, 45);
const sum = afterworkSummary([a1, a2, a3], '2026-12-01', '2026-12-31');
assert.deepEqual([sum.afterwork, sum.repair, sum.minutes, sum.ok, sum.scrap], [1, 1, 75, 1, 1]);
assert.equal(sum.products[0].name, 'Ismeretlen termék');

// gyártó: az import kollégája; ennek hiányában a kar aznapi dolgozói; csak az ellenőrzés előtti 7 nap
const find = makerFinder(
  [
    { date: '2026-12-05', arm: 'Orex-1', product: 'BOSCHUNG SZÁLLÍTÓTARTÁLY', employee: 'Kovács Péter' },
    { date: '2026-12-06', arm: 'Orex-2', product: 'TEST BOSCHUNG SZÁLLÍTÓTARTÁLY', employee: 'Szabó Ádám' },
    { date: '2026-12-07', arm: 'Ferry-4', product: 'Lv 10 bordás hüvely' },
    { date: '2026-11-01', arm: 'Ferry-5', product: 'Régi termék', employee: 'Valaki' },
  ],
  [
    ['2026-12-07', 'Tóth Gábor', 'Ferry-4', 'Termék', 3],
    ['2026-12-07', 'Varga Éva', 'Ferry-4', 'Termék', 3],
  ],
);
assert.deepEqual(find('TEST BOSCHUNG SZÁLLÍTÓTARTÁLY', '2026-12-08'), {
  made: '2026-12-06',
  arms: ['Orex-2'],
  people: ['Szabó Ádám'],
});
assert.deepEqual(find('Lv 10 bordás hüvely', '2026-12-08')?.people, ['Tóth Gábor', 'Varga Éva']);
assert.equal(find('Régi termék', '2026-12-08'), null);

const catalog = [
  {
    id: 'c1',
    kind: 'product',
    sku: '201060100',
    name: 'BOSCHUNG SZÁLLÍTÓTARTÁLY',
    toolIds: [],
    note: '',
    attachments: [{ key: 'img1', type: 'image/jpeg', name: 'a.jpg' }],
    erp: { name: '', group: '', unit: 'db', net: 50000, gross: 63500 },
  },
] as unknown as CatalogItem[];
const s1 = jsa(
  {
    Eredmeny: 'Selejt',
    TermekPontosNeveText: 'TEST BOSCHUNG SZÁLLÍTÓTARTÁLY',
    SelejtSuly: 63,
    HibaTipusa: 'Kezelő hiba',
  },
  '20',
  '2026-12-08T06:00:00Z',
)!;
s1.data.sku = '201060100';
assert.equal(s1.data.scrapKg, 63);
const r1 = jsa(
  { Eredmeny: 'Javításra', TermekPontosNeveLookupId: '7', HibaTipusa: 'Szerszám hiba' },
  '21',
  '2026-12-08T07:00:00Z',
)!;
const ok1 = jsa({ Eredmeny: 'Megfelelt' }, '22', '2026-12-08T08:00:00Z')!;
const board = meoBoard([s1, r1, ok1], catalog, find, '2026-12-01', '2026-12-31');
assert.deepEqual(
  [board.checked, board.ok, board.scrap, board.repair, board.kg, board.value, board.unpriced],
  [3, 1, 1, 1, 63, 50000, 1],
);
assert.equal(board.items[0].id, 'sp-21');
assert.equal(board.items[1].image, 'img1');
assert.deepEqual(board.items[1].people, ['Szabó Ádám']);
assert.deepEqual(
  board.people.map(p => [p.name, p.count, p.kg, p.value]),
  [
    ['Szabó Ádám', 1, 63, 50000],
    ['Tóth Gábor', 1, 0, null],
    ['Varga Éva', 1, 0, null],
  ],
);
console.log(
  'PASS: SharePoint MEO mapping (counter/unchecked skipped, lookup names, repair closing, reduced value), summary reuse, afterwork summary.',
);
