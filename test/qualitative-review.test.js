import test from 'node:test';
import assert from 'node:assert/strict';
import {assessGoal,reviewBasis,reviewSummary} from '../src/taskflows/goal-supervision.js';

const goal='手持花洒哪些方向值得先试？';
const sample={id:'r1',source:'检索记录',siteId:'sycm',location:'取数表第 2 行 · 字段 搜索词,场景',
 quote:'手持花洒易握,湿手',clueOnly:true};
const advice={direction:'试做湿手防滑握柄',reason:'易握搜索可能提示湿手握持问题，也可能只是偏好手感。',
 check:'用相同重量的光面柄和防滑柄做湿手对照，若两者同样稳定就放弃改动。',refs:['e1']};
const decision={state:'enough',reason:'仅据样本建议验证防滑握柄，不能推断市场需求。',
 refs:['e1'],adviceReview:{decision:'support',reason:'原词支持试验，已考虑替代解释。',refs:['e1']}};
const reply=payload=>({message:{content:JSON.stringify(payload)}});
function study(rows=[sample]){
 const skills=[{id:'analysis.market_competition'},{id:'analysis.keyword_demand'}];
 const artifacts=skills.map(({id},i)=>({id:'a'+i,version:1,runId:'r'+i,skillId:id,verifiedQuotes:rows.length,citations:rows}));
 const nodes=artifacts.map(a=>({id:a.id,status:'succeeded',capability:a.skillId,artifactIds:[a.id],
  assignment:{employeeId:'lead'},runId:a.runId}));
 nodes.push({id:'close',capability:'analysis.opportunity'});
 const research={finishWhen:'核对销量和交易趋势',sources:[
  {id:'sycm',name:'生意参谋',required:true,signals:['销量','成交金额'],question:'交易表现如何？'},
  {id:'dmp',name:'达摩盘',signals:['销量'],question:'是否有其他参考？'},
  {id:'bi',name:'边界 BI',signals:['上新日期'],question:'是否有替代品？'}
 ],workspaceReview:{skipped:['bi'],state:'missing',reason:'未读取'}};
 const dispatch={employeeId:'lead',skills,commission:{mode:'lead',employeeId:'lead',employeeName:'选品负责人',goal,
  completionCriteria:research.finishWhen},muyajuProcess:{qualitative:true,category:'手持花洒',priceBand:'99–199 元',
  research,reviews:[{skipped:['dmp'],state:'missing',reason:'未访问'}],reportGaps:['缺日期']}};
 const supervision={work:[],sources:[],methods:[{id:'analysis.product_styles'}],changes:[],records:{}};
 return {version:1,artifacts,flow:{plan:{dispatch},model:{},nodes,supervision}};
}

async function assess(g,{judge=decision,recommend=advice}={}){
 const calls=[];
 const model=async(_,messages)=>{
  const context=JSON.parse(messages[1].content);
  calls.push({...context,prompt:messages[0].content});
  if(context.phase==='employee_recommendation')return reply(recommend);
  if(context.phase==='goal_review')return reply(judge);
  return reply({reason:'没有新方法',skillId:null});
 };
 const verdict=await assessGoal(g,{goal,sites:[],check(){},reserveCall:async()=>true,review:model,advise:model,replan:model});
 return {calls,verdict};
}

test('a qualitative brief accepts one relevant lead without a sales matrix or optional websites',async()=>{
 const g=study();
 const {calls,verdict}=await assess(g);
 assert.deepEqual(calls.map(c=>c.phase),['employee_recommendation','goal_review']);
 const [employee,review]=calls;
 assert.equal(employee.agentRuntime.authority.issueRecommendation,true);
 assert.equal(review.agentRuntime.authority.review,true);
 assert.equal(review.agentRuntime.authority.externalWrites,false);
 assert.match(employee.prompt,/对照办法/);
 assert.match(review.agentRuntime.completionCriteria,/推翻判断/);
 assert.doesNotMatch(review.prompt,/不能单独通过验收/);
 assert.equal(review.evidence.length,1);
 assert.equal(review.evidence[0].clueOnly,true);
 assert.deepEqual(review.reports.map(r=>r.refs),[['e1'],['e1']]);
 assert.deepEqual(verdict.issues,[]);
 assert.equal(verdict.state,'enough');
 assert.equal(verdict.qualitative,true);
 assert.equal(verdict.advice.check,advice.check);
 assert.match(reviewSummary(verdict),/定性选品复核通过.*1 条.*未批准采购/);
});

test('changing review scope or a required source invalidates cached decisions and preserves strict checks',async()=>{
 const g=study(),process=g.flow.plan.dispatch.muyajuProcess;
 const {verdict}=await assess(g);
 g.flow.supervision.verdict=verdict;
 process.research.sources[1].required=true;
 assert.notEqual(reviewBasis(g),verdict.basis);
 const required=(await assess(g)).verdict;
 assert.equal(required.state,'partial');
 assert.match(required.issues.join(' '),/达摩盘.*原始引文/);
 process.research.sources[1].required=false;
 delete process.qualitative;
 assert.notEqual(reviewBasis(g),verdict.basis);
 const strict=await assess(g);
 assert.equal(strict.verdict.state,'partial');
 assert.match(strict.verdict.issues.join(' '),/仅有样本线索/);
 assert.match(strict.calls[1].prompt,/不能单独通过验收/);
});

test('scope, original citations, reviewer and professional advice remain mandatory',async()=>{
 for(const row of [{...sample,quote:'厨房水槽,水池'},
  {...sample,quote:'手持花洒,399',location:'取数表第 2 行 · 字段 商品名称,售价'},
  {...sample,quote:'手持花洒,2026-12-14',location:'取数表第 2 行 · 字段 商品名称,统计日期'},
  {...sample,quote:'1,22',location:'取数表第 2 行 · 字段 排名,销量'}]){
  const {verdict}=await assess(study([row]));
  assert.equal(verdict.state,'partial');
  assert.match(verdict.issues.join(' '),/相关.*原始/);
 }
 const none=await assess(study([]));
 assert.equal(none.calls.length,0);
 assert.equal(none.verdict.state,'partial');
 for(const options of [{judge:null},{judge:{...decision,refs:['e7']}},{recommend:{...advice,check:''}},
  {judge:{...decision,adviceReview:undefined}},{judge:{...decision,adviceReview:{...decision.adviceReview,decision:'revise'}}}]){
  assert.equal((await assess(study(),options)).verdict.state,'partial');
 }
});

test('a reviewer cannot rescue an unrelated recommendation by adding a different relevant citation',async()=>{
 const g=study([{...sample,quote:'厨房水槽,水池'},{...sample,id:'r2',location:sample.location.replace('2','3')}]);
 const {verdict,calls}=await assess(g,{judge:{...decision,refs:['e1','e2']}});
 assert.equal(verdict.state,'partial');
 assert.match(verdict.issues.join(' '),/主办建议未引用/);
 assert.deepEqual(calls.find(c=>c.phase==='goal_replan').remaining,[]);
});

test('a concrete unresolved conflict can trigger focused review without reverting to legacy metric targets',async()=>{
 const judge={...decision,state:'conflict',focus:'对照湿手与干手场景，判断是否是重量差异导致的选择。'};
 const {verdict,calls}=await assess(study(),{judge});
 assert.equal(verdict.state,'partial');
 const replan=calls.find(c=>c.phase==='goal_replan');
 assert.equal(replan.focus,judge.focus);
 assert.match(replan.prompt,/禁止为凑指标/);
 assert.match(replan.finishWhen,/低成本验证/);
});

test('a resolved objection allows a bounded recommendation, open objections or conflicting raw metrics still block it',async()=>{
 const recommend={...advice,objection:'也可能只是偏好握柄粗细。'};
 const open=await assess(study(),{recommend});
 assert.match(open.verdict.issues.join(' '),/待核异议/);
 const resolved=await assess(study(),{recommend,judge:{...decision,objections:[
  {id:'o1',decision:'upheld',resolution:'将握柄粗细列为控制条件，保留两种可能。',refs:['e1']}
 ]}});
 assert.equal(resolved.verdict.state,'enough');
 assert.equal(resolved.verdict.responses[0].decision,'upheld');
 const sale={...sample,clueOnly:false,location:'取数表第 2 行 · 字段 商品名称,销量',
  quote:'手持花洒,3',variant:'A1',period:'2026-12-14'};
 const conflict=await assess(study([sale,{...sale,siteId:'dmp',source:'新品表',quote:'手持花洒,7'}]));
 assert.equal(conflict.verdict.state,'partial');
 assert.match(conflict.verdict.issues.join(' '),/销量.*冲突/);
});
