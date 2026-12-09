import test from 'node:test';
import assert from 'node:assert/strict';
import {deliberationGate,reviewContext,chooseAfterObservation} from '../src/taskflows/deliberation-runtime.js';
import {currentDecisionReview,selectedPlanAction} from '../public/deliberation.js';

function fixture(){
 const node=(id,capability,dependsOn=[])=>({id,capability,dependsOn,status:'pending',attempts:0,artifactIds:[]});
 const nodes=[node('check','evidence.collect'),node('read','web.read',['check']),
  node('draft','copy.image_brief',['read']),node('verify','content.review',['draft']),
  node('summary','result.compile',['verify'])];
 const options=[{id:'approach-a',label:'从使用场景切入'},{id:'approach-b',label:'从结构细节切入'}];
 const actions=nodes.flatMap(n=>['draft','verify'].includes(n.id)
  ? options.map(o=>({nodeId:n.id,capability:n.capability,directionIds:[o.id],purpose:o.label}))
  : [{nodeId:n.id,capability:n.capability,directionIds:[],purpose:n.id}]);
 return {id:'example',text:'为我的新作品确定展示方案',version:3,artifacts:[],
  flow:{model:{id:'planner'},plan:{deliberation:{adaptive:true,mode:'open',actions,options}},nodes}};
}
function produced(g,node,body){
 const id=node.id+'-file';
 Object.assign(node,{runId:node.id+'-run',attempts:1,status:'succeeded',artifactIds:[id]});
 g.artifacts.push({id,runId:node.runId,taskId:node.id,version:g.version,title:node.id,body});
}
function markReviewed(g,gate,fields){
 g.flow.decisionReview={version:g.version,round:gate.round,status:'proceed',basisNodeId:gate.basis.id,basisRunId:gate.basis.runId,
  seenRunIds:g.flow.nodes.filter(n=>n.status==='succeeded').map(n=>n.runId),...fields};
}

test('review actors choose only previously admitted actions using actual attributed results',async()=>{
 const g=fixture(),[first,,draft]=g.flow.nodes;
 produced(g,first,'本轮抽样中，礼赠对象更在意结构和工艺。');
 const gate=deliberationGate(g,[draft]);
 assert.deepEqual(gate.nodes,[]);
 const context=reviewContext(g,gate.basis,gate.actions);
 assert.deepEqual(context.observations.map(row=>row.id),['check-file']);
 const reply={action:'proceed',nodeId:'draft',directionId:'approach-b',reason:'样本关注工艺。',evidenceIds:['check-file']};
 const choose=override=>chooseAfterObservation(async()=>({message:{content:JSON.stringify({...reply,...override})}}),{},context);
 assert.equal((await choose({action:'done'})).status,'fallback');
 assert.equal((await choose({nodeId:'send-mail'})).status,'fallback');
 assert.equal((await choose({evidenceIds:['made-up']})).status,'fallback');
 assert.equal((await choose({directionId:'arbitrary-direction'})).status,'fallback');
 const chosen=await choose({});
 markReviewed(g,gate,chosen);
 assert.equal(selectedPlanAction(g,draft).purpose,'从结构细节切入');
 assert.equal(currentDecisionReview(g).basisRunId,'check-run');
 first.runId='replacement';
 assert.equal(currentDecisionReview(g),null);
 assert.equal(selectedPlanAction(g,draft).purpose,'从使用场景切入');
});

test('a later substantive result reopens a decision once and the new direction controls the next executable action',()=>{
 const g=fixture(),[first,read,draft,verify,summary]=g.flow.nodes;
 assert.deepEqual(deliberationGate(g,[first]).nodes,[first]);
 produced(g,first,'当前没有匹配资料；后续任务必须明确缺口。');
 const initial=deliberationGate(g,[read]);assert.equal(initial.round,1);
 markReviewed(g,initial,{nextNodeId:'read'});
 assert.deepEqual(deliberationGate(g,[read]).nodes,[read]);
 produced(g,read,'新取到的经访谈确认的工艺证据');
 const revised=deliberationGate(g,[draft]);assert.equal(revised.round,2);assert.equal(revised.basis.id,'read');
 markReviewed(g,revised,{nextNodeId:'draft',directionId:'approach-b'});
 assert.deepEqual(deliberationGate(g,[draft]).nodes,[draft]);
 assert.equal(selectedPlanAction(g,draft).directionIds[0],'approach-b');
 produced(g,draft,'结构细节展示草稿有待复查。');
 assert.deepEqual(deliberationGate(g,[verify]).nodes,[verify]); // at most twice
 produced(g,verify,'本轮核验通过。');
 assert.deepEqual(deliberationGate(g,[summary]).nodes,[summary]); // real completion
});

test('a completed review does not reopen for missing or already observed material, or rerun a missing capability',()=>{
 const g=fixture(),[first,read,draft]=g.flow.nodes;
 produced(g,first,'首次观察。');
 markReviewed(g,deliberationGate(g,[read]),{nextNodeId:'read'});
 produced(g,read,'当前没有匹配资料。');
 assert.deepEqual(deliberationGate(g,[draft]).nodes,[draft]);
 g.artifacts[1].body='新发现。';g.flow.decisionReview.seenRunIds.push(read.runId);
 assert.deepEqual(deliberationGate(g,[draft]).nodes,[draft]);
 g.flow.decisionReview.status='clarify';
 assert.deepEqual(deliberationGate(g,[draft]).nodes,[]);
 assert.equal(selectedPlanAction(g,draft),null);
});

test('legacy/direct plans retain their existing parallel scheduling',()=>{
 const g=fixture(),ready=g.flow.nodes.slice(0,2);
 g.flow.plan.deliberation.adaptive=false;
 assert.deepEqual(deliberationGate(g,ready).nodes,ready);
 assert.equal(selectedPlanAction(g,g.flow.nodes[2]),null);
 delete g.flow.plan.deliberation;
 assert.deepEqual(deliberationGate(g,ready).nodes,ready);
});

test('an empty observation can justify a clarification but cannot endorse a preferred direction',async()=>{
 const g=fixture(),[first,,draft]=g.flow.nodes;
 produced(g,first,'当前没有匹配资料；后续任务必须明确缺口，不能虚构事实。');
 const {basis,actions}=deliberationGate(g,[draft]);
 const context=reviewContext(g,basis,actions);
 assert.equal(context.observations[0].kind,'gap');
 const choose=action=>chooseAfterObservation(async()=>({message:{content:JSON.stringify({action,
  question:'该方案应覆盖哪批参展者？',reason:'缺少陈列信息',nodeId:draft.id,directionId:'approach-b',evidenceIds:['check-file']})}}),{},context);
 const unsupported=await choose('proceed');
 assert.equal(unsupported.status,'fallback');
 assert.match(unsupported.reason,/不能判断/);
 assert.equal(unsupported.directionId,undefined);
 assert.equal((await choose('clarify')).status,'clarify');
});
