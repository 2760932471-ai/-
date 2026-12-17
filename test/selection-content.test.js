import test from 'node:test';
import assert from 'node:assert/strict';
import {customerSelection,customerDownload} from '../public/selection-report.js';

function current(){
 const card={id:'c',goalId:'g',version:1,status:'draft',taskId:'task',runId:'run',opportunity:{
  decision:'verify',qualitative:true,direction:'湿手换挡',subject:'手持花洒',
  directions:[{subject:'手持花洒',name:'湿手换挡',scenario:'洗头冲水',test:'同水压对照两款花洒',path:'new',priority:'优先验证'},
   {name:'其他候选',subject:'浴室柜'}],
  concept:{position:'单手选挡',content:{
   detail:['首屏展示换挡位置','次屏标注切换方向','末屏说明限制','附屏放大按键'],
   main:'旧提案的主图',sku:'选项名按手柄区分',video:['水流近景','手指移动','出水特写'],faq:'如何选挡？待回样确认。',
   imageBrief:'仅供生图的提示词'
  },pending:['实测换挡阻力']}
 }};
 const muyajuProcess={channelGuide:'muyaju',scopeSource:'employee',category:'卫浴五金',qualitative:true};
 const items=[{id:'c-1',conclusion:'换挡',sources:[{title:'达摩盘',quote:'花洒'}]}];
 const nodes=[{id:'task',capability:'analysis.opportunity',status:'succeeded',runId:'run',artifactIds:['c']}];
 return {id:'g',mode:'flow',version:1,stage:'review',text:'哪些可打样',artifacts:[card],
  flow:{plan:{dispatch:{muyajuProcess}},nodes,evidenceChain:{version:1,items}}};
}

test('content companion keeps every screen and shot, labels drafts and escapes all copy',async()=>{
 const goal=current();
 goal.artifacts[0].opportunity.concept.content.faq+='<script>alert(1)</script>';
 const file=await customerDownload(goal,'plan');
 assert.match(file.type,/text\/html/);
 const html=await file.text();
 for(const s of ['形成内容方案','待实物核验','详情页逐屏策划','第 4 屏','附屏放大按键','主图','旧提案的主图','SKU 选择','选项名按手柄区分',
  '视频分镜','镜头 3','出水特写','消费者答疑','如何选挡','待核实清单','实测换挡阻力','单手选挡','&lt;script&gt;'])
  assert.ok(html.includes(s),s);
 assert.doesNotMatch(html,/其他候选|浴室柜|仅供生图的提示词|<script>|<img /);
 assert.match(customerSelection(goal).report.plan[1][1],/逐屏策划.+主图.+SKU.+视频分镜.+答疑.+待核实/);
});

test('a small sample gets concrete scoped draft actions, never a plan for a hold or stale handoff',async()=>{
 const goal=current();
 delete goal.artifacts[0].opportunity.concept;
 goal.flow.supervision={verdict:{state:'partial'}};
 const html=await (await customerDownload(goal,'plan')).text();
 assert.match(html,/样本待补证/);
 for(const s of ['洗头冲水','手持花洒','同水压对照两款花洒','第 3 屏','镜头 3','问答 2'])assert.ok(html.includes(s),s);
 goal.artifacts[0].opportunity.decision='hold';
 assert.equal(customerSelection(goal).plan,undefined);
 await assert.rejects(customerDownload(goal,'plan'),/暂缓/);
 goal.flow.refreshNodes=['task'];
 await assert.rejects(customerDownload(goal,'plan'),/首选方向/);
});

test('real planning uses only the current reviewed branches, with no fallback to draft assets',async()=>{
 const goal=current();
 goal.flow.plan.dispatch.planning=true;
 await assert.rejects(customerDownload(goal,'plan'),/复核/);
 const fact='花洒样品有换挡按键';
 goal.skillData={copyBrief:{confirmed:true,opportunityId:'c',productName:'手持花洒',source:'样品记录',facts:[fact]}};
 for(const [key,copy] of [['position','按键操作'],['detail','用侧视图展示按键'],['review','按键在左侧吗？以实物方向为准。']]){
  const kind='planning.'+key;
  goal.flow.nodes.push({id:key,capability:kind,status:'succeeded',runId:'run',artifactIds:[key]});
  goal.artifacts.push({id:key,goalId:'g',version:1,status:'draft',taskId:key,runId:'run',
   planning:{kind,opportunityId:'c',factsVersion:'v1',briefId:'position',strategy:{position:'已核定位'},
    sections:[{role:key==='review'?'answer':key,factQuotes:[fact]}],pending:['复核实际套装']}});
  goal.flow.evidenceChain.items.push({id:key+'-1',conclusion:copy,sources:[{title:'样品记录',quote:fact}]});
 }
 const html=await (await customerDownload(goal,'plan')).text();
 assert.match(html,/已核定位[\s\S]+用侧视图展示按键[\s\S]+按键在左侧吗[\s\S]+复核实际套装/);
 assert.doesNotMatch(html,/旧提案的主图|选项名按手柄区分|手指移动|实测换挡阻力/);
 goal.artifacts.at(-1).planning.factsVersion='v2';
 await assert.rejects(customerDownload(goal,'plan'),/复核/);
});

test('an unavailable or unapproved illustration cannot replace the written plan or leak the raw image',async()=>{
 const goal=current(),target={cardId:'c',briefId:null,reviewId:null};
 goal.flow.selectionExample={...target,jobId:'j',subject:'手持花洒',status:'succeeded',visualReview:'mismatch'};
 goal.artifacts.push({goalId:'g',version:1,status:'draft',imageJobId:'j',selectionExample:target});
 const calls=[];
 const api=async name=>{calls.push(name);throw Error('expired');};
 await customerDownload(goal,'plan',api);
 assert.equal(calls.length,0);
 goal.flow.selectionExample.visualReview='passed';
 const html=await (await customerDownload(goal,'plan',api)).text();
 assert.equal(calls[0],'images/jobs/j/image');
 assert.doesNotMatch(html,/<img |expired/);
 assert.match(html,/主图/);
});
