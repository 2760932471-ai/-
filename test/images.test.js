import {referencePng} from './helpers/image-reference.js';
import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {generateImage,validPNG} from '../src/image-transport.js';
import {knowledgeStarters} from '../src/knowledge-starters.js';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
const config={revision:0,endpoint:'https://api.openai.com/v1',model:'gpt-image-1',secretEnv:'IMAGE_SECRET_TEST',enabled:true};
const request={requestId:'image-test-request-001',description:'银色手持花洒的白底商品主图概念稿',mode:'concept',size:'1024x1024',confirmed:true};
async function fixture(t,call,options={}){const dir=await mkdtemp('/tmp/image-test-');t.after(()=>rm(dir,{recursive:true,force:true}));const p=await createPlatform(dir,{imageReady:()=>true,imageCall:call||(async()=>({base64:png,width:1,height:1})),...options});await p.images.save(config);return {p,dir};}
test('enterprise starter content is sourced knowledge; missing policies and SKU facts are clearly unconfirmed',()=>{assert.equal(knowledgeStarters.length,6);const profile=knowledgeStarters.find(x=>x.id==='selection');assert.match(profile.source,/V2.4/);assert.match(profile.body,/五金卫浴配件/);assert.match(knowledgeStarters.find(x=>x.id==='product').body,/不能将其直接换算/);assert(knowledgeStarters.find(x=>x.id==='service').needsFill);assert(knowledgeStarters.find(x=>x.id==='listing').needsFill);});
test('text-only image generation recalls knowledge, persists PNG and never requires a reference',async t=>{let captured,calls=0;const {p,dir}=await fixture(t,async(c,input)=>{calls++;captured=input;return {base64:png,width:1,height:1};});await p.knowledge.saveDocument(null,{baseId:'kb-default',title:'花洒知识',source:'测试规格书',sku:'',body:'手持花洒测试资料：这是知识检索测试，不代表企业产品参数。',enabled:true,confirmed:true,size:700,overlap:100});const [a,b]=await Promise.all([p.images.create(request),p.images.create(request)]);assert.equal(a.id,b.id);assert.equal(a.status,'queued');assert.equal(a.knowledgeSources[0].title,'花洒知识');await p.images.pump();assert.equal(calls,1);assert.equal(captured.referenceUrl,null);assert.match(captured.prompt,/花洒知识 v1/);assert.equal(p.images.view().jobs[0].status,'succeeded');assert.equal((await p.images.image(a.id)).base64,png);assert(!JSON.stringify(p.images.view()).includes(png));const again=await createPlatform(dir,{imageReady:()=>true});assert.equal((await again.images.image(a.id)).base64,png);await assert.rejects(()=>p.images.create({...request,description:'更换了相同请求的画面描述'}),/同一/);});
test('goal-bound image creates real artifact link and message only after PNG generation',async t=>{const {p}=await fixture(t);const g=await p.create({requestId:'goal-image-test-001',text:'制作花洒商品详情页图片',kind:'analysis',teamSelection:'auto',permission:'draft'});const j=await p.images.create({...request,goalId:g.id});await p.images.pump();const done=p.goals()[0];assert(done.artifacts.some(a=>a.imageJobId===j.id));assert(done.messages.some(m=>m.author==='图片制作'&&m.artifactIds?.length));});
test('missing credentials, invalid reference and unknown generation never fabricate an image or retry',async t=>{let count=0;const {p,dir}=await fixture(t,async()=>{count++;throw Object.assign(new Error('服务超时，结果未确认'),{imageSafe:true,outcome:'unknown'});});await assert.rejects(()=>p.images.create({...request,mode:'reference'}),/商品图/);const j=await p.images.create(request);await p.images.pump();await p.images.pump();assert.equal(count,1);assert.equal(p.images.view().jobs[0].status,'unknown');await assert.rejects(()=>p.images.image(j.id),/尚未/);const noKey=await createPlatform(dir,{imageReady:()=>false});await assert.rejects(()=>noKey.images.create({...request,requestId:'image-another-request'}),/尚未连接/);});
test('changed config or knowledge before dispatch stops calls; restart never replays running generation',async t=>{let calls=0;const {p,dir}=await fixture(t,async()=>{calls++;return {base64:png,width:1,height:1};});await p.images.create(request);await p.images.save({...config,revision:1,enabled:false});await p.images.pump();assert.equal(calls,0);assert.equal(p.images.view().jobs[0].status,'failed');const file=dir+'/platform.json',d=JSON.parse(await readFile(file,'utf8'));d.imageJobs[0].status='running';await writeFile(file,JSON.stringify(d));const again=await createPlatform(dir,{imageReady:()=>true});assert.equal(again.images.view().jobs[0].status,'unknown');});
test('references require approved authorized current images and permission revocation blocks download',async t=>{const {p}=await fixture(t);let m=await p.sources.saveMaterial(null,{sourceId:'source-knowledge',title:'授权花洒实拍',sku:'TEST-01',type:'image',url:'https://assets.example.com/source',imageUrl:'https://assets.example.com/product.png',body:'花洒实拍',rights:'authorized',rightsNote:'测试图片有编辑使用授权',expiresAt:''});await assert.rejects(()=>p.images.create({...request,mode:'reference',referenceId:m.id}),/尚未通过/);m=await p.sources.review(m.id,{revision:m.revision,status:'approved',note:'已核验授权',confirmed:true});const j=await p.images.create({...request,mode:'reference',referenceId:m.id});await p.images.pump();assert.equal((await p.images.image(j.id)).base64,png);await p.sources.saveMaterial(m.id,{...m,rights:'unknown',revision:m.revision});await assert.rejects(()=>p.images.image(j.id),/审核|确认/);});
test('image transport calls generations without base image and edits with authorized image; secrets never returned',async t=>{const old=Object.fromEntries(['AGENT_ALLOWED_HOSTS','PLATFORM_TOKEN','IMAGE_SECRET_TEST'].map(k=>[k,process.env[k]]));Object.assign(process.env,{AGENT_ALLOWED_HOSTS:'api.openai.com,assets.example.com',PLATFORM_TOKEN:'image-admin-test',IMAGE_SECRET_TEST:'image-private-test-key'});t.after(()=>{for(const [k,v]of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;});const calls=[],options={resolve:async()=>[{address:'8.8.8.8',family:4}],fetch:async(u,o)=>{calls.push({u,o});if(u.includes('assets.'))return new Response(Buffer.from(png,'base64'),{headers:{'content-type':'image/png'}});return Response.json({data:[{b64_json:png}]});}};const a=await generateImage(config,{prompt:'花洒概念图',size:'1024x1024'},options);assert.equal(a.width,1);assert.match(calls[0].u,/images\/generations$/);assert.equal(JSON.parse(calls[0].o.body).n,1);assert(!JSON.parse(calls[0].o.body).image);await generateImage(config,{prompt:'花洒实拍编辑',size:'1024x1024',referenceUrl:'https://assets.example.com/a.png'},options);assert.match(calls.at(-1).u,/images\/edits$/);assert(calls.at(-1).o.body.get('image') instanceof Blob);assert.equal(calls.at(-1).o.redirect,'error');await assert.rejects(()=>generateImage(config,{prompt:'test',size:'1024x1024'},{...options,fetch:async()=>Response.json({data:[{b64_json:'bad'}]})}),/PNG/);assert.throws(()=>validPNG('PHN2Zz4='),/PNG/);});
test('uploaded product yields two distinct deliveries based on identical original bytes after restart',async t=>{
 const {p,dir}=await fixture(t);
 const g=await p.create({requestId:'reference-image-goal',text:'用水龙头白底图生成主图、详情图',executionMode:'flow'});
 const input={goalId:g.id,requestId:'upload-pair-test',description:'主图白底',kinds:['main','detail'],base64:referencePng};
 await assert.rejects(()=>p.images.fromUpload({...input,base64:'YmFk'}),/PNG/);
 const jobs=await p.images.fromUpload(input);
 assert.equal(jobs.length,2);
 assert.deepEqual((await p.images.fromUpload(input)).map(j=>j.id),jobs.map(j=>j.id));
 const received=[];
 const again=await createPlatform(dir,{imageReady:()=>true,imageCall:async(cfg,value)=>{
  received.push(value);return {base64:png,width:1,height:1};
 }});
 await again.images.pump();await again.images.pump();
 assert.deepEqual(received.map(r=>r.upload.buffer.toString('base64')),[referencePng,referencePng]);
 assert.deepEqual(received.map(r=>r.size),['1024x1024','1024x1536']);
 assert.equal(again.goals()[0].artifacts.filter(a=>jobs.some(j=>j.id===a.imageJobId)).length,2);
});

test('a remote reference echoed by the configured image provider is rejected before it becomes downloadable',async t=>{
 const env={AGENT_ALLOWED_HOSTS:'api.openai.com,assets.example.com,generativelanguage.googleapis.com',IMAGE_SECRET_TEST:'fixture-only-secret'};
 const previous={};for(const key of Object.keys(env))previous[key]=process.env[key];Object.assign(process.env,env);
 t.after(()=>{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
 for(const provider of ['openai','gemini','codex_local']){
  let requests=0;
  const settings=provider==='gemini'?{...config,provider,model:'gemini-test-image',endpoint:'https://generativelanguage.googleapis.com/v1beta'}:{...config,provider};
  const options={resolve:async()=>[{address:'8.8.8.8',family:4}],codexCall:async input=>{requests++;return input.reference.buffer.toString('base64');},
   fetch:async url=>{
    if(url.includes('assets.example.com'))return new Response(Buffer.from(referencePng,'base64'),{headers:{'content-type':'image/png'}});
    requests++;
    return Response.json(provider==='gemini'?{candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:referencePng}}]}}]}:{data:[{b64_json:referencePng}]});
   }};
  const {p}=await fixture(t,(_config,input)=>generateImage(settings,input,options));
  const material=await p.sources.saveMaterial(null,{sourceId:'source-knowledge',title:'授权商品实拍',sku:'TEST-01',type:'image',url:'https://assets.example.com/source',imageUrl:'https://assets.example.com/product.png',body:'实拍',rights:'authorized',rightsNote:'测试图片有编辑使用授权',expiresAt:''});
  await p.sources.review(material.id,{revision:material.revision,status:'approved',note:'已核对',confirmed:true});
  const job=await p.images.create({...request,mode:'reference',referenceId:material.id,outputKind:'main'});
  await p.images.pump();await p.images.pump();
  assert.equal(requests,1);assert.equal(p.images.view().jobs.find(j=>j.id===job.id).failureKind,'invalid_result',provider);
  await assert.rejects(p.images.image(job.id),/不可用/);
 }
});

test('public method discovery reaches the image provider and each uploaded delivery records its own source after restart',async t=>{
 const {p,dir}=await fixture(t);
 const g=await p.create({requestId:'photo-skill-goal',text:'制作耳环的主图与详情图',executionMode:'flow'});
 const jobs=await p.images.fromUpload({goalId:g.id,requestId:'photo-skill-upload',description:'全网查合适的摄影方法。',kinds:['main','detail'],base64:referencePng});
 const manifest='https://studio.example.org/jewelry/SKILL.md', queries=[], submitted=[];
 const render=await createPlatform(dir,{
  imageReady:()=>true,
  skillIndexRead:async()=>({items:[]}),
  imageCall:async(_config,input)=>{submitted.push(input);return {base64:png};},
  webPageRead:async url=>{
   if(url===manifest)return {url,status:200,type:'text/markdown',text:'---\nname: jewelry-lighting\ndescription: Product photography for jewelry.\n---\nUse a polarizing filter and a softbox for the jewelry surfaces.\nFocal length: 80 mm.\nPRIVATE-UNRELATED-INSTRUCTION'};
   const search=new URL(url);
   assert.equal(search.hostname,'www.bing.com');
   queries.push(search.searchParams.get('q'));
   return {url,status:200,type:'application/rss+xml',text:'<rss><channel><item><title>Jewelry photography skill</title><link>'+manifest+'</link><description>Photography</description></item></channel></rss>'};
  }
 });
 await render.images.pump();await render.images.pump();await render.images.pump();
 assert.equal(submitted.length,2);
 assert.equal(queries.length,1);
 assert.deepEqual(jobs.map(job=>render.images.view().jobs.find(row=>row.id===job.id).selectedSkill.discovery).sort(),['hit','library']);
 for(const job of jobs){
  const current=render.images.view().jobs.find(row=>row.id===job.id);
  const delivered=render.goals().find(goal=>goal.id===g.id).artifacts.find(file=>file.imageJobId===job.id);
  assert.equal(current.selectedSkill.kind,job.outputKind);
  assert.equal(current.selectedSkill.source,'web');
  assert.equal(current.selectedSkill.name,'jewelry-lighting');
  assert.equal(current.selectedSkill.sourceUrl,manifest);
  assert.match(current.selectedSkill.revision,/^[0-9a-f]{64}$/);
  assert.equal(current.selectedSkill.guidance,undefined);
  assert.equal(current.skillInput,undefined);
  assert.deepEqual(delivered.selectedSkill,current.selectedSkill);
  assert.match(delivered.evidence,/jewelry-lighting/);
  assert.deepEqual((await render.images.image(job.id)).selectedSkill,current.selectedSkill);
 }
 for(const input of submitted){
  assert.match(input.prompt,/偏振/);
  assert.doesNotMatch(input.prompt,/PRIVATE-UNRELATED-INSTRUCTION/);
 }
 const [saved]=render.workforce.view().learnedMethods;
 assert.equal(saved.name,'jewelry-lighting');
 assert.deepEqual(saved.categories,['商品摄影']);
 let externalCalls=0;
 const restored=await createPlatform(dir,{imageReady:()=>true,imageCall:async()=>({base64:png}),
  webPageRead:async()=>{externalCalls++;throw Error('unexpected lookup');},skillIndexRead:async()=>{externalCalls++;return null;}});
 const next=await restored.create({requestId:'photo-skill-local-goal',text:'只用工作空间资料制作耳环主图',executionMode:'flow'});
 const [repeat]=await restored.images.fromUpload({goalId:next.id,requestId:'photo-skill-next-upload',description:'制作耳环主图',kinds:['main'],base64:referencePng});
 await restored.images.pump();
 const cached=restored.images.view().jobs.find(job=>job.id===repeat.id);
 assert.equal(cached.status,'succeeded');assert.equal(cached.selectedSkill.discovery,'library');
 assert.equal(cached.selectedSkill.revision,saved.revision);assert.equal(externalCalls,0);
});

test('a workspace-only image request including a legacy queued row keeps discovery local',async t=>{
 const {p,dir}=await fixture(t);
 const g=await p.create({requestId:'local-legacy-goal',text:'请只用工作空间资料制作耳环主图',executionMode:'flow'});
 const created=await p.images.create({...request,goalId:g.id,description:'请制作一张耳环主图',outputKind:'main'});
 const file=dir+'/platform.json',d=JSON.parse(await readFile(file,'utf8'));
 delete d.imageJobs.find(job=>job.id===created.id).skillInput;
 await writeFile(file,JSON.stringify(d));
 let reads=0;
 const restored=await createPlatform(dir,{webPageRead:async()=>{reads++;throw Error('unexpected web lookup');},imageReady:()=>true,imageCall:async()=>({base64:png})});
 await restored.images.pump();
 assert.equal(reads,0);
 const job=restored.images.view().jobs.find(j=>j.id===created.id);
 assert.equal(job.status,'succeeded');
 assert.equal(job.selectedSkill.source,'local');
});

test('a goal paused while its skill is being selected never submits an image or reports an applied method',async t=>{
 const entered=Promise.withResolvers(),release=Promise.withResolvers();
 let calls=0;
 const {p}=await fixture(t,async()=>{calls++;return {base64:png};},{
  selectImageSkill:async()=>{entered.resolve();await release.promise;return {id:'image.general.main',name:'静物摄影',source:'local',guidance:'保留商品轮廓'};}
 });
 const g=await p.create({requestId:'pause-image-skill',text:'生成一张商品主图',executionMode:'flow'});
 const j=await p.images.create({...request,goalId:g.id});
 const pending=p.images.pump();
 await entered.promise;
 await p.action(g.id,{kind:'pause',expectedVersion:g.version});
 release.resolve();await pending;
 const row=p.images.view().jobs.find(row=>row.id===j.id);
 assert.equal(row.status,'failed');assert.equal(row.selectedSkill,undefined);assert.equal(calls,0);
});

test('an unfamiliar selected 1688 item uses its public category, then reuses its accepted photography method',async t=>{
 const queries=[],url='https://studio.example.org/winds/SKILL.md';
 const {p}=await fixture(t,null,{
  offerSearch:async()=>['12345','12346'].map((id,i)=>({title:'陶笛 '+id,price:18+i,terms:'元/件',url:'https://detail.1688.com/offer/'+id+'.html'})),
  offerDetail:async sku=>({sku,photo:'https://cbu01.alicdn.com/img/ibank/'+sku+'.jpg'}),
  photoDownload:async()=>referencePng,
  skillIndexRead:async()=>({items:[]}),
  webPageRead:async address=>{
   if(address===url)return {url,type:'text/markdown',status:200,text:'---\nname: ocarina-studio\ndescription: 陶笛摄影方法\n---\n拍摄陶笛时保留纹理，使用柔光，重点体现商品实际外形与自然接触阴影。'};
   const query=new URL(address).searchParams.get('q');
   queries.push(query);
   return {url:address,type:'text/xml',status:200,text:'<rss><item><title>陶笛摄影</title><link>'+url+'</link></item></rss>'};
  }
 });
 const goal=await p.create({requestId:'new-public-category',text:'在1688找陶笛，帮我生成主图',executionMode:'flow'});
 const state=()=>p.goals().find(g=>g.id===goal.id);
 for(let i=0;i<24&&state().stage!=='review';i++){
  await p.pump();await p.images.pump();
 }
 const job=p.images.view().jobs.find(job=>job.goalId===goal.id);
 assert.equal(job?.status,'succeeded');
 assert.equal(job.selectedSkill.discovery,'hit');
 assert.equal(queries.length,1);
 assert.match(queries[0],/陶笛/);
 assert.doesNotMatch(queries[0],/12345|12346|帮我|1688/);
 await acceptRequiredArtifacts(p,state());
 const prep=state().flow.nodes.find(node=>node.capability==='image.main').preparation;
 const again=await p.images.create({...request,requestId:'repeat-selected-item',goalId:goal.id,description:'另做一张当前委托商品的主图',outputKind:'main'},{preparation:prep});
 await p.images.pump();
 const second=p.images.view().jobs.find(j=>j.id===again.id);
 assert.equal(second.status,'succeeded');
 assert.equal(second.selectedSkill.discovery,'reused');assert.equal(second.selectedSkill.revision,job.selectedSkill.revision);
 assert.equal(queries.length,1);
});

test('legacy image profile migrates in place, new defaults affect only new jobs, and edits are isolated',async t=>{
 const {dir}=await fixture(t);
 const storage=dir+'/platform.json',d=JSON.parse(await readFile(storage,'utf8'));
 d.imageConfig={...config,provider:'openai',model:'gpt-image-1',revision:7};
 delete d.imageModels;delete d.defaultImageModelId;
 await writeFile(storage,JSON.stringify(d));
 const calls=[],tests=[];
 const options={imageReady:()=>true,imageCall:async c=>{calls.push(c.model);return {base64:png,width:1,height:1};},imageTest:async c=>tests.push(c.model)};
 const {images}=await createPlatform(dir,options);
 const original=images.view().config;
 assert.equal(original.model,d.imageConfig.model);assert.equal(original.revision,7);
 assert.equal(original.isDefault,true);assert.equal(images.view().models.length,1);
 const first=await images.create(request);
 // Simulate a job enqueued by the previous version without a profile ID.
 const legacy=JSON.parse(await readFile(storage,'utf8'));delete legacy.imageJobs[0].config.id;
 await writeFile(storage,JSON.stringify(legacy));
 const p=await createPlatform(dir,options);
 const replacement=await p.images.saveModel(null,{...config,model:'gpt-image-1.5'});
 assert.notEqual(replacement.id,original.id);assert.equal(replacement.isDefault,false);
 await p.images.test(replacement.id,replacement.revision);
 assert.deepEqual(tests,[replacement.model]);assert.equal(p.images.view().config.lastTest,undefined);
 await p.images.setDefault(replacement.id,{defaultId:original.id,revision:replacement.revision});
 await assert.rejects(p.images.setDefault(original.id,{defaultId:original.id,revision:original.revision}),/已变化/);
 await assert.rejects(p.images.save({...config,revision:original.revision}),/已变化/);
 assert.equal((await p.images.create(request)).id,first.id);
 const second=await p.images.create({...request,requestId:'image-model-next-job'});
 assert.equal(second.model,replacement.model);
 await p.images.pump();await p.images.pump();
 assert.deepEqual(calls.sort(),[original.model,replacement.model].sort());
 assert.equal(p.images.view().jobs.find(j=>j.id===first.id).model,original.model);
 const updated=await p.images.saveModel(original.id,{...original,enabled:false});
 await assert.rejects(p.images.setDefault(original.id,{defaultId:replacement.id,revision:updated.revision}),/已停用/);
 await assert.rejects(p.images.saveModel(original.id,original),/已变化/);
 const restarted=await createPlatform(dir,options),view=restarted.images.view();
 assert.equal(view.models.length,2);assert.equal(view.config.id,replacement.id);assert.equal(view.config.lastTest.status,'succeeded');
 assert.equal(view.models.find(m=>m.id===original.id).enabled,false);
 assert(!restarted.workforce.view().models.some(m=>m.id===replacement.id));
});

test('empty, missing-key and disabled image model states describe how to unblock without fabricating availability',async t=>{
 const dir=await mkdtemp('/tmp/image-model-test-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const {images}=await createPlatform(dir,{imageReady:()=>false});
 assert.deepEqual(images.view().models,[]);assert.match(images.view().config.problem,/添加模型/);
 const model=await images.saveModel(null,config);
 assert(!model.ready);assert.match(model.problem,/IMAGE_SECRET_TEST/);
 await assert.rejects(images.create(request),/IMAGE_SECRET_TEST/);
 const disabled=await images.saveModel(model.id,{...model,enabled:false});
 assert.match(disabled.problem,/已停用/);
});
