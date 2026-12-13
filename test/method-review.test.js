import test from 'node:test';
import assert from 'node:assert/strict';
import {checkTrial, reviewTrial, proposeRevision, validateRevision} from '../src/taskflows/method-review.js';
import {createExploration, claimCommand, reserveCall, commitCommand, recoverCommand, applyRevision} from '../src/taskflows/method-state.js';
import {choosePilot, probeKey} from '../src/taskflows/pilot-scheduler.js';

const rule = {factType:'offer',metric:'arrival',operator:'lte',value:'2026-12-20',rowKey:{id:'A'},refuteOperationIds:['cost-A']};
const criterion = {id:'window',source:'user',rule};
const probe = {id:'get-A',capability:'vendor',satisfies:['window']};
const cost = {id:'cost-A',capability:'compute',dependsOn:['get-A'],satisfies:['window']};
const independent = {id:'find-B',capability:'web.search',query:'B',objective:'核对备选货源',satisfies:['alternatives']};
const method = {name:'试销核查',criteria:[criterion,{id:'alternatives',source:'hypothesis',question:'备选货源是否可行',test:'查核备选的起订量'}],operations:[probe,cost,independent]};
const sessionWithPlan = () => ({...createExploration(1),phase:'piloting',methodRevision:1,
  method,compiled:{criteria:method.criteria,operations:method.operations}});
function observed(arrival, id = 'A', runId = 'r1') {
  return {factType:'offer',id:'obs-'+runId,nodeId:probe.id,runId,goalId:'g',goalVersion:1,rowKey:{id},fields:{arrival}};
}
const checked = (rows, previousObservations = []) => checkTrial({node:probe,result:{status:'succeeded'},
  observations:rows,previousObservations,runId:'r1',method});
const encoded = value => ({message:{content:JSON.stringify(value)}});

test('actual receipt changes the executable next branch and only rules for matching subjects can close it',()=>{
  const onTime = checked([observed('2026-12-12')]);
  const late = checked([observed('2026-12-22')]);
  const wrong = checked([observed('2026-12-22','B')]);
  assert.equal(onTime.kind,'supported');
  assert.deepEqual(late.closedOperationIds,['cost-A']);
  assert.deepEqual(wrong.closedOperationIds,[]);
  const next = feedback => choosePilot({...sessionWithPlan(),trials:[{feedback}]},[cost,independent]);
  assert.equal(next(onTime).id,'cost-A');
  assert.equal(next(late).id,'find-B');
  const conflict = checked([observed('2026-12-22')],[observed('2026-12-12','A','r0')]);
  assert.equal(conflict.kind,'incompatible_data');
  assert.equal(checked([observed('2026-13-99')]).kind,'incompatible_data');
  const weekly = observed('2026-12-23'), monthly = observed('2026-12-23','A','r0');
  weekly.fields.period = 'week'; monthly.fields.period = 'month';
  assert.equal(checked([weekly],[monthly]).kind,'incompatible_data');
});

test('search-only hits stay unverified even with an unrelated or queued page read',()=>{
  const observations=[{id:'lead',runId:'r1',factType:'web.lead',fields:{snippet:'一条尚未核实的排名'},url:'https://example.org/list'}];
  for(const source of ['different-search',independent.id]){
    const read={id:'read',capability:'web.read',inputBindings:{url:{fromNode:source}}};
    const feedback=checkTrial({node:independent,method:{...method,operations:[independent,read]},
      observations,result:{status:'succeeded'},runId:'r1'});
    assert.equal(feedback.kind,'method_gap');
    assert.equal(feedback.requiresRevision,source!==independent.id);
    assert.match(feedback.reason,/核对原文/);
  }
});

test('reprinted leads trigger a source check; arbitrary source IDs cannot authorize a revision', async () => {
  const leads = ['one','two'].map(id => ({id,runId:'r1',factType:'web.lead',fields:{originalUrl:'https://example.org/original'},url:'https://example.org/'+id}));
  const ctx = {node:independent,method,observations:leads,result:{status:'succeeded'},runId:'r1'};
  const feedback = checkTrial(ctx);
  assert.equal(feedback.kind,'method_gap');
  const revised = {...independent,query:'独立原文'};
  const parsed = {feedbackId:feedback.feedbackId,reason:'查找独立来源',evidenceIds:['one'],edits:[{kind:'replaceOperation',id:'find-B',operation:revised}]};
  const args = {method,feedback,observations:leads,model:{},goal:{text:'公开核查'}};
  const propose = value => proposeRevision({...args,modelCall:async()=>encoded(value)});
  assert.equal(await propose({...parsed,evidenceIds:['forged']}),null);
  assert.equal(await propose({...parsed,edits:[{kind:'replaceCriterion',id:'window',criterion:{id:'window'}}]}),null);
  const proposal = await propose(parsed);
  assert.ok(proposal);
  const session = sessionWithPlan();
  const compiled = {criteria:method.criteria,operations:proposal.method.operations};
  const revision = validateRevision({session,proposal,compiled,feedback});
  assert.deepEqual(revision.changedNodeIds,['find-B']);
  assert.equal(validateRevision({session,proposal,compiled:{...compiled,operations:[probe,cost]},feedback}),null);
  assert.equal(applyRevision(session,revision),true);
  assert.equal(session.method.operations.at(-1).query,'独立原文');
  assert.equal(applyRevision(session,revision),false);
});

test('a partial recompile invalidates descendants, preserves independent receipts, and never accepts stale completion',()=>{
  const session = sessionWithPlan();
  const old = claimCommand(session,{kind:'probe',nodeId:'get-A',readOnly:true});
  assert.equal(claimCommand(session,{kind:'probe',readOnly:true}),null);
  const interrupted = recoverCommand(session);
  assert.equal(interrupted.action,'resume');
  const newCommand = claimCommand(session,{kind:'probe',nodeId:'get-A',readOnly:true});
  assert.equal(commitCommand(session,old,'reviewing'),false);
  assert.equal(commitCommand(session,newCommand,'reviewing'),true);
  const changed = {...probe,query:'用原始报价核验'};
  const revised = {...method,operations:[changed,cost,independent]};
  const feedback = {feedbackId:'f',evidenceIds:['obs-r1']};
  const proposal = {...feedback,reason:'核验原始报价',method:revised};
  session.observations = [observed('2026-12-22'),{id:'cost-old',nodeId:cost.id},{id:'obs-B',nodeId:independent.id}];
  session.trials = [{nodeId:probe.id},{nodeId:cost.id},{nodeId:independent.id}];
  const revision = validateRevision({session,proposal,compiled:{...session.compiled,operations:revised.operations},feedback});
  assert.deepEqual(revision.invalidatedNodeIds,['get-A','cost-A']);
  assert.equal(applyRevision(session,revision),true);
  assert.deepEqual(session.observations.map(r=>r.id),['obs-B']);
  assert.deepEqual(session.trials.map(r=>!!r.invalidated),[true,true,false]);
});

test('semantic review must cite a real observed record to request a revision', async () => {
  const context = {goal:{text:'比较活动方案'},node:probe,result:{status:'succeeded'},observations:[observed('2026-12-11')],runId:'r1',method,model:{}};
  const answer = {verdict:'gap',reason:'试样没有覆盖周末的时段',alternative:'按时段复核',evidenceIds:['obs-r1']};
  const real = await reviewTrial({...context,modelCall:async()=>encoded(answer)});
  assert.equal(real.kind,'method_gap');
  assert.equal(real.requiresRevision,true);
  const invalid = await reviewTrial({...context,modelCall:async()=>encoded({...answer,evidenceIds:['invented']})});
  assert.equal(invalid.kind,'supported');
});

test('consumed reservations are kept across recovery, exhausted budgets reject further calls, and transient retries are bounded',()=>{
  const session = createExploration(4,{maxCalls:2,maxTrials:3});
  session.phase='piloting';
  const first = claimCommand(session,{kind:'probe',cost:2,readOnly:true});
  assert.equal(reserveCall(session,first,{trial:true}),true);
  assert.equal(recoverCommand(session).action,'resume');
  assert.equal(session.reservedCalls,0);
  assert.equal(session.usedCalls,1);
  const second = claimCommand(session,{kind:'probe',cost:1,readOnly:true});
  assert.equal(reserveCall(session,first,{trial:true}),false);
  assert.equal(reserveCall(session,second,{trial:true}),true);
  assert.equal(reserveCall(session,second,{trial:true}),false);
  assert.equal(commitCommand(session,second,'piloting'),true);
  const attempt = {nodeId:probe.id,probeKey:probeKey(probe),feedback:{kind:'transient'}};
  const retrySession = {...sessionWithPlan(),trials:[attempt]};
  assert.equal(choosePilot(retrySession,[probe]).id,probe.id);
  retrySession.trials.push(attempt);
  assert.equal(choosePilot(retrySession,[probe]),null);
  const uncertain = claimCommand(session,{kind:'probe',readOnly:false});
  assert.equal(recoverCommand(session).action,'reconcile');
  assert.equal(reserveCall(session,uncertain),false);
});
