// Synthetic jobs only. Exercise the real HTTP boundaries, not a table of
// product names in the coordinator. No personal tasks or paid traffic.
import assert from 'node:assert/strict';
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {fixture} from './runtime.mjs';
import current from '../dist/server/index.js';

const previous=process.env.SF_PREVIOUS_STUDIO?(await import(pathToFileURL(process.env.SF_PREVIOUS_STUDIO))).default:null;
const base='/api/sofia/studio/',other={headers:{'oai-authenticated-user-id':'other-person'}};
const solve=async({prior=false,prompt='做一条选家具的避坑视频',main='双片支撑餐桌',side='环抱餐椅',index=4,
 end='请坐一坐，看看双腿能不能往前伸。',issue='缺少真人试坐的实拍素材，无法核实伸腿空间。',withSeat=true,
 alternative,copybook,expectedCalls=2}={})=>{
 let worker=prior?previous:current;
 const {json,env,request}=fixture({fetch:(...args)=>worker.fetch(...args)});
 const api=(p,b,o)=>json(base+p,b,o),calls=[];
 const deny=async(p,b,status,o)=>assert.equal((await request(base+p,b,o)).status,status,p);
 const bind='/api/sofia/openai-binding';
 await json(bind,{action:'save',confirmed:true,value:'sk-'+randomBytes(34).toString('hex'),revision:(await json(bind)).revision});
 const model=await json('/api/models',{name:'test',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
 const lines=copybook||['选桌子时，你会先看哪里？','先看桌面下方的支撑。','再从侧面看看它和座位的相对位置。',end];
 if(index!==4)[lines[index-1],lines[3]]=[end,lines[index-1]];
 const story={title:copybook?'从侧面看轮廓':'坐下之前，先看桌下',lines,idea:copybook?'通过不同方位看清外形。':'请观众按打算坐的位置检查桌下空间。',angleId:'conflict',storyId:'custom',
  logic:{opening:lines[0],proof:lines[1],answer:lines.at(-1)},
  show:lines.map((line,i)=>({line:i+1,anchor:line.slice(0,8),subject:main,mode:'shape'}))};
 const impossible={title:'谁先笑出声？',lines:['两个人相视一笑。','一个抬起头来问，另一个侧过脸来听。','猜猜他们在笑什么。'],idea:'一段双人表演。',angleId:'conflict',storyId:'custom'};
 globalThis.fetch=async(url,opts)=>{
  assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
  const q=JSON.parse(JSON.parse(opts.body).messages.at(-1).content);
  let reply={ok:true};
  if(q.request!=='test_model_connection'){
   calls.push(q);
   if(q.phase==='write_script')reply={candidates:[story,impossible]};
   else if(q.phase==='direct_approved_script'){
    reply={shots:q.segments.map(({index:i})=>({index:i,phase:'介绍外形',subject:main,
     props:i===index&&withSeat?[side]:[],motion:'still',pose:'show',view:'wide',move:'push',seconds:5,
     visual:i===index?(withSeat?side+'朝向'+main+'，从侧面展示座面与前方支撑之间的空间，只标明检查位置。':main+'的正面外轮廓。'):main+'的整体轮廓清楚入镜。',
     ...(i===index?{missing:issue,...(alternative?{alternative}:{})}:{})}))};
   }else if(q.phase==='video_followup'){
    if(q.question.includes('中断'))throw Error('mock lost receipt');
    reply={answer:'建议先拍整体，再从侧面看。'};
   }else throw Error('unexpected '+q.phase);
  }
  return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(reply)}}],
   usage:{prompt_tokens:1,completion_tokens:2}},{headers:{'x-request-id':'req_synthetic_'+calls.length}});
 };
 await json('/api/models/'+model.id+'/test',{revision:model.revision});await json('/api/site/pump',{});
 const {employee}=await api('options');
 const id=(await json('/api/goals',{text:prompt,executionMode:'flow',requestId:uuid()})).id;
 const b=await api('jobs/'+id),platform='视频号、抖音',audience='购置家具的家庭';
 const p={source:b.source.id,revision:b.source.revision,id,field:'platform',message:uuid(),value:platform,version:0};
 await api('answer',p);
 await api('answer',{...p,field:'audience',message:uuid(),value:audience,version:1});
 const draft={editorial:15,angle:'conflict',free:true,source:p.source,revision:p.revision,discussionId:id,answerCount:2,
  platform,audience,nonce:uuid(),model:model.id,modelRevision:model.revision,employeeRevision:employee.revision,
  formula:'auto',version:1,confirmed:true,automaticAssets:true,delegate:true,redraft:true,budget:2};
 const plan=await api('plan',draft);
 const v=await api('jobs',{...draft,skill:plan.formula,research:plan.research.fingerprint});
 const path='jobs/'+v.id,load=()=>api(path),feed=async()=> (await api('tasks')).jobs.find(a=>a.id===v.id);
 const raw=async()=>JSON.parse((await env.DB.prepare('SELECT data FROM sf8_jobs WHERE id=?').bind(v.id).first()).data);
 const replace=val=>env.DB.prepare('UPDATE sf8_jobs SET data=? WHERE id=?').bind(JSON.stringify(val),v.id).run();
 worker=current;
 const j=await load();
 assert.equal(calls.length,expectedCalls,j.editorial.message);
 assert.equal(j.editorial.receipts.length,expectedCalls);
 assert.deepEqual(j.taskStatus,(await feed()).taskStatus);
 return {v,j,raw,path,feed,load,calls,env,api,deny,replace,request,index};
};
const a=await solve();
const ready=(j,index)=>{
 assert.equal(j.editorial.phase,'previs',j.editorial.message);assert.equal(j.plan.canFilm,true);
 assert.equal(j.board.shots.length,4);
 assert.equal(j.assetUse?.kind,'full',JSON.stringify(j.assetUse));
 assert.equal(j.assetUse.segments.length,j.board.shots.length);
 for(const {index:i,items} of j.assetUse.segments)
  assert.deepEqual(items.map(x=>x.id),j.board.shots[i-1].cast.map(a=>a.id));
 assert.deepEqual(j.editorial.inspectionReview.fixed,[index]);
 const s=j.board.shots[index-1];
 assert.equal(s.guide.kind,'seated');
 assert.equal(s.camera.pitch,8);assert.ok(!s.gap);
 assert.match(j.editorial.message,/请现场试坐/);
 const seat=s.cast.find(c=>c.id===s.guide.seat);
 assert.ok(seat.at[1]>=s.guide.edge+s.guide.near+495);
 assert.equal(j.board.shots.filter(x=>x.guide).length,1);
 assert.equal(j.board.shots.map(s=>s.caption).join(''),j.script.lines.join(''));
};
ready(a.j,a.index);
const second=await solve({index:3,main:'黑陶石纹餐桌',side:'粉杏弧背餐椅'});
ready(second.j,second.index);
assert.notEqual(second.j.board.shots[2].guide.seat,a.j.board.shots[3].guide.seat);
assert.notEqual(second.j.board.shots[2].guide.near,a.j.board.shots[3].guide.near);
console.log('PASS • self-check, two different measured assemblies, chair facing, no fixed shot index');
for(const negative of [{prompt:'做一条选家具的视频，必须真人试坐并实拍。'},
 {issue:'缺少真人实拍和实测尺寸。'},{issue:'缺少真人实拍和模型绑定。'},
 {end:'选之前，先把桌面和支撑的造型看明白。'},{withSeat:false}]){
 const {j}=await solve(negative);
 assert.equal(j.editorial.phase,'unsupported',JSON.stringify(negative));
 assert.equal(j.plan.canFilm,false);
 assert.ok(!j.board?.shots?.some(s=>s.guide));assert.ok(!j.taskStatus.canRebuild);
}
console.log('PASS • no substitute for promised performance, dimensions, missing geometry or unrelated captions');

{
 // A different subject, a different line, no seated rig, optional
 // footage only. A bad suggestion must not relax the constraint.
 const main='浮光格栅岛台',screen={prompt:'制作一条介绍岛台的视频',main,withSeat:false,
  copybook:['选岛台，先从哪里观察？','先从正面看岛台的轮廓。','走到另一边，再看侧面。','从侧面看看岛台的完整外形。'],
  issue:'原先设想的介绍人没有真人出镜素材。'};
 const alternative={subject:main,props:[],visual:main+'居中，完整轮廓入镜，缓慢推近。',view:'wide',move:'push',pose:'show',motion:'still'};
 const {j}=await solve({...screen,alternative});
 assert.equal(j.editorial.phase,'previs',j.editorial.message);
 assert.equal(j.board.shots.at(-1).visual,alternative.visual);
 assert.deepEqual(j.editorial.reframed.alternate,[4]);
 assert.equal(j.assetUse.kind,'full');assert(!j.study);
 assert.equal(j.assetUse.segments[3].items[0].name,main);
 assert.deepEqual(j.script.lines,screen.copybook);
 for(const invalid of [{alternative:{...alternative,subject:'不同的主体'}},{alternative,issue:'缺少尺寸实测和真人出镜素材。'},
  {alternative,prompt:'做一条介绍岛台的视频，要求真人出镜。',expectedCalls:1}]){
  const {j}=await solve({...screen,...invalid});assert.equal(j.editorial.phase,'unsupported');
 }
 console.log('PASS • alternate view of another subject in the same response, no dropped commitments');
}
{
 const {j}=await solve({end:'到店时，看看这两个位置之间的空隙够不够。',issue:'缺少现场人物实拍。'});
 assert.equal(j.editorial.phase,'previs',j.editorial.message);
 assert.equal(j.board.shots.at(-1).guide.kind,'relation');
 console.log('PASS • relative positions only, no invented human result');
}
if(previous){
 const {v,j,raw,path,load,calls,env,api,deny,replace}=await solve({prior:true});
 assert.equal(v.editorial.phase,'unsupported');
 assert.equal(j.taskStatus.canRebuild,true);
 const retained=await raw();
 const action={nonce:uuid(),action:'continue_local',revision:j.revision,hash:j.editorial.hash,budget:0};
 const op=path+'/script';
 await deny(op,action,404,other);await deny(op,{...action,budget:1},422);
 for(const change of [t=>t.editorial.approval.hash='invalid',t=>t.overrides={4:'manual'},
  t=>t.pair={phase:'pair'},t=>t.editorial.receipts.at(-1).status='pending',t=>t.editorial.inspectionReview={fixed:[]}]){
  const t=structuredClone(retained);change(t);await replace(t);
  assert.ok(!(await load()).taskStatus?.canRebuild);
  await deny(op,action,409);
 }
 const altered=structuredClone(retained);altered.script.title+='？';await replace(altered);await deny(op,action,409);
 await replace(retained);
 const [one,two]=await Promise.all([api(op,action),api(op,action)]);
 const r=await load();ready(r,4);
 assert.ok([one,two].some(x=>x.revision===r.revision));
 assert.equal(r.revision,j.revision+1);
 assert.deepEqual(r.script,j.script);assert.deepEqual(r.editorial.receipts,j.editorial.receipts);
 assert.deepEqual(r.editorial.approval,j.editorial.approval);
 assert.deepEqual(r.board.shots.slice(0,3),j.board.shots.slice(0,3));
 assert.deepEqual(r.changes.at(-1).previous.board.shots,v.board.shots);
 assert.equal((await api(op,action)).revision,r.revision);await deny(op,{...action,nonce:uuid()},409);
 assert.equal(calls.length,2);
 console.log('PASS • old approval and cast, only one auto-resume, no charge, competing tabs, no write on GET');
}
{
 const {path,j,load,calls,env,api,deny,raw,feed}=await solve();
 const original=await raw();
 const url=path+'/discuss';
 const ask=(text,version=0,paid=false)=>({text,nonce:uuid(),revision:j.revision,mode:paid?'model':'local',
  version,budget:paid?1:0,...(paid?{confirmed:true}:{})});
 const b=ask('第 4 镜卡住了吗？');
 await deny(url,b,404,other);
 for(const workspace of ['default','muyaju'])await deny(url,b,403,{headers:{'x-workspace-id':workspace}});
 env.SOFIA_VIDEO_READ_ONLY='true';await deny(url,b,423);delete env.SOFIA_VIDEO_READ_ONLY;
 for(const text of ['  ','<b>x</b>','abc@invalid.test','密钥：测试','a'.repeat(501)])await deny(url,ask(text),422);
 await deny(url,{...b,revision:99},409);
 await deny(url,{...b,budget:1},422);
 const reply=await api(url,b);
 assert.match(reply.turns[0].answer,/三维坐姿/);
 assert.equal(reply.turns[0].shot,4);
 assert.deepEqual(await api(url,b),reply);
 await deny(url,{...b,text:'另一条'},409);
 await deny(url,ask('版本已旧'),409);
 const feedback=ask('先看局部\n再看整体',1);
 await api(url,feedback);assert.equal((await load()).discussion[1].text,feedback.text);
 assert.equal(calls.length,2);
 const paid=ask('还有什么表达方法？',2,true);
 await deny(url,{...paid,confirmed:false},422);await deny(url,{...paid,budget:0},422);
 const answer=await api(url,paid);
 assert.equal(answer.turns[2].status,'received');assert.equal(calls.length,3);
 assert.deepEqual(await api(url,paid),answer);assert.equal(calls.length,3);
 assert.equal(calls.at(-1).history.length,2);
 assert.equal(JSON.stringify(calls.at(-1)).includes('req_synthetic_'),false);
 const lost=ask('模拟中断',3,true);
 const failed=await api(url,lost);
 assert.equal(failed.turns[3].status,'unconfirmed');
 const count=calls.length;await api(url,lost);assert.equal(calls.length,count);
 await api(url,ask('有几镜？',4));
 const opinion=await api(url,ask('我想把第 4 镜改成特写',5));
 assert.equal(opinion.turns.at(-1).suggestion,true);
 assert.equal((await load()).discussion.length,6);
 assert.equal((await feed()).discussion,undefined);assert.deepEqual(await raw(),original);
 console.log('PASS • follow-up persistence, no implicit model call, explicit opt-in, replay, disconnect, task/account/space isolation');
}
