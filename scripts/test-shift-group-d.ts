// @ts-nocheck -- D műszak és az azonos munkakörűek függőleges elrendezése.
import assert from 'node:assert/strict';
import { employeeKey } from '../lib/employees';
import {
  setEmployeeProfile,
  employeeShiftGroup,
  profileForRole,
  profileForShiftCount,
  profileForGroup,
} from '../lib/employee-profiles';
import { groupShift, moveEmployeeGroup } from '../lib/shift-groups';
import { organizationTree, layoutOrganization } from '../lib/organization';

let state = {
  plans: [],
  shifts: [],
  imports: [],
  products: [],
  employees: [
    'Tulaj Donos',
    'Termelés Vezető',
    'Műszak Vezető',
    'Raktár Egy',
    'Raktár Kettő',
    'Raktár Három',
    'Gép Kezelő',
  ],
  settings: { am: 8, pm: 8 },
  audit: [],
  weeks: {},
};
const set = (name, role, managerRole, shiftCount = 1, shiftGroup) =>
  (state = setEmployeeProfile(state, name, {
    role,
    shiftCount,
    managerRole,
    ...(shiftGroup !== undefined ? { shiftGroup } : {}),
  }));
set('Tulaj Donos', 'Tulajdonos', '');
set('Termelés Vezető', 'Termelésvezető', 'Tulajdonos');
set('Műszak Vezető', 'Műszakvezető', 'Termelésvezető');
set('Gép Kezelő', 'Gépkezelő', 'Műszakvezető', 2);
for (const n of ['Raktár Egy', 'Raktár Kettő', 'Raktár Három']) set(n, 'Raktáros', 'Termelésvezető', 2);

// D: munkakör marad, egy műszak, mindig délelőtt
state = moveEmployeeGroup(state, 'Raktár Egy', 'D');
let p = state.employeeProfiles[employeeKey('Raktár Egy')];
assert.equal(p.role, 'Raktáros');
assert.equal(p.shiftCount, 1);
assert.equal(employeeShiftGroup(p), 'D');
assert.equal(groupShift(state, 'D', '2026-11-23'), 'Délelőtt');
assert.equal(groupShift(state, 'D', '2026-11-30'), 'Délelőtt');

// Munkakörváltás nem törli a D-t, bármire állítjuk
for (const role of ['Karbantartó', 'Utómunkás', 'Gépkezelő', 'Egyéb']) {
  const draft = profileForRole(p, role);
  assert.equal(draft.role, role);
  assert.equal(employeeShiftGroup(draft), 'D', role);
  state = setEmployeeProfile(state, 'Raktár Egy', draft);
  assert.equal(employeeShiftGroup(state.employeeProfiles[employeeKey('Raktár Egy')]), 'D');
}
state = setEmployeeProfile(
  state,
  'Raktár Egy',
  profileForRole(state.employeeProfiles[employeeKey('Raktár Egy')], 'Raktáros'),
);

// A C-be helyezés sem írja át a munkakört (pl. utómunkás a C műszakban)
const c = profileForGroup({ role: 'Utómunkás', shiftCount: 2 }, 'C');
assert.equal(c.role, 'Utómunkás');
assert.equal(c.shiftCount, 1);
assert.equal(employeeShiftGroup(c), 'C');
// munkakörváltáskor a C megmarad
assert.equal(employeeShiftGroup(profileForRole(c, 'Raktáros')), 'C');
assert.equal(employeeShiftGroup(profileForRole({ role: 'Gépkezelő', shiftCount: 1 }, 'Utómunkás')), 'C');
state = moveEmployeeGroup(state, 'Raktár Három', 'C');
assert.equal(state.employeeProfiles[employeeKey('Raktár Három')].role, 'Raktáros');
assert.equal(employeeShiftGroup(state.employeeProfiles[employeeKey('Raktár Három')]), 'C');
state = setEmployeeProfile(
  state,
  'Raktár Három',
  profileForRole(state.employeeProfiles[employeeKey('Raktár Három')], 'Utómunkás'),
);
assert.equal(employeeShiftGroup(state.employeeProfiles[employeeKey('Raktár Három')]), 'C');
state = moveEmployeeGroup(state, 'Raktár Három', '');
state = setEmployeeProfile(state, 'Raktár Három', {
  ...state.employeeProfiles[employeeKey('Raktár Három')],
  role: 'Raktáros',
  shiftCount: 2,
  shiftGroup: '',
});
const d = profileForGroup({ role: 'Raktáros', shiftCount: 2 }, 'D');
assert.equal(d.role, 'Raktáros');
assert.equal(d.shiftCount, 1);

// Kétműszakosra állítva a D megszűnik; D nem menthető kétműszakkal
assert.equal(employeeShiftGroup(profileForShiftCount(d, 2)), '');
assert.throws(
  () =>
    setEmployeeProfile(state, 'Raktár Kettő', {
      role: 'Raktáros',
      shiftCount: 2,
      managerRole: 'Termelésvezető',
      shiftGroup: 'D',
    }),
  /D műszak/,
);
// Egyműszakos D-s mentésnél a D nem normalizálódik el
state = setEmployeeProfile(state, 'Raktár Kettő', {
  role: 'Raktáros',
  shiftCount: 1,
  managerRole: 'Termelésvezető',
  shiftGroup: 'D',
});
assert.equal(state.employeeProfiles[employeeKey('Raktár Kettő')].shiftGroup, 'D');

// Kivétel D-ből: munkakör marad
state = moveEmployeeGroup(state, 'Raktár Kettő', '');
assert.equal(state.employeeProfiles[employeeKey('Raktár Kettő')].role, 'Raktáros');
assert.equal(employeeShiftGroup(state.employeeProfiles[employeeKey('Raktár Kettő')]), '');

// Szervezeti fa: D műszak saját csoportként jelenik meg
let tree = organizationTree(state);
const lead = tree.roots[0].children.find(n => n.role === 'Termelésvezető');
assert.ok(lead.children.some(n => n.key.startsWith('group:') && n.shiftGroup === 'D'));

// Az azonos munkakörűek (levélelemek) egymás alatt, egy oszlopban
state = setEmployeeProfile(state, 'Raktár Egy', {
  ...state.employeeProfiles[employeeKey('Raktár Egy')],
  shiftGroup: '',
  shiftCount: 2,
});
tree = organizationTree(state);
const layout = layoutOrganization(tree.roots);
const boxes = ['Raktár Egy', 'Raktár Kettő', 'Raktár Három'].map(n => layout.boxes.find(b => b.name === n));
assert.ok(boxes.every(Boolean));
assert.equal(new Set(boxes.map(b => b.x)).size, 1, 'azonos x: egymás alatt');
assert.equal(new Set(boxes.map(b => b.y)).size, 3, 'különböző y');
for (const b of layout.boxes) {
  assert.ok(b.x >= 0 && b.y >= 0 && b.x + 260 <= layout.width + 0.01 && b.y + 88 <= layout.height + 0.01, b.name);
}
// nincs átfedés
for (const a of layout.boxes)
  for (const b of layout.boxes)
    if (a !== b)
      assert.ok(a.x + 260 <= b.x || b.x + 260 <= a.x || a.y + 88 <= b.y || b.y + 88 <= a.y, a.name + '/' + b.name);
// Vezetők D műszakban: az A/B/C-s beosztottak akkor is az egyetlen vezetőhöz kerülnek (nincs „pontosítandó” ág)
for (const n of ['Tulaj Donos', 'Termelés Vezető', 'Műszak Vezető']) state = moveEmployeeGroup(state, n, 'D');
state = moveEmployeeGroup(state, 'Gép Kezelő', 'A');
tree = organizationTree(state);
assert.equal(tree.roots.length, 1);
const all = [];
const walk = n => {
  all.push(n);
  n.children.forEach(walk);
};
walk(tree.roots[0]);
assert.ok(!all.some(n => n.name === 'Vezetői ág pontosítandó'), 'nincs pontosítandó ág');
const leader = all.find(n => n.name === 'Műszak Vezető');
assert.ok(leader.children.some(g => g.shiftGroup === 'A' && g.children.some(c => c.name === 'Gép Kezelő')));
console.log('shift-group-d: OK');
