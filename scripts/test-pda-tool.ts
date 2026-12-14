// @ts-nocheck -- PDA öntőszerszám-felvitel: formaszám, több cikkszám, fotó, tárhely, súly (lib + API).
import assert from 'node:assert/strict';
import { database } from './testing/release-env';
import { GET, POST } from '../app/api/catalog/pda-tool/route';
import { registerPdaTool, findLocation } from '../lib/pda-tool';
import { readWorkspace } from '../lib/server-workspace';
import { suggestionHits } from '../app/suggest-input';

globalThis.testAuthorized = true;
const product = (id, sku, name) => ({ id, kind: 'product', sku, name, toolIds: [], note: '', attachments: [] });
const base = {
  plans: [], shifts: [], imports: [], products: [], employees: [], settings: { am: 8, pm: 8 }, audit: [], weeks: {},
  catalog: [product('p1', '3001', '3M3 TARTÁLY'), product('p2', '3002', '3M3 TARTÁLY FEDÉL')],
  toolStorage: {
    warehouses: [{ id: 'w1', name: 'Szerszámraktár' }, { id: 'w2', name: 'Udvar' }],
    locations: [{ id: 'l1', warehouseId: 'w1', code: 'A-01' }, { id: 'l2', warehouseId: 'w2', code: 'A-01' }, { id: 'l3', warehouseId: 'w1', code: 'B-02' }],
    placements: [], moves: [],
  },
};
const at = '2026-12-07T08:00:00.000Z';
assert.throws(() => registerPdaTool(base, { number: '123', skus: ['3001'], location: '', weightKg: null, note: '' }, 'X', at), /4 jegyű/);
assert.throws(() => registerPdaTool(base, { number: '1234', skus: ['9999'], location: '', weightKg: null, note: '' }, 'X', at), /nincs a Termékek/);
assert.throws(() => findLocation(base, 'A-01'), /több raktárban/);
assert.equal(findLocation(base, 'Udvar · A-01').id, 'l2');
assert.throws(() => findLocation(base, 'Z-99'), /Ismeretlen tárhely/);
const r = registerPdaTool(base, { number: '1234', skus: ['3001', '3002'], location: 'b-02', weightKg: 85.5, note: 'kopott perem' }, 'Kovács Anna', at);
const tool = r.state.catalog.find(t => t.kind === 'tool');
assert.equal(tool.sku, '1234');
assert.equal(tool.weightKg, 85.5);
assert.ok(r.state.catalog.filter(p => p.kind === 'product').every(p => p.toolIds.includes(tool.id)), 'mindkét cikkhez kapcsolva');
assert.equal(r.state.toolStorage.placements[0].locationId, 'l3');
assert.equal(r.state.toolStorage.moves.at(-1).actor, 'Kovács Anna');
// meglévő forma: kiegészítés, nem új tétel
const again = registerPdaTool(r.state, { number: '1234', skus: ['3001'], location: '', weightKg: null, note: 'második' }, 'X', at);
assert.equal(again.created, false);
assert.equal(again.state.catalog.filter(t => t.kind === 'tool').length, 1);
assert.match(again.tool.note, /kopott perem[\s\S]*második/);

// API
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech', JSON.stringify(base), 1);
const meta = await (await GET()).json();
assert.equal(meta.products.length, 2);
assert.ok(meta.locations.includes('Udvar · A-01'));
const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==', 'base64'));
const send = async (fields, file = true) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set('file', new File([png], 'sz.png', { type: 'image/png' }));
  const res = await POST(new Request('https://test/api/catalog/pda-tool', { method: 'POST', body: form }));
  return { code: res.status, ...(await res.json()) };
};
assert.equal((await send({ number: '5678', skus: '3001' }, false)).code, 400, 'fotó kötelező');
const ok = await send({ number: '5678', skus: '3001,3002', location: 'Szerszámraktár · A-01', weight: '120,5', note: 'új' });
assert.equal(ok.code, 200, ok.error);
const saved = await readWorkspace();
const t = saved.catalog.find(x => x.kind === 'tool' && x.sku === '5678');
assert.equal(t.weightKg, 120.5);
assert.equal(t.attachments.length, 1);
assert.equal(saved.toolStorage.placements.find(p => p.toolId === t.id).locationId, 'l1');
// datalist helyett: ékezet- és kisbetű-független szűrés, cikkszámra (hint) is; pontos egyezés nem jön fel
const opts = [{ value: "Szabó Zoltán" }, { value: "TARTÁLY 3M3", hint: "3105" }, { value: "Tolnai Béla" }];
assert.deepEqual(suggestionHits(opts, "szabo").map(o => o.value), ["Szabó Zoltán"]);
assert.deepEqual(suggestionHits(opts, "3105").map(o => o.value), ["TARTÁLY 3M3"]);
assert.equal(suggestionHits(opts, "Tolnai Béla").length, 0);
assert.equal(suggestionHits(opts, "", 2).length, 2);
console.log('PASS: PDA öntőszerszám: formaszám, több cikkszám, fotó, tárhely, súly, kiegészítés.');
