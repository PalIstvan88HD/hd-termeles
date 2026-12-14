// @ts-nocheck -- Regression for imported history preceding 2025.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {validReportRange,filterProduction,periodRows} from '../lib/report';
import {managementMonths} from '../lib/management-report';
import {monthlyExportRows} from '../lib/export-rows';
import {materialTotal} from '../lib/materials';
import MonthlyReport from '../app/monthly-report';
import {GET as sales} from '../app/api/reports/sales/route';
import {GET as top} from '../app/api/reports/toplists/route';
import {database} from './testing/release-env';
const records=[{date:'2024-01-03',arm:'Orex-1',product:'Korábbi termék',kind:'Termék',qty:7,scrap:0},{date:'2026-11-16',arm:'Orex-1',product:'Korábbi termék',kind:'Termék',qty:9,scrap:0}];
assert.ok(validReportRange('2024-01-03','2026-11-16'));assert.ok(validReportRange('1990-01-01','2026-11-16'),'No arbitrary twenty-year interval cap');assert.ok(!validReportRange('2024-02-30','2026-11-16'));assert.ok(!validReportRange('2026-11-16','2024-01-03'));
assert.equal(filterProduction(records,'2024-01-01','2024-01-31').reduce((n,r)=>n+r.qty,0),7);assert.equal(periodRows(records,'2024-01-01','2024-01-31','month')[0].products,7);
const months=managementMonths(records,[],'2024-01-03','2026-11-16');assert.equal(months[0].key,'2024-01');assert.equal(months[0].products,7);assert.ok(JSON.stringify(monthlyExportRows(months,'Összes gép')).includes('2024-01'));
const state={plans:[],shifts:[],imports:[{id:'early',name:'2024.xls',at:'',dates:records.map(r=>r.date),rows:2,records}],products:[],employees:[],settings:{am:8,pm:8},audit:[],weeks:{}};
const html=renderToStaticMarkup(React.createElement(MonthlyReport,{data:state,records,history:null,dataVersion:'42',save:async()=>true,busy:false}));assert.ok(html.includes('2024-01-03 – 2026-11-16'));assert.ok(!html.includes('Érvényes dátumtól–dátumig időszak szükséges'));assert.ok(!html.includes('min="2025-01-01"'));assert.match(html,/filter-bar-action[^]*?Excel/);assert.ok(html.includes('aria-checked="true" class="on" title="2026-10-01 – 2026-10-31">Előző hónap'));
globalThis.testAuthorized=true;database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);
assert.equal((await top(new Request('https://test/api/reports/toplists?from=2024-01-01&to=2024-01-31'))).status,200);
assert.equal((await sales(new Request('https://test/api/reports/sales?from=2024-01-03&to=2026-11-16&until=2027-01-12'))).status,200);
console.log('PASS: 2024 history and intervals exceeding twenty years accepted; invalid/reversed dates rejected; totals, charts, Excel, rendered monthly filters and report endpoints support earlier data.');

const material=materialTotal([{from:'2026-11-15',to:'2026-11-16',records:[{date:'2026-11-16',kg:10}]}],'2000-01-01','2026-11-16');assert.equal(material.coveredDays,2);assert.equal(material.kg,10);assert.equal(material.hasData,true);assert.ok(material.days>8000);
console.log('PASS: long-range material coverage includes recent imports without the former 8000-day truncation.');
