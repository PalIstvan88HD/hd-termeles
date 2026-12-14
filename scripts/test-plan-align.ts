import assert from 'node:assert/strict';
import { productKey, isCastingRecord } from '../lib/plan-align';
import { confirmToolChanges } from '../lib/preparation';

assert.equal(productKey('Test DN1000x1300 síkaljú szerelvényakna'), productKey('DN1000X1300 SÍKALJÚ szerelvényakna'));
assert.equal(productKey('TEST DN800X1850 OPTIKA TRADE ÁTEMELÕ AKNA'), productKey('DN800X1850 OPTIKA TRADE ÁTEMELŐ AKNA'));
const A = (arm: string, kind: string, phase?: string) => ({ date: '2026-11-23', arm, product: 'X', kind, qty: 1, scrap: 0, phase });
assert.equal(isCastingRecord(A('Ferry-2', 'Termék')), true, 'munkafázis nélkül a Termék típus');
assert.equal(isCastingRecord(A('Ferry-2', 'Termék', 'Dabas-Szerszám szerelés')), true);
assert.equal(isCastingRecord(A('Ferry-2', 'Szerszámcsere', 'Dabas-Szerszámcsere')), false);
assert.equal(isCastingRecord(A('Utómunka', 'Termék')), false, 'nem öntőkar');

// NormaX szerszámcsere → „Csere elvégezve”
const P = (id: string, arm: string, product: string, change = true, done = false) =>
  ({ id, date: '2026-11-30', arm, side: '1. oldal', product, mold: '', qty: 1, change, note: '', prep: 'Előkészítve', done }) as const;
const state = {
  plans: [
    P('a', 'Orex-2', 'DN800X1850 OPTIKA TRADE ÁTEMELŐ AKNA'),
    P('b', 'Orex-3', 'MGS-NYAKELEM'),
    P('c', 'Ferry-2', 'TEST 1m3 állóhengeres tartály', false),
  ],
} as never;
const rec = (arm: string, product: string, kind = 'Szerszámcsere') => ({ date: '2026-11-30', arm, product, kind, qty: 1, scrap: 0 });
const r = confirmToolChanges(state, [
  rec('Orex-2', 'TEST DN800X1850 OPTIKA TRADE ÁTEMELÕ AKNA'),
  rec('Orex-3', 'TEST MGS-DC3 MINI 580X580'),
  rec('Ferry-2', 'TEST 1M3 Állóhengeres tartály'),
  rec('Orex-3', 'MGS-NYAKELEM', 'Termék'),
]);
assert.equal(r.confirmed, 1, 'csak azonos nap, kar és termék; csak cserés tervtétel; csak Szerszámcsere sor');
assert.deepEqual(
  (r.state as { plans: { id: string; done: boolean }[] }).plans.map(p => [p.id, p.done]),
  [['a', true], ['b', false], ['c', false]],
);
assert.equal(confirmToolChanges(r.state, [rec('Orex-2', 'DN800X1850 OPTIKA TRADE ÁTEMELŐ AKNA')]).confirmed, 0, 'már jelölt');
console.log('PASS: product key, casting record, NormaX tool change confirmation');
