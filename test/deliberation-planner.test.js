import test from 'node:test';
import assert from 'node:assert/strict';
import {basicFlow,proposeFlow} from '../src/taskflows/planner.js';
import {attachDeliberation} from '../src/taskflows/deliberation.js';
import {deliberationGate} from '../src/taskflows/deliberation-runtime.js';
import {flowDefaults} from '../src/taskflows/catalog.js';

const settings=flowDefaults();
const model={id:'planner',revision:2};
const assessment={id:'inspection',label:'现场交接的可行性',rationale:'通过观察交接时间判断可行性',test:'时段冲突会推翻原安排'};
const fallback=text=>basicFlow({text});

test('independent probes follow the approved priority even when their graph order differs',()=>{
 const contract=fallback('判断社区观星站是否适合延长开放时间').contract;
 const nodes=[{id:'notes',capability:'evidence.collect'},{id:'study',capability:'research.compare'}];
 const actions=[...nodes].reverse().map(node=>({nodeId:node.id,capability:node.capability,
  purpose:'核对交接安排',completion:'记录交接时段',directionIds:[assessment.id]}));
 const plan=attachDeliberation({planner:'model',nodes},contract,{mode:'open',objective:'评估延时开放',
  completion:'确认交接条件',options:[assessment],actions});
 const goal={flow:{plan,nodes,model}};
 assert.deepEqual(deliberationGate(goal,nodes).nodes,[nodes[1]]);
 assert.deepEqual(deliberationGate(goal,[nodes[0]]).nodes,[nodes[0]]);
});
async function propose(goal,respond){
 let calls=0;
 const plan=await proposeFlow(goal,settings,model,async(_model,messages,tools)=>{
  calls++;
  assert.deepEqual(tools,[]);
  assert.match(messages[0].content,/deliberation/);
  const {requirements}=JSON.parse(messages[1].content);
  const nodes=requirements.map(({id,capability})=>({id,capability}));
  return {message:{content:JSON.stringify({nodes,...respond(nodes)})}};
 });
 return {calls,plan};
}

test('an unfamiliar open goal receives an executable decision bound to its real nodes in a single tool-free planning call',async()=>{
 const goal={text:'判断社区观星站是否适合延长开放时间'};
 const {plan,calls}=await propose(goal,nodes=>{
  const node=nodes.find(n=>n.capability==='evidence.collect');
  return {deliberation:{mode:'open',objective:'核实延时开放是否可行',constraints:['周末'],unknowns:['交接覆盖时段'],
   options:[assessment],completion:'给出交接可核对的方案和适用条件',
   actions:[{nodeId:node.id,capability:node.capability,directionIds:[assessment.id],purpose:'比较实际交接时段',query:'周末场地交接时段',completion:'查明两个周末的交接情况'}]}};
 });
 assert.equal(calls,1);
 const d=plan.deliberation;
 assert.equal(d.adaptive,true);
 assert.equal(d.mode,'open');
 assert.equal(d.actions[0].query,'周末场地交接时段');
 assert.ok(plan.nodes.some(n=>n.id===d.actions[0].nodeId&&n.capability===d.actions[0].capability));
 assert.deepEqual(d.options,[assessment]);
});

test('open-ended creative and procurement requests reach planning even through their former fast paths',async()=>{
 for(const goal of [{text:'在1688选适合办公室使用的杯子'},
  {text:'给衬衫做一张更有设计感的主图',assignedEmployeeId:'flow-visual'}]){
  const {plan,calls}=await propose(goal,()=>({}));
  assert.equal(calls,1);
  assert.equal(plan.deliberation.mode,'open');
  assert.equal(plan.deliberation.adaptive,false);
 }
});

test('changing a decision cannot add a capability, change the source scope, or send private identifiers in a new query',async()=>{
 const goal={text:'只根据内部资料，评估社区轮班是否适合延长开放时间，不要发通知'};
 const {plan}=await propose(goal,nodes=>{
  const evidence=nodes.find(n=>n.capability==='evidence.collect');
  const action={nodeId:evidence.id,capability:evidence.capability,directionIds:[assessment.id],purpose:'核实交接',completion:'核对覆盖时长'};
  return {deliberation:{mode:'open',objective:'核实排班',completion:'交付排班表',constraints:[],options:[assessment],
   actions:[{...action,capability:'web.search',query:'查排班'}, {...action,nodeId:'send',capability:'notification.send'},
    {...action,query:'发到 foo@example.org'}, {...action,directionIds:['missing']}, {...action,query:'值班交接台账'}]}};
 });
 assert.equal(plan.contract.decision.sources,'workspace');
 assert.deepEqual(plan.deliberation.actions.map(a=>a.query),['值班交接台账']);
 assert.ok(plan.deliberation.constraints.some(s=>s.includes('工作空间')));
 assert.ok(!plan.nodes.some(n=>['web.search','notification.send'].includes(n.capability)));
});

test('explicit deterministic work keeps its fast path and a missing planner produces a truthful decision using existing capabilities',async()=>{
 const {plan,calls}=await propose({text:'整理会议纪要'},()=>assert.fail('unexpected call'));
 assert.equal(calls,0);
 assert.equal(plan.deliberation.mode,'direct');
 assert.equal(plan.deliberation.actions[0].capability,'document.outline');
 const open=fallback('评估阅览室延时开放的可行性');
 assert.equal(open.deliberation.mode,'open');
 assert.equal(open.deliberation.adaptive,false);
 assert.deepEqual(open.deliberation.options,[]);
});

test('a literal seasonal term does not start an unsolicited market study; a separate creative objective can still be deliberated',async()=>{
 const lookup='只在1688搜索“冬季杯子”，不要扩词';
 const simple=await propose({text:lookup},()=>assert.fail('literal lookup does not require a model'));
 assert.equal(simple.calls,0);
 assert.deepEqual(simple.plan.contract.decision.questions,[]);
 assert.ok(!simple.plan.nodes.some(n=>n.capability==='research.compare'));
 assert.equal(simple.plan.contract.criteria.query,'冬季杯子');

 const goal={text:'在1688按原词搜索“冬季杯子”，给所选款做一张更有设计感的主图'};
 const {plan,calls}=await propose(goal,nodes=>{
  const image=nodes.find(n=>n.capability==='image.main'),pick=nodes.find(n=>n.capability==='sourcing.1688');
  const action={purpose:'区分表现方式',completion:'核图',directionIds:[assessment.id]};
  return {deliberation:{mode:'open',objective:'按指定词采购并交付主图',options:[assessment],completion:'交付版式',
   actions:[{...action,nodeId:pick.id,capability:pick.capability,query:'改写后的新检索词'},
    {...action,nodeId:image.id,capability:image.capability}]}};
 });
 assert.equal(calls,1);
 assert.equal(plan.deliberation.mode,'open');
 assert.equal(plan.deliberation.adaptive,true);
 assert.deepEqual(plan.deliberation.actions.map(a=>a.capability),['image.main']);
 assert.ok(plan.deliberation.constraints.includes('使用指定检索词：冬季杯子'));
});
