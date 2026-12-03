import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createPlatform} from '../src/platform.js';
import {basicFlow,reconcileFlow} from '../src/taskflows/planner.js';
import {evaluatePlanChecks} from '../src/taskflows/acceptance.js';
import {requestedReadSources} from '../public/goal-language.js';
import {analyzeDecision} from '../src/taskflows/decision.js';

const a='https://a.example.org/primary',backup='https://a.example.org/backup',b='https://b.example.org/quote';
const text='请完整读取报价网页：A 公司的报价 '+a+'，失败时改读 '+backup+'；B 公司的报价 '+b+'。';

async function workspace(t,read){
 const dir=await mkdtemp(path.join(tmpdir(),'flow-fallback-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const visits=[];
 const options={webPageRead:async url=>{
  visits.push(url);
  await read(url);
  return {type:'text/plain',url,text:'已核对的报价正文 '+url};
 }};
 let p=await createPlatform(dir,options);
 const g=await p.create({executionMode:'flow',text,requestId:'conditional-reads'});
 return {visits,get platform(){return p;},current:()=>p.goals().find(goal=>goal.id===g.id),
  restore:async()=>{p=await createPlatform(dir,options);}};
}

test('separate source obligations use a primary once and skip its explicitly authorized alternative',async t=>{
 const w=await workspace(t,()=>{});
 for(let i=0;i<4;i++)await w.platform.pump();
 assert.equal(w.current().stage,'review');
 assert.deepEqual(w.visits.sort(),[a,b].sort());
 assert.deepEqual(w.current().flow.nodes.filter(n=>n.readUrl).map(n=>n.readUrl),[a,b]);
});

test('a transient primary failure checkpoints an alternative while the second required source remains independently blocked',async t=>{
 let bReady=false;
 const w=await workspace(t,url=>{
  if(url===a||url===b&&!bReady)throw Object.assign(new Error('网络连接暂时中断'),{code:'ETIMEDOUT'});
 });
 await w.platform.pump();
 const primary=w.current().flow.nodes.find(n=>n.readUrl===a);
 assert.equal(primary.status,'pending');assert.equal(primary.investigation.nextReadUrl,backup);
 assert.ok(w.current().flow.nodes.find(n=>n.readUrl===b).error);
 await w.restore();
 for(let i=0;i<3;i++)await w.platform.pump();
 const partial=w.current();
 assert.equal(partial.flow.status,'blocked');
 assert.equal(partial.flow.nodes.find(n=>n.readUrl===b).status,'needs_input');
 assert.deepEqual(partial.artifacts.filter(f=>f.reading).map(f=>f.reading.requestedUrl),[backup]);
 assert.deepEqual(w.visits,[a,b,backup]);
 await assert.rejects(()=>w.platform.action(partial.id,{kind:'complete',expectedVersion:partial.version}));
 bReady=true;
 await w.platform.action(partial.id,{kind:'retry',nodeId:partial.flow.nodes.find(n=>n.readUrl===b).id,expectedVersion:partial.version});
 for(let i=0;i<4;i++)await w.platform.pump();
 const finished=w.current();
 assert.equal(finished.stage,'review');
 assert.deepEqual(w.visits,[a,b,backup,b]);
 const result=evaluatePlanChecks(finished,finished.flow.plan,finished.flow.nodes);
 assert.deepEqual(result.failures,[]);
 const copy=structuredClone(finished);
 copy.artifacts.find(f=>f.reading?.requestedUrl===b).reading.requestedUrl=backup;
 assert.ok(evaluatePlanChecks(copy,copy.flow.plan,copy.flow.nodes).failures.some(msg=>msg.includes(b)));
 const run=w.platform.runs().map(r=>w.platform.run(r.id)).find(r=>r.result?.nextReadSource===backup);
 assert.equal(run.result.failureKind,'transient');
 assert.match(run.error,/网络|超时|连接/);
});

test('authorization errors do not trigger a fallback and a template cannot introduce a source the user never named',async t=>{
 const w=await workspace(t,url=>{if(url===a)throw Object.assign(new Error('需要授权'),{status:403});});
 for(let i=0;i<4;i++)await w.platform.pump();
 assert.deepEqual(w.visits.sort(),[a,b].sort());
 assert.equal(w.current().flow.nodes.find(n=>n.readUrl===a).status,'needs_input');
 const plain=basicFlow({text:'完整阅读这两个网页 '+a+' 和 '+b});
 const forged=structuredClone(plain);forged.nodes[0].readFallbacks=[backup];
 assert.ok(!reconcileFlow(plain.contract,forged).nodes.some(n=>n.readFallbacks?.length));
 assert.deepEqual(requestedReadSources('读取 '+a+'，仅供参考 '+backup+'；独立来源 '+b).readFallbacks,{});
 const requiredAgain=requestedReadSources(text+' 还必须单独读取 '+backup);
 assert.deepEqual(requiredAgain.readFallbacks,{});
 assert.ok(requiredAgain.primaryUrls.includes(backup));
 const internal=basicFlow({text:text+' 不要联网，仅使用工作空间资料。'});
 assert.ok(!internal.nodes.some(n=>n.capability==='web.read'));
 assert.deepEqual(requestedReadSources('先读 '+a+'，主渠道失败则使用备用链接 '+backup).readFallbacks,{[a]:[backup]});
 assert.deepEqual(requestedReadSources('读取 [A]('+a+')，失败时改读 [备用链接]('+backup+')。另读 '+b).readFallbacks,{[a]:[backup]});
});

test('a synthesis cites the actual accepted source of each obligation',async()=>{
 const plan=basicFlow({text:text+' 综合这两份材料给出建议。'});
 const pages=[backup,b].map((url,i)=>({id:'p'+i,body:'来源'+i+'的报价',reading:{requestedUrl:url,characters:6}}));
 const goal={text,flow:{model:{id:'model'},plan}};
 const result=await analyzeDecision({goal,node:{title:'综合两份阅读'},input:{observations:pages},modelCall:async()=>({message:{content:JSON.stringify({conclusion:'已核对',basis:[{source:1,quote:'来源0'},{source:2,quote:'来源1'}]})}})});
 assert.equal(result.status,'succeeded');
 assert.equal(result.artifacts[0].evidence,[backup,b].join('\n'));
});
