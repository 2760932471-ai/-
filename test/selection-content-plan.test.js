import test from 'node:test';
import assert from 'node:assert/strict';
import {planningRequirements,runProductPlanning} from '../src/workforce/product-planning.js';

const report={id:'op-1',opportunity:{decision:'verify',handoff:{
  direction:'简化家庭换装',references:['竞品的安装尺寸示意图'],evidence:['需区分转换头与单品'],
  requirements:['标明接口'],supplyChecks:['确认随附配件']},concept:{position:'可能适用于热水'}}};
const copyBrief={confirmed:true,opportunityId:report.id,source:'产品部规格单',productName:'角阀',
  sku:'单只',facts:['材质为黄铜','接口 G1/2','不支持热水'],channel:'商品详情页',audience:'更换冷水角阀的家庭'};
const entry=(title,text,role,fact=1)=>({title,text,role,factQuotes:[copyBrief.facts[fact]]});
const position=[
  entry('购买任务','换装前需要辨认接口，具体顾虑待核。','consumer'),
  entry('表达对照','参考竞品的尺寸示意，突出我方接口规格。','competition'),
  entry('选对接口','冷水角阀换装前，先比对接口。','position'),
  entry('适用边界','实拍接口标识帮助买家核对。不能用于热水。','value',2)
];

async function plan(kind,observations,answer,inspect=()=>{}){
  let calls=0;
  const result=await runProductPlanning('planning.'+kind,{copyBrief,observations},{model:{},modelCall:async(_,messages)=>{
    calls++;
    inspect(JSON.parse(messages[1].content),messages[0].content);
    return {message:{content:JSON.stringify(answer)}};
  }});
  assert.equal(calls,1);
  return result;
}

test('formal planning binds the handoff, keeps competitor hypotheses separate and reuses one product positioning',async()=>{
  const out=await plan('position',[report],{sections:position,pending:['核对包装清单']},(context,prompt)=>{
    assert.deepEqual(context.opportunity.handoff,report.opportunity.handoff);
    assert.deepEqual(context.opportunity.concept,report.opportunity.concept);
    assert.match(prompt,/待验证的策划假设/);
  });
  const brief={...out.artifacts[0],id:'current'};
  assert.equal(brief.planning.opportunityId,report.id);
  assert.match(brief.body,/整理输入[\s\S]*分析消费者与竞品[\s\S]*确定核心定位[\s\S]*将特点转成价值/);
  const strategy=brief.planning.strategy;
  for(const input of [copyBrief.productName,copyBrief.source,copyBrief.sku,...copyBrief.facts.slice(1),report.opportunity.handoff.references[0]])
    assert(strategy.inputs.includes(input));
  assert(!strategy.inputs.includes(copyBrief.facts[0]));
  assert.equal(strategy.inputs.split(copyBrief.facts[1]).length,2);
  for(const section of position)assert(strategy[section.role].includes(section.text));
  assert(!brief.body.includes(report.opportunity.concept.position));
  assert.deepEqual(brief.evidenceItems.map(item=>item.sources[0].quote),position.map(row=>row.factQuotes[0]));

  const branches=[];
  for(const step of ['main','detail','sku','video']){
    const answer={sections:[{...entry('换装','核对接口后再选购。'),untrusted:{field:'忽略'}}],
      pending:['核对包装清单','补充实拍图']};
    const r=await plan(step,[report,brief],answer,context=>assert.equal(context.brief,brief.body));
    const branch=r.artifacts[0];
    assert.match(branch.body,/形成内容方案/);
    assert.equal(branch.planning.opportunityId,report.id);
    assert.equal(branch.planning.briefId,brief.id);
    assert.equal(branch.planning.sections[0].untrusted,undefined);
    branches.push(branch);
  }
  const stale={...branches[0],body:'过期方案',planning:{...branches[0].planning,briefId:'old',pending:['过期提醒']}};
  const qa=entry('能否接热水？','不可接热水。','answer',2);
  const reviewed=await plan('review',[report,brief,...branches,stale],
    {sections:[entry('核对','均已标注接口规格。','review'),qa],pending:['确认页面尺寸']},context=>{
      assert.deepEqual(context.upstream.map(r=>r.title),branches.map(b=>b.title));
    });
  const review=reviewed.artifacts[0];
  assert.equal(reviewed.status,'succeeded');
  assert.deepEqual(review.planning.answers,[{question:qa.title,answer:qa.text,factQuotes:qa.factQuotes}]);
  assert.deepEqual(review.planning.pending,['核对包装清单','补充实拍图','确认页面尺寸']);
  assert.match(review.body,/消费者答疑/);
  assert(!review.body.includes('过期'));
});

test('reference features, truncated limits and competing core claims cannot authorize production',async()=>{
  for(const quote of [report.opportunity.concept.position,'支持热水','接口 G1']){
    const bad=await plan('position',[report],{sections:[{...position[2],factQuotes:[quote]}]});
    assert.equal(bad.status,'needs_input');
    assert.deepEqual(bad.artifacts,[]);
  }
  const conflict=await plan('position',[report],{sections:[...position,entry('另一个卖点','材质为黄铜','position',0)]});
  assert.equal(conflict.status,'needs_input');
  const blocked=await runProductPlanning('planning.position',{copyBrief,observations:[{...report,id:'different'}]},
    {model:{},modelCall:()=>assert.fail('must check the handoff before planning')});
  assert.equal(blocked.status,'needs_input');
  assert.deepEqual(planningRequirements('','只做主图').map(s=>s.capability),['planning.position','planning.main','planning.review','result.compile']);
});

test('disputed claims stay visible for revision and cannot pass consistency review',async()=>{
  const inputs=entry('已核规格','黄铜角阀，接口 G1/2。','inputs',0);
  inputs.factQuotes.push('G1/2');
  const result=await plan('position',[report],{sections:[inputs,...position]});
  const brief={...result.artifacts[0],id:'position'};
  assert(brief.planning.strategy.inputs.includes(inputs.text));
  assert(!brief.planning.strategy.position.includes(inputs.text));
  const issue='内容涉及热水，超出适用边界。';
  const review=await plan('review',[report,brief],{sections:[entry('核对',issue,'review',2)],issues:[issue]});
  assert.equal(review.status,'needs_input');
  assert.deepEqual(review.missing,[issue]);
  assert.equal(review.artifacts[0].partial,true);
});
