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
import {selectionDocument} from '../public/selection-report.js';

// Use the real workspace, scheduler, review and file store. Only the model
// transports are local replays. The physical product photo path is never used.
async function fixture(t,{formal=false,uncertain=false}={}){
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
 const calls=[],renders=[],modelCall=fixtureModel(calls);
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
 const model=await p.workforce.saveModel(null,{name:'本地回放',model:'demo-local',provider:'api',secretEnv,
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
 return {goal,run,restart,calls,renders,png,get platform(){return p;},pumpImages:()=>manager.pumpImages()};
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
