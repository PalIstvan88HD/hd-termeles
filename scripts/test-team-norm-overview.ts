// Áttekintés csapatteljesítmény-kártya: havi és napi lemaradás csak ismert normájú csapatokból, sorrend a legnagyobb lemaradás szerint.
import assert from 'node:assert/strict';
import { normSummary } from '../app/team-norm-overview';
const team = (id: string, loads: number, expected: number | null, days = 1) =>
  ({ id, name: id, machine: 'Ferry', members: [], loads, products: 0, changes: 0, arms: [], days, expected, percent: expected ? (loads / expected) * 100 : null, kg: null, defects: 0, hasData: days > 0 });
const s = normSummary({
  monthly: { teams: [team('A', 90, 100, 5), team('B', 120, 100, 5), team('C', 50, null, 3), team('D', 0, 40, 0)], unassignedLoads: 0, unassignedProducts: 0 },
  daily: { teams: [team('A', 18, 20), team('B', 22, 20), team('C', 10, null)], unassignedLoads: 0, unassignedProducts: 0 },
});
assert.deepEqual(s.month, { loads: 210, expected: 200, diff: 10, percent: 105 }); // C norma nélkül, D nem termelt: kimarad
assert.deepEqual(s.day, { loads: 40, expected: 40, diff: 0, percent: 100 });
assert.deepEqual(s.rows.map(r => r.id), ['A', 'C', 'B']); // A: −10 elöl, C: ismeretlen (0), B: +20; D nem termelt
assert.equal(normSummary({ monthly: { teams: [], unassignedLoads: 0, unassignedProducts: 0 }, daily: { teams: [], unassignedLoads: 0, unassignedProducts: 0 } }).month.percent, null);
console.log('PASS: team norm overview totals and order.');
