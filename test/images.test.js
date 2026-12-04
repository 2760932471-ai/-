import {referencePng} from './helpers/image-reference.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {generateImage,validPNG} from '../src/image-transport.js';
import {knowledgeStarters} from '../src/knowledge-starters.js';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
const config={revision:0,endpoint:'https://api.openai.com/v1',model:'gpt-image-1',secretEnv:'IMAGE_SECRET_TEST',enabled:true};
const request={requestId:'image-test-request-001',description:'银色手持花洒的白底商品主图概念稿',mode:'concept',size:'1024x1024',confirmed:true};
async function fixture(t,call){const dir=await mkdtemp('/tmp/image-test-');t.after(()=>rm(dir,{recursive:true,force:true}));const p=await createPlatform(dir,{imageReady:()=>true,imageCall:call||(async()=>({base64:png,width:1,height:1}))});await p.images.save(config);return {p,dir};}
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
