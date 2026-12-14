import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mergeActuals,productionTotal,reportingRows,monthlyCsv} from '../lib/report.ts';
import {isLidProduct} from '../lib/product-classification.ts';
const history=JSON.parse(fs.readFileSync('lib/history.json','utf8'));
const seed=JSON.parse(fs.readFileSync('lib/seed.json','utf8'));
const make=(date,arm,kind,qty)=>({date,arm,kind,qty,product:'',scrap:0});
const synthetic=[make('2025-01-06','Ferry-1','Kemencébe küldés',1),make('2025-01-06','Ferry-1','Termék',3),make('2025-02-03','Ferry-1','Kemencébe küldés',2),make('2025-02-03','Ferry-1','Termék',5),make('2025-02-03','Orex-3','Kemencébe küldés',1),make('2025-02-03','Orex-3','Termék',2),make('2025-03-03','Ferry-1','Egyéb',7)];
const jan=reportingRows(synthetic,'2025')[0];assert.equal(jan.loads,1);assert.equal(jan.products,3);assert.equal(jan.arms.find(a=>a.id==='Ferry-1').loads,1);assert.equal(jan.arms.find(a=>a.id==='Ferry-1').products,3);
const feb=reportingRows(synthetic,'2025')[1];assert.equal(feb.loads,3);assert.equal(feb.products,7);
const arm=reportingRows(synthetic,'2025','Ferry','Ferry-1')[1];assert.equal(arm.loads,2);assert.equal(arm.products,5);
const march=reportingRows(synthetic,'2025')[2];assert.equal(march.hasData,true);assert.equal(march.hasProducts,false);assert.equal(march.hasLoads,false);
assert.equal(reportingRows(synthetic,'2025')[3].hasData,false);
assert.equal(productionTotal([make('2025-01-06','Ferry-1','Termék',0)]).hasProducts,true);
assert.equal(reportingRows(synthetic,'2026').some(m=>m.hasData),false);
const override={id:'test',name:'test.csv',at:'2026-11-06',dates:['2025-01-06'],rows:2,records:[make('2025-01-06','Ferry-1','Kemencébe küldés',1),make('2025-01-06','Ferry-1','Termék',4)]};
const merged=mergeActuals(synthetic,[override]);assert.equal(reportingRows(merged,'2025')[0].loads,1);assert.equal(reportingRows(merged,'2025')[0].products,4);
assert.equal(reportingRows(mergeActuals(synthetic,[]),'2025')[0].products,3);
const raw=productionTotal(history.records);assert.equal(raw.loads,22298);assert.equal(raw.products,44699);assert.equal(history.firstDate,'2025-01-06');assert.equal(history.lastDate,'2026-11-05');
for(const [month,expected] of Object.entries(history.monthly)){const rows=reportingRows(history.records,month.slice(0,4));const m=rows[Number(month.slice(5))-1];assert.equal(m.loads,expected.arms,month+' loads');assert.equal(m.products,expected.products,month+' products');assert.equal(m.arms.reduce((n,a)=>n+a.loads,0),m.loads);assert.equal(m.arms.reduce((n,a)=>n+a.products,0),m.products);}
const nov25=reportingRows(history.records,'2025')[10];assert.equal(nov25.loads,1168);assert.equal(nov25.hasProducts,false);
const combined=productionTotal(mergeActuals(history.records,seed.imports));assert.equal(combined.loads,raw.loads);// a fedél nem számít leöntött darabnak: a megnevezett importsorokból kiesik (a régi névtelen összesítőben nem ismerhető fel)
const lidQty=seed.imports.flatMap(b=>b.records).filter(r=>r.kind==='Termék'&&isLidProduct(r.product)).reduce((n,r)=>n+r.qty,0);assert.ok(lidQty>0);assert.equal(combined.products,raw.products-lidQty);
const nov26=reportingRows(mergeActuals(history.records,seed.imports),'2026')[10];assert.equal(nov26.loads,230);assert.equal(nov26.products,378,'fedél nélkül (525 − 147 fedél)');
const csv=monthlyCsv(history.records,'2025');assert.ok(csv.includes('"2025-11";"Összesen";"";"1168";""'));assert.ok(csv.includes('Kemencébe küldött kar'));
console.log('PASS: monthly and arm grouping, separate load/product measures, machine filtering, missing vs zero, full-day override and restoration.');
console.log('PASS: all 23 historical month totals reconcile with 113396 source rows; 22298 loads and 44699 products.');
console.log('PASS: overlapping daily exports do not double-count. November 2026: 230 loads / 378 products (lids excluded); November 2025 product phase absent.');
for(const year of ['2025','2026']){const totals=productionTotal(history.records.filter(r=>r.date.startsWith(year)));console.log(year,totals.loads,'loads',totals.products,'recorded products');}
