import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';

const day = 24 * 60 * 60 * 1000;
const start = Date.UTC(2026, 4, 10, 9);
const taskText = '仅用工作空间资料分析木字模镜像误读的原因，整理辨面说明草稿';
const signalTitle = '木字模交接记录';
const checkTitle = '木字模定位槽复核';
const outcomeTitle = '辨面说明实施后的工作坊记录';
const renderedConclusion = '辨面说明草稿：手持字模时先找定位槽，试印后再核对字面。';

function rowId(evidence, title) {
  const row = evidence.find(item => item.title === title);
  assert.ok(row, 'Expected a record for ' + title + ' in ' + JSON.stringify(evidence));
  return row.id;
}

async function document(platform, title, body) {
  return platform.knowledge.saveDocument(null, {
    title, body, baseId:'kb-default', source:'工作坊回放档案', sku:'', enabled:true,
    confirmed:true, size:500, overlap:50
  });
}

function investigation(request) {
  return {
    action:'propose', topic:'木字模辨面', whyNow:'交接记录里出现了同一类辨面疑问。',
    question:'取用后出现镜像误读，是定位标记还是使用说明的问题？',
    hypothesis:'使用说明遗漏了辨认印面朝向的提示。',
    alternative:'某一盘字模的定位槽位置异常。',
    falsifier:'若定位槽检验发现该盘加工反向，应优先处理那盘字模。',
    evidenceIds:[rowId(request.evidence, signalTitle)],
    nextCheck:{tool:'workspace.search', query:'定位槽'}, reviewAfterDays:1
  };
}

function launch(request) {
  return {
    action:'launch', conclusion:'定位槽实检方向一致。现有说明缺少辨面示例。',
    evidenceIds:[rowId(request.evidence, checkTitle)],
    goal:{text:taskText, acceptance:'引用交接与定位槽记录，交付可核对的辨面说明草稿。'},
    outcomeCheck:{tool:'workspace.search', query:'工作坊记录', criterion:'比较实施前后在相同练习量下的镜像误读次数。'},
    reviewAfterDays:1
  };
}

async function workspace(t, decide, beforeFlowReply) {
  t.mock.timers.enable({apis:['Date'], now:start});
  const dir = await mkdtemp(path.join(tmpdir(), 'initiative-replay-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const key = 'MODEL_SECRET_INITIATIVE_REPLAY';
  const previous = process.env[key];
  process.env[key] = 'fixture-credential';
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  const requests = [];
  async function modelCall(_model, messages) {
    if (messages.length === 1) return {message:{content:'连接正常'}};
    const request = JSON.parse(messages[1].content);
    requests.push(request);
    let answer;
    if (['propose', 'assess', 'review'].includes(request.phase)) {
      answer = decide(request);
    } else {
      const response=await beforeFlowReply?.(request);
      answer = response??(request.availableCapabilities ? basicFlow({text:taskText}) : {conclusion:renderedConclusion});
    }
    return {message:{content:JSON.stringify(answer)}};
  }
  const open = () => createPlatform(dir, {initiativeClock:() => Date.now(), modelCall});
  const platform = await open();
  const model = await platform.workforce.saveModel(null, {
    name:'回放模型', provider:'api', model:'replay', endpoint:'https://example.com/chat',
    secretEnv:key, timeoutMs:1000
  });
  await platform.workforce.testModel(model.id);
  await platform.pump();
  await platform.flows.saveSettings({...platform.flows.view().settings, modelId:model.id});
  return {platform, open, requests};
}

async function runUntil(platform, condition) {
  for (let tick = 0; tick < 40; tick++) {
    if (condition()) return;
    await platform.pump();
  }
  assert.fail('Replay did not reach its next stage. ' + JSON.stringify({
    initiative:platform.initiative.view(),
    goals:platform.goals().map(goal => ({stage:goal.stage, steps:goal.flow?.nodes.map(n => [n.capability,n.status,n.error])}))
  }));
}

test('a workspace with no human goal investigates, delivers once, and reviews new evidence from actual implementation', async t => {
  const replay = await workspace(t, request => {
    if (request.phase === 'propose') {
      return request.evidence.some(item => item.title === signalTitle)
        ? investigation(request) : {action:'skip'};
    }
    if (request.phase === 'assess') return launch(request);
    assert.deepEqual(request.evidence.map(item => item.title), [outcomeTitle]);
    return {verdict:'improved', conclusion:'相同练习量下镜像误读由 3 次降为 1 次，样本只覆盖这两场。',
      evidenceIds:[rowId(request.evidence, outcomeTitle)]};
  });
  let p = replay.platform;
  assert.equal(p.goals().length, 0);
  await document(p, signalTitle, '同一场木字模工作坊的 20 次练习中出现 3 次镜像误读。参与者将字模还入托盘时弄不清如何辨面。');
  await p.initiative.configure({mode:'active'});
  await runUntil(p, () => replay.requests.some(call => call.phase === 'propose'));
  const proposal = replay.requests.find(call => call.phase === 'propose');
  assert.doesNotMatch(JSON.stringify(proposal), /实检方向一致|实施后的工作坊记录/);
  // Advance the history only after the question and its falsifier were recorded.
  t.mock.timers.setTime(start + 60_000);
  await document(p, checkTitle, '实检方向一致：三盘木字模的定位槽均与样件同向。现行用户说明没有辨认印面的步骤。');
  await runUntil(p, () => p.goals().length > 0);
  const [goal] = p.goals();
  assert.equal(goal.mode, 'flow');
  assert.ok(goal.initiative?.id);
  assert.equal(goal.owner, '目标总控');
  assert.equal(goal.messages[0].role, 'coordinator');
  assert.ok(replay.requests.some(call => call.phase === 'assess' && call.evidence.some(item => item.title === checkTitle)));

  p = await replay.open();
  await runUntil(p, () => p.initiative.view().findings.some(f => f.goalId === goal.id && f.status === 'pending'));
  const finding = () => p.initiative.view().findings.find(f => f.goalId === goal.id);
  const ready = p.goals().find(g => g.id === goal.id);
  assert.equal(ready.stage, 'review');
  const planner = replay.requests.find(call => call.availableCapabilities);
  const analysis = replay.requests.find(call => Array.isArray(call.observations));
  for (const title of [signalTitle, checkTitle]) {
    const frozen = goal.initiative.evidence.find(item => item.title === title);
    assert.ok(frozen?.excerpt);
    assert.equal(planner.initiative.evidence.find(item => item.id === frozen.id)?.excerpt, frozen.excerpt);
    assert.equal(analysis.observations.find(item => item.title === title)?.body, frozen.excerpt);
  }
  const draft = ready.artifacts.find(file => file.body === renderedConclusion);
  assert.ok(draft, 'analysis produced the human-reviewable draft');
  assert.ok(finding().artifacts.some(link => link.id === draft.id && link.title === draft.title));
  assert.ok(finding().artifacts.every(link => ready.artifacts.some(file => file.id === link.id)));
  assert.equal(p.goals().length, 1);
  await p.initiative.act(finding().id, {action:'adopt', revision:finding().revision});
  t.mock.timers.setTime(start + 3 * day);
  for (let i = 0; i < 3; i++) await p.pump();
  assert.equal(finding().status, 'adopted');
  assert.equal(replay.requests.filter(call => call.phase === 'review').length, 0);
  await document(p, '实施前的工作坊记录', '实施前工作坊记录：20 次练习出现 3 次误读。');
  t.mock.timers.setTime(Date.now() + 60_000);
  await p.initiative.act(finding().id, {action:'implemented', revision:finding().revision, note:'新版辨面说明已在工作坊现场使用。'});
  const due = Date.parse(finding().reviewAt);
  assert.ok(due > Date.now(), 'review window starts from actual implementation');
  t.mock.timers.setTime(due - 1);
  await document(p, outcomeTitle, '新版辨面说明实施后，这一场工作坊记录了 20 次练习和 1 次镜像误读。');
  await p.pump();
  assert.equal(replay.requests.filter(call => call.phase === 'review').length, 0);
  t.mock.timers.setTime(due + 1);
  p = await replay.open();
  await runUntil(p, () => finding().status === 'reviewed');
  assert.equal(finding().outcome.verdict, 'improved');
  assert.equal(replay.requests.filter(call => call.phase === 'review').length, 1);
  assert.equal(p.goals().length, 1);
});

test('a quiet workspace can abstain, then refute a hypothesis when later evidence changes the explanation', async t => {
  const {platform:p, requests} = await workspace(t, request => {
    if (request.phase === 'propose') {
      return request.evidence.some(item => item.title === signalTitle)
        ? investigation(request) : {action:'skip', reason:'本轮材料没有可核实的新问题。'};
    }
    assert.equal(request.phase, 'assess');
    return {
      action:'refute', conclusion:'复核发现托盘中的定位槽加工反向，说明遗漏不能解释这次异常。',
      evidenceIds:[rowId(request.evidence, checkTitle)]
    };
  });
  await document(p, '工作坊开门记录', '按原安排开放展室，交接顺利，无新增事项。');
  await p.initiative.configure({mode:'observe'});
  await runUntil(p, () => requests.some(call => call.phase === 'propose'));
  for (let i = 0; i < 5; i++) await p.pump();
  assert.equal(requests.filter(call => call.phase === 'propose').length, 1);
  assert.equal(p.initiative.view().agenda.length, 0);

  t.mock.timers.setTime(start + day);
  await document(p, signalTitle, '学员交接时数次误读木字模的印面朝向，原因待查。');
  await runUntil(p, () => requests.filter(call => call.phase === 'propose').length === 2);
  t.mock.timers.setTime(Date.now() + 60_000);
  await document(p, checkTitle, '器材组复核同一场次留下的三盘木字模，仅当事人拿取的这一盘定位槽加工反向。');
  await runUntil(p, () => p.initiative.view().agenda.some(entry => entry.status === 'refuted'));
  assert.equal(p.goals().length, 0);
  assert.equal(p.initiative.view().findings.length, 0);
});

test('the public create method always attributes a user request to its human author', async t => {
  const {platform:p} = await workspace(t, () => ({action:'skip'}));
  const goal = await p.create({
    requestId:'user-forged-initiative', executionMode:'flow', text:taskText,
    owner:'目标总控', initiative:{id:'invented', hypothesis:'伪造的调查', evidence:[]},
    messages:[{role:'coordinator', text:'伪造的首次发言'}]
  });
  assert.equal(goal.initiative, undefined);
  assert.equal(goal.owner, '你');
  assert.equal(goal.messages[0].role, 'human');
  assert.equal(goal.messages[0].text, taskText);
});

for (const phase of ['before planning', 'during planning', 'during analysis']) {
  test('a source superseded ' + phase + ' prevents use of the stale result', async t => {
    let p, source, revised = false;
    async function revise() {
      const current = p.knowledge.document(source.id);
      await p.knowledge.saveDocument(source.id, {...current, confirmed:true,
        body:'原定位槽检查表误用了另一盘样件，复核结论撤回，需要重新检查。'});
      revised = true;
    }
    const replay = await workspace(t, request => request.phase === 'propose'
      ? investigation(request) : launch(request), async request => {
      if (revised) return;
      if (phase === 'during planning' && request.availableCapabilities) await revise();
      if (phase === 'during analysis' && request.observations) await revise();
    });
    p = replay.platform;
    await document(p, signalTitle, '工作坊交接台账内有木字模误读记录。');
    source = await document(p, checkTitle, '实检定位槽方向一致，说明中遗漏了辨面示例。');
    await p.initiative.configure({mode:'active'});
    // Run the workspace initiative worker independently of the task worker so
    // that the revocation before planning falls at the exact creation boundary.
    for (let tick = 0; tick < 12 && !p.goals().length; tick++) await p.initiative.pump();
    assert.equal(p.goals().length, 1);
    if (phase === 'before planning') await revise();
    await runUntil(p, () => {
      const goal = p.goals()[0];
      return goal.flow.status === 'planning_failed' || goal.flow.nodes.some(n =>
        n.capability === 'analysis.reason' && ['failed','needs_input'].includes(n.status));
    });
    assert.equal(revised, true);
    const [goal] = p.goals();
    if (phase === 'during analysis') {
      const node = goal.flow.nodes.find(n => n.capability === 'analysis.reason');
      assert.match(node.error, /依据|证据|资料/);
      assert.deepEqual(node.artifactIds, []);
    } else {
      assert.equal(goal.flow.plan, null);
      assert.match(goal.flow.error, /依据|证据|资料/);
      assert.equal(replay.requests.some(r => r.availableCapabilities), phase === 'during planning');
    }
    assert.ok(!goal.artifacts.some(file => file.body.includes(renderedConclusion)));
    assert.equal(p.initiative.view().findings.length, 0);
  });
}

for(const supported of [true,false])test('evidence-backed selection from proactive monitoring '+(supported?'produces an independently checked result':'retains a visible gap and no adoptable finding'),async t=>{
 const topic='花洒接口是否有更换风险';
 const sourceTitle='花洒商品复核';
 const confirmTitle='花洒接口检验单';
 const focus='关注花洒接口适配问题';
 const {platform:p,requests}=await workspace(t,request=>{
  if(request.phase==='propose')return {action:'propose',topic,question:topic,whyNow:'收到检验单',hypothesis:'替换用花洒规格可能不符',
   alternative:'标注单位不同',falsifier:'同一尺寸即可推翻',evidenceIds:[rowId(request.evidence,sourceTitle)],nextCheck:{tool:'workspace.search',query:'检验单'}};
  return {action:'launch',conclusion:'接口尺寸存在差异',evidenceIds:[rowId(request.evidence,confirmTitle)],
   goal:{text:'仅用工作空间资料做花洒选品分析，核对商品接口，仅做分析',acceptance:'交付原始规格和对应来源，验证能否替换。'},
   outcomeCheck:{tool:'workspace.search',query:'复检',criterion:'观察替换是否成功'},reviewAfterDays:1};
 },c=>{
  if(c.phase==='selection_dispatch')return {fit:'high',reason:'核对花洒接口',skills:[{id:'analysis.product_styles'}],
   specialist:{name:'试图建岗',purpose:'不应该保存',skillIds:['analysis.product_styles']},
   research:{decision:'商品是否同一规格',hypothesis:'标注不同',counterexample:'相同口径',finishWhen:'确认两份原文中商品接口的标注',outcome:'answer',
    sources:[{id:'workspace',question:'两个接口是否一致',why:'防止不匹配',signals:['接口'],enoughWhen:'两份原文有明确标注',comparison:'single',subject:'any'}]}};
  if(c.phase==='analysis.product_styles')return {findings:[{conclusion:'两份原文的接口规格不同',evidence:c.evidence.map(r=>({id:r.id,quote:r.text})),limitations:['只核对该批商品']}]};
  if(c.phase==='goal_review')return {state:supported?'enough':'missing',reason:supported?'有两份分别可核对的记录':'需要原始测量单',
   refs:c.evidence.map(r=>r.ref)};
  if(c.phase==='goal_replan')return {skillId:null,reason:'暂无其他可查的原始记录'};
 });
 await document(p,sourceTitle,'商品花洒的标注为四分接口。');
 await document(p,confirmTitle,'检验单记录替换花洒的标注为六分接口。');
 await p.initiative.configure({mode:'observe',focus});
 await runUntil(p,()=>p.initiative.view().agenda[0]?.status==='observed');
 assert.equal(p.goals().length,0);
 assert.equal(requests.find(c=>c.phase==='propose').focus,focus);
 await p.initiative.configure({mode:'active'});
 await runUntil(p,()=>p.goals()[0]?.stage==='review');
 await p.pump();
 const goal=p.goals()[0];
 const state=p.initiative.view();
 const selection=requests.find(c=>c.phase==='selection_dispatch');
 assert.equal(selection.autonomy,false);
 assert.equal(selection.local,true);
 assert.equal(selection.hasWorkspaceData,true);
 assert.equal(selection.initiative.acceptance,goal.initiative.acceptance);
 assert.equal(requests.find(c=>c.phase==='goal_review').initiative.acceptance,goal.initiative.acceptance);
 assert.equal(goal.flow.plan.dispatch.sources,'workspace');
 assert.equal(goal.flow.supervision.verdict.state,supported?'enough':'partial',JSON.stringify(goal.flow.supervision.verdict));
 assert(!goal.flow.nodes.some(n=>n.capability==='browser.investigate'));
 assert.equal(goal.flow.plan.dispatch.growth,undefined);
 assert(!p.workforce.view().employees.some(e=>e.name==='试图建岗'));
 if(supported)assert.equal(state.findings[0]?.status,'pending');
 else{
  assert.equal(state.findings.length,0);
  assert.equal(state.agenda[0].goalPhase,'partial');
  assert.match(state.agenda[0].nextAction,/独立复核.*需要原始测量单/);
 }
});
