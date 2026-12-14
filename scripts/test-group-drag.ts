// @ts-nocheck -- Exercise actual drag/drop event handlers and the save boundary.
import assert from 'node:assert/strict';
import EmployeeGroupBoard from '../app/employee-group-board';
import {HookHost} from './testing/profile-hook-host';
import {employeeKey} from '../lib/employees';
const nodes=r=>Array.isArray(r)?r.flatMap(nodes):r&&typeof r==='object'?[r,...nodes(r.props?.children)]:[];
let data={plans:[],shifts:[],imports:[],products:[],employees:['Teszt Ember'],employeeProfiles:{[employeeKey('Teszt Ember')]:{role:'Gépkezelő',shiftCount:2,shiftGroup:'A',managerRole:'Műszakvezető'}},settings:{am:8,pm:8},audit:[],weeks:{}};
let calls=0,finish;let props={data,busy:false,save:async next=>{calls++;return new Promise(resolve=>{finish=ok=>{if(ok){data=next;props={...props,data}}resolve(ok)}})}};const host=new HookHost(EmployeeGroupBoard,props);
const all=()=>nodes(host.tree),tile=()=>all().find(n=>n.type==='article'),col=g=>all().find(n=>n.type==='section'&&n.props['aria-label']===g+' műszak');
const transfer={value:'',setData(_key,v){this.value=v},getData(){return this.value}};
tile().props.onDragStart({dataTransfer:transfer});host.render();let prevented=false;col('C').props.onDragOver({dataTransfer:transfer,preventDefault(){prevented=true}});assert.ok(prevented);host.render();col('C').props.onDrop({dataTransfer:transfer,preventDefault(){}});host.render();assert.equal(calls,1);assert.equal(tile().props.draggable,false);assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].shiftGroup,'A','No optimistic success before save');finish(true);await new Promise(resolve=>setImmediate(resolve));host.render(props);assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].shiftGroup,'C');assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].shiftCount,1);assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].managerRole,'Műszakvezető');
let select=all().find(n=>n.type==='select');select.props.onChange({target:{value:'B'}});host.render();finish(false);await new Promise(resolve=>setImmediate(resolve));host.render(props);assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].shiftGroup,'C');assert.ok(all().some(n=>n.props?.role==='alert'));
select=all().find(n=>n.type==='select');select.props.onChange({target:{value:'B'}});host.render();finish(true);await new Promise(resolve=>setImmediate(resolve));host.render(props);assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].shiftGroup,'B');assert.equal(data.employeeProfiles[employeeKey('Teszt Ember')].shiftCount,2);
console.log('PASS: actual tile drag/drop and accessible select save C/B changes; blocks during save; failed save retains original group; supervisor role preserved.');
