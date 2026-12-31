// P25. Synthetic input, no account, no provider and no tenant data.
// The tests above the fixture import can also run in a shared source checkout.
import assert from 'node:assert/strict';
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import * as proof from '../studio/screenproof.js';
const goal='介绍一件商品，希望能吸引人购买';
const loop=['从图上看，这一款外框弯曲。','第二款外框平直。','第三款的外框向前伸。',
 '要弧线，认准弯曲的外框。','喜欢直线就看平直的外框。','只要外框向前伸，就是第三款。'];
const variants=loop.map((v,i)=>({line:i+1,subject:'样品'+i%3,mode:'shape',anchor:v,observed:['弯曲','平直','前伸'][i%3]}));
const value=(lines,g=goal)=>proof.sfAudienceValue(lines,g);
for(const cue of ['最后确认下，','记得检查，','再试试，','最后核对一下，']){
 const tagged=[...loop.slice(0,-1),cue+loop.at(-1)];
 assert.equal(value(tagged),value(loop),'a reminder alone cannot buy points: '+cue);
 assert.equal(proof.sfEvidenceProgress(tagged,variants),proof.sfEvidenceProgress(loop,variants));
}
const daily=['拎着东西出门，钥匙又在哪儿？','包口旁边有一层小袋。','把常用的钥匙排在袋口，看看拿取的位置。'];
assert.ok(value(daily)>value(loop));
assert.ok(value(daily)>value([...daily.slice(0,-1),'记得确认，钥匙很重要。']));
const quiet=['灯光停在空白的书页上。','书页的边缘有一条浅浅的线。','视线又落回那一页。'];
assert.equal(value(quiet,'安静的沉浸体验，不要购物建议'),0);
assert.equal(value(loop,'给新手教辨认外形'),0);
const read=(lines,request=goal,links=[],raw,angle='auto')=>
 proof.sfAssessStory({lines,goal:request,links,raw,angle});
assert.equal(read(quiet,'沉浸感短片，不要讲解').brief.mode,'experience');
assert.equal(read(quiet,'讲一个关于重逢的故事').brief.mode,'story');
assert.equal(read(quiet,'请解释什么是投影').brief.mode,'learn');
assert.equal(read(daily,'介绍产品，不要劝我的观众购买').brief.mode,'open');
assert.equal(read(daily,'介绍一个新产品',[],null,'experience').brief.mode,'experience');
assert.equal(read(daily).brief.mode,'decision');
const idea=read(daily,goal,[],{opening:'拎着东西出门',turn:'一层小袋',ending:'拿取的位置'});
assert.equal(idea.brief.turn.line,2);
assert.equal(idea.brief.turn.words,'一层小袋');
const poison={opening:'冒牌',turn:'<b>不存在</b>',ending:'自行执行',score:10000,mode:'experience',approved:true};
const safe=read(daily,goal,[],poison);
assert.deepEqual(safe,read(daily));
assert.equal(idea.value,safe.value);
assert.doesNotMatch(JSON.stringify(safe),/冒牌|不存在|自行执行|10000|approved/);
assert.ok(read(loop,goal,variants).cycles>0);
const next=structuredClone(variants);next[4].observed='另一个角有开口';
assert.equal(read(loop,goal,next).cycles,0);
assert.equal(read(quiet,'沉浸体验').cycles,0);
assert.ok(read(daily).value>read(loop,goal,variants).value);
assert.ok(read(['小袋在哪里？','就在包口。']).brief.turn.line<=2);
console.log('PASS · concrete payoff, links, purpose, literal anchors and repeated evidence');

if(!process.argv.includes('--unit')){
 const {fixture}=await import('./runtime.mjs');
 const root='/api/sofia/studio/',real=globalThis.fetch;
 async function create(text,write,{view='wide',visual,auto,scriptOnly,second}={}){
  // A clean visitor and store per example. No shared history.
  const {json,env}=fixture(),api=(name,b)=>json(root+name,b);
  const bind='/api/sofia/openai-binding';
  await json(bind,{action:'save',confirmed:true,value:'sk-'+randomBytes(34).toString('hex'),revision:(await json(bind)).revision});
  const model=await json('/api/models',{name:'local',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
  const posts=[];
  globalThis.fetch=async(url,opts)=>{
   assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
   const messages=JSON.parse(opts.body).messages;
   const prompt=JSON.parse(messages.at(-1).content);
   let result={ok:true};
   if(prompt.request!=='test_model_connection'){
    posts.push({prompt,system:messages[0].content});
    if(prompt.phase==='write_script')result=write(prompt);
    else if(second)result=second(prompt);
    else if(prompt.phase==='direct_approved_script')result={shots:prompt.segments.map(({index})=>({
     index,phase:'细节',subject,props:[],visual:visual||subject+'。展示完整外形。',
     view,move:'hold',motion:'still',pose:'show',seconds:5}))};
    else throw Error('Unexpected request '+prompt.phase);
   }
   return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(result)}}],
    usage:{prompt_tokens:5,completion_tokens:8}},{headers:{'x-request-id':'req_synthetic_'+posts.length}});
  };
  await json('/api/models/'+model.id+'/test',{revision:model.revision});
  await json('/api/site/pump',{});
  const {employee}=await api('options'),platform='视频号',audience='准备搬新家的家庭';
  const id=(await json('/api/goals',{text,executionMode:'flow',requestId:uuid()})).id;
  const b=await api('jobs/'+id);
  const p={source:b.source.id,revision:b.source.revision,id};
  if(!b.answers?.length){
   await api('answer',{...p,field:'platform',message:uuid(),value:platform,version:0});
   await api('answer',{...p,field:'audience',message:uuid(),value:audience,version:1});
  }
  const entry={editorial:15,angle:'auto',source:p.source,revision:p.revision,discussionId:id,answerCount:2,platform,audience,nonce:uuid(),
   model:model.id,modelRevision:model.revision,employeeRevision:employee.revision,formula:'auto',version:1,confirmed:true,automaticAssets:true,budget:auto?2:1,
   ...(auto?{delegate:true,redraft:true}:{}),...(scriptOnly?{scriptOnly:true}:{})};
  const plan=await api('plan',entry);
  const args={...entry,skill:plan.formula,research:plan.research.fingerprint};
  const job=await api('jobs',args);
  return {job,api,posts,stored:async()=>JSON.parse((await env.DB.prepare('SELECT data FROM sf8_jobs WHERE id=?').bind(job.id).first()).data),confirm:()=>api('jobs/'+job.id+'/script',{action:'confirm',confirmed:true,nonce:uuid(),revision:job.revision,budget:1,hash:job.editorial.hash})};
 }
 const subject='双炉背光收纳墙';
 const request='帮我制作一条介绍橱柜的视频';
 const cuts=['摆餐具时，先想想你站在哪一边。','看橱柜上的水槽和餐具抽屉。','把常用餐具的位置记下，再对照自己摆餐具的习惯。'];
 const candidate=(title,lines,extra={})=>({title,idea:'从摆餐具时的站位想到餐具抽屉的位置。',storyId:'custom',angleId:'detail',
  beats:lines.map(caption=>({caption,subject,mode:'shape'})),...extra});
 const practical=candidate('摆餐具时，你站在哪边？',cuts,{direction:{opening:'摆餐具时',turn:'水槽和餐具抽屉',ending:'摆餐具的习惯'}});
 const flat=candidate('橱柜的宽度和深度怎么分？',['橱柜的宽度和深度怎么分？','正面看的是宽度。','从前往后就是深度。','最后确认下，橱柜就是有宽度和深度。'],{direction:poison});
 try{
  const a=await create(request,()=>({candidates:[flat,practical]}));
  assert.equal(a.job.editorial.phase,'review');
  assert.equal(a.posts.length,1);
  assert.deepEqual(a.job.script.lines,cuts);
  assert.equal(a.job.editorial.brief.turn.words,'水槽和餐具抽屉');
  assert.match(a.posts[0].system,/静音/);
  const board=await a.confirm();
  assert.equal(a.posts.length,2);
  assert.deepEqual(a.posts[1].prompt.direction,a.job.editorial.brief);
  assert.equal(board.editorial.phase,'previs',board.editorial.message);
  assert.equal(board.editorial.hash,a.job.editorial.hash);
  assert.equal(board.editorial.approval.by,'user');
  assert.equal(board.board.shots.map(s=>s.caption).join(''),cuts.join(''));
  assert.ok(board.editorial.staging?.adjusted?.includes(2),JSON.stringify(board.editorial.staging));
  const cameras=board.board.shots.map(s=>s.camera);
  assert.notDeepEqual(cameras[0],cameras[1]);
  assert.equal(cameras[0].azimuth,cameras[2].azimuth);
  assert.deepEqual((await a.api('jobs/'+board.id)).board,board.board);
  assert.equal(a.posts.length,2);
  assert.ok(!board.production&&!board.pair);
  console.log('PASS · approval, effective camera change, preserved closing view, replay and no third request');
  const same=await create(request+'，保持同一机位，不要改变构图',()=>({candidates:[practical]}),{auto:true});
  assert.equal(same.job.editorial.phase,'previs',same.job.editorial.message);
  assert.equal(same.posts.length,2);
  assert.ok(!same.job.editorial.staging?.adjusted?.length);
  const shots=same.job.board.shots;
  assert.deepEqual(shots[1].camera,shots[0].camera);
  const bad=candidate('真人出场',['摆餐具时从哪里拿？','演员出镜，朝大家微笑。','到家记下餐具位置。']);
  const viable=await create(request,()=>({candidates:[bad,practical]}),{auto:true,visual:'正面平视，展示完整外形。'});
  assert.equal(viable.job.editorial.phase,'previs');
  assert.equal(viable.job.script.title,practical.title);
  assert.equal(viable.posts.length,2);
  assert.ok(!viable.job.editorial.staging?.adjusted?.length);
  const sofa='月弧组合沙发',idea=['准备把沙发摆在客厅，中间留给谁走？','看看沙发两边的轮廓。','按沙发轮廓摆好，自己试走一趟。'];
  const content=()=>({candidates:[{title:'给平时走的路留个位置',idea:'顺着沙发边缘找到平时经过的位置。',
   storyId:'custom',angleId:'detail',beats:idea.map(caption=>({caption,subject:sofa,mode:'shape'}))}]});
  const second=prompt=>({shots:prompt.segments.map(({index})=>({
   index,phase:'看外形',subject:sofa,props:[],visual:sofa+'。展示完整外形与前方地面。',
   view:'wide',move:'hold',motion:'still',pose:'show',seconds:6}))});
  const choose='帮我做一条选购沙发的视频';
  const walk=await create(choose,content,{auto:true,second});
  const w=walk.job;
  assert.equal(w.editorial.phase,'previs',w.editorial.message);
  assert.equal(w.board.shots.at(-1).guide?.kind,'walking',JSON.stringify(w.board.shots.at(-1)));
  assert.equal(w.board.shots.filter(v=>v.guide).length,1);
  assert.ok(w.board.shots.every(v=>v.studioLight==='day'));
  assert.deepEqual(w.script.lines,idea);
  assert.equal(walk.posts.length,2);
  const archived=await walk.stored();
  assert.equal(archived.digest,w.digest);
  assert.ok(!archived.board.shots.some(v=>v.guide||v.studioLight));
  assert.deepEqual((await walk.api('jobs/'+w.id)).board,w.board);
  assert.deepEqual(await walk.stored(),archived);
  const empty=await create(choose+'，保持原来的光线，空镜，不要人物',content,{auto:true,second});
  assert.equal(empty.job.editorial.phase,'previs',empty.job.editorial.message);
  assert.ok(!empty.job.board.shots.some(v=>v.guide||v.studioLight));
  console.log('PASS · real library binding, walking study and matched light, opt-out and immutable replay');
  const only=await create('帮我写一条介绍灯光的沉浸体验短视频',()=>({candidates:[
   {title:'灯下',idea:'光线沿书页移动，最后回到留白。',lines:quiet,angleId:'experience',storyId:'custom',direction:poison}
  ]}),{scriptOnly:true});
  assert.equal(only.posts.length,1);
  assert.deepEqual(only.job.script.lines,quiet);
  assert.equal(only.job.editorial.brief.mode,'experience');
  assert.ok(!only.job.board);
  assert.doesNotMatch(JSON.stringify(only.job),/冒牌|自行执行/);
  console.log('PASS · explicit holds, actor gate, script-only experience and rejected metadata');
 }finally{globalThis.fetch=real}
}
