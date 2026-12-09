import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {executeSkill} from '../src/workforce/skills.js';

async function workspace(t, options = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'supervisor-decision-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const platform = await createPlatform(dir, options);
  if (options.modelCall) {
    const secretEnv = 'MODEL_SECRET_DELIBERATION_REPLAY';
    const original = process.env[secretEnv];
    process.env[secretEnv] = 'fixture';
    t.after(() => {
      if (original === undefined) delete process.env[secretEnv];
      else process.env[secretEnv] = original;
    });
    const model = await platform.workforce.saveModel(null, {
      name:'决策回放', provider:'api', model:'fixture', endpoint:'https://example.com/chat',
      secretEnv, timeoutMs:2000
    });
    await platform.workforce.testModel(model.id);
    await platform.pump();
    await platform.flows.saveSettings({...platform.flows.view().settings, modelId:model.id});
  }
  return platform;
}

const create = (platform, text) => platform.create({executionMode:'flow', text, requestId:randomUUID()});
const reply = value => ({message:{content:JSON.stringify(value)}});

async function until(platform, goalId, predicate) {
  for (let i=0; i<35; i++) {
    const goal = platform.goals().find(row => row.id === goalId);
    if (predicate(goal)) return goal;
    await platform.pump();
  }
  const goal = platform.goals().find(row => row.id === goalId);
  assert.fail('Unexpected task state ' + JSON.stringify({status:goal.flow.status,
    error:goal.flow.error,nodes:goal.flow.nodes.map(n=>[n.id,n.status,n.error])}));
}

function option(id, label, rationale, test) {
  return {id,label,rationale,test};
}

function action(node, optionId, purpose, completion, query) {
  return {nodeId:node.id, capability:node.capability, directionIds:[optionId], purpose, completion,
    ...(query ? {query} : {})};
}

const winterCups='在1688选冬季杯子';
const mainQuery='通勤防漏真空保温杯';
const deskQuery='带柄办公保温马克杯';
const quotes = text => [1,2].map(i=>({
  sku:String(10000+i),title:text+' '+i+'号',price:i+18,
  url:'https://detail.1688.com/offer/'+String(10000+i)+'.html'
}));

test('an open goal persists an authorized supply query before the first procurement tool executes',async t=>{
  const trace=[];
  let signalPlan, finishPlan;
  const planning = new Promise(resolve=>{signalPlan=resolve;});
  const release = new Promise(resolve=>{finishPlan=resolve;});
  const p=await workspace(t,{
    modelCall:async(_model,messages)=>{
      if(messages.length===1)return reply('模型可用');
      const request=JSON.parse(messages[1].content);
      if(!request.availableCapabilities)return reply({conclusion:'还需核实同规格零售价。'});
      signalPlan(); await release;
      const proposal=basicFlow({text:winterCups});
      const pick=proposal.nodes.find(row=>row.capability==='sourcing.1688');
      trace.push({event:'plan'});
      return reply({...proposal,deliberation:{mode:'open',objective:'找到值得核查的冬季杯具方向',
        constraints:['供应必须来自1688'],unknowns:['通勤和桌面饮用哪个方向更适合试单'],
        options:[option('commute','外出通勤','外出需要保温、防漏','核对便携规格和起订量'),
          option('desk','桌面热饮','桌边饮用可能更重视手柄','核实带柄款的同规格报价')],
        actions:[action(pick,'commute','查便携保温款供应','读取两款可核对的报价',mainQuery),
          action(pick,'desk','查带柄款供应','核对起订量',deskQuery)],
        completion:'交付可供货候选，列出尚未核实的需求。'}});
    },
    offerSearch:async query=>{
      const [goal]=p.goals();
      const bound=goal?.flow.plan?.deliberation?.actions.find(a=>a.capability==='sourcing.1688' && a.query===query);
      trace.push({event:'search', query, authorized:!!bound, version:goal?.version});
      return quotes(query);
    },offerDetail:async()=>null
  });
  let work;
  try {
    const goal=await create(p,winterCups);
    assert.deepEqual(trace,[]);
    work=p.pump();
    await Promise.race([planning, work.then(()=>{throw Error('Procurement began without model planning');})]);
    assert.deepEqual(trace,[]);
    finishPlan(); await work;
    await until(p,goal.id,()=>trace.some(e=>e.event==='search'));
    assert.equal(trace[0].event,'plan');
    assert.equal(trace[1].query,mainQuery);
    assert.ok(trace.filter(e=>e.event==='search').every(e=>e.authorized && e.version===goal.version));
  } finally {finishPlan(); if(work)await work;}
});

test('a literal lookup dispatches the exact user term once without requiring a model',async t=>{
  const calls=[];
  const p=await workspace(t,{offerSearch:async q=>{calls.push(q);return quotes(q);},offerDetail:async()=>null});
  const text='只在1688搜索“木柄玻璃量杯”，不要扩词';
  const goal=await create(p,text);
  const done=await until(p,goal.id,g=>g.stage==='review');
  assert.deepEqual(calls,['木柄玻璃量杯']);
  assert.equal(done.flow.plan.deliberation.mode,'direct');
  assert.ok(done.artifacts.some(a=>a.body.includes('木柄玻璃量杯')));
});

const creative = '仅使用工作空间资料，为夜游书市制作更容易看懂的主图设计简报';
const wayfinding = '以辨认摊位方位为主，明确入口和出口';
const readability = '以远距离认字为主，优先放大场次与时间';
const creativeCases = [
  {record:'读图回访 R41：能区分所有字形，但多数读者找不到入口，需工作人员指路。',direction:'map',purpose:wayfinding},
  {record:'读图回访 T86：都能顺利找到入口，但站在过道时看不清场次与时间的字形。',direction:'type',purpose:readability}
];

async function addDocument(p,title,body) {
  return p.knowledge.saveDocument(null,{title,body,baseId:'kb-default',source:'工作人员现场回访',
    enabled:true,confirmed:true,size:640,overlap:80});
}

for(const fixture of [...creativeCases,{...creativeCases[0],withdraw:true}]){
  const label=fixture.withdraw?'withdrawal of the observed source invalidates a real design draft in flight':
    'the same creative brief uses observed evidence to direct its actual design skill: '+fixture.direction;
  test(label,async t=>{
    const calls=[],inputs=[];
    let selectRequest,source;
    const p=await workspace(t,{
      modelCall:async(_model,messages)=>{
        if(messages.length===1)return reply('模型可用');
        const request=JSON.parse(messages[1].content);
        if(request.availableCapabilities){
          calls.push('plan');
          const proposal=basicFlow({text:creative});
          const target=proposal.nodes.find(n=>n.capability==='copy.image_brief');
          return reply({...proposal,deliberation:{mode:'open',objective:'让书市读者能快速读懂活动主图',
            constraints:['仅使用工作空间资料','交付设计简报'],unknowns:['阅读困难究竟来自方位还是字号'],
            options:[option('map','方位优先','读者可能不清楚活动布局','核对现场问路记录'),
              option('type','字号优先','读者可能看不清关键文字','核对读图距离和误读记录')],
            actions:[action(target,'map',wayfinding,'在图上能找到出入口'),
              action(target,'type',readability,'在规定距离能读出场次和时间')],
            completion:'形成可供编辑排版的主图设计简报。'}});
        }
        if(request.phase==='review_decision'){
          calls.push('review');
          selectRequest=request;
          // The fixture model can only choose a direction using the project's
          // observed evidence. Neither signal is present when it plans.
          const observation=request.observations.find(row=>row.text?.includes('读图回访'));
          if(!observation)return reply({action:'clarify',question:'缺少现场回访，主要是哪片区域？',reason:'没有依据',evidenceIds:[]});
          const direction=observation.text.includes('T86')?'type':'map';
          const chosen=request.availableActions.find(a=>a.directionIds?.includes(direction));
          return reply({action:'proceed',nodeId:chosen.nodeId,directionId:direction,
            reason:'现场回访指明了本次简报应解决的具体问题。',evidenceIds:[observation.id]});
        }
        return reply({conclusion:'本轮已核对工作空间资料。'});
      },
      flowSkillCall:async(id,input)=>{
        calls.push(id);inputs.push(input);
        const result=await executeSkill(id,input);
        if(fixture.withdraw) {
          assert.equal(result.status,'succeeded');
          assert.ok(result.artifacts[0].body.includes(fixture.purpose));
          await p.knowledge.toggle(source.id,{enabled:false,revision:source.revision});
        }
        return result;
      }
    });
    source=await addDocument(p,'夜游书市主图读图回访',fixture.record);
    const goal=await create(p,creative);
    const fact='规格：双面 A4 活动导览';
    await p.action(goal.id,{kind:'inputs',expectedVersion:goal.version,data:{copyBrief:{
      productName:'夜游书市导览',channel:'现场公告栏',audience:'到场读者',facts:[fact],
      source:'会场已签字的导览规格单',confirmed:true
    }}});
    if(fixture.withdraw){
      const discarded=g=>p.runs().find(r=>r.goalId===g.id && r.flowNodeId==='image-brief' && r.status==='discarded');
      const stale=await until(p,goal.id,discarded);
      const attempt=discarded(stale);
      assert.equal(stale.version,goal.version);
      assert.deepEqual(calls,['plan','review','copy.image_brief']);
      assert.ok(!stale.artifacts.some(file=>file.runId===attempt.id));
      assert.notEqual(stale.flow.nodes.find(n=>n.capability==='copy.image_brief').status,'succeeded');
      return;
    }
    const completed=await until(p,goal.id,g=>g.stage==='review');
    assert.deepEqual(calls,['plan','review','copy.image_brief']);
    assert.ok(selectRequest.observations.some(row=>row.text?.includes(fixture.record)));
    assert.equal(inputs[0].decisionAction.purpose,fixture.purpose);
    assert.ok(inputs[0].question.includes(fixture.purpose));
    assert.ok(inputs[0].observations.some(row=>row.body.includes(fixture.record)));
    assert.equal(completed.flow.plan.contract.decision.sources,'workspace');
    assert.equal(completed.flow.plan.deliberation.mode,'open');
    const produced=completed.flow.nodes.find(n=>n.capability==='copy.image_brief');
    assert.equal(produced.status,'succeeded');
    const draft=completed.artifacts.find(file=>produced.artifactIds.includes(file.id));
    assert.ok(draft.body.includes(fixture.purpose));
    assert.ok(!draft.body.includes(fixture.direction==='map'?readability:wayfinding));
    assert.ok(draft.body.includes(fact));
    assert.ok(draft.evidence.includes('会场已签字的导览规格单'));
  });
}

test('evidence revealing an unresolved measurement choice pauses a new diagnostic goal before making a recommendation',async t=>{
  const text='仅使用工作空间资料，帮我分析古琴工作坊迟到率变高的原因，找到改善办法。';
  const question='本轮以进门还是签到作为准点的业务标准？';
  const reviews=[];
  const answer='我们确认以进门时间为准，签到时间仅用于分析现场排队。';
  let observed, analysisRequest;
  const p=await workspace(t,{
    modelCall:async(_model,messages)=>{
      if(messages.length===1)return reply('模型可用');
      const request=JSON.parse(messages[1].content);
      if(request.availableCapabilities){
        const plan=basicFlow({text}), step=plan.nodes.find(n=>n.capability==='analysis.reason');
        return reply({...plan,deliberation:{mode:'open',objective:'查明迟到记录上升的原因',
          constraints:['仅使用工作空间资料'],unknowns:['延误发生在路上还是签到时'],
          options:[option('entry','入口时刻','需要区分真实迟到','调查进门时刻'),
            option('desk','签到时刻','排队可能造成表观迟到','观察排队时长')],
          actions:[action(step,'entry','对照到场和开场时刻','按入场时间核算'),
            action(step,'desk','对照到场和登记时刻','按登记时间核算')],completion:'区分计时定义，再形成改善建议。'}});
      }
      if(request.phase==='review_decision'){
        reviews.push(request);
        observed=request.observations.find(o=>o.text?.includes('两套计时'));
        if(request.clarification?.answer===answer)return reply({action:'proceed',nodeId:'analysis',
          directionId:'entry',reason:'经营者已选定进门时刻。',evidenceIds:[observed.id]});
        return reply({action:'clarify',question,reason:'两套计时会得出相反结论，需确定本轮评价标准。',
          evidenceIds:observed?[observed.id]:[]});
      }
      analysisRequest=request;
      return reply({conclusion:'按进门记录，本次没有出现迟到。'});
    }
  });
  await addDocument(p,'古琴工作坊迟到记录','两套计时：进门记录 15 人全员准时；签到记录则有 7 人晚于开场。当前资料没有指定业务采用哪一套。');
  const g=await create(p,text);
  const waiting=await until(p,g.id,x=>x.flow.status==='awaiting_context'||x.flow.nodes.some(n=>n.status==='needs_input'));
  assert.ok(observed);
  assert.equal(analysisRequest,undefined);
  assert.ok(JSON.stringify(waiting.flow).includes(question));
  const analysis=waiting.flow.nodes.find(n=>n.capability==='analysis.reason');
  assert.notEqual(analysis.status,'succeeded');
  assert.ok(!p.runs().some(r=>r.flowNodeId===analysis.id && r.status==='succeeded'));
  const originalBasis=waiting.flow.nodes.find(n=>n.capability==='evidence.collect');
  await p.action(g.id,{kind:'message',text:answer,expectedVersion:waiting.version});
  const finished=await until(p,g.id,x=>x.stage==='review');
  assert.equal(finished.flow.nodes.find(n=>n.capability==='evidence.collect').runId,originalBasis.runId);
  assert.equal(reviews.length,2);
  assert.deepEqual(reviews[0].observations,reviews[1].observations);
  assert.deepEqual(reviews[1].clarification,{question,answer});
  assert.equal(analysisRequest.decisionAction.purpose,'对照到场和开场时刻');
  assert.ok(finished.artifacts.some(file=>file.body.includes('按进门记录，本次没有出现迟到')));
});
