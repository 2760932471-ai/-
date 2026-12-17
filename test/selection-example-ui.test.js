import test from 'node:test';
import assert from 'node:assert/strict';
import {createArtifactReviews} from '../public/artifact-reviews.js';
import {createFlowsUI} from '../public/flows.js';

const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const target={cardId:'card',briefId:null,reviewId:null};
function report(status='idle'){
 const base={version:1,goalId:'goal',status:'draft'};
 const body='### 形成内容方案\n• 主图　展示整体轮廓。\n\n### 待核实清单\n• 核对颜色。';
 const card={...base,id:'card',taskId:'select',runId:'a',title:'选品报告',body,opportunity:{qualitative:true,decision:'verify',
  direction:'便携折叠款',scenario:'收纳',briefing:'拟验证收纳便利性。',concept:{position:'便于收纳',content:{main:'展示整体轮廓。'}}}};
 const summary={...base,id:'sum',taskId:'summary',runId:'b',title:'目标交付汇总',body};
 const nodes=[card,summary].map((a,i)=>({id:a.taskId,runId:a.runId,status:'succeeded',artifactIds:[a.id],capability:['analysis.opportunity','result.compile'][i]}));
 const dispatch={employeeId:'flow-muyaju-selection',muyajuProcess:{channelGuide:'muyaju'}};
 const sources=[{title:'资料',quote:'可折叠'}];
 const flow={nodes,plan:{dispatch},evidenceChain:{version:1,items:[{id:'card-1',sources,conclusion:'折叠后收纳'}]}};
 const artifacts=[card,summary];
 if(status!=='idle')flow.selectionExample={...target,status,jobId:'art',model:'测试图片模型',prompt:'产品图 <script> 不包含任何文字'};
 if(status==='succeeded')artifacts.push({...base,id:'illustration',imageJobId:'art',selectionExample:{...target},requiredForAcceptance:false});
 return {id:'goal',version:1,text:'评估便携折叠款',mode:'flow',stage:'review',artifacts,flow};
}

function actionDataset(page){
 const tag=page.match(/<button[^>]*data-selection-example=[^>]*>/)[0];
 return Object.fromEntries([...tag.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([,name,value])=>[name.replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),value]));
}

function setup(t,g,api,confirm=()=>true){
 const previous={document:globalThis.document,window:globalThis.window},listeners=[],notices=[];
 globalThis.document={addEventListener(type,fn){if(type==='click')listeners.push(fn);}};
 globalThis.window={addEventListener(){},confirm};
 t.after(()=>Object.assign(globalThis,previous));
 const state={goals:[g],goal:g.id,images:{}};
 const toast=message=>notices.push(message);
 const reviews=createArtifactReviews({state,esc,toast,thumbnail:id=>'<div data-image-thumbnail="'+id+'"></div>'});
 createFlowsUI({state,esc,toast,api});
 const click=button=>Promise.all(listeners.map(fn=>fn({target:{closest:selector=>selector==='[data-selection-example]'?button:null}})));
 return {state,reviews,click,notices};
}

test('current selection and compilation place the generated example and its prompt beneath the content proposal',t=>{
 const g=report('succeeded'),{reviews}=setup(t,g);
 for(const file of g.artifacts.slice(0,2)){
  const page=reviews.detail(g,file);
  assert.match(page,/形成内容方案[\s\S]*内容方案示例图[\s\S]*非商品实拍[\s\S]*data-image-thumbnail="art"[\s\S]*查看原图与下载 PNG[\s\S]*待核实清单/);
  assert.match(page,/查看生图提示词[\s\S]*&lt;script&gt;/);
  assert.doesNotMatch(page,/<script>|data-selection-example=/);
 }
 assert.match(reviews.listing(g),/data-image-view="art">查看方案示例图/);
 assert.equal(reviews.progress(g).total,2);
 g.artifacts[2].status='superseded';
 assert.doesNotMatch(reviews.detail(g,g.artifacts[0]),/data-image-view="art"/);
 assert.doesNotMatch(reviews.detail(g,{...g.artifacts[1],id:'old',status:'superseded'}),/selection-example/);
});

test('pending images never gate text, and offline previews do not offer a paid request',t=>{
 const g=report('running'),{reviews,state}=setup(t,g);
 const text=reviews.detail(g,g.artifacts[0]);
 assert.match(text,/正在生成示例图[\s\S]*核对颜色/);
 assert.doesNotMatch(text,/data-selection-example=/);
 g.flow.selectionExample.status='failed';
 assert.match(reviews.detail(g,g.artifacts[0]),/重新生成示例图/);
 state.images.previewOnly=true;
 assert.doesNotMatch(reviews.detail(g,g.artifacts[0]),/data-selection-example=/);
});

test('only a confirmed request for the current revision and job can retry, and duplicate clicks cannot enqueue another call',async t=>{
 const g=report('unknown'),calls=[],prompts=[];
 let accept=false,finish;
 const {reviews,click}=setup(t,g,(route,options)=>{calls.push([route,JSON.parse(options.body)]);return new Promise(resolve=>{finish=resolve;});},
  question=>{prompts.push(question);return accept;});
 const page=reviews.detail(g,g.artifacts[0]);
 assert.match(page,/核对模型用量/);
 const dataset=actionDataset(page);
 await click({dataset:{...dataset,job:'obsolete'}});
 assert.equal(prompts.length,0);
 await click({dataset});
 assert.match(prompts[0],/已计费/);
 assert.equal(calls.length,0);
 accept=true;
 const pending=click({dataset});
 await click({dataset});
 assert.deepEqual(calls,[['images/selection-example',{goalId:'goal',version:1,...target,previousJobId:'art',confirmed:true}]]);
 finish();await pending;
});

test('详情页仅可引用本轮主图单独补图，过期引用和已撤回的图片不可用',async t=>{
 const g=report('succeeded'),calls=[];
 Object.assign(g.flow.selectionExample,{kind:'main',subject:'便携折叠款'});
 g.artifacts[2].selectionExample.kind=g.artifacts[2].outputKind='main';
 g.flow.selectionDetail={...target,kind:'detail',status:'failed',mainJobId:'art',jobId:'long',subject:'便携折叠款'};
 const {reviews,click}=setup(t,g,(route,opts)=>calls.push([route,JSON.parse(opts.body)]));
 const page=()=>reviews.detail(g,g.artifacts[0]);
 assert.match(page(),/商品主图[\s\S]*商品详情页图[\s\S]*重新生成详情页图/);
 const dataset=actionDataset(page());
 await click({dataset:{...dataset,mainJob:'obsolete'}});
 assert.equal(calls.length,0);
 await click({dataset});
 assert.deepEqual(calls,[['images/selection-example',{goalId:'goal',version:1,...target,
  kind:'detail',mainJobId:'art',previousJobId:'long',confirmed:true}]]);
 g.flow.selectionDetail.subject='另一款商品';
 assert.doesNotMatch(page(),/重新生成详情页图/);
 g.artifacts[2].status='superseded';
 assert.doesNotMatch(page(),/data-image-view="art"|重新生成详情页图/);
});

test('主图失败时详情页等待，用户一次确认可补两张图片',async t=>{
 const g=report('failed'),calls=[],prompts=[];
 g.flow.selectionExample.kind='main';
 const {reviews,click}=setup(t,g,(_route,opts)=>calls.push(JSON.parse(opts.body)),question=>{prompts.push(question);return true;});
 const page=reviews.detail(g,g.artifacts[0]);
 assert.match(page,/重新生成主图和详情页图[\s\S]*需先取得本轮主图/);
 assert.equal(page.match(/data-selection-example=/g).length,1);
 await click({dataset:actionDataset(page)});
 assert.match(prompts[0],/最多调用两次/);
 assert.deepEqual(calls,[{goalId:'goal',version:1,...target,previousJobId:'art',confirmed:true,pair:true}]);
});

test('old reports can request an example without rerunning analysis or the browser',t=>{
 const g=report(),{reviews}=setup(t,g);
 assert.match(reviews.detail(g,g.artifacts[0]),/data-selection-example="goal"[^>]*data-job=""[^>]*>生成主图和详情页图/);
 g.paused=true;
 assert.doesNotMatch(reviews.detail(g,g.artifacts[0]),/data-selection-example=/);
});

test('a reviewed product example appears only in its current compilation, never in the earlier concept draft',t=>{
 const g=report('succeeded'),{reviews}=setup(t,g);
 g.flow.plan.dispatch.planning=true;
 g.skillData={copyBrief:{confirmed:true,productName:'折叠款',source:'样品记录',facts:['可折叠'],opportunityId:'card'}};
 for(const key of ['position','review']){
  const kind='planning.'+key;
  const planning={kind,opportunityId:'card',briefId:key==='position'?null:'position',factsVersion:'first',
   sections:[{factQuotes:['可折叠']}],strategy:{position:'在狭小空间中收纳'}};
  g.artifacts.push({id:key,goalId:'goal',version:1,runId:key,taskId:key,status:'draft',planning});
  g.flow.nodes.push({id:key,runId:key,status:'succeeded',capability:kind,artifactIds:[key]});
  g.flow.evidenceChain.items.push({id:key+'-1',conclusion:'已核实可折叠',sources:[{title:'样品记录',quote:'可折叠'}]});
 }
 const final={...target,briefId:'position',reviewId:'review'};
 Object.assign(g.flow.selectionExample,final);
 g.artifacts[2].selectionExample=final;
 assert.doesNotMatch(reviews.detail(g,g.artifacts[0]),/data-image-view=/);
 assert.match(reviews.detail(g,g.artifacts[1]),/data-image-view="art"/);
 g.flow.nodes.at(-1).status='pending';
 assert.doesNotMatch(reviews.detail(g,g.artifacts[1]),/data-image-view=/);
});
