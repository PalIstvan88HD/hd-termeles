// Áttekintés: ki dolgozik ma (beosztás + PDA-jelenlét), készremunkálás kollégánként, raktáros páros kizárása.
import assert from 'node:assert/strict';
import { todayStaff } from '../app/today-staff';
import { finishingSummary } from '../app/finishing-overview';
import { canonicalPhase } from '../lib/afterwork';
import { parseExport } from '../lib/model';
import { machineTeam } from '../lib/production-teams';
import { employeeKey } from '../lib/employees';
const d = '2026-12-03';
const sh = (name: string, shift: string, area: string, status = 'Beosztva') => ({
  id: name + shift,
  date: d,
  shift,
  area,
  name,
  status,
  hours: 8,
  slot: '',
});
const att = (ref: string, shift: string, status: string, lateMin = 0) => ({
  id: ref,
  kind: 'attendance',
  date: d,
  shift,
  area: 'Ferry',
  ref,
  data: { status, lateMin },
  by: '',
  updatedAt: '',
});
const s = todayStaff(
  [
    sh('Zelei Márk', 'Délelőtt', 'Ferry'),
    sh('Tál József', 'Délelőtt', 'Orex'),
    sh('Gula János', 'Délután', 'Utómunka'),
    sh('Kovács János', 'Délelőtt', 'Ferry', 'Szabadság'),
    sh('Szabó János', 'Délelőtt', 'Orex', 'Beteg'),
    sh('NEM INDUL', 'Délelőtt', 'Ferry'),
    sh('Majoros József', 'Délelőtt', 'Ferry'),
    sh('Zelei Márk', 'Délelőtt', 'Ferry', 'Szabadság'),
  ] as never,
  [
    att('Tál József', 'Délelőtt', 'sick'),
    att('Majoros József', 'Délelőtt', 'absent'),
    att('Zelei Márk', 'Délelőtt', 'late', 12),
  ] as never,
  d,
);
assert.deepEqual(
  s.working.map(p => [p.name, p.shift, p.area, p.note]),
  [
    ['Gula János', 'Délután', 'Utómunka', undefined],
    ['Zelei Márk', 'Délelőtt', 'Ferry', 'késett 12 p'],
  ],
);
assert.deepEqual(
  s.leave.map(p => p.name),
  ['Kovács János'],
);
assert.deepEqual(
  s.sick.map(p => p.name),
  ['Szabó János', 'Tál József'],
); // PDA: beteg felülírja a beosztást
assert.deepEqual(
  s.absent.map(p => p.name),
  ['Majoros József'],
); // PDA: nem jött be
// jóváhagyott szabadság a naptárból: felülírja a beosztást, beosztás nélkül is látszik; függő / lejárt nem; PDA-n jelen: dolgozik
const lv = (ref: string, from: string, to: string, approval?: string) => ({ ref, date: from, data: { to, approval } });
const s2 = todayStaff(
  [
    sh('Fazakas Mihály', 'Délelőtt', 'Raktár'),
    sh('Gula János', 'Délelőtt', 'Utómunka'),
    sh('Zelei Márk', 'Délelőtt', 'Ferry'),
  ] as never,
  [att('Zelei Márk', 'Délelőtt', 'ontime')] as never,
  d,
  [
    lv('Fazakas Mihály', '2026-12-01', '2026-12-05'),
    lv('Bálint Roland', '2026-12-03', '2026-12-03'),
    lv('Gula János', d, d, 'pending'),
    lv('Tolnai Béla', '2026-11-01', '2026-11-30'),
    lv('Zelei Márk', d, d),
  ] as never,
);
assert.deepEqual(
  s2.leave.map(p => p.name),
  ['Bálint Roland', 'Fazakas Mihály'],
);
assert.deepEqual(
  s2.working.map(p => p.name),
  ['Gula János', 'Zelei Márk'],
);
const rec = (
  employee: string,
  product: string,
  phase: string,
  qty: number,
  date = '2026-12-01',
  customer?: string,
) => ({
  date,
  arm: 'Utómunka-1',
  product,
  kind: 'Utómunka',
  qty,
  scrap: 0,
  employee,
  phase: canonicalPhase(phase),
  ...(customer ? { customer } : {}),
});
const f = finishingSummary(
  [
    rec(
      'Kovács János',
      '1M3 Állóhengeres tartály, fedéllel',
      'Dabas-készremunkálás',
      2,
      '2026-12-01',
      'WELLDAN FLOW KFT',
    ),
    rec(
      'Gula János',
      'FÉLKÉSZ 3M3 SÍKALJÚ TARTÁLY +20CM NYAK',
      'Készremunkálás-műanyag',
      3,
      '2026-12-01',
      'NÖVÉNY-HÁZ 2008 KFT',
    ),
    rec(
      'Bozsik József',
      'STX-690 l-es fűthető tartály',
      'Dabas-készremunkálás',
      0,
      '2026-12-01',
      'STX HORSEBOXES KFT.',
    ),
    rec('Gula János', 'Akna', 'Dabas-készremunkálás', 4, '2026-11-30'),
    rec('Tál József', 'Akna', 'Csomagolás', 9),
  ] as never,
  '2026-12-01',
);
assert.deepEqual(f.rows, [
  {
    employee: 'Gula János',
    product: 'FÉLKÉSZ 3M3 SÍKALJÚ TARTÁLY +20CM NYAK',
    customer: 'NÖVÉNY-HÁZ 2008 KFT',
    qty: 3,
  },
  { employee: 'Kovács János', product: '1M3 Állóhengeres tartály, fedéllel', customer: 'WELLDAN FLOW KFT', qty: 2 },
]); // 0 db kimarad, más fázis kimarad
assert.equal(f.day, 5);
assert.equal(f.month, 5); // a november 30-i nem a hónap
assert.equal(f.lastDay, '2026-12-01');
const profiles = (r: Record<string, string>) =>
  ({ employeeProfiles: Object.fromEntries(Object.entries(r).map(([n, role]) => [employeeKey(n), { role }])) }) as never;
assert.equal(
  machineTeam(profiles({ 'Bernula Tamás': 'Raktáros', 'Fazakas Mihály': 'Raktáros' }), {
    members: ['Bernula Tamás', 'Fazakas Mihály'],
  }),
  false,
);
assert.equal(
  machineTeam(profiles({ 'Zelei Márk': 'Gépkezelő', 'Czakó Benjámin': 'Raktáros' }), {
    members: ['Zelei Márk', 'Czakó Benjámin'],
  }),
  true,
);
assert.equal(
  machineTeam(profiles({ 'Bernula Tamás': 'Raktáros' }), { members: ['Bernula Tamás', 'Fazakas Mihály'] }),
  true,
); // munkakör nélküli tag: marad
const hdr = [
  'Darabszám',
  'Alkalmazott',
  'Munkalap neve',
  'Beírt darabszám',
  'Selejt',
  'Munkafázis',
  'Gép költséghely',
  'Dátum',
  'Megrendelõ',
];
const px = parseExport([
  hdr,
  [
    2,
    'Kovács János',
    '1M3 tartály',
    2,
    0,
    'Dabas-készremunkálás',
    'Utómunka-1',
    '2026. 12. 01.',
    'WELLDAN FLOW KORLÁTOLT FELELÕSSÉGÛ TÁRSASÁG',
  ],
  [1, 'Zelei Márk', 'Tartály', 1, 0, 'Szerszám szerelés', 'Ferry-1', '2026. 12. 01.', 'Valaki Kft.'],
]);
assert.equal(
  px.records.find(r => r.employee === 'Kovács János')?.customer,
  'WELLDAN FLOW KORLÁTOLT FELELŐSSÉGŰ TÁRSASÁG',
);
assert.equal(px.records.find(r => r.employee === 'Zelei Márk')?.customer, undefined); // nem utómunka: nem tároljuk
console.log('PASS: today staff from roster + PDA, finishing per colleague and product.');
