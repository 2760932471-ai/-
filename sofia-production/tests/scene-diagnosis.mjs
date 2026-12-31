// Isolated Worker with synthetic input. The optional baseline is imported locally.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as id} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fixture} from './runtime.mjs';
import live from '../dist/server/index.js';
const legacy=process.env.SF_V36_WORKER?(await import(pathToFileURL(process.env.SF_V36_WORKER))).default:live;
// Exercise the private validator with damaged copies of otherwise valid
// storyboards. Only repository source is run, never a stored user script.
const checkStudy=runInNewContext(readFileSync(new URL('../studio/study.js',import.meta.url),'utf8')+'\nsfCheckStudy',
 {sfCreative:{voice:s=>s.lines.join('')},sfEntityName:x=>typeof x==='string'&&x.length>1});
function damage(job,mutations){
 const source={board:structuredClone(job.study),script:job.script,editorial:{hash:job.editorial.hash}};
 assert(checkStudy(source,job.study).ok);
 for(const mutate of mutations){
  const next=structuredClone(job.study);
  mutate(next);
  assert(!checkStudy(source,next).ok,'unexpected pass for '+String(mutate));
 }
}
const base='/api/sofia/studio/';
const wall={
 title:'上方分格的接缝落在哪里？',solo:'悬挂双门柜',
 idea:'对照两种分门方式，看上方悬挂双门柜的接缝与工作台中心的相对位置。',
 subject:'悬挂双门柜和工作台的正面图',seconds:30,
 lines:[
 '站在工作台正中间，抬头看看上面的悬挂双门柜。',
 '第一张图，左右两扇一样宽，先找中间的接缝。',
 '从门缝往下看，正对着工作台的中心。',
 '换成一宽一窄两扇门，接缝就偏到一边了。',
 '看悬挂双门柜和工作台的正面图，对照一下两种分法。'
 ],anchors:['站在工作台正中间','左右两扇一样宽','正对着工作台的中心','一宽一窄两扇门','悬挂双门柜和工作台的正面图']};
async function scenario(config,check){
 const {prior=false,split=false,story=wall,delegate=true}=config;
 const {lines,title,subject,idea,seconds}=story;
 let handler=prior?legacy:live;
 const {json,request,env}=fixture({fetch:(...args)=>handler.fetch(...args)});
 const api=(name,b)=>json(base+name,b);
 const sql=(query,...p)=>env.DB.prepare(query).bind(...p);
 const binding='/api/sofia/openai-binding';
 await json(binding,{action:'save',confirmed:true,value:'sk-'+randomBytes(32).toString('hex'),revision:(await json(binding)).revision});
 const model=await json('/api/models',{name:'fixture',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
 const calls=[],fetch=globalThis.fetch;
 globalThis.fetch=async(url,b)=>{
  assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
  const input=JSON.parse(JSON.parse(b.body).messages.at(-1).content);
  let reply={ok:true};
  if(input.request!=='test_model_connection'){
   calls.push(input.phase);
   if(input.requested){
    calls[calls.length-1]='design';
    reply={designs:input.requested.map(({name})=>({name,mount:'wall',parts:[
     ['box',0,250,0,700,500,100,'ash'],['box',-178,250,name===subject?560:56,342,480,12,'walnut'],['box',178,250,56,342,480,12,'walnut']
    ]}))};
   }else if(input.phase==='write_script'){
    const candidate={title,idea,lines,angleId:'conflict',storyId:'custom',seconds,
     logic:{opening:lines[0],proof:lines[1],answer:lines.at(-1)},
     show:lines.map((line,i)=>({line:i+1,anchor:story.anchors[i],subject:i===1?story.solo:subject,mode:'shape'}))};
    reply={candidates:[candidate]};
   }else if(['direct_approved_script','diagnose_board'].includes(input.phase)){
    reply={shots:input.segments.map(({index})=>({index,subject:index===2?story.solo:subject,props:[],visual:subject+'。从正面看整体和接缝。',view:'wide',move:'hold',motion:'still',pose:'show',seconds:4}))};
    if(input.phase==='diagnose_board'){
     assert(input.issues.length>0&&input.issues.every(x=>x.index&&x.reason));
     if(config.unknown)throw Error('Disconnected');
     reply.designs=config.invalid?[]:[{name:subject,mount:'counter',parts:[
      ['cy',0,9,0,180,18,180,'walnut'],['cy',0,135,0,16,234,16,'brass'],
      ['bar',0,136,0,-60,221,0,4,'brass'],['bar',0,133,0,65,194,0,4,'brass'],
      ['ball',-60,221,0,21,21,21,'ash'],['ball',65,194,0,21,21,21,'ash'],['ball',0,252,0,26,26,26,'ash']]}];
     for(const shot of reply.shots)shot.visual=subject+'的轮廓完整入镜，底座与枝杈在同一个画面里。';
    }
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
   formula:'auto',version:1,confirmed:true,automaticAssets:true,budget:delegate?2:1,delegate,redraft:delegate,...(config.consult?{consultOnce:true,budget:3,consultKey:id()}:{}),...(split?{stageKey:id()}:{})};
  const plan=await api('plan',draft);
  const entry={...draft,skill:plan.formula,research:plan.research.fingerprint};
  const job=await api('jobs',entry),path='jobs/'+job.id;
  let reply=job;
  const read=()=>sql('SELECT * FROM sf8_jobs WHERE id=?',job.id).first();
  if(job.taskStatus?.handoff)reply=await api(path+'/script',{action:'accept_direction',budget:1,revision:job.revision,hash:job.editorial.hash,nonce:entry.nonce,stageKey:entry.stageKey});
  let saved=await api(path);
  if(prior&&process.env.SF_V36_WORKER&&saved.offerDesign?.length){
   const {revision,digest,model,offerDesign:names}=saved;
   saved=await api(path+'/design',{revision,digest,confirmed:true,allowDesign:true,names,model:model.id,modelRevision:model.revision});
  }
  const previous=await read();
  handler=live;
  const details=()=>api(path);
  const post=(b,opts)=>request(base+path+'/script',b,opts);
  await check({entry,reply,api,sql,env,request,post,path,job,saved,previous,details,read,calls});
 }finally{globalThis.fetch=fetch}
}
const claim=(j,addition)=>({nonce:id(),budget:0,hash:j.editorial.hash,revision:j.revision,action:'continue_local',...addition});
async function reject(p){
 const r=await p;
 assert([401,403,404,409,422,423].includes(r.status),'got '+r.status);
}
function validate(j,old){
 assert.equal(j.taskStatus.code,'study',j.taskStatus.detail);
 assert.equal(j.editorial.phase,'study');
 assert(!j.taskStatus.canRebuild&&!j.taskStatus.canResume&&!j.plan.canFilm&&!j.offerDesign&&!j.board&&!j.digest);
 assert.equal(j.study.fps,24);assert.equal(j.study.frames,j.plan.lengthSeconds*24);
 assert.equal(j.study.shots.map(s=>s.caption).join(''),j.script.lines.join(''));
 assert(j.study.shots.every((s,i,seq)=>s.start===(i?seq[i-1].start+seq[i-1].frames:0)));
 assert.equal(j.study.shots.at(-1).start+j.study.shots.at(-1).frames,j.study.frames);
 assert.deepEqual(j.editorial.diagnosis.checked,j.study.shots.map(s=>s.index));
 assert.equal(j.editorial.diagnosis.extraCalls,0);
 assert.match(j.editorial.diagnosis.output,/^[0-9a-f]{64}$/);
 if(j.study.layout.kind==='axis'){
  const {even,offset}=j.study.layout.examples;
  assert.equal(even.edges[1],(even.reference[0]+even.reference[1])/2);
  assert.notEqual(offset.edges[1],even.edges[1]);
  assert.equal(even.axis,offset.axis);
  assert.deepEqual(j.study.shots.map(s=>s.view),['both','even','even','offset','both']);
 }
 if(old){
  assert.deepEqual(j.script,old.script);
  for(const k of ['receipts','hash','approval','screen'])assert.deepEqual(j.editorial[k],old.editorial[k]);
  assert.equal(j.revision,old.revision+1);
  assert.deepEqual(j.designReceipt,old.designReceipt);
  assert.deepEqual(j.workshop,old.workshop);
  if(old.board){
   assert.deepEqual(j.study.shots.map(s=>[s.start,s.frames,s.caption]),old.board.shots.map(s=>[s.start,s.frames,s.caption]));
   assert.equal(j.changes.at(-1).previous.digest,old.digest);
   assert.deepEqual(j.changes.at(-1).previous.board,old.board);
  }
 }
}
if(process.env.SF_V36_WORKER)await scenario({prior:true,split:true},async({saved,api,path,previous,calls,details,post,sql,env,read})=>{
 const old=JSON.parse(previous.data);
 assert.equal(old.editorial.phase,'unsupported');assert.equal(old.revision,2);
 assert.equal(old.editorial.revision,1);assert.ok(old.editorial.rechecked);
 assert.ok(old.workshop.rows.length);assert(old.workshop.events.some(e=>e.reason?.includes('间距过大')));
 assert.deepEqual(calls,['write_script','direct_approved_script','design']);
 const first=await details(),body=claim(first);
 assert.equal(first.taskStatus.canRebuild,true);
 assert.deepEqual((await api('tasks')).jobs.find(x=>x.id===first.id).taskStatus,first.taskStatus);
 assert.equal((await read()).data,previous.data);
 await reject(post(body,{headers:{'oai-authenticated-user-id':'outside'}}));
 for(const edit of [{revision:1},{budget:1},{hash:'other'},{confirmed:false}])await reject(post({...body,...edit}));
 env.SOFIA_VIDEO_READ_ONLY='1';
 assert.ok(!(await details()).taskStatus.canRebuild);await reject(post(body));delete env.SOFIA_VIDEO_READ_ONLY;
 const set=async t=>sql('UPDATE sf8_jobs SET data=? WHERE id=?',JSON.stringify(t),first.id).run();
 for(const tamper of [
  t=>t.editorial.receipts.at(-1).status='pending',t=>t.editorial.approval.hash='changed',t=>t.editorial.approval.revision++,
  t=>t.designReceipt=null,t=>t.unsavedShapes=[{}],t=>t.plan.lengthSeconds++,t=>t.board.shots[2].start++,
  t=>t.pair={phase:'pair'},t=>t.overrides={1:'other'},t=>t.acceptedAt=1,t=>t.preview={},
  t=>t.script.lines[0]='changed',t=>t.script.title+='改动',t=>t.digest='wrong',
  t=>t.workshop.rows[0].sha='changed',t=>t.plan.goal='明确要求实拍现场，不允许示意图',
  t=>t.plan.research.need.hard=true,t=>t.editorial.screen.pending=[{line:1,reason:'缺少演员'}]]){
  const t=structuredClone(old);tamper(t);await set(t);await reject(post(body));
  assert.deepEqual(JSON.parse((await read()).data),t);
 }
 await set(old);
 const twin=claim(first),responses=await Promise.all([post(body),post(twin)]);
 assert.equal(responses.filter(r=>r.ok).length,1);
 const winner=responses[0].ok?body:twin;
 const done=await details();validate(done,old);
 assert.equal(done.editorial.diagnosis.groups[0].steps.length,4);
 damage(done,[
  j=>j.layout.examples.even.edges[1]++,j=>j.layout.examples.offset.edges[1]=150,
  j=>j.layout.examples.even.axis++,j=>j.layout.examples.offset.reference[1]-=12,
  j=>j.layout.fixture='other',j=>j.layout.kind='unknown',j=>j.frames++,
  j=>j.shots[1].start++,j=>j.shots.pop(),j=>j.shots[0].caption+='bad',
  j=>j.shots[3].view='even',j=>j.shots[1].mode='reference',j=>j.readingTrack=[{text:'错',start:0,frames:1}]
 ]);
 assert.equal((await api('tasks')).jobs.find(x=>x.id===first.id).taskStatus.code,'study');
 const updated=await read();
 const result=JSON.parse(updated.data);
 assert.equal(done.assetUse?.kind,'reference',JSON.stringify(done.assetUse));
 const [ref]=done.references.items;
 const source=old.workshop.rows.find(a=>a.id===ref.id);
 assert.equal(ref.name,wall.solo);assert.equal(ref.source,'自建');
 assert(!result.references&&!result.assetUse);
 assert.equal(ref.take.cast.length,1);assert.equal(ref.take.cast[0].sha,source.sha);
 assert(ref.take.frames<done.study.shots[ref.index-1].frames/2);
 assert.equal(ref.take.motion,'still');assert.equal(ref.take.actor,null);
 const beforeFiles=env.BUCKET.docs.size,stored=[...env.BUCKET.docs].find(([name])=>name.endsWith(source.sha+'.glb'));
 assert(stored);
 env.BUCKET.docs.delete(stored[0]);
 const held=await details();
 assert.equal(held.assetUse.kind,'diagram');assert.equal(held.references.unavailable,true);
 assert.equal(env.BUCKET.docs.size,beforeFiles-1,'opening an old study may not write or restore a file');
 assert.deepEqual(held.study,done.study);env.BUCKET.docs.set(...stored);
 for(const tamper of [
  t=>t.editorial.receipts.at(-1).status='unknown',t=>t.editorial.diagnosis.source='changed',
  t=>t.changes.at(-1).previous.board.shots[0].frames++,t=>t.study.shots[0].caption='changed',
  t=>t.editorial.approval.hash='changed',t=>t.workshop.rows[0].sha='changed',
  t=>t.plan.research.need.hard=true,t=>t.editorial.approval.revision++
 ]){
  const altered=structuredClone(result);tamper(altered);await set(altered);
  assert(!(await details()).references?.items.length,'unverified version '+String(tamper));
 }
 await set(result);
 assert.deepEqual((await details()).references,done.references);
 assert.equal((await post(winner)).status,200);
 await reject(post({...winner,budget:1}));await reject(post(claim(first)));
 assert.equal((await read()).data,updated.data);
 const chat=await api(path+'/discuss',{revision:done.revision,nonce:id(),text:'第3镜说的是什么？',version:0,mode:'local',budget:0});
 assert.equal(chat.turns.at(-1).shot,3);
 const choices=await api(path+'/discuss',{revision:done.revision,nonce:id(),text:'用到了什么三维资产？',version:1,mode:'local',budget:0});
 assert(choices.turns.at(-1).answer.includes('外观参考')&&choices.turns.at(-1).answer.includes(wall.solo));
 assert.equal(calls.length,3);
 console.log('PASS original model, optional read, missing bytes, changed approval and receipts, local answer');
 console.log('PASS prior assembled draft, grouped causes, old revision and assets, negative controls, single commit, no paid call');
});
if(process.env.SF_V36_WORKER)await scenario({prior:true},async({path,details,post,api,read,calls,previous})=>{
 const talk=(text,version)=>api(path+'/discuss',{nonce:id(),text,version,mode:'local',revision:2,budget:0});
 const first=await details();
 await talk('先暂停',0);assert.equal((await details()).taskStatus.code,'waiting');
 await reject(post(claim(first)));assert.equal((await read()).data,previous.data);
 await talk('继续制作',1);validate(await details(),JSON.parse(previous.data));
 assert.equal(calls.length,3);
 console.log('PASS pause, then resume through existing conversation');
});
await scenario({},async({saved,calls,api})=>{
 validate(saved);assert.equal(calls.length,2);
 assert(!saved.workshop.events.some(x=>x.name===wall.subject));
 assert(saved.editorial.screen.links.every(x=>x.subject!==wall.subject));
 assert.equal((await api('tasks')).jobs.find(x=>x.id===saved.id).taskStatus.code,'study');
 console.log('PASS new request, no composite model, no additional design');
});
if(process.env.SF_V36_WORKER)await scenario({prior:true,split:true},async({previous,sql,read,details,calls,post})=>{
 // Simulate a complete direction receipt whose assembly could not be saved.
 const t=JSON.parse(previous.data);
 for(const k of ['board','intent','digest','weights','scene','workshop','changes','designReceipt','designStatus'])delete t[k];
 t.revision=t.editorial.revision;
 delete t.editorial.observations;
 t.editorial.replan={attempts:[],gaps:[{index:1,reason:'没有可核对的构图'}]};
 await sql('UPDATE sf8_jobs SET data=? WHERE id=?',JSON.stringify(t),previous.id).run();
 const before=await details();
 assert.equal(before.taskStatus.canRebuild,true);
 const response=await post(claim(before));
 assert(response.ok);
 const final=await details();validate(final,t);
 assert.equal(final.editorial.diagnosis.source,t.editorial.receipts.at(-1).sha256);
 assert.equal(calls.length,3);assert.equal(JSON.parse((await read()).data).study.frames,720);
 console.log('PASS complete receipt without a saved board');
});
const positions={
 title:'对照展台布置图',idea:'对照三张正面图，分别看展牌与登记台的相对位置。',
 subject:'展牌和登记台的正面图',solo:'展牌',seconds:18,
 lines:['第一种，展牌在登记台的左侧。','第二种，展牌在登记台的右侧。','第三种，展牌在登记台的正上方。'],
 anchors:['展牌在登记台的左侧','展牌在登记台的右侧','展牌在登记台的正上方']};
await scenario({story:positions},async({saved,calls})=>{
 validate(saved);assert.equal(saved.study.layout.kind,'positions');
 damage(saved,[s=>s.shots[0].points.reverse(),s=>s.shots[1].terms.reverse(),
  s=>s.shots[2].points[0][1]=NaN,s=>s.shots[1].points[1][0]=1,s=>s.layout.labels=[]]);
 assert.deepEqual(saved.study.shots.map(s=>s.points[0]),[[-1,0],[1,0],[0,-1]]);
 assert.equal(calls.length,2);console.log('PASS unrelated objects and three different locations');
});

// A different format and product class. Exercise the original R1 archive
// through the authenticated media route, not a suggested title or a render ID.
const exhibit=JSON.parse(JSON.stringify(positions).replaceAll('登记台','黑陶石纹餐桌'));
await scenario({story:exhibit},async({env,saved,details,calls,request,read})=>{
 const lib=JSON.parse(readFileSync('archive/v4r1/manifest.json','utf8'));
 const root='sofia/archive/v4r1/';
 const initial=await read();
 validate(saved);
 assert.equal(saved.assetUse.kind,'diagram');
 for(const part of lib.blocks)await env.BUCKET.put(root+part.sha256,readFileSync('archive/v4r1/'+part.file));
 await env.BUCKET.put(root+lib.digest+'.ready',JSON.stringify({size:lib.size,digest:lib.digest}));
 const view=await details();
 const r=view.references?.items[0];
 assert.equal(view.assetUse.kind,'reference',JSON.stringify(view.assetUse));
 assert.equal(r.source,'原库');assert.equal(r.name,'黑陶石纹餐桌');assert.equal(r.take.cast.length,1);
 const media=base+'media/v4r1/glb/'+r.id+'.glb';
 const response=await request(media);
 assert.equal(response.status,200);
 assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',await response.arrayBuffer())).toString('hex'),r.take.cast[0].sha);
 assert.equal((await request(media,null,{headers:{'x-workspace-id':'muyaju'}})).status,403);
 assert.equal((await read()).data,initial.data);
 assert.equal(calls.length,2);
 console.log('PASS original archive association, real bytes and digest, no added call or historical change');
});
const piece={
 title:'从底座看到枝杈',idea:'展示玄关钥匙树的上下轮廓。',
 subject:'玄关钥匙树',solo:'玄关钥匙树',seconds:18,
 lines:['玄关钥匙树的轮廓怎么看？','先看玄关钥匙树下方的底座。','再看上面的枝杈。','最后回到整体，看看这两处位置。'],
 anchors:['玄关钥匙树的轮廓','下方的底座','上面的枝杈','回到整体']};
const ledge={...piece,solo:'白瓷笔架',idea:'看玄关钥匙树和旁边的白瓷笔架，认识两个物件的轮廓。',title:'玄关小件的轮廓',
 lines:[piece.lines[0],'再看看旁边的白瓷笔架。','看玄关钥匙树上面的枝杈。',piece.lines[3]],
 anchors:[piece.anchors[0],'白瓷笔架',piece.anchors[2],piece.anchors[3]]};
const diagnose=(j,e)=>({action:'accept_diagnosis',nonce:id(),budget:1,hash:j.editorial.hash,
 revision:j.revision,operation:e.nonce,consultKey:e.consultKey});
await scenario({story:piece,split:true,consult:true},async({entry,reply,saved,previous,calls,post,read,details,env,sql})=>{
 const orig=JSON.parse(previous.data);
 assert.equal(reply.canConsult,true);
 assert.equal(saved.assist?.reading?.frames,18*24,'approved listening copy');
 assert.equal(saved.assist.reading.shots.map(x=>x.caption).join(''),piece.lines.join(''));
 assert(saved.assist.faults.length>0);
 assert.equal((await read()).data,previous.data);
 assert.equal(orig.editorial.consultPermit.operation,entry.nonce);
 assert(saved.canConsult);
 assert(!JSON.stringify(saved).includes(entry.consultKey)&&!saved.editorial.consultPermit);
 const op=()=>diagnose(saved,entry);
 await reject(post(op(),{headers:{'oai-authenticated-user-id':'outside'}}));
 await reject(post({...op(),consultKey:id()}));
 await reject(post({...op(),budget:2}));
 await reject(post({...op(),operation:id()}));
 env.SOFIA_VIDEO_READ_ONLY='1';await reject(post(op()));delete env.SOFIA_VIDEO_READ_ONLY;
 const put=data=>sql('UPDATE sf8_jobs SET data=? WHERE id=?',JSON.stringify(data),saved.id).run();
 for(const edit of [t=>t.editorial.consultPermit.until=Date.now()-1,t=>t.editorial.receipts[1].status='pending',
      t=>t.plan.goal='变更',t=>t.digest='changed',t=>t.editorial.approval.hash='other',t=>t.editorial.delegated=false]){
  const updated=structuredClone(orig);edit(updated);await put(updated);
  await reject(post(op()));
 }
 await put(orig);
 await reject(post({...op(),hash:'bad'}));
 await reject(post({...op(),revision:2}));
 assert.equal(calls.length,2);
 const race=await Promise.all([post(op()),post(op())]);
 const found=await details();
 assert.equal(race.filter(r=>r.ok).length,1);
 assert.equal(found.revision,saved.revision+1);
 assert.deepEqual(found.changes.at(-1).previous.board,saved.board);
 assert.equal(found.editorial.receipts[2].phase,'diagnose_board');
 assert.equal(found.workshop.rows[0].name,piece.subject);
 assert(!found.canConsult&&!found.assist&&found.editorial.consult.output===found.digest);
 assert.equal(calls.length,3);
 assert.equal(found.editorial.consult.status,'verified');
 assert(found.plan.canFilm);
 assert.equal(found.editorial.hash,saved.editorial.hash);
 assert.deepEqual(found.script,saved.script);
 await reject(post(op()));
 assert.equal(calls.length,3);
 console.log('PASS scoped consultation, single claim and checked result');
});

for(const opts of [{},{invalid:true,consult:true},{unknown:true,consult:true}]){
 await scenario({story:piece,split:true,...opts},async({entry,saved,read,calls,post,details,path,api})=>{
  const op=()=>diagnose(saved,entry);
  if(!opts.consult){
   assert(!saved.canConsult&&saved.assist&&saved.editorial.limit===2);
   const chat=(text,version)=>api(path+'/discuss',{nonce:id(),text,version,mode:'local',revision:saved.revision,budget:0});
   const voice=await chat('可以试听旁白吗？',0);
   assert.match(voice.turns.at(-1).answer,/口播试听与脚本/);
   const second=await chat('第2镜出了什么问题？',1);
   assert.equal(second.turns.at(-1).shot,2);
   assert.match(second.turns.at(-1).answer,/底座/);
   await reject(post({...op(),consultKey:id()}));
   assert.equal(calls.length,2);
  }else{
   assert((await post(op())).ok);
   const kept=await details();
   assert.equal(kept.editorial.consult.status,opts.unknown?'unknown':'rejected',kept.editorial.message);
   assert.equal(kept.editorial.receipts[2].status,opts.unknown?'pending':'received');
   assert.equal(kept.editorial.hash,saved.editorial.hash);
   assert.deepEqual(kept.script,saved.script);
   assert.equal(kept.revision,saved.revision);
   assert.equal(kept.digest,saved.digest);
   assert(!kept.canConsult&&!kept.plan.canFilm&&!kept.taskStatus.canRebuild);
   if(!opts.unknown)assert(kept.assist?.reading);
   const row=await read();
   await reject(post(op()));
   assert.equal((await read()).data,row.data);
   assert.equal(calls.length,3);
  }
  console.log('PASS retained approved script, no replay',opts.unknown?'missing receipt':opts.invalid?'invalid proposal':'off by default');
 });
}
await scenario({split:true,consult:true},async({entry,saved,calls,post})=>{
 validate(saved);assert(!saved.canConsult);
 await reject(post(diagnose(saved,entry)));
 assert.equal(calls.length,2);
 console.log('PASS verified local option wins before model consultation');
});

await scenario({story:ledge,split:true,consult:true},async({entry,saved,post,calls,details,sql})=>{
 const catalogue=()=>sql('SELECT count(*) AS n FROM sf11_models').first();
 const before=await catalogue();
 assert(saved.canConsult,saved.editorial.message);
 assert((await post(diagnose(saved,entry))).ok);
 const final=await details();
 assert.equal(final.editorial.consult.status,'rejected',final.editorial.message);
 assert.equal(calls.length,3);
 assert.equal(final.digest,saved.digest);
 assert.deepEqual(await catalogue(),before);
 assert(final.editorial.consult.remaining.some(x=>x.index===2));
 console.log('PASS partial reassembly left the original and catalogue intact');
});
