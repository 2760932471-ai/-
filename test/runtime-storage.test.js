import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {createLeases,createResourcePool} from '../src/runtime/resources.js';
import {createPlatform} from '../src/platform.js';
import {createWorkspaceManager} from '../src/workspaces.js';

async function fresh(t){
 const root=await mkdtemp(join(tmpdir(),'runtime-v1-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 return root;
}
const state=()=>({schemaVersion:1,goals:[{id:'a',version:1,artifacts:[{id:'file',body:'旧证据'}],
 messages:[{id:'m',text:'之前的委托'}],flow:{nodes:[{id:'n',status:'succeeded',runId:'r'}]}}],
 agents:[],runs:[{id:'r',reportCheckpoints:[{siteId:'q',rows:3}]}],other:{flag:true},requests:{}});

test('per-workspace shadow mirrors an exact state and replay preserves edits, deletions and order after cutover',async t=>{
 const dir=await fresh(t),file=join(dir,'platform.json'),data=state();
 const s=openRuntimeStorage(dir);
 assert.equal(s.load(),undefined);
 s.save(data);
 assert.equal(s.verify().mode,'shadow');
 assert.throws(()=>s.switchMode('sqlite'),/停服/);
 assert.throws(()=>openRuntimeStorage(dir,{offline:true}),/正在使用/);
 s.close();
 const change=openRuntimeStorage(dir,{offline:true});
 const promotion=change.switchMode('sqlite');
 assert.equal(promotion.mode,'sqlite');
 assert.deepEqual(JSON.parse(await readFile(join(promotion.backupDir,'platform.json'),'utf8')),data);
 change.close();
 const live=openRuntimeStorage(dir);
 assert.deepEqual(live.load(),data);
 data.goals.unshift({id:'b',version:2,artifacts:[],messages:[{text:'无编号旧消息'}]});
 data.goals[1].artifacts[0].body='新证据';
 data.goals[1].flow.nodes[0].status='failed';
 data.goals[1].execution={revision:2};
 live.save(data);
 data.runs.splice(0,1);
 data.goals.reverse();
 data.goals[1].messages[0].text='已修改';
 live.save(data);
 assert.deepEqual(JSON.parse(await readFile(file)),state());
 assert.equal(live.db.prepare('SELECT count(*) AS c FROM goal_versions WHERE goal_id=?').get('a').c,2);
 assert.equal(live.db.prepare('SELECT status FROM nodes WHERE goal_id=?').get('a').status,'failed');
 assert.deepEqual(live.load(),data);
 live.close();
 const back=openRuntimeStorage(dir,{offline:true});
 assert.equal(back.switchMode('shadow').mode,'shadow');
 assert.deepEqual(JSON.parse(await readFile(file)),data);
 assert.deepEqual(back.load(),data);back.close();
});

test('cutover refuses drift and missing event ranges, without altering the rollback target',async t=>{
 const root=await fresh(t),file=join(root,'platform.json');
 const s=openRuntimeStorage(root,{offline:true}),d=state();
 s.save(d);await writeFile(file,JSON.stringify({...d,other:123}));
 assert.throws(()=>s.switchMode('sqlite'),/对账/);
 await writeFile(file,JSON.stringify(d));
 s.switchMode('sqlite');
 d.goals[0].messages.push({id:'more',body:'more'});
 s.save(d);
 s.db.exec('DELETE FROM changes WHERE patch IS NOT NULL');
 assert.throws(()=>s.switchMode('shadow'),/重建/);
 assert.deepEqual(JSON.parse(await readFile(file)),state());s.close();
});

test('real platform continues an existing pending task after a verified SQLite switch and legacy export',async t=>{
 const dir=await fresh(t);
 let p=await createPlatform(dir);
 const task=await p.create({executionMode:'flow',text:'只根据给定资料分析经营风险',requestId:crypto.randomUUID()});
 await p.close();
 const cut=openRuntimeStorage(dir,{offline:true});cut.switchMode('sqlite');cut.close();
 p=await createPlatform(dir);
 assert.equal(p.goals()[0].id,task.id);
 await p.pump({jobsOnly:true});const status=p.goals()[0].flow.status;
 assert.notEqual(status,'planning');
 await p.close();
 const revert=openRuntimeStorage(dir,{offline:true});revert.switchMode('shadow');revert.close();
 p=await createPlatform(dir);
 assert.equal(p.goals()[0].flow.status,status);await p.close();
});

test('expired leases fence stale writers, retry reads only and protect paid requests after restart',async t=>{
 const dir=await fresh(t);
 let time=10;
 const s=openRuntimeStorage(dir,{clock:()=>time}),a=createLeases(s,{ttl:50});
 const prior=a.claim('r');
 assert.equal(a.claim('r'),null);
 time=40;prior.heartbeat();time=61;prior.check();time=91;
 const replacement=a.claim('r');
 assert.equal(replacement.attempt,2);
 assert.throws(()=>prior.finish(),/领取/);replacement.finish();
 assert.equal(a.claim('r'),null);
 const out=a.claim('external','billable');time=145;
 assert.equal(a.claim('external','billable'),null);
 const second=openRuntimeStorage(dir,{clock:()=>time});
 assert.throws(()=>s.save(state()),/接管/);
 assert.throws(()=>out.check(),/接管/);
 const b=createLeases(second);
 assert.equal(b.lookup('external').status,'unknown');
 assert.equal(b.claim('external','billable'),null);
 s.close();second.close();
});

test('a stalled workspace does not block later ticks or race its own pump',async t=>{
 const root=await fresh(t),counts={};
 let release;
 const pending=new Promise(r=>{release=r;});
 const manager=await createWorkspaceManager(root,{factory:async(path,{workspace})=>({
  async pump(){const id=workspace().id;counts[id]=(counts[id]||0)+1;if(id==='default')await pending;}
 })});
 const other=await manager.save(null,{name:'第二个空间'});
 await manager.get(other.id);
 const first=manager.pump();
 await new Promise(resolve=>setImmediate(resolve));
 await manager.pump();assert.equal(counts[other.id],2);assert.equal(counts.default,1);
 release();await first;await manager.close();
});

test('model, browser and image queues are independent, workspace fair and prefer foreground work',async()=>{
 const pool=createResourcePool({model:1,browser:1,image:1});
 let release;
 const waiting=pool.run('model','a',false,()=>new Promise(r=>{release=r;}));
 const order=[];
 const jobs=['a','a','b','a','b','c'].map((id,i)=>pool.run('model',id,i===0,()=>order.push(id+i)));
 await pool.run('image','b',false,()=>order.push('image'));
 await pool.run('browser','b',false,()=>order.push('browser'));
 assert.deepEqual(order,['image','browser']);
 release();await waiting;await Promise.all(jobs);
 assert.deepEqual(order.slice(2,5),['a1','b2','c5']);
 assert.notEqual(order.indexOf('a0'),-1);
 assert.equal(pool.stats().model.waiting,0);
});

test('a missing mode marker can never silently discard post-switch progress',async t=>{
 const root=await fresh(t);
 const db=openRuntimeStorage(root,{offline:true});
 const d=state();db.save(d);db.switchMode('sqlite');
 d.goals[0].version++;db.save(d);db.close();
 const marker=join(root,'runtime-primary.json'),original=await readFile(marker);
 await rm(marker);
 assert.throws(()=>openRuntimeStorage(root),/切换标记/);
 await writeFile(marker,original);
 const back=openRuntimeStorage(root,{offline:true});
 try{back.switchMode('shadow');assert.deepEqual(back.load(),d);}finally{back.close();}
});
test('an async save is fenced even if a different workspace instance starts while flushing JSON',async t=>{
 const root=await fresh(t),a=openRuntimeStorage(root);
 a.save(state());
 const next=state();next.goals[0].version=7;
 const stale=a.save(next,{asyncFile:true});
 const b=openRuntimeStorage(root);
 try{
  await assert.rejects(stale,{code:'RUNTIME_CONFLICT'});
  assert.deepEqual(b.load(),state());b.verify();
 }finally{a.close();b.close();}
});
test('live report rows, complete day, references, pending task and history survive a storage round trip',async t=>{
 const {createReportStore}=await import('../src/workforce/report-store.js');
 const dir=await fresh(t),filename=join(dir,'reports.sqlite'),db=createReportStore(filename);
 const key='a'.repeat(64),source='c'.repeat(64),scopeHash='b'.repeat(64),day='2026-02-01';
 const file={scopeHash,evidence:'https://sycm.taobao.com/mc/free/search_rank?dateRange=2026-02-01%7C2026-02-01&dateType=day',
  browserObservation:{supervised:true,snapshotId:'isolated',siteId:'agent-browser-sycm',siteRevision:2,
   observedAt:'2026-02-02T04:00:00.000Z',tables:[[['搜索关键词','日期','搜索人气'],['花洒',day,'12']]]}};
 const capture={sourceKey:key,scopeHash,day,artifacts:[file],complete:true};
 db.save(key,capture);assert.equal(db.saveDay(source,capture),true);
 const history=db.days(source,[day]),bytes=await readFile(filename);
 const s=openRuntimeStorage(dir,{offline:true}),d=state();
 d.goals[0].artifacts[0].citations=[{quote:'花洒',source:'工作空间'}];
 s.save(d);
 const a=s.switchMode('sqlite');
 assert.equal(a.reports.completeDays,1);
 assert.equal(a.reports.counts.report_rows,1);
 assert.equal(a.pending,1);assert.equal(a.citations,1);
 d.goals[0].messages.push({id:'new',text:'保留此次变更'});
 await s.save(d,{asyncFile:true});
 const b=s.switchMode('shadow');
 assert.deepEqual(b.reports,a.reports);
 assert.deepEqual(s.load(),d);s.close();
 assert.deepEqual(await readFile(filename),bytes);
 assert.deepEqual(createReportStore(filename).days(source,[day]),history);
});

test('interrupted cutover with no primary writes cancels the intent only for the verified JSON snapshot',async t=>{
 const dir=await fresh(t),s=openRuntimeStorage(dir,{offline:true});
 const data=state();s.save(data);
 s.switchMode('sqlite');s.close();
 await rm(join(dir,'runtime-primary.json'));
 const file=join(dir,'platform.json'),original=await readFile(file);
 await writeFile(file,JSON.stringify({...data,other:{flag:false}}));
 assert.throws(()=>openRuntimeStorage(dir),/切换标记/);
 await writeFile(file,original);
 const resumed=openRuntimeStorage(dir);
 assert.equal(resumed.mode(),'shadow');
 data.goals[0].version=2;
 resumed.save(data);resumed.close();
 const next=openRuntimeStorage(dir);
 assert.deepEqual(next.load(),data);next.verify();next.close();
});
test('workspace measurements report separate latency distributions, no task id or contents',async t=>{
 const dir=await fresh(t),s=openRuntimeStorage(dir);
 s.save(state());
 for(const ms of [0,2,4,8,26])s.metric('model_wait_ms',ms,'private-task-name');
 const metrics=s.stats();
 assert.deepEqual(metrics.samples.model_wait_ms,{count:5,p50:4,p95:26,max:26});
 assert.equal(metrics.samples.write_ms.count,1);assert.ok(metrics.allocatedBytes>0);
 assert(!JSON.stringify(metrics).includes('private-task-name'));s.close();
});
