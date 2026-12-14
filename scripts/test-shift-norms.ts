// Műszaknorma (délelőtt / délután): normaérték, a páros műszakja, havi normateljesítés, csapat-teljesítés.
import assert from 'node:assert/strict';
import { machineTeamNorm, normFulfilment, teamScores, teamShift, validateProductionTeams } from '../lib/production-teams';
import type { State } from '../lib/model';

const shift = (date: string, name: string, s: string, area: string, status = 'Beosztva') =>
  ({ id: date + name, date, name, shift: s, area, status, hours: 8 }) as unknown as State['shifts'][number];
const state = {
  plans: [],
  weeks: {},
  imports: [],
  products: [],
  employees: [],
  settings: { am: 8, pm: 8 },
  audit: [],
  shifts: [
    shift('2026-12-01', 'Kiss Anna', 'Délelőtt', 'Ferry'),
    shift('2026-12-01', 'Nagy Béla', 'Délelőtt', 'Ferry'),
    shift('2026-12-01', 'Tóth Csaba', 'Délután', 'Ferry'),
    shift('2026-12-01', 'Varga Dóra', 'Délután', 'Ferry'),
    shift('2026-12-02', 'Kiss Anna', 'Délelőtt', 'Ferry'),
    shift('2026-12-02', 'Tóth Csaba', 'Délután', 'Ferry', 'Szabadság'),
  ],
  machineTeamNorms: [
    { from: '2026-11-24', values: { Ferry: 7, Orex: 7, RisingSun: 3 } },
    { from: '2026-12-01', values: { Ferry: 10, Orex: 8, RisingSun: 3 }, pm: { Ferry: 8, Orex: 8, RisingSun: 3 } },
  ],
  productionTeams: [
    { id: 'a', teamId: 'a', name: 'DE', machine: 'Ferry', members: ['Kiss Anna', 'Nagy Béla'], from: '2026-11-01', to: null, targetLoads: null },
    { id: 'b', teamId: 'b', name: 'DU', machine: 'Ferry', members: ['Tóth Csaba', 'Varga Dóra'], from: '2026-11-01', to: null, targetLoads: null },
  ],
} as unknown as State;

// normaérték: régi beállításnál DE = DU, újnál külön
assert.equal(machineTeamNorm(state, '2026-11-25', 'Ferry', 'Délután'), 7);
assert.equal(machineTeamNorm(state, '2026-12-01', 'Ferry', 'Délelőtt'), 10);
assert.equal(machineTeamNorm(state, '2026-12-01', 'Ferry', 'Délután'), 8);
assert.equal(machineTeamNorm(state, '2026-11-01', 'Ferry'), null);
validateProductionTeams(state);
assert.throws(() =>
  validateProductionTeams({ ...state, machineTeamNorms: [{ from: '2026-12-01', values: { Ferry: 1, Orex: 1, RisingSun: 1 }, pm: { Ferry: -1, Orex: 1, RisingSun: 1 } }] }),
);

// a páros műszakja a beosztásból
assert.equal(teamShift(state, { members: ['Varga Dóra', 'Tóth Csaba'] }, '2026-12-01'), 'Délután');
assert.equal(teamShift(state, { members: ['Kiss Anna'] }, '2026-12-01'), 'Délelőtt');
assert.equal(teamShift(state, { members: ['Senki Sem'] }, '2026-12-01'), 'Délelőtt', 'nincs beosztva: délelőtt');

// havi normateljesítés: 12-01 két műszak (10 + 8), 12-02 csak délelőtt (a délutáni szabadságon), 11-01 nincs norma
const load = (date: string, arm: string, qty: number) => ({ date, arm, kind: 'Kemencébe küldés', qty });
const f = normFulfilment(state, [
  load('2026-12-01', 'Ferry-1', 9),
  load('2026-12-01', 'Ferry-2', 7),
  load('2026-12-02', 'Ferry-1', 11),
  load('2026-11-01', 'Ferry-1', 50),
  { date: '2026-12-01', arm: 'Ferry-1', kind: 'Termék', qty: 99 },
]);
assert.deepEqual(f, { loads: 27, expected: 28, diff: -1, percent: (27 / 28) * 100, days: 2, skipped: 1 });
assert.equal(normFulfilment(state, [load('2026-12-01', 'Ferry-1', 9)], 'Orex').expected, 0, 'gépszűrő');

// csapat-teljesítés: a délutáni páros a délutáni normához (8) mér
const rows = [
  { date: '2026-12-01', employee: 'Tóth Csaba', arm: 'Ferry-1', kind: 'Kemencébe küldés', qty: 4 },
  { date: '2026-12-01', employee: 'Varga Dóra', arm: 'Ferry-1', kind: 'Kemencébe küldés', qty: 4 },
  { date: '2026-12-01', employee: 'Kiss Anna', arm: 'Ferry-2', kind: 'Kemencébe küldés', qty: 10 },
];
const { teams } = teamScores(state, rows, '2026-12-01', '2026-12-01');
const du = teams.find(t => t.id === 'b')!,
  de = teams.find(t => t.id === 'a')!;
assert.equal(du.expected, 8);
assert.deepEqual(du.shifts, ['Délután']);
assert.equal(de.expected, 10);
assert.equal(de.percent, 100);
console.log('shift norms ok');
