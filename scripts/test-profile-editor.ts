// @ts-nocheck -- Hook host tests exercise the real component's controlled fields.
import assert from 'node:assert/strict';
import EmployeePhotosManager from '../app/employee-photos';
import {HookHost} from './testing/profile-hook-host';
import {setEmployeeProfile} from '../lib/employee-profiles';
import {employeeKey} from '../lib/employees';
import {PUT,GET} from '../app/api/state/route';
import {database} from './testing/release-env';
const nodes=(root:any):any[]=>Array.isArray(root)?root.flatMap(nodes):root&&typeof root==='object'?[root,...nodes(root.props?.children)]:[];
const text=(root:any):string=>Array.isArray(root)?root.map(text).join(''):typeof root==='string'||typeof root==='number'?String(root):root?.props?text(root.props.children):'';
const find=(host,type,label)=>{const found=nodes(host.tree).find(n=>n.type===type&&n.props['aria-label']===label);assert.ok(found,`${type}: ${label}`);return found};
const button=host=>nodes(host.tree).find(n=>n.type==='form'&&n.props.className==='employee-profile-form').props.children.find(n=>n.type==='button');
const form=host=>nodes(host.tree).find(n=>n.type==='form'&&n.props.className==='employee-profile-form');
let calls=[];let finish;
const props={employees:['Bálint Roland','Másik Dolgozó'],photos:{},loadError:'',onChange:()=>{},onAdd:async()=>true,onRemove:async()=>true,onProfileChange:async(name,profile)=>{calls.push({name,profile});return new Promise(resolve=>{finish=resolve})}};
const host=new HookHost(EmployeePhotosManager,props);
const change=(label,value)=>{find(host,'select',label).props.onChange({target:{value}});host.render()};
assert.equal(button(host).props.disabled,true);
change('Kolléga munkaköre','Karbantartó');change('Kolléga műszakrendje','1');
assert.equal(find(host,'select','Kolléga munkaköre').props.value,'Karbantartó');assert.equal(find(host,'select','Kolléga műszakrendje').props.value,1);assert.equal(button(host).props.disabled,false);
// Parent re-renders and newly allocated empty/maps for other employees must not erase a draft.
for(let i=0;i<5;i++)host.render({...props,profiles:{}});
host.render({...props,profiles:{[employeeKey('Másik Dolgozó')]:{role:'Raktáros',shiftCount:2}}});
assert.equal(find(host,'select','Kolléga munkaköre').props.value,'Karbantartó');assert.equal(button(host).props.disabled,false);
const pending=form(host).props.onSubmit({preventDefault(){}});await form(host).props.onSubmit({preventDefault(){}});host.render();assert.equal(calls.length,1,'Double submit is blocked');assert.deepEqual(calls[0],{name:'Bálint Roland',profile:{role:'Karbantartó',shiftCount:1}});assert.equal(button(host).props.disabled,true);assert.equal(button(host).props['aria-busy'],true);assert.equal(text(button(host)),'Mentés…');
finish(false);await pending;host.render();assert.equal(button(host).props.disabled,false);assert.equal(find(host,'select','Kolléga munkaköre').props.value,'Karbantartó');assert.equal(find(host,'select','Kolléga műszakrendje').props.value,1);assert.ok(text(host.tree).includes('A választott beállítások megmaradtak'));
// Retry using the real authenticated state endpoint, then verify a reload.
let state={plans:[],shifts:[],imports:[],products:[],employees:props.employees,settings:{am:8,pm:8},audit:[],weeks:{}};
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);globalThis.testAuthorized=true;
const serverSave=async(name,profile)=>{const next=setEmployeeProfile(state,name,profile),response=await PUT(new Request('https://test/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:next,revision:42,message:name+' munkaköre és műszakrendje módosítva'})}));assert.equal(response.status,200);state=(await response.json()).state;host.render({...props,profiles:state.employeeProfiles,onProfileChange:serverSave});return true};
host.render({...props,profiles:{},onProfileChange:serverSave});await form(host).props.onSubmit({preventDefault(){}});host.render();assert.equal(button(host).props.disabled,false);assert.ok(text(host.tree).includes('Bálint Roland adatai mentve.'));
const reloaded=(await (await GET()).json()).state;assert.deepEqual(reloaded.employeeProfiles[employeeKey('Bálint Roland')],{role:'Karbantartó',shiftCount:1});
change('Fényképhez választott dolgozó','Másik Dolgozó');assert.equal(find(host,'select','Kolléga munkaköre').props.value,'');assert.equal(find(host,'select','Kolléga műszakrendje').props.value,2);assert.equal(button(host).props.disabled,true);
change('Fényképhez választott dolgozó','Bálint Roland');assert.equal(find(host,'select','Kolléga munkaköre').props.value,'Karbantartó');assert.equal(find(host,'select','Kolléga műszakrendje').props.value,1);
console.log('PASS: actual profile editor retains role/shift choices with missing or fresh profiles maps; enables save; locks only while saving; prevents double submission; preserves failed drafts; persists via the real state API and reloads; employee switching does not leak another draft.');

// The permanent plus tile opens a full employee form, including role, shift and supervisor.
globalThis.document={activeElement:null,addEventListener(){},removeEventListener(){}};
let added;const addProps={...props,employees:['Tulaj Donos'],profiles:{[employeeKey('Tulaj Donos')]:{role:'Tulajdonos',shiftCount:1}},onAdd:async(name,profile)=>{added={name,profile};return false}};
const addHost=new HookHost(EmployeePhotosManager,addProps);const tile=nodes(addHost.tree).find(n=>n.type==='button'&&n.props.className==='employee-add-tile');assert.ok(tile);tile.props.onClick();addHost.render();
const dialog=()=>nodes(addHost.tree).find(n=>n.type==='section'&&n.props.role==='dialog');assert.ok(dialog());
const nameInput=nodes(dialog()).find(n=>n.type==='input'&&n.props.maxLength===150);nameInput.props.onChange({target:{value:'Friss Kolléga'}});addHost.render();
for(const [label,value] of [['Új kolléga munkaköre','Termelésvezető'],['Új kolléga műszakrendje','1'],['Új kolléga közvetlen felettese','Tulajdonos']]){find(addHost,'select',label).props.onChange({target:{value}});addHost.render()}
const addForm=nodes(dialog()).find(n=>n.type==='form');await addForm.props.onSubmit({preventDefault(){}});addHost.render();assert.deepEqual(added,{name:'Friss Kolléga',profile:{role:'Termelésvezető',shiftCount:1,managerRole:'Tulajdonos'}});assert.ok(text(dialog()).includes('A megadott adatok megmaradtak'));assert.equal(find(addHost,'select','Új kolléga munkaköre').props.value,'Termelésvezető');
console.log('PASS: plus tile opens the complete employee form; role, shift and supervisor are submitted together and retained after a failed save.');

await import('./test-group-drag');

await import('./test-machine-norm-form');
