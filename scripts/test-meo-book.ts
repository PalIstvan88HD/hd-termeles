// @ts-nocheck -- MEO-gyűjtők könyvelése a gépen (utómunka/selejt → raktári gyűjtő, raktári → választott raktárba, részletben), raktár felvétele/törlése.
import assert from 'node:assert/strict';
import { database } from './testing/release-env';
import { POST as fieldPOST, PATCH as fieldPATCH, DELETE as fieldDELETE } from '../app/api/field/route';
import { GET, POST } from '../app/api/wms/route';
import { GET as bookGET, POST as bookPOST } from '../app/api/field/book/route';

globalThis.testAuthorized = true;
const ME = 'operator@example.invalid';
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run(
  'rotatech',
  JSON.stringify({
    plans: [],
    shifts: [],
    imports: [],
    products: [],
    employees: [],
    settings: { am: 8, pm: 8 },
    audit: [],
    weeks: {},
    catalog: [{ id: 'p1', kind: 'product', sku: '3001', name: '3M3 TARTÁLY' }],
    manufacturing: {
      stock: {
        id: 'st1',
        name: 'Készlet 11.24.xlsx',
        at: '2026-11-24',
        hash: 'x',
        date: '2026-11-24',
        rows: [{ sku: '3001', name: '3M3 TARTÁLY', qty: 5, unit: 'db' }],
      },
    },
  }),
  1,
);
const req = (url, method, body) =>
  new Request('https://test' + url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
const post = async body => {
  const r = await POST(req('/api/wms', 'POST', body));
  return { status: r.status, ...(await r.json()) };
};
const get = async view => await (await GET(req('/api/wms?view=' + view, 'GET'))).json();
const stockOf = async (sku, wh) =>
  (await get('stock')).stock
    .find(s => s.sku === sku)
    ?.rows.filter(r => !wh || r.wh === wh)
    .reduce((n, r) => n + r.qty, 0) ?? 0;
const meo = async (sku, qty, result) => {
  const r = await fieldPOST(
    req('/api/field', 'POST', {
      kind: 'quality',
      data: {
        sku,
        product: sku === '3001' ? '3M3 TARTÁLY' : 'AKNA',
        qty,
        result,
        defect: result === 'ok' ? '' : 'Sorja',
        note: '',
        team: '',
        people: [],
        photos: [],
      },
    }),
  );
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  return j.item;
};
const move = (type, lines, opId = crypto.randomUUID(), extra = {}) =>
  post({
    action: 'move',
    move: {
      opId,
      type,
      lines: lines.map(l => ({
        name: '',
        unit: 'db',
        lot: '',
        fromWh: '',
        fromLoc: '',
        toWh: '',
        toLoc: '',
        taskId: '',
        manual: false,
        ...l,
      })),
      ...extra,
    },
  });

const book = async body => {
  const r = await bookPOST(req('/api/field/book', 'POST', body));
  return { status: r.status, ...(await r.json()) };
};
const fieldList = async () => {
  const { GET: fieldGET } = await import('../app/api/field/route');
  return (await (await fieldGET(req('/api/field?kind=quality&days=30', 'GET'))).json()).items;
};

// Értékcsökkent raktár alapból elérhető
let meta = await get('meta');
assert.ok(meta.config.warehouses.some(w => w.code === 'ERTEKCSOKK'), 'Értékcsökkent raktár a beállításban');

// utómunka → raktári gyűjtő; selejt → raktári gyűjtő
const aw = await meo('3001', 2, 'repair'),
  sc = await meo('3001', 1, 'scrap'),
  ok = await meo('3001', 5, 'ok');
let r = await book({ id: aw.id });
assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(r.item.data.queue, 'warehouse');
assert.equal(r.item.data.status, 'open');
r = await book({ id: sc.id });
assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(r.item.data.queue, 'warehouse');
assert.equal(r.item.data.result, 'ok');

// raktári gyűjtő → részletben: 3 db késztermék, 2 db értékcsökkent
let left = (await (await bookGET(req('/api/field/book?ids=' + ok.id, 'GET'))).json()).remaining;
assert.equal(left[ok.id], 5);
r = await book({ id: ok.id, toWh: 'KESZ', qty: 3 });
assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(r.remaining, 2);
assert.equal(r.item.data.status, 'open', 'részleges könyvelés után nyitva marad');
assert.equal((await book({ id: ok.id, toWh: 'KESZ', qty: 9 })).status, 400, 'többet nem lehet');
assert.equal((await book({ id: ok.id, toWh: 'CSARNOK', qty: 1 })).status, 400, 'csarnokba nem');
r = await book({ id: ok.id, toWh: 'ERTEKCSOKK', qty: 2 });
assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(r.remaining, 0);
assert.equal(r.item.data.status, 'done', 'teljes könyvelés lezárja (PDA-gyűjtőből eltűnik)');
assert.equal(await stockOf('3001', 'KESZ'), 3);
assert.equal(await stockOf('3001', 'ERTEKCSOKK'), 2);
assert.equal((await get('tasks')).tasks.find(t => t.source === 'meo:' + ok.id).status, 'done');

// a raktári PDA-n teljesített feladat ugyanúgy lezárja a MEO-tételt (értékcsökkent raktárba is)
const t2 = (await get('tasks')).tasks.find(t => t.source.startsWith('meo:' + aw.id) && t.status === 'open');
assert.ok(t2, 'a kijavított tételnek van raktári feladata');
const m = await move('transfer', [
  { sku: '3001', lot: 'MEO-' + aw.no, qty: 2, fromWh: 'CSARNOK', toWh: 'ERTEKCSOKK', taskId: t2.id },
]);
assert.equal(m.status, 200, JSON.stringify(m));
assert.equal((await fieldList()).find(i => i.id === aw.id).data.status, 'done');

// raktár felvétele / törlése
meta = await get('meta');
const cfg = c => post({ action: 'config', config: c });
r = await cfg({ ...meta.config, warehouses: [...meta.config.warehouses, { code: 'B2', name: 'B2 raktár', kind: 'finished', locations: [] }] });
assert.equal(r.status, 200, JSON.stringify(r));
r = await cfg({ ...r.config, warehouses: r.config.warehouses.filter(w => w.code !== 'ERTEKCSOKK') });
assert.ok(r.status >= 400);
assert.match(r.error, /készlet van/);
meta = await get('meta');
r = await cfg({ ...meta.config, warehouses: meta.config.warehouses.filter(w => w.code !== 'B2') });
assert.equal(r.status, 200, 'üres raktár törölhető');
assert.ok(!(await get('meta')).config.warehouses.some(w => w.code === 'B2'));
r = await cfg({ ...meta.config, warehouses: meta.config.warehouses.filter(w => w.code !== 'UTON') });
assert.ok(r.status >= 400, 'Úton nem törölhető');
// PDA készletkorrekció: + / − a helyen, negatív készlet nem lehet, napló
{
  const before = await stockOf('3001', 'KESZ');
  let c = await post({ action: 'correct', correct: { opId: crypto.randomUUID(), sku: '3001', name: '3M3 TARTÁLY', unit: 'db', lot: '', wh: 'KESZ', loc: '', delta: 2, note: 'talált' } });
  assert.equal(c.status, 200, JSON.stringify(c));
  assert.equal(c.qty, 2, 'a tétel nélküli helyen most 2');
  assert.equal(await stockOf('3001', 'KESZ'), before + 2);
  c = await post({ action: 'correct', correct: { opId: crypto.randomUUID(), sku: '3001', name: '3M3 TARTÁLY', unit: 'db', lot: '', wh: 'KESZ', loc: '', delta: -5, note: '' } });
  assert.ok(c.status >= 400 && /csak 2/.test(c.error), 'nem mehet mínuszba: ' + JSON.stringify(c));
  c = await post({ action: 'correct', correct: { opId: crypto.randomUUID(), sku: '3001', name: '', unit: 'db', lot: '', wh: 'KESZ', loc: '', delta: -1, note: 'sérült' } });
  assert.equal(c.status, 200);
  assert.equal(c.qty, 1);
  assert.equal((await post({ action: 'correct', correct: { opId: crypto.randomUUID(), sku: '3001', unit: 'db', wh: 'KESZ', delta: 0 } })).status >= 400, true, '0 nem lehet');
  const m = (await get('moves')).moves.filter(x => x.note.startsWith('Készletkorrekció (PDA)'));
  assert.equal(m.length, 2, 'két korrekció a naplóban');
  const meta2 = await get('meta');
  assert.ok(meta2.products.some(p => p.sku === '3001'), 'termék a meta-ban');
}
console.log('meo book ok');
