import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {compileMethod,fallbackMethod,reviseLookup} from '../src/taskflows/method-planner.js';
import {bindInputs,describeCapabilities} from '../src/taskflows/capability-contracts.js';

async function fixture(t,modelCall){
 const dir=await mkdtemp('/tmp/decision-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const network=[];
 const unexpected=async()=>{network.push('unauthorized');return [];};
 const platform=await createPlatform(dir,{modelCall,webPageRead:unexpected,searchCall:unexpected,skillIndexRead:unexpected});
 t.after(()=>assert.deepEqual(network,[]));
 return platform;
}
async function run(p,text){
 const {id}=await p.create({executionMode:'flow',text,requestId:crypto.randomUUID()});
 for(let i=0;i<35;i++){
  await p.pump();
  const g=p.goals().find(g=>g.id===id);
  if(g.stage==='review')return g;
 }
 assert.fail('investigation failed to finish');
}

test('without a model, a diagnostic checks the baseline and a competing explanation, revising only empty probes',async t=>{
 const calls=[];
 const p=await fixture(t,async()=>calls.push('model'));
 const g=await run(p,'仅使用工作空间资料，为什么社区活动参与率在下降？');
 const f=g.flow,session=f.exploration;
 assert.equal(f.plan.decisionFrame.direction,'诊断');
 assert.equal(session.method.origin,'fallback');
 assert.equal(session.revisions.length,1);
 assert.equal(new Set(session.trials.map(x=>x.query)).size,3);
 assert.ok(session.trials.every(x=>x.capability==='evidence.collect'));
 assert.ok(session.trials.some(x=>x.query.includes('同期')));
 assert.deepEqual(calls,[]);
 const report=g.artifacts.find(a=>a.partial);
 assert.match(report.body,/本轮取证尚未取得/);
 assert.match(report.body,/未受影响的一组/);
});

test('a different, weak analyst receives the frame and an impossible proposal cannot stall the investigation',async t=>{
 const phases=[];
 const p=await fixture(t,async(_,messages)=>{
  const response=value=>({message:{content:JSON.stringify(value)}});
  if(messages.length===1)return response('ok');
  const request=JSON.parse(messages.at(-1).content);
  if(request.decisionFrame)phases.push([request.phase||'planner',request.decisionFrame.direction]);
  if(request.phase==='compose_method')return response({name:'不存在的能力',criteria:[{id:'reason',question:'为什么',test:'核对原文'}],
    operations:[{id:'unavailable',capability:'missing.tool',objective:'查询原因',satisfies:['reason']}]});
  return response({});
 });
 const secretEnv='MODEL_SECRET_DECISION_TEST';
 process.env[secretEnv]='test-only';
 t.after(()=>delete process.env[secretEnv]);
 const m=await p.workforce.saveModel(null,{provider:'api',name:'其他模型',model:'other',secretEnv,endpoint:'https://example.com/chat'});
 await p.workforce.testModel(m.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:m.id});
 await p.knowledge.saveDocument(null,{title:'团队周会效率记录',body:'周会汇报环节耗时 38 分钟。',baseId:'kb-default',source:'会议记录',enabled:true,confirmed:true,size:500,overlap:40});
 const g=await run(p,'仅使用工作空间资料，怎么提高团队周会效率？');
 assert.deepEqual(phases,[['planner','改进'],['compose_method','改进']]);
 assert.equal(g.flow.exploration.method.origin,'fallback');
 assert.ok(g.flow.exploration.gaps.some(gap=>gap.includes('没有可执行')));
 assert.ok(g.flow.exploration.trials.some(t=>t.status==='succeeded'));
 const report=g.artifacts.find(a=>a.partial);
 assert.match(report.body,/资料摘录 .*周会汇报环节耗时 38 分钟/);
 assert.ok(report.observationIds.length);
});

test('seasonal probes split demand and feasibility, original page binding follows one actual lead only',()=>{
 const goal={id:'g',version:1,text:'帮我找一些适合这个季节卖的产品，卖什么我也没想好'};
 const plan=basicFlow(goal);
 assert.equal(plan.decisionFrame.direction,'选品');
 const method=fallbackMethod({goal,plan});
 const searches=method.operations.filter(op=>op.capability==='web.search');
 assert.equal(searches.length,2);
 assert.match(searches[0].query,/年\d+月.*成交/);
 assert.match(searches[1].query,/成本/);
 const feedback={kind:'method_gap',nodeId:searches[0].id,evidenceIds:['obs1']};
 const observations=['obs1','obs2'].map(id=>({goalId:'g',goalVersion:1,id,nodeId:feedback.nodeId,factType:'web.lead',fields:{url:'https://example.com/'+id}}));
 const changed=reviseLookup({method,observations},feedback,plan.decisionFrame);
 const page=compileMethod(changed.method,{plan,goal,observations}).operations.find(op=>op.capability==='web.read');
 assert.deepEqual(bindInputs(page,observations,{goalId:'g',goalVersion:1,definition:describeCapabilities().find(d=>d.id==='web.read')}),{url:'https://example.com/obs1'});
});

test('prior accepted methods supply local checks only and never migrate old business results to a web query',()=>{
 const goal={text:'怎么提高团队周会效率？'};
 const plan=basicFlow(goal);
 const sample={id:'history',origin:'case',outcomes:{delivery:'accepted',passed:1},checks:[{question:'上次试验指标',test:'核对耗时'}]};
 const method=fallbackMethod({goal,plan,candidates:[sample]});
 assert.deepEqual(method.sourceIds,['history']);
 assert.deepEqual(method.operations.filter(op=>op.query.includes('上次试验指标')).map(op=>op.capability),['evidence.collect']);
 assert.deepEqual(fallbackMethod({goal,plan,candidates:[{...sample,outcomes:{...sample.outcomes,effect:'worse'}}]}).sourceIds,[]);
 assert.equal(basicFlow({text:'在1688搜索“保温杯”'}).decisionFrame,undefined);
});

test('the coordinator follows a public search lead to its source without an analyst or another user turn',async t=>{
 const dir=await mkdtemp('/tmp/public-check-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const visited=[];
 const p=await createPlatform(dir,{skillIndexRead:async()=>null,webPageRead:async url=>{
  const q=new URL(url).searchParams.get('q');
  visited.push(q||url);
  if(q)return {url,text:q.includes('成交')?'<item><title>试销</title><link>https://shop.example.org/report</link><description>本月试销汇总</description></item>':''};
  return {url,status:200,type:'text/plain',text:'本月零售试销记录显示便当袋有复购，运费成本偏高，需要关注退货。'};
 }});
 const goal=await run(p,'帮我找一些适合这个季节卖的产品，卖什么我也没想好');
 const session=goal.flow.exploration;
 assert.ok(session.trials.some(t=>t.capability==='web.read'&&t.status==='succeeded'),JSON.stringify([visited,session.gaps]));
 const result=goal.artifacts.find(a=>a.partial);
 assert.match(result.body,/资料摘录 .*便当袋有复购/);
 assert.match(result.evidence,/https:\/\/shop.example.org\/report/);
});
