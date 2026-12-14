// @ts-nocheck -- Integration fixtures and invalid data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {automaticShiftFill} from '../lib/auto-shifts';
import {setEmployeeProfile,employeeProfile,roleForArea,validateProfileAssignments,shiftEligibility} from '../lib/employee-profiles';
import {archiveEmployee} from '../lib/employee-directory';
import {employeeKey} from '../lib/employees';
import {monday,dateAdd} from '../lib/model';
import {changeShiftRow,shiftRowKey,shiftRowsFor,shiftLayout} from '../lib/shift-planning';
import {plannerSlotChoices} from '../lib/planner-slots';
import {tooltipPosition} from '../lib/tooltip-position';
import {snapshotFor} from '../lib/releases';
import {releasePDF} from '../lib/release-pdf';
import {PDFDocument} from 'pdf-lib';
import {GET,PUT} from '../app/api/state/route';
import {database} from './testing/release-env';
const week='2026-11-16',empty={plans:[],shifts:[],weeks:{},employees:[],products:[],imports:[],settings:{am:8,pm:8},audit:[]};
let staff=empty;
for(const [role,count] of [['Gépkezelő',12],['Műszakvezető',2],['Karbantartó',4],['Raktáros',4],['Utómunkás',4]])for(let i=0;i<count;i++){const name=role+' Teszt '+i;staff={...staff,employees:[...staff.employees,name]};staff=setEmployeeProfile(staff,name,{role,shiftCount:2})}
assert.equal(employeeProfile(staff,' GÉPKEZELŐ   TESZT 0 ').role,'Gépkezelő');assert.throws(()=>setEmployeeProfile(staff,'Teszt',{role:'Hiba',shiftCount:2}));
const result=automaticShiftFill(staff,week);assert.equal(result.created.length,130);assert.equal(result.vacancies,0);assert.equal(result.unplaced.length,0);
for(const p of result.created){assert.equal(employeeProfile(staff,p.name).role,roleForArea(p.area));assert.equal(p.hours,8)}
assert.equal(new Set(result.created.map(s=>s.date+':'+employeeKey(s.name))).size,130);
assert.equal(automaticShiftFill(result.state,week).created.length,0);
const next=automaticShiftFill(result.state,dateAdd(week,7));assert.equal(next.created.length,130);
for(const name of staff.employees){const old=result.created.find(s=>s.name===name),newer=next.created.find(s=>s.name===name);assert.notEqual(old.shift,newer.shift)}
const skipped=automaticShiftFill(result.state,dateAdd(week,14));for(const name of staff.employees)assert.equal(result.created.find(s=>s.name===name).shift,skipped.created.find(s=>s.name===name).shift);
const yearEnd=automaticShiftFill(staff,'2026-12-28'),newYear=automaticShiftFill(yearEnd.state,'2027-01-04');for(const name of staff.employees)assert.notEqual(yearEnd.created.find(s=>s.name===name).shift,newYear.created.find(s=>s.name===name).shift);
let single=setEmployeeProfile({...staff,employees:[...staff.employees,'Állandó Délelőtt']},'Állandó Délelőtt',{role:'Gépkezelő',shiftCount:1});const singleFill=automaticShiftFill(single,week);assert.ok(singleFill.created.filter(s=>s.name==='Állandó Délelőtt').every(s=>s.shift==='Délelőtt'));assert.equal(singleFill.created.filter(s=>s.name==='Állandó Délelőtt').length,5);assert.ok(singleFill.overflow.length>0);const singleNext=automaticShiftFill(singleFill.state,dateAdd(week,7));assert.ok(singleNext.created.filter(s=>s.name==='Állandó Délelőtt').every(s=>s.shift==='Délelőtt'));
const mondayLeave={...result.created[0],id:'leave',date:week,status:'Szabadság'};const withLeave=automaticShiftFill({...staff,shifts:[mondayLeave]},week);assert.deepEqual(withLeave.state.shifts.find(s=>s.id==='leave'),mondayLeave);assert.equal(withLeave.created.filter(s=>s.name===mondayLeave.name&&s.date===week).length,0);
const archived=automaticShiftFill(archiveEmployee(staff,staff.employees[0]),week);assert.ok(!archived.created.some(s=>s.name===staff.employees[0]));const noProfile=automaticShiftFill({...empty,employees:['Beállítandó']},week);assert.deepEqual(noProfile.missingProfiles,['Beállítandó']);assert.equal(noProfile.created.length,0);
const sat=automaticShiftFill(staff,'2026-12-07');assert.equal(sat.days.length,6);assert.ok(sat.days.includes('2026-12-12'));assert.equal(automaticShiftFill(staff,'2026-12-21').days.length,3);assert.equal(automaticShiftFill({...staff,shiftWorkdays:{[week]:{sunday:true}}},week).days.length,6);
// Independent position counts: changing one shift never changes the other's IDs, rows or count.
const maintenanceBefore=result.state.shifts.filter(s=>s.area==='Karbantartás'&&s.shift==='Délelőtt');
const reduced=changeShiftRow(result.state,week,'Karbantartás',1,true,'Délután');assert.deepEqual(reduced.shifts.filter(s=>s.area==='Karbantartás'&&s.shift==='Délelőtt'),maintenanceBefore);assert.equal(shiftRowsFor(reduced,week,'Karbantartás','Délután'),1);assert.equal(shiftRowsFor(reduced,week,'Karbantartás','Délelőtt'),2);assert.ok(!reduced.shifts.some(s=>s.area==='Karbantartás'&&s.shift==='Délután'&&s.row===1));
const addAM=changeShiftRow(reduced,week,'Karbantartás',0,false,'Délelőtt');assert.equal(shiftRowsFor(addAM,week,'Karbantartás','Délelőtt'),3);assert.equal(shiftRowsFor(addAM,week,'Karbantartás','Délután'),1);assert.deepEqual(addAM.shifts.filter(s=>s.shift==='Délután'),reduced.shifts.filter(s=>s.shift==='Délután'));const reduceAM=changeShiftRow(reduced,week,'Raktár',0,true,'Délelőtt');assert.equal(shiftRowsFor(reduceAM,week,'Raktár','Délelőtt'),1);assert.equal(shiftRowsFor(reduceAM,week,'Raktár','Délután'),2);
const autoReduced=automaticShiftFill({...staff,shiftRows:{[shiftRowKey(week,'Karbantartás','Délután')]:1}},week);assert.equal(autoReduced.created.filter(s=>s.area==='Karbantartás'&&s.shift==='Délután').length,5);assert.equal(autoReduced.created.filter(s=>s.area==='Karbantartás'&&s.shift==='Délelőtt').length,10);
// Old shared row settings still supply both shifts until individually changed.
const legacy={...empty,shiftRows:{[week+':Karbantartás']:4}};assert.equal(shiftRowsFor(legacy,week,'Karbantartás','Délelőtt'),4);assert.equal(shiftRowsFor(changeShiftRow(legacy,week,'Karbantartás',3,true,'Délután'),week,'Karbantartás','Délelőtt'),4);
// Existing and free casting locations are clearly distinguished across every selected day.
const plan={id:'p',date:week,arm:'Ferry-1',row:0,side:'1. oldal',product:'A',mold:'',qty:7,change:false,note:'',prep:'Előkészítendő',done:false};const planning={...empty,plans:[plan,{...plan,id:'p2',date:dateAdd(week,1),arm:'Orex-1'}],plannerRows:{[week+':Ferry-1']:3}};
const slots=plannerSlotChoices(planning,week,[week,dateAdd(week,1)]);assert.equal(slots.find(s=>s.key==='Ferry-1|0').free,false);assert.equal(slots.find(s=>s.key==='Orex-1|0').free,false);assert.equal(slots.find(s=>s.key==='Ferry-1|2').free,true);assert.equal(slots.filter(s=>s.arm==='Ferry-1').length,3);assert.equal(plannerSlotChoices(planning,week,[week],'p').find(s=>s.key==='Ferry-1|0').free,true);
// Bubbles must remain outside their source tile at every edge, or stay hidden.
for(const viewport of [{width:1440,height:900},{width:700,height:500},{width:375,height:667}])for(const left of [12,viewport.width/2,viewport.width-155])for(const top of [12,viewport.height/2,viewport.height-80]){const rect={left,right:Math.min(left+140,viewport.width-12),top,bottom:top+65},pos=tooltipPosition(rect,viewport);if(!pos)continue;assert.ok(pos.left>=12&&pos.top>=12&&pos.left+pos.width<=viewport.width-12+.01&&pos.top+pos.maxHeight<=viewport.height-12+.01);assert.ok(pos.left>=rect.right||pos.left+pos.width<=rect.left||pos.top>=rect.bottom||pos.top+pos.maxHeight<=rect.top)}
assert.equal(tooltipPosition({left:12,right:288,top:12,bottom:288},{width:300,height:300}),null);
fs.mkdirSync('tmp/pdfs',{recursive:true});const snapshot=snapshotFor(reduced,'shifts',week,1,'Teszt',new Date().toISOString());fs.writeFileSync('tmp/pdfs/roster-portrait-split.pdf',await releasePDF(snapshot,'A4'));const pdf=await PDFDocument.load(fs.readFileSync('tmp/pdfs/roster-portrait-split.pdf'));assert.equal(pdf.getPageCount(),1);assert.equal(pdf.getPage(0).getWidth(),595.28);assert.equal(pdf.getPage(0).getHeight(),841.89);
// Server validation and old-client compatibility for the persistent employee profiles.
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(empty),0);const request=(state,revision)=>new Request('https://test/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state,revision,message:'Test profile'})});
let response=await PUT(request(single,0));assert.equal(response.status,200);let saved=await response.json();assert.equal(saved.state.employeeProfiles[employeeKey('Állandó Délelőtt')].shiftCount,1);const older={...saved.state};delete older.employeeProfiles;response=await PUT(request(older,saved.revision));assert.equal(response.status,200);saved=await response.json();assert.equal(saved.state.employeeProfiles[employeeKey('Állandó Délelőtt')].role,'Gépkezelő');
assert.equal((await PUT(request({...saved.state,employeeProfiles:{bad:{role:'Gépkezelő',shiftCount:3}}},saved.revision))).status,400);
const wrong={id:'bad',date:week,shift:'Délután',area:'Ferry',row:0,slot:'1. hely',name:'Állandó Délelőtt',status:'Beosztva',hours:8,actual:null};assert.equal((await PUT(request({...saved.state,shifts:[wrong]},saved.revision))).status,400);// más munkakörbe kézzel áthelyezhető (csak az automatikus tervezés köti a munkakörhöz)
assert.equal(shiftEligibility(saved.state,'Karbantartó Teszt 0','Ferry','Délelőtt'),'');
response=await PUT(request(autoReduced.state,saved.revision));assert.equal(response.status,200);saved=await response.json();assert.equal(saved.state.shiftRows[shiftRowKey(week,'Karbantartás','Délután')],1);assert.equal((await PUT(request(saved.state,0))).status,409);
{const who=staff.employees[0];const onLeave=automaticShiftFill(staff,week,[],{},new Set([week+':'+employeeKey(who)]));const mine=onLeave.created.filter(s=>s.name===who);assert.equal(mine.find(s=>s.date===week),undefined,'jóváhagyott szabadság: nem kerül betervezésre');assert.ok(mine.filter(s=>s.date!==week).every(s=>s.status==='Beosztva'));}
{const who=staff.employees[0];const sick=automaticShiftFill(staff,week,[],{},new Set(['sick:'+week+':'+employeeKey(who)]));assert.equal(sick.created.filter(s=>s.name===who).find(s=>s.date===week),undefined,'betegnap: nem kerül betervezésre');}
console.log('PASS: profiles persist and survive old clients, server role/one-shift checks, full automatic matching and daily uniqueness, weekly rotation including skipped weeks/year boundary, fixed AM staff, leave/archive/capacity/calendar protection, independent AM/PM rows with legacy migration, available casting slots, non-overlapping tooltips, portrait split A4 PDF.');
// 1 műszakos hét: mindenki délelőtt; aki nem fér el a saját munkakörében, az Utómunkára kerül
{const one=automaticShiftFill({...staff,shiftModes:{[week]:1}},week);assert.ok(one.created.every(s=>s.shift==='Délelőtt'),'1 műszak: csak délelőtt');assert.equal(one.unplaced.length,0,'nincs elhelyezetlen (Utómunkára kerültek)');assert.ok(one.overflow.length>0);for(const o of one.overflow)for(const d of o.dates)assert.equal(one.created.find(s=>s.name===o.name&&s.date===d).area,'Utómunka');}
