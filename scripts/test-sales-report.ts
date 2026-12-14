// @ts-nocheck -- Deliberately incomplete fixture data exercises uncertain states.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SalesChart} from '../app/sales-report-panel';
import * as XLSX from 'xlsx';
import {buildSalesReport} from '../lib/sales-report';
import {isSalesAccessory,salesProductMatch} from '../lib/sales-product-match';
import {salesWorkbook} from '../lib/sales-export';
import {defaultManufacturing} from '../lib/manufacturing';
import {GET} from '../app/api/reports/sales/route';
import {database} from './testing/release-env';
const product=(id,sku,name)=>({id,sku,name,kind:'product',toolIds:[],attachments:[],note:''});
const state={plans:[],shifts:[],weeks:{},imports:[],products:[],employees:[],settings:{am:8,pm:8},audit:[],catalog:[product('a','201A','Tartály A'),product('b','201B','Tartály B')],manufacturing:{...defaultManufacturing('2026-11-01'),orders:{id:'orders',name:'orders.xls',at:'2026-11-17T08:00:00Z',hash:'',format:'backlog',rows:[{sku:'201A',name:'Tartály A',qty:5,orderedQty:20,row:1},{sku:'201A',name:'Tartály A',qty:7,orderedQty:10,row:2},{sku:'201B',name:'Tartály B',qty:8,row:3},{sku:'301P',name:'Összeszerelt termék',qty:3,orderedQty:3,row:4},{sku:'401X',name:'Vásárolt szelep',qty:4,orderedQty:4,row:5}]},components:{id:'parts',name:'parts.xls',at:'',hash:'',rows:[{sku:'201C',name:'Öntött test C',qty:6,parentSku:'301P',row:1}]},stock:{id:'stock',name:'stock.xlsx',at:'',hash:'',date:'2026-11-16',rows:[{sku:'201A',name:'Tartály A',qty:10},{sku:'201B',name:'Tartály B',qty:null}]},excluded:{'sku:401x':true}}};
const plan=(id,sku,name,date,qty)=>({id,sku,product:name,productId:sku==='201A'?'a':'b',date,qty,arm:'Orex-1',side:'1. oldal',mold:'',change:false,prep:'',done:false,note:''});
state.plans=[plan('past','201A','Tartály A','2026-11-10',99),plan('today','201A','Tartály A','2026-11-17',77),plan('future','201A','Tartály A','2026-11-20',7),plan('late','201A','Tartály A','2027-01-20',999),plan('unknown','201B','Tartály B','2026-11-21',null)];
const actual=[];for(let y=2025;y<=2026;y++)for(let m=1;m<=12;m++){if(y===2026&&m>10)break;actual.push({date:`${y}-${String(m).padStart(2,'0')}-28`,arm:'Orex-1',kind:'Termék',product:'Tartály A',qty:40,scrap:0})}
actual.push({date:'2026-11-16',arm:'Orex-1',kind:'Termék',product:'Tartály A',qty:6,scrap:0},{date:'2026-11-16',arm:'Orex-1',kind:'Termék',product:'',qty:2,scrap:0});
const report=buildSalesReport(state,actual,actual,'2026-11-17','2026-11-01','2026-11-17','2026-12-17');
assert.equal(report.rows.length,4);assert.equal(report.rows.find(r=>r.skus.includes('401X')).open,4,'Hidden/unapproved products remain visible to sales');
const a=report.rows.find(r=>r.skus.includes('201A')),b=report.rows.find(r=>r.skus.includes('201B'));
assert.equal(a.ordered,30);assert.equal(a.open,12);assert.equal(a.produced,6);assert.equal(a.planned,7);assert.equal(a.stock,10);assert.equal(a.surplus,5);assert.ok(a.estimate>0);assert.ok(a.low<=a.estimate&&a.estimate<=a.high);
assert.equal(b.ordered,null);assert.equal(b.stock,null);assert.equal(b.planned,null);assert.equal(b.unknownPlans,1);assert.equal(b.surplus,null);assert.equal(b.estimate,null);
assert.ok(report.production.some(r=>r.skus.includes('201C')));assert.ok(report.rows.some(r=>r.skus.includes('301P')));assert.ok(!report.rows.some(r=>r.skus.includes('201C')),'Components never inflate the ordered finished product list');
assert.ok(report.warnings.some(w=>w.includes('2 db')));assert.ok(report.warnings.some(w=>w.includes('nem szabad összeadni')));
assert.throws(()=>buildSalesReport(state,actual,actual,'2026-11-17','2026-11-01','2026-12-01','2026-12-17'),/Érvényes/);
assert.throws(()=>buildSalesReport(state,actual,actual,'2026-11-17','2026-11-01','2026-11-17','2028-01-01'),/Érvényes/);
// Identical names with different SKUs must not duplicate production.
const ambiguous=structuredClone(state);ambiguous.catalog=[];ambiguous.manufacturing.orders.rows=[{sku:'201X',name:'Azonos termék',qty:2,row:1},{sku:'201Y',name:'Azonos termék',qty:3,row:2}];ambiguous.plans=[];
const ambiguousReport=buildSalesReport(ambiguous,[{...actual.at(-2),product:'Azonos termék'}],actual,'2026-11-17','2026-11-01','2026-11-17','2026-12-17');assert.ok(ambiguousReport.rows.every(r=>r.produced===null&&r.estimate===null));
// Real XLSX serialization preserves numeric cells, blanks, filters and editable marketing columns.
const book=XLSX.read(XLSX.write(salesWorkbook(report),{type:'array',bookType:'xlsx'}),{type:'array'});
assert.deepEqual(book.SheetNames,['Útmutató','Rendelt termékek','Gyártási részletek','Marketing visszajelzés']);
const sales=XLSX.utils.sheet_to_json(book.Sheets['Rendelt termékek'],{header:1,defval:null}),record=sales.find(r=>r[0]==='201A');assert.equal(record[3],30);assert.equal(record[4],12);assert.equal(record[6],6);assert.equal(record[7],7);assert.equal(book.Sheets['Rendelt termékek']['!autofilter'].ref,'A1:K5');
const marketing=XLSX.utils.sheet_to_json(book.Sheets['Marketing visszajelzés'],{header:1,defval:null});assert.equal(marketing.length,report.rows.length+1);assert.ok(marketing[0].some(h=>h.includes('Akció indulása')));assert.ok(marketing[0].some(h=>h.includes('Kívánt készlet')));
// Authenticated endpoint is read-only and does not include full workspace data.
globalThis.testAuthorized=false;assert.equal((await GET(new Request('https://test/api/reports/sales'))).status,401);globalThis.testAuthorized=true;
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);
const before=database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech');
let response=await GET(new Request('https://test/api/reports/sales?from=bad&to=bad&until=bad'));assert.equal(response.status,400);
response=await GET(new Request('https://test/api/reports/sales?from=2026-11-01&to=2026-11-17&until=2026-12-17'));assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');const body=await response.json();assert.equal(body.report.rows.length,4);assert.equal(body.state,undefined);assert.deepEqual(database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech'),before);
console.log('PASS: all ordered SKUs aggregated; hidden/unapproved included; parts separate; facts, plan and statistical forecast independent; unknowns blank; ambiguous names not duplicated; read-only authorized endpoint; four-sheet XLSX roundtrip and marketing feedback fields.');

const chart=renderToStaticMarkup(React.createElement(SalesChart,{rows:[a,b],metrics:[{key:'open',label:'Nyitott rendelés',color:'#155e75'},{key:'produced',label:'Legyártva',color:'#16a37a'},{key:'planned',label:'Öntésterv',color:'#3978df'},{key:'estimate',label:'Statisztikai becslés',color:'#eaa32a'}],selected:a.id,onSelect:()=>{}}));
assert.match(chart,/role="img"/);assert.match(chart,/Tartály A/);assert.match(chart,/Nyitott rendelés: 12 db/);assert.match(chart,/Öntésterv: 7 db/);assert.match(chart,/stroke-dasharray="4 2"/);assert.match(chart,/role="button"/);assert.match(chart,/tabindex="0"/);
console.log('PASS: meeting chart renders exact independent quantities, distinct forecast styling, accessible labels and keyboard-selectable product rows.');

// The actual sales SKU/body SKU example, including a zero finished-goods stock row.
const linked=structuredClone(state);linked.catalog=[];linked.manufacturing.components=null;
linked.manufacturing.orders.rows=[{sku:'301030100',name:'Dn1000x1300 vízóraakna fedéllel(25 gumi)',qty:4,orderedQty:4,row:1},{sku:'401LID',name:'Fedél DN1000',qty:80,row:2},{sku:'401RUB',name:'Gumitömítés 25',qty:90,row:3}];
linked.manufacturing.stock.rows=[{sku:'301030100',name:'Dn1000x1300 vízóraakna fedéllel(25 gumi)',qty:0},{sku:'201030100',name:'TEST DN1000x1300 vízóraakna',qty:9}];
linked.plans=[{...plan('body','201030100','TEST DN1000x1300 vízóraakna','2026-11-20',7),productId:undefined}];
const bodyActual=actual.map(r=>({...r,product:r.product?'TEST DN1000x1300 vízóraakna':r.product}));
let linkedReport=buildSalesReport(linked,bodyActual,bodyActual,'2026-11-17','2026-11-01','2026-11-17','2026-12-17');
assert.equal(linkedReport.rows.length,1);assert.equal(linkedReport.rows[0].name,linked.manufacturing.orders.rows[0].name);assert.equal(linkedReport.rows[0].stock,9);assert.equal(linkedReport.rows[0].produced,6);assert.equal(linkedReport.rows[0].planned,7);assert.ok(linkedReport.rows[0].estimate>0);assert.deepEqual(linkedReport.rows[0].productionSkus,['201030100']);assert.match(linkedReport.rows[0].note,/Testkészlet/);assert.ok(linkedReport.production.every(r=>!isSalesAccessory(r.name)));
// The body can also come from the explicit component requirement list.
linked.manufacturing.components={id:'c',at:'',hash:'',name:'c.xls',rows:[{sku:'201030100',name:'TEST DN1000x1300 vízóraakna',qty:4,parentSku:'301030100',row:1},{sku:'401LID',name:'Fedél DN1000',qty:4,parentSku:'301030100',row:2}]};
linkedReport=buildSalesReport(linked,bodyActual,bodyActual,'2026-11-17','2026-11-01','2026-11-17','2026-12-17');assert.equal(linkedReport.rows[0].stock,9);assert.equal(linkedReport.rows[0].planned,7);assert.equal(linkedReport.production.length,1);
// A different number of covers/rubbers must not duplicate one shared body pool.
linked.manufacturing.orders.rows.push({sku:'301999999',name:'DN1000x1300 vízóraakna fedéllel (30 gumi)',qty:2,row:4});
linkedReport=buildSalesReport(linked,bodyActual,bodyActual,'2026-11-17','2026-11-01','2026-11-17','2026-12-17');assert.equal(linkedReport.rows.length,2);assert.ok(linkedReport.rows.every(r=>r.stock===null&&r.planned===null&&r.produced===null));
assert.ok(isSalesAccessory('DN1000 fedél'));assert.ok(isSalesAccessory('Gumi tömítés 25'));assert.ok(isSalesAccessory('Tömítőgyűrű 25'));assert.ok(!isSalesAccessory('DN1000x1300 vízóraakna fedéllel(25 gumi)'));
assert.equal(salesProductMatch({name:'DN1000x1300 vízóraakna fedéllel (25 gumi)',skus:['301030100']},{name:'TEST DN1000x1600 vízóraakna',skus:['201030100']}),0,'Dimension mismatch is never merged even with a matching suffix');
assert.equal(salesProductMatch({name:'DN1000x1300 vízóraakna fedéllel (25 gumi)',skus:['301030100']},{name:'TEST DN1000x1300 vízóraakna',skus:['201999999']}),90,'Unique normalized name works even when code suffixes differ');
const filteredBook=salesWorkbook(linkedReport);assert.equal(XLSX.utils.sheet_to_json(filteredBook.Sheets['Marketing visszajelzés'],{header:1}).length,3);assert.ok(XLSX.utils.sheet_to_json(filteredBook.Sheets['Rendelt termékek'],{header:1})[0].includes('Gyártási cikkszám'));
console.log('PASS: 301030100 sales SKU links to 201030100 TEST inventory/facts/plans/forecast; lids and seals excluded, kits retained; unique normalized names recognized; dimensions and shared-body variants never double counted.');
