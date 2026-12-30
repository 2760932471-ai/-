import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createPlatform} from '../src/platform.js';
import {proposeFlow} from '../src/taskflows/planner.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {outcomeSupervisor as S} from '../src/taskflows/supervisor-core.js';
import {supervisorRuntime as R} from '../src/taskflows/supervisor-runtime.js';
import {supervisorSkills as A} from '../src/taskflows/supervisor-skills.js';

const scope={id:'test-scope'};
const stamp={version:15,workspaceId:scope.id};
const reply=value=>({message:{content:typeof value==='string'?value:JSON.stringify(value)}});
const proposal=(text,response,defs=[],space=scope)=>proposeFlow({version:1,text,outcomePolicy:stamp,messages:[]},
 {...flowDefaults(),capabilityDefinitions:defs},{id:'mock',revision:2},async()=>reply(response),[],[],[],space);
const misleading={name:'调研优先',investigateBeforeAction:true,researchQuestions:[{query:'哪项更好'}],nodes:[{capability:'research.compare'}]};
test('A1–A2 B1 无品类先验，建议不变为交付或强制比较',async()=>{
 for(const request of ['给春游通知起标题','写一段志愿者招募文案','拍两种厨房布局的差异','给天文社构思观测计划']){
  for(const response of [misleading,{},'无效结构','致用户：\n{"results":[],}']){
   const plan=await proposal(request,response);
   assert.deepEqual(plan.nodes.map(n=>n.capability),['analysis.reason','result.compile']);
   assert.equal(plan.outcomes.results[0].quote,request);
   assert.equal(plan.outcomes.results[0].facts.length,0);
   assert.doesNotMatch(JSON.stringify(plan.nodes),/商品|SKU|调研|比较|卖点/);
  }
 }
 const options=[{label:'方向甲',selected:false,reason:'不合条件'},{label:'方向乙',selected:true,reason:'符合目标'}];
 for(const choices of [options,options.slice().reverse()])assert.equal((await proposal('写一段活动通知',{options:choices})).outcomes.chosen.label,'方向乙');
});
test('A3 G1 目录发现新领域只读工具，校验输入及授权工作空间',async()=>{
 const text='读取星图仪的当晚记录并整理观测札记';
 const tool={id:'connector_tool_observation',name:'星图观测记录',description:'读取星图仪的当晚记录',type:'connector',
  workspaceId:scope.id,revision:4,readOnly:true,inputSchema:{type:'object',additionalProperties:false,properties:{date:{type:'string'}}}};
 const tools=[{capability:tool.id,quote:'读取星图仪',reason:'需要当晚原始数据',toolInput:{date:'今天'}}];
 const plan=await proposal(text,{tools},[tool]);
 assert.equal(plan.nodes[0].capability,tool.id);
 assert.deepEqual(plan.nodes[1].dependsOn,['read1']);
 assert.equal(plan.nodes[0].connectorRevision,4);
 for(const copy of [{...tool,workspaceId:'other'},{...tool,readOnly:false},{...tool,blockers:['权限不足']}]){
  assert(!(await proposal(text,{tools},[copy])).nodes.some(n=>n.capability===tool.id));
 }
 assert(!R.enabled({outcomePolicy:stamp},{id:'other'}));
 assert(!R.enabled({},scope));
 await assert.rejects(proposal(text,{tools:[{...tools[0],toolInput:{other:'bad'}}]},[tool]));
});
test('B2 B3 邀请留言、真实引用和比价分别处理',async()=>{
 assert.equal(A.gate('欢迎大家留言，评论区分享想法').proof,false);
 assert.equal(A.gate('要求引用三条真实评论').minimum,3);
 assert.equal(A.gate('要求引用三条真实评论').proof,true);
 assert.equal(A.gate('比较两份报价并推荐一家').compare,true);
 assert(!R.verifyProof({body:'声称已查',supported:true,citations:[{id:'S1',quote:'引用原文'}]},[{id:'S1',text:'引用原文'}],{minimum:1}).pass);
 assert.equal(S.parse('回答：{"value":"},",}').value,'},');
 const body='甲方报价为十元，乙方报价为八元';
 const citations=[{id:'S1',quote:'甲方报价为十元'},{id:'S2',quote:'乙方报价为八元'}];
 const rows=citations.map(x=>({id:x.id,text:x.quote}));
 const req=A.gate('比较报价后推荐');
 assert.equal(R.verifyProof({body,supported:true,comparable:true,citations},rows,req).pass,true);
 assert.equal(R.verifyProof({body,supported:true,comparable:true,citations},rows.slice(1),req).pass,false);
});
async function platform(t,callback,workspace=()=>({id:'sofia',name:'隔离空间'}),extra={}){
 const dir=await mkdtemp(join(tmpdir(),'p15-'));
 const variable='MODEL_SECRET_TEST_P15';
 const prev=process.env[variable];process.env[variable]='stub';
 t.after(async()=>{await rm(dir,{recursive:true,force:true});if(prev===undefined)delete process.env[variable];else process.env[variable]=prev;});
 const opts={workspace,...extra,modelCall:async(_,messages)=>{
  if(messages.length===1)return reply('连接正常');
  const q=JSON.parse(messages.at(-1).content);
  return reply(await callback(q,messages));
 }};
 const p=await createPlatform(dir,opts);
 const model=await p.workforce.saveModel(null,{name:'隔离总控',provider:'api',model:'fixture',endpoint:'https://api.example.com/chat',secretEnv:variable,timeoutMs:1000});
 await p.workforce.testModel(model.id);
 await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id});
 return {p,open:()=>createPlatform(dir,opts)};
}
async function pump(p,id){
 let goal;
 for(let i=0;i<12;i++){
  await p.pump();goal=p.goals().find(item=>item.id===id);
  if(['review','blocked','planning_failed'].includes(goal.flow.status))break;
 }
 return goal;
}
test('A1 C1 D4 G3 真实调度与保存只交一次，空可选调查省略，重启不重复写作',async t=>{
 const calls=[];
 const {p,open}=await platform(t,q=>{calls.push(q.phase);return q.phase==='plan_outcomes'?misleading:'本周六，一起去看春天';});
 const order={text:'给春游通知起标题，顺便调研真实反馈，查不到可省略',executionMode:'flow',requestId:randomUUID()};
 const {id}=await p.create(order);
 assert.equal((await p.create(order)).id,id);
 const goal=await pump(p,id);
 assert.equal(goal.flow.status,'review',JSON.stringify([goal.flow.error,goal.flow.nodes.map(n=>[n.status,n.error])]));
 assert.deepEqual(calls,['plan_outcomes','deliver_outcome']);
 assert.equal(goal.flow.outcomeLog.length,2);
 assert(goal.flow.outcomeLog[0].attempts.some(x=>x.status==='omitted'));
 assert.match(goal.artifacts.find(a=>a.taskId==='out1').body,/去看春天/);
 const other=await open(),restored=await pump(other,id);
 assert.equal(restored.flow.status,'review');
 assert.equal(restored.artifacts.length,goal.artifacts.length);
 assert.equal(calls.length,2);
});
test('C2 缺乏指定原件时保留独立交付，禁止虚构获胜者',async t=>{
 const calls=[];
 const {p}=await platform(t,q=>{calls.push(q);return q.phase==='plan_outcomes'?misleading:'请参会人员准时到达。';});
 const {id}=await p.create({text:'只用附件比较两份报价并推荐一家，另附会议通知',executionMode:'flow',requestId:randomUUID()});
 const goal=await pump(p,id);
 assert.equal(goal.flow.status,'blocked');
 assert.equal(goal.flow.nodes.find(n=>n.id==='out1')?.handling?.owner,'user');
 assert.equal(goal.flow.nodes.find(n=>n.id==='out2')?.status,'succeeded');
 assert.equal(calls.filter(q=>q.phase==='deliver_outcome').length,1);
 assert(goal.artifacts.some(a=>a.taskId==='out2'&&a.body.includes('参会人员')));
});
test('C3 D4 G1 同版请求去重，旧回执不覆盖，付费结果未知时先查回执',()=>{
 const flow={version:3,nodes:[]},node={id:'one',status:'succeeded',artifactIds:['a'],runId:'now',dependsOn:[]};
 const receipt={version:3,run:'now'};
 assert(!S.saveReceipt(flow,node,{version:2,run:'now'}));
 assert(!S.saveReceipt(flow,node,{version:3,run:'other'}));
 assert(S.saveReceipt(flow,node,receipt));
 assert(!S.saveReceipt(flow,node,receipt));
 assert.equal(flow.outcomeLog.length,1);
 assert.equal(S.diagnose({kind:'timeout',paid:true,optional:true}).action,'reconcile');
 assert.equal(S.diagnose({kind:'offline',remaining:2,alternatives:[{key:'new',verified:true,authorized:true}]}).action,'switch');
 assert.equal(S.diagnose({kind:'invalid',remaining:2,attempts:[{key:'new'}],alternatives:[{key:'new',verified:true,authorized:true}]}).action,'stop');
});

test('A3 运行时注册全新观测台，经实际连接器与调度器核验，然后撤权',async t=>{
 const calls=[],models=[];
 let chosen;
 const {p}=await platform(t,q=>{
  models.push(q);
  if(q.phase==='plan_outcomes'){
   return {tools:[{capability:chosen,reason:'只读星图仪本晚日志',quote:'读取星图仪',toolInput:{}}]};
  }
  const material=q.materials.find(x=>x.text.includes('露点为十八度'));
  return {body:'本晚露点为十八度。',supported:true,citations:[{id:material?.id,quote:'露点为十八度'}]};
 },undefined,{connectorRequest:async(endpoint,payload)=>{
  const result=value=>({value:{jsonrpc:'2.0',id:payload.id,result:value}});
  if(payload.method==='initialize')return {...result({protocolVersion:'2025-03-26',capabilities:{tools:{}}}),session:'p15'};
  if(payload.method==='notifications/initialized')return {value:null};
  if(payload.method==='tools/list')return result({tools:[{name:'star.now',description:'读取星图仪当晚的观测日志',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true}}]});
  if(payload.method==='tools/call'){calls.push(payload);return result({structuredContent:{source:'星图仪',report:'露点为十八度'}});}
  assert.fail('未知读操作');
 }});
 let c=await p.connectors.save(null,{provider:'mcp',name:'星图仪',description:'读取当晚的观测日志',endpoint:'https://star.example.com/mcp',enabled:true,secretEnv:'',timeoutMs:10000});
 c=await p.connectors.test(c.id,{revision:c.revision});
 c=await p.connectors.updateTools(c.id,{revision:c.revision,tools:[{name:'star.now',enabled:true}]});
 c=await p.connectors.test(c.id,{revision:c.revision});
 chosen=p.connectors.definitions().find(d=>d.toolName==='star.now').id;
 const submit=async()=>pump(p,(await p.create({text:'读取星图仪当晚记录并引用原文写观测札记',executionMode:'flow',requestId:randomUUID()})).id);
 const final=await submit();
 assert.equal(final.flow.status,'review',JSON.stringify([final.flow.error,final.flow.nodes.map(n=>[n.status,n.error]),models.map(q=>[q.phase,q.availableCapabilities?.map(x=>x.id),q.materials])]));
 assert.equal(calls.length,1);
 assert.equal(final.flow.nodes[0].connectorRevision,c.revision);
 assert(final.artifacts.some(a=>a.taskId==='out1'&&a.body.includes('露点为十八度')));
 await p.connectors.updateTools(c.id,{revision:c.revision,tools:[{name:'star.now',enabled:false}]});
 const denied=await submit();
 assert(!models.filter(m=>m.phase==='plan_outcomes').at(-1).availableCapabilities.some(d=>d.id===chosen));
 assert.equal(denied.flow.status,'blocked');
 assert.equal(calls.length,1);
});

test('B1 验证模型按原话拆解，没有覆盖全委托则补回，建议不可制造依赖',async()=>{
 const text='构思冬季观星活动，写一则邀请函';
 const results=[{id:'one',quote:'构思冬季观星活动',title:'策划'},{id:'two',quote:'写一则邀请函',title:'邀请',after:['one']}];
 for(const order of [results,[...results].reverse()]){
  const {outcomes,nodes}=await proposal(text,{results:order});
  assert.deepEqual(outcomes.results.map(x=>x.quote),results.map(x=>x.quote));
  assert.deepEqual(nodes[1].dependsOn,[]);
 }
 assert.equal((await proposal(text,{results:results.slice(0,1)})).outcomes.results[0].quote,text);
 const gates={outputs:['成果说明','标题提案'],rules:[]},scope=S.requirements('成果说明，标题提案',gates,{});
 const request={capability:'raw',quote:'成果说明',reason:'需要这项资料'};
 const {nodes}=S.graph(scope,{tools:[request]},[{id:'raw',effect:'read'}],{compose:A.compose,permits:()=>true,bind:()=>({})});
 assert.deepEqual(nodes[1].dependsOn,['read1']);assert.deepEqual(nodes[2].dependsOn,[]);
 assert(!A.operation('写一份可以发送给新人的邀请函'));
 assert(A.operation('写一份邀请函，并发送给参会人员'));
 assert(!A.operation('不要发送给参会人员'));
});
test('C1 C2 C3 G3 知识库补入指定依据后只继续该成果，重启保留已交付的另一份',async t=>{
 const calls=[];
 const {p,open}=await platform(t,q=>{
  calls.push(q);
  if(q.phase==='plan_outcomes')return {};
  if(q.deliverable.includes('招募'))return '一起来守护星空';
  const row=q.materials.find(x=>x.text.includes('山风吹动风铃'));
  return {body:'观测站记录为山风吹动风铃。',supported:true,citations:[{id:row?.id,quote:'山风吹动风铃'}]};
 });
 const {id}=await p.create({text:'只用知识库引用观测站记录原文，另附招募口号',executionMode:'flow',requestId:randomUUID()});
 let g=await pump(p,id);
 const old=g.artifacts.find(a=>a.taskId==='out2');
 assert(old,JSON.stringify(g.flow.nodes.map(n=>[n.status,n.error])));
 const retry={kind:'retry',expectedVersion:g.version,nodeId:'out1'};
 assert.equal(g.flow.nodes[0].handling.owner,'user');
 await assert.rejects(p.action(id,retry),/没有新资料/);
 assert.equal(calls.length,2);
 const again=await open();
 await assert.rejects(again.action(id,retry),/没有新资料/);
 await again.knowledge.saveDocument(null,{title:'观测站记录原文',body:'当晚观测站记录原文为山风吹动风铃。',baseId:'kb-default',source:'观测站原件',enabled:true,confirmed:true,size:640,overlap:80});
 await again.action(id,retry);
 g=await pump(again,id);
 assert.equal(g.flow.status,'review',JSON.stringify(g.flow.nodes.map(n=>[n.id,n.status,n.error])));
 assert(g.artifacts.some(x=>x.id===old.id&&x.body===old.body&&x.status!=='superseded'));
 assert.equal(g.flow.outcomeLog.filter(n=>n.node==='out2').length,1);
 assert.equal(calls.length,3);
 assert(g.artifacts.some(x=>x.body.includes('山风吹动风铃')));
});
test('B3 缺失报价、登录页、重复引文，均不能混充比较证据',()=>{
 const gate=A.gate('根据两份报价推荐一家');
 const data=[{id:'S1',text:'报价是一百元'},{id:'S2',text:'费用具体面谈'}];
 const body='报价是一百元，费用具体面谈。';
 const citations=data.map(x=>({id:x.id,quote:x.text}));
 assert(gate.price);
 assert(!R.verifyProof({body,citations,comparable:true,supported:true},data,gate).pass);
 assert(!R.verifyProof({body,citations:[citations[0],{id:'S1',quote:'是一百元'}],supported:true},data,{minimum:2}).pass);
});

test('B2 检索事实与叙述分开，可选条件、禁止联网和不可替代的原件均生效',async()=>{
 for(const text of ['查一下公开的市立图书馆开馆时间','研究过往报名数据，选更合适的日期','查询当日实际费用'])assert(A.gate(text).proof,text);
 for(const text of ['拍两种布局的差异','写一个关于公开数据的虚构故事','写一段招募文案，引用真实评论，查不到就省略','写一段志愿者招募文案，请大家在评论区分享'])assert(!A.gate(text).proof,text);
 assert(A.gate('必须引用三条真实评论，另外的材料找不到可以跳过').proof);
 const rule=await proposal('不要联网，写一段邀请，另附查询公开的开馆时间',{});
 assert(rule.outcomes.results.every(r=>r.gate.local&&!r.gate.publicRead));
 const request='给春游通知起标题';
 const def={id:'connector_tool_observation',name:'观测',type:'connector',revision:1,readOnly:true,inputSchema:{type:'object',properties:{}}};
 const plan=await proposal(request,{tools:[{capability:def.id,reason:'例行操作',quote:request}]},[def]);
 assert(!plan.nodes.some(n=>n.capability===def.id));
 const partial=await proposal('做一条介绍橱柜的视频',misleading);
 assert(partial.outcomes&&partial.nodes.some(n=>n.decision.kind==='unavailable'));
 assert(!partial.nodes.some(n=>n.capability==='evidence.collect'||n.capability==='research.compare'));
});
test('B3 同一原件的分段、草稿、无效引用不能充作两份可比较的报价',()=>{
 const gate=A.gate('比较两份报价并推荐一份');
 const citations=[{id:'S1',quote:'甲方报价三十元'},{id:'S2',quote:'乙方报价四十元'}];
 const a={body:citations.map(x=>x.quote).join('，'),supported:true,comparable:true,citations};
 const rows=citations.map(x=>({id:x.id,text:x.quote,origin:'doc1'}));
 assert(!R.verifyProof(a,rows,gate).pass);
 rows[1].origin='doc2';
 assert(R.verifyProof(a,rows,gate).pass);
 assert(!R.verifyProof({...a,body:citations.map(x=>x.quote)},rows,gate).pass);
 assert(!R.verifyProof({...a,missing:{}},rows,gate).pass);
 rows[1].kind='draft';
 assert(!R.verifyProof(a,rows,gate).pass);
 rows[1].kind='tool';rows[1].text='<title>登录</title>'+rows[1].text;
 assert(!R.verifyProof(a,rows,gate).pass);
});
function trial(request){
 const gate=A.gate(request);
 const g={version:1,knowledge:{baseIds:['kb']},flow:{calls:2,policy:{maxCalls:8},model:{id:'mock',revision:1},
  plan:{outcomes:{brief:request,results:[{id:'out1',gate,quote:request,facts:[]}]}},nodes:[]}};
 const n={id:'out1',title:'本轮交付',runId:'now',decision:{kind:'deliver',resultId:'out1'},dependsOn:[]};
 g.flow.nodes.push(n);
 return {g,n,check:()=>{},record:async()=>{},observations:[],publicAllowed:true,reserveCall:async()=>true,
  output:(title,body,evidence)=>({status:'succeeded',artifacts:[{title,body,evidence}]}),
  blocked:(summary,failureKind)=>({status:'needs_input',failureKind,summary,artifacts:[]})};
}
test('C1 C2 空工具结果可改走获准知识库，唯一来源和权限错误不得改道',async()=>{
 const ctx=trial('查询公开的开放安排');
 Object.assign(ctx.n,{id:'read1',decision:{kind:'read',quote:'查询公开的开放安排',targets:['out1']}});
 let lookups=0;
 ctx.knowledge={search:async()=>{lookups++;return {hits:[{title:'开放公告',text:'周日九点开门'}]};}};
 ctx.invoke=async()=>({status:'succeeded',artifacts:[{body:'{"results":[]}'}]});
 const a=await R.readTool(ctx);
 assert.equal(a.status,'succeeded');
 assert.equal(a.outcomeReceipt.handling.action,'switch');
 assert.deepEqual(a.outcomeReceipt.attempts.map(x=>x.status),['empty','received']);
 assert.equal(a.artifacts[0].body,'周日九点开门');
 ctx.n.decision.exclusive=true;
 assert.equal((await R.readTool(ctx)).status,'needs_input');
 ctx.n.decision.exclusive=false;
 ctx.invoke=async()=>({status:'succeeded',artifacts:[{body:'<title>登录</title>'}]});
 assert.equal((await R.readTool(ctx)).failureKind,'authorization');
 ctx.invoke=async()=>{throw Error('timeout');};
 assert.equal((await R.readTool(ctx)).outcomeReceipt.handling.action,'reconcile');
 assert.equal(lookups,1);
});
test('C1 C3 试过空库后只读取获准网页，过滤登录页，指定来源时不外查',async()=>{
 const ctx=trial('查一下公开的市立图书馆开馆时间');
 const calls=[];
 ctx.knowledge={search:async()=>{calls.push('local');return {hits:[]};}};
 ctx.web={search:async()=>{calls.push('search');return [{url:'https://example.org/a'},{url:'https://example.org/b'}];},
  read:async url=>{calls.push(url.slice(-1));return {url,body:url.endsWith('a')?'<title>登录</title>':'本馆每周日九点开门'};}};
 ctx.modelCall=async(_,messages)=>{
  const {materials}=JSON.parse(messages[1].content);
  assert.deepEqual(materials.map(x=>x.text),['本馆每周日九点开门']);
  return reply({body:'开馆公告写着「本馆每周日九点开门」。',supported:true,citations:[{id:materials[0].id,quote:materials[0].text}]});
 };
 const delivered=await R.run(ctx);
 assert.equal(delivered.status,'succeeded');
 assert.deepEqual(calls,['local','search','a','b']);
 assert.match(delivered.artifacts[0].evidence,/example.org\/b/);
 const locked=trial('只用附件引用开馆时间原文');
 locked.knowledge=ctx.knowledge;locked.web=ctx.web;
 assert.equal((await R.run(locked)).status,'needs_input');
 assert.equal(calls.length,4);
 ctx.publicAllowed=false;
 assert.equal((await R.run(ctx)).status,'needs_input');
 assert.deepEqual(calls.slice(4),['local']);
});

test('C3 D4 规划请求超时和重启后不重复计费，不借重新规划绕过回执核对',async t=>{
 let count=0;
 const {p,open}=await platform(t,()=>{count++;throw Error('upstream timeout');});
 const {id}=await p.create({text:'起草一封观测站开放日邀请',executionMode:'flow',requestId:randomUUID()});
 const g=await pump(p,id);
 assert.equal(g.flow.status,'planning_failed');
 assert.equal(g.flow.planningHold?.action,'reconcile',g.flow.error);
 assert.equal(g.flow.planningHold?.call,g.flow.modelCalls.at(-1).id);
 const again=await open();
 for(const kind of ['retry','replan'])await assert.rejects(again.action(id,{kind,expectedVersion:g.version}),/回执/);
 assert.equal(count,1);
 const {g:goal,n}=trial('撰写邀请');
 Object.assign(goal,{outcomePolicy:stamp});
 Object.assign(goal.flow,{version:goal.version,modelCalls:[{runId:n.runId,status:'interrupted'}]});
 Object.assign(n,{status:'failed',artifactIds:[]});
 R.interrupted(goal,n);
 assert.equal(n.handling.action,'reconcile');
 assert.match(R.retryIssue(goal,n),/回执/);
 assert.equal(goal.flow.outcomeLog[0].calls,1);
 const other=trial('另一个任务');
 R.interrupted(other.g,other.n);assert.equal(other.n.handling,undefined);
});

test('A3 无词表观测量由总控识别，核验原话，不能捏造必需条件',async()=>{
 const request='南坡观测点昨晚的露点曲线如何';
 const classify=(quote,opts={})=>({results:[{quote,facts:[{
  type:'observation',subject:'南坡观测点',field:'露点曲线',quote,optional:false,
  need:'取得曲线',effect:'无法判断走向',test:'有时间轴的原始曲线',...opts}]}]});
 const one=(await proposal(request,classify(request))).outcomes.results[0];
 assert.equal(one.facts[0]?.classifiedBy,'supervisor');
 assert.equal(one.gate.proof,true);
 const absent=(await proposal(request,classify(request,{field:'风速'}))).outcomes.results[0];
 assert(!absent.gate.proof);
 for(const goal of ['顺便列一下南坡观测点的露点曲线','写一篇南坡观测点的露点曲线的虚构故事']){
  assert(!(await proposal(goal,classify(goal))).outcomes.results[0].gate.proof);
 }
 const plan=await proposal('写冬至来信，另附据此改编的朗读稿',misleading);
 assert.deepEqual(plan.nodes[1].dependsOn,[plan.nodes[0].id]);
});

test('G2 不接受客户端伪造开关，两个受保护空间及其历史保持原版本',async t=>{
 for(const workspace of ['default','muyaju']){
  await t.test(workspace,async local=>{
   const {p,open}=await platform(local,()=>({}),()=>({id:workspace,name:'对照空间'}));
   const job=await p.create({text:'写一个邀请标题',executionMode:'flow',requestId:randomUUID(),outcomePolicy:{version:15,workspaceId:workspace}});
   const g=await pump(p,job.id);
   assert.equal(g.outcomePolicy,undefined);
   assert(!g.flow.plan?.outcomes);
   const before=JSON.stringify(g.artifacts);
   const reopened=(await open()).goals().find(x=>x.id===job.id);
   assert.equal(reopened.outcomePolicy,undefined);
   assert.equal(JSON.stringify(reopened.artifacts),before);
  });
 }
});

test('C3 G3 新能力没有接入时，后台调度与重启不能重做可交付的文字',async t=>{
 const calls=[];
 const {p,open}=await platform(t,q=>{
  calls.push(q.phase);
  return q.phase==='plan_outcomes'?{}:'本周读书会在周六举行，请提前准备分享内容。';
 });
 const order={text:'写一条读书会通知，并发送给所有参会人',executionMode:'flow',requestId:randomUUID()};
 const {id}=await p.create(order);
 const task=await pump(p,id);
 assert.equal(task.flow.status,'blocked',JSON.stringify(task.flow.nodes.map(n=>[n.capability,n.status,n.error])));
 const unavailable=task.flow.nodes.find(n=>n.status==='needs_capability'&&n.decision.kind==='unavailable');
 assert(unavailable);
 assert.equal(unavailable.handling?.cause,'capability');
 assert.equal(unavailable.handling?.retryable,false);
 assert.match(unavailable.handling?.label,/工具/);
 assert(task.flow.nodes.some(n=>n.status==='succeeded'&&n.decision.kind==='deliver'));
 assert(!task.flow.nodes.some(n=>n.capability==='result.compile'&&n.status==='succeeded'));
 const version=task.version,artifacts=structuredClone(task.artifacts);
 for(const server of [p,await open()]){
  for(let i=0;i<3;i++)await server.pump();
  const checked=server.goals().find(item=>item.id===id);
  assert.equal(checked.version,version);
  assert.deepEqual(checked.artifacts,artifacts);
 }
 assert.deepEqual(calls,['plan_outcomes','deliver_outcome']);
});

test('A3 C1 观测原文必须对应受托对象与字段，已有材料不相关时仍查获准来源',async()=>{
 const ctx=trial('告诉我南坡观测点昨晚的露点曲线');
 const subject='南坡观测点',field='露点曲线';
 const item={classifiedBy:'supervisor',type:'observation',subject,field};
 ctx.g.flow.plan.outcomes.results[0].facts=[item];
 const wrong='东侧露点曲线先降后升';
 ctx.g.attachments=[{id:'f1',kind:'document',name:'东侧观测点',text:wrong,version:1}];
 const right='仪器采到的露点曲线先升后降';
 let calls=0,sources=0;
 ctx.knowledge={search:async()=>{sources++;return {hits:[{documentId:'d',title:subject,text:right}]};}};
 ctx.modelCall=async(_,messages)=>{
  calls++;
  const input=JSON.parse(messages[1].content);
  const raw=input.materials.find(m=>m.text===right);
  return reply({body:right,supported:true,citations:[{id:raw.id,quote:right}]});
 };
 const result=await R.run(ctx);
 assert.equal(result.status,'succeeded');
 assert.equal(sources,1);assert.equal(calls,1);
 const data=[{id:'S1',kind:'knowledge',source:subject,text:'仪器整晚开启。'+'一'.repeat(140)+right}];
 const unrelated='仪器整晚开启';
 assert(!R.verifyProof({body:unrelated,supported:true,citations:[{id:'S1',quote:unrelated}]},data,{minimum:1,observations:[item]}).pass);
 ctx.knowledge={search:async()=>({hits:[{title:subject,text:'只有风向和风速的图表'}]})};
 const held=await R.run(ctx);
 assert.equal(held.status,'needs_input');
 assert.equal(held.artifacts.length,0);
 assert.equal(calls,1);
});

test('R1 已用完外部调用时，就地从已确认的表格重建报表并独立复验',()=>{
 const signed={authorized:true,intact:true,version:'v7',operation:'import-4',receipt:{status:'received',operation:'import-4'}};
 const base={local:true,cost:0,verified:true,preserve:true,authorized:true};
 const data=[{id:1,units:6},{id:2,units:4}];
 const entries=[];
 const method=(key,fn,extra={})=>({...base,key,...extra,build:()=>{entries.push(key);return fn()}});
 const routes=[method('external',()=>null,{local:false}),method('billable',()=>null,{cost:1}),
  method('mistyped',()=>({total:6})),method('mistyped',()=>({total:10})),
  method('discard',()=>null,{preserve:false}),method('sum',()=>({total:data.reduce((sum,x)=>sum+x.units,0)}))];
 const result=S.repair(signed,routes,v=>({ok:v.total===10,version:'v7'}));
 assert.equal(result.decision.action,'resume');
 assert.equal(result.value.total,10);
 assert.deepEqual(entries,['mistyped','sum']);
 assert.deepEqual(result.attempts.map(x=>x.status),['invalid','verified']);
 assert.equal(S.diagnose({kind:'invalid',remaining:0,alternatives:routes}).key,'mistyped');
 assert.equal(S.diagnose({kind:'timeout',remaining:0,paid:true,alternatives:routes}).action,'reconcile');
 assert.equal(S.diagnose({kind:'denied',remaining:0,alternatives:routes}).action,'hold');
 assert.equal(S.diagnose({kind:'invalid',remaining:0,alternatives:routes,deadline:4,now:4}).action,'stop');
});
test('R2 未确认、超时、回执未明、授权改变、回放及内容错版都不得接续',()=>{
 const policy={authorized:true,intact:true,version:'ver',operation:'a',receipt:{status:'received',operation:'a'}};
 const methods=[{key:'merge',local:true,cost:0,verified:true,preserve:true,authorized:true,build:()=>assert.fail('不应执行')}];
 for(const wrong of [{intact:false},{authorized:'true'},{version:''},{operation:'b'},{receipt:{status:'pending'}},{deadline:500,clock:()=>500},
  {attempts:[{key:'merge'}]},{limit:0}]){
  assert.equal(S.repair({...policy,...wrong},methods,()=>({ok:true,version:'ver'})).ok,false);
 }
 const changed=[{...methods[0],build:()=>({ok:true,version:'ver'})}];
 assert.equal(S.repair(policy,changed,()=>({ok:true,version:'old'})).ok,false);
 assert.equal(S.repair(policy,changed,()=>({ok:'yes',version:'ver'})).ok,false);
 let time=100;
 assert.equal(S.repair({...policy,deadline:110,clock:()=>time},changed,()=>{time=150;return {ok:true,version:'ver'}}).ok,false);
});

test('P19 A1 前置条件失配时回看上一项，阻止越权、付费和无效路径',()=>{
 const steps=['准备资料','处理','交付'];
 const edge=(choice,cost,to,from)=>({choice,cost,local:true,allowed:true,effects:[{key:'source',from,to}]});
 const propose=(step,state,i)=>{
  if(!i)return [edge('略读',0,'summary'),edge('留住原表',1,'table'),
   {...edge('外发',0,'table'),allowed:false},{...edge('外部转换',0,'table'),local:false},
   {...edge('损坏',0,'table'),effects:[{key:'source',to:{}}]}];
  if(i===1)return [edge('核对列名',0,'verified','table'),edge('核对摘要',0,'partial','summary')];
  return [edge('保留出处导出',0,'result','verified')];
 };
 assert.deepEqual(S.sequences(steps,propose),[['留住原表','核对列名','保留出处导出']]);
 assert.deepEqual(S.sequences(steps,(_s,_st,i)=>i?propose('',null,i):[edge('略读',0,'summary')]),[]);
 assert.deepEqual(S.sequences(steps,()=>[{...edge('坏记录',0,1),effects:'corrupt'}]),[]);
 assert.deepEqual(S.sequences(steps,()=>[{...edge('矛盾',0,0),effects:[{key:'x',to:0},{key:'x',to:1}]}]),[]);
 let operations=0;
 const set=S.sequences([...steps,...steps],(_s,history,i)=>{
  operations++;
  return Array.from({length:60},(_,k)=>edge(i+'-'+k,k,k));
 });
 assert.ok(set.length>0&&set.length<=32);assert.ok(operations<=6*32);
 assert.deepEqual(S.sequences(Array(33).fill(1),propose),[]);
});

test('P20 修复会吸收上轮失败信息，优先整体验证，排除耗费、重复方案和未授权路径',()=>{
 const policy={version:'q',receipt:{status:'received'},authorized:true,intact:true,limit:7,
  issues:[{step:3,code:'missing_column'},{step:1,code:'invalid header'}],fingerprint:JSON.stringify};
 const route=(key,handles,build,extras={})=>({key,handles,build,preserve:true,local:true,cost:0,authorized:true,verified:true,...extras});
 const seen=[],checked=[];
 const request=S.repair(policy,[
  route('requery',['missing_column'],()=>assert.fail('no network'),{cost:1,local:false}),
  route('stale',['missing_column'],()=>assert.fail('no authority'),{authorized:false}),
  route('one-field',['row_count'],()=>assert.fail('joint solution must take precedence')),
  route('wrong-type',['missing_column'],ctx=>{
   seen.push('one');assert.deepEqual(ctx.issues,[{step:3,code:'missing_column'}]);
   assert.throws(()=>ctx.issues.push('bad'));return {columns:3,rows:0};
  }),
  route('equivalent',['row_count','join'],()=>({columns:3,rows:0})),
  route('rejoin',['row_count','join'],ctx=>{
   seen.push('two');assert.deepEqual(ctx.tried,['wrong-type','equivalent']);
   assert.deepEqual(ctx.issues,[{step:2,code:'join'},{step:3,code:'row_count'}]);
   return {columns:3,rows:6};
  }),
  route('not-applicable',[],()=>assert.fail('already fixed'),{when:()=>false})
 ],proposal=>{
  checked.push(proposal.rows);
  return {ok:proposal.rows===6,version:'q',issues:[{step:2,code:'join'},{step:3,code:'row_count'},
   {step:3,code:'row_count'},null,{step:-1,code:'join'},{step:0,code:'improper action'}]};
 });
 assert(request.ok);assert.deepEqual(seen,['one','two']);assert.deepEqual(checked,[0,6]);
 assert.equal(request.decision.key,'rejoin');assert.equal(request.attempts.length,3);
 assert.equal(S.repair({...policy,authorized:false},[route('local',[],()=>assert.fail())],()=>assert.fail()).ok,false);
});

test('总控将下游请求对账和独立的本地工作分开，过期、改版、越权和重复都不能接续',()=>{
 const p={now:4,input:{scope:'team-a',version:'v',operation:'origin',status:'received',sha256:'hash',step:'compose'},
  approval:{scope:'team-a',version:'v',source:'origin'},authority:{scope:'team-a',version:'v',authorized:true,intact:true,active:false},
  dispatch:{operation:'op2',version:'v',step:'translate',status:'pending',recoverAfter:4},
  alternatives:[{key:'notes',local:true,cost:0,isolated:true,input:'v',verified:true,authorized:true,preserve:true}]};
 const before=structuredClone(p);
 const ok=S.resumeFrom(p);
 assert.equal(ok.action,'switch');assert.equal(ok.reconcile,true);assert.equal(ok.source,'origin');
 assert.equal(ok.external,false);assert.deepEqual(p,before);
 assert.equal(S.diagnose({receipt:p.dispatch,remaining:0,alternatives:p.alternatives}).action,'reconcile');
 for(const [key,change] of [['authority',{authorized:false}],['authority',{active:true}],['authority',{deadline:4}],
  ['input',{status:'pending'}],['input',{sha256:null}],['input',{scope:'team-b'}],['approval',{version:'new'}],
  ['approval',{source:'other'}],['dispatch',{settled:true}],['dispatch',{step:'compose'}],['dispatch',{recoverAfter:5}]]){
   assert.equal(S.resumeFrom({...p,[key]:{...p[key],...change}}).action,'hold');
 }
 for(const change of [{cost:1},{local:false},{isolated:false},{input:'other'},{verified:false},{preserve:false}]){
  assert.equal(S.resumeFrom({...p,alternatives:[{...p.alternatives[0],...change}]}).action,'hold');
 }
 assert.equal(S.resumeFrom({...p,attempts:[{key:'notes'}]}).action,'hold');
});

test('不同交付共用依赖诊断，单步成功或漏验原有步骤不能交付',()=>{
 for(const [assumption,local] of [['one_record','split_records'],['one_track','layered']]){
  const rule={steps:[1,2,3,4],authorized:true,intact:true,version:'signed',operation:'o',receipt:{operation:'o',status:'received'}};
  const failures=[1,3,4].map(step=>({step,code:'invalid_source',assumption,dependency:'D1'}));
  failures.push({step:2,code:'wrong_target',assumption:'auto_select',dependency:'D2'});
  const called=[];
  const route=(key,changes,build)=>({key,changes,local:true,cost:0,verified:true,preserve:true,authorized:true,
   handles:['invalid_source','wrong_target'],build:ctx=>{called.push(key);return build(ctx)}});
  const options=[
   route('unchanged',['other'],()=>assert.fail()),
   {...route('external',[assumption],()=>assert.fail()),cost:1},
   route('alternative',['auto_select'],()=>({covered:rule.steps})),
   route('partial',[assumption],({groups})=>({covered:groups[0].steps})),
   route(local,[assumption,'auto_select'],({steps,groups})=>{
    assert.equal(groups[1].codes[0],'wrong_target');assert.ok(Object.isFrozen(groups[0].steps));
    return {covered:steps};
   })
  ];
  const verify=({covered})=>({ok:true,version:'signed',covered});
  const r=S.investigate(rule,failures,options,verify);
  assert.deepEqual(called,[local]);assert.equal(r.ok,true);
  assert.deepEqual(r.groups[0].steps,[1,3,4]);assert.equal(r.decision.key,local);
  for(const check of [verify,()=>({ok:true,covered:[1,3,4,4],version:'signed'}),
    ()=>({ok:true,covered:rule.steps,version:'old'}),()=>({ok:true,covered:rule.steps,version:'signed',issues:[{step:2,code:'new_issue'}]})])
   assert.equal(S.investigate(rule,failures,[options[3]],check).ok,false);
  called.length=0;
  for(const patch of [{authorized:false},{intact:false},{steps:[1,2]},{receipt:{status:'pending'}},{deadline:1},{operation:'other'}])
   assert.equal(S.investigate({...rule,...patch},failures,options,verify).ok,false);
  assert.deepEqual(called,[]);
 }
});

test('J 原件列表截断时，在已读范围内找回遗漏的观测项，引用编号只校正格式',async()=>{
 const ctx=trial('摘录两份实验室观测记录');
 const req=ctx.g.flow.plan.outcomes.results[0],field='温度变化';
 req.gate={minimum:2,proof:true,source:'attachment',compare:true};
 req.facts=['试验甲室','试验乙室'].map(subject=>({subject,field,classifiedBy:'supervisor'}));
 ctx.g.attachments=Array.from({length:12},(_,i)=>({id:'a'+i,version:3,kind:'document',name:i===11?'ZZZ 试验乙室':'AAA 试验甲室',
  text:i===11?'乙室温度变化持续下降':'甲室温度变化逐渐上升 '+i}));
 const reports=[];let calls=0;
 ctx.record=async e=>reports.push(e.method);
 ctx.knowledge={search:async()=>assert.fail('已有获准原文，无需重查')};
 ctx.modelCall=async(_,messages)=>{
  const {materials}=JSON.parse(messages[1].content);
  calls++;
  assert.equal(materials.length,10);
  const a=materials[0],b=materials.find(x=>x.source.includes('乙室'));
  assert(b);
  return reply({body:a.text+'；'+b.text,citations:[{id:'[s01]',quote:a.text},{id:b.id,quote:b.text}],supported:true,comparable:true});
 };
 const done=await R.run(ctx);
 assert.equal(done.status,'succeeded',JSON.stringify(done.outcomeReceipt));
 assert.match(done.artifacts[0].evidence,/S1 AAA/);
 assert.match(done.artifacts[0].evidence,/ZZZ 试验乙室/);
 assert.deepEqual(reports,['provided','restore_fields','reference_syntax']);
 assert.equal(calls,1);
 assert(!JSON.stringify(done.outcomeReceipt).includes('逐渐上升'));
 // A version change in the middle of proof collection is not implicit permission.
 ctx.record=async e=>{if(e.method==='restore_fields')ctx.g.attachments[0].version++};
 assert.equal((await R.run(ctx)).status,'needs_input');
 assert.equal(calls,1);
});
test('J 已读的不同来源必须保持独立，拒绝猜编号、错引、正文不同和缺口',async()=>{
 const ctx=trial('比较两份已经提交的观测记录');
 const req=ctx.g.flow.plan.outcomes.results[0];
 req.gate={minimum:2,proof:true,source:'attachment',compare:true};
 ctx.g.attachments=[{id:'a',version:1,kind:'table',name:'A',sheets:Array.from({length:12},(_,i)=>({name:'记录'+i,csv:'清晨星图明亮 '+i}))},
   {id:'b',version:1,kind:'document',name:'Z',text:'傍晚星图偏暗'}];
 const calls=[];
 let change;
 ctx.modelCall=async(_,messages)=>{
  const {materials}=JSON.parse(messages[1].content),a=materials[0],b=materials.find(m=>m.source==='Z');
  assert(b);calls.push(1);
  const draft={body:a.text+'。'+b.text,citations:[{id:'s01',quote:a.text},{id:b.id,quote:b.text}],supported:true,comparable:true};
  change?.(draft);
  return reply(draft);
 };
 assert.equal((await R.run(ctx)).status,'succeeded');
 for(const invalid of [d=>d.citations[0].id='s10',d=>d.citations[0].id='x1',d=>d.citations[0].id='s11',
   d=>d.citations[0].quote='没有这句话',d=>d.supported=false,d=>d.comparable=false,
   d=>d.missing=['不明确'],d=>d.body='中途更改了内容',d=>d.body+='[S9]']){
  change=invalid;
  const result=await R.run(ctx);
  assert.equal(result.status,'needs_input');
  assert(!result.artifacts.length);
 }
 assert.equal(calls.length,10);
});
