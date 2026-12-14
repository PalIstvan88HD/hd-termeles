import assert from 'node:assert/strict';
import { armFromCode, parseArmGrid, planArmImport, autoCastingPlan, usableArms, armShapes } from '../lib/arm-history';
import type { DemandResult } from '../lib/orders';
// kar-kódok
assert.equal(armFromCode('F1'), 'Ferry-1');
assert.equal(armFromCode('Ferry 3'), 'Ferry-3');
assert.equal(armFromCode('O2'), 'Orex-2');
assert.equal(armFromCode('RB'), 'RisingSun-B');
assert.equal(armFromCode('F9'), null);
assert.equal(armFromCode('Dn1000'), null);
// rács: két heti blokk, mindkettőben karoszlop
const grid = [
  ['', '2026-01-05', '', '', '2026-01-12', ''],
  ['F1', 'Akna A', 'Akna A', 'F1', 'Akna A', ''],
  ['', 'TEST Fedél', '3,5kg', '', '', ''],
  ['O3', 'Tartály B', 'Tartály B', 'O3', 'Akna A', 'Tartály B'],
  ['', '', '', '', '', ''],
];
const h = parseArmGrid(grid);
assert.deepEqual(h.get('aknaa')!.arms, { 'Ferry-1': 3, 'Orex-3': 1 });
assert.deepEqual(h.get('tartalyb')!.arms, { 'Orex-3': 3 });
assert.ok(h.get('fedel'), 'TEST előtag nélkül párosít');
assert.ok(![...h.keys()].some(k => k.includes('kg')), 'súlycellák kimaradnak');
assert.deepEqual(armShapes(h.get('aknaa')!.arms), ['Egyenes']);
assert.deepEqual(
  usableArms({ 'Orex-1': 500, 'Ferry-2': 1 }).map(a => a[0]),
  ['Orex-1'],
);
// párosítás + új termék a gyártási listáról
const state: any = {
  plans: [],
  shifts: [],
  products: [],
  catalog: [{ id: 'p1', kind: 'product', sku: '', name: 'akna a', toolIds: [], note: '', attachments: [] }],
  orderData: {
    active: {
      rows: [
        {
          key: 'casting:tartály b|1',
          name: 'Tartály B',
          skus: ['300123'],
          ordered: 1,
          ready: 0,
          semi: 0,
          kell: 10,
          sourceRow: 3,
        },
      ],
    },
  },
  weeks: {},
};
const plan = planArmImport(state, h, () => 'new-' + Math.random());
assert.equal(plan.items.length, 2);
assert.deepEqual(plan.items.find(i => i.id === 'p1')!.arms, { 'Ferry-1': 3, 'Orex-3': 1 });
assert.equal(plan.items.find(i => i.name === 'Tartály B')!.sku, '300123');
// automatikus beosztás: a gyakoribb karra, egymást követő napokra, foglalt helyet kihagyva
const week = '2026-11-23',
  days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'];
const prodA = { ...state.catalog[0], arms: { 'Ferry-1': 3, 'Orex-3': 1 } };
const s2: any = {
  ...state,
  catalog: [prodA],
  plans: [
    {
      id: 'x',
      date: '2026-11-23',
      arm: 'Ferry-1',
      row: 0,
      side: '1. oldal',
      product: 'Más',
      mold: '',
      qty: 7,
      change: false,
      note: '',
      prep: '',
      done: false,
    },
    {
      id: 'y',
      date: '2026-11-23',
      arm: 'Ferry-1',
      row: 1,
      side: '1. oldal',
      product: 'Más',
      mold: '',
      qty: 7,
      change: false,
      note: '',
      prep: '',
      done: false,
    },
  ],
};
const res = [
  { row: { key: 'k1', name: 'akna a', skus: [] }, product: prodA, remaining: 20, plans: [] } as unknown as DemandResult,
  {
    row: { key: 'k2', name: 'Nincs', skus: [] },
    product: undefined,
    remaining: 5,
    plans: [],
  } as unknown as DemandResult,
  { row: { key: 'k3', name: 'Kész', skus: [] }, product: prodA, remaining: 5, plans: [] } as unknown as DemandResult,
];
const r = autoCastingPlan(s2, week, days, res, { from: '2026-11-23', checked: { k3: true }, at: 'now' });
assert.equal(r.placed.length, 1);
assert.equal(r.placed[0].arm, 'Ferry-1');
assert.deepEqual(r.placed[0].dates, ['2026-11-24', '2026-11-25', '2026-11-26']);
assert.deepEqual(
  r.plans.map(p => p.qty),
  [7, 7, 6],
);
assert.equal(r.plans[0].change, true);
assert.equal(r.plans[0].demandKey, 'k1');
assert.equal(r.skipped.length, 1);
// kijelölt sorok, soronkénti napi darab, RisingSun alapérték 3, folytatás az előző hétről csere nélkül
const prodB = { id: 'p2', kind: 'product', sku: '', name: 'Tartály B', toolIds: [], note: '', attachments: [], arms: { 'RisingSun-C': 50, 'Orex-3': 10 } };
const prodC = { id: 'p3', kind: 'product', sku: '', name: 'Akna C', toolIds: [], note: '', attachments: [], arms: { 'RisingSun-A': 40 } };
const s3: any = {
  ...state,
  catalog: [prodA, prodB, prodC],
  plans: [
    { id: 'prev', date: '2026-11-20', arm: 'Orex-3', row: 1, side: '2. oldal', product: 'Tartály B', productId: 'p2', mold: 'T1 · forma', qty: 6, change: false, note: '', prep: 'Előkészítve', done: false },
  ],
};
const res3 = [
  { row: { key: 'kA', name: 'akna a', skus: [] }, product: prodA, remaining: 14, plans: [] },
  { row: { key: 'kB', name: 'Tartály B', skus: [] }, product: prodB, remaining: 10, plans: [] },
  { row: { key: 'kC', name: 'Akna C', skus: [] }, product: prodC, remaining: 7, plans: [] },
] as unknown as DemandResult[];
const r3 = autoCastingPlan(s3, week, days, res3, { from: '2026-11-23', keys: ['kB', 'kC'], dailyQty: { kB: 5 }, at: 'now' });
assert.deepEqual(r3.placed.map(p => p.name), ['Tartály B', 'Akna C'], 'csak a kijelölt sorok');
const b = r3.placed[0];
assert.equal(b.arm, 'Orex-3');
assert.equal(b.row, 1);
assert.equal(b.continued, true);
assert.deepEqual(b.dates, ['2026-11-23', '2026-11-24']);
assert.deepEqual(r3.plans.filter(p => p.product === 'Tartály B').map(p => [p.qty, p.change, p.mold]), [[5, false, 'T1 · forma'], [5, false, 'T1 · forma']]);
const c = r3.placed[1];
assert.equal(c.arm, 'RisingSun-A');
assert.equal(c.qty, 3, 'RisingSun alapérték 3 db/nap');
assert.deepEqual(r3.plans.filter(p => p.product === 'Akna C').map(p => p.qty), [3, 3, 1]);
assert.equal(r3.plans.find(p => p.product === 'Akna C')!.change, true);
assert.ok(r3.plans.find(p => p.change)!.note.includes('délelőtt'));
const slots = new Set(r3.plans.map(p => p.arm + p.row + p.date));
assert.equal(slots.size, r3.plans.length, 'egy szerszámhelyen egy napon egy termék');
console.log(
  'PASS: arm codes, grid parse, shapes/noise filter, catalog match + new list products, auto casting plan (preferred arm, free consecutive days, remainder, checked rows skipped), selected rows, per-row daily qty, RisingSun default 3, continuation from last week without tool change, morning-only changes.',
);
