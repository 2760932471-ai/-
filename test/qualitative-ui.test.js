import test from 'node:test';
import assert from 'node:assert/strict';
import {createArtifactReviews} from '../public/artifact-reviews.js';
import {createFlowsUI} from '../public/flows.js';
import {selectionDocument} from '../public/selection-report.js';

const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function reviewGoal(){
 const source={title:'样本原文',quote:'握持时容易打滑',location:'第 2 行'};
 const base={version:1,goalId:'g',status:'draft'};
 const raw={...base,id:'raw',title:'原始记录',taskId:'read',runId:'r1',skillId:'analysis.product_styles',verifiedQuotes:1,citations:[source]};
 const direction={name:'握柄防滑',priority:'优先验证',scenario:'湿手',observation:'打滑',hypothesis:'可能与表面摩擦有关',alternative:'也可能与直径有关',
  test:'保持直径相同，对照两种表面',goWhen:'湿手更稳',stopWhen:'没有差异'};
 const report={...base,id:'report',taskId:'select',runId:'r2',title:'选品建议',body:'1. 选品建议\n先对照验证\n\n5. 依据与判断边界\n仅代表样本',
  opportunity:{qualitative:true,briefing:'先验证握持稳定性 <script>\n下一步　'+direction.test,decision:'verify',directions:[direction],limits:['只代表样本']}};
 const nodes=['analysis.product_styles','analysis.opportunity','result.compile'].map((capability,i)=>({id:['read','select','summary'][i],
  capability,status:'succeeded',runId:'r'+(i+1),title:capability,dependsOn:[],artifactIds:[['raw'],['report'],[]][i]}));
 const supervision={work:[],changes:[],records:{},verdict:{state:'enough',issues:[],responses:[],citations:['e1']}};
 const dispatch={skills:[{id:raw.skillId,name:'款式分析',version:1}],muyajuProcess:{category:'手持花洒',qualitative:true,research:{}}};
 return {id:'g',stage:'review',version:1,text:'哪些产品适合先试？',mode:'flow',artifacts:[raw,report],
  messages:[{role:'coordinator',artifactIds:['report','raw'],text:'交付说明与复核细节',reportVersion:1}],
  flow:{status:'review',nodes,plan:{dispatch},supervision,evidenceChain:{version:1,items:[{id:'report-1',conclusion:'湿手握持',sources:[source]}]}}};
}
function setup(t,g,act=()=>{}){
 const listeners=[],messages=[];
 for(const [key,value] of Object.entries({document:{addEventListener(type,fn){if(type==='click')listeners.push(fn);}},window:{addEventListener(){}}})){
  const previous=globalThis[key];globalThis[key]=value;t.after(()=>{globalThis[key]=previous;});
 }
 const state={goal:g.id,goals:[g],flows:{capabilities:[]}};
 const reviews=createArtifactReviews({state,esc,act,selectionExport:g=>flow.selectionExport(g),toast:message=>messages.push(message)});
 const flow=createFlowsUI({state,esc,badge:esc,expandedPanels:new Set(),drafts:{},discussionUI:{composer:()=>'',modelPicker:()=>'',uploadButton:()=>''}});
 const click=button=>Promise.all(listeners.map(fn=>fn({target:{closest:selector=>selector==='[data-reassess-selection]'?button:null}})));
 return {reviews,flow,click,messages};
}
test('selection lead takes priority over stage reports while keeping citations and per-file review',t=>{
 const g=reviewGoal(),{reviews,flow}=setup(t,g);
 g.artifacts.push({id:'stage',version:1,reportStage:true,status:'draft',title:'阶段选品报告',requiredForAcceptance:false});
 const files=reviews.listing(g),steps=flow.panel(g);
 const chat=flow.discussion(g,(m,g)=>reviews.selectionOutcome(g,m));
 for(const html of [files,steps,chat]){
  assert.match(html,/先验证握持稳定性 &lt;script&gt;/);
  assert.match(html,/data-selection-export/);
  assert.match(html,/data-read-selection="g" data-version="1" data-card="report" aria-haspopup="dialog"/);
  assert.doesNotMatch(html,/data-stage-report-action href=/);
  assert.doesNotMatch(html,/待补证|查看阶段报告|<script>/);
 }
 assert.match(steps,/总控分工与取证计划/);
 assert.match(chat,/方向判断已复核[\s\S]*查看总控交付说明[\s\S]*交付说明与复核细节/);
 assert.doesNotMatch(chat,/证据链|握持时容易打滑/);
 assert.match(steps,/证据链[\s\S]*握持时容易打滑/);
 assert.ok(files.indexOf('保持直径相同')<files.indexOf('交付文件'));
 assert.match(files,/原始记录/);
 assert.match(reviews.detail(g,g.artifacts[1]),/<h3>1. 选品建议<\/h3>[\s\S]*data-artifact-review="accept"/);
 assert.deepEqual(reviews.progress(g),{total:2,passed:0,label:'待逐份验收'});
 g.flow.supervision.verdict={state:'partial',responses:[],issues:['引文有冲突','需要核对 <原文>']};
 for(const html of [reviews.listing(g),flow.panel(g)]){
  assert.match(html,/<details class="selection-issues"><summary>独立复核 · 待补证 2 项[\s\S]*需要核对 &lt;原文&gt;/);
 }
 g.artifacts[1].status='superseded';
 assert.doesNotMatch(reviews.listing(g),/阅读完整报告/);
});
test('没有合格方向也能直接读本轮各站记录、缺口和原因，严格导出仍要求有效引文',async t=>{
 const g=reviewGoal(),{reviews}=setup(t,g);
 g.flow.evidenceChain.items=[];
 g.flow.supervision.verdict={state:'partial',issues:['本款缺少对照'],responses:[]};
 Object.assign(g.artifacts[1].opportunity,{decision:'hold',directions:[],briefing:'暂缓打样'});
 const n={id:'collect',capability:'browser.investigate',runId:'current',status:'succeeded',artifactIds:['a','b','c'],
  reportGaps:['达摩盘尚未核实叶子类目'],reportResearch:{runId:'current',sites:[
   {name:'边界 BI',rows:2,resumed:true,summary:'上新记录仅涵盖已读店铺。'}
  ]}};
 const file=(id,runId,item)=>({id,runId,taskId:n.id,status:'draft',version:1,goalId:'g',
  browserObservation:{siteName:'边界 BI',supervised:true,citations:[{table:1,row:1}],
   quotes:[item+'\t0\tprivate-name'],tables:[[['商品标题','已售','账号名称'],[item,'0','private-name']]]}});
 g.flow.nodes.unshift(n);
 g.artifacts.push(file('a','current','手持花洒 <script>'),file('b','old','旧商品'));
 const edited=file('c','current','已被改写');
 edited.browserObservation.quotes[0]='其他引文';g.artifacts.push(edited);
 assert.match(reviews.selectionOutcome(g,g.messages[0]),/data-read-selection/);
 await assert.rejects(selectionDocument(g),/证据链/);
 const {body}=await selectionDocument(g,{reading:true,api:()=>assert.fail('无方向不得读取或生成图片')});
 assert.match(body,/本款缺少对照/);
 assert.match(body,/达摩盘尚未核实叶子类目/);
 assert.match(body,/边界 BI[\s\S]*已读 2 行[\s\S]*手持花洒 &lt;script&gt;[\s\S]*已售 0/);
 assert.doesNotMatch(body,/private-name|账号名称|旧商品|已被改写|<img|<script>/);
});

test('a final decision can link its own saved observation, never an unrelated run or superseded draft',t=>{
 const g=reviewGoal(),{reviews,flow}=setup(t,g);
 const source={id:'observed',version:1,reportStage:true,partial:true,runId:'collect1',
  status:'draft',title:'阶段选品报告',requiredForAcceptance:false};
 g.artifacts.push(source);
 const node={id:'collect',capability:'browser.investigate',status:'succeeded',runId:'collect1',
  stageArtifactId:source.id,dependsOn:[],artifactIds:[]};
 g.flow.nodes.unshift(node);
 const chat=()=>flow.discussion(g,(m,g)=>reviews.selectionOutcome(g,m));
 assert.doesNotMatch(chat(),/查看阶段报告/);
 assert.match(flow.panel(g),/查看选品报告|data-preview="observed"[^>]*>查看阶段报告/);
 node.runId='collect2';
 assert.doesNotMatch(flow.panel(g),/查看阶段报告/);
 node.runId=source.runId;
 source.status='superseded';
 assert.doesNotMatch(flow.panel(g),/查看阶段报告/);
});

test('reassessing an older study uses its active run and never sends an obsolete or duplicate request',async t=>{
 const g=reviewGoal(),calls=[];
 g.flow.supervision.verdict.state='partial';
 delete g.flow.plan.dispatch.muyajuProcess.qualitative;
 delete g.artifacts[1].opportunity.qualitative;
 const {reviews,flow,click,messages}=setup(t,g,(...args)=>calls.push(args));
 for(const html of [reviews.listing(g),flow.panel(g),flow.discussion(g,()=>'')]){
  assert.match(html,/data-reassess-selection="g" data-version="1" data-node="select" data-run="r2">用现有证据出定性报告/);
 }
 const dataset={reassessSelection:'g',version:'1',node:'select',run:'old'};
 await click({dataset});
 assert.equal(calls.length,0);assert.match(messages[0],/任务已更新/);
 dataset.run='r2';
 await Promise.all([click({dataset}),click({dataset})]);
 assert.deepEqual(calls,[['qualitativeReport',{expectedVersion:1,nodeId:'select',runId:'r2'},'g']]);
 g.text='请逐日核算销量';
 assert.doesNotMatch(reviews.listing(g),/data-reassess-selection/);
});
test('qualitative HTML report uses only published citations and has a fixed decision, comparison and trial structure',async()=>{
 const g=reviewGoal(),o=g.artifacts[1].opportunity;
 o.directions[0].citations=[{quote:'PRIVATE_UNPUBLISHED'}];
 o.directions[0].alternative='直径差异，api_key=SECRET_CANARY';
 const {html}=await selectionDocument(g);
 assert.match(html,/1\. 选品建议[\s\S]*2\. 候选方向[\s\S]*3\. 与现有商品和替代品的比较[\s\S]*4\. 打样验证与供给核对[\s\S]*5\. 依据与判断边界/);
 assert.match(html,/样本观察　打滑[\s\S]*href="#r1"[\s\S]*其他解释[\s\S]*直径差异/);
 assert.match(html,/湿手更稳[\s\S]*没有差异[\s\S]*id="r1"[\s\S]*握持时容易打滑/);
 assert.doesNotMatch(html,/PRIVATE_UNPUBLISHED|SECRET_CANARY|<script>|先补证据/);
});
