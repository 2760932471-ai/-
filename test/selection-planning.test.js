import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {selectionAnalyses,runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {selectionSignals} from '../src/workforce/selection-signals.js';
import {runProductPlanning} from '../src/workforce/product-planning.js';
import {buildGoalContract} from '../src/taskflows/contract.js';
import {basicFlow} from '../src/taskflows/planner.js';
const response=value=>({message:{content:JSON.stringify(value)}});
const product={productName:'黄铜角阀',facts:['材质为黄铜','接口 G1/2'],source:'已确认产品册',confirmed:true};

test('five analyses have distinct methods and each conclusion requires a literal source quote',async()=>{
 const methods=new Set();
 for(const spec of selectionAnalyses){
  const consumer=spec.id==='analysis.customer_feedback';
  const csv=consumer?'日期,评价内容\n2026-12-01,接口漏水':'日期,成交量\n2026-12-01,120';
  const result=await runSelectionAnalysis(spec.id,{goal:spec.name,table:{csv,source:'BI 导出'}},
   {model:{},modelCall:async(_model,messages)=>{
    methods.add(messages[0].content);const context=JSON.parse(messages[1].content);
    assert.equal(context.phase,spec.id);
    if(consumer){
     assert.equal(context.sampleScope.reviews,1);
     return response({findings:[{conclusion:'样本反映接口漏水，需核对安装情况。',evidence:[{id:context.evidence[0].id,quote:'接口漏水'}]}]});
    }
    assert.equal(context.tableChecks[0].rowCount,1);
    return response({findings:[{conclusion:'本次样本仅含一天，尚不能判断趋势。',evidence:[{id:context.evidence[0].id,quote:'2026-12-01,120'}],limitations:['没有可比基期']}],nextQuestions:['补取上期同口径数据']});
   }});
  assert.equal(result.status,'succeeded');assert.equal(result.artifacts[0].skillId,spec.id);assert.match(result.artifacts[0].body,/BI 导出/);
 }
 assert.equal(methods.size,5);
 const result=await runSelectionAnalysis(selectionAnalyses[0].id,{observations:[{body:'销量120',evidence:'BI'}]},
  {model:{},modelCall:async()=>response({findings:[{conclusion:'爆款',evidence:[{id:'invented',quote:'销量120'}]}]})});
 assert.equal(result.status,'needs_input');assert.equal(result.artifacts.length,0);
});

test('browser acquisition precedes separate analyses and planning has independent deliverables',()=>{
 const c=buildGoalContract({text:'浏览器采集 https://bi.example.com/report 后做市场趋势分析、关键词需求分析'});
 assert(!c.requirements.some(row=>['web.read','web.search','sourcing.1688','evidence.collect'].includes(row.capability)));
 for(const row of c.requirements.filter(row=>row.capability.startsWith('analysis.')))assert.deepEqual(row.dependsOn,['browser.investigate']);
 const planning=buildGoalContract({text:'为角阀做产品策划，不需要视频'});
 assert(!planning.requirements.some(row=>row.capability==='planning.video'));
 assert(planning.requirements.find(row=>row.capability==='planning.review').dependsOn.includes('planning.main'));
 assert(!planning.requirements.some(row=>row.capability.startsWith('image.')));
});

test('planning uses current own facts and does not accept a previous product brief or malformed review',async()=>{
 const options={model:{},modelCall:async()=>response({sections:[{title:'定位',text:'适合家庭更换的角阀。',factQuotes:['黄铜']}],pending:[],issues:[]})};
 const brief=await runProductPlanning('planning.position',{copyBrief:product},options);
 assert.equal(brief.status,'succeeded');
 const changed=await runProductPlanning('planning.main',{copyBrief:{...product,facts:['材质为不锈钢']},observations:brief.artifacts},options);
 assert.equal(changed.status,'needs_input');assert.match(changed.summary,/版本一致/);
 const review=await runProductPlanning('planning.review',{copyBrief:product,observations:brief.artifacts},
  {...options,modelCall:async()=>response({sections:[{title:'复核',text:'核对黄铜声明。',factQuotes:['黄铜']}],issues:'bad-shape'})});
 assert.equal(review.status,'needs_input');
 assert.equal((await runProductPlanning('planning.position',{copyBrief:{...product,confirmed:false}},options)).status,'needs_input');
});

async function setup(t,modelCall){
 const dir=await mkdtemp('/tmp/selection-planning-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const key='MODEL_SECRET_SELECTION_PLANNING',previous=process.env[key];process.env[key]='test-only';
 t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
 const p=await createPlatform(dir,{modelCall:async(model,messages,tools)=>messages.length===1?response('connected'):modelCall(model,messages,tools)});
 const m=await p.workforce.saveModel(null,{name:'分析模型',provider:'api',model:'mock',endpoint:'https://model.example.com/chat',secretEnv:key,timeoutMs:1000});
 await p.workforce.testModel(m.id);await p.pump();await p.flows.saveSettings({...p.flows.view().settings,modelId:m.id});
 return {p,dir};
}

test('a normal product-planning task runs all branches, persists metadata and accepts each file',async t=>{
 const phases=[];
 const {p,dir}=await setup(t,async(_model,messages)=>{
  const context=JSON.parse(messages[1].content);
  if(context.templates)return response(basicFlow({text:'为角阀做产品策划'}));
  assert(context.phase.startsWith('planning.'),JSON.stringify(context));phases.push(context.phase);
  if(context.phase!=='planning.position')assert.match(context.brief,/定位/);
  return response({sections:[{title:context.phase==='planning.position'?'核心定位':'独立方案',text:'根据黄铜事实完成 '+context.phase,factQuotes:['黄铜']}],pending:[],issues:[]});
 });
 const created=await p.create({executionMode:'flow',text:'为角阀做产品策划',templateId:'product-planning',templateRevision:1,requestId:'planning-test'});
 await p.action(created.id,{kind:'inputs',expectedVersion:1,data:{copyBrief:product}});
 for(let i=0;i<8;i++)await p.pump();
 const g=p.goals().find(row=>row.id===created.id);
 assert.equal(g.stage,'review',JSON.stringify(g.flow.nodes.map(n=>({cap:n.capability,status:n.status,error:n.error}))));
 assert.equal(phases.length,6);
 const artifacts=g.artifacts.filter(a=>a.planning);
 assert.equal(artifacts.length,6);assert(artifacts.every(a=>a.requiredForAcceptance));
 const restored=await createPlatform(dir);
 assert.equal(restored.goals().find(row=>row.id===g.id).artifacts.filter(a=>a.planning).length,6);
 await assert.rejects(p.action(g.id,{kind:'complete',expectedVersion:g.version}),/验收|通过/);
 for(const file of g.artifacts.filter(a=>a.requiredForAcceptance))await restored.action(g.id,{kind:'artifact_review',expectedVersion:g.version,artifactId:file.id,artifactRevision:file.artifactRevision,decision:'accept'});
 assert.equal(restored.goals().find(row=>row.id===g.id).stage,'completed');
 await restored.close();
});

test('selection center keeps search-new and history separate, optional data must match day and category',()=>{
 const data=[{kind:'table',id:'export',title:'快照',
 text:'快照日期,类目,商品ID,榜单,排名,上架天数,近7天成交件数\n'+[
  '2026-10-19,花洒,A,搜索榜,12,118,70',
  '2026-10-21,花洒,A,搜索榜,16,120,84',
  '2026-10-21,花洒,A,销量榜,50,120,84',
  '2026-10-19,花洒,A,营销榜,22,118,70',
  '2026-10-21,其他,A,营销榜,2,120,84',
  '2026-10-21,花洒,B,搜索榜,2,21,1',
  '2026-10-21,花洒,C,搜索榜,34,8,180',
  '2026-10-21,花洒,D,搜索榜,30,121,180',
  '2026-10-21,花洒,E,搜索榜,20,,44',
  '2026-10-21,花洒,F,搜索榜,3,10,90',
  '2026-10-21,花洒,F,搜索榜,4,10,88',
  '2026-02-31,花洒,Z,搜索榜,5,19,200'
 ].join('\n')}];
 assert.equal(selectionSignals('正常市场趋势分析',data),null);
 const first=selectionSignals('选品中心，只看搜索新品',data);
 assert.equal(first.history,undefined);
 assert.deepEqual(first.newProducts.examples.map(r=>r.search.item),['B','A']);
 assert.equal(first.newProducts.examples[0].sameDay.length,0);
 assert.deepEqual(first.newProducts.examples[1].sameDay.map(r=>r.board),['销量']);
 assert.equal(first.newProducts.unknownAge,1);assert.equal(first.newProducts.ambiguous,1);
 const second=selectionSignals('达摩盘，只看单榜增长',data);
 assert.equal(second.newProducts,undefined);
 assert.equal(second.history.count,1);assert.equal(second.history.examples[0].rankImprovement,-4);
 assert.equal(second.history.examples[0].sold7dChange,14);
 assert.equal(second.history.ambiguous,1);
 assert(!JSON.stringify(second).includes('dailySales'));
 assert.match(selectionSignals('搜索新品，按搜索排名前50',data).newProducts.basis,/另核/);
});

test('review sample counts remain separate across products and remove sensitive customer fields',async()=>{
 const csv='天猫商品ID,评价内容,消费者昵称,类型,SKU\n123,接口渗漏,隐私信息,评价,单头\n456,接口渗漏,隐私信息,评价,单头\n456,接口渗漏,隐私信息,评价,单头\n456,适配多大的软管,隐私信息,问大家,单头';
 const result=await runSelectionAnalysis('analysis.customer_feedback',{goal:'分析评价与问大家',table:{csv,source:'天猫'}},{model:{},modelCall:async(_,messages)=>{
  const {sampleScope,evidence}=JSON.parse(messages[1].content);
  assert.equal(sampleScope.reviews,2);assert.equal(sampleScope.questions,1);
  assert.equal(sampleScope.duplicates,1);assert.equal(sampleScope.bySku.length,2);
  assert(!JSON.stringify(messages).includes('隐私信息'));
  return response({findings:[{conclusion:'需要复核密封性',evidence:[{id:evidence[1].id,quote:'接口渗漏'}]},
   {conclusion:'购前关心配件，不能归为故障。',evidence:[{id:evidence[2].id,quote:'适配多大的软管'}]}]});
 }});
 assert.equal(result.status,'succeeded');
 assert.match(result.artifacts[0].body,/id=456/);
 assert.deepEqual(result.artifacts[0].citations.map(r=>r.feedbackKind),['使用评价','购前提问']);
 const blocked=await runSelectionAnalysis('analysis.market_trend',{goal:'判断趋势',table:{csv:'日期,买家数\n2026-12-02,1',source:'本店'}},{model:{},modelCall:async(_,messages)=>{
  const {evidence}=JSON.parse(messages[1].content);
  return response({findings:[{conclusion:'增长',evidence:[{id:evidence[0].id,quote:'买家数'}]}]});
 }});
 assert.equal(blocked.status,'needs_input');
});
