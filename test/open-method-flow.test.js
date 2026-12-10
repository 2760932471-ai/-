import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';

const community = {
  goal: '仅使用工作空间资料，提高社区活动参与率，主题你来定。',
  first: '签到簿', alternative: '门岗记录', decision: '确定实际到场障碍',
  question: '有什么证据能定位到场障碍？', evidence: 'GATE-174 路口封闭使已报名的居民晚到。'
};
const seasonal = {
  goal: '仅使用工作空间资料，帮我找一些适合这个季节卖的产品，卖什么我也没想好。',
  first: '试销台账', alternative: '零售回访', decision: '判断值得小批试销的产品',
  question: '有什么可复核的本季需求记录？', evidence: 'WIN-208 试销台账记录保温便当袋有复购。'
};

const reply = value => ({message: {content: JSON.stringify(value)}});
function operation(fixture, query) {
  return {id:'probe', capability:'evidence.collect', objective:fixture.question, query, satisfies:['criterion']};
}

// Freeze the first method in both community replays. Only a failure observed at runtime
// can trigger a revised search. Network services and model inference are test boundaries.
async function workspace(t, fixture, compose, adapters = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'open-method-flow-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const phases = [], queries = [], externalCalls = [];
  const modelCall = async (_model, messages) => {
    if (messages.length === 1) return reply('模型可用');
    const request = JSON.parse(messages.at(-1).content);
    if (request.phase) phases.push(request.phase);
    if (request.phase === 'compose_method') {
      if (compose) return reply(compose(request));
      const previous=request.candidateMethods?.find(row=>row.id.startsWith('method-'));
      return reply({
        name:fixture.decision, sourceIds:previous?[previous.id]:[],
        criteria:[{id:'criterion', question:fixture.question,
          test:'在已授权的原始记录中找到这一决定的依据', source:previous?.id || 'hypothesis'}],
        operations:[operation(fixture, fixture.first)]
      });
    }
    if (request.phase === 'revise_method') return reply({
      feedbackId:request.feedback.id ?? request.feedback.feedbackId,
      evidenceIds:request.feedback.evidenceIds, reason:'首轮没有匹配记录，查另一类原始记录。',
      edits:[{kind:'replaceOperation',id:'probe',operation:operation(fixture,fixture.alternative)}]
    });
    if (request.phase === 'exploration_synthesis') {
      const record=request.observations.find(row=>row.text.includes(fixture.evidence));
      return reply({recommendations:[
        ...(record?[{text:fixture.evidence,citations:[record.id]}]:[]),
        {text:'虚构测量值 91873',citations:['invented-receipt']}
      ]});
    }
    if (request.availableCapabilities) {
      const plan=basicFlow({text:fixture.goal});
      return reply(fixture.omitExplorationFlag?plan:{...plan, exploreMethods:true});
    }
    if (fixture.omitExplorationFlag && Array.isArray(request.observations) && Array.isArray(request.knowledge)) {
      assert.deepEqual(request.observations,[]);
      assert.deepEqual(request.knowledge,[]);
      phases.push('analysis_without_evidence');
      return reply({conclusion:'现有资料不足以判断。'});
    }
    if (request.candidates) return reply({reviews:request.candidates.map(row=>({
      id:row.id,status:'needs_probe',quote:row.excerpt,reason:'需要实际资料才能判断。'
    }))});
    return reply({});
  };
  const options = {modelCall};
  for (const name of ['searchCall','skillIndexRead','webPageRead','offerSearch']) {
    options[name] = async () => { externalCalls.push(name); throw Error('Workspace-only: unexpected '+name); };
  }
  const reopen = async () => {
    const platform = await createPlatform(directory, {...options,...adapters});
    const search = platform.knowledge.search;
    platform.knowledge.search = async input => {
      const result = await search(input);
      queries.push({query:result.query,hits:result.hits.map(hit=>hit.documentId)});
      return result;
    };
    return platform;
  };
  const platform = await reopen();
  const secretEnv = 'MODEL_SECRET_OPEN_METHOD_FLOW';
  const oldSecret = process.env[secretEnv];
  process.env[secretEnv] = 'replay';
  t.after(() => {
    if (oldSecret === undefined) delete process.env[secretEnv];
    else process.env[secretEnv] = oldSecret;
  });
  const model = await platform.workforce.saveModel(null,{name:'测试模型',provider:'api',model:'replay',
    endpoint:'https://example.com/chat',secretEnv,timeoutMs:2000});
  await platform.workforce.testModel(model.id);
  await platform.pump();
  await platform.flows.saveSettings({...platform.flows.view().settings,modelId:model.id});
  return {platform,directory,reopen,queries,phases,externalCalls};
}

async function pumpUntil(platform, id, predicate) {
  for (let i=0;i<40;i++) {
    const goal=platform.goals().find(row=>row.id===id);
    if (predicate(goal)) return goal;
    await platform.pump();
  }
  const {flow,stage}=platform.goals().find(row=>row.id===id);
  const session=flow.exploration;
  assert.fail(JSON.stringify({stage,status:flow.status,error:flow.error,
    phase:session?.phase,trials:session?.trials.map(trial=>[trial.nodeId,trial.status,trial.feedback?.kind]),
    nodes:flow.nodes.map(node=>[node.id,node.status,node.error])}));
}

for (const {fixture,firstPresent,restart} of [
  {fixture:community,firstPresent:true},
  {fixture:community,firstPresent:false,restart:true},
  {fixture:seasonal,firstPresent:true}
]) {
  const title=firstPresent?'uses an observed primary source':'changes the actual search after an empty receipt and resumes from disk';
  test(fixture.decision+' '+title, async t=>{
    const replay=await workspace(t,fixture);
    let {platform}=replay;
    const document=await platform.knowledge.saveDocument(null,{
      title:firstPresent?fixture.first:fixture.alternative,body:fixture.evidence,
      baseId:'kb-default',source:'试验原始台账',enabled:true,confirmed:true,size:500,overlap:40
    });
    const {id}=await platform.create({executionMode:'flow',text:fixture.goal,requestId:randomUUID()});
    if (restart) {
      const partial=await pumpUntil(platform,id,g=>g.flow.exploration?.trials.length>0);
      const firstRun=partial.flow.exploration.trials[0].runId;
      assert.ok(firstRun);
      await platform.close();
      platform=await replay.reopen();
      assert.equal(platform.goals().find(g=>g.id===id).flow.exploration.trials[0].runId,firstRun);
    }
    const delivered=await pumpUntil(platform,id,g=>g.stage==='review');
    const primary=replay.queries.filter(row=>row.query===fixture.first);
    const alternate=replay.queries.filter(row=>row.query===fixture.alternative);
    assert.equal(primary.length,1,'primary query executes once even after restart');
    assert.deepEqual(primary[0].hits,firstPresent?[document.id]:[]);
    assert.equal(alternate.length,firstPresent?0:1);
    if (!firstPresent) {
      assert.deepEqual(alternate[0].hits,[document.id]);
      assert.ok(replay.phases.includes('revise_method'));
      assert.ok(delivered.flow.exploration.revisions.length);
    }
    assert.equal(replay.phases.filter(phase=>phase==='compose_method').length,1);
    assert.deepEqual(replay.externalCalls,[]);
    const analysis=delivered.flow.nodes.find(node=>node.capability==='analysis.reason');
    const body=delivered.artifacts.filter(file=>analysis.artifactIds.includes(file.id)).map(file=>file.body).join('\n');
    assert.ok(body.includes(fixture.evidence),'report uses a confirmed observation');
    assert.doesNotMatch(body,/虚构测量值|91873/);
    await acceptRequiredArtifacts(platform,delivered);
    const store=JSON.parse(await readFile(path.join(replay.directory,'platform.json'),'utf8'));
    const outcomes=store.methodOutcomes.filter(row=>row.goalId===id);
    assert.ok(outcomes.some(row=>row.kind==='trial'));
    assert.ok(outcomes.some(row=>row.kind==='delivery' && row.status==='accepted'));
    assert.ok(!outcomes.some(row=>row.kind==='effect'),'human acceptance alone cannot establish a business effect');
    if (fixture===seasonal) {
      const prior=store.methodDefinitions.find(row=>row.goalId===id);
      const next=await platform.create({executionMode:'flow',text:fixture.goal,requestId:randomUUID()});
      const repeated=await pumpUntil(platform,next.id,g=>g.stage==='review');
      const oldMethod=repeated.flow.exploration.candidates.find(row=>row.id===prior.methodId);
      assert.equal(oldMethod?.outcomes.delivery,'accepted');
      assert.ok(repeated.flow.exploration.method.sourceIds.includes(prior.methodId));
      assert.ok(repeated.flow.exploration.observations.every(row=>row.goalId===next.id));
    }
  });
}

test('exhausted workspace sources yield an honest partial report without waiting for a reply', async t=>{
  const {platform,externalCalls}=await workspace(t,community);
  const goal=await platform.create({executionMode:'flow',text:community.goal,requestId:randomUUID()});
  const done=await pumpUntil(platform,goal.id,g=>g.stage==='review');
  const session=done.flow.exploration;
  assert.ok(session.trials.length>=2,'both authorized source queries were attempted');
  assert.equal(session.observations.length,0);
  assert.ok(session.gaps.length);
  assert.ok(session.usedCalls<=session.limits.maxCalls);
  assert.deepEqual(externalCalls,[]);
  const analysis=done.flow.nodes.find(n=>n.capability==='analysis.reason');
  const report=done.artifacts.find(a=>analysis.artifactIds.includes(a.id));
  assert.ok(report.partial);
  assert.match(report.body,/不足|尚未|仍待|待验证/);
  assert.doesNotMatch(report.body,/GATE-174|虚构测量值/);
});

test('an open goal investigates after an empty ordinary analysis when the planner omitted exploration',async t=>{
  const fixture={
    goal:'仅使用工作空间资料，怎样改善午间参观体验？',omitExplorationFlag:true,
    first:'ENTRYLOG',decision:'判断现场入场瓶颈',
    question:'入场记录中有什么可复核的时间分布？',
    evidence:'ENTRYLOG: the longest wait was at the east door.'
  };
  const {platform,phases,queries,externalCalls}=await workspace(t,fixture);
  const document=await platform.knowledge.saveDocument(null,{
    title:'ENTRYLOG',body:fixture.evidence,source:'Walk-in ledger',baseId:'kb-default',
    enabled:true,confirmed:true,size:500,overlap:40
  });
  const {id}=await platform.create({executionMode:'flow',text:fixture.goal,requestId:randomUUID()});
  const done=await pumpUntil(platform,id,g=>g.stage==='review');
  assert.equal(done.flow.plan.exploreMethods,undefined);
  assert.ok(phases.indexOf('analysis_without_evidence')>=0);
  assert.ok(phases.indexOf('compose_method')>phases.indexOf('analysis_without_evidence'));
  assert.ok(queries.some(row=>row.query===fixture.first && row.hits.includes(document.id)));
  assert.ok(done.flow.exploration.observations.some(row=>row.text.includes(fixture.evidence)));
  const analysis=done.flow.nodes.find(n=>n.capability==='analysis.reason');
  assert.ok(done.artifacts.some(file=>analysis.artifactIds.includes(file.id) && file.body.includes(fixture.evidence)));
  assert.deepEqual(externalCalls,[]);
});

test('a missing calculation is built, runs on observed fields, and is reused on fresh evidence after restart',async t=>{
  const fixture={
    goal:'仅使用工作空间资料，为导览展签选一种篇幅检查办法，方案你来定。',
    first:'导览展签',question:'所取展签原文字数是否适合现场展示？',decision:'根据展签原文选检查办法'
  };
  const recipe={
    alias:'calc_passage_length',name:'核算摘录区间的长度',inputs:['begin','end'],
    expression:{op:'subtract',args:[{input:'end'},{input:'begin'}]},
    examples:[{inputs:{begin:2,end:7},expected:5},{inputs:{begin:8,end:19},expected:11}]
  };
  const selected=[];
  const replay=await workspace(t,fixture,request=>{
    const stored=request.tools.find(row=>row.id.startsWith('derived_') && row.name===recipe.name);
    selected.push(stored?.id ?? null);
    const field=name=>({factType:'evidence',field:name,fromNode:'probe'});
    return {
      name:fixture.decision,
      criteria:[{id:'criterion',question:fixture.question,test:'检查有出处的摘录位置并计算字数。',source:'hypothesis'}],
      operations:[
        operation(fixture,fixture.first),
        {id:'size',capability:stored?.id || recipe.alias,objective:'使用实际摘录起止位置算出字符数',
          satisfies:['criterion'],dependsOn:['probe'],inputBindings:{begin:field('start'),end:field('end')}}
      ],
      ...(stored?{}:{recipes:[recipe]})
    };
  });
  let platform=replay.platform;
  let doc;
  const texts=['春山听雨。','春山听雨，沿溪行至观景亭。'];
  for (const body of texts) {
    if (doc) {
      await platform.close();
      platform=await replay.reopen();
    }
    doc=await platform.knowledge.saveDocument(doc?.id || null,{
      revision:doc?.revision,title:fixture.first,body,baseId:'kb-default',
      source:'展签定稿',enabled:true,confirmed:true,size:500,overlap:40
    });
    const goal=await platform.create({executionMode:'flow',text:fixture.goal,requestId:randomUUID()});
    const done=await pumpUntil(platform,goal.id,row=>row.stage==='review');
    const trial=done.flow.exploration.trials.find(row=>row.nodeId==='size');
    assert.equal(trial?.status,'succeeded',JSON.stringify(done.flow.exploration.gaps));
    assert.ok(trial.capability.startsWith('derived_'));
    const result=done.flow.exploration.observations.find(row=>row.runId===trial.runId);
    assert.ok(result,'computed evidence is still current when handed to delivery');
    assert.equal(result.fields.value,body.length);
    assert.equal(result.goalId,goal.id);
    const state=JSON.parse(await readFile(path.join(replay.directory,'platform.json'),'utf8'));
    assert.deepEqual(state.derivedMethods.map(row=>row.definition.id),[trial.capability]);
    if (selected.length===2) assert.equal(selected[1],trial.capability,'second goal reused the registered definition');
  }
  assert.equal(selected[0],null,'first goal had to build the capability');
});

test('reviewed offer receipts feed the required sourcing node without a second supplier search',async t=>{
  const fixture={goal:'在1688选冬季杯子',decision:'选择能提供两份可复核供货报价的方向'};
  const query='带柄保温马克杯';
  const offers=['701','702'].map((sku,i)=>({
    sku,title:query+' '+(i+1)+'号',price:16+i,url:'https://detail.1688.com/offer/'+sku+'.html'
  }));
  const calls=[];
  const {platform}=await workspace(t,fixture,()=>({
    name:fixture.decision,
    criteria:[{id:'supply',question:'桌面保温方向有没有可比较的供货报价？',
      test:'从供货页面核查两个不同 SKU 的报价。',source:'hypothesis'}],
    operations:[{id:'test-supply',capability:'sourcing.1688',objective:'核对桌面保温方向的供应',
      query,satisfies:['supply']}]
  }),{
    offerSearch:async term=>{calls.push(term);return term===query?offers:[];},
    offerDetail:async()=>null
  });
  const goal=await platform.create({executionMode:'flow',text:fixture.goal,requestId:randomUUID()});
  const done=await pumpUntil(platform,goal.id,g=>g.flow.nodes.some(n=>n.capability==='sourcing.1688'&&n.status==='succeeded'));
  const session=done.flow.exploration;
  const trial=session.trials.find(row=>row.nodeId==='test-supply');
  assert.equal(trial.feedback.kind,'supported');
  const pick=done.flow.nodes.find(n=>n.capability==='sourcing.1688');
  assert.deepEqual(pick.offers.map(row=>row.sku).sort(),['701','702']);
  assert.deepEqual(calls,[query],'the supplier saw one narrowed, pilot-scoped search');
});
