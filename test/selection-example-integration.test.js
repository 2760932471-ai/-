import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {asUploads,caseFiles,sampleBrief} from '../scripts/fixtures/muyaju/data.mjs';
import {fixtureModel,sampleReply} from '../scripts/fixtures/muyaju/replay.mjs';
import {modelRoles} from '../public/model-routing.js';
import {decisionMarkdown} from '../public/deliberation.js';
import {selectionDocument} from '../public/selection-report.js';

// Use the real workspace, scheduler, review and file store. Only the model
// transports are local replays. The physical product photo path is never used.
async function fixture(t,{formal=false,uncertain=false,structured=false,vision}={}){
 const root=await mkdtemp(join(tmpdir(),'selection-example-'));
 const secretEnv='MODEL_SECRET_SELECTION_EXAMPLE_TEST',saved=process.env[secretEnv];
 process.env[secretEnv]='local-replay';
 let p,manager;
 t.after(async()=>{
  if(saved===undefined)delete process.env[secretEnv];else process.env[secretEnv]=saved;
  await manager?.close();
  await rm(root,{recursive:true,force:true});
 });
 const png=await readFile(new URL('../scripts/fixtures/muyaju/white.png',import.meta.url),'base64');
 const calls=[],renders=[],fallback=fixtureModel(calls);
 const replay=structured?async(config,messages)=>{
  if(messages.length===1)return fallback(config,messages);
  const c=JSON.parse(messages[1].content);
  const reply=data=>({message:{content:JSON.stringify(data)}});
  if(c.phase==='selection_dispatch'){
   const saved=JSON.parse((await fallback(config,messages)).message.content);
   return reply({...saved,domain:'selection'});
  }
  if(c.phase==='employee_recommendation'){
   calls.push(c);
   const refs=c.evidence.filter(r=>JSON.stringify(r).includes('洗里面')).map(r=>r.ref);
   return reply({candidates:[{name:'对照可拆面盖',path:'new',priority:'优先验证',refs,
    scenario:'清洗花洒内侧',observation:'有用户想清洁喷头内部。',hypothesis:'拆卸可能方便内部清洁。',
    alternative:'外部除垢已足够。',simpler:'原喷头加清洁工具',tradeoff:'清洁变容易也可能增加复装风险。',
    test:'同等污垢下对比清洁工具和可拆结构。',goWhen:'拆洗省力且复装可靠再借样',stopWhen:'若清洁工具足够就停止改模。',
    owner:'产品部',requirement:'复装后不漏水',supplyQuestion:'能否提供替换密封件？'}]});
  }
  if(c.phase==='goal_review'){
   const saved=JSON.parse((await fallback(config,messages)).message.content);
   return reply({...saved,candidateReviews:c.advice?.candidates?.map(r=>({id:r.id,decision:'support',refs:r.refs,reason:'可做清洁对照。'}))});
  }
  if(c.phase==='analysis.opportunity'){
   calls.push(c);
   return reply({candidateId:'different',decision:'advance',directions:[{name:'错误替换'}]});
  }
  return fallback(config,messages);
 }:fallback;
 const checks=[];
 const modelCall=async(config,messages,...args)=>{
  if(!Array.isArray(messages[1]?.content))return replay(config,messages,...args);
  checks.push({model:config.model,messages,tools:args[0]});
  return {message:{content:JSON.stringify(vision)}};
 };
 const offline=async()=>{throw Error('The selection replay is offline');};
 const factory=(dir,context)=>createPlatform(dir,{...context,modelCall,imageReady:()=>true,
  offerSearch:offline,searchCall:offline,webPageRead:offline,externalCall:offline,connectorRequest:offline,storeCall:offline,
  imageCall:async(config,request)=>{
   renders.push({model:config.model,request});
   if(formal&&renders.length===1){
    if(uncertain)throw Error('The image service disconnected without an answer');
    throw Object.assign(Error('Test service rejected this request'),{outcome:'failed'});
   }
   return {base64:png};
  }});
 manager=await createWorkspaceManager(root,{factory});
 const space=await ensureMuyajuWorkspace(manager);
 p=await manager.get(space.id);
 const model=await p.workforce.saveModel(null,{name:'本地回放',model:vision?modelRoles.vision.models[0]:'demo-local',provider:'api',secretEnv,
  endpoint:'https://demo.invalid/v1/chat/completions'});
 await p.workforce.testModel(model.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id});
 await p.images.save({revision:0,enabled:true,name:'本地图片回放',model:'example-local',provider:'openai',
  secretEnv:'IMAGE_SECRET_EXAMPLE',endpoint:'https://demo.invalid/v1'});
 const text=formal?sampleBrief:sampleBrief.replace('，产品资料确认后再做产品策划。','。');
 const {id}=await p.create({text,executionMode:'flow',requestId:randomUUID(),attachments:asUploads(caseFiles())});
 const goal=()=>p.goals().find(g=>g.id===id);
 async function run(){
  for(let i=0;i<24;i++){
   await p.pump();
   const g=goal();
   if(g.stage==='review'||['blocked','failed'].includes(g.flow.status))return g;
  }
  assert.fail('The selection did not finish in the replay');
 }
 async function restart(){
  await manager.close();
  manager=await createWorkspaceManager(root,{factory});
  p=await manager.get(space.id);
  await p.pump();
 }
 return {goal,run,restart,calls,renders,checks,png,get platform(){return p;},pumpImages:()=>manager.pumpImages()};
}

test('a qualitative report finishes before rendering and embeds exactly one generated example across restarts',async t=>{
 const f=await fixture(t);
 const g=await f.run(),example=g.flow.selectionExample;
 assert.equal(g.stage,'review');
 assert.ok(g.flow.nodes.every(n=>n.status==='succeeded'));
 assert.equal(example.status,'queued');
 assert.equal(example.cardId,g.artifacts.find(a=>a.opportunity?.qualitative).id);
 assert.equal(example.briefId,null);
 assert.equal(f.renders.length,0);
 const before=await selectionDocument(g);
 assert.equal(before.missingExample,true);
 assert.ok(before.html.includes('形成内容方案')&&!before.html.includes('<img'));
 const calls=f.calls.length;
 await f.restart();
 assert.equal(f.goal().flow.selectionExample.jobId,example.jobId);
 await Promise.all([f.pumpImages(),f.pumpImages()]);
 await f.restart();
 await f.pumpImages();
 const done=f.goal(),image=done.flow.selectionExample;
 assert.equal(done.stage,'review');
 assert.equal(image.status,'succeeded');
 assert.equal(image.jobId,example.jobId);
 assert.equal(f.calls.length,calls);
 assert.equal(f.renders.length,1);
 const {model,request}=f.renders[0];
 assert.equal(model,'example-local');
 assert.match(request.prompt,/花洒|面盖/);
 assert.ok(!request.upload&&!request.referenceUrl);
 const files=done.artifacts.filter(a=>a.selectionExample);
 assert.equal(files.length,1);
 assert.equal(files[0].requiredForAcceptance,false);
 const downloads=[];
 const {html,missingExample}=await selectionDocument(done,{api:async path=>{
  downloads.push(path);
  return f.platform.images.image(image.jobId);
 }});
 assert.deepEqual(downloads,['images/jobs/'+image.jobId+'/image']);
 assert.equal(missingExample,false);
 const pos=html.indexOf('data:image/png;base64,'+f.png);
 assert.ok(pos>html.indexOf('形成内容方案')&&pos<html.indexOf('待核实清单',pos));
 assert.equal(html.match(/<img\b/g)?.length,1);
 assert.deepEqual(done.flow.evidenceChain,g.flow.evidenceChain);
});

test('a confirmed product plan never retries a failed render during restart and can retry only the illustration',async t=>{
 const f=await fixture(t,{formal:true});
 const intake=await f.run(),card=intake.artifacts.find(a=>a.opportunity);
 assert.equal(f.platform.images.view().jobs.length,0);
 await f.platform.action(intake.id,{kind:'inputs',expectedVersion:intake.version,data:{copyBrief:sampleReply(card.id)}});
 const g=await f.run(),first=g.flow.selectionExample;
 assert.equal(g.stage,'review');
 assert.equal(first.briefId,g.artifacts.find(a=>a.planning?.kind==='planning.position').id);
 assert.equal(first.reviewId,g.artifacts.find(a=>a.planning?.kind==='planning.review').id);
 assert.equal(first.status,'queued');
 const calls=f.calls.length;
 await f.pumpImages();
 await f.restart();
 await f.pumpImages();
 assert.equal(f.renders.length,1);
 assert.equal(f.goal().flow.selectionExample.status,'failed');
 const report=await selectionDocument(f.goal());
 assert.equal(report.missingExample,true);
 assert.ok(report.html.includes('产品与内容策划方案')&&!report.html.includes('<img'));
 const {cardId,briefId,reviewId,jobId}=first;
 await f.platform.images.requestSelectionExample({goalId:g.id,version:g.version,cardId,briefId,reviewId,
  previousJobId:jobId,confirmed:true});
 await f.pumpImages();
 const done=f.goal();
 assert.equal(done.stage,'review');
 assert.equal(done.flow.selectionExample.status,'succeeded');
 assert.notEqual(done.flow.selectionExample.jobId,jobId);
 assert.equal(f.renders.length,2);
 assert.equal(f.calls.length,calls);
 assert.deepEqual(done.flow.nodes,g.flow.nodes);
});

test('a lost image response preserves the selection and remains unconfirmed across restart',async t=>{
 const f=await fixture(t,{formal:true,uncertain:true});
 const intake=await f.run(),card=intake.artifacts.find(a=>a.opportunity);
 await f.platform.action(intake.id,{kind:'inputs',expectedVersion:intake.version,data:{copyBrief:sampleReply(card.id)}});
 const g=await f.run();
 await f.pumpImages();await f.restart();await f.pumpImages();
 const resumed=f.goal();
 assert.equal(resumed.stage,'review');
 assert.equal(resumed.flow.selectionExample.status,'unknown');
 assert.equal(resumed.flow.selectionExample.jobId,g.flow.selectionExample.jobId);
 assert.equal(f.renders.length,1);
 assert.equal(f.platform.usage(resumed.id).summary.unconfirmed,1);
 await assert.rejects(f.platform.images.requestSelectionExample({goalId:g.id,version:g.version,confirmed:false}),/确认/);
 await f.pumpImages();assert.equal(f.renders.length,1);
});

test('主办拆分、原始引文、逐款复核到交付沿用同一决定，写作模型不能改判',async t=>{
 const f=await fixture(t,{structured:true});
 const g=await f.run();
 const context=()=>JSON.stringify([g.stage,f.calls.map(c=>c.phase),g.flow.nodes.map(n=>[n.status,n.error]),g.flow.supervision?.verdict?.issues]);
 assert.equal(g.stage,'review',context());
 const assessed=f.calls.find(c=>c.phase==='goal_review');
 const advice=assessed?.advice?.candidates?.[0];
 assert.ok(advice,context());
 const result=g.artifacts.find(a=>a.opportunity?.reviewedDecisions);
 assert.ok(result,context());
 assert.equal(result.opportunity.directions[0].candidateId,advice.id);
 assert.equal(result.opportunity.directions[0].simpler,advice.simpler);
 assert.equal(result.opportunity.directions[0].supplyQuestion,advice.supplyQuestion);
 assert.equal(result.opportunity.decision,'verify');
 const {html}=await selectionDocument(g);
 assert.doesNotMatch(result.body,/错误替换/);
 for(const field of ['simpler','tradeoff','owner','goWhen','stopWhen','supplyQuestion','requirement']){
  assert.ok(html.includes(advice[field]),field);
  assert.ok(result.body.includes(advice[field]),field);
 }
 assert.ok(html.includes('可做清洁对照。')&&html.includes('谁来验证'));
 assert.ok(f.calls.find(c=>c.phase==='analysis.opportunity'&&c.candidateId===advice.id));
 await f.restart();
 assert.equal(f.goal().artifacts.find(a=>a.id===result.id).opportunity.directions[0].candidateId,advice.id);
});

test('复用规划时锁定的看图模型，只校验品名和图片，主角不对则文字照常交付并且不重画',async t=>{
 const f=await fixture(t,{structured:true,vision:{sameProduct:true,dominant:false,clear:true}});
 const g=await f.run();
 assert.equal(g.stage,'review');
 assert.equal(g.flow.selectionExample.status,'queued');
 await f.pumpImages();
 const done=f.goal();
 assert.equal(f.checks.length,1);
 const [{model,messages,tools}]=f.checks;
 assert.equal(model,modelRoles.vision.models[0]);
 assert.deepEqual(tools,[]);
 const [label,image]=messages[1].content;
 assert.deepEqual(JSON.parse(label.text),{subject:'手持花洒'});
 assert.equal(image.image_url.url,'data:image/png;base64,'+f.png);
 assert.equal(done.flow.selectionExample.visualReview,'mismatch');
 assert.equal(done.flow.selectionExample.status,'failed');
 assert.equal(done.stage,'review');
 assert.equal(done.artifacts.filter(x=>x.selectionExample).length,0);
 const {html}=await selectionDocument(done);
 assert.match(html,/画面主角与所选商品不符/);
 assert.doesNotMatch(html,/<img\b/);
 await f.restart();await f.pumpImages();
 assert.equal(f.renders.length,1);
 assert.equal(f.checks.length,1);
});

test('旧任务的无范围图片和默认品类未复核图片不进入客户版，排错可区分原建议与图片主体',async t=>{
 const f=await fixture(t,{structured:true});
 await f.run();
 await f.pumpImages();
 const g=f.goal(),scope=g.flow.plan.dispatch.muyajuProcess;
 const image=g.flow.selectionExample;
 assert.equal(image.status,'succeeded');
 assert.equal(image.visualReview,'unavailable');
 let reads=0;
 const api=async()=>{reads++;return f.platform.images.image(image.jobId);};
 Object.assign(scope,{scopeSource:'employee',category:'卫浴五金'});
 image.prompt='PRIVATE_IMAGE_PROMPT';
 const log=decisionMarkdown(g);
 assert.match(log,/选品范围.*卫浴五金.*岗位默认经营品类/);
 assert.match(log,/选品结果.*实物主体 手持花洒/);
 assert.match(log,/内容方案示例图.*画面主体 手持花洒.*未启用看图复核/);
 assert.doesNotMatch(log,/PRIVATE_IMAGE_PROMPT/);
 const draft=await selectionDocument(g,{api});
 assert.doesNotMatch(draft.html,/<img\b/);
 assert.match(draft.html,/暂不附图/);
 assert.equal(reads,0);
 image.visualReview='passed';
 assert.match((await selectionDocument(g,{api})).html,/<img\b/);
 assert.equal(reads,1);
 delete scope.scopeSource;scope.category='';
 const old=await selectionDocument(g,{api});
 assert.match(old.html,/原计划未限定经营品类/);
 assert.doesNotMatch(old.html,/<img\b/);
 assert.equal(reads,1);
});
