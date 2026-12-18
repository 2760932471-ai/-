import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createImages} from '../src/images.js';
import {imageRoles} from '../public/image-routing.js';
import {selectionExampleState} from '../public/selection-example.js';

const base={goalId:'goal',runId:'current',taskId:'card',version:2,status:'draft'};
const target={cardId:'report',briefId:null,reviewId:null};
const png=await readFile(new URL('../scripts/fixtures/muyaju/white.png',import.meta.url),'base64');
const model={id:'render',revision:1,enabled:true,provider:'openai',model:imageRoles.delivery.model};
function harness({models=[model],outcome,reviewExample}={}){
 const opportunity={decision:'verify',direction:'旅行收纳夹',scenario:'小包收纳',
  handoff:{evidence:['原始记录 TEST_QUOTE'],supplyChecks:['采购 TEST_COST']},
  concept:{content:{imageBrief:'手指拉开夹子，浅色木桌。https://example.com/TEST_URL。私密 api_key=TEST_VALUE。'}}};
 const card={...base,id:target.cardId,opportunity};
 const dispatch={muyajuProcess:{channelGuide:'muyaju'}};
 const g={id:base.goalId,text:'测试方向 TEST_TEXT',stage:'review',version:2,mode:'flow',artifacts:[card],messages:[],
  flow:{plan:{dispatch},nodes:[{id:'card',runId:base.runId,capability:'analysis.opportunity',status:'succeeded',artifactIds:[card.id]}],
  evidenceChain:{version:2,items:[{id:'report-1',sources:[{title:'原始资料',quote:'TEST_QUOTE'}]}]}}};
 const d={goals:[g],imageModels:models,imageJobs:[]},calls=[];
 const images=createImages({reviewExample,getData:()=>d,transaction:async fn=>fn(d),imageReady:()=>true,files:{save:async()=>{},read:async()=>png},
  selectImageSkill:async()=>assert.fail('unexpected skill discovery'),imageCall:async(c,r)=>{
   calls.push({model:c.model,prompt:r.prompt});
   if(outcome)throw Object.assign(Error('error'),{outcome});
   return {base64:png};
  }});
 const queue=()=>images.queueSelectionExample(d,g);
 const manual=(change={})=>images.requestSelectionExample({goalId:g.id,version:g.version,confirmed:true,previousJobId:null,...target,...change});
 return {d,g,card,images,queue,manual,calls};
}

test('选品主图优先用当前工作空间的商品图模型，提示词只传构图字段',async()=>{
 for(const creative of [null,{...model,id:'creative',model:imageRoles.creative.model}]){
  const {queue,images,d,g,calls}=harness({models:[model,creative].filter(Boolean)});
  queue();queue();
  assert.equal(d.imageJobs.length,1);
  const {jobId,prompt}=selectionExampleState(g);
  assert.match(prompt,/旅行收纳夹[\s\S]*手指拉开夹子/);
  assert.doesNotMatch(prompt,/TEST_|https?:|api_key/);
  await images.pump();
  assert.deepEqual(calls,[{model:model.model,prompt}]);
  assert.equal(d.imageJobs.length,2);
  assert.equal(d.imageJobs[0].outputKind,'detail');
  assert.equal(d.imageJobs[0].mainJobId,jobId);
  assert.doesNotMatch(d.imageJobs[0].prompt,/TEST_|https?:|api_key/);
  assert.equal(selectionExampleState(g).status,'succeeded');
  assert.equal((await images.image(jobId)).base64,png);
  g.artifacts[0].status='superseded';
  assert.equal(selectionExampleState(g),undefined);
  await assert.rejects(images.image(jobId),/方案已更新/);
 }
});

test('排队后切换默认服务不会把主图自动传给另一图片服务',async()=>{
 const creative={...model,id:'creative',model:imageRoles.creative.model};
 const {queue,d,images}=harness({models:[creative]});
 queue();
 d.imageModels.unshift(model);
 await images.pump();
 assert.equal(d.imageJobs.length,2);
 assert.equal(d.imageJobs[0].config.id,creative.id);
 assert.equal(d.imageJobs[0].mainJobId,d.imageJobs[1].id);
});

test('no automatic charge for text only, an existing drawing step, unbound employee, opt out, stale or scheduled tasks',()=>{
 for(const change of [g=>g.text='分析后只要文字',g=>g.text='不要生成示例图',g=>g.text='先不出图',
  g=>g.text='No images please',g=>g.initiative={},g=>g.paused=true,g=>g.flow.nodes.push({capability:'image.main'}),
  g=>g.flow.plan.dispatch.muyajuProcess={},g=>g.flow.evidenceChain.version=1,g=>g.artifacts[0].partial=true]){
  const {g,queue,d}=harness();change(g);queue();assert.equal(d.imageJobs.length,0,String(change));
 }
});

test('只要文字时不显示等待主图的缺图提示',()=>{
 const {queue,g,d}=harness();g.text='选品只要文字，不要图片';queue();
 assert.equal(d.imageJobs.length,0);
 assert.equal(selectionExampleState(g).status,'idle');
 assert.equal(selectionExampleState(g,'detail'),undefined);
});

test('legacy reports allow a manually confirmed illustration with no arbitrary prompt, and stale jobs cannot run',async()=>{
 const {g,d,images,calls,manual,card}=harness();
 assert.equal(selectionExampleState(g).status,'idle');
 await assert.rejects(manual({confirmed:false}),/确认/);
 await assert.rejects(manual({cardId:'another'}),/更新/);
 await manual({prompt:'TEST_INJECTION'});
 assert.doesNotMatch(d.imageJobs[0].prompt,/TEST_INJECTION/);
 await assert.rejects(manual(),/更新/);
 card.status='revision_requested';
 await images.pump();
 assert.equal(calls.length,0);
 assert.equal(d.imageJobs[0].status,'failed');
});

test('an uncertain response is not automatically charged again and a missing model leaves the text usable',async()=>{
 const {g,d,images,calls,manual,queue}=harness({models:[],outcome:'unknown'});
 queue();
 assert.equal(g.flow.selectionExample.status,'unavailable');
 assert.equal(d.imageJobs.length,0);
 d.imageModels.push(model);
 const {jobId}=await manual();
 await images.pump();queue();await images.pump();
 assert.equal(g.flow.selectionExample.status,'unknown');
 assert.equal(calls.length,1);
 assert.equal(g.stage,'review');
 await assert.rejects(manual(),/更新/);
 await manual({previousJobId:jobId});
 await assert.rejects(manual({previousJobId:jobId}),/更新/);
 assert.equal(d.imageJobs.length,2);
});

function specificExample(options){
 const h=harness(options);
 const subject='手持花洒';
 const citations=[{location:'第 3 行 · 字段 商品,支付买家数',quote:'手持花洒多档,10~50'}];
 const process=h.g.flow.plan.dispatch.muyajuProcess;
 Object.assign(process,{category:'卫浴五金',scopeSource:'employee',qualitative:true});
 Object.assign(h.card.opportunity,{subject,qualitative:true,directions:[{subject,name:subject+'单手切换',citations}],
  scenario:'抽屉里放着毛衣',concept:{content:{imageBrief:'主角改成毛衣',main:'展示毛衣'}}});
 h.g.flow.evidenceChain.items[0].sources=[{...citations[0],title:'市场排行'}];
 return h;
}

test('画面突出手中道具或看图结果不确定时拦截图片，只保留文字，不再自动计费',async()=>{
 for(const verdict of ['mismatch','uncertain','failure']){
  let checks=0;
  const {g,d,images,calls,queue}=specificExample({reviewExample:async(goal,subject,base64,guard)=>{
   checks++;
   assert.equal(goal.id,'goal');
   assert.equal(subject,'手持花洒');
   assert.equal(base64,png);
   guard();
   if(verdict==='failure')throw Error('vision model unavailable');
   return verdict;
  }});
  queue();
  const state=selectionExampleState(g);
  assert.match(state.prompt,/手持花洒.*唯一视觉主体/);
  assert.doesNotMatch(state.prompt,/毛衣|抽屉|TEST_|10~50/);
  await images.pump();queue();await images.pump();
  assert.equal(checks,1);
  assert.equal(calls.length,1);
  assert.equal(d.imageJobs.length,1);
  assert.equal(d.imageJobs[0].failureKind,'invalid_result');
  assert.equal(state.status,'failed');
  assert.equal(state.visualReview,verdict==='mismatch'?'mismatch':'uncertain');
  assert.match(state.message,/文字报告保留/);
  assert.equal(g.stage,'review');
  assert.equal(g.artifacts.length,1);
  await assert.rejects(images.image(state.jobId));
 }
});

test('可核对的实物才可生成，未配置看图模型不会谎称已复核',async()=>{
 for(const result of ['passed','unavailable']){
  const {g,images,queue}=specificExample({reviewExample:result==='passed'?async()=>result:undefined});
  queue();
  await images.pump();
  const state=selectionExampleState(g);
  assert.equal(state.status,'succeeded',state.message);
  assert.equal(state.visualReview,result);
  assert.equal(state.subject,'手持花洒');
  assert.match(g.artifacts.at(-1).body,result==='passed'?/主体已核对/:/未启用看图复核/);
 }
});

test('暂缓、跨品类、引用与主体不一致、未完成复核时均不排队出图',()=>{
 for(const change of [
  (g,o)=>o.decision='hold',(g,o)=>o.subject='毛衣',(g,o)=>delete o.subject,
  (g,o)=>o.directions[0].citations[0].quote='柜内分解片,10~50',
  g=>g.flow.supervision={verdict:{state:'partial'}}
 ]){
  const {g,card,queue,d}=specificExample();
  change(g,card.opportunity);queue();
  assert.equal(d.imageJobs.length,0,String(change));
 }
});

function partialSink(){
 const h=specificExample();
 const {flow}=h.g,siteId='agent-browser-sycm',subject='水槽单品';
 const ref={siteId,title:'生意参谋',source:'市场排行',location:'第 3 行 · 字段 商品,支付买家数,类目',
  quote:'厨房不锈钢大单槽,10~50,水槽单品'};
 const direction='厨房大单槽安装尺寸验证';
 Object.assign(flow.plan.dispatch.muyajuProcess,{kitchenSinks:true,
  research:{sweep:true,sources:[{id:siteId,sweep:true,subject:'product',category:subject}]}});
 Object.assign(h.card.opportunity,{subject,direction,reviewedDecisions:true,directions:[
  {candidateId:'candidate1',priority:'优先验证',subject,name:direction,citations:[ref]}]});
 flow.evidenceChain.items[0].sources=[structuredClone(ref)];
 flow.supervision={verdict:{state:'partial',decisions:[{id:'candidate1',decision:'support'}]}};
 return h;
}

test('旧任务水槽首选缺另一站时，只可在确认后按同一引用补主图和详情页图',async()=>{
 const {g,manual,d,images,calls}=partialSink();
 assert.equal(selectionExampleState(g).status,'idle');
 assert.equal(d.imageJobs.length,0);
 await assert.rejects(manual({confirmed:false,pair:true}),/确认/);
 await manual({pair:true});
 await images.pump();
 assert.equal(calls.length,1);
 assert.match(calls[0].prompt,/主体为水槽单品[\s\S]*大单槽构型[\s\S]*只展示槽体/);
 assert.doesNotMatch(calls[0].prompt,/10~50|生意参谋|TEST_|毛衣|手持花洒/);
 assert.equal(g.flow.selectionExample.status,'succeeded');
 assert.equal(g.flow.selectionDetail.status,'queued');
 assert.equal(g.flow.selectionDetail.mainJobId,g.flow.selectionExample.jobId);
 assert.equal(g.flow.supervision.verdict.state,'partial');
 assert.equal(g.artifacts.at(-1).requiredForAcceptance,false);
 assert.match(g.artifacts.at(-1).body,/选品仍待补证/);
});

test('待补证仍须首选商品在原引文和复核中一致，拒绝时不泄露引文且不调用图片服务',async()=>{
 for(const change of [
  (f,o)=>o.decision='hold',(f,o)=>o.directions[0].priority='暂缓',
  (f,o)=>o.directions[0].name='另一款',(f,o)=>o.directions[0].subject='手持花洒',
  (f,o)=>o.directions[0].citations[0].quote='另一产品,10~50,水槽单品',
  (f,o)=>o.crossChecks=[{verdict:'conflict'}],
  f=>f.supervision.verdict.decisions[0].decision='reject',
  f=>f.evidenceChain.items[0].sources[0].location='不同页',
  f=>f.plan.dispatch.muyajuProcess.research.sources=[],
  (f,o)=>{const ref={title:'搜索词',location:'搜索记录',quote:'热度'};
   f.evidenceChain.items[0].sources=[ref];o.directions[0].citations.push(ref);}
 ]){
  const {g,card,queue,d,manual}=partialSink();
  change(g.flow,card.opportunity);
  queue();
  await assert.rejects(manual({pair:true}),/选品方案/);
  assert.equal(d.imageJobs.length,0,String(change));
 }
 const {queue,g,images,calls}=partialSink();
 queue();
 assert.equal(g.flow.selectionExample.status,'queued');
 g.flow.evidenceChain.items[0].sources[0].quote='已更新';
 await images.pump();
 assert.equal(calls.length,0);
 assert.equal(g.flow.selectionExample.status,'failed');
});
