import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGoalContract} from '../src/taskflows/contract.js';
import {proposeFlow} from '../src/taskflows/planner.js';
import {formatCdpConditions} from '../public/cdp-conditions.js';

const ambiguous='在公司 CDP 找出近90天购买过女装、累计消费超过3000元，且近30天未复购的会员。';
const settings={maxNodes:16};
test('CDP asks for business definitions before opening a browser and resumes with all original limits',async()=>{
 const g={text:ambiguous};
 const first=await proposeFlow(g,settings);
 assert.equal(first.questionKind,'cdp');
 assert.match(first.question,/累计消费/);assert.match(first.question,/未复购/);
 assert.equal(first.nodes,undefined);
 g.scenario={kind:'cdp',question:first.question,answer:'累计消费按历史全店净实付，复购按所有品类'};
 const plan=await proposeFlow(g,settings);
 assert.equal(plan.question,undefined);
 assert.deepEqual(plan.nodes.map(n=>n.capability),['cdp.preview','result.compile']);
 const conditions=plan.contract.decision.cdpPreview.conditions;
 assert.deepEqual(Object.fromEntries(conditions.map(c=>[c.field,[c.operator,c.value]])),{
  purchaseCategory:['eq','女装'],purchaseWindowDays:['eq','90'],spendAmount:['gt','3000'],inactiveDays:['eq','30'],
  spendWindowDays:['eq','all'],spendCategory:['eq','all'],spendMetric:['eq','netPaid'],inactiveCategory:['eq','all']
 });
 assert.match(formatCdpConditions(conditions),/大于 3000 元/);
 const partial='按历史全店净实付';
 const version=1;
 const split=await proposeFlow({text:ambiguous,version,messages:[{role:'human',intent:'scenario',goalVersion:version,text:partial}],
  scenario:{kind:'cdp',answer:'复购按所有品类'}},settings);
 assert.deepEqual(split.contract.decision.cdpPreview.conditions,conditions);
});

test('explicit CDP tags produce a preview, forbid saving and preserve requests for unsupported writes',async()=>{
 const plan=await proposeFlow({text:'在公司 CDP 预览标签为高意向的会员人数，不要保存，先别发送'},settings,{},()=>{throw Error('不得询问模型或发送营销信息');});
 assert.deepEqual(plan.nodes.map(n=>n.capability),['cdp.preview','result.compile']);
 assert.deepEqual(plan.contract.decision.cdpPreview.conditions,[{field:'tag',operator:'eq',value:'高意向'}]);
 const mixed=await proposeFlow({text:'在公司 CDP 预览标签为高意向的会员人数，并发送短信'},settings);
 assert(mixed.nodes.some(n=>n.capability.startsWith('unavailable.')));
 assert(!mixed.nodes.some(n=>n.capability==='audience.contact'));
 const writeOnly=await proposeFlow({text:'在 CDP 保存人群并投放'},settings);
 assert(!writeOnly.nodes.some(n=>n.capability==='cdp.preview'));
});

test('unknown qualifiers or alternation cannot silently widen a CDP cohort',async()=>{
 for(const text of ['在 CDP 预览标签为高意向的会员，排除上海用户','在 CDP 预览高意向或者老客','在 CDP 找出高意向会员，不要上海客户','在 CDP 筛选已购客户，仅限近30天退款金额低于100元的会员']){
  const result=await proposeFlow({text},settings);assert.equal(result.questionKind,'cdp',text);
 }
});

test('source selection preserves local files and separates ordinary CRM work from browser preview',()=>{
 const explicit=buildGoalContract({text:'从 CRM 筛选老客，给我两版短信'});
 assert.equal(explicit.decision.cdpPreview,undefined);
 const query='找出近90天购买过女装、历史全店净实付超过3000元、近30天未购买任何品类的会员';
 assert(buildGoalContract({text:query}).decision.cdpPreview);
 assert.equal(buildGoalContract({text:'从附件中'+query,attachments:[{id:'file',kind:'table',name:'CRM.csv'}]}).decision.cdpPreview,undefined);
 assert.equal(buildGoalContract({text:'讲讲 CDP 人群预览如何接入'}).decision.cdpPreview,undefined);
});
