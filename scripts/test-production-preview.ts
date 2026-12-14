// @ts-nocheck -- Integration fixtures include deliberately invalid uploads.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as XLSX from 'xlsx';
import {parseProductionWorkbook,parseMappedProductionWorkbook} from '../lib/excel';
import {readProductionFile} from '../lib/production-preview';
import {importProductionFile} from '../lib/production-import';
import {POST} from '../app/api/imports/production-preview/route';
import {database} from './testing/release-env';
const source='../upload/11.17 tv.xls';let fixture:Uint8Array;if(fs.existsSync(source))fixture=fs.readFileSync(source);else {const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.aoa_to_sheet([['Dátum','Alkalmazott','Gép költséghely','Munkafázis','Beírt darabszám'],['2026-11-16','Teszt','Orex-1','Kemencébe küldés',1]]),'Napi');fixture=new Uint8Array(XLSX.write(b,{type:'array',bookType:'xls'}))}const file=new File([fixture],'11.17 tv.xls');
const actual=parseProductionWorkbook(await file.arrayBuffer(),file.name);if(fs.existsSync(source)){assert.equal(actual.rows,171);assert.equal(actual.records.length,62)}assert.deepEqual(actual.errors,[]);assert.deepEqual(actual.dates,['2026-11-16']);assert.equal(actual.employeeColumn,true);
const formFor=(f:File)=>{const form=new FormData();form.append('file',f);return form};const request=(f=file,headers={})=>new Request('https://test/api/imports/production-preview',{method:'POST',body:formFor(f),headers});
globalThis.testAuthorized=false;assert.equal((await POST(request())).status,401);globalThis.testAuthorized=true;assert.equal((await POST(request(file,{origin:'https://other.test'}))).status,403);assert.equal((await POST(new Request('https://test/api/imports/production-preview',{method:'POST',headers:{'Content-Length':'51000001'}}))).status,413);
assert.equal((await POST(new Request('https://test/api/imports/production-preview',{method:'POST',body:new FormData()}))).status,400);assert.equal((await POST(request(new File(['bad'],'bad.csv')))).status,422);
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech','{"marker":"UNCHANGED"}',42);const before=database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech');
let response=await POST(request());assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.deepEqual((await response.json()).result,actual);
// A client-only decoding/recognition error automatically retries this real file
// through the authenticated preview endpoint, without creating an import.
let calls=0;globalThis.clientProductionFailure=true;globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,'/api/imports/production-preview');return POST(new Request('https://test'+url,{method:'POST',body:options.body}))};assert.deepEqual(await readProductionFile(file),actual);assert.equal(calls,1);
globalThis.clientProductionFailure=false;globalThis.clientProductionResult=actual;assert.deepEqual(await readProductionFile(file),actual);assert.equal(calls,1);
globalThis.clientProductionFailure=true;globalThis.testAuthorized=false;await assert.rejects(()=>readProductionFile(file),/Bejelentkezés/);globalThis.testAuthorized=true;
const after=database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech');assert.deepEqual(after,before);
// Header layout changes: line breaks, NBSP and report banners, XLS and XLSX.
const headers=['Dátum\n','Alkalmazott',' Gép\u00a0költséghely ','Munkafázis','Munkalap neve','Beírt\ndarabszám','Selejt'];
for(const type of ['xls','xlsx']){const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([...Array.from({length:45},()=>['Riport']),headers,[46342,'Teszt Dolgozó','Orex-1','Szerszám szerelés','Termék',7,0]]),'Napi export');const parsed=parseProductionWorkbook(XLSX.write(book,{type:'array',bookType:type}),'layout.'+type);assert.equal(parsed.rows,1);assert.equal(parsed.errors.length,0);assert.equal(parsed.records[0].qty,7);assert.equal(parsed.employeeColumn,true)}

const explicit={sheet:'Napibeirtmunkak',headerRow:2,columns:{date:31,arm:12,phase:11,qty:7,product:6,employee:3,scrap:8}};
if(fs.existsSync(source)){assert.deepEqual(parseMappedProductionWorkbook(await file.arrayBuffer(),file.name,explicit),actual);assert.equal(parseMappedProductionWorkbook(await file.arrayBuffer(),file.name,{...explicit,columns:{...explicit.columns,employee:-1}}).employeeColumn,false)}
assert.throws(()=>parseMappedProductionWorkbook(new Uint8Array(),'bad.xls',{...explicit,columns:{...explicit.columns,qty:12}}),/négy kötelező/);
const unknown=XLSX.utils.book_new();XLSX.utils.book_append_sheet(unknown,XLSX.utils.aoa_to_sheet([['DateX','MachineX','WorkX','QtyX'],['2026-11-16','Orex-1','Kemencébe küldés',7]]),'Ismeretlen fejléc');const unknownFile=new File([XLSX.write(unknown,{type:'array',bookType:'xls'})],'custom.xls');
response=await POST(request(unknownFile));assert.equal(response.status,422);const unknownBody=await response.json();assert.match(unknownBody.error,/automatikusan/);assert.equal(unknownBody.mapping,undefined);
await assert.rejects(()=>readProductionFile(unknownFile),/automatikusan/);
const varied=XLSX.utils.book_new();XLSX.utils.book_append_sheet(varied,XLSX.utils.aoa_to_sheet([['Dátum','Gép-költséghely','Munkafázis','Beírt darabszám (db)'],['2026-11-16','Orex-1','Kemencébe küldés',7]]),'Változó');response=await POST(request(new File([XLSX.write(varied,{type:'array',bookType:'xls'})],'aliases.xls')));assert.equal(response.status,200);assert.equal((await response.json()).result.rows,1);
assert.deepEqual(database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech'),before);
// Automatic recognition must be identical in the browser and the server.
for(const type of ['xls','xlsx']){
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Összesítés'],['Teljes darabszám',900]]),'Összesítő');
 const headers=['Munkalap darabszám','Beírt darabszám (db)','Munkafázis neve','Gép-költséghely','Beírás dátuma','Dolgozó neve','Munkalap megnevezése'];
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Napi termelési export'],[],headers,[900,7,'Szerszám szerelés','Orex-1',46342,'Teszt Elek','Termék A']]),'Napibeirtmunkak');
 const upload=new File([XLSX.write(book,{type:'array',bookType:type})],'automatic.'+type);
 const parsed=parseProductionWorkbook(await upload.arrayBuffer(),upload.name);
 assert.equal(parsed.rows,1);assert.equal(parsed.records[0].qty,7);assert.equal(parsed.records[0].employee,'Teszt Elek');assert.equal(parsed.records[0].product,'Termék A');assert.deepEqual(parsed.errors,[]);
 response=await POST(request(upload));const body=await response.json();assert.equal(response.status,200);assert.deepEqual(body.result,parsed);assert.equal(body.mapping,undefined);
 // A second populated production sheet is never silently discarded.
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([headers,[900,8,'Szerszám szerelés','Orex-1',46342,'Másik Elek','Termék B']]),'Második export');
 assert.throws(()=>parseProductionWorkbook(XLSX.write(book,{type:'array',bookType:type}),'ambiguous.'+type),/Több termelési/);
}
assert.deepEqual(database.prepare('SELECT payload,revision FROM workspace WHERE id=?').get('rotatech'),before);
console.log('PASS: XLS/XLSX automatic sheet, header and alias recognition; daily quantity distinguished from work order total; browser fallback and authenticated server; no mapping form or data writes; ambiguous sheets and invalid files rejected.');
console.log(fs.existsSync(source)?'Original XLS fixture verified.':'Original XLS unavailable; generated export fixtures verified.');

// One selection persists immediately, preserving other days and preventing duplicates.
const other={...actual.records[0],date:'2026-11-15',qty:99};
const state={plans:[],shifts:[],weeks:{},products:[],employees:[],settings:{am:8,pm:8},audit:[],imports:[{id:'old',name:'old.xls',at:'',dates:['2026-11-15','2026-11-16'],rows:2,records:[other,{...actual.records[0],qty:999}]}]};
let persisted,writes=0;const persist=async next=>{writes++;persisted=next};
const success=await importProductionFile(file,state,async()=>actual,persist);
assert.match(success,/betöltve/);assert.equal(writes,1);assert.equal(persisted.imports.length,2);assert.deepEqual(persisted.imports[0].dates,['2026-11-15']);assert.deepEqual(persisted.imports[0].records,[other]);assert.deepEqual(persisted.imports[1].records,actual.records);
await importProductionFile(file,persisted,async()=>actual,persist);assert.equal(persisted.imports.length,2);assert.deepEqual(persisted.imports[1].records,actual.records);assert.equal(state.imports[0].records[1].qty,999);
const written=writes;
await assert.rejects(()=>importProductionFile(file,state,async()=>({...actual,errors:['3. sor: hibás dátum']}),persist),/import nem történt/);assert.equal(writes,written);
await assert.rejects(()=>importProductionFile(file,state,async()=>{throw Error('Nem megfelelő fájl')},persist),/Nem megfelelő/);assert.equal(writes,written);
await assert.rejects(()=>importProductionFile(file,state,async()=>actual,async()=>{throw Error('Mentési ütközés')}),/Mentési ütközés/);
console.log('PASS: direct import saves once without approval, replaces overlapping days without duplication, preserves other days, and returns success only after persistence; invalid files and failed saves produce errors.');
