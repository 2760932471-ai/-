import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac,randomBytes} from 'node:crypto';
import relay from './dist/server/index.js';
const database=new DatabaseSync(':memory:');
database.exec(readFileSync('drizzle/0000_relay.sql','utf8'));
const objects=new Map(),wait=[],ctx={waitUntil:x=>wait.push(x)};
const env={DB:{prepare:sql=>({bind:(...args)=>({run:async()=>({meta:database.prepare(sql).run(...args)}),all:async()=>({results:database.prepare(sql).all(...args)}),first:async()=>database.prepare(sql).get(...args)})})},BUCKET:{
 list:async({prefix})=>({objects:[...objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}),
 get:async k=>objects.get(k),delete:async k=>[k].flat().forEach(s=>objects.delete(s)),
 put:async(k,v,o)=>{if(o.onlyIf&&objects.has(k))return null;const f={body:v,size:v.byteLength,arrayBuffer:async()=>v};objects.set(k,f);return f}},SOFIA_RELAY_AUTH:randomBytes(32).toString('hex')};
const t=Math.floor(Date.now()/1000)+1650;
let session=randomBytes(16).toString('hex');
const token=(kind,at=t)=>[session,at,kind,createHmac('sha256',Buffer.from(env.SOFIA_RELAY_AUTH,'hex')).update(['sf10',session,at,kind].join('|')).digest('hex')].join('.');
const lease=randomBytes(32).toString('hex');
async function call(kind,method,path,code,body,ticket=token(kind),l=lease){
 const r=await relay.fetch(new Request('https://relay.invalid/v1/'+path,{method,body,headers:{'content-type':'application/octet-stream','content-length':body?.length||0,'x-render-ticket':ticket,'x-render-lease':l}}),env,ctx);
 assert.equal(r.status,code,kind+' '+path+' '+r.status);return Buffer.from(await r.arrayBuffer());
}
const bin=randomBytes(420);
await call('site','POST','open',401,null,'');
await call('site','POST','open',403,null,token('site',t-2200));
await call('site','POST','open',201);
await call('site','POST','open',409);
await call('gpu','GET','pack',403);
await call('site','PUT','pack',201,bin);
await call('gpu','POST','withdraw',403);
await call('site','POST','withdraw',204);
await call('site','POST','withdraw',204);
assert.equal(objects.size,0);
await call('gpu','POST','claim',410);
await call('site','POST','open',409);
await call('site','GET','status',204);
await call('site','GET','device',410);
await call('gpu','GET','status',410);
session=randomBytes(16).toString('hex');
await call('site','POST','open',201);
await call('site','PUT','pack',201,bin);
await call('gpu','POST','claim',200);
await call('site','POST','withdraw',409);
await call('gpu','POST','claim',409,null,token('gpu'),randomBytes(32).toString('hex'));
assert.deepEqual(await call('gpu','GET','pack',200),bin);
await call('gpu','PUT','pack',403,bin);
await call('site','PUT','pack',409,randomBytes(420));
await call('gpu','PUT','status',413,randomBytes(20000));
await call('gpu','PUT','status',201,bin);
await call('gpu','PUT','status',201,bin);
await call('gpu','PUT','master',201,bin);
assert.deepEqual(await call('site','GET','master',200),bin);
await call('gpu','GET','master',403);
await call('gpu','DELETE','drop',404);
await call('site','DELETE','drop',204);
assert.equal(objects.size,0);
await call('gpu','GET','pack',410);
await Promise.all(wait);
// Try both interleavings of withdraw and claim. Exactly one may win.
for(const first of ['gpu','site']){
 session=randomBytes(16).toString('hex');
 await call('site','POST','open',201);
 await call('site','PUT','file0',201,bin);
 const act=async role=>{
  const req=new Request('https://relay.invalid/v1/'+(role==='site'?'withdraw':'claim'),{method:'POST',
   headers:{'x-render-ticket':token(role),'x-render-lease':lease}});
  return (await relay.fetch(req,env,ctx)).status;
 };
 const both=await Promise.all((first==='gpu'?['gpu','site']:['site','gpu']).map(act));
 const [g,s]=first==='gpu'?both:both.reverse();
 assert.ok(g===200&&s===409||s===204&&[409,410].includes(g));
 if(g===200){
  assert.deepEqual(await call('gpu','GET','file0',200),bin);
  await call('site','DELETE','drop',204);
 }else await call('gpu','GET','file0',410);
 assert.equal(objects.size,0);
}
await Promise.all(wait);
console.log('PASS · claim and withdraw mutually exclusive, no ciphertext after revocation');
console.log('PASS · bounded, expiring signed access, separate sender and receiver, atomic device binding, immutable results, revocation and cleanup');
