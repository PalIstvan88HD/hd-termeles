// @ts-nocheck -- Integration fixtures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {copyPlanWeek} from '../lib/planner-copy';
import {defaultManufacturing,approveWork} from '../lib/manufacturing';
import {demandResults} from '../lib/orders';
import {snapshotFor} from '../lib/releases';
import {releasePDF} from '../lib/release-pdf';
import {preparationPDF} from '../lib/preparation-pdf';
import {shiftSections,shiftDefaultRows,shiftLayout,saveShiftDays} from '../lib/shift-planning';
import {weekDays} from '../lib/model';
import {stationColor} from '../lib/station-colors';
import {GET as prepGET} from '../app/api/reports/preparation/route';
import {database} from './testing/release-env';
const week='2026-11-16',previous='2026-11-09';
const empty={plans:[],shifts:[],weeks:{},employees:[],products:[],imports:[],settings:{am:8,pm:8},audit:[]};
const product={id:'old',date:previous,arm:'Orex-3',row:1,side:'1. oldal',product:'Termék A',sku:'201A',qty:7,mold:'SZ-01',change:true,prep:'Előkészítve',prepHidden:true,done:true,note:'',demandDetached:true};
let state={...empty,plans:[product],plannerRows:{[previous+':Orex-3']:2},manufacturing:{...defaultManufacturing('2026-11-13'),grossPlanning:true,orders:{id:'o',hash:'o',at:'2026-11-13',name:'test.xlsx',rows:[{sku:'201A',name:'Termék A',qty:21,row:1},{sku:'201B',name:'Termék B',qty:7,row:2}]}}};
state=approveWork(state,'sku:201a',true);state={...state,plans:[product,{...product,id:'old2',date:'2026-11-10'},{...product,id:'old3',date:'2026-11-11'}]};
const copied=copyPlanWeek(state,week),copies=copied.plans.filter(p=>p.date>=week);
assert.equal(copies.length,3);assert.ok(copies.every(p=>p.arm==='Orex-3'&&p.row===1&&!p.demandDetached&&p.demandKey==='mrp:sku:201a'&&!p.change&&!p.done&&!p.prepHidden&&p.prep==='Előkészítendő'));assert.equal(copied.plannerRows[week+':Orex-3'],2);assert.ok(!copied.plans.some(p=>p.arm==='Ferry-1'));assert.equal(demandResults(copied,true,week)[0].planned,21);assert.equal(demandResults(copied,true,week)[0].remaining,0);assert.equal(demandResults({...copied,plans:copied.plans.filter(p=>!copies.includes(p))},true,week)[0].remaining,21);assert.equal(demandResults(state,true,previous)[0].planned,0);assert.throws(()=>copyPlanWeek(copied,week),/célhéten/);assert.throws(()=>copyPlanWeek(state,'2027-01-04'),/előző hétre/);
const unapproved=copyPlanWeek({...state,plans:[{...product,sku:'201B',product:'Termék B'}]},week);assert.equal(unapproved.plans.at(-1).demandDetached,true);assert.equal(demandResults(unapproved,true,week)[0].planned,0);
const ambiguous=copyPlanWeek({...state,plans:[{...product,sku:undefined,demandSkus:['201A','201B'],product:'Ismeretlen'}],manufacturing:approveWork(state,'sku:201b',true).manufacturing},week);assert.equal(ambiguous.plans.at(-1).demandDetached,true);
assert.equal(shiftDefaultRows('Műszakvezető'),1);assert.equal(shiftLayout([],week,'Műszakvezető').count,1);assert.equal(new Set(shiftSections.map(a=>stationColor(a.area).background)).size,shiftSections.length);
let roster={...empty,shiftWorkdays:{[week]:{saturday:true,sunday:true}}};
for(const area of shiftSections)for(const shift of ['Délelőtt','Délután'])for(let row=0;row<shiftDefaultRows(area.area);row++)for(const date of weekDays(week)){const name=`${area.label} ${shift} ${row+1} Kolléga`;roster=saveShiftDays(roster,{id:crypto.randomUUID(),date,shift,area:area.area,row,slot:(row+1)+'. hely',name,status:row===1?'Szabadság':'Beosztva',moved:area.area==='Raktár',hours:8,actual:null},[date])}
fs.mkdirSync('tmp/pdfs',{recursive:true});
async function onePage(bytes,name){const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);assert.ok(Math.abs(pdf.getPage(0).getWidth()-(name.startsWith('shift')?595.28:841.89))<.01);assert.ok(Math.abs(pdf.getPage(0).getHeight()-(name.startsWith('shift')?841.89:595.28))<.01);fs.writeFileSync('tmp/pdfs/'+name,bytes)}
await onePage(await releasePDF({...snapshotFor(roster,'shifts',week,1,'Test',new Date().toISOString()),preview:true},'A3'),'shift-all-roles-A4.pdf');
const extra={...roster,shiftRows:{[week+':Raktár']:5},shifts:[...roster.shifts,{...roster.shifts[0],id:'extra',area:'Raktár',row:4,name:'További Kolléga Hosszú Név',shift:'Délután'}]};await onePage(await releasePDF(snapshotFor(extra,'shifts',week,1,'Test',new Date().toISOString()),'A4'),'shift-extra-rows-A4.pdf');
const tasks={...empty,plans:Array.from({length:35},(_,i)=>({...product,id:'prep-'+i,date:weekDays(week)[i%7],arm:['Ferry-1','Orex-3','RisingSun-1'][i%3],prepHidden:false,product:'Előkészítendő termék '+i,note:'Műszaki megjegyzés az előkészítéshez '+i,prep:i%2?'Folyamatban':'Előkészítve'}))};await onePage(await preparationPDF(tasks,week),'preparation-all-A4.pdf');
globalThis.testAuthorized=false;assert.equal((await prepGET(new Request('https://test/api/reports/preparation?week='+week))).status,401);globalThis.testAuthorized=true;assert.equal((await prepGET(new Request('https://test/api/reports/preparation?week=bad'))).status,400);database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(tasks),0);const response=await prepGET(new Request('https://test/api/reports/preparation?week='+week));assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'application/pdf');await onePage(new Uint8Array(await response.arrayBuffer()),'preparation-route-A4.pdf');
console.log('PASS: copied-week approved coverage and deletion recovery, no default Ferry relocation, detached/ambiguous safety, leader single-row/color, all roles/both shifts/weekends/extra rows on one A4, preparation one-page A4 and route auth.');
