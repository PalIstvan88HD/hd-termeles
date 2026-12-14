// @ts-nocheck -- Deterministic group, hierarchy and persistence fixtures.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {employeeKey} from '../lib/employees';
import {addEmployee,archiveEmployee} from '../lib/employee-directory';
import {setEmployeeProfile,employeeShiftGroup} from '../lib/employee-profiles';
import {groupShift,setShiftGroups,moveEmployeeGroup} from '../lib/shift-groups';
import {automaticShiftFill} from '../lib/auto-shifts';
import {organizationTree} from '../lib/organization';
import {baseCalendar} from '../lib/work-calendar';
import {dateAdd} from '../lib/model';
import ShiftGroupManager from '../app/shift-group-manager';
import SettingsSection from '../app/settings-section';
import OrganizationChart from '../app/organization-chart';
import {PUT,GET} from '../app/api/state/route';
import {database} from './testing/release-env';
let state={plans:[],shifts:[],imports:[],products:[],employees:[],settings:{am:8,pm:8},audit:[],weeks:{}};
const person=(name,role,shiftCount,shiftGroup='',managerRole='')=>{state=setEmployeeProfile(addEmployee(state,name),name,{role,shiftCount,...(shiftGroup?{shiftGroup}:{}),...(managerRole?{managerRole}:{})})};
person('Tulaj Donos','Tulajdonos',1);person('Termelés Vezető','Termelésvezető',1,'','Tulajdonos');person('A Vezető','Műszakvezető',2,'A','Termelésvezető');person('B Vezető','Műszakvezető',2,'B','Termelésvezető');person('A Dolgozó','Gépkezelő',2,'A','Műszakvezető');person('B Dolgozó','Gépkezelő',2,'B','Műszakvezető');person('Állandó Délelőtt','Raktáros',1,'','Termelésvezető');
state=setShiftGroups(state,{}, {week:'2026-11-16',aShift:'Délelőtt'});
for(const weeks of [-2,-1,0,1,2,7,54]){const week=dateAdd('2026-11-16',weeks*7);assert.equal(groupShift(state,'A',week),Math.abs(weeks)%2?'Délután':'Délelőtt');assert.notEqual(groupShift(state,'A',week),groupShift(state,'B',week))}
let filled=automaticShiftFill(state,'2026-11-16',[],{'2026':baseCalendar(2026)});for(const name of ['A Vezető','A Dolgozó','Állandó Délelőtt'])assert.ok(filled.created.filter(s=>s.name===name).every(s=>s.shift==='Délelőtt'));assert.ok(filled.created.some(s=>s.name==='A Dolgozó'));assert.ok(filled.created.filter(s=>s.name.startsWith('B ')).every(s=>s.shift==='Délután'));
const next=automaticShiftFill(filled.state,'2026-11-23',[],{'2026':baseCalendar(2026)});assert.ok(next.created.filter(s=>s.name.startsWith('A ')).every(s=>s.shift==='Délután'));assert.ok(next.created.filter(s=>s.name.startsWith('B ')).every(s=>s.shift==='Délelőtt'));assert.ok(next.created.filter(s=>s.name==='Állandó Délelőtt').every(s=>s.shift==='Délelőtt'));
const old={id:'manual',date:'2026-11-16',name:'A Dolgozó',area:'Ferry',shift:'Délután',row:0,slot:'1. hely',status:'Beosztva',hours:8,actual:null};const conflict=automaticShiftFill({...state,shifts:[old]},'2026-11-16',[],{'2026':baseCalendar(2026)});assert.ok(conflict.state.shifts.some(s=>s.id==='manual'&&s.shift==='Délután'));assert.ok(conflict.groupConflicts.some(c=>c.name==='A Dolgozó'&&c.expected==='Délelőtt'));
assert.throws(()=>setShiftGroups(state,{'Állandó Délelőtt':'A'},{week:'2026-11-16',aShift:'Délelőtt'}),/kétműszakos/);
const single=setEmployeeProfile(state,'A Dolgozó',{...state.employeeProfiles[employeeKey('A Dolgozó')],shiftCount:1});assert.equal(single.employeeProfiles[employeeKey('A Dolgozó')].shiftGroup,'');
// Direct manager is a role; A/B selects the appropriate incumbent without storing a person.
const walk=rows=>rows.flatMap(n=>[n,...walk(n.children)]);let nodes=walk(organizationTree(state).roots);assert.ok(nodes.some(n=>n.name==='A műszak'));assert.ok(nodes.some(n=>n.name==='B műszak'));assert.equal(nodes.find(n=>n.name==='A Dolgozó').manager,employeeKey('A Vezető'));assert.equal(nodes.find(n=>n.name==='B Dolgozó').manager,employeeKey('B Vezető'));
const originalRole=state.employeeProfiles[employeeKey('A Dolgozó')].managerRole;let replaced=archiveEmployee(state,'A Vezető');replaced=setEmployeeProfile(addEmployee(replaced,'Új A Vezető'),'Új A Vezető',{role:'Műszakvezető',shiftCount:2,shiftGroup:'A',managerRole:'Termelésvezető'});nodes=walk(organizationTree(replaced).roots);assert.equal(nodes.find(n=>n.name==='A Dolgozó').manager,employeeKey('Új A Vezető'));assert.equal(replaced.employeeProfiles[employeeKey('A Dolgozó')].managerRole,originalRole);
assert.throws(()=>setEmployeeProfile(state,'Termelés Vezető',{role:'Termelésvezető',shiftCount:1,managerRole:'Gépkezelő'}),/Körkörös/);
const chart=renderToStaticMarkup(React.createElement(OrganizationChart,{data:state}));assert.ok(chart.includes('A műszak'));assert.ok(chart.includes('B műszak'));
const panel=renderToStaticMarkup(React.createElement(ShiftGroupManager,{data:state,employees:state.employees,busy:false,save:async()=>true}));assert.ok(panel.includes('A Dolgozó műszakcsoportja'));assert.ok(panel.includes('Állandó Délelőtt műszakcsoportja'));const collapsed=renderToStaticMarkup(React.createElement(SettingsSection,{title:'Panel'},React.createElement('input',{defaultValue:'Nem mentett adat'})));assert.match(collapsed,/<section id="sec-[a-z0-9-]+" class="tile-section/);assert.ok(collapsed.includes('Nem mentett adat'),'Native collapsed section retains its child fields');
// Groups/reference/role-based reporting persist and survive an older client.
globalThis.testAuthorized=true;database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);
const request=(incoming,revision)=>new Request('https://test/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:incoming,revision,message:'A/B csoportok mentve'})});let response=await PUT(request(state,42));assert.equal(response.status,200);let saved=await response.json();const older=structuredClone(saved.state);delete older.shiftGroupRotation;for(const p of Object.values(older.employeeProfiles)){delete p.shiftGroup;delete p.managerRole}
response=await PUT(request(older,saved.revision));assert.equal(response.status,200);saved=await response.json();assert.equal(saved.state.employeeProfiles[employeeKey('A Dolgozó')].shiftGroup,'A');assert.equal(saved.state.employeeProfiles[employeeKey('A Dolgozó')].managerRole,'Műszakvezető');assert.deepEqual(saved.state.shiftGroupRotation,state.shiftGroupRotation);
const bad=structuredClone(saved.state);bad.employeeProfiles[employeeKey('Állandó Délelőtt')].shiftGroup='A';assert.equal((await PUT(request(bad,saved.revision))).status,400);
assert.equal((await (await GET()).json()).state.employeeProfiles[employeeKey('B Dolgozó')].shiftGroup,'B');
console.log('PASS: A/B groups rotate together across skipped weeks/year boundaries; single-shift staff excluded; manual assignments preserved with conflict reports; role-based supervisors survive replacement; organizational A/B branches, collapsed forms and real state persistence/old-client protection verified.');

// C is fixed AM and dragging between groups updates the same canonical employee profile.
let moved=moveEmployeeGroup(state,'A Dolgozó','C');let cp=moved.employeeProfiles[employeeKey('A Dolgozó')];assert.equal(cp.shiftCount,1);assert.equal(cp.role,'Gépkezelő');assert.equal(cp.shiftGroup,'C');assert.equal(cp.managerRole,'Műszakvezető');for(const week of ['2026-11-16','2026-11-23','2027-01-04'])assert.equal(groupShift(moved,'C',week),'Délelőtt');
assert.equal(employeeShiftGroup({role:'Gépkezelő',shiftCount:1}),'C');assert.equal(employeeShiftGroup({role:'Raktáros',shiftCount:1}),'');
const cfill=automaticShiftFill(moved,'2026-11-23',[],{'2026':baseCalendar(2026)});assert.ok(cfill.created.some(s=>s.name==='A Dolgozó'));assert.ok(cfill.created.filter(s=>s.name==='A Dolgozó').every(s=>s.shift==='Délelőtt'));
moved=moveEmployeeGroup(moved,'A Dolgozó','B');assert.equal(moved.employeeProfiles[employeeKey('A Dolgozó')].shiftCount,2);assert.equal(moved.employeeProfiles[employeeKey('A Dolgozó')].shiftGroup,'B');assert.equal(walk(organizationTree(moved).roots).find(n=>n.name==='A Dolgozó').manager,employeeKey('B Vezető'));
const cState=moveEmployeeGroup(state,'A Dolgozó','C');response=await PUT(request(cState,saved.revision));assert.equal(response.status,200);const csaved=await response.json();assert.equal(csaved.state.employeeProfiles[employeeKey('A Dolgozó')].shiftGroup,'C');const cold=structuredClone(csaved.state);for(const p of Object.values(cold.employeeProfiles))delete p.shiftGroup;response=await PUT(request(cold,csaved.revision));assert.equal(response.status,200);assert.equal((await response.json()).state.employeeProfiles[employeeKey('A Dolgozó')].shiftGroup,'C');
const portraitChart=renderToStaticMarkup(React.createElement(OrganizationChart,{data:state,photos:{[employeeKey('A Dolgozó')]:{key:employeeKey('A Dolgozó'),name:'A Dolgozó',updatedAt:'test'}}}));assert.ok(portraitChart.includes('<image href="/api/employees/photo?employee='),'Tree includes authenticated portrait URL');
console.log('PASS: C fixed-AM group, canonical C/A/B moves, hierarchy reassignment, profile/real API reload, old-client preservation and SVG portraits.');

// The printable export embeds portraits as PDF image resources, including loose employee detail pages.
const {organizationPDF}=await import('../lib/organization-pdf');const {PDFDocument,PDFName}=await import('pdf-lib');const {writeFileSync,mkdirSync}=await import('node:fs');
const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64'));
const portraitPDF=await organizationPDF(cState,[],async key=>key===employeeKey('A Dolgozó')?{bytes:png,type:'image/png'}:undefined);const pd=await PDFDocument.load(portraitPDF);assert.ok(pd.getPages().some(p=>p.node.Resources()?.get(PDFName.of('XObject'))),'PDF contains embedded employee portrait');mkdirSync('tmp/pdfs',{recursive:true});writeFileSync('tmp/pdfs/organization-abc-portraits.pdf',portraitPDF);
const {GET:orgGET}=await import('../app/api/reports/organization/route');const {env}=await import('./testing/release-env');database.prepare('INSERT INTO employee_photos(key,name,object_key,content_type,updated_at) VALUES (?,?,?,?,?)').run(employeeKey('A Dolgozó'),'A Dolgozó','test-portrait','image/png','test');await env.BUCKET.put('test-portrait',png);const orgResponse=await orgGET();assert.equal(orgResponse.status,200);const exported=await PDFDocument.load(await orgResponse.arrayBuffer());assert.ok(exported.getPages().some(p=>p.node.Resources()?.get(PDFName.of('XObject'))),'Actual authenticated PDF route loads stored portraits');
console.log('PASS: printable portrait embedding and authenticated PDF route storage integration.');
