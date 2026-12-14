// @ts-nocheck -- Render actual charts and verify display order independently of models.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ManagementCharts from '../app/management-charts';
import { managementMonths } from '../lib/management-report';
const records = [
  { date: '2026-09-01', arm: 'Ferry-1', product: 'Akna', kind: 'Kemencébe küldés', qty: 4, scrap: 0 },
  { date: '2026-11-01', arm: 'Ferry-1', product: 'Akna', kind: 'Kemencébe küldés', qty: 9, scrap: 0 },
];
const before = JSON.stringify(records),
  html = renderToStaticMarkup(
    React.createElement(ManagementCharts, {
      records,
      materials: [],
      from: '2026-09-01',
      to: '2026-11-30',
      machine: 'Mind',
      arm: 'Mind',
    }),
  );
const chart = html.match(/<svg data-metric-chart="loads"[\s\S]*?<\/svg>/)[0],
  labels = [...chart.matchAll(/role="button" aria-label="([^"]+)"/g)].map(m => m[1]);
assert.ok(labels[0].startsWith('2026. November'));
assert.ok(labels.at(-1).startsWith('2026. Szeptember'));
assert.equal(JSON.stringify(records), before);
assert.deepEqual(
  managementMonths(records, [], '2026-09-01', '2026-11-30', 'Mind', 'Mind').map(p => p.key),
  ['2026-09', '2026-10', '2026-11'],
  'Underlying calculation remains chronological',
);
assert.ok(html.includes('metric-chart-fit'), 'A diagram kitölti a saját ablakát, görgetés nélkül');
assert.equal((html.match(/data-metric-chart=/g) || []).length, 4, 'The four charts each have one interactive plot');

console.log('PASS: newest-first monthly charts, one interactive plot per metric, unchanged chronological calculation.');
