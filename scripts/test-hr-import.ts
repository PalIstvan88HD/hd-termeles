// Személyzeti adattábla átvétele: névillesztés, új kolléga, munkakör-leképezés, a meglévő munkakör megmarad, HR-adatok,
// érzékeny adat kimarad; az Iroda részlegbe a nem termelési munkakörök illenek.
import assert from 'node:assert/strict';
import { matchEmployee, planHrImport, programRole } from '../lib/hr-import';
import { roleFits, shiftEligibility } from '../lib/employee-profiles';
import type { State } from '../lib/model';

assert.equal(programRole('Műanyag termékgyártó gépkezelő'), 'Gépkezelő');
assert.equal(programRole('Műanyag-termékgyártó gépkezelő'), 'Gépkezelő');
assert.equal(programRole('Műanyag hegesztő'), 'Utómunkás');
assert.equal(programRole('Termelés vezető'), 'Termelésvezető');
assert.equal(programRole('Minőségirányítási vezető'), 'Minőségügyi vezető');
assert.equal(programRole('Műszaki értékesítő'), 'Műszaki értékesítő');
assert.equal(matchEmployee(['Fazakas Mihály', 'Kovács János'], 'Fazakas Mihály Zsolt'), 'Fazakas Mihály');
assert.equal(matchEmployee(['Székely Gábor'], 'Székely Attila'), null);

const state = {
  plans: [], shifts: [], weeks: {}, imports: [], products: [], settings: { am: 8, pm: 8 }, audit: [],
  employees: ['Fazakas Mihály', 'Bernula Tamás'],
  employeeProfiles: { 'bernula tamás': { role: 'Gépkezelő', shiftCount: 2 } },
  inactiveEmployees: ['fazakas mihály'],
} as unknown as State;
const { state: next, report } = planHrImport(state, [
  { Név: 'Bernula Tamás', 'Munkakör (munkaszerződés)': 'Raktáros', Munkarend: '6:30 - 15:00', 'Születési dátum': '1985-03-04T23:00:00Z', Telefonszám: '0670', 'Bankszámlaszám': '1177' },
  { Név: 'Fazakas Mihály Zsolt', 'Munkakör (munkaszerződés)': 'Raktáros', 'Közvetlen felettes': 'Műszakvezető', Munkarend: '5:30 - 14:00, 13:30 - 22:00', Státusz: 'Aktív', 'Belépés dátuma': '2022-10-23T22:00:00Z' },
  { Név: 'Bene Gabriella', 'Munkakör (munkaszerződés)': 'Irodavezető', 'Közvetlen felettes': 'Ügyvezető', Munkarend: 'Kötetlen', 'Próbaidő vége': '2013-11-30T23:00:00Z' },
]);
assert.deepEqual(report.added, ['Bene Gabriella']);
assert.deepEqual(report.renamed, [['Fazakas Mihály', 'Fazakas Mihály Zsolt']]);
const p = next.employeeProfiles!;
assert.equal(p['bernula tamás'].role, 'Gépkezelő', 'meglévő munkakör marad');
assert.equal(p['bernula tamás'].shiftCount, 2, 'meglévő műszakrend marad');
assert.equal(p['bernula tamás'].birthday, '1985-03-05', 'UTC → Budapest nap');
assert.equal(p['bernula tamás'].hr!['Telefonszám'], '0670');
assert.ok(!JSON.stringify(next).includes('1177'), 'bankszámla nem kerül át');
assert.equal(p['fazakas mihály'].role, 'Raktáros', 'üres munkakör kitöltve');
assert.equal(p['fazakas mihály'].shiftCount, 2);
assert.equal(p['fazakas mihály'].joined, '2022-10-24');
assert.ok(!next.inactiveEmployees!.includes('fazakas mihály'), 'aktív lett');
assert.deepEqual(p['bene gabriella'], { role: 'Irodavezető', shiftCount: 1, managerRole: 'Ügyvezető', hr: { 'Munkakör (munkaszerződés)': 'Irodavezető', Munkarend: 'Kötetlen', 'Próbaidő vége': '2013-12-01' } });
assert.ok(next.jobRoles!.includes('Irodavezető') && next.jobRoles!.includes('Ügyvezető'));
assert.ok(next.employees.includes('Bene Gabriella'));

// Iroda részleg
assert.ok(roleFits('Iroda', 'Irodavezető'));
assert.ok(!roleFits('Iroda', 'Gépkezelő'));
assert.equal(shiftEligibility(next, 'Bene Gabriella', 'Iroda', 'Délelőtt'), '');
assert.equal(shiftEligibility(next, 'Bene Gabriella', 'Ferry', 'Délelőtt'), '', 'kézzel bármelyik pozícióba tehető');
console.log('hr import ok');
// jelenléti ív: szakaszok hétvégén/ünnepen át, névillesztés
import { leaveRanges, matchSheetName } from '../lib/hr-import';
import { isWorkday } from '../lib/lead';
const r = leaveRanges('2026-12', [4, 7, 8, 9, 10, 11, 14, 17, 21], isWorkday);
assert.deepEqual(r[0], { from: '2026-12-04', to: '2026-12-11' }, 'péntek–hétvége–hétfő egybe');
assert.ok(r.some(x => x.from === '2026-12-14' && x.to === '2026-12-14'), 'kihagyott nap (15) bont');
assert.equal(matchSheetName(['Rőth Dorina', 'Gula János'], 'K.Rőth Dorina'), 'Rőth Dorina');
assert.equal(matchSheetName(['Rőth Dorina', 'Gula János'], 'Gula János '), 'Gula János');
assert.equal(matchSheetName(['Rőth Dorina'], 'Pergel Anikó'), null);
console.log('leave sheet ok');
