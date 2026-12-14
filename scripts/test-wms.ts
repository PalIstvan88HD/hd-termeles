// @ts-nocheck -- integrációs teszt: a raktári API teljes folyamata memóriabeli adatbázison.
import assert from 'node:assert/strict';
import { database } from './testing/release-env';
import { POST as fieldPOST, PATCH as fieldPATCH, DELETE as fieldDELETE } from '../app/api/field/route';
import { GET, POST } from '../app/api/wms/route';
import { POST as pdaPhoto } from '../app/api/catalog/pda-photo/route';
import { readWorkspace } from '../lib/server-workspace';
import { docsFromRows, parseQty, stockFrom, progressTask, countDiffs } from '../lib/wms';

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

// --- tiszta segédfüggvények ---
assert.equal(parseQty('1 250,5'), 1250.5);
assert.equal(parseQty('abc'), null);
assert.deepEqual(
  stockFrom([
    { sku: 'A', name: '', unit: 'kg', lot: '', qty: 2.1, fromWh: '', fromLoc: '', toWh: 'X', toLoc: '' },
    { sku: 'A', name: '', unit: 'kg', lot: '', qty: 1.05, fromWh: 'X', fromLoc: '', toWh: '', toLoc: '' },
  ]).map(r => r.qty),
  [1.05],
  'tört mennyiség kerekítési hiba nélkül',
);
const docs = docsFromRows(
  [
    { Bizonylatszám: 'SZ-1', Vevő: 'Agro Kft', Cikkszám: '3001', Megnevezés: 'Tartály', Mennyiség: '2' },
    { Bizonylatszám: 'SZ-1', Cikkszám: '3002', Mennyiség: 1 },
  ],
  'ship',
);
assert.equal(docs.length, 1);
assert.equal(docs[0].lines.length, 2);

// --- 1. MEO: két jóváhagyott és egy javítandó tétel ---
const a = await meo('3001', 3, 'ok'),
  b = await meo('3002', 2, 'ok'),
  c = await meo('3001', 1, 'repair');
let tasks = (await get('tasks')).tasks;
const transfers = tasks.filter(t => t.type === 'transfer' && t.status === 'open');
assert.equal(transfers.length, 2, 'a jóváhagyott tételek automatikusan a gyűjtőben');
assert.deepEqual(
  transfers.map(t => [t.fromWh, t.toWh]),
  [
    ['CSARNOK', 'KESZ'],
    ['CSARNOK', 'KESZ'],
  ],
);
assert.equal(await stockOf('3001', 'CSARNOK'), 4);
const stock = (await get('stock')).stock.find(s => s.sku === '3001');
assert.equal(stock.blocked, 1, 'a javítandó tétel zárolt');
const blockedTry = await move('transfer', [
  { sku: '3001', lot: 'MEO-' + c.no, qty: 1, fromWh: 'CSARNOK', toWh: 'KESZ' },
]);
assert.equal(blockedTry.status, 409);
assert.match(blockedTry.error, /zárolt/);

// --- 2. egy fuvar: az egyik tétel egészben, a másik részben ---
const tA = transfers.find(t => t.lines[0].lot === 'MEO-' + a.no),
  tB = transfers.find(t => t.lines[0].lot === 'MEO-' + b.no);
const trip = crypto.randomUUID();
const r1 = await move(
  'transfer',
  [
    { sku: '3001', lot: 'MEO-' + a.no, qty: 3, fromWh: 'CSARNOK', toWh: 'KESZ', taskId: tA.id },
    { sku: '3002', lot: 'MEO-' + b.no, qty: 1, fromWh: 'CSARNOK', toWh: 'KESZ', taskId: tB.id, manual: true },
  ],
  trip,
);
assert.equal(r1.status, 200, r1.error);
const again = await move(
  'transfer',
  [{ sku: '3001', lot: 'MEO-' + a.no, qty: 3, fromWh: 'CSARNOK', toWh: 'KESZ', taskId: tA.id }],
  trip,
);
assert.equal(again.duplicate, true, 'ugyanaz a művelet csak egyszer könyvelődik');
assert.equal(await stockOf('3001', 'KESZ'), 3);
assert.equal(await stockOf('3002', 'CSARNOK'), 1, 'a maradék a gyűjtőben marad');
tasks = (await get('tasks')).tasks;
assert.equal(tasks.find(t => t.id === tA.id).status, 'done');
assert.equal(tasks.find(t => t.id === tB.id).status, 'open');
const over = await move('transfer', [
  { sku: '3002', lot: 'MEO-' + b.no, qty: 5, fromWh: 'CSARNOK', toWh: 'KESZ', taskId: tB.id },
]);
assert.equal(over.status, 400, 'a feladatban hátralévőnél több nem vihető át');
const fieldItems = await (await import('../lib/field-store')).listFieldItems('quality', '2000-01-01');
assert.equal(fieldItems.find(i => i.id === a.id).data.status, 'done', 'a MEO-tétel „Raktárban” lett');

// javítás után a tétel feloldódik és bekerül a gyűjtőbe
await fieldPATCH(req('/api/field', 'PATCH', { id: c.id, action: { action: 'done' } }));
assert.equal((await get('stock')).stock.find(s => s.sku === '3001').blocked, 0);
assert.ok((await get('tasks')).tasks.some(t => t.source === 'meo:' + c.id && t.status === 'open'));

// --- 3. úton: indítás és átvétel külön ---
const tB2 = (await get('tasks')).tasks.find(t => t.id === tB.id);
assert.equal(
  (
    await move('dispatch', [
      { sku: '3002', lot: 'MEO-' + b.no, qty: 1, fromWh: 'CSARNOK', toWh: 'UTON', toLoc: 'KESZ', taskId: tB2.id },
    ])
  ).status,
  200,
);
assert.equal((await get('stock')).stock.find(s => s.sku === '3002').transit, 1, 'úton lévő mennyiség');
assert.equal((await get('tasks')).tasks.find(t => t.id === tB.id).status, 'open', 'indításkor még nem teljesül');
assert.equal(
  (await move('arrive', [{ sku: '3002', lot: 'MEO-' + b.no, qty: 1, fromWh: 'UTON', fromLoc: 'KESZ', toWh: 'KESZ' }]))
    .status,
  200,
);
assert.equal((await get('tasks')).tasks.find(t => t.id === tB.id).status, 'done', 'az átvétel lezárja');

// --- 4. vevői kiszállítás: összekészítés, foglalás, részszállítás, kiadás ---
const ship = (
  await post({
    action: 'task',
    task: {
      type: 'ship',
      doc: 'SZ-100',
      partner: 'Agro Kft',
      fromWh: 'KESZ',
      lines: [{ sku: '3001', name: '3M3 TARTÁLY', unit: 'db', qty: 2, lot: '' }],
    },
  })
).task;
assert.equal((await get('stock')).stock.find(s => s.sku === '3001').reserved, 2, 'a kiszállítás lefoglalja');
const tooMuch = await post({
  action: 'pick',
  id: ship.id,
  picks: [{ key: '0', lot: 'MEO-' + a.no, wh: 'KESZ', loc: '', qty: 3 }],
});
assert.equal(tooMuch.status, 400, 'a rendelt mennyiség túllépése jelezve');
const half = await post({
  action: 'pick',
  id: ship.id,
  picks: [{ key: '0', lot: 'MEO-' + a.no, wh: 'KESZ', loc: '', qty: 1 }],
});
assert.equal(half.task.status, 'open');
const shipOp = crypto.randomUUID();
assert.equal((await post({ action: 'ship', id: ship.id, opId: shipOp })).status, 200);
let shipTask = (await get('tasks')).tasks.find(t => t.id === ship.id);
assert.equal(shipTask.lines[0].done, 1);
assert.equal(shipTask.status, 'open', 'részszállítás: a maradék nyitva');
const full = await post({
  action: 'pick',
  id: ship.id,
  picks: [{ key: '0', lot: 'MEO-' + a.no, wh: 'KESZ', loc: '', qty: 1 }],
});
assert.equal(full.task.status, 'ready', 'Kiadásra kész');
await post({ action: 'ship', id: ship.id, opId: crypto.randomUUID() });
shipTask = (await get('tasks')).tasks.find(t => t.id === ship.id);
assert.equal(shipTask.status, 'done');
assert.equal(await stockOf('3001', 'KESZ'), 1);

// --- 5. többtonnás alapanyag: betárolás, anyagkiadás az igényre, visszatárolás, felhasználás ---
assert.equal(
  (
    await move('receipt', [
      { sku: 'PE-FEKETE', name: 'PE por fekete', unit: 'kg', lot: 'SARZS-7', qty: 4250.5, toWh: 'ALAP' },
    ])
  ).status,
  200,
);
const demand = (
  await post({
    action: 'task',
    task: {
      type: 'issue',
      doc: 'IGENY-1',
      fromWh: 'ALAP',
      toWh: 'CSARNOK',
      lines: [{ sku: 'PE-FEKETE', name: 'PE por fekete', unit: 'kg', qty: 3000, lot: '' }],
    },
  })
).task;
assert.equal(
  (
    await move('issue', [
      {
        sku: 'PE-FEKETE',
        unit: 'kg',
        lot: 'SARZS-7',
        qty: 2500.75,
        fromWh: 'ALAP',
        toWh: 'CSARNOK',
        taskId: demand.id,
      },
    ])
  ).status,
  200,
);
let dem = (await get('tasks')).tasks.find(t => t.id === demand.id);
assert.equal(dem.lines[0].done, 2500.75);
assert.equal(dem.lines[0].qty - dem.lines[0].done, 499.25, 'hátralévő mennyiség');
assert.equal(
  (
    await move('return', [
      { sku: 'PE-FEKETE', unit: 'kg', lot: 'SARZS-7', qty: 300.25, fromWh: 'CSARNOK', toWh: 'ALAP', taskId: demand.id },
    ])
  ).status,
  200,
);
assert.equal(
  (await move('consume', [{ sku: 'PE-FEKETE', unit: 'kg', lot: 'SARZS-7', qty: 2000, fromWh: 'CSARNOK' }])).status,
  200,
);
assert.equal(await stockOf('PE-FEKETE', 'CSARNOK'), 200.5, 'a fel nem használt anyag a csarnokban látszik');
assert.equal(await stockOf('PE-FEKETE', 'ALAP'), 2050);

// --- 6. két raktáros ugyanarra a készletre: a második a friss egyenleget látja ---
// (a D1 a tranzakciókat sorban hajtja végre; a tesztadatbázis nem tud párhuzamos tranzakciót, ezért egymás után)
const x1 = await move('issue', [
  { sku: 'PE-FEKETE', unit: 'kg', lot: 'SARZS-7', qty: 1500, fromWh: 'ALAP', toWh: 'CSARNOK' },
]);
const x2 = await move('issue', [
  { sku: 'PE-FEKETE', unit: 'kg', lot: 'SARZS-7', qty: 1500, fromWh: 'ALAP', toWh: 'CSARNOK' },
]);
assert.deepEqual([x1.status, x2.status].sort(), [200, 409]);

// --- 7. olvashatatlan címke: kézi keresés részletre ---
const found = await (await GET(req('/api/wms?view=lookup&code=fekete&manual=1', 'GET'))).json();
assert.ok(found.rows.some(r => r.lot === 'SARZS-7'));
// egy mező: kapcsoló nélkül is részleges, ékezet- és kisbetűfüggetlen; a pontos egyezés elöl
const typed = await (await GET(req('/api/wms?view=lookup&code=FEKETE', 'GET'))).json();
assert.ok(typed.rows.some(r => r.lot === 'SARZS-7'), 'beírt névrészre is talál');
const exactFirst = await (await GET(req('/api/wms?view=lookup&code=sarzs-7', 'GET'))).json();
assert.equal(exactFirst.rows[0]?.lot, 'SARZS-7');
const moves = (await get('moves')).moves;
assert.ok(
  moves.some(m => m.manual),
  'a kézi kiválasztás a naplóban látszik',
);

// --- 8. leltár: eltérés, jogosultság, jóváhagyás, könyvelés ---
const count = (await post({ action: 'count-start', wh: 'ALAP', loc: '' })).count;
const line = count.lines.find(l => l.lot === 'SARZS-7');
assert.ok(line);
await post({
  action: 'count-submit',
  id: count.id,
  lines: [
    { ...line, counted: 540 },
    {
      key: 'X|L9|',
      sku: 'X-1',
      name: 'talált',
      unit: 'kg',
      lot: 'L9',
      loc: '',
      counted: 12,
      found: true,
      manual: true,
    },
  ],
});
const diffs = (await post({ action: 'count-diffs', id: count.id })).diffs;
assert.deepEqual(
  diffs.map(d => d.diff).sort((p, q) => p - q),
  [-10, 12],
);
await post({
  action: 'config',
  config: { warehouses: (await get('meta')).config.warehouses, roles: { [ME]: ['store'] } },
});
assert.equal(
  (await post({ action: 'count-approve', id: count.id })).status,
  403,
  'raktáros nem hagyhat jóvá korrekciót',
);
const { saveConfig, getConfig } = await import('../lib/wms-store');
await saveConfig({ ...(await getConfig()), roles: { [ME.toLowerCase()]: ['store', 'approver'] } });
assert.equal((await post({ action: 'count-approve', id: count.id })).count.status, 'approved');
assert.equal(await stockOf('PE-FEKETE', 'ALAP'), 540);
assert.equal(await stockOf('X-1', 'ALAP'), 12);
assert.equal((await post({ action: 'count-approve', id: count.id })).status, 409, 'kétszer nem könyvelhető');

// --- 9. könyvelt mozgás javítása ellenmozgással ---
const adj = (await get('moves')).moves.find(m => m.type === 'adjust' && m.sku === 'X-1');
assert.equal((await post({ action: 'reverse', batch: adj.batch })).moves.length, 2);
assert.equal(await stockOf('X-1'), 0);

// --- 10. nyitókészlet a készletlistából (egyszer) ---
const open1 = await post({ action: 'opening' });
assert.equal(open1.duplicate, false);
assert.equal((await post({ action: 'opening' })).duplicate, true);
assert.equal(await stockOf('3001', 'KESZ'), 6);

// --- 11. egyedi azonosító: felismerés, egyszeri rögzítés, keresés minden időszakból ---
const { serialFrom } = await import('../lib/field');
assert.equal(serialFrom('201010712 D12723/1//1'), 'D12723/1//1');
assert.equal(serialFrom('201010712'), null);
const withSerial = async (serial, clientId = crypto.randomUUID()) =>
  fieldPOST(
    req('/api/field', 'POST', {
      kind: 'quality',
      clientId,
      data: {
        sku: '201010712',
        serial,
        product: 'DN800X1850',
        qty: 1,
        result: 'ok',
        defect: '',
        note: '',
        team: '',
        people: [],
        photos: [],
      },
    }),
  );
const cid = crypto.randomUUID();
assert.equal((await withSerial('d12723/1//1', cid)).status, 200);
assert.equal((await withSerial('D12723/1//1', cid)).status, 200, 'ugyanaz a rögzítés újraküldve nem hiba');
const dup = await withSerial('D12723/1//1');
assert.equal(dup.status, 409, 'ugyanaz a termék nem rögzíthető kétszer');
const { GET: fieldGET } = await import('../app/api/field/route');
const found2 = await (await fieldGET(req('/api/field?kind=quality&q=D12723', 'GET'))).json();
assert.equal(found2.items.length, 1);
assert.equal(found2.items[0].data.serial, 'D12723/1//1');

// --- 12. feladatlista: cikkenként összesítve, az átvett mennyiség a legrégebbi ellenőrzéstől elosztva ---
const { transferGroups, allocateTransfer } = await import('../lib/wms');
await withSerial('D12724/1//1');
await withSerial('D12725/1//1');
const grp = transferGroups((await get('tasks')).tasks).find(g => g.sku === '201010712');
assert.equal(grp.qty, 3, 'három ellenőrzött darab egy sorban');
const alloc = allocateTransfer(grp, 2);
assert.equal(alloc.length, 2);
assert.throws(() => allocateTransfer(grp, 4), /legfeljebb/);
assert.equal((await move('transfer', alloc)).status, 200);
assert.equal(
  transferGroups((await get('tasks')).tasks).find(g => g.sku === '201010712').qty,
  1,
  'a maradék egy darab a listán marad',
);
const badges = await (await (await import('../app/api/field/badges/route')).GET()).json();
assert.ok(badges['w-tasks'] >= 1);

// --- MEO utólagos javítása és törlése: a raktári könyvelés követi ---
{
  const e = await meo('3009', 2, 'ok');
  const lot = 'MEO-' + e.no;
  const edit = async patch =>
    fieldPATCH(req('/api/field', 'PATCH', { id: e.id, action: { action: 'edit', patch } }));
  assert.equal(await stockOf('3009', 'CSARNOK'), 2);
  assert.equal((await edit({ serial: 'X1/1' })).status, 200, 'azonosító: nincs készletmozgás');
  assert.equal(await stockOf('3009', 'CSARNOK'), 2);
  assert.equal((await edit({ qty: 5 })).status, 200);
  assert.equal(await stockOf('3009', 'CSARNOK'), 5, 'darab javítva: ellenmozgás + új könyvelés');
  let ts = (await get('tasks')).tasks.filter(t => t.doc === lot);
  assert.equal(ts.filter(t => t.status === 'open').length, 1, 'egy nyitott áttárolás, az új darabszámmal');
  assert.equal(ts.find(t => t.status === 'open').lines[0].qty, 5);
  assert.ok(ts.some(t => t.status === 'cancelled'), 'a régi feladat visszavonva');
  assert.equal((await edit({ result: 'scrap' })).status, 400, 'selejtnél hiba nélkül nem menthető');
  assert.equal(await stockOf('3009', 'CSARNOK'), 5, 'hibás javítás nem nyúl a készlethez');
  assert.equal((await edit({ result: 'repair', defect: 'Sorja' })).status, 200);
  assert.equal((await get('stock')).stock.find(s => s.sku === '3009').blocked, 5, 'javításra vár: zárolt');
  const d = await fieldDELETE(req('/api/field', 'DELETE', { id: e.id }));
  assert.equal(d.status, 200);
  assert.equal(await stockOf('3009'), 0, 'törlés: a készlet visszavonva');
  assert.equal(await (await import('../lib/field-store')).getFieldItem(e.id), null);
  // ami a raktárban már mozgott, azt itt nem lehet törölni / darabszámban javítani
  const m = await meo('3010', 1, 'ok');
  const tm = (await get('tasks')).tasks.find(t => t.doc === 'MEO-' + m.no);
  assert.equal((await move('transfer', [{ sku: '3010', lot: 'MEO-' + m.no, qty: 1, fromWh: 'CSARNOK', toWh: 'KESZ', taskId: tm.id }])).status, 200);
  assert.equal((await fieldDELETE(req('/api/field', 'DELETE', { id: m.id }))).status, 409);
  assert.equal((await fieldPATCH(req('/api/field', 'PATCH', { id: m.id, action: { action: 'edit', patch: { qty: 2 } } }))).status, 409);
  assert.equal((await fieldPATCH(req('/api/field', 'PATCH', { id: m.id, action: { action: 'edit', patch: { note: 'ok' } } }))).status, 200, 'nem készlet-mező javítható');
}
// --- kézi készletjavítás a gépen: új sor, módosítás, törlés (leltárkorrekció) ---
{
  const adj = (qty, extra = {}) =>
    post({ action: 'adjust', adjust: { opId: crypto.randomUUID(), sku: '3020', name: 'KÉZI', unit: 'db', lot: 'L1', wh: 'KESZ', loc: '', qty, ...extra } });
  const whKesz = (await get('meta')).config.warehouses.find(w => w.code === 'KESZ');
  const loc = whKesz.locations[0] ?? '';
  const a1 = await adj(4, { loc });
  assert.equal(a1.status, 200, a1.error);
  assert.equal(await stockOf('3020', 'KESZ'), 4, 'új készletsor');
  assert.equal((await adj(6, { loc })).status, 200);
  assert.equal(await stockOf('3020', 'KESZ'), 6, 'mennyiség javítva');
  assert.equal((await adj(6, { loc })).moves.length, 0, 'változatlan mennyiség: nincs mozgás');
  assert.equal((await adj(0, { loc })).status, 200);
  assert.equal(await stockOf('3020'), 0, 'sor törölve');
  assert.equal((await adj(1, { wh: 'NINCS' })).status, 400);
  assert.ok((await get('moves')).moves.some(m => m.sku === '3020' && m.type === 'adjust' && m.note.startsWith('Kézi készletjavítás')));
}
// PDA termékfotó: kép nélküli cikknél azonnal a képe lesz, meglévő képet csak jóváhagyásra váró javaslatként cserél
{
  const png = new Uint8Array(
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==', 'base64'),
  );
  const photo = async sku => {
    const form = new FormData();
    form.set('sku', sku);
    form.set('file', new File([png], 'pda.png', { type: 'image/png' }));
    const r = await pdaPhoto(new Request('https://test/api/catalog/pda-photo', { method: 'POST', body: form }));
    return { code: r.status, ...(await r.json()) };
  };
  const catalogOf = async () => (await readWorkspace()).catalog.find(p => p.sku === '3001');
  // a mentés teljes állapot-validáción megy át: a fenti, hiányos gyártási minta nélkül
  const ws = JSON.parse(database.prepare('SELECT payload FROM workspace WHERE id=?').get('rotatech').payload);
  delete ws.manufacturing;
  ws.catalog = [{ id: 'p1', kind: 'product', sku: '3001', name: '3M3 TARTÁLY', toolIds: [], note: '', attachments: [] }];
  database.prepare('UPDATE workspace SET payload=? WHERE id=?').run(JSON.stringify(ws), 'rotatech');
  assert.equal((await photo('9999999')).code, 404, 'ismeretlen cikkszám');
  const first = await photo('3001');
  assert.equal(first.status, 'saved', first.error);
  const keyBefore = (await catalogOf()).attachments[0].key;
  assert.equal((await photo('3001')).status, 'pending');
  const after = await catalogOf();
  assert.equal(after.attachments[0].key, keyBefore, 'a meglévő képet nem cseréli');
  assert.equal(after.webSuggestion.source, 'pda', 'csere jóváhagyásra vár');
  assert.ok((await get('meta')).products.find(p => p.sku === '3001').photoPending);
}
console.log(
  'PASS: MEO → áttárolásra vár gyűjtő, egy fuvar részben/egészben, úton + átvétel, kiszállítás foglalással és részszállítással, többtonnás alapanyag tört kg-mal, kétszeres könyvelés és párhuzamos kiadás kizárva, kézi keresés naplózva, leltár jogosultsággal és jóváhagyással, ellenmozgás, nyitókészlet.',
);
