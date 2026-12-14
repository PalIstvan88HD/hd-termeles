// @ts-nocheck -- Kimutatás-kiegészítések: időszak-összehasonlítás, terv–tény, selejt és hibaok-Pareto.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  shiftYears,
  previousWindow,
  periodComparison,
  periodPresets,
  planVsActual,
  scrapByMonth,
  defectPareto,
} from '../lib/report-analytics';
import { mergeActuals } from '../lib/report';
import { PlanActualPanel, QualityPanel, KpiComparison } from '../app/report-analytics';
import history from '../lib/history.json';
import seed from '../lib/seed.json';

// Időablakok
assert.equal(shiftYears('2024-02-29', 1), '2023-02-28');
assert.equal(shiftYears('2026-11-20', 1), '2025-11-20');
assert.deepEqual(previousWindow('2026-11-01', '2026-11-20'), { from: '2026-10-01', to: '2026-10-20' });
assert.deepEqual(previousWindow('2026-03-01', '2026-03-31'), { from: '2026-02-01', to: '2026-02-28' });
assert.deepEqual(previousWindow('2026-01-01', '2026-01-15'), { from: '2025-12-01', to: '2025-12-15' });
assert.deepEqual(previousWindow('2026-10-10', '2026-10-19'), { from: '2026-09-30', to: '2026-10-09' });
assert.deepEqual(
  periodPresets('2025-01-06', '2026-11-05').map(p => [p.key, p.from, p.to]),
  [
    ['month', '2026-11-01', '2026-11-05'],
    ['quarter', '2026-09-01', '2026-11-05'],
    ['ytd', '2026-01-01', '2026-11-05'],
  ],
);
assert.equal(periodPresets('2026-10-15', '2026-11-05')[1].from, '2026-10-15', 'presets never start before the first data day');

// Időszak-összehasonlítás
const rec = (date, arm, kind, qty, scrap = 0) => ({ date, arm, kind, qty, scrap, product: '' });
const records = [
  rec('2026-11-02', 'Ferry-1', 'Termék', 10),
  rec('2026-11-03', 'Ferry-1', 'Termék', 10),
  rec('2026-10-01', 'Ferry-1', 'Termék', 8),
  rec('2026-10-02', 'Ferry-1', 'Termék', 8),
  rec('2026-11-02', 'Orex-1', 'Kemencébe küldés', 4),
];
let c = periodComparison(records, [], '2026-11-01', '2026-11-05');
assert.equal(c.metrics.products.value, 20);
assert.equal(c.metrics.products.previous, 16);
assert.equal(c.metrics.products.previousPercent, 25);
assert.equal(c.metrics.products.lastYear, null);
assert.equal(c.metrics.products.lastYearPercent, null);
assert.equal(c.previousComparable, true);
assert.equal(c.lastYearComparable, false);
assert.equal(c.metrics.loads.previous, null, 'missing metric in the previous period is unknown, not zero');
c = periodComparison(records.slice(0, 3), [], '2026-11-01', '2026-11-30');
assert.equal(c.previousComparable, true, 'one of two days is still half');
c = periodComparison([...records.slice(0, 2), rec('2026-11-04', 'Ferry-1', 'Termék', 1), rec('2026-10-01', 'Ferry-1', 'Termék', 8)], [], '2026-11-01', '2026-11-30');
assert.equal(c.previousComparable, false, 'one previous day against three current days is too little');
assert.equal(periodComparison(records, [], '2026-11-05', '2026-11-01'), null);

// Terv–tény
const plan = (date, arm, qty) => ({ id: date + arm + qty, date, arm, qty, side: '', product: 'P', mold: '', change: false, note: '', prep: '', done: false });
const plans = [
  plan('2026-11-03', 'Ferry-1', 7),
  plan('2026-11-03', 'Ferry-1', 3),
  plan('2026-11-04', 'Ferry-1', null),
  plan('2026-11-10', 'Ferry-1', 7),
  plan('2026-11-03', 'Orex-1', 5),
];
const actual = [
  rec('2026-11-03', 'Ferry-1', 'Termék', 9),
  rec('2026-11-04', 'Ferry-1', 'Termék', 6),
  rec('2026-11-05', 'Ferry-1', 'Termék', 4),
  rec('2026-11-03', 'Ferry-1', 'Kemencébe küldés', 5),
];
let pa = planVsActual(plans, actual, '2026-11-01', '2026-11-30');
const ferry = pa.rows.find(r => r.arm === 'Ferry-1');
assert.equal(ferry.planned, 10, 'two tiles on one arm-day add up');
assert.equal(ferry.actual, 9, 'only days with a target are compared');
assert.equal(ferry.actualAll, 19);
assert.equal(ferry.percent, 90);
assert.equal(ferry.difference, -1);
assert.equal(ferry.comparedDays, 1);
assert.equal(ferry.missingTargetDays, 1);
assert.equal(ferry.pendingDays, 1, 'planned day without loaded NormaX data waits');
const orex = pa.rows.find(r => r.arm === 'Orex-1');
assert.equal(orex.planned, 5);
assert.equal(orex.actual, 0, 'a loaded day with no production counts as zero');
assert.equal(pa.total.planned, 15);
assert.equal(pa.total.actual, 9);
assert.equal(pa.total.percent, 60);
assert.equal(pa.total.comparedDays, 1, 'distinct compared dates');
assert.deepEqual(pa.weeks, [{ week: '2026-11-02', planned: 15, actual: 9, percent: 60 }]);
pa = planVsActual(plans, actual, '2026-11-01', '2026-11-30', 'Orex');
assert.deepEqual(pa.rows.map(r => r.arm), ['Orex-1', 'Orex-2', 'Orex-3']);
assert.equal(pa.total.planned, 5);
assert.equal(planVsActual(plans, actual, '2026-12-01', '2026-12-31').hasPlans, false);

// Selejt
const scrap = scrapByMonth(
  [rec('2026-10-01', 'Ferry-1', 'Termék', 200, 2), rec('2026-11-01', 'Ferry-1', 'Termék', 100, 1), rec('2026-11-01', 'Ferry-1', 'Egyéb', 50, 9)],
  '2026-10-01',
  '2026-11-30',
);
assert.deepEqual(scrap.map(m => [m.key, m.products, m.scrap, m.rate]), [
  ['2026-10', 200, 2, 1],
  ['2026-11', 100, 1, 1],
]);

// Hibaok-Pareto
const q = (defect, qty, machine = 'Ferry', date = '2026-11-03') => ({ id: defect + qty + machine, date, assignmentId: 't', machine, product: 'P', defect, qty, at: '' });
const entries = [q('Repedés', 4), q('  repedés ', 2), q('Lyuk', 3), q('Vékony fal', 1, 'Orex'), q('Buborék', 1), q('Régi', 9, 'Ferry', '2025-01-01')];
let p = defectPareto(entries, '2026-11-01', '2026-11-30');
assert.deepEqual(p.rows.map(r => [r.defect, r.qty]), [
  ['Repedés', 6],
  ['Lyuk', 3],
  ['Buborék', 1],
  ['Vékony fal', 1],
]);
assert.equal(p.total, 11);
assert.equal(p.entries, 5);
assert.equal(Math.round(p.rows.at(-1).cumulative), 100);
p = defectPareto(entries, '2026-11-01', '2026-11-30', 'Mind', 2);
assert.deepEqual(p.rows.map(r => r.defect), ['Repedés', 'Lyuk', 'Egyéb (2 hibaok)']);
assert.equal(p.rows[2].qty, 2);
p = defectPareto(entries, '2026-11-01', '2026-11-30', 'Orex');
assert.deepEqual(p.rows.map(r => r.defect), ['Vékony fal']);

// Valós adatok: a történeti NormaX-alap és a seed együtt
const all = mergeActuals(history.records, seed.imports);
const real = periodComparison(all, [], '2026-10-01', '2026-10-31');
assert.ok(real.metrics.products.value > 0 && real.metrics.products.previous > 0 && real.metrics.products.lastYear > 0);
assert.ok(real.previousComparable && real.lastYearComparable);
const realScrap = scrapByMonth(all, history.firstDate, '2026-11-05');
assert.ok(realScrap.length >= 20 && realScrap.some(m => m.scrap > 0));

// Megjelenítés
const state = { ...seed, plans: seed.plans.map(p => ({ ...p, qty: 7 })), qualityEntries: entries };
let html = renderToStaticMarkup(React.createElement(PlanActualPanel, { data: state, records: all, from: '2026-10-26', to: '2026-11-05', machine: 'Mind', arm: 'Mind' }));
assert.ok(html.includes('Teljesítés'));
assert.ok(html.includes('class="ra-bar actual"'));
assert.ok(html.includes('Heti bontás'));
html = renderToStaticMarkup(React.createElement(PlanActualPanel, { data: seed, records: all, from: '2026-10-26', to: '2026-11-05', machine: 'Mind', arm: 'Mind' }));
assert.ok(html.includes('napi célmennyiség nélkül'), 'targets missing in the seed are reported, not counted as zero');
html = renderToStaticMarkup(React.createElement(QualityPanel, { data: state, records: all, from: '2026-01-01', to: '2026-11-05', machine: 'Mind', arm: 'Mind' }));
assert.ok(html.includes('Selejtarány havonta'));
assert.ok(html.includes('class="ra-bar defect"'));
assert.ok(html.indexOf('2026-11') < html.indexOf('2026-01'), 'newest month first, as everywhere in the app');
html = renderToStaticMarkup(React.createElement(KpiComparison, { metric: real.metrics.products, comparison: real }));
assert.ok(html.includes('előző időszak') && html.includes('tavaly'));
console.log(
  `PASS: report analytics · Oct 2026 products ${real.metrics.products.value} (prev ${real.metrics.products.previous}, last year ${real.metrics.products.lastYear}) · ${realScrap.length} scrap months.`,
);
