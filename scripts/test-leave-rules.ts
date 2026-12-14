// Éves szabadság- és betegkeret (Mt. 116–121., 126. §): életkor, fiatal, gyermek, időarányosítás, kézi felülírás, plusz.
import assert from 'node:assert/strict';
import { employeeKey } from '../lib/employees';
import { allowancesFor, childLeave, effectiveLeave, prorate, statutoryLeave } from '../lib/leave-rules';

assert.equal(statutoryLeave({ birthday: '1980-05-10' }, '2026').days, 30, '46 éves: 20 + 10');
assert.equal(statutoryLeave({ birthday: '2000-12-31' }, '2026').days, 21, 'a 26. év betöltésének évében: +1');
assert.equal(statutoryLeave({ birthday: '2002-01-01' }, '2026').days, 20, '24 éves: nincs pótszabadság');
assert.equal(statutoryLeave({ birthday: '2009-03-01' }, '2026').days, 25, 'fiatal (17): +5');
assert.equal(statutoryLeave({ birthday: '05-10' }, '2026').age, null, 'születési év nélkül nincs életkor');
assert.equal(statutoryLeave({}, '2026').days, 20);
assert.equal(childLeave({ children: 1 }), 2);
assert.equal(childLeave({ children: 2 }), 4);
assert.equal(childLeave({ children: 3, disabledChildren: 1 }), 9, 'több mint kettő: 7, fogyatékos +2');
assert.equal(childLeave({ hr: { 'Pótszabadság gyermek után': '4 nap' } }), 4, 'régi adat a HR-táblából');
assert.equal(childLeave({ children: 0, hr: { 'Pótszabadság gyermek után': '4' } }), 0, 'a megadott gyermekszám elsőbb');
// időarányosítás: 2026-07-01-től 184 nap / 365 → 21 × 0,504 = 10,59 → 11 (fél nap felett felfelé)
const mid = statutoryLeave({ birthday: '2000-01-01', joined: '2026-07-01' }, '2026');
assert.equal(mid.days, 11);
assert.equal(mid.prorated, true);
assert.equal(statutoryLeave({ birthday: '2000-01-01', joined: '2025-07-01' }, '2026').days, 21, 'előző évi belépő: teljes');
assert.equal(prorate(15, '2026-07-01', '2026'), 8, 'betegszabadság is időarányos');
assert.equal(prorate(20, '2026-01-01', '2026'), 20);
assert.equal(prorate(20, '2026-12-31', '2026'), 0, '1/365 × 20 = 0,05 → 0');
// tényleges keret: kézi felülírás + plusz
const p = { birthday: '1980-01-01', extraLeave: { '2026': { days: 3, note: 'temetés' } } };
assert.equal(effectiveLeave(p, '2026', undefined), 33);
assert.equal(effectiveLeave(p, '2026', 18), 21);
assert.equal(effectiveLeave(p, '2027', undefined), 30, 'a plusz csak az adott évre szól');

const names = ['Kiss Anna', 'Nagy Béla'];
const key = employeeKey;
const prof = { [key('Kiss Anna')]: { birthday: '1990-01-01', joined: '2026-07-01' } };
assert.deepEqual(allowancesFor(names, prof, '2026', {}), { 'Kiss Anna': 13, 'Nagy Béla': 20 }, '36 éves: 25 × 0,504 = 12,6 → 13');
assert.deepEqual(allowancesFor(names, prof, '2026', { 'Nagy Béla': 5 }, 'sick'), { 'Kiss Anna': 8, 'Nagy Béla': 5 });
assert.deepEqual(allowancesFor(names, prof, '2027', {}, 'sick'), { 'Kiss Anna': 15, 'Nagy Béla': 15 }, 'január 1-jén újraindul');
console.log('leave-rules ok');
