// P19. Real site modules and an isolated database with a synthetic model
// transport. Set SF_V33_WORKER to exercise both historical failure paths.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as id} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {fixture} from './runtime.mjs';
import live from '../dist/server/index.js';
import {sfBriefDuration,sfPreference,sfPlan} from '../studio/registry.js';
const old=process.env.SF_V33_WORKER?(await import(pathToFileURL(process.env.SF_V33_WORKER))).default:null;
const v34=process.env.SF_V34_WORKER?(await import(pathToFileURL(process.env.SF_V34_WORKER))).default:null;
const base='/api/sofia/studio/';
for(const [s,want] of [
 ['来条二十八秒的短片','28 秒'],['时长：１２ 秒','12 秒'],['做一个半分钟视频','30 秒'],['请做条视频。片长35s','35 秒'],
 ['片头停留4秒',''],['不要30秒',''],['不超过30秒',''],['15至20秒的短片',''],['参考视频30秒',''],['全片时长45秒','45 秒'],
 ['做条一分钟的视频','60 秒'],['片长1分30秒','90 秒'],['一分半的短片','90 秒'],['请做一条视频，时长 1 分钟 5 秒','65 秒'],
 ['参考视频90秒',''],['开头一分钟',''],['片长一分钟半到两分钟',''],['全片时长91秒',''],['时长1分31秒',''],
 ['拍个4.5秒的视频',''],['15秒或20秒',''],['片长30秒，结尾停顿2秒','30 秒']
])assert.equal(sfBriefDuration(s),want,s);
for(let n=4;n<=90;n++)assert.equal(sfPreference('duration',String(n)),n+' 秒');
const src={platform:'brief',excerpt:'做一个三十秒的短片',title:'标题'};
assert.equal(sfPlan(src).lengthSeconds,30);
assert.equal(sfPlan(src,{duration:'17'}).lengthSeconds,17);
assert.equal(sfPlan(src,{duration:'自动'}).lengthSeconds,undefined);
assert.equal(sfPlan({...src,platform:'sample'}).duration,undefined);
console.log('PASS P19 · duration boundaries, request vs sample, automatic and explicit');
function story(subject,lines,modes,title){
 return {title,lines,idea:'从可以看到的结构和位置出发，留意前后两次观察的区别。',angleId:'conflict',storyId:'custom',seconds:25,
  logic:{opening:lines[0],proof:lines[1],answer:lines.at(-1)},
  show:lines.map((line,i)=>({line:i+1,anchor:line.slice(0,9),subject,mode:modes[i]}))};
}
const modelRow=(index,subject,extra)=>({index,subject,props:[],visual:subject+'。从正面看完整的外形。',view:'wide',move:'hold',motion:'still',pose:'show',seconds:4,...extra});
async function run({prior=false,recovery='',subject,lines,modes,title,over=()=>({}),duration='25 秒',check,goal='请做一条介绍家居细节的视频'}){
 let worker=prior?old:recovery?v34:live;
 const {json,request,env}=fixture({fetch:(...a)=>worker.fetch(...a)});
 const api=(name,b)=>json(base+name,b);
 const binding='/api/sofia/openai-binding';
 await json(binding,{action:'save',confirmed:true,value:'sk-'+randomBytes(32).toString('hex'),revision:(await json(binding)).revision});
 const model=await json('/api/models',{name:'fixture',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
 const posts=[],fetch=globalThis.fetch;
 globalThis.fetch=async(url,b)=>{
  assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
  const input=JSON.parse(JSON.parse(b.body).messages.at(-1).content);
  let reply={ok:true};
  if(input.request!=='test_model_connection'){
   if(!prior&&input.phase==='write_script')
    assert.ok(JSON.parse(b.body).messages[0].content.includes('时长固定 '+parseInt(duration)+' 秒'));
   posts.push(input);
   if(input.phase==='write_script'){
    const candidate=story(subject,lines,modes,title);
    for(const link of candidate.show)link.subject=over(link.line).subject||subject;
    reply={candidates:[candidate]};
   }else if(input.phase==='video_followup')reply={answer:'第1镜：只拍主体，不加道具。第3镜：看已经打开的门，固定机位。第4镜：镜头横移。'};
   else if(input.phase==='direct_approved_script')reply={shots:input.segments.map(s=>modelRow(s.index,subject,over(s.index)))};
   else throw Error('Unexpected request '+input.phase);
  }
  return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(reply)}}],
   usage:{prompt_tokens:1,completion_tokens:2}},{headers:{'x-request-id':'req_synthetic_'+posts.length}});
 };
 try{
  await json('/api/models/'+model.id+'/test',{revision:model.revision});await json('/api/site/pump',{});
  const {employee}=await api('options');
  const {id:brief}=await json('/api/goals',{text:goal,executionMode:'flow',requestId:id()});
  const {source}=await api('jobs/'+brief);
  const refs={source:source.id,revision:source.revision};
  const values={platform:'快手、线下门店',audience:'新居用户',...(!prior?{duration}:{})};
  let count=0;
  for(const [field,value] of Object.entries(values)){
   const b={...refs,id:brief,field,version:count,message:id(),value};
   if(field==='duration'){
    for(const v of ['3秒','91','30.4秒'])assert.equal((await request(base+'answer',{...b,value:v})).status,422);
   }
   const current=await api('answer',b);
   assert.equal(current.answers.at(-1).value,value);
   count++;
  }
  const draft={...refs,...values,...(!prior?{timingVersion:1}:{}),nonce:id(),discussionId:brief,answerCount:count,
   angle:'conflict',free:true,editorial:15,model:model.id,modelRevision:model.revision,employeeRevision:employee.revision,
   formula:'auto',version:1,confirmed:true,automaticAssets:true,budget:2,delegate:true,redraft:true};
  const plan=await api('plan',draft);
  const entry={...draft,skill:plan.formula,research:plan.research.fingerprint};
  if(!prior){
   assert.equal(plan.lengthSeconds,parseInt(duration));
   const changed=await api('plan',{...draft,duration:'20 秒'});
   assert.notEqual(plan.research.fingerprint,changed.research.fingerprint);
   const other={...entry,nonce:id(),duration:'20 秒',research:changed.research.fingerprint};
   assert.equal((await request(base+'jobs',other)).status,422);
   assert.equal(posts.length,0);
  }
  const job=await api('jobs',entry),path='jobs/'+job.id;
  const original=await api(path);
  assert.equal(posts.length,2,original.taskStatus?.detail||original.error);
  assert.equal(original.editorial.approval.by,'delegated');
  assert.equal(original.editorial.receipts.length,2);
  assert.equal(original.script.lines.join(''),lines.join(''));
  if(!prior){
   assert.deepEqual(posts.map(x=>x.duration),[parseInt(duration),parseInt(duration)]);
   assert.equal(original.plan.duration,duration);
  }
  let result=original;
  if(recovery){
   assert.equal(original.editorial.phase,'unsupported',original.taskStatus.detail);
   assert.equal(original.editorial.layoutPolicy,2);
   assert.equal(original.taskStatus.canRebuild,undefined);
   const ask=(text,version,paid=false)=>({mode:paid?'model':'local',budget:paid?1:0,
    ...(paid?{confirmed:true}:{}),nonce:id(),revision:original.revision,text,version});
   const paid=ask('能否保留开始和结论，换一种拍法？',0,true),say=body=>api(path+'/discuss',body);
   const yes=ask('好啊，按这个方案继续吧',1);
   await say(paid);
   if(recovery==='open')await say(yes);
   worker=live;
   const before=await api(path);
   assert.ok(before.taskStatus.canRebuild);
   assert.deepEqual(before.taskStatus,(await api('tasks')).jobs.find(j=>j.id===job.id).taskStatus);
   assert.deepEqual(await api(path),before);
   const resume={nonce:id(),budget:0,revision:before.revision,hash:before.editorial.hash,action:'continue_local'};
   assert.equal((await request(base+path+'/script',{...resume,budget:1})).status,422);
   env.SOFIA_VIDEO_READ_ONLY='true';assert.equal((await request(base+path+'/script',resume)).status,423);delete env.SOFIA_VIDEO_READ_ONLY;
   assert.equal((await request(base+path+'/script',resume,{headers:{'oai-authenticated-user-id':'unrelated'}})).status,404);
   if(recovery==='pause'){
    for(const [i,t] of ['可以继续吗？','我想先看看','先不要继续','现在进度呢？','暂停了吗？'].entries()){
     const response=await say(ask(t,1+i));assert.equal(response.refresh,undefined);
     assert.equal((await api(path)).editorial.phase,'unsupported');
    }
    assert.ok(!(await api(path)).taskStatus.canRebuild);
    assert.equal((await request(base+path+'/script',resume)).status,409);
    yes.version=6;yes.text='继续制作吧';
   }
   if(recovery==='open'){
    const replies=await Promise.all([resume,{...resume,nonce:id()}].map(b=>request(base+path+'/script',b)));
    assert.equal(replies.filter(r=>r.status===200).length,1);assert(replies.some(r=>r.status===409));
   }else{
    const receipt=await say(yes);
    assert(receipt.refresh);assert.match(receipt.turns.at(-1).answer,/预演/);
    assert.deepEqual(await say(yes),receipt);
   }
   result=await api(path);
   assert(!result.taskStatus.canRebuild);
   assert.deepEqual(result.script,original.script);
   for(const key of ['receipts','approval','hash'])assert.deepEqual(result.editorial[key],original.editorial[key]);
   assert.equal(result.editorial.continuation.id,yes.nonce);
   if(recovery!=='pause'){
    assert.equal(result.editorial.continuation.source,paid.nonce);
    assert.equal(result.editorial.continuation.views.length,3);
   }
   assert.equal(posts.length,3);assert.equal(posts[2].phase,'video_followup');
   assert.equal(result.discussion.filter(t=>t.id===yes.nonce).length,1);
   assert.equal((await request(base+path+'/script',{...resume,nonce:id()})).status,409);
  }
  if(prior){
   assert.equal(original.editorial.phase,'unsupported',original.taskStatus.detail);
   worker=live;
   const before=await api(path),feed=(await api('tasks')).jobs.find(j=>j.id===job.id);
   assert.equal(before.taskStatus.canRebuild,true,JSON.stringify(before.taskStatus));
   assert.deepEqual(feed.taskStatus,before.taskStatus);
   assert.deepEqual(await api(path),before);
   const resume={nonce:id(),budget:0,revision:before.revision,hash:before.editorial.hash,action:'continue_local'};
   assert.equal((await request(base+path+'/script',{...resume,hash:'stale'})).status,409);
   result=await api(path+'/script',resume);
   const retry=await api(path+'/script',resume);
   assert.equal(retry.revision,result.revision);
   assert.equal(retry.editorial.hash,before.editorial.hash);
   assert.equal(retry.taskStatus.canRebuild,undefined);
   for(const key of ['approval','receipts'])assert.deepEqual(result.editorial[key],original.editorial[key]);
   assert.deepEqual(result.script,original.script);
   assert.equal(posts.length,2);
  }
  assert.ok(!result.production&&!result.pair);
  await check(result,original);
  if(result.editorial.phase==='previs'){
   assert.ok(result.plan.canFilm);
   assert.equal(result.board.shots.map(x=>x.caption).join(''),lines.join(''));
   assert(result.board.shots.every(s=>!s.gap&&s.cast.length&&s.frames>=48&&s.frames<=432));
   if(!prior)assert.equal(result.board.frames,parseInt(duration)*24);
  }
  console.log('PASS '+(recovery?'P20 '+recovery:'P19')+' ·',prior?(original.board?'saved':'unsaved'):'new',subject,result.editorial.phase,result.board?.frames||0);
 }finally{globalThis.fetch=fetch}
}
const closed={subject:'衣帽间玻璃衣柜',title:'衣物收好后，外面还能看到什么？',
 lines:['柜门关上后，隔板还能看到吗？','看正面，先找出门板的边界。','隔着玻璃，看横向的层板。','挑样品时，关上柜门再看看。','要看清柜里的分层，就从正面看。'],
 modes:['detail','detail','detail','detail','shape'],
 over:i=>({view:i===2||i===3?'detail':'wide',...(i===4?{motion:'doors',pose:'cycle'}:{})}),
 check:(j,o)=>{
  assert.equal(j.editorial.phase,'previs',j.taskStatus.detail);
  assert.deepEqual(j.board.shots.map(x=>x.subject),Array(5).fill('衣帽间玻璃衣柜'));
  assert(j.editorial.observations.filter(x=>/已核对模型位置/.test(x.action)).length>=2);
  if(o!==j&&!o.board)assert.match(o.taskStatus.detail,/缺少口播要求的动作.*部件运动方向/);
 }};
await run(closed);
if(old){
 await run({...closed,prior:true});
 await run({...closed,prior:true,modes:['shape','detail','detail','doors','shape']});
}
await run({subject:'环抱餐椅',title:'餐椅和桌边，先看看相对位置',duration:'27 秒',
 lines:['餐椅摆好后，看椅背的位置。','推回餐椅，注意它移动的方向。','再看看椅子的外轮廓。','看椅背和椅座，从侧面更清楚。'],
 modes:['shape','chair','shape','shape'],
 check:j=>{
  assert.equal(j.editorial.phase,'previs',j.taskStatus.detail);
  assert.equal(j.board.shots[1].motion,'chair');
  assert.equal(j.board.shots[1].pose,'cycle');
  assert.equal(j.board.shots[1].cast[0].to,0);
 }});
await run({...closed,lines:['慢慢关上柜门，演示闭合过程。',...closed.lines.slice(1)],
 check:j=>{assert.equal(j.editorial.phase,'unsupported');assert.ok(!j.plan.canFilm);assert.ok(!j.taskStatus.canRebuild);assert.ok(j.editorial.replan.gaps.length);assert.ok(j.editorial.replan.attempts.length<=4)}});

await run({subject:'卧室衣柜与梳妆区',title:'抽屉的正面在哪里？',duration:'32 秒',
 lines:['看看梳妆区，抽屉在哪里？','拉出抽屉，先看里面。','推回抽屉，正面又是什么样？','回到正面，看齐整的外轮廓。'],
 modes:['shape','drawer','drawer','shape'],
 check:j=>{
  assert.equal(j.editorial.phase,'previs',j.taskStatus.detail);
  assert.deepEqual(j.board.shots.slice(1,3).map(s=>s.pose),['open','close']);
  assert.equal(j.board.shots[1].cast[0].to,j.board.shots[2].cast[0].from);
 }});

for(const [duration,lines] of [
 ['4 秒',['找找椅背。','看这道弧线。']],
 ['43 秒',['看餐椅的形状，你先注意到哪一处？','先看正面，目光沿着椅背的上沿，看看它怎样从中间延伸到两侧。','从侧面看，能看到椅背和座面的相对位置。','绕到背后，再看那条弧线的走向。','最后回到正面，想想平时从哪一个方向看它。']]
]){
 await run({duration,subject:'环抱餐椅',title:'餐椅上的弧线',lines,
  modes:lines.map(()=>'shape'),check:j=>assert.equal(j.editorial.phase,'previs',j.taskStatus.detail)});
}

// The same edition can use a compatible demonstrator for an unspecified
// exemplar. Never substitute the item explicitly identified by the visitor.
const furniture={subject:'四扇高柜',duration:'30 秒',title:'取服务用品时，先看入口在哪',
 lines:['去挑高柜，先看清楚入口在哪里。','从正面看，门板之间有一道竖线。','打开柜门，留意两边的空间。','看看柜门打开后，入口的边界在哪里。'],
 modes:['shape','shape','doors','compare'],
 over:i=>i===1?{props:['插线板']}:i>2?{motion:'doors',pose:i===3?'close':'hold',visual:'正面拍摄，让两个门板留在画面里。'}:{},
 check:j=>{
  assert.equal(j.editorial.phase,'previs',j.taskStatus.detail);
  assert.equal(j.editorial.repairs.extraCalls,0);assert.equal(j.editorial.recast,j.editorial.hash);
  assert(j.board.shots.every(s=>s.subject==='双列联动储物高柜'&&!s.props.length));
  const [a,b]=j.board.shots.slice(-2);
  assert.equal(a.cast[0].to,1);assert.equal(a.cast[0].to,b.cast[0].from);assert.equal(b.cast[0].to,1);
 }};
await run(furniture);
for(const recovery of v34?['open','talk','pause']:[])await run({...furniture,recovery});
await run({...furniture,goal:'请做一条专门展示四扇高柜的视频',check:j=>{
 assert(!j.plan.canFilm);assert(!j.editorial.recast);assert.equal(j.editorial.phase,'unsupported');assert(!j.taskStatus.canRebuild);
}});
// A previously mentioned object is evidence for a later comparison,
// even if the provider proposed an unrelated extra instead of that object.
const paired={subject:'随行帽盒',duration:'36 秒',title:'收起帽盒之前，看哪两个地方',
 lines:['收帽盒时，别漏看两边。','先从上方看盒子的边缘。','找到左右两边，再看看帽盒最宽的位置。',
 '打开柜门，找出两边的位置。','拿帽盒的宽度跟柜门打开后的入口比一比。'],
 modes:['shape','shape','shape','doors','compare'],
 over:i=>i===1?{props:['插线板']}:i<4?{}:{subject:'四扇高柜',motion:'doors',pose:i===4?'close':'hold',visual:'从正面看开启后的入口。'},
 check:j=>{
  assert.equal(j.editorial.phase,'previs',j.taskStatus.detail);
  const [open,compare]=j.board.shots.slice(-2);
  assert.equal(open.cast[0].to,1);
  assert.equal(compare.cast[0].from,1);
  assert.equal(compare.cast[0].to,1);
  assert.equal(compare.view,'wide');
  assert(compare.cast.some(v=>v.id===j.board.shots[0].cast[0].id));
  assert.equal(compare.cast.length,2);
  assert(!j.board.shots.some(s=>s.gap));
 }};
await run(paired);
if(v34)await run({...paired,recovery:'open'});
const narration=['看餐椅时，先找一把跟你家桌边那把相近的。','看正面，留意椅背的两端。','从中间向左右看，外沿是什么形状？',
 '再看看椅背下方，注意轮廓和留空的位置。','来到侧面，找到椅面前面的一条边。','对照刚才正面的印象，这里你最先看到哪一处？',
 '再退开一点，看椅背跟椅面各占了多少位置。','换个角度，看看椅子下面的支撑。','刚才挡在一起的部分，现在分开了吗？',
 '把视线移到椅面两侧的边缘，再看它们和椅背的关系。','如果你想配一张桌子，还可以多想一步。','先看看你家餐厅的入口在哪儿。',
 '日常走进餐厅，最先看到的是椅背，还是椅子的侧面？','把这个方向拍下来，带着照片去店里。','挑餐椅时，记得也从家里常走的方向看一眼。'];
for(const seconds of [60,90]){
 const lines=narration.slice(0,seconds/6-1).concat(narration.at(-1));
 await run({subject:'环抱餐椅',title:'餐椅怎么挑，换个角度再看看',duration:seconds+' 秒',lines,modes:lines.map(()=>'shape'),
  check:j=>{
   assert.equal(j.editorial.phase,'previs',j.taskStatus.detail);assert.equal(j.board.shots.length,lines.length);
   let end=0;for(const shot of j.board.shots){assert.equal(shot.start,end);end+=shot.frames}
   assert.equal(end,seconds*24);
  }});
}
