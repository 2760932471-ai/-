import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {trackMission,evidenceIndex,missionBlock,missionView,allowInvestigation,reserveStation,recordStation} from '../src/runtime/mission.js';
import {revisePlan,vetoDirection,decisionTarget} from '../src/runtime/revisions.js';
import {captureProposal,collaborators,resolveIssue,independentReview,peerReview,reconsider} from '../src/runtime/collaboration.js';
import {validateFlow} from '../src/taskflows/planner.js';

const method='analysis.product_styles',category='analysis.market_competition';
const directory=collaborators([{id:'buyer',name:'授权采购',enabled:true,mode:'skills',revision:4,profile:{responsibilities:'核对包装与成本'},
 skillIds:[method,category,'connector_tool_pay']},{id:'off',name:'停用岗',mode:'skills',enabled:false,skillIds:[method]}],[method,category,'connector_tool_pay'].map(id=>({id})));
const params={directory,assign:()=>({employeeId:null,employeeName:'总控'})};
const source={id:'q1',source:'内部售后记录',quote:'A 批次的接头有渗漏退单',location:'退单表 5 行'};
function make(){
 const step=(id,capability,dependsOn,status='pending')=>({id,capability,dependsOn,status,attempts:0,
  assignment:{employeeName:'运营',employeeId:'ops'},artifactIds:[],title:id,objective:'分析退单的原因',acceptance:'标出批次和产品'});
 const nodes=[step('raw','evidence.collect',[],'succeeded'),step('refund',method,['raw'],'succeeded'),
  step('compare',category,['raw']),step('decision','analysis.reason',['refund','compare']),step('done','result.compile',['decision'])];
 const flow={model:{id:'a'},version:1,policy:{maxNodes:12,maxCalls:20},nodes,status:'running',calls:2,
  plan:{name:'售后复核',rationale:'定位异常',nodes:structuredClone(nodes),contract:{requirements:[]}}};
 const g={mode:'flow',stage:'draft',text:'核对退单归因，不要外发',id:'t1',artifacts:[],messages:[],flow,version:1};
 const add=(id,artifact)=>{
  const node=nodes.find(n=>n.id===id);
  const runId=node.runId=randomUUID();
  node.status='succeeded';node.artifactIds=[id+'-file'];
  g.artifacts.push({title:id,body:'原文',taskId:id,runId,status:'draft',version:1,id:id+'-file',...artifact});
 };
 add('raw',{body:source.quote});
 add('refund',{citations:[source],verifiedQuotes:1,evidenceItems:[{conclusion:'核对接头',sources:[source]}]});
 trackMission(g,{id:'north'});
 return {g,add,data:{goals:[g],runs:[]}};
}
const request=g=>({revision:g.execution.revision,version:1,refs:evidenceIndex(g).map(row=>row.id),reason:'同一问题需要复查'});
const respond=value=>({message:{content:JSON.stringify(value)}});
function consult(g){
 const proposal={type:'consult',subject:'A 批次接头',observation:'退单涉及渗漏',question:'是否同一批次和包装',changesIf:'如果属于配件就更换参考',
  reason:'需要采购核实包装',citationIds:['q1'],employeeId:'buyer',skill:method,targetId:'decision'};
 return captureProposal(g,g.flow.nodes[1],{metrics:{proposal}},directory);
}

test('shared mission tracks constraints and original quotes once, independent of analysis count and role',()=>{
 const {g,add}=make();
 add('compare',{citations:[source],verifiedQuotes:1});
 const [ref]=evidenceIndex(g);
 assert.equal(ref.consumers.length,2);
 assert.deepEqual(g.execution.grants.skills,[...new Set(g.flow.nodes.map(n=>n.capability))]);
 assert(g.execution.constraints.includes('禁止 外发'));
 assert.equal(missionView(g).progress.evidence.length,1);
 const input={source:'证据仓',capability:method,refs:[ref.id],changesIf:'原文不符即推翻',subject:'A',question:'是同一 SKU 吗'};
 assert(allowInvestigation(g,input).allowed);
 assert(!allowInvestigation(g,{...input,question:'产品是同款吗？',employeeId:'new'}).allowed);
 assert(allowInvestigation(g,{...input,lead:{id:'page2',verified:true}}).allowed);
 assert(!allowInvestigation(g,{...input,lead:{id:'page2',verified:true}}).allowed);
 assert(!allowInvestigation(g,{...input,refs:['invented']}).allowed);
});
test('transactional DAG patch rejects broadening, cycles, removal of mandatory steps and stale employee',()=>{
 const {data,g}=make(),before=JSON.stringify(g);
 for(const change of [{type:'cancel',id:'raw'},{type:'cancel',id:'done'},{type:'replace',id:'compare',skill:'connector_tool_pay',objective:'写入'},
  {type:'dependencies',id:'compare',dependsOn:['decision','raw']},{type:'reassign',id:'compare',employeeId:'buyer',employeeRevision:2},
  {type:'refresh',id:'raw'}]){
  assert.throws(()=>revisePlan(data,g,{...request(g),changes:[change]},params));
  assert.equal(JSON.stringify(g),before);
 }
 const patch={...request(g),changes:[{id:'compare',type:'reassign',employeeId:'buyer',employeeRevision:4}]};
 const receipt=revisePlan(data,g,patch,params);
 assert.deepEqual(receipt.kept,['raw','refund']);
 assert.equal(g.flow.nodes[2].assignment.employeeId,'buyer');
 assert.throws(()=>revisePlan(data,g,patch,params),/更新/);
 const revised=revisePlan(data,g,{...request(g),changes:[{type:'replace',id:'compare',skill:method,objective:'核对连接规格'}]},params);
 assert.equal(revised.revision,3);
 assert.equal(g.flow.nodes[2].capability,method);
 const dropped=revisePlan(data,g,{...request(g),changes:[{type:'cancel',id:'compare'}]},params);
 assert.deepEqual(dropped.removed,['compare']);
 assert.deepEqual(g.flow.nodes.find(n=>n.id==='decision').dependsOn,['refund','raw']);
 validateFlow(g.flow.plan);
});
test('evidence-based consultation is committed by the host, delivered by a second role, then independently checked',async()=>{
 const {data,g}=make(),issue=consult(g);
 assert.equal(directory.length,1);
 assert(!directory[0].skills.includes('connector_tool_pay'));
 const refs=request(g).refs;
 assert(missionBlock(g));
 const decision=await independentReview(g,issue,async(_,messages)=>{
  const {agentRuntime,refs:r}=JSON.parse(messages[1].content);
  assert.equal(agentRuntime.identity.role,'reviewer');assert.deepEqual(agentRuntime.tools,[]);
  assert.equal(r[0].quote,source.quote);
  return respond({verdict:'supported',reason:'批次可核对',refs});
 },async()=>respond({adopt:true,reason:'采购能核对接头归属',refs}));
 resolveIssue(data,g,issue,decision,params);
 assert.equal(issue.phase,'consulting',issue.reason);
 const peer=g.flow.nodes.find(n=>n.collaboration);
 assert.deepEqual(peer.dependsOn,['refund']);
 assert(g.flow.nodes.find(n=>n.id==='decision').dependsOn.includes(peer.id));
 assert.equal(g.flow.calls,2);
 peer.status='succeeded';peer.runId=randomUUID();
 await assert.rejects(()=>peerReview(g,peer,{...directory[0],revision:5},()=>{}),/授权/);
 const opinion=await peerReview(g,peer,directory[0],async(_,messages)=>{
  const {agentRuntime}=JSON.parse(messages[1].content);
  assert.equal(agentRuntime.identity.id,'buyer');
  assert.equal(agentRuntime.identity.stage,'consult');
  assert.deepEqual(agentRuntime.skills,[method]);
  return respond({answer:'记录只说明接头，不足以归因整单。',refs});
 });
 captureProposal(g,peer,opinion,directory);
 assert.equal(issue.phase,'pending');
 resolveIssue(data,g,issue,await independentReview(g,issue,async(_,messages)=>{
  assert(JSON.parse(messages[1].content).peer.answer.includes('接头'));
  return respond({verdict:'compatible',reason:'双方认可缩小到接头，整单原因不明',refs});
 },()=>assert.fail('second delegation')),params);
 assert.equal(issue.state,'resolved');
 assert(!missionBlock(g));assert.equal(evidenceIndex(g).length,1);
 assert.equal(g.execution.events.filter(e=>e.type==='arbitration').length,2);
});
test('evidence veto survives without procurement calls, blocks false completion, stale results retire',async()=>{
 const {data,g,add}=make(),issue=consult(g),refs=request(g).refs;
 resolveIssue(data,g,issue,{verdict:'unsupported',reason:'证据无法支持该提议',refs},params);
 assert.equal(issue.state,'rejected');
 assert(!g.flow.nodes.some(n=>n.collaboration));
 const q=captureProposal(g,g.flow.nodes[1],{proposal:{type:'conflict',subject:'零件',observation:'金额口径不同',citationIds:['q1']}},directory);
 resolveIssue(data,g,q,{verdict:'conflict',reason:'按件和按套不可同算',refs},params);
 assert.match(missionBlock(g),/按件/);
 const snap=structuredClone(g);
 add('refund',{citations:[source],verifiedQuotes:1});
 trackMission(g,{id:'north'},snap);
 assert.equal(q.phase,'retired');assert(!missionBlock(g));
 const forged=captureProposal(g,g.flow.nodes[1],{proposal:{type:'conflict',observation:'伪造依据',citationIds:['e0']}},directory);
 assert.equal(forged.phase,'held');
 assert(missionBlock(g));
});
test('veto supersedes only the recommendation and its descendants, never the source or a paid receipt',async()=>{
 const {g,add,data}=make();
 add('compare',{citations:[source],verifiedQuotes:1});
 add('decision',{evidenceItems:[{sources:[source]}]});
 const n=g.flow.nodes[3];
 n.decisionFinding={summary:'改用整套'};
 const final=g.flow.nodes.at(-1);
 final.runId='old';final.status='running';
 data.runs.push({id:'old',status:'running'});
 data.imageJobs=[{goalId:g.id,goalVersion:1,selectionExample:true,status:'queued'},{goalId:g.id,goalVersion:1,selectionExample:true,status:'succeeded'}];
 const input={...request(g),...decisionTarget(g),reason:'我们做过，利润太低',requestId:'reply-one'};
 const patch=vetoDirection(data,g,input,params);
 assert.deepEqual(patch.kept,['raw','refund','compare']);
 assert.equal(data.runs[0].status,'discarded');
 assert.equal(g.artifacts.at(-1).status,'superseded');
 assert.equal(data.imageJobs[0].status,'cancelled');assert.equal(data.imageJobs[1].status,'succeeded');
 assert(vetoDirection(data,g,input,params).duplicate);
 const step=g.flow.nodes[3];
 assert(step.evidenceOnly);assert(g.flow.exampleOnHold);
 const result=await reconsider(g,step,async(_,messages,tools)=>{
  assert.deepEqual(tools,[]);
  const payload=JSON.parse(messages[1].content);
  assert.equal(payload.refs.length,1);assert.equal(payload.vetoes[0].reason,input.reason);
  return respond({conclusion:'只核对配件',refs:[payload.refs[0].id]});
 });
 assert.equal(result.summary,'只核对配件');
});

test('station budget follows an evidence scope through reassignment, grants one recovery and rolls to the next date',()=>{
 const {g}=make();
 const siteId='report';
 g.flow.plan.dispatch={reportSites:[{id:siteId,name:'授权报表',revision:1,executorRevision:1}]};
 const step={id:'read',runId:'one',status:'running'};
 const args={siteId,category:'卫浴',days:['2026-12-12'],mode:'study',question:'看交易',changesIf:'有需求'};
 assert(reserveStation(g,step,args).allowed);
 const next={...step,id:'other',runId:'two',assignment:{employeeId:'buyer'}};
 assert(!reserveStation(g,next,{...args,question:'换人再看交易'}).allowed);
 next.reportResumeRunId=step.runId;
 assert(reserveStation(g,next,args).allowed);
 assert(!reserveStation(g,next,{...args,question:'重复继续'}).allowed);
 assert(reserveStation(g,step,{...args,days:['2026-12-13']}).allowed);
 assert(reserveStation(g,step,{...args,category:'厨房'}).allowed);
 assert.throws(()=>reserveStation(g,step,{siteId:'unlisted'}),/更改/);
});
test('reject a revision which would restart a downstream side effect, before retiring old results',()=>{
 const {g,data}=make();
 const action=g.flow.nodes[3];action.capability='browser.investigate';
 const before=structuredClone(g);
 assert.throws(()=>revisePlan(data,g,{...request(g),actor:'user',
  changes:[{type:'refresh',id:'refund'}]},params),/外部动作/);
 assert.deepEqual(g,before);
});

test('handoff intervals stop at resume and distinguish user verification from automation recovery',()=>{
 const {g}=make(),node=g.flow.nodes[1];
 node.status='needs_input';
 recordStation(g,node,{siteName:'报表',phase:'browser_recovery',message:'插件断线，恢复画面'});
 recordStation(g,node,{siteName:'报表',handoff:true,message:'需要登录验证'});
 trackMission(g,{id:'north'});
 const first=missionView(g).sites[0].handoffs;
 assert.equal(first[0].cause,'automation');assert.equal(first[0].waitMs,null);
 assert.equal(first[1].cause,'verification');assert.equal(first[1].resumedAt,undefined);
 assert.equal(g.execution.siteVisits[0].handoffs[1].waitMs,undefined);
 node.status='pending';trackMission(g,{id:'north'});
 const closed=missionView(g).sites[0].handoffs[1];
 assert.ok(closed.resumedAt);assert.ok(closed.waitMs>=0);
});

test('team assignments and retries project their real tasks, scope, criteria and missing fields',()=>{
 const g={id:'team-1',version:3,text:'核对退货原因',mode:'team',sourceGoal:'origin',stage:'plan',members:['buyer'],
  criterion:'可查到原始退货单',permission:'draft',runtime:{status:'idle'},tasks:[{id:'p',owner:'buyer'},{id:'t',owner:'buyer'}],
  executionPlan:{id:'a',steps:[{employeeId:'buyer',skillIds:['service.evidence'],deliverable:'列明争议批次'}]}};
 trackMission(g,{id:'scope'});
 const plan=structuredClone(g);
 let view=missionView(g);
 assert.equal(view.origin,'team');assert.equal(view.parent,'origin');assert.equal(view.state,'waiting_input');
 assert.deepEqual(view.grants.skills,['service.evidence']);
 assert.deepEqual(view.criteria,['可查到原始退货单','列明争议批次']);
 assert.deepEqual(view.required,['p','t']);
 g.tasks[0].status='completed';g.stage='draft';g.runtime={status:'needs_input',runId:'a',missing:['缺批次号']};
 trackMission(g,{id:'scope'},plan);
 view=missionView(g);
 assert.deepEqual(view.gaps,['缺批次号']);assert.equal(view.budget.used,1);assert.equal(view.budget.remainingSteps,1);
 const waiting=structuredClone(g);
 trackMission(g,{},waiting);assert.deepEqual(g,waiting);
 g.stage='review';g.runtime={status:'completed',runId:'b',completed:['buyer']};
 trackMission(g,{},waiting);
 view=missionView(g);
 assert.deepEqual(view.gaps,[]);assert.equal(view.state,'review');assert.equal(view.budget.used,2);
});
test('pre-upgrade publication receipt survives bootstrap without becoming the mission identifier',()=>{
 const g={id:'listed',text:'核对发布回读',mode:'platform',version:2,stage:'submitted',execution:{
  id:'r',key:'listed:publish:2',version:2,receipt:'receipt-1',status:'mismatch',error:'型号不符'}};
 trackMission(g,{});
 assert.equal(g.execution.id,'r');assert.equal(g.execution.receipt,'receipt-1');
 assert.equal(missionView(g).id,'listed');assert.deepEqual(missionView(g).gaps,['型号不符']);
 const old=structuredClone(g);
 g.execution.status='verified';g.stage='observing';trackMission(g,{},old);
 assert.equal(g.execution.id,'r');assert.deepEqual(missionView(g).gaps,[]);
});
