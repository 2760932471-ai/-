import {basicFlow,proposeFlow} from '../src/taskflows/planner.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {imageRoles,imageIntent,imagePlan} from '../public/image-routing.js';
import {requestedImages} from '../public/goal-language.js';
import {referencePng} from './helpers/image-reference.js';

const flare=imageRoles.creative.model,sun=imageRoles.delivery.model;
const profile={provider:'openai',enabled:true,endpoint:'https://image.example.com/v1',secretEnv:'IMAGE_SECRET_TEST'};
const input={size:'1024x1024',mode:'concept',confirmed:true,description:'制作一版陶瓷杯主图',requestId:'final-hero-image'};
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
async function workspace(t){
 const dir=await mkdtemp('/tmp/image-routing-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const calls=[];
 const reopen=()=>createPlatform(dir,{imageReady:()=>true,selectImageSkill:async()=>({name:'静物摄影',guidance:'自然光'}),
   imageCall:async(c,task)=>{calls.push([c.model,task.prompt]);return {base64:png};}});
 return {p:await reopen(),dir,reopen,calls};
}

test('purpose is scoped to the requested output, edits, and positive clauses',()=>{
 for(const text of ['商品详情页图片','快点出商品主图','杯子做1版主图','精细改图，保留包装','不要多版创意，直接制作主图','出三版创意文案，制作商品主图']){
  assert.equal(imageIntent({text}).role,'delivery',text);
 }
 for(const text of ['保温杯快速试构图','出多版创意','出3版主图','先画几种构图比较','A/B 测图']){
  assert.equal(imageIntent({text}).role,'creative',text);
 }
 assert.deepEqual(requestedImages('给杯子快速试构图'),['main']);
 assert.deepEqual(requestedImages('根据参考图精细改图'),['main']);
 assert.deepEqual(requestedImages('给商品制作详情页'),['detail']);
 assert.deepEqual(requestedImages('只要主图构图建议，不要生成图片'),[]);
 assert.equal(imageIntent({text:'试构图',edits:['直接精修原图']}).role,'delivery');
 assert.equal(imageIntent({text:'精修',edits:['换三版创意图']}).role,'creative');
});

test('a historic Flare default cannot consume a final request, and the missing role never falls through',async t=>{
 const {p,dir,reopen,calls}=await workspace(t);
 const row=await p.images.saveModel(null,{...profile,model:flare});
 const file=dir+'/platform.json';
 const d=JSON.parse(await readFile(file,'utf8'));
 d.defaultImageModelId=row.id;
 await writeFile(file,JSON.stringify(d));
 const {images}=await reopen();
 assert.equal(images.view().models[0].isDefault,false);
 assert.equal(images.view().routes.creative.ready,true);
 assert.equal(images.view().routes.delivery.ready,false);
 await assert.rejects(images.create(input),/sunburst/);
 assert.equal(images.view().jobs.length,0);
 const draft=await images.create({...input,description:'杯子主图出多版创意',requestId:'draft-image'});
 assert.equal(draft.model,flare);
 const final=await images.saveModel(null,{...profile,model:sun});
 assert.equal(imagePlan(images.view(),{text:input.description}).id,final.id);
 assert.equal((await images.create(input)).model,sun);
 await images.pump();await images.pump();
 assert.deepEqual(calls.map(([model])=>model).sort(),[flare,sun]);
 assert.match(calls.find(([model])=>model===flare)[1],/对比稿/);
 await images.saveModel(row.id,{...row,enabled:false});
 await assert.rejects(images.create({...input,requestId:'another-draft',description:'杯子快速试构图'}),/flare.*停用/);
 assert.equal(calls.length,2);
});

test('one upload selects two different models, pins them through restart and rejects stale confirmations',async t=>{
 const {p,reopen,calls}=await workspace(t);
 const production=await p.images.saveModel(null,{...profile,model:sun});
 await p.images.saveModel(null,{...profile,model:flare});
 const g=await p.create({executionMode:'flow',text:'制作陶瓷杯主图和详情图',requestId:crypto.randomUUID()});
 const upload={requestId:crypto.randomUUID(),goalId:g.id,kinds:['main','detail'],base64:referencePng,
   description:'主图快速试构图，详情页根据参考图精修'};
 await assert.rejects(p.images.fromUpload({...upload,expectedModels:{main:production}}),/重新确认/);
 assert.equal(p.images.view().jobs.length,0);
 const jobs=await p.images.fromUpload(upload);
 assert.deepEqual(jobs.map(j=>[j.model,j.imageRoute.role]),[[flare,'creative'],[sun,'delivery']]);
 const {images}=await reopen();
 assert.deepEqual((await images.fromUpload(upload)).map(j=>j.id),jobs.map(j=>j.id));
 await images.pump();await images.pump();
 assert.deepEqual(calls.map(([model])=>model).sort(),[flare,sun]);
 assert(images.view().jobs.every(j=>j.status==='succeeded'));
});

test('the planning model can interpret an indirect creative request but never override delivery, invent words or add output steps',async()=>{
 const text='银色水龙头制作商品主图，我想先看看几种摆法，不用做详情图';
 const candidate={kind:'main',use:'variants',quote:'先看看几种摆法'};
 async function propose(item){
  return proposeFlow({text},{maxNodes:16,maxCalls:20},{id:'reasoning',revision:1},async()=>({
   message:{content:JSON.stringify({...basicFlow({text}),imageUses:[item,{...candidate,kind:'detail'}]})}
  }));
 }
 const plan=await propose(candidate);
 assert.equal(plan.planner,'model');
 assert.deepEqual(plan.imageUses,{main:{use:'variants',quote:candidate.quote}});
 assert.equal(imageIntent({text,kind:'main',plan}).role,'creative');
 assert.equal(imageIntent({text,kind:'main',plan,edits:['这版定稿']}).role,'delivery');
 assert.equal(imageIntent({text:text+'，直接精修',kind:'main',plan}).role,'delivery');
 assert.equal((await propose({...candidate,quote:'先看多版创意'})).imageUses,undefined);
 assert.equal((await propose({...candidate,use:'gpt-image-2.6-flare'})).imageUses,undefined);
});

test('chat uses the latest request, ignoring a previous creative brief on a final image',async t=>{
 const {p}=await workspace(t);
 await p.images.saveModel(null,{...profile,model:flare});
 await p.images.saveModel(null,{...profile,model:sun});
 const g=await p.create({requestId:crypto.randomUUID(),text:'讨论杯子的设计',kind:'listing',teamSelection:'auto',permission:'draft'});
 for(const [text,model] of [['杯子主图先快速试构图',flare],['制作商品详情页图片',sun]]){
  await p.action(g.id,{kind:'message',text,intent:'discuss'});
  await p.pump();
  const live=p.goals().find(goal=>goal.id===g.id);
  const source=live.messages.find(row=>row.role==='human'&&row.text===text);
  assert.ok(source.imageRequest);
  const job=await p.images.create({sourceMessageId:source.id,goalId:g.id,confirmed:true});
  assert.equal(job.model,model);
 }
});
