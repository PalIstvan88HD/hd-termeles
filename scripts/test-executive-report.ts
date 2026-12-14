import assert from 'node:assert/strict';
import history from '../lib/history.json';
import products from '../lib/product-history.json';
import employees from '../lib/employee-history.json';
import seed from '../lib/seed.json';
import type { Actual, State } from '../lib/model';
import type { CompactEmployeeRow } from '../lib/employees';
import { mergeActuals } from '../lib/report';
import { employeeRange, productRange } from '../lib/toplists';
import { buildExecutiveReport, executiveDataStart } from '../lib/executive-report';

const state = seed as unknown as State,
  seedIds = state.imports.map(b => b.id),
  actuals = mergeActuals((history as { records: Actual[] }).records, state.imports),
  last = actuals.reduce((v, r) => (r.date > v ? r.date : v), '');
const run = (from: string, to: string, machine = 'Mind') => {
  const start = executiveDataStart(from, to),
    base = (employees.records as CompactEmployeeRow[])
      .filter(r => r[0] >= start && r[0] <= to)
      .map(([date, employee, arm, kind, qty]) => ({ date, employee, arm, kind, qty }));
  return buildExecutiveReport({
    state,
    actuals,
    products: productRange((products as { records: Actual[] }).records, state.imports, start, to, seedIds),
    employees: employeeRange(base, state.imports, start, to, seedIds),
    from,
    to,
    machine,
  });
};

// Egy teljes hónap az utolsó adatnap előtt
const month = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
const r = run(month + '-01', end);

// Főmutatók: a karszám és darabszám egyezik a nyers összeggel
const raw = (kind: string) =>
  actuals
    .filter(x => x.date >= r.from && x.date <= r.to && x.kind === kind && !x.arm.toLowerCase().startsWith('utó'))
    .reduce((n, x) => n + x.qty, 0);
assert.equal(r.kpis.find(k => k.key === 'loads')!.value, raw('Kemencébe küldés'));
assert.equal(r.kpis.find(k => k.key === 'products')!.value, raw('Termék'));
assert.equal(r.previous.from.slice(0, 7) < month, true);
// Top termékek: csökkenő sorrend, részesedés 0–100 között, legfeljebb 10
assert.ok(r.topProducts.length > 0 && r.topProducts.length <= 10);
for (let i = 1; i < r.topProducts.length; i++) assert.ok(r.topProducts[i - 1].qty >= r.topProducts[i].qty);
assert.ok(r.topProducts.every(p => p.share > 0 && p.share <= 100));
// Kollégák: csökkenő darabszám, napi átlag konzisztens
assert.ok(r.people.length > 0);
assert.ok(r.people.every(p => p.days === 0 || Math.abs(p.productsPerDay * p.days - p.products) < 1e-6));
// Gépek megoszlása 100%
assert.ok(Math.abs(r.machines.reduce((n, m) => n + m.loadShare, 0) - 100) < 1e-6);
// Trend: 13 hónap, előrejelzés: 6 hónap
assert.equal(r.trend.length, 13);
assert.ok(r.forecast.every(f => f.points.length === 6));
assert.ok(r.insights.length >= 3);
// Gépszűrő: a Ferry karszám kisebb vagy egyenlő az összesnél
const ferry = run(month + '-01', end, 'Ferry');
assert.ok(ferry.kpis[0].value! <= r.kpis[0].value!);
assert.equal(
  ferry.forecast.some(f => f.key === 'kg'),
  false,
);
assert.throws(() => run('2026-02-30', '2026-03-01'), /Érvénytelen/);

console.log('Időszak:', r.from, '–', r.to, '· adatnap:', r.dataDays, '· utolsó adat:', last);
console.log(
  'KPI:',
  r.kpis
    .map(
      k =>
        `${k.label}=${k.value === null ? '—' : Math.round(k.value)} (${k.previousPercent?.toFixed(1) ?? '—'}% / ${k.lastYearPercent?.toFixed(1) ?? '—'}%)`,
    )
    .join(' · '),
);
console.log('Arányok:', r.ratios.map(x => `${x.label}=${x.value?.toFixed(2) ?? '—'}`).join(' · '));
console.log(
  'Top3:',
  r.topProducts
    .slice(0, 3)
    .map(p => `${p.name} ${p.qty} (${p.share.toFixed(1)}%, köv. hó ${p.nextMonth ?? '—'})`)
    .join(' | '),
);
console.log(
  'Kollégák:',
  r.peopleCount,
  '· első:',
  r.people[0]?.name,
  r.people[0]?.products,
  '· csapatok:',
  r.teams.length,
);
console.log(
  'Előrejelzés:',
  r.forecast
    .map(
      f =>
        `${f.label}: ${f.ready ? f.points.map(p => p.expected).join('/') : 'nincs elég adat'}${f.accuracy !== null ? ` (pontosság ${f.accuracy.toFixed(0)}%)` : ''}`,
    )
    .join(' · '),
);
console.log('Megállapítások:\n - ' + r.insights.join('\n - '));
console.log('executive-report: minden teszt sikeres');
