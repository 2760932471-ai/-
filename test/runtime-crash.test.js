import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPlatform} from '../src/platform.js';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {createLeases} from '../src/runtime/resources.js';
import {compare} from '../scripts/runtime-replay.mjs';

// Exits are intentional. The append-only receipt file stands in for another
// service having accepted the request. No remote endpoint is ever called.
const worker=`import {appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {createPlatform} from '${new URL('../src/platform.js',import.meta.url)}';
const [dir,phase]=process.argv.slice(1);
const p=await createPlatform(dir,{imageReady:()=>true,imageCall:async()=>{
 appendFileSync(join(dir,'receipt'),'accepted\\n',{flush:true});
 if(phase==='submitted')process.exit(86);
 // Crash at deserialization before SQLite can persist the returned bill.
 return {get billing(){process.exit(86);}};
}});
await p.images.save({revision:0,provider:'openai',endpoint:'https://offline.invalid/v1',model:'offline',secretEnv:'IMAGE_SECRET_TEST',enabled:true});
const g=await p.create({requestId:'fault-goal',text:'核对图片交付',kind:'analysis',teamSelection:'auto',permission:'draft'});
await p.images.create({requestId:'fault-image',description:'商品交付插画验证',mode:'concept',size:'1024x1024',goalId:g.id,confirmed:true});
if(phase==='queued')process.exit(86);
await p.images.pump();
process.exit(2);`;
function subprocess(dir,source,arg){
 const result=spawnSync(process.execPath,['--input-type=module','-e',source,dir,arg],{
  encoding:'utf8',timeout:20_000,env:{PATH:process.env.PATH,HOME:dir,NODE_OPTIONS:'--v8-pool-size=1',UV_THREADPOOL_SIZE:'1'}});
 assert.equal(result.status,86,result.stderr||result.error?.message);
}

for(const phase of ['queued','submitted','received'])test('a process exit at '+phase+' never duplicates a paid job or pretends it completed',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-fault-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 subprocess(dir,worker,phase);
 let resumed=0;
 const p=await createPlatform(dir,{imageReady:()=>true,imageCall:async()=>{resumed++;throw Error('interrupted');}});
 try{
  assert.equal(p.images.view().jobs[0].status,phase==='queued'?'queued':'unknown');
  await p.images.pump();await p.images.pump();
  const prior=await readFile(join(dir,'receipt'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '';});
  assert.equal(resumed,phase==='queued'?1:0);
  assert.equal(resumed+prior.split('\n').filter(Boolean).length,1);
  assert.equal(p.images.view().jobs[0].status,'unknown');
  const report=p.usage(null);
  assert.equal(report.summary.attempts,1);
  assert.equal(report.summary.unconfirmed,1);
  const receipt={receiptId:'confirmed-by-test',currency:'CNY',amount:1};
  p.reconcile(report.rows[0].id,receipt);p.reconcile(report.rows[0].id,receipt);
  assert.equal(p.usage(null).summary.actual.CNY,1);
  assert(!p.goals()[0].artifacts.some(a=>a.imageJobId));
 }finally{await p.close();}
 const s=openRuntimeStorage(dir);
 try{
  const leases=createLeases(s);
  const {id}=s.load().imageJobs[0];
  assert.equal(leases.claim('image/'+id,'billable'),null);
  assert.equal(leases.lookup('image/'+id).status,'unknown');
 }finally{s.close();}
});
test('workspace ownership excludes live writers, interrupted reads may resume on restart',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-owner-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const open=`import {openRuntimeStorage} from '${new URL('../src/runtime/storage.js',import.meta.url)}';
 import {createLeases} from '${new URL('../src/runtime/resources.js',import.meta.url)}';
 const claim=process.argv[2]==='claim';
 try{
  const s=openRuntimeStorage(process.argv[1]);
  if(claim&&createLeases(s).claim('job1','read'))process.exit(86);
 }catch(error){if(!claim&&error.code==='RUNTIME_CONFLICT')process.exit(86);throw error;}
 process.exit(1);`;
 const hold=openRuntimeStorage(dir);
 try{subprocess(dir,open,'refuse');}finally{hold.close();}
 subprocess(dir,open,'claim');
 const s=openRuntimeStorage(dir);
 try{
  const job=createLeases(s).claim('job1','read');
  assert.equal(job.attempt,2);job.finish();
 }finally{s.close();}
});
test('offline replay checks employee rebuttal, grant revocation, recovery and unique receipts',async()=>{
 assert.equal((await compare({count:2})).passed,true);
});

test('streaming SQLite rows survive collection of temporary statement references, including bound parameters',()=>{
 const script=`import {DatabaseSync} from 'node:sqlite';
 import {sqliteRows} from '${new URL('../src/sqlite-rows.js',import.meta.url)}';
 import assert from 'node:assert/strict';
 const database=new DatabaseSync(':memory:');
 const read=()=>sqliteRows(database.prepare('SELECT ? AS id UNION ALL SELECT ? UNION ALL SELECT ?'),1,2,3);
 for(let i=0;i<2;i++){
  const it=read();
  assert.equal(it.next().value.id,1);
  global.gc();
  assert.equal(it.next().value.id,2);
  global.gc();
  assert.equal(it.next().value.id,3);
  assert.equal(it.next().done,true);
 }
 const stmt=database.prepare('SELECT 1 AS id UNION ALL SELECT 2');
 for(const item of sqliteRows(stmt)){assert.equal(item.id,1);break;}
 assert.deepEqual(Array.from(sqliteRows(stmt),row=>row.id),[1,2]);
 database.close();`;
 const child=spawnSync(process.execPath,['--expose-gc','--input-type=module','-e',script],{
  encoding:'utf8',timeout:30_000,env:{PATH:process.env.PATH,NODE_OPTIONS:'--v8-pool-size=1',UV_THREADPOOL_SIZE:'1'}});
 assert.ifError(child.error);
 assert.equal(child.status,0,child.stderr);
});
