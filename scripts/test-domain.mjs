import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseExport,parseCsv,arms,dateAdd,monday} from '../lib/model.ts';
const head=['Dátum','Gép költséghely','Munkafázis','Munkalap neve','Beírt darabszám','Selejt'];
const csv='\uFEFF'+head.join(';')+'\r\n2026. 11. 03.;Ferry-1;egyenes kar - Szerszám szerelés;"Termék; két rész";2;0\r\n2026. 11. 03.;Ferry-1;egyenes kar-Szerszám betöltés;Termék;2;0';
const a=parseExport(parseCsv(csv));assert.equal(a.errors.length,0);assert.equal(a.rows,2);assert.equal(a.records.filter(x=>x.kind==='Termék').reduce((n,r)=>n+r.qty,0),2);assert.equal(a.records[0].product,'Termék; két rész');
assert.equal(parseExport([head,['2026. 02. 31.','Ferry-1','Szerszám szerelés','A',1,0]]).errors.length,1);
assert.equal(parseExport([head,['2026. 11. 03.','Unknown','Szerszám szerelés','A',1,0]]).errors.length,1);
assert.equal(parseExport([head,['2026. 11. 03.','Ferry-1','Szerszám szerelés','A',-1,0]]).errors.length,1);
assert.equal(parseExport([[],[],head,['2026. 11. 03.','Orex-3','Szerszám szerelés','A','1,5',0]]).records[0].qty,1.5);
assert.throws(()=>parseCsv('a;"b'));
assert.equal(monday('2026-11-06'),'2026-11-02');assert.equal(dateAdd('2026-12-31',1),'2027-01-01');
assert.deepEqual(arms.filter(a=>a.shape==='Egyenes').map(a=>a.id),['Ferry-1','Ferry-3','Orex-3','RisingSun-B']);
const f='../normax-test-fixtures.json';if(fs.existsSync(f)){const fixtures=JSON.parse(fs.readFileSync(f,'utf8'));const totals=[];for(const rows of Object.values(fixtures)){const result=parseExport(rows);assert.deepEqual(result.errors,[]);totals.push(result.records.filter(r=>r.kind==='Termék').reduce((n,r)=>n+r.qty,0))}assert.deepEqual(totals,[128,129,129]);console.log('Original NormaX exports reconciled:',totals.join(' + '),'= 386');}
console.log('PASS: CSV quoting, header detection, quantities, dates, phase filtering, unknown arms, arm shapes, calendar boundaries.');
