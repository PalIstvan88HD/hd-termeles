import fs from 'node:fs';
import assert from 'node:assert/strict';
import {employeeKey,employeeDayStats,resolveEmployeeDay,machineForArm} from '../lib/employees.ts';
import {parseCsv,parseExport} from '../lib/model.ts';
import {productionTotal} from '../lib/report.ts';
import {photoContentType,MAX_PHOTO_BYTES} from '../lib/photo-validation.ts';
const make=(date,employee,arm,kind,qty)=>({date,employee,arm,kind,qty});
const rows=[make('2026-11-05','Kolléga Egy','Ferry-1','Kemencébe küldés',1),make('2026-11-05','Kolléga Egy','Ferry-1','Termék',3),make('2026-11-05','Kolléga Egy','Orex-3','Kemencébe küldés',2),make('2026-11-05','Kolléga Egy','Orex-3','Termék',4),make('2026-11-05','  KOLLÉGA   EGY ','Ferry-2','Termék',2),make('2026-11-05','Kolléga Kettő','Orex-1','Termék',5),make('2026-11-05','','Ferry-3','Termék',6),make('2026-11-04','Kolléga Egy','Orex-1','Termék',99)];
const r=employeeDayStats(rows,'2026-11-05');assert.equal(r.workers.length,2);assert.equal(r.workers.find(w=>w.key===employeeKey('Kolléga Egy')).loads,3);assert.equal(r.workers.find(w=>w.key===employeeKey('Kolléga Egy')).products,9);assert.equal(r.workers.find(w=>w.key===employeeKey('Kolléga Egy')).machines.length,2);assert.equal(r.unassigned.products,6);assert.equal(r.workers.reduce((n,w)=>n+w.products,0)+r.unassigned.products,r.totals.products);assert.equal(employeeDayStats(rows,'2026-11-05','Orex').totals.products,9);assert.equal(machineForArm('RisingSun-B'),'RisingSun');assert.equal(employeeKey('  ÁrvÍZ\u00a0 Béla '),employeeKey('árvíz béla'));assert.notEqual(employeeKey('Bela'),employeeKey('Béla'));
const batch=(id,employeeColumn,records)=>({id,name:'test.csv',dates:['2026-11-05'],rows:records.length,at:'2026-11-05',records,employeeColumn});
const plain=rows.filter(r=>r.date==='2026-11-05').map(({employee,...r})=>({...r,product:'',scrap:0}));
assert.equal(resolveEmployeeDay(rows,[batch('legacy',undefined,plain)],'2026-11-05',['legacy']).source,'matched-legacy');
assert.equal(resolveEmployeeDay(rows,[batch('new',false,plain)],'2026-11-05',['legacy']).source,'unavailable');
assert.equal(employeeDayStats(resolveEmployeeDay(rows,[batch('new',false,plain)],'2026-11-05').records,'2026-11-05').workers.length,0);
const changed=plain.map((r,i)=>i===0?{...r,qty:100}:r);assert.equal(resolveEmployeeDay(rows,[batch('legacy',undefined,changed)],'2026-11-05',['legacy']).source,'unavailable');
const withNames=rows.filter(r=>r.date==='2026-11-05').map(r=>({...r,product:'',scrap:0}));assert.equal(resolveEmployeeDay(rows,[batch('named',true,withNames)],'2026-11-05').source,'import');assert.equal(resolveEmployeeDay(rows,[],'2026-11-05').source,'history');
const csv='Dátum;Alkalmazott;Gép költséghely;Munkafázis;Munkalap neve;Beírt darabszám;Selejt\n2026. 11. 05.;Kolléga Egy;Ferry-1;Szerszám szerelés;Termék;3;0\n2026. 11. 05.;Kolléga Kettő;Ferry-1;Szerszám szerelés;Termék;2;0';
const parsed=parseExport(parseCsv(csv));assert.equal(parsed.employeeColumn,true);assert.equal(parsed.records.length,2);assert.equal(parsed.records.reduce((n,r)=>n+r.qty,0),5);assert.equal(parsed.records[0].employee,'Kolléga Egy');
const archive=JSON.parse(fs.readFileSync('lib/employee-history.json','utf8')),history=JSON.parse(fs.readFileSync('lib/history.json','utf8')),seed=JSON.parse(fs.readFileSync('lib/seed.json','utf8'));
const expanded=archive.records.map(([date,employee,arm,kind,qty])=>({date,employee,arm,kind,qty}));
const rawTotals=productionTotal(expanded.map(r=>({...r,product:'',scrap:0})));assert.equal(rawTotals.loads,22298);assert.equal(rawTotals.products,44699);assert.equal(rawTotals.changes,995);
for(const day of history.dates){const source=productionTotal(history.records.filter(r=>r.date===day));const attributed=employeeDayStats(expanded.filter(r=>r.date===day),day);assert.equal(attributed.totals.loads,source.loads);assert.equal(attributed.totals.products,source.products);assert.equal(attributed.workers.reduce((n,w)=>n+w.loads,0)+attributed.unassigned.loads,source.loads);assert.equal(attributed.workers.reduce((n,w)=>n+w.products,0)+attributed.unassigned.products,source.products);}
for(const b of seed.imports){const day=b.dates[0];const resolved=resolveEmployeeDay(expanded,seed.imports,day,seed.imports.map(b=>b.id));assert.equal(resolved.source,'matched-legacy',day);assert.ok(employeeDayStats(resolved.records,day).workers.length>0)}
assert.equal(photoContentType(new Uint8Array([255,216,255,...Array(20).fill(0)])),'image/jpeg');assert.equal(photoContentType(new Uint8Array([137,80,78,71,13,10,26,10,...Array(20).fill(0)])),'image/png');assert.equal(photoContentType(new TextEncoder().encode('RIFF0000WEBP00000000')),'image/webp');assert.equal(photoContentType(new TextEncoder().encode('<svg onload="alert(1)"></svg>')),null);assert.equal(photoContentType(new Uint8Array(MAX_PHOTO_BYTES+1)),null);
console.log('PASS: employee/day/machine/arm attribution, name normalization, multiple products per load, unassigned rows and no roster guessing.');
console.log('PASS: all 486 days reconcile with production totals; legacy seed recovery is quantity-checked; new CSV imports preserve employee names.');
console.log('PASS: JPEG/PNG/WebP signatures and upload size limits; SVG rejection.');
