// @ts-nocheck -- Integration fixtures intentionally use minimal workspace records.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  productionMachines,
  teamScores,
  saveTeamVersion,
  validateProductionTeams,
  defaultTvSettings,
} from '../lib/production-teams';
import { buildTeamReport } from '../lib/team-report';
import { screensFor } from '../lib/tv-screens';
import { performanceSlides } from '../app/tv/performance-slides';
import WorkforceCards from '../app/workforce-cards';
import { PUT, GET } from '../app/api/state/route';
import { GET as exportGET } from '../app/api/reports/sales/export/route';
import * as XLSX from 'xlsx';
import { database } from './testing/release-env';
const empty = {
  plans: [],
  shifts: [],
  imports: [],
  products: [],
  employees: ['Bálint Roland', 'Rizmajer Richárd', 'Új Kolléga', 'Kilépett Kolléga'],
  inactiveEmployees: ['kilépett kolléga'],
  settings: { am: 8, pm: 8 },
  audit: [],
  weeks: {},
  employeeProfiles: {
    'bálint roland': { role: 'Gépkezelő', shiftCount: 2 },
    'rizmajer richárd': { role: 'Gépkezelő', shiftCount: 2 },
    'új kolléga': { role: 'Raktáros', shiftCount: 1 },
  },
};
const t = {
  id: 'old',
  teamId: 'ferry-a',
  name: 'Ferry páros',
  machine: 'Ferry',
  members: ['Bálint Roland', 'Rizmajer Richárd'],
  from: '2024-01-01',
  to: null,
  targetLoads: 10,
};
let state = saveTeamVersion(empty, t);
state = saveTeamVersion(state, { ...t, id: 'new', members: ['Bálint Roland', 'Új Kolléga'], from: '2026-11-18' });
assert.equal(state.productionTeams[0].to, '2026-11-17');
assert.throws(
  () => saveTeamVersion(state, { ...t, id: 'bad', teamId: 'other', members: ['Bálint Roland', 'X'] }),
  /egy napon/,
);
assert.throws(() => saveTeamVersion(state, { ...t, id: 'same-day', from: '2026-11-18' }), /kezdőnapja/);
const r = (date, employee, kind, qty, arm = 'Ferry-1') => ({ date, employee, kind, qty, arm });
const rows = [
  r('2026-11-17', 'Bálint Roland', 'Kemencébe küldés', 12),
  r('2026-11-17', 'Bálint Roland', 'Termék', 30),
  r('2026-11-18', 'Bálint Roland', 'Kemencébe küldés', 5),
  r('2026-11-18', 'Új Kolléga', 'Kemencébe küldés', 6),
  r('2026-11-18', 'Bálint Roland', 'Termék', 40),
  r('2026-11-18', 'Nincs csapat', 'Termék', 4),
  r('2026-11-18', '', 'Kemencébe küldés', 2),
];
const scores = teamScores(state, rows, '2026-11-17', '2026-11-18');
assert.equal(scores.teams.find(t => t.id === 'old').loads, 12);
assert.equal(scores.teams.find(t => t.id === 'old').percent, 120);
assert.equal(
  scores.teams.find(t => t.id === 'new').loads,
  11,
  'Two login names aggregate raw records once, not once per member',
);
assert.equal(scores.teams.find(t => t.id === 'new').products, 40);
assert.equal(scores.unassignedProducts, 4);
assert.equal(scores.unassignedLoads, 2);
assert.equal(scores.teams.reduce((n, t) => n + t.loads, 0) + scores.unassignedLoads, 25);
assert.equal(scores.teams.find(t => t.id === 'new').kg, null);
state = {
  ...state,
  teamMaterials: [{ id: 'kg', date: '2026-11-18', assignmentId: 'new', kg: 123 }],
  qualityEntries: [
    {
      id: 'q',
      date: '2026-11-18',
      assignmentId: 'new',
      product: 'Tartály',
      defect: 'Falvastagság eltérés',
      qty: 2,
      at: '2026-11-18T10:00:00Z',
    },
  ],
};
validateProductionTeams(state);
const withKg = teamScores(state, rows, '2026-11-18', '2026-11-18').teams.find(t => t.id === 'new');
assert.equal(withKg.kg, 123);
assert.equal(withKg.defects, 2);
assert.throws(
  () => validateProductionTeams({ ...state, qualityEntries: [{ ...state.qualityEntries[0], date: '2026-11-17' }] }),
  /napjára/,
);
const noNorm = {
  ...state,
  productionTeams: state.productionTeams.map(t => ({ ...t, targetLoads: null })),
  employeeTargets: [
    { date: '2026-11-18', employee: 'Bálint Roland', machine: 'Ferry', expected: 10 },
    { date: '2026-11-18', employee: 'Új Kolléga', machine: 'Ferry', expected: 10 },
  ],
};
assert.equal(
  teamScores(noNorm, rows, '2026-11-18', '2026-11-18').teams.find(t => t.id === 'new').expected,
  10,
  'Shared target is not doubled for two members',
);
assert.equal(
  teamScores({ ...noNorm, employeeTargets: [] }, rows, '2026-11-18', '2026-11-18').teams.find(t => t.id === 'new')
    .percent,
  null,
);
const actuals = rows.map(r => ({ ...r, product: 'Teszt', scrap: 0 })),
  base = rows.map(r => [r.date, r.employee, r.arm, r.kind, r.qty]);
const report = buildTeamReport(state, actuals, base, [], '2026-11-18');
assert.equal(report.leader.id, 'old');
assert.equal(report.daily.teams.find(t => t.id === 'new').loads, 11);
assert.equal(report.quality[0].team, 'Ferry páros');
assert.deepEqual(
  report.machines.map(m => m.machine),
  productionMachines,
);
assert.equal(report.machines[0].loads, 13);
const plans = Array.from({ length: 8 }, (_, i) => ({
  id: 'p' + i,
  date: '2026-11-18',
  arm: 'Ferry-' + ((i % 5) + 1),
  row: Math.floor(i / 5),
  product: 'Long product '.repeat(25),
  mold: 'Mold',
  qty: 7,
  side: '1',
  note: '',
  change: false,
}));
const snapshot = {
  kind: 'plan',
  week: '2026-11-16',
  version: 1,
  createdAt: '2026-11-18',
  plans,
  shifts: [],
  plannerRows: {},
};
const screens = screensFor([{ id: 'release', snapshot }], 'both');
// egy gép = egy dia (legfeljebb 8 sor); üres gép (egész héten nincs terve) nem kap diát
assert.deepEqual(
  screens.map(s => s.title + ' ' + s.page + '/' + s.pages),
  ['Ferry 1/1'],
  'a 8 sor (Ferry-1..3 két-két hely, Ferry-4..5) egy diára fér',
);
assert.deepEqual(
  screensFor([{ id: 'r', snapshot }], 'both', 'current', 6).map(s => s.page + '/' + s.pages),
  ['1/2', '2/2'],
  '8 sor felett lapoz',
);
const sh = (id, shift, area, row, name, status = 'Beosztva') => ({
  id,
  date: '2026-11-18',
  shift,
  area,
  row,
  slot: row + 1 + '. hely',
  name,
  status,
  hours: 8,
  actual: null,
});
const shiftScreens = screensFor(
  [
    {
      id: 's',
      snapshot: {
        ...snapshot,
        kind: 'shifts',
        plans: [],
        shifts: [
          sh('a', 'Délelőtt', 'Ferry', 0, 'Bálint Roland'),
          sh('b', 'Délután', 'Ferry', 0, 'Rizmajer Richárd', 'Szabadság'),
          sh('c', 'Délelőtt', 'Orex', 0, 'Új Kolléga'),
        ],
      },
    },
  ],
  'both',
);
assert.equal(shiftScreens.length, 2, 'műszakbeosztás: gépenként egy dia');
assert.deepEqual(
  shiftScreens[0].rows.map(r => r.label),
  ['Délelőtt', 'Délután'],
  'DE és DU egy dián',
);
assert.ok(shiftScreens[0].rows[1].cells.flat()[0].leave);
assert.equal(screens.flatMap(s => s.rows.flatMap(r => r.cells.flat())).length, 8, 'No plans dropped or repeated');
assert.ok(screens.flatMap(s => s.rows.flatMap(r => r.cells.flat())).every(c => c.title === plans[0].product));
assert.equal(screens[0].rows[0].label, 'Ferry-1', 'egy kar szerszámhelyei együtt');
assert.equal(screens[0].rows[1].sub, '2. szerszámhely');
const next = screensFor([{ id: 'release', snapshot }], 'both', 'next');
assert.ok(
  next.every(s => s.week === 'next'),
  'a jövő heti kiadott terv külön jelölve',
);
assert.deepEqual(
  performanceSlides(report, defaultTvSettings).map(s => s.kind),
  ['machines', 'teams', 'team-year', 'norms', 'monthly', 'monthly-podium', 'quality'],
  'TV-diák: napi gépenként, csapatok gépenként, éves, norma, havi 1., 2–3. hely, minőség',
);
assert.equal(
  performanceSlides(report, {
    ...defaultTvSettings,
    machines: false,
    teams: false,
    norms: false,
    monthly: false,
    quality: false,
  }).length,
  0,
);
const html = renderToStaticMarkup(React.createElement(WorkforceCards, { data: state }));
assert.ok(html.includes('aktív kolléga'));
assert.match(html, /<strong>3<\/strong>/);
assert.ok(!html.includes('Kilépett Kolléga'));
assert.ok(html.includes('Gépkezelő'));
assert.ok(html.includes('Raktáros'));
globalThis.testAuthorized = true;
database
  .prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)')
  .run('rotatech', JSON.stringify(empty), 42);
const request = (s, revision) =>
  new Request('https://test/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: s, revision, message: 'Csapatok és TV mentve' }),
  });
let res = await PUT(request({ ...state, tvSettings: defaultTvSettings }, 42));
assert.equal(res.status, 200);
let saved = await res.json();
const oldClient = structuredClone(saved.state);
delete oldClient.productionTeams;
delete oldClient.teamMaterials;
delete oldClient.qualityEntries;
delete oldClient.tvSettings;
res = await PUT(request(oldClient, saved.revision));
assert.equal(res.status, 200);
saved = await res.json();
assert.equal(saved.state.productionTeams.length, 2);
assert.equal(saved.state.qualityEntries[0].qty, 2);
assert.equal(saved.state.teamMaterials[0].kg, 123);
assert.deepEqual(saved.state.tvSettings, defaultTvSettings);
const bad = structuredClone(saved.state);
bad.productionTeams.push({ ...t, id: 'bad', teamId: 'bad' });
assert.equal((await PUT(request(bad, saved.revision))).status, 400);
assert.equal((await (await GET()).json()).revision, saved.revision);
const before = database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech');
res = await exportGET(
  new Request('https://test/api/reports/sales/export?from=2024-01-01&to=2026-11-17&until=2026-12-31'),
);
assert.equal(res.status, 200);
assert.match(res.headers.get('Content-Disposition'), /attachment; filename=.*xlsx/);
assert.match(res.headers.get('Content-Type'), /spreadsheetml/);
const bytes = await res.arrayBuffer();
assert.ok(bytes.byteLength > 5000);
const book = XLSX.read(bytes, { type: 'array' });
assert.deepEqual(book.SheetNames, ['Útmutató', 'Rendelt termékek', 'Gyártási részletek', 'Marketing visszajelzés']);
assert.deepEqual(
  database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech'),
  before,
  'Download must not modify workspace',
);
globalThis.testAuthorized = false;
assert.equal((await exportGET(new Request('https://test/api/reports/sales/export'))).status, 401);
console.log(
  'PASS: dated pair changes, overlap prevention, shared login attribution exactly once, shared norm, measured materials, quality team/date integrity, persisted old-client protection, three machine slides and checkbox filtering, workforce cards and authenticated read-only real XLSX download.',
);

globalThis.testAuthorized = true;
const { GET: tvGET } = await import('../app/api/tv/route');
const tv = await tvGET(new Request('https://test/api/tv?week=2026-11-16'));
assert.equal(tv.status, 200);
const body = await tv.json();
assert.deepEqual(body.settings, defaultTvSettings);
assert.ok(body.report.date);
assert.ok(body.report.qualityTo);
assert.ok(Array.isArray(body.snapshots));
globalThis.testAuthorized = false;
assert.equal((await tvGET(new Request('https://test/api/tv?week=2026-11-16'))).status, 401);
const lagging = buildTeamReport(state, actuals, base, [], '2026-11-17', '2026-11-18');
assert.equal(lagging.date, '2026-11-17');
assert.equal(
  lagging.quality.length,
  1,
  'Current quality entries display even when the production import is one day behind',
);
console.log(
  'PASS: authenticated TV endpoint returns configured slides/report; current quality updates independently of delayed production imports.',
);
