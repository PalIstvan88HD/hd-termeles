// @ts-nocheck -- Integration fixtures exercise selected imports and rejected saves.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {revokeImportedFile} from '../lib/import-revocation';
import {mergeActuals} from '../lib/report';
import {mergeMaterials} from '../lib/materials';
import ImportRevokeDialog from '../app/import-revoke-dialog';
import ImportSuccess from '../app/import-success';
import {PUT,GET} from '../app/api/state/route';
import {database} from './testing/release-env';
const record=(date,qty)=>({date,qty,arm:'Orex-1',product:'Tartály',kind:'Termék',scrap:0});
const historical=[record('2026-11-10',40),record('2026-11-11',50)];
const production={id:'selected',name:'11.11-10 tv.xls',at:'2026-11-12T08:00:00Z',dates:['2026-11-10','2026-11-11'],rows:2,records:[record('2026-11-10',5),record('2026-11-11',6)]};
const other={...production,id:'other',name:'other.xls',dates:['2026-11-12'],rows:1,records:[record('2026-11-12',7)]};
const mat=(qty)=>({id:crypto.randomUUID(),name:`material-${qty}.xls`,at:'',hash:String(qty),from:'2026-11-10',to:'2026-11-10',sourceRows:1,materialRows:1,excludedRows:0,records:[{date:'2026-11-10',sku:'101',group:'polietilén',kg:qty}]});
const oldMaterial=mat(10),newMaterial=mat(20);
const state={plans:[],shifts:[],imports:[production,other],materialImports:[oldMaterial,newMaterial],products:['Tartály'],employees:[],settings:{am:8,pm:8},audit:[],weeks:{}};
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);
globalThis.testAuthorized=true;globalThis.confirm=()=>{throw Error('Native confirmation is blocked in embedded views')};
let current=state,revision=42,writes=0;
const persist=async(next,message)=>{writes++;const response=await PUT(new Request('https://test/api/state',{method:'PUT',headers:{'Content-Type':'application/json',origin:'https://test'},body:JSON.stringify({state:next,revision,message})}));const body=await response.json();if(!response.ok)throw Error(body.error);current=body.state;revision=body.revision};
const message=await revokeImportedFile(current,'production','selected',persist);
assert.match(message,/visszavonva/);assert.equal(writes,1);assert.equal(revision,43);assert.deepEqual(current.imports,[other]);assert.deepEqual(current.materialImports,state.materialImports);assert.equal(state.imports.length,2,'Input state is not changed before server confirmation');
assert.deepEqual(mergeActuals(historical,current.imports),[...historical,...other.records],'Historical base reappears only for the revoked days');
const reload=await (await GET()).json();assert.deepEqual(reload.state.imports,[other],'Revocation survives reload');assert.ok(reload.state.audit.at(-1).text.includes(production.name));
// Material revocation restores a still-preserved earlier material import only.
await revokeImportedFile(current,'material',newMaterial.id,persist);assert.equal(revision,44);assert.deepEqual(current.imports,[other]);assert.equal(mergeMaterials(current.materialImports)[0].kg,10);
const prior=database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech');
await assert.rejects(()=>revokeImportedFile(state,'production','missing',persist),/nem található/);assert.equal(writes,2);
await assert.rejects(()=>revokeImportedFile(state,'production','selected',async(next,message)=>{const response=await PUT(new Request('https://test/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:next,revision:42,message})}));assert.equal(response.status,409);throw Error((await response.json()).error)}),/másik ablakból/);
assert.deepEqual(database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech'),prior);
await assert.rejects(()=>revokeImportedFile(state,'production','selected',async()=>{throw Error('Hálózati hiba')}),/Hálózati/);
// In-app dialog works without browser confirm(), shows the exact multi-day file and errors.
const props={name:production.name,period:production.dates.join(', '),busy:false,error:'Mentési ütközés',onCancel:()=>{},onConfirm:()=>{}};
const dialog=renderToStaticMarkup(React.createElement(ImportRevokeDialog,props));assert.match(dialog,/role="alertdialog"/);assert.ok(dialog.includes(production.name));assert.ok(dialog.includes('2026-11-10, 2026-11-11'));assert.match(dialog,/role="alert">Mentési ütközés/);assert.ok(dialog.includes('Mégse'));assert.ok(dialog.includes('Import visszavonása'));
const pending=renderToStaticMarkup(React.createElement(ImportRevokeDialog,{...props,busy:true,error:''}));assert.equal((pending.match(/disabled=""/g)||[]).length,2);assert.ok(pending.includes('Visszavonás mentése…'));
const success=renderToStaticMarkup(React.createElement(ImportSuccess,{message,title:'Sikeres visszavonás',onDismiss:()=>{}}));assert.ok(success.includes('Sikeres visszavonás'));assert.ok(!success.includes('Sikeres importálás'));
console.log('PASS: production/material revocations persist through the real state API; only selected imports removed; multi-day historical fallback and material fallback restored; conflicts and network errors never report success; embedded-safe dialog shows file, dates, progress and save errors.');
