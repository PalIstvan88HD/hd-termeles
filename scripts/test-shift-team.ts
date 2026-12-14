import assert from 'node:assert/strict';
import { moveTeamShifts } from '../lib/shift-planning';
import { releaseKey as shiftsReleaseKey } from '../lib/releases';

const week = '2026-11-30',
  days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
let n = 0;
const S = (date: string, area: string, shift: string, row: number, name: string) => ({
  id: 's' + n++,
  date,
  shift,
  area,
  row,
  slot: row + 1 + '. hely',
  name,
  status: 'Beosztva',
  hours: 8,
  actual: null,
});
const shifts = days.flatMap(d => [
  S(d, 'Ferry', 'Délelőtt', 0, 'Bálint Roland'),
  S(d, 'Ferry', 'Délelőtt', 1, 'Rizmajer Richárd'),
  S(d, 'Orex', 'Délelőtt', 0, 'Czakó Benjámin'),
  S(d, 'Orex', 'Délelőtt', 1, 'Zelei Márk'),
  S(d, 'Ferry', 'Délután', 0, 'Majoros József'),
]);
const state: any = { shifts, shiftRows: {}, employees: [], plans: [] };
const team = ['Bálint Roland', 'Rizmajer Richárd'];

// egész hét, csere: a Ferry délelőttös páros az Orexre megy, az Orex páros a Ferryre
const r = moveTeamShifts(state, week, team, 'Ferry', 'Orex', days, true);
assert.equal(r.moved, 10);
assert.equal(r.swapped, 10);
const on = (d: string, area: string, shift = 'Délelőtt') =>
  r.state.shifts
    .filter((s: any) => s.date === d && s.area === area && s.shift === shift)
    .sort((a: any, b: any) => a.row - b.row)
    .map((s: any) => s.name);
for (const d of days) {
  assert.deepEqual(on(d, 'Orex'), team, d + ': a csapat az Orexen');
  assert.deepEqual(on(d, 'Ferry'), ['Czakó Benjámin', 'Zelei Márk'], d + ': a másik csapat a Ferryn');
  assert.deepEqual(on(d, 'Ferry', 'Délután'), ['Majoros József'], 'a délutáni műszak érintetlen');
}
const solo = moveTeamShifts(state, week, ['Bálint Roland'], 'Ferry', 'RisingSun', ['2026-12-01'], true);
assert.equal(
  solo.state.shifts.find((s: any) => s.date === '2026-12-01' && s.name === 'Bálint Roland')?.moved,
  true,
  'egyéni áthelyezés: sárga',
);
assert.ok(
  r.state.shifts.every((s: any) => !s.moved),
  'komplett csapat cseréje: nincs sárga áthelyezve jelölés',
);

// csak egy nap, csere nélkül: a csapat a RisingSun szabad helyeire kerül, máshol minden marad
const one = moveTeamShifts(state, week, team, 'Ferry', 'RisingSun', ['2026-12-02'], false);
assert.equal(one.moved, 2);
assert.deepEqual(
  one.state.shifts.filter((s: any) => s.date === '2026-12-02' && s.area === 'RisingSun').map((s: any) => s.row),
  [0, 1],
);
assert.equal(
  one.state.shifts.filter((s: any) => s.date === '2026-12-01' && s.area === 'Ferry').length,
  3,
  'más nap érintetlen',
);

// csere nélkül foglalt célgépre: a szabad (új) helyekre, ütközés nélkül
const noSwap = moveTeamShifts(state, week, team, 'Ferry', 'Orex', ['2026-11-30'], false);
assert.deepEqual(on.call(null, '2026-11-30', 'Orex').length, 2, 'az eredeti állapot nem módosult');
assert.deepEqual(
  noSwap.state.shifts
    .filter((s: any) => s.date === '2026-11-30' && s.area === 'Orex')
    .map((s: any) => s.row)
    .sort(),
  [0, 1, 2, 3],
);
assert.equal(noSwap.state.shiftRows?.['2026-11-30:Orex:Délelőtt'], 4, 'a helyszám bővül');
assert.throws(() => moveTeamShifts(state, week, team, 'Ferry', 'Ferry', days), /másik gépet/);
assert.throws(() => moveTeamShifts(state, week, ['Senki'], 'Ferry', 'Orex', days), /nincsenek/);
// kiadási ujjlenyomat: sorrendfüggetlen, minden tartalmi változást észrevesz
const key0 = shiftsReleaseKey(shifts as any);
assert.equal(shiftsReleaseKey([...shifts].reverse() as any), key0, 'a sorrend nem számít');
assert.notEqual(shiftsReleaseKey(r.state.shifts), key0, 'a csapatcsere módosításnak számít');
assert.notEqual(
  shiftsReleaseKey(shifts.map((s, i) => (i ? s : { ...s, status: 'Szabadság' })) as any),
  key0,
  'a szabadság módosításnak számít',
);
console.log(
  'PASS: team move: whole week swap between machines, one day to free slots, no-swap appends rows, other shift/days untouched.',
);
