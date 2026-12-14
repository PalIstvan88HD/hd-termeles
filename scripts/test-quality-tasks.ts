// @ts-nocheck -- minőségügyi feladatlista és szerszámcsere első darab: lib + PDA API memóriabeli adatbázison.
import assert from 'node:assert/strict';
import { database } from './testing/release-env';
import { GET, POST } from '../app/api/quality-tasks/route';
import { completeTask, myTasks, toolChangeChecks } from '../lib/quality-tasks';
import { readWorkspace } from '../lib/server-workspace';

globalThis.testAuthorized = true;
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
const plan = (id, change) => ({ id, date: today, arm: 'Ferry-1', side: 'A', product: '3M3 TARTÁLY', mold: '1234', qty: 2, change, note: '', prep: 'Előkészítve', done: false });
const task = (id, priority, assignee = '', status = 'open') => ({ id, title: 'T' + id, note: 'megj', assignee, priority, status, createdAt: '2026-12-01T08:00:00Z', createdBy: 'Gép' });
const state = {
  plans: [plan('p1', true), plan('p2', false)],
  imports: [{ id: 'i', name: 'x', at: '', dates: [today], rows: 1, records: [{ date: today, arm: 'Ferry-1', product: '3M3 tartály', kind: '', qty: 1, scrap: 0, start: '06:40' }] }],
  qualityTasks: [task('a', 'low'), task('b', 'urgent', 'Kovács Anna'), task('c', 'high', 'Más Valaki'), task('d', 'normal', '', 'done')],
};
// csak a csere; első darab ideje a gyártási adatból
const checks = toolChangeChecks(state, today);
assert.equal(checks.length, 1);
assert.equal(checks[0].firstPiece, '06:40');
// saját + kiosztatlan, prioritás szerint
assert.deepEqual(myTasks(state.qualityTasks, 'Kovács Anna').map(t => t.id), ['b', 'a']);
// első darab készre jelentése: kész feladat a forrással, utána ellenőrzöttként látszik
const after = completeTask(state, 'plan:p1', 'Kovács Anna', 'rendben', today);
assert.equal(toolChangeChecks({ ...state, qualityTasks: after }, today)[0].done.doneNote, 'rendben');
assert.equal(completeTask({ ...state, qualityTasks: after }, 'plan:p1', 'X', '', today), after, 'kétszer nem');
assert.equal(completeTask(state, 'a', 'Kovács Anna', '', today).find(t => t.id === 'a').status, 'done');

// API: GET és POST (készre jelentés a PDA-ról)
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run(
  'rotatech',
  JSON.stringify({ plans: state.plans, shifts: [], imports: [], products: [], employees: [], settings: { am: 8, pm: 8 }, audit: [], weeks: {}, qualityTasks: state.qualityTasks }),
  1,
);
const got = await (await GET()).json();
assert.equal(got.toolChanges.length, 1);
const post = body => POST(new Request('https://test/api/quality-tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
let r = await post({ id: 'plan:p1', note: 'ok' });
assert.equal(r.status, 200, await r.clone().text());
r = await post({ id: 'a' });
assert.equal(r.status, 200, await r.clone().text());
const saved = await readWorkspace();
assert.equal(saved.qualityTasks.find(t => t.id === 'a').status, 'done');
assert.ok(saved.qualityTasks.some(t => t.source === 'plan:p1' && t.doneNote === 'ok'));
assert.equal((await post({ id: 'nincs' })).status, 400);
console.log('PASS: minőségügyi feladatlista, prioritás, szerszámcsere első darab, PDA készre jelentés.');
