import assert from 'node:assert/strict';
import {planRows,stabilizeRows,minimumPlanRows} from '../lib/planner-rows.ts';
const dates=['2026-11-09','2026-11-10'];
const p=(id,date=dates[0],row)=>({id,date,arm:'Ferry-1',...(row===undefined?{}:{row})});
const legacy=[p('a'),p('b'),p('c',dates[1])];
let layout=planRows(legacy,dates,'Ferry-1');assert.equal(layout.count,2);assert.equal(layout.positions.get('b'),1);assert.equal(layout.positions.get('c'),0);
const stable=stabilizeRows(legacy,dates,'Ferry-1');const removed=stable.filter(p=>p.id!=='a');layout=planRows(removed,dates,'Ferry-1',2);assert.equal(layout.positions.get('b'),1);assert.equal(layout.count,2);
layout=planRows([...removed,p('replacement',dates[0],0)],dates,'Ferry-1',2);assert.equal(layout.positions.get('replacement'),0);assert.equal(layout.positions.get('b'),1);
assert.equal(planRows([],dates,'Orex-3',4).count,4);
layout=planRows([p('explicit',dates[0],0),p('legacy')],dates,'Ferry-1');assert.equal(layout.positions.get('legacy'),1);
layout=planRows([p('x',dates[0],2),p('y',dates[0],2)],dates,'Ferry-1');assert.notEqual(layout.positions.get('x'),layout.positions.get('y'));
assert.equal(planRows(legacy,dates,'RisingSun-A').positions.size,0);
console.log('Planner rows: legacy allocation, multiple tools, empty rows, replacement, collision handling and arm isolation passed.');

for(const arm of ['Ferry-1','Ferry-3','Orex-3','RisingSun-B']){assert.equal(minimumPlanRows(arm),2);assert.equal(planRows([],dates,arm).count,2);assert.equal(planRows([],dates,arm,1).count,2);assert.equal(planRows([],dates,arm,3).count,3)}
for(const arm of ['Ferry-2','Ferry-4','Ferry-5','Orex-1','Orex-2','RisingSun-A','RisingSun-C'])assert.equal(planRows([],dates,arm).count,1);
console.log('Straight arms always provide two base tool slots, including empty weeks and legacy saved minimum=1. Extra rows remain supported.');
