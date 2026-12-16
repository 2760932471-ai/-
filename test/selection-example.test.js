import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createImages} from '../src/images.js';
import {imageRoles} from '../public/image-routing.js';
import {selectionExampleState} from '../public/selection-example.js';

const base={goalId:'goal',runId:'current',taskId:'card',version:2,status:'draft'};
const target={cardId:'report',briefId:null,reviewId:null};
const png=await readFile(new URL('../scripts/fixtures/muyaju/white.png',import.meta.url),'base64');
const model={id:'render',revision:1,enabled:true,provider:'openai',model:imageRoles.delivery.model};
function harness({models=[model],outcome}={}){
 const opportunity={decision:'verify',direction:'旅行收纳夹',scenario:'小包收纳',
  handoff:{evidence:['原始记录 TEST_QUOTE'],supplyChecks:['采购 TEST_COST']},
  concept:{content:{imageBrief:'手指拉开夹子，浅色木桌。https://example.com/TEST_URL。私密 api_key=TEST_VALUE。'}}};
 const card={...base,id:target.cardId,opportunity};
 const dispatch={muyajuProcess:{channelGuide:'muyaju'}};
 const g={id:base.goalId,text:'测试方向 TEST_TEXT',stage:'review',version:2,mode:'flow',artifacts:[card],messages:[],
  flow:{plan:{dispatch},nodes:[{id:'card',runId:base.runId,capability:'analysis.opportunity',status:'succeeded',artifactIds:[card.id]}],
  evidenceChain:{version:2,items:[{id:'report-1',sources:[{title:'原始资料',quote:'TEST_QUOTE'}]}]}}};
 const d={goals:[g],imageModels:models,imageJobs:[]},calls=[];
 const images=createImages({getData:()=>d,transaction:async fn=>fn(d),imageReady:()=>true,files:{save:async()=>{},read:async()=>png},
  selectImageSkill:async()=>assert.fail('unexpected skill discovery'),imageCall:async(c,r)=>{
   calls.push({model:c.model,prompt:r.prompt});
   if(outcome)throw Object.assign(Error('error'),{outcome});
   return {base64:png};
  }});
 const queue=()=>images.queueSelectionExample(d,g);
 const manual=(change={})=>images.requestSelectionExample({goalId:g.id,version:g.version,confirmed:true,previousJobId:null,...target,...change});
 return {d,g,card,images,queue,manual,calls};
}

test('one current example uses the enabled creative route or the existing delivery model and only sends visual fields',async()=>{
 for(const creative of [null,{...model,id:'creative',model:imageRoles.creative.model}]){
  const {queue,images,d,g,calls}=harness({models:[model,creative].filter(Boolean)});
  queue();queue();
  assert.equal(d.imageJobs.length,1);
  const {jobId,prompt}=selectionExampleState(g);
  assert.match(prompt,/旅行收纳夹[\s\S]*手指拉开夹子/);
  assert.doesNotMatch(prompt,/TEST_|https?:|api_key/);
  await images.pump();
  assert.deepEqual(calls,[{model:(creative||model).model,prompt}]);
  assert.equal(selectionExampleState(g).status,'succeeded');
  assert.equal((await images.image(jobId)).base64,png);
  g.artifacts[0].status='superseded';
  assert.equal(selectionExampleState(g),undefined);
  await assert.rejects(images.image(jobId),/方案已更新/);
 }
});

test('no automatic charge for text only, an existing drawing step, unbound employee, opt out, stale or scheduled tasks',()=>{
 for(const change of [g=>g.text='分析后只要文字',g=>g.text='不要生成示例图',g=>g.text='先不出图',
  g=>g.text='No images please',g=>g.initiative={},g=>g.paused=true,g=>g.flow.nodes.push({capability:'image.main'}),
  g=>g.flow.plan.dispatch.muyajuProcess={},g=>g.flow.evidenceChain.version=1,g=>g.artifacts[0].partial=true]){
  const {g,queue,d}=harness();change(g);queue();assert.equal(d.imageJobs.length,0,String(change));
 }
});

test('legacy reports allow a manually confirmed illustration with no arbitrary prompt, and stale jobs cannot run',async()=>{
 const {g,d,images,calls,manual,card}=harness();
 assert.equal(selectionExampleState(g).status,'idle');
 await assert.rejects(manual({confirmed:false}),/确认/);
 await assert.rejects(manual({cardId:'another'}),/更新/);
 await manual({prompt:'TEST_INJECTION'});
 assert.doesNotMatch(d.imageJobs[0].prompt,/TEST_INJECTION/);
 await assert.rejects(manual(),/更新/);
 card.status='revision_requested';
 await images.pump();
 assert.equal(calls.length,0);
 assert.equal(d.imageJobs[0].status,'failed');
});

test('an uncertain response is not automatically charged again and a missing model leaves the text usable',async()=>{
 const {g,d,images,calls,manual,queue}=harness({models:[],outcome:'unknown'});
 queue();
 assert.equal(g.flow.selectionExample.status,'unavailable');
 assert.equal(d.imageJobs.length,0);
 d.imageModels.push(model);
 const {jobId}=await manual();
 await images.pump();queue();await images.pump();
 assert.equal(g.flow.selectionExample.status,'unknown');
 assert.equal(calls.length,1);
 assert.equal(g.stage,'review');
 await assert.rejects(manual(),/更新/);
 await manual({previousJobId:jobId});
 await assert.rejects(manual({previousJobId:jobId}),/更新/);
 assert.equal(d.imageJobs.length,2);
});
