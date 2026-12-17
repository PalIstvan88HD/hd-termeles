// Cikktörzs-import: új gyártott cikkek felvétele (2-es cikkszám), meglévő kiegészítése; webes kiegészítés rávezetése.
import assert from 'node:assert/strict';
import { planErpImport, type ErpRow } from '../lib/erp-import';
import { enrichCatalog } from '../lib/catalog-enrich';
import type { CatalogItem } from '../lib/catalog';

const item = (id: string, sku: string, name: string, extra: Partial<CatalogItem> = {}): CatalogItem => ({
  id,
  kind: 'product',
  sku,
  name,
  toolIds: [],
  note: '',
  attachments: [],
  ...extra,
});
const row = (sku: string, name: string, weightKg: number | null = null): ErpRow => ({
  sku,
  name,
  weightKg,
  group: 'Fekvőhengeres tartály alkatrészek (20500)',
  unit: 'db',
  net: 1000,
  gross: 1270,
});
const catalog = [item('a', '205000081', 'Test VARIO XL 5M3 KÖZÉP modul')];
let n = 0;
const plan = planErpImport(
  { catalog, products: [] },
  [
    row('205000081', 'Test VARIO XL 5M3 KÖZÉP modul', 220),
    row('205000082', 'Test VARIO XL 5M3 START félgömb+síkvégű tartály 20cm nyak', 180),
    row('205000082', 'Test VARIO XL 5M3 START félgömb+síkvégű tartály 20cm nyak', 180), // ismétlődő sor
    row('301050100', '1M3 Állóhengeres tartály, fedéllel'), // késztermék: nem kerül be
    row('401020500', 'DN50 GUMITÖMÍTÉS'), // kereskedelmi cikk: nem kerül be
    row('209999999', 'VARIO XL 5M3 KÖZÉP MODUL'), // névben már szerepel (TEST nélkül): nem új
  ],
  () => 'n' + ++n,
);
assert.deepEqual(plan.added, [{ name: 'Test VARIO XL 5M3 START félgömb+síkvégű tartály 20cm nyak', sku: '205000082' }]);
assert.deepEqual(
  plan.matched.map(m => m.sku),
  ['205000081'],
);
const fresh = plan.items.find(i => i.sku === '205000082')!;
assert.equal(fresh.weightKg, 180);
assert.equal(fresh.erp?.net, 1000);
assert.equal(fresh.kind, 'product');

// webes kiegészítés: csak a kért tételekre; biztos találat a termékre, bizonytalan javaslatba; meglévőt nem ír felül
const img = { key: 'k1', name: 'kep.jpg', type: 'image/jpeg' as const, size: 10 };
const cat = [
  item('x', '205000082', 'START'),
  item('y', '205000083', 'VÉG', { weightKg: 50 }),
  item('z', '205000084', 'MÁS'),
];
const r = enrichCatalog(cat, ['x', 'y'], {
  images: [{ sku: '205000082', source: 'https://www.tartalydepo.hu/img/1.jpg', attachment: img }],
  prices: [
    { sku: '205000082', price: { sku: '305000082', url: 'u', at: 't' } as never },
    { sku: '205000084', price: {} as never },
  ],
  matches: [
    { id: 'x', sure: true, score: 0.9, title: 't', page: 'https://nagytartaly.hu/p', attachment: img, weightKg: 175 },
    {
      id: 'y',
      sure: false,
      score: 0.5,
      title: 'bizonytalan',
      page: 'https://rapidpince.hu/q',
      attachment: img,
      weightKg: 60,
    },
  ],
});
const [x, y, z] = r.catalog;
assert.equal(x.attachments.length, 1, 'cikkszámos kép után a névtalálat képe nem duplikálódik');
assert.equal(x.note, 'Kép: www.tartalydepo.hu');
assert.ok(x.webPrice);
assert.equal(x.weightKg, 175);
assert.equal(y.weightKg, 50, 'meglévő súly marad');
assert.equal(y.webSuggestion?.title, 'bizonytalan');
assert.equal(z, cat[2], 'nem kért tétel változatlan');
assert.equal(r.summary, '1 kép, 1 ár, 1 súly, 1 bizonytalan találat jóváhagyásra vár');
assert.equal(enrichCatalog(cat, ['z'], { images: [], prices: [], matches: [] }).changed, false);
console.log('Cikktörzs-import tesztek rendben.');
