import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createPlatform} from '../src/platform.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {callModel} from '../src/workforce/model.js';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';

const secretEnv='MODEL_SECRET_SELECTION_LOCAL_TEST';
const config={model:'gpt-6.3-astra',name:'选品测试',provider:'api',secretEnv,endpoint:'https://api.openai.com/v1/chat/completions',timeoutMs:5000};
const skill='analysis.product_styles',table={source:'内部表',csv:'归属,SKU,配件\n自有,蓝色,卡扣'};
const input={goal:'仅做品类款式分析，不联网',table};
const reply=value=>({message:{content:JSON.stringify(value)}});
const result=(data,quote='自有,蓝色,卡扣')=>({findings:[{conclusion:'样本中蓝色 SKU 配备卡扣。',evidence:[{id:data.evidence[0].id,quote}],limitations:['仅限此表']}]});
function configure(t){
 const before={[secretEnv]:process.env[secretEnv],AGENT_ALLOWED_HOSTS:process.env.AGENT_ALLOWED_HOSTS};
 process.env[secretEnv]='local-test-key-never-send';
 process.env.AGENT_ALLOWED_HOSTS='api.openai.com,model.example.com';
 t.after(()=>{for(const [key,value] of Object.entries(before))if(value===undefined)delete process.env[key];else process.env[key]=value;});
}
const resolve=async()=>[{address:'93.184.216.34'}];
function completion(value,n,limit){
 const length=!value;
 return Response.json({choices:[{finish_reason:length?'length':'stop',message:{content:length?'partial-never-adopt':JSON.stringify(value)}}],
  usage:{prompt_tokens:15072,completion_tokens:length?limit:300,completion_tokens_details:{reasoning_tokens:length?limit:50}}},
  {headers:{'x-request-id':'req_selection'+n}});
}

test('专项分析用同一任务步骤和模型恢复全推理截断，两次请求及用量分别入账',async t=>{
 configure(t);
 const dir=await mkdtemp(join(tmpdir(),'selection-budget-'));
 const bodies=[];
 const p=await createPlatform(dir,{workspace:()=>({id:'w',bindingRevision:1,employeeBindings:[selectionOwnerId]}),
  modelCall:async(model,messages,tools,options)=>{
   if(messages.length===1)return reply('ok');
   const data=JSON.parse(messages[1].content);
   if(data.phase==='selection_dispatch')return reply({fit:'high',reason:'核实款式',skills:[{id:skill}]});
   if(data.phase==='goal_review')return reply({state:'enough',reason:'已核对自有款配置',refs:data.evidence.map(e=>e.ref)});
   assert.equal(data.phase,skill);
   return callModel(model,messages,tools,{...options,resolve,fetch:async(_,init)=>{
    const body=JSON.parse(init.body);bodies.push(body);
    return completion(bodies.length===1?null:result(data),bodies.length,body.max_completion_tokens);
   }});
  }});
 t.after(async()=>{await p.close();await rm(dir,{recursive:true,force:true});});
 const m=await p.workforce.saveModel(null,config);
 await p.workforce.testModel(m.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:m.id});
 const g=await p.create({executionMode:'flow',text:input.goal,requestId:crypto.randomUUID()});
 await p.action(g.id,{kind:'inputs',expectedVersion:g.version,data:{table}});
 for(let i=0;i<10;i++)await p.pump();
 const done=p.goals().find(row=>row.id===g.id);
 const node=done.flow.nodes.find(n=>n.capability===skill);
 assert.equal(node?.status,'succeeded',JSON.stringify(done.flow.nodes.map(n=>[n.capability,n.status,n.error])));
 assert.equal(done.artifacts.filter(a=>a.skillId===skill).length,1);
 const calls=done.flow.modelCalls.filter(c=>c.runId===node.runId);
 assert.deepEqual(calls.map(c=>c.status),['failed','returned']);
 assert.equal(calls[1].selectionLengthRetry,true);
 assert.deepEqual(bodies.map(b=>b.max_completion_tokens),[7720,10144]);
 assert.ok(bodies.every(b=>b.reasoning_effort==='low'&&!b.tools));
 assert.equal(bodies[0].messages[1].content,bodies[1].messages[1].content);
 assert.doesNotMatch(JSON.stringify([done,bodies[1]]),/partial-never-adopt/);
 const rows=p.usage(g.id).rows.filter(r=>r.run_id===node.runId).reverse();
 assert.deepEqual(rows.map(r=>r.call_id),calls.map(c=>c.id));
 assert.deepEqual(rows.map(r=>r.model_id),[m.id,m.id]);
 assert.deepEqual(rows.map(r=>r.info.units),[{input:15072,output:7720,reasoning:7720},{input:15072,output:300,reasoning:50}]);
});

const truncated={protocol:'chat_completions',stage:'decode',httpStatus:200,failureCode:'length',finishReason:'length',
 maxOutputTokens:6696,reasoningTokens:6696,completionTokens:6696};
const fail=transport=>{throw Object.assign(Error('truncated'),{transport});};
test('仅明确的长度截断允许额外一次，预算或任务状态不允许时不发请求',async()=>{
 for(const [extra,expected] of [[{},2],[{httpStatus:429},1],[{failureCode:'timeout'},1],[{finishReason:'content_filter'},1],[{stage:'headers'},1]]){
  let sends=0,reservations=0;
  await assert.rejects(runSelectionAnalysis(skill,input,{model:{},modelCall:async()=>{sends++;fail({...truncated,...extra});},
   reserveCall:async extra=>{assert.equal(extra,true);reservations++;return true;}}),/truncated/);
  assert.equal(sends,expected);assert.equal(reservations,expected-1);
 }
 for(const options of [{},{reserveCall:()=>false},{reserveCall:()=>true,check:(()=>{let checks=0;return ()=>{if(++checks>2)throw Error('paused');};})()}]){
  let sends=0;
  await assert.rejects(runSelectionAnalysis(skill,input,{model:{},modelCall:async()=>{sends++;fail(truncated);},...options}),/truncated|paused/);
  assert.equal(sends,1);
 }
});
test('截断后的完整 JSON 仍必须引用真实证据',async()=>{
 let calls=0;
 const output=await runSelectionAnalysis(skill,input,{model:{},reserveCall:()=>true,
  modelCall:async(_,messages)=>++calls===1?fail(truncated):reply(result(JSON.parse(messages[1].content),'虚构的接口规格'))});
 assert.equal(calls,2);assert.equal(output.status,'needs_input');assert.equal(output.artifacts.length,0);
});
test('兼容网关不加低推理字段，明确拒绝该字段时在相同超时内去掉并记忆，普通请求预算不变',async t=>{
 configure(t);
 const received=[];
 const invoke=(model,selectionAnalysis=true)=>callModel(model,[{role:'system',content:'test'}],[],{purpose:'supervisor',maxOutputTokens:2600,selectionAnalysis,
  resolve,fetch:async(_,init)=>{
   received.push(JSON.parse(init.body));
   if(received.length===1)return Response.json({error:{code:'unsupported_parameter',param:'reasoning_effort'}},{status:400});
   return completion({ok:true},received.length);
  }});
 const direct={...config,id:'official',revision:1};
 const first=await invoke(direct);
 assert.equal(first.transport.retries,1);
 await invoke(direct);
 await invoke({...direct,endpoint:'https://model.example.com/v1/chat/completions'});
 await invoke({...direct,revision:2},false);
 assert.deepEqual(received.map(b=>b.reasoning_effort),['low',undefined,undefined,undefined,undefined]);
 assert.deepEqual(received.map(b=>b.max_completion_tokens),[7720,7720,7720,7720,6696]);
});

test('选品决策自定义连接的原有较高上限在首轮及恢复时均保留',async()=>{
 const budgets=[];
 const ref={source:'内部表',location:'原表第 2 行',quote:'自有,蓝色,卡扣'};
 const work={goal:'确定产品方向',observations:[{skillId:skill,body:'样本',citations:[ref]}],muyajuProcess:{category:'手持产品'}};
 await assert.rejects(runOpportunity(work,{model:{},reserveCall:()=>true,modelCall:async(_,messages,tools,options)=>{
  budgets.push(options.maxOutputTokens);
  fail(truncated);
 }}),/truncated/);
 assert.deepEqual(budgets,[4400,4400]);
});
