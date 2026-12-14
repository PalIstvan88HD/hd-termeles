import assert from 'node:assert/strict';
import type { CatalogItem } from '../lib/catalog';
import {
  addLocations,
  addWarehouse,
  codeRange,
  shelfCodes,
  emptyStorage,
  importPlacements,
  moveTool,
  occupancy,
  placementLabel,
  placementOf,
  removeLocation,
  removeWarehouse,
  storageSummary,
  updateLocation,
  validateToolStorage,
  saveItem,
  removeItem,
  setAssembly,
  assemblyStatus,
  partOf,
  stockTools,
} from '../lib/tool-storage';
import { saveTeamVersion, deleteTeamVersion } from '../lib/production-teams';
import type { State } from '../lib/model';

const tool = (id: string, sku: string): CatalogItem => ({
  id,
  kind: 'tool',
  sku,
  name: 'Szerszám ' + sku,
  toolIds: [],
  note: '',
  attachments: [],
});
const tools: CatalogItem[] = [tool('t1', 'SZ-001'), tool('t2', 'SZ-002'), tool('t3', 'SZ-003')];
const at = '2026-11-23T08:00:00.000Z';

// Raktár és tárhelyek
let s = addWarehouse(emptyStorage(), '  Főraktár ');
assert.equal(s.warehouses[0].name, 'Főraktár');
assert.throws(() => addWarehouse(s, 'foraktar'), /már van/);
const wh = s.warehouses[0].id;
assert.deepEqual(codeRange('A-', 1, 3, 2), ['A-01', 'A-02', 'A-03']);
assert.deepEqual(codeRange('', 9, 10, 2), ['09', '10']);
assert.throws(() => codeRange('A', 5, 1), /Hibás/);
assert.deepEqual(shelfCodes('2', 'a', 1, 2, 1, 2), ['2A-01-01', '2A-01-02', '2A-02-01', '2A-02-02']);
assert.throws(() => shelfCodes('', '', 1, 1, 1, 1), /csarnok/);
assert.throws(() => shelfCodes('2', 'A', 1, 30, 1, 20), /500/);
let r = addLocations(s, wh, codeRange('A-', 1, 3, 2), 1);
assert.equal(r.added, 3);
s = r.storage;
r = addLocations(s, wh, ['A-02', 'A-04'], 1);
assert.equal(r.added, 1);
assert.deepEqual(r.skipped, ['A-02']);
s = r.storage;
const [a1, a2] = s.locations;

// Betárolás, kapacitás, áthelyezés
let m = moveTool(s, tools, 't1', { status: 'stored', locationId: a1.id }, at);
assert.ok(m.changed);
assert.equal(m.from, 'Nincs helye');
assert.equal(m.to, 'Főraktár · A-01');
s = m.storage;
assert.throws(() => moveTool(s, tools, 't2', { status: 'stored', locationId: a1.id }, at), /megtelt/);
// Ugyanoda mozgatás nem naplóz
assert.equal(moveTool(s, tools, 't1', { status: 'stored', locationId: a1.id }, at).changed, false);
s = moveTool(s, tools, 't1', { status: 'machine', arm: 'Ferry-2' }, at).storage;
assert.equal(placementLabel(s, placementOf(s, 't1')), 'Gépen · Ferry-2');
assert.equal(occupancy(s).get(a1.id), undefined);
s = moveTool(s, tools, 't2', { status: 'stored', locationId: a1.id }, at).storage;
s = moveTool(s, tools, 't3', { status: 'repair', note: 'Javító Kft.' }, at).storage;
assert.equal(s.moves.length, 4);
assert.equal(s.moves.at(-1)!.to, 'Javításon · Javító Kft.');
// Hely törlése
s = moveTool(s, tools, 't3', { status: 'none' }, at).storage;
assert.equal(placementOf(s, 't3'), undefined);
assert.throws(() => moveTool(s, tools, 'nincs', { status: 'out' }, at), /Ismeretlen/);

// Összesítő
const sum = storageSummary(s, tools);
assert.equal(sum.tools, 3);
assert.equal(sum.stored, 1);
assert.equal(sum.machine, 1);
assert.equal(sum.none, 1);
assert.equal(sum.locations, 4);
assert.equal(sum.usedLocations, 1);
assert.equal(sum.freeSlots, 3);

// Tárhely módosítás / törlés védelme
assert.throws(() => removeLocation(s, a1.id), /szerszám van/);
assert.throws(() => updateLocation(s, a2.id, { code: 'A-01' }), /már van/);
s = updateLocation(s, a2.id, { capacity: null, note: 'felső polc' });
assert.equal(s.locations.find(l => l.id === a2.id)!.capacity, null);
assert.equal(storageSummary(s, tools).freeSlots, null);
assert.throws(() => removeWarehouse(s, wh), /még van szerszám/);
s = removeLocation(s, a2.id);
assert.equal(s.locations.length, 3);

// Excel-import: új raktár és tárhely létrejön
const imp = importPlacements(
  [
    ['Szerszám', 'Raktár', 'Tárhely', 'Megjegyzés'],
    ['SZ-003', 'Külső raktár', 'K-1', 'raklapon'],
    ['SZ-002', 'Főraktár', 'A-03', ''],
    [null, null, null, null],
  ],
  s,
  tools,
  at,
);
assert.deepEqual(imp.errors, []);
assert.equal(imp.moved, 2);
assert.equal(imp.newWarehouses, 1);
assert.equal(imp.newLocations, 1);
assert.equal(placementLabel(imp.storage, placementOf(imp.storage, 't3')), 'Külső raktár · K-1');
const bad = importPlacements(
  [
    ['Szerszám', 'Raktár', 'Tárhely'],
    ['XX', 'Főraktár', 'A-01'],
    ['SZ-001', '', 'A-01'],
  ],
  s,
  tools,
  at,
);
assert.equal(bad.errors.length, 2);
assert.throws(() => importPlacements([['Név', 'Raktár']], s, tools, at), /Kötelező/);

// Szerveroldali ellenőrzés
validateToolStorage(imp.storage, tools);
assert.throws(() => validateToolStorage(imp.storage, tools.slice(0, 1)), /ismeretlen szerszám/);
const over = {
  ...imp.storage,
  placements: [...imp.storage.placements, { toolId: 't1', status: 'stored' as const, locationId: a1.id, since: at }],
};
assert.throws(() => validateToolStorage(over, tools), /csak egy helye|túltelt/);
validateToolStorage(undefined, tools);

// Formaszerszám és kézi szerszám: saját nyilvántartás, tárhelyre tehető, összeállítás öntőszerszámhoz
let k = saveItem(imp.storage, { id: 'f1', category: 'form', sku: 'F-1', name: 'Alsó félforma', serialNumber: 'S1' });
k = saveItem(k, { id: 'f2', category: 'form', sku: 'F-2', name: 'Felső félforma' });
k = saveItem(k, { id: 'h1', category: 'hand', sku: 'K-1', name: 'Csavarkulcs' });
assert.throws(() => saveItem(k, { id: 'f3', category: 'form', sku: 'f-1', name: 'Másik' }), /már van/);
assert.throws(() => saveItem(k, { id: 'f4', category: 'form', sku: '', name: 'X' }), /kötelező/);
const all = stockTools(tools, k);
assert.equal(all.length, 6);
assert.deepEqual(
  all.map(t => t.category),
  ['cast', 'cast', 'cast', 'form', 'form', 'hand'],
);
k = moveTool(k, all, 'f1', { status: 'stored', locationId: a1.id }, at).storage;
k = moveTool(k, all, 'h1', { status: 'out', note: 'Karbantartás' }, at).storage;
// egy darab több öntőszerszámhoz is tartozhat; kézi szerszám nem lehet összeállítás része
k = setAssembly(k, 't1', ['f1', 'f2', 'h1']);
k = setAssembly(k, 't2', ['f1']);
assert.deepEqual(k.assemblies, { t1: ['f1', 'f2'], t2: ['f1'] });
assert.deepEqual(partOf(k, 'f1'), ['t1', 't2']);
let st = assemblyStatus(k, 't1');
assert.equal(st.ready, false);
assert.equal(st.available, 1);
k = moveTool(k, all, 'f2', { status: 'machine', arm: 'Ferry-1' }, at).storage;
st = assemblyStatus(k, 't1');
assert.equal(st.ready, true);
validateToolStorage(k, tools);
assert.throws(() => validateToolStorage({ ...k, assemblies: { t1: ['h1'] } }, tools), /összeállítás/);
// törléskor a helye és az összeállításokban betöltött szerepe is megszűnik
k = removeItem(k, 'f1');
assert.equal(placementOf(k, 'f1'), undefined);
assert.deepEqual(k.assemblies, { t1: ['f2'], t2: [] });
validateToolStorage(k, tools);

// Csapatok: új csapat mentésekor a közös tagú régi csapat lezárul; később indulót töröl
const base = {
  plans: [],
  shifts: [],
  imports: [],
  products: [],
  employees: [],
  settings: { am: 8, pm: 8 },
  audit: [],
  weeks: {},
} as unknown as State;
const team = (id: string, members: string[], from: string) => ({
  id,
  teamId: id,
  name: members.join(' + '),
  machine: 'Ferry' as const,
  members,
  from,
  to: null,
  targetLoads: null,
});
let s1 = saveTeamVersion(base, team('a', ['Kiss Péter', 'Nagy Ödön'], '2026-11-01'));
s1 = saveTeamVersion(s1, team('b', ['Kiss Péter', 'Tóth Ádám'], '2026-11-20'));
assert.equal(s1.productionTeams!.find(t => t.id === 'a')!.to, '2026-11-19');
assert.throws(() => saveTeamVersion(s1, team('c', ['Tóth Ádám', 'Szabó Éva'], '2026-11-10')), /egy napon/);
// azonos kezdőnapon újra felvett csapat lecseréli a régit
s1 = saveTeamVersion(s1, team('c', ['Tóth Ádám', 'Szabó Éva'], '2026-11-20'));
assert.equal(
  s1.productionTeams!.some(t => t.id === 'b'),
  false,
  'az azonos napon induló, közös tagú csapat lecserélődik',
);
s1 = deleteTeamVersion(s1, 'c');
assert.equal(s1.productionTeams!.length, 1);
assert.throws(
  () => deleteTeamVersion({ ...s1, teamMaterials: [{ id: 'm', date: '2026-11-02', assignmentId: 'a', kg: 5 }] }, 'a'),
  /zárd le/,
);

// tárhely-matrica: a vonalkód visszaolvasható, tárhelyenként 2 matrica (vonalkód + név), 90 × 25 mm
import { decodeCode128Runs, encodeCode128 } from '../lib/barcode';
import { labelsHtml } from '../app/location-labels';
for (const c of ['2A-01-01', 'A-10']) assert.equal(decodeCode128Runs(encodeCode128(c)), c);
assert.equal(labelsHtml(['2A-01-01'], true).match(/class="l"/g)?.length, 2);
assert.equal(labelsHtml(['2A-01-01', 'A-10'], false).match(/class="l"/g)?.length, 2);
assert.ok(labelsHtml(['x'], true).includes('size: 90mm 25mm'));

console.log('tool-storage: minden teszt sikeres');