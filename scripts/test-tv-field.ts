// Üzemi TV · MEO és karbantartás: nyitott selejt/javítandó tételek, havi összesítő (érték a cikktörzsből), hibabejelentések.
import assert from 'node:assert/strict';
import { meoSummary, tvCelebrations, tvMaintItems, tvMeoItems, tvMeoStats, tvSafety, unitPrice } from '../lib/tv-field';
import type { FieldItem, MaintenanceTicket, QualityCheck } from '../lib/field';
import type { CatalogItem } from '../lib/catalog';

const catalog = [
  { id: 'a', kind: 'product', sku: '300101', name: '1M3 TARTÁLY', toolIds: [], note: '', attachments: [], erp: { name: '', group: '', unit: 'db', net: 10000, gross: 12700 } },
  { id: 'b', kind: 'product', sku: '300202', name: 'AKNA', toolIds: [], note: '', attachments: [], webPrice: { sku: '300202', url: '', net: 5000, gross: 6350, at: '' } },
] as CatalogItem[];
let no = 0;
const q = (d: Partial<QualityCheck>, at = '2026-12-01T08:00:00Z'): FieldItem<QualityCheck> =>
  ({
    id: 'q' + ++no,
    kind: 'quality',
    no,
    createdAt: at,
    updatedAt: at,
    by: 'MEO',
    data: { sku: '200101', product: 'TEST 1M3', qty: 1, result: 'ok', defect: '', note: '', team: '', people: [], photos: [], queue: 'warehouse', status: 'open', messages: [], events: [], ...d },
  }) as FieldItem<QualityCheck>;

assert.equal(unitPrice(catalog, '200101', ''), 10000, '2-es gyártási cikkszám a 3-as eladásira illeszkedik');
assert.equal(unitPrice(catalog, '300202', ''), 5000, 'webár, ha nincs ERP-ár');
assert.equal(unitPrice(catalog, '9999', 'ismeretlen'), null);

const items = [
  q({ qty: 10 }),
  q({ qty: 2, result: 'scrap', queue: 'scrap', defect: 'Beégés', team: 'A csapat', people: ['Kiss Anna', 'Nagy Béla'], photos: [{ key: 'L', at: '', tag: 'label' }, { key: 'P', at: '' }] }),
  q({ qty: 1, result: 'repair', queue: 'afterwork', defect: 'Sorja', team: 'B csapat', people: ['Tóth Csaba'], sku: '300202', product: 'AKNA' }, '2026-12-01T09:00:00Z'),
  q({ qty: 3, result: 'scrap', queue: 'scrap', status: 'done', defect: 'Beégés', team: 'A csapat', people: ['Kiss Anna'], sku: '9999', product: 'X' }),
  q({ qty: 5, result: 'scrap', queue: 'scrap', defect: 'Régi' }, '2026-11-15T09:00:00Z'),
];
// nyitott tételek: lezárt kimarad, legfrissebb elöl, a címkefotó helyett a termékfotó
const open = tvMeoItems(items, catalog);
assert.deepEqual(open.map(i => [i.kind, i.qty]), [['repair', 1], ['scrap', 2], ['scrap', 5]]);
assert.equal(open[1].photo, 'P');
assert.equal(open[1].value, 20000);

const s = tvMeoStats(items, catalog, '2026-12', [{ name: 'A csapat', members: ['Kiss Anna', 'Nagy Béla'] }]);
assert.equal(s.checked, 16);
assert.equal(s.scrap, 5);
assert.equal(s.repair, 1);
assert.equal(s.scrapValue, 20000, 'az ár nélküli selejt nem számít az értékbe');
assert.equal(s.repairValue, 5000);
assert.equal(s.unpriced, 3);
assert.deepEqual(s.teams[0], { name: 'A csapat', people: ['Kiss Anna', 'Nagy Béla'], scrap: 5, repair: 0, value: 20000 });
assert.deepEqual(s.defects[0], { name: 'Beégés', qty: 5 });
assert.deepEqual(s.people[0], { name: 'Kiss Anna', scrap: 5, repair: 0 });
assert.equal(meoSummary(items, catalog, '2026-11-01', '2026-11-30').scrap, 5, 'időszakra');

// karbantartás: öntéstervi kimarad, elutasított kimarad, régi kész kimarad; javítás alatt elöl
const m = (status: MaintenanceTicket['status'], extra: Partial<MaintenanceTicket> = {}, at = '2026-12-01T08:00:00Z') =>
  ({
    id: 'm' + ++no,
    kind: 'maintenance',
    no,
    createdAt: at,
    updatedAt: at,
    by: 'X',
    data: { category: 'machine', asset: 'Ferry', faultType: 'Mechanikai hiba', description: 'd', photos: [], status, priority: 'normal', rank: no, assignee: '', doneNote: '', messages: [], events: status === 'done' ? [{ at, by: 'X', text: 'Kész' }] : [], ...extra },
  }) as FieldItem<MaintenanceTicket>;
const list = tvMaintItems(
  [m('new'), m('progress'), m('rejected'), m('new', { source: 'plan:p1' }), m('done'), m('done', {}, '2026-11-01T08:00:00Z'), m('queued', { priority: 'urgent' })],
  new Date('2026-12-01T12:00:00Z'),
);
assert.deepEqual(list.map(i => i.statusLabel), ['Javítás alatt', 'Ütemezve', 'Új', 'Javítva']);

// biztonság
assert.equal(tvSafety({}, '2026-12-01'), null, 'dátum nélkül nincs dia');
assert.deepEqual(tvSafety({ lastAccident: '2026-11-01' }, '2026-12-01'), { days: 30, since: '2026-11-01', record: 0 });
assert.equal(tvSafety({ lastAccident: '2026-11-01', accidentRecord: 120 }, '2026-12-01')!.record, 120);
assert.equal(tvSafety({ lastAccident: '2026-12-05' }, '2026-12-01'), null, 'jövőbeli dátum nem');

// születésnapok, új kollégák
const key = (n: string) => n.toLowerCase();
const c = tvCelebrations(
  ['Kiss Anna', 'Nagy Béla', 'Tóth Csaba', 'Régi Rita', 'Új Ödön'],
  { 'kiss anna': { birthday: '12-01' }, 'nagy béla': { birthday: '12-05' }, 'tóth csaba': { birthday: '12-09', joined: '2026-11-20', role: 'Gépkezelő' } },
  [
    { date: '2026-08-01', name: 'Régi Rita' },
    { date: '2026-11-25', name: 'Új Ödön' },
    { date: '2026-11-26', name: 'Régi Rita' },
  ],
  '2026-12-01',
  key,
);
assert.deepEqual(c.birthdays.map(b => [b.name, b.today]), [['Kiss Anna', true], ['Nagy Béla', false]], 'csak a héten');
{
  const a = tvCelebrations(['X Y'], { 'x y': { birthday: '1990-12-03' } }, [], '2026-12-01', key).birthdays[0];
  assert.deepEqual([a.date, a.age, a.today], ['12-03', 36, false], 'teljes dátumból életkor');
  const y = tvCelebrations(['X Y'], { 'x y': { birthday: '1990-01-02' } }, [], '2026-12-28', key).birthdays[0];
  assert.equal(y.age, 37, 'évfordulón át (jövő januári születésnap)');
}
assert.deepEqual(c.newcomers.map(n => n.name), ['Új Ödön', 'Tóth Csaba'], 'megadott belépés vagy első beosztott nap');
// rövid beosztás-előzménynél (mindenki az elejétől van) senki sem „új” a beosztásból
assert.equal(tvCelebrations(['A B'], {}, [{ date: '2026-11-20', name: 'A B' }], '2026-12-01', key).newcomers.length, 0);
// legközelebbi születésnap (ha a héten nincs), régiség
{
  assert.deepEqual(c.next, [], 'van születésnap a héten → nincs „legközelebbi”');
  const p = { 'a a': { birthday: '1980-12-20', joined: '2006-07-05' }, 'b b': { birthday: '12-20', joined: '2020-12-08' }, 'c c': { birthday: '1990-01-05', joined: '2016-02-29' } };
  const r = tvCelebrations(['A A', 'B B', 'C C'], p, [], '2026-12-08', key);
  assert.deepEqual(r.next, [
    { name: 'A A', date: '12-20', days: 12, age: 46 },
    { name: 'B B', date: '12-20', days: 12, age: null },
  ], 'azonos napon mindenki');
  assert.deepEqual(tvCelebrations(['C C'], p, [], '2026-12-28', key).next[0], { name: 'C C', date: '01-05', days: 8, age: 37 }, 'évfordulón át');
  assert.deepEqual(r.seniority.map(s => [s.name, s.years, s.days]), [['A A', 20, 156], ['C C', 10, 282], ['B B', 6, 0]]);
}
// napi MEO-mérleg
assert.equal(meoSummary(items, catalog, '2026-12-01', '2026-12-01').scrap, 5);
console.log('tv field ok');
