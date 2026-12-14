// @ts-nocheck -- All email delivery calls are intercepted; no external mail is sent.
import assert from 'node:assert/strict';
import {parseRecipients} from '../lib/mail-recipients';
import {GET,POST} from '../app/api/releases/settings/route';
import {POST as issue} from '../app/api/releases/route';
import {sendReleaseEmail,emailDraft} from '../lib/release-mail';
import {releaseSnapshot} from '../lib/release-store';
import {database,env} from './testing/release-env';
assert.deepEqual(parseRecipients('a@example.com; b@example.com\nA@example.com'),['a@example.com','b@example.com']);assert.throws(()=>parseRecipients('a@example.com\r\nBcc: other@example.com'),/Érvénytelen/);assert.throws(()=>parseRecipients('not an address'),/Érvénytelen/);
const req=body=>new Request('https://test/api/releases/settings',{method:'POST',headers:{origin:'https://test','Content-Type':'application/json'},body:JSON.stringify(body)});
globalThis.testAuthorized=false;assert.equal((await GET()).status,401);globalThis.testAuthorized=true;
assert.equal((await POST(new Request('https://test/api/releases/settings',{method:'POST',headers:{origin:'https://other'},body:'{}'}))).status,403);
assert.equal((await POST(req({recipient:'old@example.com',recipientName:'Korábbi címzett'}))).status,200);
let response=await POST(req({action:'save',recipient:'new@example.com',recipientName:'Termelésvezető'}));assert.equal(response.status,200);const contact=(await response.json()).recipient;
assert.equal((await POST(req({action:'save',recipient:'another@example.com',recipientName:'Karbantartás'}))).status,200);
let book=await (await GET()).json();assert.equal(book.recipients.length,3);assert.equal(book.settings.recipient,'old@example.com');
assert.equal((await POST(req({action:'save',recipient:'NEW@example.com',recipientName:'Dupla'}))).status,400);
response=await POST(req({action:'save',id:contact.id,recipient:'new@example.com',recipientName:'Új név'}));assert.equal(response.status,200);book=await (await GET()).json();assert.equal(book.recipients.find(c=>c.id===contact.id).recipientName,'Új név');assert.equal(book.recipients.length,3);
// Save a multi-recipient frozen release without sending, then verify mocked delivery and EML.
const state={plans:[{id:'plan',date:'2026-11-16',arm:'Orex-1',product:'Tartály',mold:'',qty:7,side:'1. oldal',change:false,prep:'Előkészítendő',done:false,note:''}],shifts:[],imports:[],products:[],employees:[],settings:{am:8,pm:8},audit:[],weeks:{}};
database.prepare('INSERT INTO workspace(id,payload,revision) VALUES (?,?,?)').run('rotatech',JSON.stringify(state),42);
response=await issue(new Request('https://test/api/releases',{method:'POST',headers:{origin:'https://test','Content-Type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),kind:'plan',week:'2026-11-16',revision:42,recipient:'new@example.com; another@example.com; NEW@example.com',recipientName:'Két címzett',sendEmail:false})}));assert.equal(response.status,200);let release=(await response.json()).release;assert.equal(release.recipient,'new@example.com, another@example.com');assert.equal(release.emailStatus,'not_requested');
await POST(req({action:'remove',id:contact.id}));book=await (await GET()).json();assert.equal(book.recipients.length,2);assert.ok(!book.recipients.some(c=>c.id===contact.id));
const draft=emailDraft(release,await releaseSnapshot(release),new Uint8Array([1,2]));assert.ok(draft.includes('To: new@example.com, another@example.com\r\n'));
env.MAIL_FROM='noreply@example.com';env.MAIL_RESEND_API_KEY='TEST-ONLY';let deliveries=0;
globalThis.fetch=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');deliveries++;const body=JSON.parse(options.body);assert.deepEqual(body.to,['new@example.com','another@example.com']);assert.equal(body.attachments.length,1);return Response.json({id:'test-message-id'})};
release=await sendReleaseEmail(release);assert.equal(release.emailStatus,'accepted');assert.equal(deliveries,1);await sendReleaseEmail(release);assert.equal(deliveries,1,'Accepted release is not sent twice');
console.log('PASS: saved recipient create/edit/delete, legacy recipient preserved, duplicate/invalid addresses rejected, multiple recipients frozen per release, contact deletion does not rewrite old releases, correct EML and mocked provider recipients, idempotent send; no external mail sent.');
