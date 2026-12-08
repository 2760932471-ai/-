import assert from 'node:assert/strict';
import test from 'node:test';
import {assessInvestigation, proposeInvestigation, reviewOutcome} from '../src/initiative/reasoning.js';

const initial = {id:'source-before',title:'日常纪要',at:'2026-08-01T09:00:00Z',excerpt:'轨道安装后的回访分为两种情况。'};
const checked = {id:'source-check',title:'工作记录',at:'2026-08-09T16:00:00Z',excerpt:'三次反馈均涉及说明书 B 版，A 版未出现相同缺项。'};
function session(output, extra={}) {
  return {model:{id:'supervisor',secretEnv:'not-for-the-request'}, evidence:[checked], ...extra,
    modelCall:async(_model,messages,tools)=>{
      assert.deepEqual(tools,[]);
      assert.ok(!JSON.stringify(messages).includes('not-for-the-request'));
      const response = typeof output === 'function' ? output(JSON.parse(messages[1].content)) : output;
      return {message:{content:JSON.stringify(response)}};
    }};
}
const proposal = {
  action:'propose', topic:'维护工序',whyNow:'两份工作记录给出的解释不同。',question:'是否遗漏了维护说明？',
  hypothesis:'产品需要补一段维护说明。',alternative:'只有一个版本漏印。',falsifier:'不同版本的记录显示仅 B 版漏印。',
  evidenceIds:[initial.id], nextCheck:{tool:'workspace.search',query:'维护 版本'}
};
const recommendation = {
  action:'launch',conclusion:'修改 B 版中的维护步骤。', evidenceIds:[checked.id],
  goal:{text:'准备 B 版说明的修订稿',acceptance:'标明缺失工序和原页位置'},
  outcomeCheck:{tool:'workspace.search',query:'说明修订后回访',criterion:'同款同版本相同工序的咨询比例'},
  reviewAfterDays:3
};

test('open investigations support abstention and can only name checks and receipts in the supplied workspace',async()=>{
  assert.equal(await proposeInvestigation(session({action:'skip'})),null);
  assert.equal((await proposeInvestigation(session(proposal,{evidence:[initial]}))).alternative,proposal.alternative);
  await assert.rejects(proposeInvestigation(session(proposal)),/真实资料/);
  const opts={evidence:[initial]};
  await assert.rejects(proposeInvestigation(session({...proposal,nextCheck:{tool:'external.write',query:'publish'}},opts)),/不可用/);
  await assert.rejects(proposeInvestigation(session({...proposal,nextCheck:{tool:'workspace.read',query:'unknown-record'}},opts)),/可读资料/);
});

test('a verified decision requires fresh check receipts, can refute the original idea, and can close on a missed search',async()=>{
  const opts = {investigation:{...proposal,initialEvidenceIds:[initial.id],evidence:[initial]},evidence:[checked]};
  const outcome = await assessInvestigation(session(context=>{
    assert.equal(context.phase,'assess');
    assert.equal(context.investigation.startingEvidence[0].id,initial.id);
    assert.equal(context.evidence[0].id,checked.id);
    return recommendation;
  },opts));
  assert.equal(outcome.goal.text,recommendation.goal.text);
  await assert.rejects(assessInvestigation(session({...recommendation,evidenceIds:[initial.id]},opts)),/真实资料/);
  const refuted={action:'refute',conclusion:'缺项只出现在 B 版',evidenceIds:[checked.id]};
  assert.equal((await assessInvestigation(session(refuted,opts))).action,'refute');
  const noEvidence={action:'close',conclusion:'目前没有可核实的线索。',evidenceIds:[]};
  assert.deepEqual(await assessInvestigation(session(noEvidence,{evidence:[]})),noEvidence);
});

test('a connector-only workspace can investigate a conjecture but cannot cite the tool catalogue as a finding',async()=>{
  const tool={id:'connector:catalogue/v1:publications',description:'读取近期出版记录'};
  const opts={evidence:[],tools:[tool]};
  const idea={...proposal,evidenceIds:[],nextCheck:{tool:tool.id,query:'{}'}};
  assert.deepEqual((await proposeInvestigation(session(idea,opts))).evidenceIds,[]);
  await assert.rejects(proposeInvestigation(session(idea,{...opts,tools:[]})),/不可用/);
  const catalogue={id:'catalog-only',kind:'connector_catalog',excerpt:tool.description};
  await assert.rejects(assessInvestigation(session({...recommendation,evidenceIds:[catalogue.id]},{...opts,evidence:[catalogue]})),/真实资料/);
});

test('an adopted idea is not evidence of a post-implementation outcome',async()=>{
  const finding = {adoptedAt:'2026-08-03T00:00:00Z',implementedAt:'2026-08-10T00:00:00Z'};
  const output = {verdict:'improved',conclusion:'实施后相同口径回访反馈减少。',evidenceIds:[checked.id]};
  await assert.rejects(reviewOutcome(session(output,{finding})),/实施后/);
  assert.equal((await reviewOutcome(session({...output,verdict:'inconclusive'},{finding}))).verdict,'inconclusive');
  assert.deepEqual(await reviewOutcome(session(output,{finding,evidence:[{...checked,at:'2026-08-14T10:30:00Z'}]})),output);
  const followup={...checked,id:'post-implementation',at:'2026-08-14T10:30:00Z'};
  await reviewOutcome(session(context=>{
    assert.equal(context.investigation.verifiedEvidence[0].excerpt,checked.excerpt);
    return {...output,evidenceIds:[followup.id]};
  },{finding,evidence:[followup],investigation:{initialEvidenceIds:[initial.id],evidence:[initial,checked]}}));
});

test('future exploration sees human decisions separately from measured results and an unchanged connector payload cannot prove an effect',async()=>{
  const adoptedAt='2026-08-15T00:00:00Z';
  const findings=[{id:'f2',title:'另一份说明',status:'adopted',adoptedAt},
    {id:'f1',title:'修订说明',status:'reviewed',adoptedAt,implementedAt:adoptedAt,outcome:{verdict:'worse'}}];
  assert.equal(await proposeInvestigation(session(context=>{
    assert.equal(context.priorDecisions[0].humanDecision,'adopted');
    assert.equal(context.priorDecisions[0].measuredOutcome,null);
    assert.equal(context.priorDecisions[1].humanDecision,'adopted');
    assert.equal(context.priorDecisions[1].measuredOutcome.verdict,'worse');
    return {action:'skip'};
  },{findings})),null);
  const original={...checked,kind:'connector'};
  const review=await reviewOutcome(session(()=>assert.fail('a cached result is insufficient'),{
    investigation:{evidence:[original]},finding:{implementedAt:adoptedAt},
    evidence:[{...original,at:'2026-08-16T00:00:00Z'}]
  }));
  assert.deepEqual(review.evidenceIds,[]);
  assert.equal(review.verdict,'inconclusive');
});
