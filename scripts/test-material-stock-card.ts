// @ts-nocheck -- Exercise the actual stock tiles and drilldown event handlers.
import assert from 'node:assert/strict';
import Card from '../app/material-stock-card';
import {HookHost} from './testing/profile-hook-host';
const nodes=r=>Array.isArray(r)?r.flatMap(nodes):r&&typeof r==='object'?[r,...nodes(r.props?.children)]:[];
const text=r=>Array.isArray(r)?r.map(text).join(''):typeof r==='string'||typeof r==='number'?String(r):r?.props?text(r.props.children):'';
const previous=globalThis.document,listeners=new Map();
globalThis.document={addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:key=>listeners.delete(key)};let managed=0;
try{
 const stock=[['Fekete',12],['Fehér',8],['Narancs',20],['Kék',5],['Natúr',3],['Nincs besorolva',2]].map(([color,qty],i)=>({sku:'10100'+i,name:color+' anyag',qty,unit:'kg',color}));
 const data={plans:[],shifts:[],products:[],employees:[],imports:[],weeks:{},audit:[],settings:{am:8,pm:8},manufacturing:{stock:{name:'stock.xlsx',date:'2026-11-19',rows:stock}}};
 const h=new HookHost(Card,{data,onManage:()=>managed++}),all=()=>nodes(h.tree),dialog=()=>all().find(n=>n.props?.role==='dialog'),tile=label=>all().find(n=>n.props?.['aria-label']===label+' alapanyagkészlet · bontás megnyitása');
 const open=label=>{const b=tile(label);b.props.onClick({currentTarget:{focus(){}}});h.render()};
 assert.ok(!dialog());assert.equal(all().filter(n=>n.props?.className?.includes('stat material-stock-stat')).length,3);
 for(const [label,qty] of [['Fekete',12],['Fehér',11],['Színes',27]])assert.match(text(tile(label)),new RegExp(qty+'kg'));
 for(const [label,included,excluded] of [['Fekete',['Fekete'],['Fehér','Narancs']],['Fehér',['Fehér','Natúr'],['Fekete','Narancs']],['Színes',['Narancs','Kék','Nincs besorolva'],['Fehér','Fekete','Natúr']]]){
  open(label);assert.ok(dialog());const table=all().find(n=>n.type==='table');for(const name of included)assert.ok(text(table).includes(name+' anyag'));for(const name of excluded)assert.ok(!text(table).includes(name+' anyag'));listeners.get('keydown')({key:'Escape'});h.render();assert.ok(!dialog());
 }
 open('Színes');const filter=all().find(n=>n.props?.['aria-label']==='Készletbontás színszűrője');filter.props.onChange({target:{value:'Narancs'}});h.render();assert.match(text(all().find(n=>n.props?.className==='inventory-total-chips')),/20 kg/);assert.ok(!text(all().find(n=>n.type==='table')).includes('Kék anyag'));
 listeners.get('keydown')({key:'Escape'});h.render();open('Fehér');assert.ok(text(all().find(n=>n.type==='table')).includes('Fehér anyag'),'Changing tiles resets earlier color filter');
 all().find(n=>n.type==='button'&&text(n).includes('Megjelenített anyagok')).props.onClick();h.render();assert.equal(managed,1);assert.ok(!dialog());
 console.log('PASS: three stock tiles have separate totals and details, all remaining colors are retained, color subtotals update, reopening resets filters, Escape and settings navigation work.');
}finally{globalThis.document=previous}
