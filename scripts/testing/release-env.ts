// @ts-nocheck -- Runtime integration fixtures; production modules are checked separately.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const sqlite=new DatabaseSync(':memory:');
for(const f of ['0000_graceful_red_skull.sql','0001_wakeful_the_initiative.sql','0002_mean_warstar.sql'])sqlite.exec(readFileSync('drizzle/'+f,'utf8').replaceAll('--> statement-breakpoint',''));
class Statement{values:unknown[]=[];constructor(public sql:string){}bind(...values:unknown[]){this.values=values;return this}async first(){return sqlite.prepare(this.sql).get(...this.values as any[])??null}async all(){return {results:sqlite.prepare(this.sql).all(...this.values as any[])}}async run(){const result=sqlite.prepare(this.sql).run(...this.values as any[]);return {meta:{changes:Number(result.changes)}}}}
const files=new Map<string,Uint8Array>();
export const env={DB:{prepare:(sql:string)=>new Statement(sql),batch:async(statements:Statement[])=>{sqlite.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}},BUCKET:{put:async(key:string,body:string|Uint8Array)=>{files.set(key,typeof body==='string'?new TextEncoder().encode(body):new Uint8Array(body))},get:async(key:string)=>{const bytes=files.get(key);if(!bytes)return null;return {arrayBuffer:async()=>new Uint8Array(bytes).buffer,json:async()=>JSON.parse(new TextDecoder().decode(bytes)),body:new Uint8Array(bytes)}}},MAIL_FROM:'',MAIL_RESEND_API_KEY:''};
export const database=sqlite;
