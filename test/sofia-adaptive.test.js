// No paid services, visitor data or private site required.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGoalContract} from '../src/taskflows/contract.js';
import {sfCommission,sfOptionalPlan,sfContinueDecision,sfFlexibleGoal,sfChosenDirection,sfResolveResearch,sfResearchOutcome} from '../sofia-production/studio/intent.js';

const text='做一条介绍橱柜的视频';
const item=(id,capability,dependsOn=[],status='pending')=>({id,capability,dependsOn,status});
const proposal={researchQuestions:[{kind:'criterion',query:'家庭用户选橱柜关注哪些收纳问题'}],
 nodes:[item('b','evidence.collect'),item('r','research.compare',['b']),item('a','analysis.reason',['r']),
  item('s','copy.video',['a']),item('d','delivery.review',['s']),item('f','result.compile',['d'])]};
const contract=buildGoalContract({text});
const oldContract=buildGoalContract({text},{modelQuestions:proposal.researchQuestions});
const caps=c=>c.requirements.map(n=>n.capability);

test('用同一句委托复现可选研究变成强制比较，修复只对索菲亚创作生效',()=>{
 assert.ok(caps(oldContract).includes('analysis.reason'));
 assert.deepEqual(oldContract.requirements.find(r=>r.capability==='copy.video').dependsOn,['analysis.reason']);
 assert.ok(sfFlexibleGoal('sofia',{text},contract));
 for(const space of [undefined,'default','muyaju','unrelated'])assert.ok(!sfFlexibleGoal(space,{text},contract));
 for(const more of [{requestedTemplate:{}},{initiative:{}},{assignedEmployeeId:'selection-specialist'}])
  assert.ok(!sfFlexibleGoal('sofia',{text,...more},contract));
 const revised=sfOptionalPlan(proposal,text);
 assert.deepEqual(revised.nodes.map(x=>x.id),['b','s','d','f']);
 assert.deepEqual(revised.nodes.find(x=>x.id==='s').dependsOn,['b']);
 assert.deepEqual(revised.nodes.find(x=>x.id==='d').dependsOn,['s']);
 assert.deepEqual(caps(buildGoalContract({text},{modelQuestions:revised.researchQuestions})),caps(contract));
 assert.equal(proposal.nodes.length,6);
});
test('总控可提出影响交付的必要条件，依据须源于用户请求；顺序不构成选择',()=>{
 const prompt='做一条介绍橱柜的视频，要展示指定项目的施工前后';
 const grounded={...proposal,researchImpact:{mode:'required',requirement:'指定项目的施工前后',effect:'没有实景记录就无法还原变化'}};
 assert.equal(sfOptionalPlan(grounded,prompt),grounded);
 assert.equal(sfOptionalPlan(grounded,text).researchQuestions.length,0);
 const choice={label:'使用场景',risk:'不要把示意当实测'};
 const suggestions=[{label:'其他选项',risk:'不一定适合'},choice];
 assert.equal(sfChosenDirection({strategy:'direct',direction:choice,options:suggestions}).options[0],choice);
 assert.ok(!sfChosenDirection({strategy:'direct',options:suggestions}).options.some(o=>o.label==='其他选项'));
 assert.equal(sfChosenDirection({strategy:'research',options:suggestions}).options,suggestions);
});
test('评选、缺证、可选资料和叙事对照分开判断',()=>{
 const evaluate=(t,data={})=>sfResolveResearch({...sfCommission(t),...data});
 assert.equal(evaluate('做一条两种布局动线对比的视频').action,'create');
 assert.equal(evaluate('介绍两家品牌，推荐哪家更靠谱').action,'verify');
 assert.equal(evaluate(text+'，顺便调研销量，查不到就跳过').action,'omit');
 assert.equal(evaluate(text,{unusable:'取材页面无正文'}).action,'omit');
 assert.equal(evaluate(text+'，必须核对官网参数。').action,'verify');
 assert.equal(evaluate(text+'，根据附件写。').required[0],'指定附件');
 assert.equal(evaluate(text+'，必须引用近七天的销量。').action,'verify');
 assert.equal(evaluate(text+'，必须写价格，销量查不到就不写',{missing:['价格']}).action,'verify');
 assert.equal(evaluate(text+'，必须写价格',{usable:['D1']}).action,'supported');
 assert.equal(sfResolveResearch(sfCommission(text),true).action,'requested');
 assert.ok(sfCommission(text+'，另附一份选品报告。').multiple);
 assert.ok(!sfFlexibleGoal('sofia',{text:text+'，比较品牌的价格并推荐哪款'},contract));
});
test('按当前版本已执行的判断续接，保留真实依赖、异常和在途任务',()=>{
 const g={text,flow:{status:'blocked',plan:{contract:oldContract},nodes:structuredClone(proposal.nodes)}};
 const [b,r,a,s]=g.flow.nodes;
 b.status=r.status='succeeded';a.status='needs_input';a.failureKind='missing_input';
 b.decisionBrief={decision:{origin:'direct'},strategy:'direct'};
 const copy=structuredClone(g);
 assert.equal(sfContinueDecision(g).step,'a');
 assert.deepEqual(g,copy);
 assert.equal(sfContinueDecision({...g,text:text+'，必须以本月数据为准'}),null);
 assert.equal(sfContinueDecision({...g,flow:{...g.flow,status:'running'}}),null);
 assert.equal(sfContinueDecision({...g,paused:true}),null);
 assert.equal(sfContinueDecision({...g,text:'比较品牌的经营数据'}),null);
 a.failureKind='permission_denied';assert.equal(sfContinueDecision(g),null);a.failureKind='missing_input';
 s.status='succeeded';assert.equal(sfContinueDecision(g),null);s.status='pending';
 b.decisionBrief={decision:{origin:'hypothesis'},partial:true,rows:[]};
 assert.equal(sfContinueDecision(g).origin,'no-usable-source');
 assert.equal(sfResearchOutcome({...b.decisionBrief,only:'指定渠道'}),null);
 assert.equal(sfResearchOutcome({...b.decisionBrief,rows:[{}]}),null);
 g.flow.plan.contract={...oldContract,decision:{deliveryEvidence:true}};assert.equal(sfContinueDecision(g),null);
});
