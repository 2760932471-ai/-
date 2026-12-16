import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlatform} from '../src/platform.js';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const reply=value=>({message:{content:JSON.stringify(value)}});
const step=(id,capability,dependsOn)=>({id,capability,dependsOn,title:id,objective:'判断售后异常与批次关系',acceptance:'核对退单与批次的原始记录'});
const plan={name:'售后复核',rationale:'核对退单原文',nodes:[
 step('raw','evidence.collect',[]),step('explain','analysis.reason',['raw']),step('done','result.compile',['explain'])]};
const request=()=>({executionMode:'flow',requestId:randomUUID(),
 text:'只根据提供的售后登记表判断 A 批次接头退单是否与包装有关，列明依据、反例和处理建议，不要联网。'});

async function exercise(t,{consult=false,verdict='supported',adopt=true}={}){
 const root=await mkdtemp('/tmp/independent-e2e-');
 const key='MODEL_SECRET_TRIALWORK',old=process.env[key];
 process.env[key]='local-test-only';
 let p,buyer;
 t.after(async()=>{
  if(old===undefined)delete process.env[key];else process.env[key]=old;
  await p?.close();await rm(root,{recursive:true,force:true});
 });
 const calls=[];
 const modelCall=async(m,messages)=>{
  if(messages.length===1)return reply('ok');
  const ctx=JSON.parse(messages[1].content);
  calls.push(ctx);
  if(ctx.phase==='selection_dispatch')return reply({domain:'other',fit:'low',skills:[],reason:'普通售后分析'});
  if(ctx.refs){
   const refs=[ctx.refs[0].id];
   if(ctx.vetoes)return reply({conclusion:'复查其他批次',refs});
   if(ctx.peer)return reply({verdict:'compatible',reason:'已核对退单所属批次',refs});
   if(ctx.agentRuntime.identity.stage==='consult')return reply({answer:'退单属于A批次',refs});
   if(ctx.review)return reply({adopt,reason:adopt?'需要复核批次':'授权不足，拒绝增加步骤',refs});
   if(verdict==='bad')return reply({verdict:'supported',reason:'引用错误',refs:['made-up']});
   return reply({verdict,reason:verdict==='supported'?'核对了原始退货记录':'该退货原因仍有分歧',refs});
  }
  if(ctx.decisionData){
   const id=ctx.decisionData.table.citationId;
   const proposal=consult?{type:'consult',subject:'A组',observation:'退单见渗漏',question:'核对批次',changesIf:'若非同批撤回',
    reason:'核实批次',targetId:'done',citationIds:[id],employeeId:buyer.id,skill:'analysis.product_styles'}:undefined;
   return reply({conclusion:'先核对A组的密封件',proposal,citations:[{id,quote:'A,渗漏'}]});
  }
  return reply(plan);
 };
 const open=()=>createPlatform(root,{modelCall});
 p=await open();
 const m=await p.workforce.saveModel(null,{name:'工作台离线测试',model:'gpt-6.3-astra',provider:'api',secretEnv:key,
  endpoint:'https://model.example.com/v1/chat/completions'});
 await p.workforce.testModel(m.id);
 await p.pump();
 if(consult){
  const employee=p.workforce.view().employees.find(e=>e.id==='employee-service');
  buyer=await p.workforce.saveEmployee(null,{...employee,name:'批次复核岗',skillIds:['analysis.product_styles'],
   profile:{position:'核对产品接口',responsibilities:'复核发货批次和包装'}});
 }
 const {id,version}=await p.create(request());
 await p.action(id,{kind:'inputs',expectedVersion:version,data:{table:{source:'售后登记表.csv',csv:'批次,问题\nA,渗漏\nB,规格不匹配'}}});
 const inspect=()=>p.mission(id);
 const goal=()=>p.goals().find(g=>g.id===id);
 const run=async(n=12)=>{for(let i=0;i<n;i++)await p.pump();return inspect();};
 const restart=async()=>{await p.close();p=await open();};
 return {id,buyer,calls,goal,inspect,run,restart,service:()=>p};
}

test('a configured peer joins a live non-selection decision, restart and veto reuse verified excerpts only',async t=>{
 const {id,buyer,calls,goal,run,inspect,restart,service}=await exercise(t,{consult:true});
 const first=await run();
 assert.equal(first.state,'review');
 assert.deepEqual(first.issues.map(i=>i.phase),['done','done']);
 assert.equal(calls.find(c=>c.decisionData).collaboration.peers.find(a=>a.id===buyer.id).name,'批次复核岗');
 assert.equal(calls.find(c=>c.agentRuntime?.identity?.stage==='consult').agentRuntime.identity.id,buyer.id);
 assert.equal(calls.find(c=>c.peer).peer.answer,'退单属于A批次');
 assert.equal(first.evidence.length,1);
 assert.equal(first.evidence[0].quote,'A,渗漏');
 const original=goal().flow.nodes[0].runId,offset=calls.length;
 await restart();
 const change={kind:'vetoDirection',expectedVersion:first.version,requestId:randomUUID(),revision:first.revision,
  reason:'本批次的包装已核验，排除破损',...first.target};
 await service().action(id,change);
 await service().action(id,change);
 const second=await run();
 assert.equal(second.revision,first.revision+1);
 assert.equal(second.state,'review');
 assert.deepEqual(second.evidence.map(r=>r.id),first.evidence.map(r=>r.id));
 assert.equal(goal().flow.nodes[0].runId,original);
 assert.deepEqual(calls.slice(offset).map(c=>c.agentRuntime.identity.stage),['execute','review']);
 assert.equal(calls[offset].vetoes[0].reason,change.reason);
 assert.equal(calls[offset].opinions[0].answer,'退单属于A批次');
 assert.equal(calls[offset].refs[0].quote,'A,渗漏');
 assert(!JSON.stringify(calls[offset]).includes('B,规格不匹配'));
 assert.equal(inspect().issues.filter(i=>i.phase==='retired').length,2);
 assert.equal(goal().artifacts.find(a=>a.id===first.target.artifactId).status,'superseded');
 assert.equal(second.target.subject,'复查其他批次');
 assert(!goal().runtimeAttention);
 assert.equal(goal().execution.events,undefined);
});
test('a rejected request cannot delegate, a withdrawn role stops further use of its advice',async t=>{
 const rejected=await exercise(t,{consult:true,adopt:false});
 const refused=await rejected.run();
 assert.equal(refused.issues[0].state,'rejected');
 assert.equal(refused.issues[0].verdict.supervisor.adopt,false);
 assert(!rejected.calls.some(c=>c.agentRuntime?.identity.stage==='consult'));
 const delegated=await exercise(t,{consult:true});
 await delegated.run();
 const p=delegated.service(),employee=p.workforce.view().employees.find(a=>a.id===delegated.buyer.id);
 await p.workforce.saveEmployee(employee.id,{...employee,enabled:false});
 const now=delegated.inspect();
 assert.equal(now.state,'authorization');
 assert.equal(now.canRevise,false);
 assert.deepEqual(now.evidence,[]);
 assert.deepEqual(now.issues,[]);
});
for(const verdict of ['conflict','unsupported','bad'])test('an unresolved '+verdict+' never authorizes completion or repeated review',async t=>{
 const {run,goal,service,id,calls,restart}=await exercise(t,{verdict});
 const v=await run();
 assert.equal(v.state,'review_required');
 assert.equal(v.issues[0].phase,'held');
 assert.equal(goal().runtimeAttention.state,v.state);
 const count=calls.length;
 await restart();await run(4);
 assert.equal(calls.length,count);
 await assert.rejects(service().action(id,{kind:'complete',expectedVersion:v.version}),/分歧|原文|核对/);
 assert.notEqual(goal().stage,'completed');
});
