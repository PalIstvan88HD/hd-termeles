import assert from 'node:assert/strict';
import { decodeCode128Runs, decodeGray, decodeLine, encodeCode128 } from '../lib/barcode';
import {
  applyAction,
  maintenanceOrder,
  maintenanceStats,
  newMaintenanceTicket,
  newQualityCheck,
  qualityStats,
  qualityOrder,
  searchMatch,
  type FieldItem,
  type MaintenanceTicket,
  type QualityCheck,
} from '../lib/field';
import { planTaskFields, planTaskPlans, reconcile } from '../lib/field-plan';

// PDA-keresés: szórész, sorrend, ékezet, szóköz és írásjel nélkül is talál
const dn = "DN400X1500 160FF TISZT.AKNA";
for (const q of ["dn400x1500", "DN400 1500", "tiszt akna", "akna dn400", "160ff", "tisztakna"]) assert.ok(searchMatch(dn, q), q);
assert.ok(searchMatch("BOSCHUNG SZÁLLÍTÓTARTÁLY 201060100", "boschung"));
assert.ok(searchMatch("ÚSZÓTEST", "uszo"));
assert.ok(!searchMatch(dn, "dn500"));
assert.ok(!searchMatch(dn, ""));
import { staffToday } from '../app/operations-overview';

// ---- vonalkód: szintetikus fotó (méretezés, zaj, elmosás, ferde megvilágítás) ----
function render(modules: number[], px: number, noise: number, blur = 1) {
  const line: number[] = [];
  const quiet = 14 * px;
  for (let i = 0; i < quiet; i++) line.push(235);
  let dark = true;
  let pos = 0;
  for (const m of modules) {
    const from = Math.round(pos * px),
      to = Math.round((pos + m) * px);
    for (let i = from; i < to; i++) line.push(dark ? 30 : 230);
    pos += m;
    dark = !dark;
  }
  for (let i = 0; i < quiet; i++) line.push(235);
  const out = line.map((v, i) => {
    let s = 0,
      n = 0;
    for (let k = -blur; k <= blur; k++) {
      const j = Math.min(line.length - 1, Math.max(0, i + k));
      s += line[j];
      n++;
    }
    const shade = (i / line.length) * 50; // egyik oldal árnyékosabb
    return Math.max(0, Math.min(255, s / n - shade + ((Math.sin(i * 12.9898) * 43758.5453) % 1) * noise));
  });
  return Uint8ClampedArray.from(out);
}
for (const code of ['201050200', '301030100', 'TEST-123', '2010311000']) {
  for (const px of [2.6, 3, 4.6]) {
    const line = render(encodeCode128(code), px, 25);
    assert.equal(decodeLine(line), code, `Code128 ${code} @${px}px`);
    // fordítva (fejjel lefelé fotózva)
    assert.equal(decodeLine(Uint8ClampedArray.from([...line].reverse())), code, `Code128 fordítva ${code}`);
  }
}
// teljes kép: 90°-kal elforgatott címke (függőleges vonalak) – az oszlopok mentén is olvas
{
  const line = render(encodeCode128('201050200'), 3, 20);
  const h = line.length,
    w = 60,
    img = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img[y * w + x] = line[y];
  assert.equal(decodeGray(img, w, h), '201050200', 'elforgatott címke');
}
// valódi címke (TEST CS-650 fix, 2026-11-27-i telefonfotó): a fotó három sorából mért sávszélességek
for (const line of [
  '10,5,3,9,4,19,7,9,11,12,3,5,3,10,13,5,7,9,7,12,11,9,3,7,3,10,11,7,7,9,7,9,4,11,11,5,3,12,11,4,8,11,3,9,11,6,9,9,3,9,12,6,8,9,7,11,11,9,3,5,4,6,12,13,9,5,7,13,14,4,4,4,8,53',
  '9,5,4,8,4,19,7,9,12,11,3,5,3,9,14,4,8,9,7,11,11,9,3,7,4,9,11,7,7,9,8,9,3,11,11,5,3,11,12,4,8,11,3,9,11,5,9,9,3,9,12,7,7,9,7,11,11,9,3,5,3,7,11,14,9,5,7,13,13,5,3,5,7,55',
])
  assert.equal(decodeCode128Runs(line.split(',').map(Number)), '202040002', 'valódi címke');
// zaj, vonalkód nélkül: nem talál ki eredményt
assert.equal(decodeLine(Uint8ClampedArray.from({ length: 900 }, (_, i) => (Math.sin(i * 7.1) * 1e4) % 255)), null);

// ---- MEO munkafolyamat ----
const at = '2026-11-27T08:00:00.000Z';
const base = {
  sku: '201050200',
  product: 'TEST 3M3 SÍKALJÚ TARTÁLY',
  qty: 2,
  defect: '',
  note: '',
  team: 'A',
  people: [],
  photos: [],
};
assert.throws(() => newQualityCheck({ ...base, result: 'repair' }, 'MEO', at), /hibát/);
const ok = newQualityCheck({ ...base, result: 'ok' }, 'MEO', at);
assert.equal(ok.queue, 'warehouse');
const rep = newQualityCheck({ ...base, result: 'repair', defect: 'Sorja' }, 'MEO', at);
assert.equal(rep.queue, 'afterwork');
const started = applyAction('quality', rep, { action: 'progress' }, 'Utómunkás', at);
assert.equal(started.status, 'progress');
const fixed = applyAction('quality', started, { action: 'done', note: 'lecsiszolva' }, 'Utómunkás', at);
assert.deepEqual([fixed.queue, fixed.status, fixed.repaired], ['warehouse', 'open', true], 'javítva → raktári gyűjtő');
const stored = applyAction('quality', fixed, { action: 'done' }, 'Raktáros', at);
assert.equal(stored.status, 'done');
const talk = applyAction('quality', rep, { action: 'message', text: 'Melyik oldalon?' }, 'Vezető', at);
assert.equal(talk.messages.length, 1);
const scrap = newQualityCheck({ ...base, result: 'scrap', defect: 'Lyuk', qty: 1 }, 'MEO', at);
assert.equal(scrap.queue, 'scrap');
const item = (d: QualityCheck, n: number): FieldItem<QualityCheck> => ({
  id: 'q' + n,
  kind: 'quality',
  no: n,
  createdAt: at,
  updatedAt: at,
  by: 'MEO',
  data: d,
});
const st = qualityStats([item(ok, 1), item(rep, 2), item(scrap, 3)], '2026-11-27', '2026-11-27');
assert.deepEqual([st.total, st.ok, st.repair, st.scrap], [5, 2, 2, 1]);
assert.equal(st.defects[0].name, 'Sorja');
assert.equal(Math.round(st.okRate!), 40);

// ---- karbantartási bejelentés ----
const t1 = newMaintenanceTicket(
  { category: 'machine', asset: 'Ferry-2', faultType: 'Elektromos hiba', description: 'Nem forog a kar', photos: [] },
  'Gépkezelő',
  at,
  1,
);
assert.deepEqual([t1.status, t1.priority], ['new', 'normal']);
const urgent = applyAction('maintenance', t1, { action: 'priority', priority: 'urgent' }, 'Karbantartás vezető', at);
const working = applyAction('maintenance', urgent, { action: 'progress' }, 'Karbantartó', at);
assert.equal(working.assignee, 'Karbantartó', 'aki elkezdi, az a felelős');
const done = applyAction(
  'maintenance',
  working,
  { action: 'done', note: 'relé csere' },
  'Karbantartó',
  '2026-11-27T10:30:00.000Z',
);
assert.equal(done.doneNote, 'relé csere');
assert.throws(() => applyAction('quality', ok, { action: 'schedule' }, 'x', at), 'MEO-tételt nem lehet ütemezni');
const m = (d: MaintenanceTicket, n: number, c = at): FieldItem<MaintenanceTicket> => ({
  id: 'm' + n,
  kind: 'maintenance',
  no: n,
  createdAt: c,
  updatedAt: c,
  by: 'x',
  data: d,
});
const list = [
  m(done, 1),
  m({ ...t1, rank: 5 }, 2),
  m({ ...t1, priority: 'urgent', rank: 9 }, 3),
  m({ ...t1, rank: 2 }, 4),
].sort(maintenanceOrder);
assert.deepEqual(
  list.map(i => i.no),
  [3, 4, 2, 1],
  'sürgős elöl, utána a vezető sorrendje, a kész a végén',
);
const ms = maintenanceStats([m(done, 1), m(t1, 2)], '2026-11-27', '2026-11-27');
assert.deepEqual([ms.total, ms.open, ms.done, ms.medianHours], [2, 1, 1, 2.5]);
// ---- határidő és prioritás (gépen felvitt feladat), MEO-sorrend ----
{
  const due = applyAction('maintenance', t1, { action: 'due', due: '2026-11-30' }, 'Vezető', at);
  assert.equal(due.due, '2026-11-30');
  assert.equal(
    applyAction('maintenance', due, { action: 'due', due: '' }, 'Vezető', at).due,
    undefined,
    'határidő törölhető',
  );
  const q = applyAction('quality', rep, { action: 'priority', priority: 'urgent' }, 'Vezető', at);
  assert.equal(q.priority, 'urgent', 'MEO-tétel is priorizálható');
  const sorted = [
    item({ ...ok, due: '2026-12-05' }, 1),
    item({ ...ok, priority: 'urgent' }, 2),
    item({ ...ok, due: '2026-11-28' }, 3),
  ].sort(qualityOrder);
  assert.deepEqual(
    sorted.map(i => i.no),
    [2, 3, 1],
    'sürgős, majd a korábbi határidő',
  );
  const withDue = [m({ ...t1, due: '2026-12-01', rank: 1 }, 1), m({ ...t1, due: '2026-11-28', rank: 9 }, 2)].sort(
    maintenanceOrder,
  );
  assert.deepEqual(
    withDue.map(i => i.no),
    [2, 1],
    'azonos prioritáson a korábbi határidő előbb',
  );
}
// ---- öntéstervi szerszámcsere → karbantartási feladat ----
{
  const plan: any = {
    id: 'p1',
    date: '2026-11-28',
    arm: 'Orex-3',
    side: '1. oldal',
    product: 'CS-650 Fix',
    mold: 'F-12 forma',
    qty: 7,
    change: true,
    note: '',
    prep: 'Előkészítendő',
    done: false,
  };
  const plans = [
    plan,
    { ...plan, id: 'p2', change: false },
    { ...plan, id: 'p3', date: '2026-12-10' },
    { ...plan, id: 'p4', prepHidden: true },
  ];
  assert.deepEqual(
    planTaskPlans({ plans } as any, '2026-11-27').map(p => p.id),
    ['p1'],
    'csak a közeli, látható szerszámcserék',
  );
  const f = planTaskFields(plan, '2026-11-27');
  assert.equal(f.due, '2026-11-28');
  assert.equal(f.priority, 'high', 'holnapi csere: magas prioritás');
  assert.equal(f.asset, 'F-12 forma');
  const task = { ...newMaintenanceTicket({ ...f, photos: [] }, 'Öntésterv', at, 1), source: 'plan:p1' };
  assert.equal(reconcile(task, plan, '2026-11-27', at), null, 'változatlan terv: nincs teendő');
  assert.match(
    reconcile(task, { ...plan, arm: 'Orex-1' }, '2026-11-27', at)!.description,
    /Orex-1/,
    'a feladat követi a tervet',
  );
  assert.equal(
    reconcile(task, { ...plan, prep: 'Előkészítve' }, '2026-11-27', at)!.status,
    'done',
    'Forma-előkészítésben kész → kész',
  );
  assert.equal(reconcile(task, { ...plan, prep: 'Folyamatban' }, '2026-11-27', at)!.status, 'progress');
  assert.equal(reconcile(task, undefined, '2026-11-27', at)!.status, 'rejected', 'a csere kikerült a tervből');
  assert.equal(
    reconcile({ ...task, status: 'done' }, undefined, '2026-11-27', at),
    null,
    'a kész feladat nem változik',
  );
}
// ---- utólagos javítás (gépen) ----
{
  const q = newQualityCheck({ ...base, result: 'ok' }, 'MEO', at);
  const same = applyAction('quality', q, { action: 'edit', patch: { qty: q.qty, serial: '' } }, 'Vezető', at);
  assert.equal(same, q, 'változatlan mezők: nincs módosítás');
  const s1 = applyAction('quality', q, { action: 'edit', patch: { serial: ' d12723/1//1 ', note: 'x' } }, 'Vezető', at);
  assert.equal(s1.serial, 'D12723/1//1');
  assert.equal(s1.stockRev, undefined, 'azonosító/leírás nem érinti a készletet');
  assert.match(s1.events.at(-1)!.text, /Egyedi azonosító: — → D12723/);
  assert.throws(() => applyAction('quality', q, { action: 'edit', patch: { result: 'scrap' } }, 'V', at), /hibát/);
  const s2 = applyAction('quality', q, { action: 'edit', patch: { result: 'repair', defect: 'Sorja', qty: 3 } }, 'V', at);
  assert.equal(s2.queue, 'afterwork');
  assert.equal(s2.status, 'open');
  assert.equal(s2.stockRev, 1, 'darab/minősítés módosítása új raktári könyvelést kér');
  assert.equal(applyAction('quality', s2, { action: 'edit', patch: { product: 'Más' } }, 'V', at).stockRev, 2);
  assert.throws(() => applyAction('maintenance', newMaintenanceTicket({ category: 'machine', asset: 'A', faultType: 'x', description: 'abcd', photos: [] }, 'K', at, 1), { action: 'edit', patch: { qty: 2 } }, 'V', at));
}
// ---- Áttekintés: mai létszám a műszakbeosztásból ----
{
  const sh = (name: string, status: string, shift = 'Délelőtt', date = '2026-12-01') => ({
    id: name + status + shift,
    date,
    shift,
    area: 'Ferry',
    slot: '1',
    name,
    status,
    hours: 8,
    actual: null,
  });
  const st = staffToday(
    [
      sh('Anna', 'Beosztva'),
      sh('Béla', 'Beosztva', 'Délután'),
      sh('Béla', 'Szabadság'), // ugyanaz a nap: a munkavégzés számít
      sh('Cili', 'Szabadság'),
      sh('Dani', 'Beteg'),
      sh('Edit', 'Próbanap', 'Délután'),
      sh('Feri', 'Beosztva', 'Délelőtt', '2026-12-02'),
    ],
    '2026-12-01',
  );
  assert.deepEqual(st, { working: 3, am: 1, pm: 2, other: 0, leave: 1, sick: 1 });
}
console.log(
  'PASS: barcode (Code128 scaled/noisy/reversed/rotated, no false read), MEO queues (ok→raktár, javítás→utómunka→raktár, selejt), messages, maintenance priority/rank/assign/done, stats.',
);
