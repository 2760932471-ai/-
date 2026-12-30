// P19. Real site modules and an isolated database with a synthetic model
// transport. Set SF_V33_WORKER to exercise both historical failure paths.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as id} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {fixture} from './runtime.mjs';
import live from '../dist/server/index.js';
import {sfBriefDuration,sfPreference,sfPlan} from '../studio/registry.js';
const old=process.env.SF_V33_WORKER?(await import(pathToFileURL(process.env.SF_V33_WORKER))).default:null;
const base='/api/sofia/studio/';
for(const [s,want] of [
 ['来条二十八秒的短片','28 秒'],['时长：１２ 秒','12 秒'],['做一个半分钟视频','30 秒'],['请做条视频。片长35s','35 秒'],
 ['片头停留4秒',''],['不要30秒',''],['不超过30秒',''],['15至20秒的短片',''],['参考视频30秒',''],['全片时长45秒',''],
 ['拍个4.5秒的视频',''],['15秒或20秒',''],['片长30秒，结尾停顿2秒','30 秒']
])assert.equal(sfBriefDuration(s),want,s);
for(let n=4;n<=43;n++)assert.equal(sfPreference('duration',String(n)),n+' 秒');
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
async function run({prior=false,subject,lines,modes,title,over=()=>({}),duration='25 秒',check}){
 let worker=prior?old:live;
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
   if(input.phase==='write_script')reply={candidates:[story(subject,lines,modes,title)]};
   else if(input.phase==='direct_approved_script')reply={shots:input.segments.map(s=>modelRow(s.index,subject,over(s.index)))};
   else throw Error('Unexpected request '+input.phase);
  }
  return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(reply)}}],
   usage:{prompt_tokens:1,completion_tokens:2}},{headers:{'x-request-id':'req_synthetic_'+posts.length}});
 };
 try{
  await json('/api/models/'+model.id+'/test',{revision:model.revision});await json('/api/site/pump',{});
  const {employee}=await api('options');
  const {id:brief}=await json('/api/goals',{text:'请做一条介绍家居细节的视频',executionMode:'flow',requestId:id()});
  const {source}=await api('jobs/'+brief);
  const refs={source:source.id,revision:source.revision};
  const values={platform:'快手、线下门店',audience:'新居用户',...(!prior?{duration}:{})};
  let count=0;
  for(const [field,value] of Object.entries(values)){
   const b={...refs,id:brief,field,version:count,message:id(),value};
   if(field==='duration'){
    for(const v of ['3秒','44','30.4秒'])assert.equal((await request(base+'answer',{...b,value:v})).status,422);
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
  console.log('PASS P19 ·',prior?(original.board?'saved':'unsaved'):'new',subject,result.editorial.phase,result.board?.frames||0);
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
