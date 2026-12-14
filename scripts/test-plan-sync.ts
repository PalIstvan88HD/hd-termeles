import assert from 'node:assert/strict';
import { syncPlansWithProduction, armDaySlots, lidKind } from '../lib/plan-sync';
import { parseExport } from '../lib/model';
import { planRows } from '../lib/planner-rows';
import { savePlanDays } from '../lib/planner-days';
import { syncImportedDays } from '../lib/production-import';
const P = (id: string, date: string, arm: string, row: number, product: string, extra = {}) => ({
  id,
  date,
  arm,
  row,
  side: '1. oldal',
  product,
  mold: 'M1',
  qty: 7,
  change: false,
  note: '',
  prep: 'Előkészítendő',
  done: false,
  ...extra,
});
const A = (date: string, arm: string, product: string, qty = 4, kind = 'Termék') => ({
  date,
  arm,
  product,
  kind,
  qty,
  scrap: 0,
});
const state: any = {
  plans: [
    P('x1', '2026-11-23', 'Ferry-1', 0, 'Akna X', { demandKey: 'kx' }),
    P('x2', '2026-11-24', 'Ferry-1', 0, 'Akna X'),
    P('x3', '2026-11-25', 'Ferry-1', 0, 'Akna X'),
    P('x4', '2026-11-26', 'Ferry-1', 0, 'Akna X'),
    P('y1', '2026-11-23', 'Orex-1', 0, 'Tartály Y'),
    P('z1', '2026-11-23', 'Orex-2', 0, 'Nem öntött Z'),
    P('t1', '2026-11-25', 'Orex-2', 0, 'Mai terv'),
    P('old', '2026-11-16', 'Ferry-3', 0, 'Múlt heti'),
  ],
  catalog: [{ id: 'pn', kind: 'product', sku: '300111', name: 'Új Termék N', toolIds: [], note: '', attachments: [] }],
  products: [],
  orderData: {
    active: { rows: [{ key: 'kn', name: 'Új Termék N', skus: ['300111'] }] },
    history: [],
    mappings: {},
    subtractSemi: false,
  },
  plannerRows: {},
  weeks: {},
};
const acts: any[] = [
  A('2026-11-23', 'Ferry-3', 'Test Akna X', 5),
  A('2026-11-23', 'Ferry-3', 'Test Akna X', 5, 'Egyéb'),
  A('2026-11-23', 'Orex-1', 'TEST Tartály Y', 6),
  A('2026-11-23', 'RisingSun-B', 'TEST Új Termék N', 3),
  A('2026-11-24', 'Ferry-3', 'Test Akna X', 7),
  A('2026-11-16', 'Ferry-1', 'Múlt heti', 7),
  A('2026-11-24', 'Utómunka-1', 'Akna X', 7),
  // csak a Szerszám szerelés sor számít: a betöltés (más karon) nem öntés
  {
    date: '2026-11-24',
    arm: 'Orex-2',
    product: 'TEST Akna X',
    kind: 'Termék',
    qty: 7,
    scrap: 0,
    phase: 'tört kar - Szerszám betöltés',
  },
  {
    date: '2026-11-24',
    arm: 'Ferry-3',
    product: 'TEST Akna X',
    kind: 'Egyéb',
    qty: 1,
    scrap: 0,
    phase: 'tört kar-Szerszám szerelés',
  },
];
const s = syncPlansWithProduction(state, '2026-11-25', acts, { at: 'now', newId: () => 'new' });
const by = (id: string) => s.state.plans.find(p => p.id === id)!;
assert.deepEqual(s.days, ['2026-11-23', '2026-11-24']);
assert.equal(s.kept, 1);
assert.equal(by('x1').arm, 'Ferry-3');
assert.equal(by('x1').qty, 5, 'tényleges darab');
assert.equal(by('x1').demandKey, 'kx', 'a kapcsolat megmarad');
assert.equal(by('x2').arm, 'Ferry-3');
assert.equal(by('x3').arm, 'Ferry-3', 'a mai nap (nincs adat) folytatásként átkerül');
assert.equal(by('x4').arm, 'Ferry-3');
assert.equal(by('x3').change, false);
assert.equal(by('y1').qty, 6);
assert.ok(!s.state.plans.some(p => p.id === 'z1'), 'nem öntött tervtétel törölve');
assert.ok(by('t1'), 'mai tervtétel nem törlődik');
assert.equal(by('old').arm, 'Ferry-3', 'előző hét érintetlen');
const n = by('new');
assert.equal(n.arm, 'RisingSun-B');
assert.equal(n.product, 'Új Termék N');
assert.equal(n.demandKey, 'kn');
assert.equal(n.productId, 'pn');
assert.equal(s.moved.length, 2);
assert.equal(s.added.length, 1);
assert.deepEqual(
  s.removed.map(r => r.product),
  ['Nem öntött Z'],
);
assert.deepEqual(
  s.carried.map(c => c.date),
  ['2026-11-25', '2026-11-26'],
);
const slots = new Set(s.state.plans.map(p => p.arm + (p.row ?? 0) + p.date));
assert.equal(slots.size, s.state.plans.length, 'nincs ütköző hely');
// nincs adat a héten
assert.equal(syncPlansWithProduction(state, '2026-12-02', acts).days.length, 0);
// --- időpont az importból, fedelek, szerszámcsere kettéosztott csempével ---
const px = parseExport([
  ['Dátum', 'Gép költséghely', 'Munkafázis', 'Beírt darabszám', 'Munkalap neve', 'Munka kezdete'],
  [
    '2026. 11. 24.',
    'Ferry-4',
    'tört kar-Szerszám szerelés',
    1,
    'Test DN1000x1300 síkaljú szerelvényakna',
    '2026. 11. 24. 6:51:36',
  ],
  [
    '2026. 11. 24.',
    'Ferry-4',
    'tört kar-Szerszám szerelés',
    1,
    'Test DN1000x1300 síkaljú szerelvényakna',
    '2026. 11. 24. 8:46:00',
  ],
  [
    '2026. 11. 24.',
    'Ferry-4',
    'tört kar-Szerszám szerelés',
    6,
    'Test DN1000x1300 Vízóraakna',
    '2026. 11. 24. 10:50:00',
  ],
  [
    '2026. 11. 24.',
    'Ferry-4',
    'tört kar-Szerszám szerelés',
    6,
    'TEST DN1000ES VÍZÓRAAKNA FEDÉL',
    '2026. 11. 24. 10:51:00',
  ],
  ['2026. 11. 24.', 'Ferry-3', 'egyenes kar-Szerszám szerelés', 4, 'TEST DN600 FEDÉL LAPOS', '2026. 11. 24. 7:00:00'],
  ['2026. 11. 24.', 'Ferry-3', 'egyenes kar-Szerszám szerelés', 4, 'Test New Wander Hose', '2026. 11. 24. 7:05:00'],
]);
const sik = px.records.find(r => r.product.includes('síkaljú'))!;
assert.equal(sik.start, '06:51');
assert.equal(sik.end, '08:46');
assert.equal(sik.qty, 2);
assert.equal(lidKind('TEST DN1000ES VÍZÓRAAKNA FEDÉL'), 'with-body');
assert.equal(lidKind('TEST DN600 FEDÉL LAPOS'), 'own');
assert.equal(lidKind('TEST DN700 ÁTEMELŐ AKNA FEDÉL'), 'own');
assert.equal(lidKind('DN600 FEDÉL POLYTECH'), 'own');
assert.equal(lidKind('Test New Wander Hose'), 'none');
const f4 = armDaySlots(px.records.filter(r => r.arm === 'Ferry-4'));
assert.equal(f4.slots.length, 1, 'csere: egy szerszámhely');
assert.deepEqual(
  f4.slots[0].map(c => c.qty),
  [2, 6],
);
assert.equal(f4.slots[0][1].lids.length, 1, 'a fedél a vízóraakna csempéjén');
const f3 = armDaySlots(px.records.filter(r => r.arm === 'Ferry-3'));
assert.equal(f3.slots.length, 2, 'egyszerre futó: két hely; a DN600 lapos fedél saját helyen');
const s2 = syncPlansWithProduction(
  { ...state, plans: [P('w1', '2026-11-24', 'Ferry-4', 0, 'DN1000x1300 Vízóraakna')] },
  '2026-11-25',
  px.records,
  {
    at: 'now',
    newId: (() => {
      let i = 0;
      return () => 'n' + i++;
    })(),
  },
);
const f4plans = s2.state.plans.filter(p => p.date === '2026-11-24' && p.arm === 'Ferry-4');
assert.equal(f4plans.length, 2);
assert.deepEqual(f4plans.map(p => [p.half, p.row]).sort(), [
  ['a', 0],
  ['b', 0],
]);
assert.equal(f4plans.find(p => p.half === 'b')!.id, 'w1', 'a meglévő tervtétel az új (b) fél lett');
assert.equal(f4plans.find(p => p.half === 'b')!.change, true);
assert.equal(f4plans.find(p => p.half === 'b')!.lids![0].qty, 6);
assert.equal(s2.changes.length, 1);
assert.equal(s2.state.plannerRows?.['2026-11-23:Ferry-4'] ?? 1, 1, 'nem nyílt új szerszámhely');
const layout = planRows(s2.state.plans, ['2026-11-24'], 'Ferry-4');
assert.equal(layout.count, 1, 'a két fél egy soron'); // csak egy nap frissítése: a többi nap és a folytatás érintetlen
const one = syncPlansWithProduction(state, '2026-11-25', acts, {
  at: 'now',
  newId: () => 'one',
  onlyDate: '2026-11-24',
});
assert.deepEqual(one.days, ['2026-11-24']);
assert.equal(one.state.plans.find(p => p.id === 'x1')!.arm, 'Ferry-1', 'a 23-i tervtétel nem változik');
assert.equal(one.state.plans.find(p => p.id === 'x2')!.arm, 'Ferry-3', 'a 24-i a tényleges karra kerül');
assert.equal(one.state.plans.find(p => p.id === 'x3')!.arm, 'Ferry-1', 'nincs folytatás a következő napokra');
assert.ok(
  one.state.plans.some(p => p.id === 'z1'),
  'a 23-i nem öntött tétel megmarad',
);
assert.equal(one.carried.length, 0);
// --- a szerszám a helyén marad: nincs felcserélés, csak a valódi csere jelölt ---
{
  const T = (date: string, product: string, start: string) => ({
    ...A(date, 'Orex-3', product, 4),
    phase: 'Szerszám szerelés',
    start,
    end: start,
  });
  const recs: any[] = [
    A('2026-11-20', 'Orex-3', 'CS-650 Fix', 4), // előző hét (tervtétel nélkül): termelési adat dönt
    A('2026-11-20', 'Orex-3', 'CS-650 nyíló', 4),
    T('2026-11-23', 'CS-650 Fix', '06:00'),
    T('2026-11-23', 'CS-650 nyíló', '06:10'),
    // kedden a nyíló helyére új termék jön, és az időrendben előbb kezdődik, mint a Fix
    T('2026-11-24', 'DN600X1750 átemelő akna', '05:50'),
    T('2026-11-24', 'CS-650 Fix', '06:00'),
  ];
  const r = syncPlansWithProduction({ ...state, plans: [] }, '2026-11-25', recs, { at: 'now' });
  const at = (date: string, product: string) => r.state.plans.find(p => p.date === date && p.product === product)!;
  assert.equal(at('2026-11-23', 'CS-650 Fix').change, false, 'hétfő: előző héten is ezen a karon ment');
  assert.equal(at('2026-11-24', 'CS-650 Fix').row, at('2026-11-23', 'CS-650 Fix').row, 'a Fix a helyén marad');
  assert.equal(at('2026-11-24', 'CS-650 Fix').change, false, 'nem szerszámcsere');
  assert.equal(
    at('2026-11-24', 'DN600X1750 átemelő akna').row,
    at('2026-11-23', 'CS-650 nyíló').row,
    'az új a nyíló helyére',
  );
  assert.equal(at('2026-11-24', 'DN600X1750 átemelő akna').change, true, 'valódi csere');
}
// --- a Termékek oldali fedélbeállítás felülírja a név szerinti szabályt ---
{
  const recs: any[] = [
    { ...A('2026-11-24', 'Ferry-4', 'Test DN1000x1300 Vízóraakna', 7), start: '06:00', end: '14:00' },
    { ...A('2026-11-24', 'Ferry-4', 'TEST DN1000ES VÍZÓRAAKNA FEDÉL', 7), start: '06:00', end: '14:00' },
  ];
  assert.equal(armDaySlots(recs).slots.length, 1, 'alapból a fedél a test csempéjén');
  assert.equal(armDaySlots(recs, () => 'own').slots.length, 2, 'saját helyre állítva külön hely');
  const st = {
    ...state,
    plans: [],
    catalog: [
      {
        id: 'l',
        kind: 'product',
        sku: '2',
        name: 'TEST DN1000ES VÍZÓRAAKNA FEDÉL',
        toolIds: [],
        note: '',
        attachments: [],
        lid: 'own',
      },
    ],
  };
  const r = syncPlansWithProduction(st, '2026-11-25', recs, { at: 'now' });
  assert.equal(r.state.plans.filter(p => p.arm === 'Ferry-4').length, 2, 'a katalógusbeállítás érvényesül');
}
// --- egymásra szerelt szerszámok: a tervezőben hozzáadás felülírás helyett, a frissítés megtartja ---
{
  const X = (id: string, date: string) => P(id, date, 'Orex-2', 0, 'AJG-SÓSZÓRÓ 300L');
  const st: any = { ...state, plans: [X('x3', '2026-11-26'), X('x4', '2026-11-27')], plannerRows: {}, products: [] };
  const draft: any = { ...P('new', '2026-11-26', 'Orex-2', 0, 'AJG-SÓSZÓRÓ 400L'), change: true };
  const r = savePlanDays(st, draft, ['2026-11-26', '2026-11-27'], 'now', 'stack');
  assert.equal(r.stacked, 2);
  assert.equal(r.overwritten, 0, 'nem ír felül');
  const on = (d: string) =>
    r.state.plans.filter(p => p.date === d).sort((a, b) => (a.half ?? '').localeCompare(b.half ?? ''));
  assert.deepEqual(
    on('2026-11-26').map(p => [p.product, p.half, p.stacked]),
    [
      ['AJG-SÓSZÓRÓ 300L', 'a', true],
      ['AJG-SÓSZÓRÓ 400L', 'b', true],
    ],
  );
  assert.equal(on('2026-11-27').length, 2, 'a második napon is mindkettő');
  assert.equal(planRows(r.state.plans, ['2026-11-26', '2026-11-27'], 'Orex-2').count, 1, 'egy szerszámhely');
  assert.throws(
    () => savePlanDays(r.state, { ...draft, id: 'harmadik' }, ['2026-11-26'], 'now', 'stack'),
    /már két tétel/,
  );
  // a termelés szerinti frissítés: egész nap együtt öntve → egy hely két fele, nem csere
  const S = (id: string, date: string, product: string, half: 'a' | 'b') => ({
    ...P(id, date, 'Orex-2', 0, product),
    half,
    stacked: true,
  });
  const prodState: any = {
    ...state,
    plans: [S('s1', '2026-11-23', 'AJG-SÓSZÓRÓ 300L', 'a'), S('s2', '2026-11-23', 'AJG-SÓSZÓRÓ 400L', 'b')],
  };
  const recs: any[] = [
    {
      ...A('2026-11-24', 'Orex-2', 'TEST AJG-SÓSZÓRÓ 300L', 7),
      phase: 'Szerszám szerelés',
      start: '06:00',
      end: '13:00',
    },
    {
      ...A('2026-11-24', 'Orex-2', 'TEST AJG-SÓSZÓRÓ 400L', 7),
      phase: 'Szerszám szerelés',
      start: '06:05',
      end: '13:05',
    },
  ];
  const s = syncPlansWithProduction(prodState, '2026-11-25', recs, { at: 'now' });
  const day = s.state.plans
    .filter(p => p.date === '2026-11-24')
    .sort((a, b) => (a.half ?? '').localeCompare(b.half ?? ''));
  assert.deepEqual(
    day.map(p => [p.half, p.stacked, p.change, p.row]),
    [
      ['a', true, false, 0],
      ['b', true, false, 0],
    ],
    'egymásra szerelve marad, nincs csere',
  );
}
// --- import után automatikus frissítés: csak az importált, legfeljebb előző heti napok ---
{
  const recs: any[] = [
    { ...A('2026-11-20', 'Orex-2', 'TEST Péntek', 5) },
    { ...A('2026-11-24', 'Orex-2', 'TEST Kedd', 5) },
    { ...A('2026-11-02', 'Orex-2', 'TEST Régi', 5) },
  ];
  const st = {
    ...state,
    plans: [],
    imports: [
      { id: 'b', name: 'x', at: '', dates: ['2026-11-02', '2026-11-20', '2026-11-24'], rows: 3, records: recs },
    ],
  };
  const r = syncImportedDays(st, ['2026-11-02', '2026-11-20', '2026-11-24'], '2026-11-25');
  assert.equal(r.synced, 2, 'előző heti péntek és a keddi nap');
  assert.deepEqual(
    r.state.plans.map(p => p.date + ' ' + p.product).sort(),
    ['2026-11-20 TEST Péntek', '2026-11-24 TEST Kedd'],
    'a három hetes nap nem változik',
  );
}
console.log(
  'PASS: sync week to production up to today: kept with actual qty, moved to actual arm (links kept), continuation days carried, unplanned cast added (catalog/list link), not-cast removed except today, other weeks untouched, no slot clash.',
);
