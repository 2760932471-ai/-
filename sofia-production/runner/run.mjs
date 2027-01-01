// Production stages + isolated local transport. Does not construct a login,
// contact an account or pass a previous script or set to the model. An
// optional offline check accepts only original, matching input/receipt pairs.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,readdirSync,unlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
process.umask(0o077);
const [sitePath,briefPath,weightsPath,outputPath,mode,sourcePath,...extra]=process.argv.slice(2);
const reviewOnly=mode==='--check-receipts',repairsOnly=mode==='--continue-repairs';
if(extra.length||mode&&(!(reviewOnly||repairsOnly||mode==='--resume-writing')||!sourcePath))
 throw Error('复验参数应为 --check-receipts、--continue-repairs 或 --resume-writing，随后是原运行目录。');
if(!outputPath)throw Error('参数依次为私站源码、委托 JSON、Qwen3 权重、新建输出目录。');
const site=resolve(sitePath),dir=resolve(outputPath);
mkdirSync(dir,{recursive:true});
assert(!readdirSync(dir).length,'请使用空目录，保留之前的记录。');
const hash=value=>createHash('sha256').update(value).digest('hex');
const save=(name,value)=>write(join(dir,name+'.json'),JSON.stringify(value,null,2)+'\n');
// Source and built worker must agree even for a read-only replay. Never
// silently infer from a stale build, or rebuild a site as a side effect.
const checked=spawnSync(process.execPath,['build.mjs','--check'],{
 cwd:site,encoding:'utf8',timeout:120000,maxBuffer:4*1024**2});
if(checked.status!==0)throw Error('私站构建与源码未能核对。请在私有副本完成构建和校验后再试，本次未调用模型。');
const worker=read(join(site,'dist/server/index.js'),'utf8'),local=join(dir,'engine.mjs');
// Expose private build symbols locally only. Never edit the deployed exports.
write(local,worker+'\nexport {sfHash,sfId,sfDirectPlan,sfIdeaStart,sfWriteCandidate,sfContinueProduction,sfTake,sfReviewChecks,sfWitness,sfIdeaKey,sfBlocked,sfDraftRisk,sfReadModel,sfPreference,sfAudit,sfMayConsult,sfClaimConsult,sfConsultBoard,sfEndConsultFailure,sfConsultSlot,SF_LIBRARY};\n');
const api=await import(pathToFileURL(local)).finally(()=>unlinkSync(local));
const brief=JSON.parse(read(briefPath,'utf8'));
for(const key of Object.keys(brief))assert(['goal','platform','audience','basedOn','weights','model','formula','duration','attempts'].includes(key),'不接受脚本、分镜或场景。');
const {goal,platform,audience,model,weights,basedOn,duration,formula='auto',attempts=0}=brief;
assert(['auto','remodel'].includes(formula)&&[0,1,3,5].includes(attempts));
if(duration!=null)assert(api.sfPreference('duration',duration)===duration&&duration);
assert(api.sfId(basedOn)&&typeof goal==='string'&&goal.length<=180&&goal.trim()&&!api.sfBlocked.test(goal));
assert(api.sfPreference('platform',platform)===platform&&platform&&api.sfPreference('audience',audience)===audience&&audience);
assert(/^[\da-f]{64}$/.test(weights)&&/^[a-zA-Z0-9_.-]{2,65}$/.test(model));
const db=new DatabaseSync(join(dir,'run.sqlite'));
for(const n of readdirSync(join(site,'drizzle')).filter(n=>n.endsWith('.sql')).sort())db.exec(read(join(site,'drizzle',n),'utf8'));
const DB={prepare(sql){
 const s=db.prepare(sql);
 return {bind:(...a)=>({run:async()=>({meta:s.run(...a)}),all:async()=>({results:s.all(...a)}),first:async()=>s.get(...a)||null})};
}};
const bucket=join(dir,'objects');
mkdirSync(bucket);
const BUCKET={
 async get(key){
  const file=join(bucket,hash(key));
  if(!existsSync(file))return null;
  const bytes=read(file);
  return {size:bytes.length,etag:hash(bytes),arrayBuffer:async()=>Uint8Array.from(bytes).buffer};
 },
 async put(key,bytes,o={}){
  const old=await this.get(key),condition=o.onlyIf||{};
  if(old&&condition.etagDoesNotMatch==='*'||condition.etagMatches&&condition.etagMatches!==old?.etag)return null;
  write(join(bucket,hash(key)),bytes);
  return this.get(key);
 }
};
const id=randomUUID(),nonce=randomUUID(),discussionId=randomUUID(),owner='isolated/'+id,env={DB,BUCKET};
const now=Date.now(),source={id:'brief-'+discussionId,revision:1,title:goal,excerpt:goal,platform:'brief',angle:'按委托原创，不把示意模型当作产品参数。'};
// A local process has no browser, credential or remote dispatch. The
// brief alone can authorize extra local work in this run. Preserve the
// protected site's independent consent and fifteen-minute claim expiry.
const options=attempts?{consultOnce:true,consultRounds:attempts,consultKey:randomUUID(),stageKey:randomUUID()}:{};
const body={goal,audience,platform,discussionId,answerCount:duration?3:2,...(duration?{duration,timingVersion:1}:{}),source:source.id,revision:1,automaticAssets:true,
 formula,angle:'auto',series:'auto',delegate:true,redraft:true,budget:2+attempts,...options,nonce};
const plan=await api.sfDirectPlan(env,owner,{rows:[],read:async n=>{assert.equal(n,'knowledge');return {bases:[]}}},source,body);
assert(!plan.research.unresolved&&!plan.scene&&plan.automaticAssets&&(formula==='auto'?!plan.manual&&plan.autoStory:plan.guidance?.explicit&&plan.formula===formula));
const task={revision:1,source,model:{model,weights},plan,render:true,employee:{id:'employee-copy-video',name:'短视频脚本数字员工',revision:1},basedOn};
await api.sfIdeaStart(body,task,task.model);
let operation=nonce;
const bindings=hash(JSON.stringify([goal,platform,audience,basedOn,weights]));
db.prepare("INSERT INTO sf8_jobs(id,owner,kind,state,created,updated,nonce,data) VALUES(?,?,'film','writing',?,?,?,?)")
 .run(id,owner,now,now,nonce,JSON.stringify(task));
const guard=async()=>{
 const r=db.prepare("SELECT data FROM sf8_jobs WHERE id=? AND owner=? AND state='writing'").get(id,owner);
 assert(r&&JSON.parse(r.data).editorial.current===operation);
 assert(!existsSync(join(dir,'STOP')),'已取消本次制作。');
};
const checkpoint=async t=>{
 await guard();
 assert(db.prepare("UPDATE sf8_jobs SET data=?,updated=? WHERE id=? AND owner=? AND state='writing'").run(JSON.stringify(t),Date.now(),id,owner).changes);
 save('current',t);
};
const verify=async t=>{
 await guard();
 assert.equal(hash(JSON.stringify([t.plan.goal,t.plan.platform,t.plan.audience,t.basedOn,t.model.weights])),bindings);
 assert.equal(t.editorial.approval.hash,await api.sfIdeaKey(t));
};
// A receipt verifies local consistency and provenance, not a third-party
// signature. Never supply prompts, prepared shots or script edits via a
// restore option. Recompute the worker's complete request before any reuse.
function restore(){
 if(!mode)return;
 const original=resolve(sourcePath),get=name=>read(join(original,name+'.json'),'utf8');
 const prior=JSON.parse(get('run')),source=JSON.parse(get('current')).editorial,ledger=source.receipts;
 if(attempts||prior.attempts)assert.equal(prior.attempts,attempts,'本次排错上限与上次请求不同。');
 for(const [k,value] of Object.entries({basedOn,goal,platform,audience,model,weights,...(duration?{duration}:{}),...(brief.formula?{formula}:{}),catalogue:api.SF_LIBRARY.digest}))
  assert.equal(prior[k],value,'委托、模型或目录不一致。');
 assert(api.sfId(prior.id)&&ledger[0]?.phase==='write_script'&&ledger.length<=2+attempts);
 if(reviewOnly||repairsOnly)assert(ledger.length>=2&&ledger.every(t=>t.status==='received'&&t.finish==='stop'),'复验要求所有阶段的完整回执。');
 else assert(!ledger.slice(1).some(t=>t.status==='received'),'已有第二次回执，请使用只读复验。');
 if(repairsOnly)assert(attempts>0&&ledger.length===2&&source.approval?.hash&&
  source.approval.hash===source.hash&&source.approval.by==='delegated'&&!source.consult&&
  ['direct_approved_script','rewrite_and_direct'].includes(ledger[1].phase),
  '仅接受已定稿、两次完整回执且尚未排错的本地记录。');
 const trace={id:prior.id,at:prior.at,build:prior.build,prior:prior.replayedFrom,method:repairsOnly?
  '原始写稿和分镜均已逐字核验。仅在本地复核仍未通过时，按原上限追加排错。':reviewOnly?
  '对真实回执逐字核对输入与输出，用当前总控复验，无新增调用。':
  '已逐字核实首轮写稿输入与原回执。后续分镜或改稿由新的本地推理完成。'};
 function check(request,ticket,idx,name){
  const {phase,messages}=request;
  if(repairsOnly&&idx>=ledger.length){
   assert(phase==='diagnose_board'&&idx<2+attempts&&task.editorial.hash===source.hash&&
    task.editorial.approval?.hash===source.approval.hash,'只能在原定稿和原预算内追加排错。');
   return null;
  }
  if(mode==='--resume-writing'&&phase!=='write_script')return null;
  const receipt=ledger[idx];
  assert.equal(receipt?.phase,phase,'原处理阶段不匹配。');
  assert.equal(receipt.status,'received','缺少完整回执。');
  assert(hash(get(name+'-input'))===hash(JSON.stringify(request,null,2)+'\n'),'模型输入不同，不能复用。');
  const {text,...meta}=JSON.parse(get(name+'-response'));
  const raw=messages.map(m=>'<|im_start|>'+m.role+'\n'+m.content+'<|im_end|>\n').join('')+
    '<|im_start|>assistant\n'+(model.startsWith('Qwen3-4B-Instruct-2507')?'':'<think>\n\n</think>\n\n');
  assert(hash(raw)===receipt.prompt&&hash(text)===receipt.sha256,'原输入或回复校验失败。');
  assert(meta.engine==='llama.cpp'&&meta.weights===weights&&meta.prompt&&meta.request&&meta.seconds>0);
  const {operation,at,status,sha256,phase:when,...stored}=receipt;
  assert.deepEqual(meta,stored,'回执与本地回复不一致。');
  if(idx<2)ticket.at=at;
  console.log('核验并沿用原回执',phase);
  return {...meta,text};
 }
 return {trace,check,count:ledger.length};
}
const prior=restore();
const send=async(phase,messages)=>{
 const log=task.editorial.receipts;
 const idx=log.length;
 const at=Date.now(),ticket={operation,phase,status:'pending',at};
 const name=phase+(idx>=2?'-'+(idx-1):'');
 assert(idx===0?phase==='write_script':idx===1?['direct_approved_script','rewrite_and_direct'].includes(phase):
  idx<2+attempts&&api.sfConsultSlot(task.editorial,ticket),'未获准新增这次模型调用。');
 log.push(ticket);await checkpoint(task);
 const request={phase,model,weights,messages};
 save(name+'-input',request);
 console.log(new Date().toISOString(),phase,'started');
 let response=prior?.check(request,ticket,idx,name);
 if(!response){
  assert(!reviewOnly,'只读复验不允许推理。');
  const proc=spawnSync(process.env.PYTHON||'python3',[fileURLToPath(new URL('./infer.py',import.meta.url)),resolve(weightsPath)],
   {input:JSON.stringify(request),encoding:'utf8',timeout:8000000,env:{...process.env,SOFIA_RUN_PROGRESS:join(dir,'progress.txt')},maxBuffer:4*1024**2});
  if(proc.status!==0)throw Error('推理未完成 '+(proc.error?.code||proc.stderr?.slice(-520)));
  response=JSON.parse(proc.stdout);
 }
 save(name+'-response',response);
 const {text,...evidence}=response;
 assert(response.weights===weights&&response.input>0&&response.output>0&&response.request&&response.finish==='stop'&&text);
 Object.assign(ticket,evidence,{status:'received',sha256:hash(text)});
 console.log(phase,response.model,response.seconds,response.input,response.output,ticket.sha256);
 if(!task.receipt)task.receipt={...ticket};
 await checkpoint(task);
 return text;
};
save('run',{id,replayedFrom:prior?.trace,basedOn,goal,platform,audience,model,weights,duration,formula,attempts,selection:plan.selection,at:now,build:hash(worker),catalogue:api.SF_LIBRARY.digest,objects:api.SF_LIBRARY.rows.length});
const ctx={env,owner,id,task,send,now,checkpoint,verify,guard,op:'write'};
const finishOperation=async()=>{
 task.editorial.operations.at(-1).finished=Date.now();
 await checkpoint(task);
};
const runProduction=async proposal=>{
 try{
  await api.sfContinueProduction({...ctx,proposal});
  if(task.editorial.phase==='handoff'){
   const d=task.editorial,step=d.handoff;
   await verify(task);
   assert(step?.hash===d.hash&&step.operation===operation&&step.until>Date.now()&&
    d.stageKey===await api.sfHash(options.stageKey)&&d.receipts.length===1);
   delete d.stageKey;delete d.handoff;d.phase='directing';
   await checkpoint(task);
   await api.sfContinueProduction({...ctx,op:'direct',proposal});
  }
 }catch(error){
  const d=task.editorial;
  if(error.code!=='SF_SHOTS'||!d.approval||!attempts||d.receipts.length!==2||
    d.receipts.at(-1).status!=='received')throw error;
  d.phase='unsupported';d.message=error.message;
 }
 await verify(task);
 await finishOperation();
 const row={owner,kind:'film',state:'draft'};
 // A local CPU authorizes only the selected number of completions on
 // this machine. No login, browser request or service token participates.
 // One run can outlast a page's short-lived key; use a separate local
 // process deadline, fixed once, without extending any live site grant.
 const grant=task.editorial.consultPermit;
 if(!attempts||!grant||task.editorial.phase!=='unsupported')return;
 assert(grant.operation===nonce&&grant.max===attempts&&grant.proof===await api.sfHash(options.consultKey));
 grant.until=now+24*3600*1000;
 const locked=task.editorial.hash,voice=task.script.lines.join('');
 for(let round=1;round<=attempts&&api.sfMayConsult(row,task);round++){
  await verify(task);await guard();
  const idBefore=operation;
  const fresh=randomUUID(),start=Date.now();
  api.sfClaimConsult(task,fresh,start);
  assert(task.editorial.current===fresh&&task.editorial.consult.round===round);
  const updated=db.prepare("UPDATE sf8_jobs SET data=?, updated=? WHERE owner=? AND id=? AND state='writing' AND json_extract(data,'$.editorial.current')=?")
   .run(JSON.stringify(task),start,owner,id,idBefore);
  assert.equal(updated.changes,1);
  operation=fresh;
  await checkpoint(task);
  try{await api.sfConsultBoard({env,owner,task,send,guard,verify})}
  catch(error){
   if(error.code!=='SF_SHOTS'||task.editorial.receipts.at(-1).status!=='received')throw error;
   task.editorial.phase='unsupported';
   api.sfEndConsultFailure(task,error,false);
  }
  await verify(task);
  assert(task.editorial.hash===locked&&task.script.lines.join('')===voice);
  await finishOperation();
  console.log('复验',round,task.editorial.phase,task.editorial.consult?.stop||'');
 }
};
try{
 const proposal=await api.sfWriteCandidate(ctx);
 await checkpoint(task);
 console.log(task.script?.title,task.editorial.method);
 if(formula==='remodel')assert.equal(task.editorial.method?.level,3,'六步证据未通过');
 if(api.sfDraftRisk(task.editorial))throw Error(api.sfDraftRisk(task.editorial));
 await runProduction(proposal);
 if(reviewOnly&&task.editorial.receipts.length!==prior.count)console.log('新总控已提前处理，未使用后续回执。');
 delete task.editorial.stageKey;delete task.editorial.consultPermit;
 await checkpoint(task);
 console.log(task.editorial.phase,task.editorial.message);
 assert.equal(task.editorial.phase,'previs');
 assert(task.plan.canFilm&&task.board.scene==='library'&&!api.sfReviewChecks(task,task.board).length);
 assert.deepEqual(api.sfWitness(task).problems,[]);
 const board=api.sfTake(task.board);
 assert.equal(hash(JSON.stringify(board)),task.digest);
 assert.equal(task.script.lines.join(''),board.shots.map(s=>s.caption).join(''));
 const made=join(dir,'archive','made');mkdirSync(made,{recursive:true});
 for(const row of task.workshop?.rows||[]){
  const blob=await BUCKET.get('sofia/geometry/v1/'+owner+'/'+row.sha+'.glb');
  const bytes=Buffer.from(await blob.arrayBuffer());
  assert.equal(hash(bytes),row.sha);
  write(join(made,row.id+'.glb'),bytes);
 }
 save('board',board);save('approved',task);
 db.prepare("UPDATE sf8_jobs SET state='draft',data=?,updated=? WHERE owner=? AND id=?").run(JSON.stringify(task),Date.now(),owner,id);
}finally{db.close()}
