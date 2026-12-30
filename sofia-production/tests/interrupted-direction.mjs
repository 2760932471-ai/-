// In-process Worker + synthetic transport only. Recreate the database as it
// stood while the second fetch was in flight, without replaying either call.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as id} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {fixture} from './runtime.mjs';
import live from '../dist/server/index.js';
const legacy=process.env.SF_V35_WORKER?(await import(pathToFileURL(process.env.SF_V35_WORKER))).default:live;
const base='/api/sofia/studio/';
const mural={
 title:'布置玄关，画框和台面会不会碰到一起？',
 idea:'用两张正面示意图，比较挂画下沿和玄关柜台面的位置，提醒观众留心花瓶。',
 subject:'玄关柜',seconds:90,
 lines:[
 '刚搬进新家，你想在进门的位置挂一幅画。',
 '位置选好了，先把玄关柜也画在这面墙上。',
 '同一面墙，看看这两张正面示意图有什么不同。',
 '先看左图，视线跟着画框的下沿慢慢往下走。',
 '把柜面的边缘向旁边延长，画一条细线。',
 '顺着这条线看，画框和柜面有一部分重叠。',
 '再看右图，画框下沿已经在柜面上方。',
 '两张图并排放，差别就在这条边上。',
 '如果准备在台面上摆花瓶，别漏了它。',
 '把花瓶的大致轮廓也标到示意图里。',
 '从正面看看花瓶顶端的位置，再看画框侧边。',
 '换一幅画，记得重新核对边框的外沿。',
 '到现场，还要按实际尺寸再看一遍。',
 '拿着图站在门口，留心画框和台面之间的距离。'
 ]};
const seat={subject:'环抱餐椅',title:'看椅子，先从轮廓看起',seconds:22,
 idea:'从可以看到的结构和位置出发，留意前后两次观察的区别。',
 lines:['选餐椅时，你喜欢什么样的轮廓？','看这把环抱餐椅，先看椅背。','再看看椅座的边缘。','最后回到正面，看看椅子的整体轮廓。']};
const copy=structuredClone;
async function scenario(config,check){
 const {prior=false,split=false,story=seat,delegate=true}=config;
 const {lines,title,subject,idea,seconds}=story;
 let handler=prior?legacy:live;
 const {json,request,env}=fixture({fetch:(...args)=>handler.fetch(...args)});
 const api=(name,b)=>json(base+name,b);
 const sql=(query,...p)=>env.DB.prepare(query).bind(...p);
 const binding='/api/sofia/openai-binding';
 await json(binding,{action:'save',confirmed:true,value:'sk-'+randomBytes(32).toString('hex'),revision:(await json(binding)).revision});
 const model=await json('/api/models',{name:'fixture',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
 const calls=[],fetch=globalThis.fetch;
 let pending,first;
 const snapshot=()=>sql("SELECT * FROM sf8_jobs WHERE state='writing'").first();
 globalThis.fetch=async(url,b)=>{
  assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
  const input=JSON.parse(JSON.parse(b.body).messages.at(-1).content);
  let reply={ok:true};
  if(input.request!=='test_model_connection'){
   calls.push(input.phase);
   if(input.phase==='write_script'){
    first=await snapshot();
    const candidate={title,idea,lines,angleId:'conflict',storyId:'custom',seconds,
     logic:{opening:lines[0],proof:lines[1],answer:lines.at(-1)},
     show:lines.map((line,i)=>({line:i+1,anchor:line.slice(0,9),subject,mode:'shape'})).slice(0,story===mural?2:lines.length)};
    reply={candidates:[candidate]};
   }else if(input.phase==='direct_approved_script'){
    pending=await snapshot();
    if(config.timeout)throw Error('Synthetic timeout');
    if(config.gate)await config.gate();
    reply={shots:input.segments.map(({index})=>({index,subject,props:[],visual:subject+'。从正面看完整的外形。',view:'wide',move:'hold',motion:'still',pose:'show',seconds:4}))};
   }else throw Error('Unexpected request '+input.phase);
  }
  return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(reply)}}],
   usage:{prompt_tokens:11,completion_tokens:22}},{headers:{'x-request-id':'req_synthetic_'+calls.length}});
 };
 try{
  await json('/api/models/'+model.id+'/test',{revision:model.revision});await json('/api/site/pump',{});
  const {employee}=await api('options');
  const {id:brief}=await json('/api/goals',{text:'请做一条介绍家居细节的视频',executionMode:'flow',requestId:id()});
  const {source}=await api('jobs/'+brief),refs={source:source.id,revision:source.revision};
  const values={platform:'快手、线下门店',audience:'新居用户',duration:seconds+' 秒'};
  let count=0;
  for(const [field,value] of Object.entries(values))await api('answer',{...refs,id:brief,field,version:count++,message:id(),value});
  const draft={...refs,...values,timingVersion:1,nonce:id(),discussionId:brief,answerCount:count,
   angle:'conflict',free:true,editorial:15,model:model.id,modelRevision:model.revision,employeeRevision:employee.revision,
   formula:'auto',version:1,confirmed:true,automaticAssets:true,budget:delegate?2:1,delegate,redraft:delegate&&story!==mural,...(split?{stageKey:id()}:{})};
  const plan=await api('plan',draft);
  const entry={...draft,skill:plan.formula,research:plan.research.fingerprint};
  const job=await api('jobs',entry),path='jobs/'+job.id;
  const read=()=>sql('SELECT * FROM sf8_jobs WHERE id=?',job.id).first();
  async function restore(row=pending,{age=400000,state=row.state,mutate}={}){
   const t=JSON.parse(row.data);
   mutate?.(t);
   await sql('UPDATE sf8_jobs SET data=?,updated=?,state=?,issue=NULL WHERE id=?',
    JSON.stringify(t),Date.now()-age,state,job.id).run();
   return api(path);
  }
  if(prior&&process.env.SF_V35_WORKER&&pending){
   const past=await restore();
   assert.equal(past.taskStatus.code,'reconcile');
   assert.match(past.error,/写稿超过/);
   assert.equal(past.editorial.receipts.at(-1).phase,'direct_approved_script');
  }
  handler=live;
  await check({api,sql,env,post:(b,opts)=>request(base+path+'/script',b,opts),path,job,entry,read,restore,calls,first,pending,getPending:()=>pending});
 }finally{globalThis.fetch=fetch}
}

const resume=(j,extra)=>({action:'resume_saved',revision:j.revision,hash:j.editorial.hash,budget:0,nonce:id(),...extra});
const relay=(j,entry,extra)=>({action:'accept_direction',budget:1,revision:j.revision,hash:j.editorial.hash,nonce:entry.nonce,stageKey:entry.stageKey,...extra});
const reject=async r=>{const response=await r;assert.ok([401,403,404,409,422,423].includes(response.status),String(response.status))};
async function assertRecovered(result,original,kind){
 const before=JSON.parse(original.data),d=result.editorial;
 assert.equal(d.phase,kind,result.taskStatus?.detail);
 assert.equal(result.state,'draft');
 assert.deepEqual(result.script,before.script);
 assert.deepEqual(d.approval,before.editorial.approval);
 assert.deepEqual(d.receipts,before.editorial.receipts);
 assert.equal(d.hash,before.editorial.hash);
 assert.equal(d.interruption.calls,0);
 assert.equal(d.interruption.receipt,'pending');
 assert.equal(d.interruption.source,d.receipts[0].sha256);
 assert.equal(result.result,null);
 assert.equal(result.plan.canFilm,kind==='previs');
 assert.match(result.taskStatus.detail,/用量待核对/);
 const resultBoard=result.board||result.study;
 let next=0;
 for(const shot of resultBoard.shots){assert.equal(shot.start,next);next+=shot.frames;assert(!shot.gap)}
 assert.equal(next,before.plan.lengthSeconds*24);
 assert.equal(resultBoard.frames,next);
 assert.equal(resultBoard.shots.map(s=>s.caption).join(''),before.script.lines.join(''));
 assert.equal(!!result.board,kind==='previs');
 assert.equal(!!result.digest,kind==='previs');
 assert.equal(!!result.production,false);
 assert.equal(result.plan.localPreview.extraCalls,0);
 assert.equal(result.plan.localPreview.kind,kind);
 if(kind!=='previs'){
  const {speechCues}=await import('../studio/voice-track.js');
  assert.equal(speechCues(resultBoard).map(s=>s.text).join(''),before.script.lines.join(''));
  assert(!resultBoard.shots.some(s=>s.cast||s.assets));
 }
}
await scenario({story:mural,prior:true},async({api,path,calls,read,post,restore,pending,first,env})=>{
 assert.deepEqual(calls,['write_script','direct_approved_script']);
 const queued=await restore(pending,{age:1200});
 assert.equal(queued.state,'writing');
 assert.equal(queued.taskStatus.code,'working');
 assert(!queued.taskStatus.canResume);
 await reject(post(resume(queued)));
 const early=await restore(first);
 assert(!early.taskStatus.canResume);assert.equal(early.taskStatus.code,'reconcile');
 await reject(post(resume(queued)));
 const stale=await restore();
 assert.equal(stale.taskStatus.canResume,true);
 assert.equal(stale.state,'draft');
 assert.match(stale.taskStatus.detail,/分镜服务/);
 assert.doesNotMatch(stale.taskStatus.detail,/写稿超过/);
 const before=await read();
 const listed=(await api('tasks')).jobs.find(x=>x.id===stale.id);
 assert.deepEqual(listed.taskStatus,stale.taskStatus);
 assert.equal(listed.state,stale.state);
 assert.equal(listed.error,'');
 await api('events');await api(path);
 assert.deepEqual(await read(),before);
 const claim=resume(stale);
 for(const bad of [{hash:'other'},{nonce:pending.nonce},{budget:1},{confirmed:true},{revision:9},{action:'continue_local'}])
  await reject(post({...claim,...bad}));
 await reject(post(claim,{headers:{'oai-authenticated-user-id':'someone-else'}}));
 await reject(post(claim,{headers:{'x-workspace-id':'another'}}));
 await reject(post(claim,{headers:{origin:'https://foreign.invalid'}}));
 env.SOFIA_VIDEO_READ_ONLY='true';
 await reject(post(claim));assert(!(await api(path)).taskStatus.canResume);
 delete env.SOFIA_VIDEO_READ_ONLY;
 for(const state of ['queued','cancelled','rendering','ready','draft']){
  await restore(pending,{state});await reject(post(claim));
 }
 for(const mutate of [
  t=>t.script.lines[0]='已变化的文稿。',t=>t.editorial.approval.hash='x',t=>delete t.editorial.approval,
  t=>t.textOnly=true,t=>t.pair={phase:'pair'},t=>t.production={stage:'master'},t=>t.invalidSources=[1],
  t=>t.pendingAssembly={phase:'build'},t=>t.editorial.receipts[0].status='pending',
  t=>t.editorial.receipts[1].operation=id(),t=>t.editorial.receipts[1].phase='rewrite_and_direct',
  t=>t.editorial.receipts[1].status='received',t=>t.editorial.operations[0].finished=Date.now(),
  t=>t.editorial.current=id(),t=>t.answers.at(-1).value='30 秒',t=>t.revision++,
  t=>t.plan.automaticAssets=false,t=>t.plan.goal+='。内容改变'
 ]){
  await restore(pending,{mutate});await reject(post(claim)).catch(e=>{throw Error(String(mutate),{cause:e})});
 }
 const failed=await restore(pending,{state:'failed'});
 assert.equal(failed.taskStatus.canResume,true);
 await restore();
 const results=await Promise.all([post(claim),post(resume(stale))]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 const winner=(await read()).data;
 const good=JSON.parse(winner).editorial.interruption.nonce;
 assert.equal((await post({...claim,nonce:good})).status,200);
 assert.equal((await read()).data,winner);
 const result=await api(path);
 await assertRecovered(result,pending,'study');
 assert.equal(result.study.layout.shape,'picture');
 assert.equal(result.study.frames,2160);
 assert(result.study.shots.some(x=>x.view==='overlap'));
 assert(result.study.shots.some(x=>x.view==='above'));
 assert(result.study.shots.some(x=>x.prop));
 assert.equal((await api('tasks')).jobs.find(x=>x.id===stale.id).taskStatus.code,'study');
 const turn=await api(path+'/discuss',{revision:1,nonce:id(),text:'第3镜说的是什么？',version:0,mode:'local',budget:0});
 assert.equal(turn.turns.at(-1).shot,3);
 await reject(post(resume(stale)));
 assert.deepEqual(calls,['write_script','direct_approved_script']);
 console.log('PASS · interrupted 90s elevation study, original input, all captions, no new transmissions, same request idempotency, owner/read-only/source/approval guards, two tabs');
});
await scenario({prior:true},async({api,path,calls,read,post,restore,pending})=>{
 const stale=await restore();
 const local=(text,version)=>api(path+'/discuss',{nonce:id(),text,version,mode:'local',revision:1,budget:0});
 await local('先暂停',0);
 assert.equal((await api(path)).taskStatus.code,'waiting');
 await reject(post(resume(stale)));
 assert.equal((await read()).data,pending.data);
 await local('继续制作',1);
 await assertRecovered(await api(path),pending,'previs');
 assert.equal(calls.length,2);
 console.log('PASS · pause acknowledged, conversation can resume without a paid request, 3D timeline verified');
});
await scenario({timeout:true},async({api,job,path,calls,post,pending})=>{
 assert.equal(job.taskStatus.canResume,undefined);
 await assertRecovered(job,pending,'previs');
 await assertRecovered(await api(path),pending,'previs');
 await reject(post(resume(job)));
 assert.equal(calls.length,2);
 console.log('PASS · caught transport failure continues in the same request, pending receipt retained');
});
await scenario({split:true},async({api,job,path,entry,post,read,calls})=>{
 assert.equal(job.taskStatus.handoff,true);
 assert.equal(JSON.stringify(job).includes(entry.stageKey),false);
 assert.equal(JSON.stringify(job).includes('stageKey'),false);
 assert.deepEqual(calls,['write_script']);
 const handoff=await read();
 await reject(post(resume(job)));
 for(const bad of [{stageKey:id()},{budget:0},{revision:2},{hash:'other'},{nonce:id()}])await reject(post(relay(job,entry,bad)));
 await api(path);await api('events');await api('tasks');
 assert.deepEqual(calls,['write_script']);
 const claim=relay(job,entry);
 const results=await Promise.all([post(claim),post(claim)]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 const produced=await api(path);
 assert.equal(produced.editorial.phase,'previs');
 assert.deepEqual(produced.script,job.script);
 assert.deepEqual(produced.editorial.approval,job.editorial.approval);
 assert.equal(produced.editorial.receipts.length,2);
 assert(!JSON.parse((await read()).data).editorial.handoff);
 await reject(post(claim));await reject(post(resume(job)));
 assert.deepEqual(calls,['write_script','direct_approved_script']);
 assert.equal(JSON.parse(handoff.data).editorial.receipts.length,1);
 console.log('PASS · split delegated write and direct, only the original submission, one debit per stage');
});
await scenario({split:true},async({api,job,path,calls,post,read,restore,entry})=>{
 const orphan=await restore(await read(),{mutate:t=>t.editorial.handoff.until=Date.now()-1});
 assert.equal(orphan.taskStatus.canResume,true);
 await reject(post(relay(job,entry)));
 assert.equal((await post(resume(job))).status,200);
 const local=await api(path);
 assert.equal(local.editorial.interruption.receipt,'unsent');
 assert.equal(local.editorial.phase,'previs');
 assert.equal(calls.length,1);
 console.log('PASS · orphan hand-off never spends the second call');
});

await scenario({delegate:false,prior:true},async({api,job,path,calls,post,restore,getPending})=>{
 assert.equal(job.editorial.phase,'review');
 await reject(post(resume(job)));
 await api(path+'/script',{action:'confirm',confirmed:true,revision:job.revision,hash:job.editorial.hash,nonce:id(),budget:1});
 const stale=await restore();
 assert.equal(stale.editorial.approval.by,'user');
 assert.equal((await post(resume(stale))).status,200);
 await assertRecovered(await api(path),getPending(),'previs');
 assert.equal(calls.length,2);
 console.log('PASS · manual approval independent of the original authoring operation');
});
await scenario({story:mural},async({api,path,post,restore,pending,calls})=>{
 const active=await restore(pending,{age:140000});
 assert.equal(active.taskStatus.code,'working');await reject(post(resume(active)));
 const stale=await restore(pending,{age:155000});
 assert(stale.taskStatus.canResume);
 const received=await restore(pending,{mutate:t=>Object.assign(t.editorial.receipts.at(-1),{
  status:'received',request:'req_completed',finish:'stop',input:5,output:11,sha256:'a'.repeat(64)})});
 assert(received.taskStatus.canResume);
 assert.equal((await post(resume(received))).status,200);
 const out=await api(path);
 assert.equal(out.editorial.interruption.receipt,'received');
 assert.deepEqual(out.editorial.receipts,received.editorial.receipts);
 assert.equal(out.editorial.phase,'study');
 assert.doesNotMatch(out.taskStatus.detail,/用量待核对/);
 const hard=await restore(pending,{mutate:t=>t.plan.research.need.hard=true});
 assert.equal((await post(resume(hard))).status,200);
 await assertRecovered(await api(path),pending,'reading');
 assert.equal(calls.length,2);
 console.log('PASS · conservative lease, completed receipt without a saved board, proof required means narration only');
});
{
 const entered=Promise.withResolvers(),release=Promise.withResolvers();
 await scenario({split:true,gate:()=>{entered.resolve();return release.promise}},async({api,path,entry,job,read,post,restore,calls})=>{
  const sending=post(relay(job,entry));
  await entered.promise;
  try{
   const orphan=await restore(await read());
   assert(orphan.taskStatus.canResume);
   assert.equal((await post(resume(orphan))).status,200);
   const saved=await api(path);
   release.resolve();
   assert.equal((await sending).status,200);
   const after=await api(path);
   assert.deepEqual(after.board,saved.board);
   assert.equal(after.digest,saved.digest);
   assert.deepEqual(after.editorial.receipts,saved.editorial.receipts);
   assert.equal(after.editorial.interruption.late.request,'req_synthetic_2');
   assert.equal(after.editorial.interruption.late.output,22);
   assert.doesNotMatch(after.editorial.message,/用量待核对/);
   assert.equal(calls.length,2);
  }finally{release.resolve()}
 });
 console.log('PASS · later answer can only supplement the receipt on the matching version, never replace the preview');
}

{
 const {readFile}=await import('node:fs/promises');
 const src=await readFile(new URL('../studio/voice-film.js',import.meta.url),'utf8');
 const implementation=src.replace("'./studio-voice.js'",JSON.stringify(new URL('../studio/voice-track.js',import.meta.url).href));
 const {paintCaption}=await import('data:text/javascript;base64,'+Buffer.from(implementation).toString('base64'));
 const out=[],ctx={canvas:{width:540,height:960},save(){},restore(){},measureText:s=>({width:s.length*29}),
  createLinearGradient:()=>({addColorStop(){}}),fillText:s=>out.push(s)};
 const text='再看另一边，整幅画都在这张长桌的上方。';
 paintCaption(ctx,text,true);
 assert.equal(out.join(''),text);
 assert.equal(out.length,2);
 assert(out.every(s=>s.length>=4&&!/^[，。]/.test(s)));
 console.log('PASS · two-line study captions retain text and punctuation');
}
