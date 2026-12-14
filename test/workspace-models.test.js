import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {selectionOwnerId} from '../public/employee-categories.js';

const root='https://models.example.com/v1';
const chat={name:'推理',model:'gpt-6.3-astra',provider:'api',endpoint:root+'/chat/completions',secretEnv:'MODEL_SECRET_PRIMARY'};
const picture={name:'主图',model:'gpt-image-2.6-sunburst',provider:'openai',enabled:true,endpoint:root,secretEnv:'IMAGE_SECRET_PRIMARY'};

async function setup(t){
 const dir=await mkdtemp('/tmp/muyaju-model-test-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const [name,value] of Object.entries({MODEL_SECRET_PRIMARY:'dummy-credential',IMAGE_SECRET_PRIMARY:undefined})){
  const old=process.env[name];
  if(value===undefined)delete process.env[name];else process.env[name]=value;
  t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
 }
 const calls=[];
 const factory=(path,options)=>createPlatform(path,{...options,
  modelCall:async model=>{calls.push(model.model);return {message:{content:'only-in-source-response'}};},
  imageTest:async model=>{calls.push(model.model);}
 });
 const load=()=>createWorkspaceManager(dir,{factory});
 const manager=await load();
 const source=await manager.get();
 return {dir,load,manager,source,calls};
}

test('only a bound Muyaju space can receive models, with tested auto routes and no provider calls or runs copied',async t=>{
 const {manager,source,dir,load,calls}=await setup(t);
 const model=await source.workforce.saveModel(null,chat);
 await source.workforce.testModel(model.id);
 await source.pump();
 const sun=await source.images.saveModel(null,picture);
 await source.images.test(sun.id,sun.revision);
 const other=await manager.save(null,{name:'其他项目',employeeBindings:[selectionOwnerId]});
 const space=await manager.save(null,{name:'慕雅居'});
 assert.equal((await manager.importMuyajuModels()).status,'unbound');
 assert.equal((await manager.get(space.id)).flows.view().modelReady,false);
 await manager.save(other.id,{...other,employeeBindings:[]});
 await ensureMuyajuWorkspace(manager);
 const dest=await manager.get(space.id);
 const [first,second]=await Promise.all([manager.importMuyajuModels(),manager.importMuyajuModels()]);
 assert.deepEqual(first,{status:'imported',chat:1,image:1,skipped:0});
 assert.equal(second.status,'unchanged');
 assert.equal((await manager.get(other.id)).workforce.view().models.length,0);
 const route=dest.flows.view().analysisRoute;
 assert.equal(route.source,'auto');
 assert.equal(route.model,chat.model);
 assert.notEqual(route.id,model.id);
 assert(dest.flows.view().modelReady);
 const images=dest.images.view();
 assert.notEqual(images.config.id,sun.id);
 assert(images.routes.delivery.ready);
 assert.equal(images.config.credentialSource,'MODEL_SECRET_PRIMARY');
 assert.equal(images.config.lastTest.status,'succeeded');
 assert.equal(images.config.lastTest.revision,images.config.revision);
 assert.deepEqual(calls,[chat.model,picture.model]);
 assert.deepEqual(dest.runs(),[]);
 const persisted=await readFile(dir+'/workspaces/'+space.id+'/platform.json','utf8');
 assert.doesNotMatch(persisted,/dummy-credential|only-in-source-response/);
 const restart=await load();
 assert.equal((await restart.importMuyajuModels()).status,'unchanged');
 assert.deepEqual((await restart.get(space.id)).flows.view().analysisRoute,route);
 delete process.env.MODEL_SECRET_PRIMARY;
 assert.equal(dest.flows.view().modelReady,false);
 assert.equal(dest.images.view().routes.delivery.ready,false);
});

test('manual source choices are mapped to local IDs, unrelated limits and edits remain local',async t=>{
 const {manager,source}=await setup(t);
 const row=await source.workforce.saveModel(null,chat);
 const selected=await source.workforce.saveModel(row.id,{...row,model:'custom-analysis',timeoutMs:75000});
 await source.workforce.testModel(selected.id);
 await source.pump();
 await source.flows.saveSettings({...source.flows.view().settings,modelId:selected.id,framework:true,parallel:1});
 const first=await source.images.saveModel(null,{...picture,name:'通用 1',model:'image-a'});
 const second=await source.images.saveModel(null,{...picture,name:'通用 2',model:'image-b'});
 await source.images.setDefault(second.id,{revision:second.revision,defaultId:first.id});
 const space=await ensureMuyajuWorkspace(manager);
 const dest=await manager.get(space.id);
 const initialParallel=dest.flows.view().settings.parallel;
 await manager.importMuyajuModels();
 const {analysisRoute,settings}=dest.flows.view();
 assert.equal(settings.parallel,initialParallel);
 assert.equal(analysisRoute.model,selected.model);
 assert.equal(analysisRoute.id,settings.modelId);
 assert.notEqual(analysisRoute.id,selected.id);
 assert.equal(analysisRoute.source,'workspace');
 assert(analysisRoute.framework);
 const image=dest.images.view().config;
 assert.notEqual(image.id,second.id);
 assert.equal(image.model,second.model);
 const local=dest.workforce.view().models[0];
 assert.equal(local.timeoutMs,75000);
 assert.equal(local.lastTest.revision,local.revision);
 await dest.workforce.saveModel(local.id,{...local,name:'本地编辑',model:'local-model'});
 await dest.images.saveModel(image.id,{...image,name:'本地图片编辑',model:'local-image'});
 assert.equal((await manager.importMuyajuModels()).status,'unchanged');
 assert.equal(dest.workforce.view().models.length,1);
 assert.equal(dest.workforce.view().models[0].model,'local-model');
 assert.equal(dest.images.view().models.length,2);
 assert.equal(dest.images.view().config.model,'local-image');
 assert.equal(source.flows.view().analysisRoute.model,'custom-analysis');
 assert.equal(source.images.view().config.model,second.model);
});

test('preexisting local model, routing and task data are preserved when adding missing profiles',async t=>{
 const {manager,source}=await setup(t);
 const space=await ensureMuyajuWorkspace(manager),target=await manager.get(space.id);
 assert.equal((await manager.importMuyajuModels()).status,'empty');
 const local=await target.workforce.saveModel(null,{...chat,name:'我的推理',secretEnv:'MODEL_SECRET_LOCAL'});
 const pic=await target.images.saveModel(null,picture);
 await target.flows.saveSettings({...target.flows.view().settings,modelId:local.id,maxCalls:12});
 await target.create({executionMode:'flow',text:'分析天猫花洒消费者的真实使用反馈',requestId:crypto.randomUUID()});
 const before=target.goals();
 await source.workforce.saveModel(null,chat);
 await source.workforce.saveModel(null,{...chat,name:'常规',model:'gpt-6.2-sol'});
 await source.images.saveModel(null,{...picture,name:'试图',model:'gpt-image-2.6-flare'});
 assert.deepEqual(await manager.importMuyajuModels(),{status:'imported',chat:1,image:1,skipped:1});
 assert.deepEqual(target.goals(),before);
 assert.equal(target.workforce.view().models[0].secretEnv,'MODEL_SECRET_LOCAL');
 assert.equal(target.flows.view().settings.modelId,local.id);
 assert.equal(target.flows.view().settings.maxCalls,12);
 assert.equal(target.images.view().config.id,pic.id);
 const rows=target.images.view().models;
 assert.equal(new Set(rows.map(x=>x.revision)).size,2);
});

test('legacy image settings supported, stale tests, illegal endpoints and arbitrary fields excluded',async t=>{
 const {manager,dir,load}=await setup(t);
 const {id}=await ensureMuyajuWorkspace(manager);
 const file=dir+'/platform.json',d=JSON.parse(await readFile(file,'utf8'));
 const lastTest={status:'succeeded',at:new Date().toISOString(),revision:1,error:'private-error'};
 d.models=[{...chat,id:'obsolete',revision:2,lastTest,token:'private-token'},
  {...chat,id:'bad',name:'含参数地址',model:'ignored',endpoint:chat.endpoint+'?key=hidden-key',revision:1,lastTest}];
 d.imageConfig={...picture,revision:3,lastTest:{...lastTest,revision:3},apiKey:'private-image-key'};
 await writeFile(file,JSON.stringify(d));
 const restart=await load(),dest=await restart.get(id);
 assert.deepEqual(await restart.importMuyajuModels(),{status:'imported',chat:1,image:1,skipped:1});
 assert.equal(dest.flows.view().modelReady,false);
 assert.equal(dest.images.view().config.lastTest.status,'succeeded');
 const data=await readFile(dir+'/workspaces/'+id+'/platform.json','utf8');
 assert.doesNotMatch(data,/private-error|private-token|private-image-key|hidden-key/);
});
