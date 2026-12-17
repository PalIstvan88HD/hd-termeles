// @ts-nocheck -- Integration fixtures test organizational changes and malformed requests.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PDFDocument} from 'pdf-lib';
import {mkdirSync,writeFileSync} from 'node:fs';
import {employeeKey} from '../lib/employees';
import {addEmployee,archiveEmployee} from '../lib/employee-directory';
import {setEmployeeProfile,addJobRole,removeJobRole,jobRoles,validateEmployeeOrganization} from '../lib/employee-profiles';
import {organizationTree,layoutOrganization} from '../lib/organization';
import {organizationPDF} from '../lib/organization-pdf';
import {seniorityPDF} from '../lib/seniority-pdf';
import EmployeePhotosManager from '../app/employee-photos';
import OrganizationChart from '../app/organization-chart';
import {PUT,GET} from '../app/api/state/route';
import {database} from './testing/release-env';
let state={plans:[],shifts:[],imports:[],products:[],employees:['Tulaj Donos','Termelés Vezető','Karbantartás Vezető','Minőség Vezető','Műszak Vezető','Teszt Kolléga'],settings:{am:8,pm:8},audit:[],weeks:{}};
const profile=(name,role,manager='',shiftCount=1)=>{state=setEmployeeProfile(state,name,{role,shiftCount,manager:employeeKey(manager)})};
profile('Tulaj Donos','Tulajdonos');profile('Termelés Vezető','Termelésvezető','Tulaj Donos');profile('Karbantartás Vezető','Karbantartás vezető','Tulaj Donos');profile('Minőség Vezető','Minőségügyi vezető','Tulaj Donos');profile('Műszak Vezető','Műszakvezető','Termelés Vezető');profile('Teszt Kolléga','Gépkezelő','Műszak Vezető',2);
let tree=organizationTree(state);assert.equal(tree.roots.length,1);assert.equal(tree.roots[0].name,'Tulaj Donos');assert.equal(tree.roots[0].children.length,3);assert.equal(tree.roots[0].children[0].children[0].children[0].name,'Teszt Kolléga');assert.equal(tree.count,6);
const layout=layoutOrganization(tree.roots);assert.equal(layout.boxes.length,6);for(const n of layout.boxes){assert.ok(n.x>=0&&n.y>=0);assert.ok(n.x+200<=layout.width);assert.ok(n.y+76<=layout.height)}
assert.throws(()=>setEmployeeProfile(state,'Teszt Kolléga',{role:'Gépkezelő',shiftCount:2,manager:employeeKey('Teszt Kolléga')}),/saját/);
assert.throws(()=>setEmployeeProfile(state,'Termelés Vezető',{role:'Termelésvezető',shiftCount:1,manager:employeeKey('Teszt Kolléga')}),/Körkörös/);
assert.throws(()=>setEmployeeProfile(state,'Tulaj Donos',{role:'Tulajdonos',shiftCount:1,manager:employeeKey('Termelés Vezető')}),/tetején/);
assert.throws(()=>setEmployeeProfile(state,'Teszt Kolléga',{role:'Gépkezelő',shiftCount:2,manager:'nincs ilyen kolléga'}),/nem aktív/);
const replaced=archiveEmployee(state,'Műszak Vezető');assert.equal(replaced.employeeProfiles[employeeKey('Teszt Kolléga')].managerRole,'Műszakvezető');assert.ok(organizationTree(replaced).count===5,'Role-based reports survive a manager leaving');
state=addJobRole(state,'Minőségellenőr');assert.ok(jobRoles(state).includes('Minőségellenőr'));assert.throws(()=>addJobRole(state,'minőségellenőr'),/már szerepel/);state=setEmployeeProfile(state,'Teszt Kolléga',{role:'Minőségellenőr',shiftCount:1,manager:employeeKey('Minőség Vezető')});assert.throws(()=>removeJobRole(state,'Minőségellenőr'),/sorold át/);state=setEmployeeProfile(state,'Teszt Kolléga',{role:'Gépkezelő',shiftCount:2,manager:employeeKey('Műszak Vezető')});state=removeJobRole(state,'Minőségellenőr');assert.ok(!jobRoles(state).includes('Minőségellenőr'));
// One transaction creates the employee and their complete profile.
state=setEmployeeProfile(addEmployee(state,'Új Kolléga'),'Új Kolléga',{role:'Utómunkás',shiftCount:1,manager:employeeKey('Műszak Vezető')});validateEmployeeOrganization(state);
const props={employees:state.employees,profiles:state.employeeProfiles,photos:{},onChange:()=>{},loadError:'',onAdd:async()=>true,onRemove:async()=>true,onProfileChange:async()=>true,roles:jobRoles(state)};
let html=renderToStaticMarkup(React.createElement(EmployeePhotosManager,props));assert.ok(html.includes('class="employee-add-tile"'));assert.ok(html.includes('aria-label="Új kolléga felvétele"'));assert.ok(html.includes('Kolléga közvetlen felettese'));assert.ok(html.includes('Termelésvezető'));
html=renderToStaticMarkup(React.createElement(EmployeePhotosManager,{...props,employees:[],profiles:{}}));assert.ok(html.includes('class="employee-add-tile"'),'Plus tile remains visible with no employees');
html=renderToStaticMarkup(React.createElement(OrganizationChart,{data:state}));assert.ok(html.includes('Kollégák szervezeti fája'));assert.ok(html.includes('/api/reports/organization'));assert.ok(html.includes('Tulaj Donos'));
mkdirSync('tmp/pdfs',{recursive:true});const printSample=await organizationPDF(state);writeFileSync('tmp/pdfs/organization-sample.pdf',printSample);let pdf=await PDFDocument.load(printSample);assert.equal(pdf.getPageCount(),1);assert.ok(Math.abs(pdf.getPage(0).getWidth()-1190.55)<1);
let large=state;for(let i=0;i<40;i++)large=setEmployeeProfile(addEmployee(large,'Dolgozó '+i),'Dolgozó '+i,{role:'Gépkezelő',shiftCount:2,manager:employeeKey('Műszak Vezető')});pdf=await PDFDocument.load(await organizationPDF(large));assert.ok(pdf.getPageCount()>2,'Large organizations get readable continuation pages');
// Real endpoint persists roles/manager, rejects cycles, and protects fields from older clients.
globalThis.testAuthorized=true;database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);
const request=(incoming,revision)=>new Request('https://test/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:incoming,revision,message:'Szervezet beállítva'})});
let response=await PUT(request(state,42));assert.equal(response.status,200);let saved=await response.json();assert.equal(saved.state.employeeProfiles[employeeKey('Új Kolléga')].manager,employeeKey('Műszak Vezető'));
const older=structuredClone(saved.state);delete older.jobRoles;for(const p of Object.values(older.employeeProfiles))delete p.manager;
response=await PUT(request(older,saved.revision));assert.equal(response.status,200);saved=await response.json();assert.deepEqual(saved.state.jobRoles,state.jobRoles);assert.equal(saved.state.employeeProfiles[employeeKey('Új Kolléga')].manager,employeeKey('Műszak Vezető'));
const bad=structuredClone(saved.state);bad.employeeProfiles[employeeKey('Műszak Vezető')].managerRole='Utómunkás';assert.equal((await PUT(request(bad,saved.revision))).status,400);
const reloaded=await (await GET()).json();assert.equal(reloaded.revision,saved.revision);assert.equal(organizationTree(reloaded.state).count,7);
console.log('PASS: dynamic job roles, in-use deletion protection, explicit manager hierarchy, self/cycle/unknown-manager prevention, one-transaction employee creation, always-visible plus tile, SVG hierarchy, readable multipage PDF, real persistence and old-client preservation.');
pdf=await PDFDocument.load(await seniorityPDF(large,'2026-12-17'));assert.ok(pdf.getPageCount()>=2,'Seniority PDF paginates');console.log('PASS: seniority PDF.');
