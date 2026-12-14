// @ts-nocheck -- integrációs teszt: műszakvezetés (PIN, jelenlét → beosztás, szabadság, visszajelzés) memóriabeli adatbázison.
import assert from 'node:assert/strict';
import { database } from './testing/release-env';
import { GET, POST } from '../app/api/lead/route';
import { readWorkspace } from '../lib/server-workspace';
import { leadDates, leaveBalance, leadSummary, currentShift } from '../lib/lead';

globalThis.testAuthorized = true;
const sh = (id, date, name, area = 'Ferry', status = 'Beosztva') => ({
  id, date, shift: 'Délelőtt', area, slot: '', name, status, hours: 8, actual: null,
});
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run(
  'rotatech',
  JSON.stringify({
    plans: [{ id: 'p1', date: '2026-12-02', arm: 'Ferry-1', side: 'A', product: '3M3 TARTÁLY', mold: 'F1', qty: 7, change: false, note: '', prep: 'Előkészítendő', done: false }],
    shifts: [sh('s1', '2026-12-02', 'Kiss Anna'), sh('s2', '2026-12-03', 'Kiss Anna'), sh('s3', '2026-12-04', 'Kiss Anna'), sh('s4', '2026-12-02', 'Nagy Béla', 'Raktár')],
    imports: [], products: [], employees: ['Kiss Anna', 'Nagy Béla'], settings: { am: 8, pm: 8 }, audit: [], weeks: {},
  }),
  1,
);
const req = (url, method, body, cookie) =>
  new Request('https://test' + url, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body && JSON.stringify(body),
  });
let cookie = '';
const post = async body => {
  const r = await POST(req('/api/lead', 'POST', body, cookie));
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, ...(await r.json()) };
};
const day = async d => {
  const r = await GET(req('/api/lead?date=' + d, 'GET', undefined, cookie));
  return { status: r.status, ...(await r.json()) };
};
const shifts = async () => (await readWorkspace()).shifts;

// ---- tiszta függvények ----
assert.deepEqual(leadDates('2026-12-24', '2026-12-28'), ['2026-12-28'], 'ünnep, pihenőnap, hétvége nem számít');
assert.deepEqual(leadDates('2026-12-11', '2026-12-14'), ['2026-12-11', '2026-12-12', '2026-12-14'], 'áthelyezett munkanap számít');
const bal = leaveBalance('A', '2026', 20, [{ date: '2026-03-02', name: 'A', status: 'Szabadság' }], [{ date: '2026-03-02', ref: 'A', data: { to: '2026-03-04' } }], '2026-03-03');
assert.deepEqual(bal, { allowance: 20, used: 2, planned: 1, pending: 0, left: 17 }, 'átfedő nap egyszer számít');
assert.equal(currentShift(new Date('2026-12-02T12:59:00Z')), 'Délelőtt'); // 13:59 Budapest
assert.equal(currentShift(new Date('2026-12-02T13:00:00Z')), 'Délután'); // 14:00 Budapest

// ---- PIN nélkül nyitott, PIN után zárt ----
assert.equal((await day('2026-12-02')).status, 200, 'PIN nélkül olvasható');
assert.equal((await post({ op: 'pin', pin: '12' })).status, 400, 'túl rövid PIN');
assert.equal((await post({ op: 'pin', pin: '4321' })).status, 200);
const locked = await day('2026-12-02');
assert.equal(locked.status, 403);
assert.equal(locked.locked, true);
assert.equal((await post({ op: 'unlock', pin: '0000' })).status, 403, 'hibás PIN');
assert.equal((await post({ op: 'unlock', pin: '4321' })).status, 200);
assert.ok(cookie.startsWith('hd_lead='), 'belépőjegy süti');
const d = await day('2026-12-02');
assert.equal(d.status, 200);
assert.deepEqual(d.roster.map(r => [r.name, r.tab]), [['Kiss Anna', 'Ferry'], ['Nagy Béla', 'Utómunka']], 'raktáros az Utómunka fülön');
assert.equal(d.plans[0].product, '3M3 TARTÁLY');

// ---- PIN: a belépőjegy a PIN megváltoztatásáig érvényes (nem 12 óráig) ----
assert.ok(Number(cookie.split('=')[1].split('.')[0]) > Date.now() + 365 * 864e5, 'hosszú lejárat');

// ---- műszakátadás: átadó/átvevő mentése, visszamenőleges lista ----
const ho = await post({ op: 'save', record: { kind: 'handover', date: '2026-12-02', shift: 'Délelőtt', area: 'Ferry', data: { checks: {}, note: 'ok', done: true, giver: ['Kiss Anna'], taker: ['Nagy Béla'] } } });
assert.equal(ho.status, 200, JSON.stringify(ho));
const hist = await (await GET(req('/api/lead?view=handovers&area=Ferry&until=2026-12-20', 'GET', undefined, cookie))).json();
assert.deepEqual(hist.records.map(r => [r.date, r.data.giver, r.data.taker]), [['2026-12-02', ['Kiss Anna'], ['Nagy Béla']]]);
assert.equal((await GET(req('/api/lead?view=handovers&area=Ferry&until=2026-12-20', 'GET'))).status, 403, 'PIN nélkül zárt');
assert.ok(Array.isArray(d.rosterNext), 'a következő nap beosztása is jön');
const auto = (await day('2026-12-02')).records.filter(x => x.kind === 'attendance');
assert.deepEqual(auto.map(x => [x.ref, x.data.status]), [['Kiss Anna', 'ontime']], 'lezárt átadás: átadó alapból időben');

// ---- áthelyezés: meglévő beosztás másik gépre / műszakra, új kolléga beugróként ----
assert.equal((await post({ op: 'move', date: '2026-12-03', name: 'Kiss Anna', area: 'Orex', shift: 'Délután' })).status, 200);
const moved = (await shifts()).find(s => s.id === 's2');
assert.deepEqual([moved.area, moved.shift, moved.moved], ['Orex', 'Délután', true]);
assert.equal((await post({ op: 'move', date: '2026-12-03', name: 'Nagy Béla', area: 'Ferry', shift: 'Délelőtt' })).status, 200);
assert.ok((await shifts()).some(s => s.date === '2026-12-03' && s.name === 'Nagy Béla' && s.area === 'Ferry'), 'beugró rögzítve');
assert.equal((await post({ op: 'move', date: '2026-12-03', name: 'Kiss Anna', area: 'Hold', shift: 'Délután' })).status, 400, 'ismeretlen terület');

// ---- jelenlét: beteg → beosztás „Beteg”, vissza → „Beosztva” ----
const att = (status, extra = {}) =>
  post({ op: 'save', record: { kind: 'attendance', date: '2026-12-02', shift: 'Délelőtt', area: 'Ferry', ref: 'Kiss Anna', data: { status, lateMin: 0, starter: false, ppe: null, note: '', ...extra } } });
let r = await att('sick');
assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(r.synced, 1);
assert.equal((await shifts()).find(s => s.id === 's1').status, 'Beteg');
r = await att('late', { lateMin: 15, starter: true, ppe: 'bad' });
assert.equal((await shifts()).find(s => s.id === 's1').status, 'Beosztva', 'betegség visszavonva');
assert.equal((await day('2026-12-02')).records.filter(x => x.kind === 'attendance').length, 1, 'egy kolléga egy rekord');

// ---- szabadság: beosztás „Szabadság”, keret levonás, törlés vissza ----
assert.equal((await post({ op: 'allowance', year: '2026', name: 'Kiss Anna', days: 20 })).status, 200);
r = await post({ op: 'save', record: { kind: 'leave', date: '2026-12-03', ref: 'Kiss Anna', data: { to: '2026-12-04', note: 'család' } } });
assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(r.record.data.days, 2);
assert.equal(r.record.data.approval, 'pending', 'PDA-kérelem jóváhagyásra vár');
const statuses = async () => (await shifts()).filter(s => s.name === 'Kiss Anna').map(s => s.status);
assert.deepEqual(await statuses(), ['Beosztva', 'Beosztva', 'Beosztva'], 'jóváhagyás előtt a beosztás nem változik');
let kb = (await day('2026-12-02')).leave.find(b => b.name === 'Kiss Anna');
assert.equal(kb.left, 20);
assert.equal(kb.pending, 2);
const edit = p => post({ op: 'leave-edit', id: r.record.id, ref: 'Kiss Anna', date: '2026-12-03', to: '2026-12-04', note: 'család', approval: 'approved', ...p });
let e = await edit({});
assert.equal(e.status, 200, JSON.stringify(e));
assert.equal(e.record.data.decidedBy, 'operator@example.invalid');
assert.deepEqual(await statuses(), ['Beosztva', 'Szabadság', 'Szabadság'], 'jóváhagyva → beosztás');
kb = (await day('2026-12-02')).leave.find(b => b.name === 'Kiss Anna');
assert.equal(kb.left, 18);
assert.equal(kb.pending, 0);
e = await edit({ to: '2026-12-03' }); // gépen javított időszak
assert.equal(e.record.data.days, 1);
assert.deepEqual(await statuses(), ['Beosztva', 'Szabadság', 'Beosztva'], 'szűkített időszak követi');
e = await edit({ to: '2026-12-04', approval: 'rejected' });
assert.deepEqual(await statuses(), ['Beosztva', 'Beosztva', 'Beosztva'], 'elutasítva → vissza');
assert.equal((await day('2026-12-02')).leave.find(b => b.name === 'Kiss Anna').left, 20);
assert.equal((await edit({ to: '2026-12-01' })).status, 400, 'fordított időszak a gépen');
await edit({});
assert.equal((await post({ op: 'save', record: { kind: 'leave', date: '2026-12-05', ref: 'Kiss Anna', data: { to: '2026-12-04', note: '' } } })).status, 400, 'fordított időszak');
assert.equal((await post({ op: 'delete', id: r.record.id })).status, 200);
assert.deepEqual((await shifts()).filter(s => s.name === 'Kiss Anna').map(s => s.status), ['Beosztva', 'Beosztva', 'Beosztva']);

// ---- öntésterv-visszajelzés és munkalap, gépi nyugtázás ----
r = await post({ op: 'save', record: { kind: 'change', date: '2026-12-02', shift: 'Délelőtt', area: 'Ferry', data: { type: 'mold-moved', arm: 'Ferry-1', toArm: 'Ferry-2', product: '3M3 TARTÁLY', note: '' } } });
assert.equal(r.status, 200);
const ws = await post({ op: 'save', record: { kind: 'worksheet', date: '2026-12-02', shift: 'Délelőtt', area: 'Ferry', data: { arm: 'Ferry-3', product: 'AKNA', sku: '', qty: 4, note: 'sürgős' } } });
assert.equal(ws.status, 200);
let desk = await (await GET(req('/api/lead?view=desk&from=2026-12-01&to=2026-12-31', 'GET'))).json();
assert.equal(desk.summary.openChanges, 1);
assert.equal(desk.summary.openWorksheets, 1);
assert.equal(desk.summary.late, 1);
assert.equal(desk.summary.lateMin, 15);
assert.equal(desk.summary.ppeMissing, 1);
assert.equal(desk.summary.starters, 1);
assert.equal((await post({ op: 'status', id: ws.record.id, status: 'done', reply: 'MLAP-12' })).status, 200);
desk = await (await GET(req('/api/lead?view=desk&from=2026-12-01&to=2026-12-31', 'GET'))).json();
assert.equal(desk.summary.openWorksheets, 0);
assert.deepEqual(leadSummary([]).people, []);

// ---- zárolás: mentés nem megy belépőjegy nélkül ----
await post({ op: 'lock' });
cookie = '';
assert.equal((await att('ontime')).status, 403);
console.log('lead tests ok');
import { isPersonName } from '../lib/lead';
for (const n of ['Kiss Anna', 'Csinosné Antal Andrea', 'Tóth Csaba Gábor']) assert.ok(isPersonName(n), n);
for (const n of ['NEM INDUL', 'Keresünk', 'Karbantartás', 'SZABADSÁG', 'PRÓBANAPOS']) assert.ok(!isPersonName(n), n);

// ---- havi összesítő ----
import { monthlySummary, monthlyPDF } from '../lib/lead-report';
{
  const sh2 = (date, name, status, hours = 8, actual = null) => ({ date, name, status, hours, actual });
  const rows = monthlySummary(
    '2026-12',
    ['Kiss Anna', 'NEM INDUL'],
    [sh2('2026-12-01', 'Kiss Anna', 'Beosztva', 8, 10), sh2('2026-12-02', 'Kiss Anna', 'Beteg'), sh2('2026-12-03', 'Kiss Anna', 'Szabadság'), sh2('2026-11-30', 'Kiss Anna', 'Beosztva')],
    [
      { ref: 'Kiss Anna', date: '2026-12-03', data: { to: '2026-12-04', note: '', days: 2, approval: 'approved' } },
      { ref: 'Kiss Anna', date: '2026-12-07', data: { to: '2026-12-07', note: '', days: 1, approval: 'pending' } },
    ],
    [{ kind: 'attendance', ref: 'Kiss Anna', date: '2026-12-01', data: { status: 'late', lateMin: 12 } }],
    { 'Kiss Anna': 20 },
    '2026-12-05',
    { 'Kiss Anna': 15 },
  );
  assert.equal(rows.length, 1, 'helyőrző kimarad');
  assert.deepEqual(rows[0], { name: 'Kiss Anna', workDays: 1, hours: 10, leave: 2, sick: 1, absent: 0, late: 1, lateMin: 12, left: 18, sickLeft: 14 });
  const pdf = await monthlyPDF('2026-12', rows, 'teszt');
  assert.ok(pdf.length > 1000);
  console.log('monthly ok');
}

// ---- MEO receptúra-ellenőrzés (PIN nélkül) ----
import { recipeStatus } from '../lib/lead';
{
  const rec = (arm, data) => post({ op: 'recipe', record: { date: '2026-12-02', machine: 'Ferry', arm, data: { product: '3M3 TARTÁLY', t1: null, t2: null, rotSmall: null, rotLarge: null, note: '', ...data } } });
  assert.equal((await rec('Ferry-1', { result: 'deviation' })).status, 400, 'eltérés érték/megjegyzés nélkül');
  let x = await rec('Ferry-1', { result: 'deviation', t1: 14, t2: 9.5, rotSmall: 6, rotLarge: 9 });
  assert.equal(x.status, 200, JSON.stringify(x));
  x = await rec('Ferry-1', { result: 'ok', t1: 15, t2: 10, rotSmall: 6, rotLarge: 9 });
  const g = await (await GET(req('/api/lead?view=recipe&date=2026-12-02', 'GET'))).json();
  assert.equal(g.records.length, 1, 'karonként napi egy rekord');
  assert.equal(g.records[0].data.t1, 15);
  assert.deepEqual(g.plans.map(p => p.arm), ['Ferry-1']);
  assert.deepEqual(recipeStatus(['Ferry-1', 'Orex-2'], g.records), { planned: 2, checked: 1, deviations: 0, missing: ['Orex-2'] });
  assert.equal((await post({ op: 'delete', id: g.records[0].id })).status, 200);
}
console.log('recipe ok');

// ---- profilkép kivágás (arcra igazítás) ----
import { clamp, initialCrop } from '../app/photo-cropper';
{
  const p = initialCrop(1000, 2000); // álló kép: felső rész
  assert.equal(p.zoom, 1);
  assert.equal(p.cx, 500);
  assert.ok(p.cy < 1000 && p.cy >= 500, 'álló képen a fej felé tolva: ' + p.cy);
  const f = initialCrop(1000, 2000, { x: 400, y: 300, width: 200, height: 240 });
  assert.ok(f.zoom > 1.5, 'arcra nagyít');
  assert.equal(f.cx, 500);
  const half = 1000 / f.zoom / 2;
  assert.ok(f.cy - half <= 300 && f.cy + half >= 540, 'az arc a kivágásban');
  assert.deepEqual(clamp(1000, 800, { cx: -50, cy: 5000, zoom: 9 }), { zoom: 4, cx: 100, cy: 700 }, 'képen belül marad');
  console.log('crop ok');
}

// ---- Műszakvezetői teljesítés
import { leadCompliance, type DutyPerson, type LeadRecord as LR } from '../lib/lead';
{
  const roster: DutyPerson[] = [
    { date: '2026-11-30', shift: 'Délelőtt', tab: 'Ferry', name: 'Kiss Anna', status: 'Beosztva' },
    { date: '2026-11-30', shift: 'Délelőtt', tab: 'Ferry', name: 'Nagy Béla', status: 'Szabadság' },
    { date: '2026-11-30', shift: 'Délután', tab: 'Orex', name: 'Tóth Csaba', status: 'Beosztva' },
    { date: '2026-12-01', shift: 'Délelőtt', tab: 'Ferry', name: 'Kiss Anna', status: 'Beosztva' },
    { date: '2026-12-02', shift: 'Délelőtt', tab: 'Ferry', name: 'Kiss Anna', status: 'Beosztva' },
  ];
  const rec = (kind: 'handover' | 'attendance', date: string, shift: string, area: string, ref: string, data: object): LR =>
    ({ id: kind + date + shift + area + ref, kind, date, shift, area, ref, by: 'Vezető Vera', createdAt: '', updatedAt: '', status: 'open', reply: '', data }) as LR;
  const records = [
    rec('handover', '2026-11-30', 'Délelőtt', 'Ferry', '', { checks: {}, note: '', done: true }),
    rec('attendance', '2026-11-30', 'Délelőtt', 'Ferry', 'Kiss Anna', { status: 'ontime' }),
    rec('handover', '2026-11-30', 'Délután', 'Orex', '', { checks: {}, note: '', done: false }),
  ];
  const rows = leadCompliance(roster, records, '2026-12-01', 'Délelőtt');
  assert.deepEqual(
    rows.map(r => [r.date, r.shift, r.state]),
    [
      ['2026-12-01', 'Délelőtt', 'running'],
      ['2026-11-30', 'Délelőtt', 'ok'],
      ['2026-11-30', 'Délután', 'missing'],
    ],
    'jövő nap kimarad, szabadságos nem kell, le nem zárt átadás hiányos',
  );
  assert.deepEqual(rows[2].slots, [{ tab: 'Orex', handover: false, checked: 0, people: 1 }]);
  assert.equal(leadCompliance(roster, records, '2026-12-01', 'Délután')[0].state, 'missing', 'délután a délelőtti műszak már lezárandó');
  assert.deepEqual(rows[1].by, ['Vezető Vera']);
  console.log('compliance ok');
}
{
  const r: DutyPerson[] = [{ date: '2026-11-02', shift: 'Délelőtt', tab: 'Ferry', name: 'Kiss Anna', status: 'Beosztva' }];
  assert.equal(leadCompliance(r, [], '2026-12-01', 'Délelőtt', '2026-11-30').length, 0, 'a bevezetés előtti nap nem hiányos');
}

// ---- Szabadság- és betegnaptár (gép): napi beállítás, szakaszok összefűzése és bontása, beteg
import { splitLeave } from '../lib/lead';
{
  assert.deepEqual(splitLeave('2027-03-01', '2027-03-05', '2027-03-03'), [
    { from: '2027-03-01', to: '2027-03-02' },
    { from: '2027-03-04', to: '2027-03-05' },
  ]);
  assert.deepEqual(splitLeave('2027-03-05', '2027-03-08', '2027-03-05'), [{ from: '2027-03-08', to: '2027-03-08' }], 'hétvégén át');
  const set = (date, type) => post({ op: 'absence-day', ref: 'Tóth Csaba', date, type });
  const view = async () => {
    const r = await GET(req('/api/lead?view=absences&month=2027-03', 'GET', undefined, cookie));
    return r.json();
  };
  const ranges = async () => (await view()).leaves.filter(l => l.ref === 'Tóth Csaba').map(l => l.date + '..' + l.data.to).sort();
  for (const d of ['2027-03-01', '2027-03-02', '2027-03-04', '2027-03-03', '2027-03-05']) assert.equal((await set(d, 'leave')).ok, true);
  assert.deepEqual(await ranges(), ['2027-03-01..2027-03-05'], 'egymás melletti napok egy szakaszba fűzve');
  assert.equal((await set('2027-03-06', 'leave')).status, 400, 'szombatra nem');
  await set('2027-03-03', 'sick');
  assert.deepEqual(await ranges(), ['2027-03-01..2027-03-02', '2027-03-04..2027-03-05'], 'beteg nap kibontja a szakaszt');
  assert.deepEqual((await view()).sick.filter(s => s.ref === 'Tóth Csaba').map(s => s.date), ['2027-03-03']);
  await set('2027-03-03', '');
  assert.deepEqual((await view()).sick.filter(s => s.ref === 'Tóth Csaba'), [], 'törlés: nincs beteg');
  await set('2027-03-01', '');
  assert.deepEqual(await ranges(), ['2027-03-02..2027-03-02', '2027-03-04..2027-03-05']);
  console.log('absence calendar ok');
}

// ---- HR e-mail cím a havi összesítő Outlook-gombjához ----
{
  const p = async body => (await POST(req('/api/lead', 'POST', body, cookie))).status;
  assert.equal(await p({ op: 'hr-email', email: 'nem email' }), 400);
  assert.equal(await p({ op: 'hr-email', email: 'a@b.hu?cc=x@y.hu' }), 400, 'mailto-befecskendezés tiltva');
  assert.equal(await p({ op: 'hr-email', email: 'hr@example.hu' }), 200);
  const dk = await (await GET(req('/api/lead?view=desk&from=2026-12-01&to=2026-12-01', 'GET'))).json();
  assert.equal(dk.hrEmail, 'hr@example.hu');
  assert.equal(await p({ op: 'hr-email', email: '' }), 200, 'törölhető');
  console.log('hr email ok');
}
