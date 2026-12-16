import test from 'node:test';
import assert from 'node:assert/strict';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {qualitativeGoal} from '../public/selection-mode.js';

test('semantic recommendations permit price constraints but preserve explicit evidence and purchasing requirements',()=>{
 for(const goal of ['分析一下，近期有哪些产品方向值得打样啊','99–199 元手持花洒，近期哪些产品方向值得打样。','不用做定量分析，先定个方向','Which prototype should we try?'])
  assert.equal(qualitativeGoal(goal),true,goal);
 for(const goal of ['近五天逐日补齐','核算毛利并选品','跨站核验','全量读取','按销量排名','必须交叉验证','最近每日统计','top 10','给出采购数量'])
  assert.equal(qualitativeGoal(goal,{evidenceStandard:'qualitative'}),false,goal);
 assert.equal(qualitativeGoal('choose a prototype and verify total sales',{evidenceStandard:'strict'}),false);
});

const direction={name:'便于单手开合',priority:'优先验证',scenario:'单手取放',observation:'原话提到要用双手才能打开。',
 hypothesis:'用户另一只手可能要拿东西。',alternative:'也可能只是首次不熟悉卡扣。',test:'熟悉操作后比较两种卡扣。',
 goWhen:'单手打开更方便且不会误开。',stopWhen:'熟悉后原款同样方便。',citationIds:['q1']};
const answer={decision:'verify',path:'upgrade',ownFit:'已有同款库存。',directions:[direction],supplyChecks:['核对现有卡扣模具。']};
const ref={id:'r',source:'需求记录',quote:'要用双手才能打开',location:'访谈记录一',clueOnly:true};
async function report({result=answer,refs=[ref],review={state:'enough'}}={}){
 const observations=refs.map((r,i)=>({id:'doc'+i,skillId:'analysis.product_styles',body:'原始观察',citations:[r]}));
 return runOpportunity({goal:'先验证什么？',observations,muyajuProcess:{qualitative:true,independentReview:review}},{
  model:{},modelCall:async(_,messages)=>{
   assert.match(messages[0].content,/竞争解释|其他解释/);
   return {message:{content:JSON.stringify(result)}};
  }});
}

test('fixed decision template deduplicates evidence, distinguishes a hypothesis from verified ownership and never orders',async()=>{
 const result={...answer,directions:[{...direction,citationIds:['q1','q2']}]};
 const {artifacts:[a]}=await report({refs:[ref,{...ref}],result});
 assert.deepEqual(a.body.match(/^\d\. .+$/gm),['1. 选品建议','2. 候选方向','3. 与现有商品和替代品的比较','4. 打样验证与供给核对','5. 依据与判断边界']);
 assert.equal(a.opportunity.decision,'verify');
 assert.equal(a.opportunity.path,'unknown');
 assert.doesNotMatch(a.body,/已有同款库存/);
 assert.match(a.body,/引用 1 条去重记录/);
 assert.deepEqual(a.evidenceItems[0].sources,[ref]);
 assert.equal(a.evidenceItems[0].status,'unverified');
 for(const field of ['observation','hypothesis','alternative','test','goWhen','stopWhen'])assert.ok(a.body.includes(direction[field]));
});

test('only quotes covered by the current independent review can support a passed direction',async()=>{
 const other={...ref,id:'other',quote:'另一款'};
 const review={state:'enough',citations:[{artifactId:'doc1',citationIndex:0,location:ref.location,record:ref.id}]};
 const {artifacts:[a]}=await report({refs:[other,ref],review});
 assert.deepEqual(a.evidenceItems[0].sources,[ref]);
 assert.equal((await report({review})).status,'needs_input');
});

test('missing observations, invented citations, identical explanations or unsupported purchasing decisions cannot pass',async()=>{
 for(const change of [{observation:''},{citationIds:['q1','q42']},{alternative:direction.hypothesis},{test:''},{stopWhen:direction.goWhen}]){
  const res=await report({result:{...answer,directions:[{...direction,...change}]}});
  assert.equal(res.status,'needs_input');
 }
 assert.equal((await report({result:{...answer,decision:'advance'}})).status,'needs_input');
 assert.equal((await report({refs:[]})).status,'needs_input');
});

test('a misquoted metric cannot support a direction and an unresolved review yields only a provisional suggestion',async()=>{
 const refs=[{...ref,location:'取数表第 2 行 · 字段 商品,价格,销量',quote:'盒子,52,6'}];
 const result={...answer,directions:[{...direction,observation:'销量为688件。'}]};
 assert.equal((await report({refs,result})).status,'needs_input');
 const {artifacts:[a]}=await report({review:{state:'partial',reason:'需核实商品归属。'}});
 assert.match(a.opportunity.briefing,/阶段建议/);
 assert.match(a.body,/需核实商品归属/);
});
