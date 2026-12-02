import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createPlatform} from '../src/platform.js';
import {testSample,productAgent,insightAgent} from '../src/agents/builtins.js';

async function fixture(t,options){
 const dir=await mkdtemp(path.join(os.tmpdir(),'workbench-upgrade-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return createPlatform(dir,options);
}
const act=(p,g,kind,extra={})=>p.action(g.id,{kind,expectedVersion:g.version,...extra});
const drain=async p=>{for(let i=0;i<6;i++)await p.pump();};

test('manual workflow templates validate dependencies, persist revisions and reject stale edits',async t=>{
 const p=await fixture(t),base=p.flows.view().templates.find(t=>t.id==='content');
 const input={name:'标题与卖点交付',description:'先核对资料再制作标题和卖点',nodes:base.nodes};
 const saved=await p.flowTemplatesManager.save(null,input);
 assert.equal(saved.revision,1);assert.equal(p.flows.view().templates.find(t=>t.id===saved.id).name,input.name);
 const updated=await p.flowTemplatesManager.save(saved.id,{...input,name:'商品文案交付',revision:1});
 assert.equal(updated.revision,2);
 await assert.rejects(p.flowTemplatesManager.save(saved.id,{...input,revision:1}),/已更新/);
 await assert.rejects(p.flowTemplatesManager.save('content',{...input,revision:1}),/复制/);
 const invalid=structuredClone(input);invalid.nodes[0].dependsOn=[invalid.nodes.at(-1).id];
 await assert.rejects(p.flowTemplatesManager.save(null,invalid),/循环/);
 await assert.rejects(p.create({executionMode:'flow',text:'请帮我撰写商品标题和卖点',templateId:saved.id,templateRevision:1,requestId:crypto.randomUUID()}),/已更新/);
 const goal=await p.create({executionMode:'flow',text:'请帮我撰写商品标题和卖点',templateId:saved.id,templateRevision:2,requestId:crypto.randomUUID()});
 assert.equal(goal.requestedTemplate.revision,2);assert.equal(goal.requestedTemplate.name,'商品文案交付');
});

test('legacy code agents migrate without losing testing, per-file acceptance or partial rework',async t=>{
 const p=await fixture(t,{invoke:async(config,input)=>{const output=config.id==='product'?productAgent(input,config):insightAgent(input,config);if(input.revisionRequest)for(const file of output.artifacts)file.body+='\n修改说明：已补充平台费用、物流费用及推广费用的统计口径。';return output;}});
 const original=p.agents()[0];assert.ok(original.id);
 const run=await p.testAgent('product',testSample('product'));await drain(p);
 assert.equal(p.run(run.id).status,'succeeded');
 let g=await p.create({text:'核对商品资料并分析收益',kind:'listing',permission:'draft',members:['product','insight'],requestId:crypto.randomUUID()});
 g=await act(p,g,'facts',{facts:{material:'黄铜',connector:'G1/2',cost:12,stock:200,source:'供应商规格资料'},confirmed:true});
 await act(p,g,'plan');await drain(p);g=p.goals()[0];
 assert.equal(g.stage,'review');assert.equal(g.artifacts.length,2);
 await assert.rejects(act(p,g,'complete'),/逐份/);
 const first=g.artifacts[0],second=g.artifacts[1];
 g=await act(p,g,'artifact_review',{artifactId:first.id,artifactRevision:first.artifactRevision,decision:'accept'});
 assert.equal(g.stage,'review');
 g=await act(p,g,'artifact_review',{artifactId:second.id,artifactRevision:second.artifactRevision,decision:'revise',reason:'补充费用口径说明'});
 assert.equal(g.stage,'plan');assert.equal(g.artifacts.find(a=>a.id===first.id).status,'accepted');
 const productCalls=p.runs().filter(r=>r.agentId==='product'&&r.purpose==='draft').length;
 await act(p,g,'plan');await drain(p);g=p.goals()[0];
 assert.equal(p.runs().filter(r=>r.agentId==='product'&&r.purpose==='draft').length,productCalls);
 const replacement=g.artifacts.find(a=>a.agent==='insight'&&a.status==='draft');assert.ok(replacement);
 assert.ok(replacement.artifactRevision>second.artifactRevision);
 g=await act(p,g,'artifact_review',{artifactId:replacement.id,artifactRevision:replacement.artifactRevision,decision:'accept'});
 assert.equal(g.stage,'completed');assert.equal(g.deliveryReview.status,'completed');
});

test('a new task keeps its explicitly selected model instead of silently using the workspace default',async t=>{
 const previous=process.env.MODEL_SECRET_WORKBENCH_TEST;process.env.MODEL_SECRET_WORKBENCH_TEST='fixture-only';
 t.after(()=>previous===undefined?delete process.env.MODEL_SECRET_WORKBENCH_TEST:process.env.MODEL_SECRET_WORKBENCH_TEST=previous);
 const calls=[];
 const p=await fixture(t,{modelCall:async(model,messages)=>{
  calls.push(model.id);
  if(messages.length===1)return {message:{content:'连接成功'}};
  return {message:{content:JSON.stringify({name:'运费分析',rationale:'核对现有资料',nodes:[
   {id:'evidence',title:'核对资料',objective:'核对已有资料',acceptance:'保留来源',capability:'evidence.collect',dependsOn:[]},
   {id:'analysis',title:'分析运费',objective:'分析资料中的运费影响',acceptance:'提供有来源的结论',capability:'analysis.reason',dependsOn:['evidence']},
   {id:'summary',title:'核验结果',objective:'核验分析结果',acceptance:'实际交付可检查',capability:'result.compile',dependsOn:['analysis']}
  ]})}};
 }});
 const add=async name=>{const m=await p.workforce.saveModel(null,{name,provider:'api',model:'fixture',endpoint:'https://example.com/chat',secretEnv:'MODEL_SECRET_WORKBENCH_TEST',timeoutMs:1000});await p.workforce.testModel(m.id);await p.pump();return m;};
 const primary=await add('默认模型'),selected=await add('本任务模型');
 await p.flows.saveSettings({...p.flows.view().settings,modelId:primary.id});calls.length=0;
 const g=await p.create({executionMode:'flow',text:'分析门店运费的影响',modelId:selected.id,requestId:crypto.randomUUID()});
 await p.pump();const current=p.goals().find(row=>row.id===g.id);
 assert.equal(current.planningModelId,selected.id);assert.equal(current.flow.model.id,selected.id);
 assert.ok(calls.includes(selected.id));assert.ok(!calls.includes(primary.id));
});

test('a code agent returning the original file after feedback reports a blocker instead of claiming a revision',async t=>{
 const p=await fixture(t);
 let g=await p.create({text:'核算收益',kind:'analysis',permission:'draft',members:['insight'],requestId:crypto.randomUUID()});
 g=await act(p,g,'ledger',{financials:testSample('insight').financials});
 await act(p,g,'plan');await drain(p);g=p.goals()[0];
 const file=g.artifacts[0];
 g=await act(p,g,'artifact_review',{artifactId:file.id,artifactRevision:file.artifactRevision,decision:'revise',reason:'补充按渠道的收益比较'});
 await act(p,g,'plan');await drain(p);g=p.goals()[0];
 assert.equal(g.runtime.status,'needs_input');assert.match(g.runtime.error,/原稿.*未落实/);
 assert.equal(g.artifacts.filter(a=>a.status==='draft').length,0);
 assert.notEqual(g.stage,'completed');
});
