// @ts-nocheck -- karbantartási feladat törlése: kézi feladat végleg törlődik; az öntéstervi szerszámcsere-feladat
// törlésekor a csere a Forma-előkészítésből is kikerül (prepHidden), így a szinkron nem hozza vissza.
import assert from 'node:assert/strict';
import { database } from './testing/release-env';
import { GET, POST, DELETE } from '../app/api/field/route';
import { readWorkspace } from '../lib/server-workspace';

globalThis.testAuthorized = true;
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
const plan = { id: 'p1', date: today, arm: 'Ferry-1', row: 0, side: '1. oldal', product: 'Termék', mold: 'SZ-1', qty: 7, change: true, note: '', prep: 'Előkészítendő', done: false };
database
  .prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)')
  .run('rotatech', JSON.stringify({ plans: [plan], shifts: [], imports: [], products: [], employees: [], settings: { am: 8, pm: 8 }, audit: [], weeks: {} }), 1);
const req = (url, method, body) =>
  new Request('https://test' + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
const list = async () => (await (await GET(req('/api/field?kind=maintenance&days=30', 'GET'))).json()).items;

// kézi feladat
const r = await POST(req('/api/field', 'POST', { kind: 'maintenance', data: { category: 'hand-tool', asset: 'Fúró', faultType: 'Elektromos hiba', description: 'Nem indul', photos: [] } }));
assert.equal(r.status, 200, await r.clone().text());
const manual = (await r.json()).item;
let items = await list();
const fromPlan = items.find(i => i.data.source === 'plan:p1');
assert.ok(fromPlan, 'öntéstervi feladat létrejött');
assert.equal((await DELETE(req('/api/field', 'DELETE', { id: manual.id }))).status, 200);
const d = await DELETE(req('/api/field', 'DELETE', { id: fromPlan.id }));
assert.equal(d.status, 200, await d.clone().text());
assert.equal((await readWorkspace()).plans[0].prepHidden, true, 'kikerült a Forma-előkészítésből');
items = await list(); // a lista a szinkront is lefuttatja
assert.ok(!items.some(i => i.id === manual.id || i.data.source === 'plan:p1'), 'nem jön vissza');
console.log('maintenance delete ok');
