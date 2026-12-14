import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {basicFlow,proposeFlow,reconcileFlow} from '../src/taskflows/planner.js';
import {decisionMarkdown,supervisorVersion} from '../public/deliberation.js';
import {investigateDecision} from '../src/taskflows/decision-study.js';

const request='做一个关于水龙头的抖音视频脚本，时长15秒';
const reply=value=>({message:{content:JSON.stringify(value)}});
const proposal={
 success:'让观众能看出两种水流的差别',
 options:[{label:'对照实测',risk:'没有同样的水压'},{label:'评论答疑',risk:'个别评论未必典型'}],
 checks:[{id:'context',question:'受众关心什么？',test:'查热榜的问题词及日期',terms:'热点榜 关注'},
  {id:'comparison',question:'同行如何讲解？',test:'对比开头和反馈',terms:'同类账号 竞品 开场'}]
};
async function fixture(t,{text=request,trend='实测',analyst=true,multi=false,pinned=false,editWriter=false}={}){
 const dir=await mkdtemp('/tmp/decision-study-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const events=[],dispatched=[];
 const p=await createPlatform(dir,{
  skillIndexRead:async()=>null,
  webPageRead:async url=>{
   const q=new URL(url).searchParams.get('q');
   events.push(q||url);
   const path=q?.includes('竞品')?'compare':'signal';
   if(q)return {url,text:'<item><title>站内案例</title><link>https://example.org/'+path+'</link><description>片段声称有999万赞</description></item>'};
   return {url,type:'text/plain',status:200,text:url.endsWith('signal')?'抖音热点榜 本周水龙头相关话题里，大家关心的是'+trend+'，用户留言询问水花飞溅。':'抖音同类账号用水龙头产品特写开场，评论有人询问出水角度。'};
  },
  modelCall:async(model,messages)=>{
   if(messages.length===1)return reply('OK');
   const input=JSON.parse(messages.at(-1).content);
   events.push(input.phase||'plan');
   dispatched.push([input.phase||'plan',model.model]);
   if(input.phase==='design_investigation')return reply(proposal);
   if(input.phase==='review_investigation'){
    const test=input.observations.some(r=>r.text.includes('实测'));
    return reply({choice:test?'p1':'p2',reason:'优先回应近期的关注点，避开重复的产品特写。',counter:'实际反馈与预期不一致就改选',next:'核对前三秒留存',
     citations:input.observations.map(r=>({id:r.id,quote:r.text}))});
   }
   if(input.phase==='apply_decision')return reply({
    shots:[{visual:input.decision.choice.label+'开场',voice:'水花总溅到衣服上？'},
     {visual:'同一台盆固定水压，切换出水角度',voice:'我们只改变出水角度，看看落点在哪里。'},
     {visual:'镜头拉远，两次落点并排回放',voice:'你家的台盆是哪一种？'}],
    ids:input.decision.ids});
   // Unusable planning reply cannot skip research or force a preference question.
   return reply({nodes:[],clarification:{missing:'subject',question:'选什么？',alternatives:['甲','乙']}});
  }
 });
 let pin,writer;
 if(analyst){
  const env={MODEL_SECRET_PRIMARY:'test-only',AGENT_ALLOWED_HOSTS:'gateway.example.org'};
  for(const [name,value] of Object.entries(env)){
   const old=process.env[name];process.env[name]=value;
   t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
  }
  const m=await p.workforce.saveModel(null,{provider:'api',name:'分析',model:'gpt-6.3-astra',endpoint:'https://gateway.example.org/v1/chat/completions',secretEnv:'MODEL_SECRET_PRIMARY'});
  await p.workforce.testModel(m.id);
  await p.pump();
  if(multi){
   const sol=await p.workforce.saveModel(null,{provider:'api',name:'写作',model:'gpt-6.2-sol',endpoint:'https://gateway.example.org/v1/chat/completions',secretEnv:'MODEL_SECRET_PRIMARY'});
   await p.workforce.testModel(sol.id);
   await p.pump();
   writer=sol;
   if(pinned)pin=m.id;
  }
 }
 const {id}=await p.create({executionMode:'flow',text,modelId:pin,requestId:crypto.randomUUID()});
 for(let i=0;i<12;i++){
  await p.pump();
  if(i===0&&editWriter)await p.workforce.saveModel(writer.id,{...writer,endpoint:'https://gateway.example.org/v2/chat/completions'});
  if(p.goals().find(g=>g.id===id).stage==='review')break;
 }
 const g=p.goals().find(g=>g.id===id);
 return {g,events,dispatched,dir,id,p};
}

test('the same request leads to a different shooting script when channel observations change',async t=>{
 for(const [trend,chosen] of [['实测','对照实测'],['答疑','评论答疑']]){
  const {g,events,p,id,dir}=await fixture(t,{trend});
  const study=g.flow.nodes[0]?.decisionBrief;
  const status=JSON.stringify([events,g.flow.nodes.map(n=>[n.capability,n.status,n.error]),study?.attempts,g.flow.error]);
  assert.equal(g.stage,'review',status);
  assert.equal(study.origin,'model',status);
  assert.equal(study.decision.origin,'model',status);
  assert.equal(study.decision.choice.label,chosen);
  assert.deepEqual(events.map(x=>x.startsWith('抖音')?'query':x),['plan','design_investigation','query','https://example.org/signal','query','https://example.org/compare','review_investigation','apply_decision']);
  assert.ok(g.flow.modelCalls.every(row=>row.model==='gpt-6.3-astra'&&row.status==='returned'));
  assert(g.messages.some(m=>m.text?.includes(chosen)&&m.text.includes('改选条件')&&m.kind!=='flow-activity'));
  const script=g.artifacts.find(a=>a.title.startsWith('拍摄分镜脚本'));
  assert.ok(script.body.includes('画面 · '+chosen+'开场'));
  const md=decisionMarkdown(g,{serverVersion:supervisorVersion});
  assert(md.includes('落地 · ')&&md.includes(chosen+' · 模型交付'));
  assert(md.includes('改选条件')&&md.includes(study.decision.reason));
  assert(!md.includes('999万'));
  assert(!g.flow.nodes[0].studyProgress);
  assert.match(script.body,/10–15 秒/);
  assert.doesNotMatch(script.body,/999万/);
  await p.action(id,{kind:'artifact_review',artifactId:script.id,expectedVersion:g.version,artifactRevision:script.artifactRevision,decision:'accept'});
  const data=JSON.parse(await readFile(dir+'/platform.json','utf8'));
  assert.deepEqual(data.methodOutcomes.map(o=>o.status),['passed','accepted']);
  assert.equal(data.methodDefinitions[0].criteria[0].question,proposal.checks[0].question);
 }
});

test('without an analyst, missing video rendering still leaves a storyboard and a visible gap',async t=>{
 const {g,events}=await fixture(t,{text:'帮我做一个抖音视频',analyst:false});
 const study=g.flow.nodes[0].decisionBrief;
 assert.equal(study.origin,'rules');
 assert.ok(events.some(q=>q.includes('热点榜'))&&events.some(q=>q.includes('竞品')));
 assert.equal(g.flow.nodes.find(n=>n.capability==='copy.video').status,'succeeded');
 assert(g.artifacts.some(a=>a.title.includes('分镜脚本')));
 assert.equal(g.flow.status,'blocked');
 assert.equal(g.flow.nodes.find(n=>n.objective==='输出视频成片').status,'needs_capability');
});

function studyFor(text,options={}){
 const study=basicFlow({text}).contract.decision.inquiry;
 assert(study,text);
 return investigateDecision({study,request:text,sites:[],local:[],check(){},record:async()=>{},reserveCall:async()=>true,publicAllowed:true,...options});
}

test('an unrelated community project retries only the missing question and never copies page text into the query',async()=>{
 const queries=[];
 const study=await studyFor('帮我策划一个社区读书会活动',{
  web:{async search(query){
   queries.push(query);
   return [{url:'https://example.org/'+queries.length,snippet:'未经核实的内容'}];
  },async read(url){
   return {url,body:url.endsWith('/1')?'社区读书会活动调研显示，照护时段冲突影响参与。':url.endsWith('/2')?'无关资料':'社区读书会活动案例复盘发现，周末试点方便家长参加。'};
  }}
 });
 assert.equal(queries.length,3);
 assert(queries[2].includes('试点'));
 assert(!queries.join('').match(/照护|1688|抖音/));
 assert.deepEqual(study.missing,[]);
 assert.equal(study.rows.length,2);
 assert.equal(study.partial,true);
 assert.match(study.summary,/周末试点/);
});

test('a registered relevant site can supply an attributable record; private requests never dispatch',async()=>{
 const calls=[];
 const options={sites:[{id:'trends',ready:true,scope:'website.read',name:'抖音热点榜',endpoint:'https://foo.example.org',revision:1},
   {id:'other',ready:true,scope:'website.read',name:'其他平台',endpoint:'https://other.example.org'},
   {id:'wrong',ready:true,scope:'cdp.preview',name:'抖音热点榜'}],
  readSite:async(site,q)=>{
   calls.push(site.id);
   return {status:'succeeded',artifacts:[{body:'抖音热点榜显示受众关注水龙头水花。',browserObservation:{snapshotOnly:true,snapshotId:'snap'}}]};
  },web:{search:async()=>{calls.push('search');return [];}}};
 const result=await studyFor(request,options);
 assert.deepEqual(calls,['trends'],'an attributable audience signal does not require a second channel');
 calls.length=0;
 await studyFor(request+'，找同行对照',options);
 assert.equal(result.bindings[0].id,'trends');
 assert.equal(result.rows[0].snapshotId,'snap');
 assert.deepEqual(calls,['trends','search','search']);
 calls.length=0;
 await studyFor(request+'，不要联网',options);
 await studyFor(request+'，仅使用工作空间资料',options);
 assert.deepEqual(calls,[]);
 for(const text of ['按原稿直接写抖音视频脚本','帮我写一篇小红书笔记，不用调研','在1688只搜「冬季杯子」']){
  assert.equal(basicFlow({text}).contract.decision.inquiry,undefined);
 }
});

test('bogus citations, invalid model search terms and search snippets cannot support a recommendation',async()=>{
 const queries=[];
 const result=await studyFor(request,{model:{},design:async()=>reply({...proposal,checks:proposal.checks.map(c=>({...c,terms:'https://bad.example.org'}))}),
  review:async()=>reply({choice:'p1',reason:'虚构理由',counter:'风险',next:'继续',citations:[{id:'e1',quote:'虚构的原文摘录'}]}),
  local:[{id:'local',text:'抖音热点榜显示受众关注水龙头水花。'}],
  web:{search:async query=>{queries.push(query);return [{url:'https://example.org/a',snippet:'抖音同类账号有999万赞'}];},read:async()=>({})}});
 assert.equal(result.origin,'rules');
 assert.equal(result.decision.origin,'trial');
 assert.doesNotMatch(result.summary,/999万|虚构理由/);
 assert(!queries.join('').includes('bad.example'));
 assert.deepEqual(result.missing,['近期数据的统计时间']);
});


test('a planner can request investigation on an unseen subject, while dependency correction prevents early execution',async()=>{
 const text='海风节今年的无障碍体验交给你了';
 const settings={maxNodes:12,maxCalls:24};
 const plan=await proposeFlow({text},settings,{id:'model'},async()=>reply({investigateBeforeAction:true,nodes:[]}));
 assert(plan.contract.decision.inquiry);
 const original=basicFlow({text:request});
 const evidence=original.nodes.find(n=>n.capability==='evidence.collect');
 const script=original.nodes.find(n=>n.capability==='copy.video');
 evidence.dependsOn=[script.id];script.dependsOn=[];
 const corrected=reconcileFlow(original.contract,original,settings);
 assert.equal(corrected.nodes[0].id,evidence.id);
 assert.deepEqual(corrected.nodes.find(n=>n.id===script.id).dependsOn,[evidence.id]);
 const withSearch=basicFlow({text:'帮我做一个抖音视频，用网页搜索先查热点再查竞品'});
 assert.equal(withSearch.nodes[0].capability,'evidence.collect');
 assert.equal(withSearch.nodes[1].capability,'copy.video');
 assert.deepEqual(basicFlow({text:'帮我写抖音短视频文案'}).nodes.map(n=>n.capability),['evidence.collect','copy.video','result.compile']);
});

test('an unfamiliar channel can add its own falsification check and the reviewer can ask for one cross-check',async()=>{
 const calls=[],queries=[];
 const result=await studyFor('帮我策划一个云桥台的读书会活动',{model:{},design:async()=>reply({
  ...proposal,subject:'读书会',channel:'云桥台',checks:[
   {id:'context',question:'参与者更愿意何时参与？',test:'比较各时段报名',terms:'时段 报名'},
   {id:'comparison',question:'同行有何不同？',test:'不同方式参与对比',terms:'参与 对比'},
   {id:'challenge',question:'有什么限制？',test:'对照未参加原因',terms:'取消 原因'}]}),
  web:{search:async q=>{queries.push(q);return [{url:'https://example.org/'+queries.length}];},
   read:async url=>({url,body:['云桥台读书会报名集中在傍晚。','云桥台读书会采用亲子参与形式。','云桥台读书会取消原因是交通。','云桥台读书会因天气取消的情况也有。'][queries.length-1]})},
  review:async(model,messages)=>{
   const payload=JSON.parse(messages[1].content);
   calls.push(payload);
   if(calls.length===1)return reply({retry:'challenge'});
   return reply({choice:'p1',reason:'先验证时间和交通',counter:'天气也会影响参与',next:'试行备选时段',
    citations:payload.observations.map(r=>({id:r.id,quote:r.text}))});
  }});
 assert.equal(calls.length,2);
 assert.equal(queries.length,4);
 assert(queries.every(q=>q.startsWith('云桥台 读书会 ')));
 assert.equal(result.decision.origin,'model');
 assert.deepEqual(result.decision.ids,['e1','e2','e3','e4']);
 assert.match(result.summary,/统计时间/);
});

test('empty results lead to explicitly unverified hypotheses, while exhausted budget stops the model',async()=>{
 const calls=[];
 const options={model:{},design:async()=>reply(proposal),review:async(m,messages)=>{
  calls.push(JSON.parse(messages[1].content).phase);
  return reply({choice:'p2',reason:'可以先录一版答疑',counter:'没有人提出相同问题',next:'先征集问题'});
 }};
 const result=await studyFor(request,options);
 assert.deepEqual(calls,['compare_hypotheses']);
 assert.equal(result.decision.origin,'hypothesis');
 assert(result.partial);
 assert.match(result.summary,/仅作假设/);
 const limited=await studyFor(request,{...options,reserveCall:async()=>false});
 assert.equal(limited.origin,'rules');
 assert.equal(limited.decision.origin,'trial');
 assert.equal(calls.length,1);
});


test('indistinguishable checks trigger redesign; replacing all original options needs cited reasons for every rejection',async()=>{
 const phases=[];
 const rows=['本周抖音水龙头热点榜评论反映不同楼层水压差别很大。','抖音水龙头同类账号评论区关闭，无法收到提问。'];
 const design=async(m,messages)=>{
  phases.push(JSON.parse(messages.at(-1).content).phase);
  return reply(phases.length===1?{...proposal,options:[proposal.options[0],proposal.options[0]]}:proposal);
 };
 const rejected=[{id:'p1',reason:'无法保证水压相同',evidenceId:'e1'},{id:'p2',reason:'评论区已关闭',evidenceId:'e2'}];
 const review=()=>reply({choice:'revised',replacement:{label:'展示如何调节出水角度',risk:'部件结构可能不同'},rejected,
  reason:'只演示操作步骤，避免比较水压或依赖评论。',counter:'找不到可调部件时停拍',next:'先核实演示样品',
  citations:rows.map((quote,i)=>({id:'e'+(i+1),quote}))});
 const options={model:{},design,review,local:rows.map(text=>({text}))};
 const changed=await studyFor(request,options);
 assert.deepEqual(phases,['design_investigation','revise_investigation']);
 assert.equal(changed.decision.choice.id,'revised');
 assert.match(changed.summary,/放弃「对照实测」 · 无法保证水压相同 \[e1\]/);
 assert.match(changed.summary,/改用「展示如何调节出水角度」/);
 rejected[1].evidenceId='unknown';
 const unverified=await studyFor(request,options);
 assert.equal(unverified.decision.origin,'trial');
 assert.doesNotMatch(unverified.summary,/改用/);
});

test('a brief can be executed without research or use just one independently designed check, including an explicit exclusion',async()=>{
 const seen=[];
 const plan={strategy:'direct',reason:'已有演示场景，只需把操作顺序拍清楚。',success:'新手可以复现操作。',
  options:[{label:'一镜到底示范',risk:'手部可能挡住旋钮'}],checks:[]};
 const web={search:async q=>{seen.push(q);return [];},read:async()=>assert.fail()};
 const current=await studyFor(request,{model:{},design:async()=>reply(plan),web});
 assert.deepEqual(seen,[]);
 assert.equal(current.decision.origin,'direct');
 assert.deepEqual(current.checks,[]);
 assert.equal(current.partial,false);
 const single=await studyFor(request+'，不需要做竞品调研',{model:{},web,design:async()=>reply({...plan,strategy:'research',
  checks:[{id:'installation',question:'哪些安装步骤最容易出错？',test:'查阅安装说明并核实方向',terms:'安装 步骤 错误'},
    {id:'comparison',question:'竞品讲了什么？',test:'比较开场',terms:'竞品 开场'}]})});
 assert.deepEqual(single.checks.map(c=>c.id),['installation']);
 assert.equal(seen.length,1);
 assert.match(seen[0],/安装 步骤 错误/);
 assert.doesNotMatch(JSON.stringify(single),/竞品|同类账号|达摩盘|边界 BI/);
});
test('when the user requests new facts a direct proposal cannot skip that step',async()=>{
 const queries=[];
 const study=await studyFor('查一下热点，帮我做一个抖音的短视频脚本',{model:{},design:async()=>reply({
  strategy:'direct',success:'写一个开头',reason:'任何场景都能写。',options:[{label:'直接写',risk:'遗漏新数据'}],checks:[]}),
  web:{search:async q=>{queries.push(q);return [];}}});
 assert.ok(queries.length);
 assert.equal(study.strategy,'research');
 assert.ok(study.partial);
});

test('one task routes planning and judgment to Astra, the script to Sol, or honors an explicit pin',async t=>{
 for(const pinned of [false,true]){
  const {g,dispatched}=await fixture(t,{multi:true,pinned});
  assert.equal(g.stage,'review');
  const astra='gpt-6.3-astra',writer=pinned?astra:'gpt-6.2-sol';
  assert.deepEqual(dispatched,[['plan',astra],['design_investigation',astra],['review_investigation',astra],['apply_decision',writer]]);
  const calls=g.flow.modelCalls;
  assert.deepEqual(calls.map(c=>c.model),dispatched.map(c=>c[1]));
  assert.equal(calls.at(-1).need,'routine');
  assert.equal(calls.at(-1).adoption,'adopted');
  assert.equal(calls.at(-1).plannedModel,writer);
  assert.ok(decisionMarkdown(g,{serverVersion:supervisorVersion}).includes('实际 '+writer));
 }
});

test('a changed writing connection cannot receive input from an existing task',async t=>{
 const {g,dispatched}=await fixture(t,{multi:true,editWriter:true});
 assert.equal(g.stage,'review');
 assert.deepEqual(dispatched.at(-1),['apply_decision','gpt-6.3-astra']);
 assert.equal(g.flow.modelCalls.at(-1).plannedModel,'gpt-6.2-sol');
 assert.match(g.flow.modelCalls.at(-1).fallbackReason,/配置已变更/);
});
