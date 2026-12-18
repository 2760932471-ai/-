import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {openStoredSample} from './helpers/muyaju-workbench.js';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {asUploads,caseFiles,sampleBrief} from '../scripts/fixtures/muyaju/data.mjs';
import {fixtureModel,sampleReply} from '../scripts/fixtures/muyaju/replay.mjs';
import {modelRoles} from '../public/model-routing.js';
import {decisionMarkdown} from '../public/deliberation.js';
import {selectionDocument} from '../public/selection-report.js';

// Use the real workspace, scheduler, review and file store. Only the model
// transports are local replays. The physical product photo path is never used.
// A tiny, deterministic vertical PNG exercises the actual framing and file
// transport. The test does not send a real photo to a provider.
function portrait(){
 const chunk=(name,data)=>{
  const out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out;
 };
 const header=Buffer.alloc(13);
 header.writeUInt32BE(128);header.writeUInt32BE(192,4);header[8]=8;header[9]=2;
 const lines=Array.from({length:192},(_,i)=>Buffer.concat([Buffer.of(0),Buffer.alloc(384,60+Math.floor(i/64)*70)]));
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.concat(lines))),
  chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
async function fixture(t,{formal=false,uncertain=false,structured=false,partial=false,vision,failDetail=false,extra='',getBrowser}={}){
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
   if(partial)Object.assign(saved,{state:'missing',reason:'已有明确商品方向，仍缺跨站成交对照。',focus:'补查同款成交'});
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
  return {message:{content:JSON.stringify(Array.isArray(vision)?vision[checks.length-1]:vision)}};
 };
 const offline=async()=>{throw Error('The selection replay is offline');};
 const factory=(dir,context)=>createPlatform(dir,{...context,getBrowser,modelCall,imageReady:()=>true,
  offerSearch:offline,searchCall:offline,webPageRead:offline,externalCall:offline,connectorRequest:offline,storeCall:offline,
  imageCall:async(config,request)=>{
   renders.push({model:config.model,request});
   if(formal&&renders.length===1){
    if(uncertain)throw Error('The image service disconnected without an answer');
    throw Object.assign(Error('Test service rejected this request'),{outcome:'failed'});
   }
   return {base64:request.upload&&!(failDetail&&renders.length===2)?portrait():png};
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
 const text=(formal?sampleBrief:sampleBrief.replace('，产品资料确认后再做产品策划。','。'))+extra;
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
 async function restart(prepare){
  await manager.close();
  if(prepare)await prepare(join(root,'workspaces',space.id));
  manager=await createWorkspaceManager(root,{factory});
  p=await manager.get(space.id);
  await p.pump();
 }
 return {goal,run,restart,calls,renders,checks,png,
  unbindOwner:()=>manager.save(space.id,{name:space.name,revision:space.revision,employeeBindings:[]}),
  async openStored(){
   const sample={space,goal:goal()};
   await manager.close();manager=null;
   return openStoredSample(t,root,sample);
  },
  get platform(){return p;},pumpImages:()=>manager.pumpImages()};
}

test('明确要求选品报告配主图和三屏详情页图时仍先取证，输出成对图片且不转成单独设计任务',async t=>{
 const f=await fixture(t,{extra:'给首选款生成商品主图和三屏详情页图，插入选品报告并分别交付 PNG。'});
 const g=await f.run();
 assert.ok(g.flow.nodes.some(n=>n.capability==='analysis.opportunity'&&n.status==='succeeded'),
  JSON.stringify(g.flow.nodes.map(n=>[n.capability,n.status])));
 assert.equal(g.stage,'review');
 assert.ok(!g.flow.nodes.some(n=>n.capability.startsWith('image.')));
 assert.equal(g.flow.selectionExample?.kind,'main');
 await f.pumpImages();await f.pumpImages();
 assert.deepEqual(f.goal().artifacts.filter(a=>a.selectionExample).map(a=>a.outputKind),['main','detail']);
 assert.equal(f.renders.length,2);
});

test('主图生成后才用它作参考生成三屏长图，跨重启只产生两份独立图片交付',async t=>{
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
 assert.equal(f.renders.length,2);
 assert.equal(done.flow.selectionDetail.status,'succeeded',done.flow.selectionDetail.message);
 const detail=done.flow.selectionDetail;
 assert.equal(detail.mainJobId,image.jobId);
 assert.notEqual(detail.jobId,image.jobId);
 assert.equal(detail.width/detail.height,9/16);
 assert.equal(f.renders[0].request.size,'1024x1024');
 assert.equal(f.renders[1].request.size,'1024x1536');
 assert.equal(f.renders[1].request.aspectRatio,'9:16');
 assert.match(f.renders[1].request.prompt,/三屏长图/);
 assert.equal(f.renders[1].request.upload.buffer.toString('base64'),f.png);
 const {model,request}=f.renders[0];
 assert.equal(model,'example-local');
 assert.match(request.prompt,/花洒|面盖/);
 assert.ok(!request.upload&&!request.referenceUrl);
 const files=done.artifacts.filter(a=>a.selectionExample);
 assert.deepEqual(files.map(file=>file.title),['商品主图','商品详情页图']);
 assert.deepEqual(files.map(file=>file.imageJobId),[image.jobId,detail.jobId]);
 assert.ok(files.every(file=>file.requiredForAcceptance===false));
 const downloads=[];
 const {html,missingExample}=await selectionDocument(done,{api:async path=>{
  downloads.push(path);
  return f.platform.images.image(path.split('/')[2]);
 }});
 assert.deepEqual(downloads,[image,detail].map(j=>'images/jobs/'+j.jobId+'/image'));
 assert.equal(missingExample,false);
 const pos=html.indexOf('data:image/png;base64,'+f.png);
 assert.ok(pos>html.indexOf('形成内容方案')&&pos<html.indexOf('待核实清单',pos));
 assert.equal(html.match(/<img\b/g)?.length,2);
 assert.ok(html.includes((await f.platform.images.image(detail.jobId)).base64));
 await f.restart();await f.pumpImages();
 assert.equal(f.renders.length,2);
 assert.deepEqual(done.flow.evidenceChain,g.flow.evidenceChain);
});

test('边界 BI 更换入口后保留本轮两张 PNG 和含图报告，实时取证仍要求重新核对',async t=>{
 const service=createBrowserService({openSession:async()=>assert.fail('读取原图不应打开网站')});
 t.after(()=>service.close());
 let browser;
 const f=await fixture(t,{getBrowser:()=>browser,structured:true,vision:{sameProduct:true,dominant:true,clear:true}});
 const {id}=await f.run();
 const setEntry=async path=>{
  const request=(action,input)=>browser.exchange({action,...input},{owner:'operator'});
  const {name,description,configRevision}=(await request('status')).sites.find(s=>s.site==='bi');
  await request('editSite',{site:'bi',name,description,configRevision,loginUrl:'',
   endpoint:'https://muyajuweiyu.ecbis.cn/workTable/'+path});
 };
 // The offline replay sources its evidence from attachments. Add a real
 // BI binding to this stored plan before either image is rendered.
 await f.restart(async dir=>{
  browser=service.forWorkspace(dir);
  await setEntry('workTableHome');
  const bi=browser.reports().sites().find(s=>s.id==='agent-browser-bi');
  const store=openRuntimeStorage(dir,{offline:true});
  try{
   const data=store.load();
   data.goals.find(g=>g.id===id).flow.plan.dispatch.reportSites=[bi];
   store.save(data);
  }finally{store.close();}
 });
 await f.pumpImages();await f.pumpImages();
 const g=f.goal(),files=g.artifacts.filter(a=>a.selectionExample);
 assert.deepEqual(files.map(a=>a.outputKind),['main','detail']);
 const originals=await Promise.all(files.map(a=>f.platform.images.image(a.imageJobId)));
 await setEntry('newMonitoring');
 await f.restart();
 const saved=f.goal();
 assert.throws(()=>f.platform.flows.selectionEvidence(saved),/报表网站或执行浏览器已变化/);
 const main=saved.flow.selectionExample;
 await assert.rejects(f.platform.images.requestSelectionExample({goalId:id,version:saved.version,kind:'main',
  confirmed:true,cardId:main.cardId,briefId:main.briefId,reviewId:main.reviewId,previousJobId:main.jobId}),/报表网站或执行浏览器已变化/);
 for(const [i,file] of files.entries()){
  const image=await f.platform.images.image(file.imageJobId);
  assert.equal(image.base64,originals[i].base64);
 }
 const {html}=await selectionDocument(saved,{api:path=>f.platform.images.image(path.split('/')[2])});
 for(const image of originals)assert.ok(html.includes('data:image/png;base64,'+image.base64));
 assert.equal(f.renders.length,2);
 if(process.env.BROWSER_TEST_PLAYWRIGHT){
  const {page}=await f.openStored();
  const card=page.locator('.selection-final');
  for(const [i,file] of files.entries()){
   const thumb=card.locator('[data-image-thumbnail="'+file.imageJobId+'"] img');
   await thumb.waitFor();
   await thumb.evaluate(img=>img.decode());
   await card.locator('.text-button[data-image-view="'+file.imageJobId+'"]').click();
   const [download]=await Promise.all([page.waitForEvent('download'),
    page.locator('#image-result-dialog[open] .image-download').click()]);
   assert.ok((await readFile(await download.path())).equals(Buffer.from(originals[i].base64,'base64')));
   await page.keyboard.press('Escape');
  }
 }
});

test('读取旧选品原图仍检查交付关联、PNG 文件和工作空间岗位授权',async t=>{
 const f=await fixture(t,{structured:true});
 await f.run();await f.pumpImages();await f.pumpImages();
 const {id,flow}=f.goal(),main=flow.selectionExample.jobId,detail=flow.selectionDetail.jobId;
 const read=job=>f.platform.images.image(job);
 const original=await read(main);
 let file;
 await f.restart(dir=>{
  file=join(dir,'generated-images',main+'.png');
  const store=openRuntimeStorage(dir,{offline:true});
  try{
   const data=store.load(),goal=data.goals.find(g=>g.id===id);
   goal.artifacts.find(a=>a.imageJobId===detail).status='superseded';
   store.save(data);
  }finally{store.close();}
 });
 await assert.rejects(read(detail),/图片与当前交付物不一致/);
 await writeFile(file,Buffer.from(portrait(),'base64'));
 await assert.rejects(read(main),/文件损坏或内容与生成记录不一致/);
 await writeFile(file,Buffer.from(original.base64,'base64'));
 assert.equal((await read(main)).base64,original.base64);
 await f.unbindOwner();
 await assert.rejects(read(main),/选品岗位的工作空间绑定已变化/);
 assert.equal(f.renders.length,2);
});

test('讨论直接打开带两张本轮图片的三页报告，PDF 和两个独立 PNG 均可下载',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to verify in Chromium');
 const f=await fixture(t,{structured:true,vision:{sameProduct:true,dominant:true,clear:true}});
 await f.run();await f.pumpImages();await f.pumpImages();
 const g=f.goal(),files=g.artifacts.filter(a=>a.selectionExample);
 assert.equal(files.length,2);
 assert.equal(f.checks.length,2);
 const images=await Promise.all(files.map(a=>f.platform.images.image(a.imageJobId)));
 const detailCheck=f.checks[1].messages[1].content;
 assert.equal(detailCheck[1].image_url.url,'data:image/png;base64,'+images[1].base64);
 assert.equal(detailCheck[2].image_url.url,'data:image/png;base64,'+images[0].base64);
 assert.match(f.checks[1].messages[0].content,/分别对照主图核对/);
 const {page}=await f.openStored();
 const capture=process.env.BROWSER_TEST_CAPTURE_DIR;
 const download=async selector=>{
  const [item]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
  return {name:item.suggestedFilename(),bytes:await readFile(await item.path())};
 };
 const route=page.url();
 await page.locator('.chat-outcome [data-read-selection]').click();
 const dialog=page.locator('dialog.selection-reader[open]');
 const pages=dialog.locator('canvas');
 await pages.nth(2).waitFor();
 assert.equal(page.url(),route);
 assert.equal(await pages.count(),3);
 for(const [i,label] of ['选品结论与依据','采购与证据','三屏长图'].entries())
  assert.ok((await pages.nth(i).getAttribute('aria-label')).includes(label));
 // The reference fixture for the detail has three distinct grey panels.
 // Verify real pixels on the painted page, not just its text labels.
 const panels=await pages.nth(2).evaluate(c=>[249,388,512].map(y=>c.getContext('2d').getImageData(344*4,y*4,1,1).data[0]));
 assert.deepEqual(panels,[60,130,200]);
 const pdf=await download('[data-reader-pdf]');
 assert.equal(pdf.bytes.toString('latin1').match(/\/Type \/Page\b/g)?.length,3);
 if(capture)await writeFile(join(capture,'generated-pair.pdf'),pdf.bytes);
 await dialog.locator('[data-sheet=text]').click();
 const figures=dialog.locator('.reader-text .artwork img');
 assert.equal(await figures.count(),2);
 for(const [i,image] of images.entries())assert.ok((await figures.nth(i).getAttribute('src')).endsWith(image.base64));
 await page.keyboard.press('Escape');
 assert.equal(page.url(),route);
 await page.locator('#task-tab-artifacts').click();
 assert.deepEqual(await page.locator('.delivery-rows .delivery-file-info h3 a').allTextContents().then(a=>a.slice(1,3)),['商品主图','商品详情页图']);
 for(const [i,f] of files.entries()){
  await page.locator('.selection-lead [data-image-view="'+f.imageJobId+'"]').click();
  const png=await download('#image-result-dialog[open] .image-download');
  assert.ok(png.name.startsWith(f.title));
  assert.ok(png.bytes.equals(Buffer.from(images[i].base64,'base64')));
  await page.keyboard.press('Escape');
 }
});

test('详情服务原样返回主图时不混用，重试只生成详情图且必须绑定原主图',async t=>{
 const f=await fixture(t,{failDetail:true});
 await f.run();await f.pumpImages();await f.pumpImages();await f.restart();await f.pumpImages();
 const g=f.goal(),main=g.flow.selectionExample,failed=g.flow.selectionDetail;
 assert.equal(main.status,'succeeded');
 assert.equal(failed.status,'failed');
 assert.deepEqual(g.artifacts.filter(a=>a.selectionExample).map(a=>a.imageJobId),[main.jobId]);
 assert.equal(f.renders.length,2);
 const ask={goalId:g.id,version:g.version,confirmed:true,kind:'detail',cardId:failed.cardId,
  briefId:failed.briefId,reviewId:failed.reviewId,mainJobId:main.jobId,previousJobId:failed.jobId};
 await assert.rejects(f.platform.images.requestSelectionExample({...ask,mainJobId:'stale'}),/主图/);
 await f.platform.images.requestSelectionExample(ask);
 await assert.rejects(f.platform.images.requestSelectionExample(ask),/更新/);
 await f.pumpImages();
 assert.equal(f.renders.length,3);
 assert.equal(f.goal().flow.selectionExample.jobId,main.jobId);
 assert.equal(f.goal().flow.selectionDetail.status,'succeeded');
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

test('看图模型发现三屏详情与主图不同款时只保留主图，重新阅读不会自动补图',async t=>{
 const f=await fixture(t,{structured:true,vision:[
  {sameProduct:true,dominant:true,clear:true},{sameProduct:false,dominant:true,clear:true}
 ]});
 await f.run();await f.pumpImages();await f.pumpImages();
 const g=f.goal();
 assert.equal(g.flow.selectionExample.status,'succeeded');
 assert.equal(g.flow.selectionDetail.status,'failed');
 assert.equal(g.flow.selectionDetail.visualReview,'mismatch');
 assert.deepEqual(g.artifacts.filter(a=>a.selectionExample).map(a=>a.title),['商品主图']);
 const reads=[];
 const {html}=await selectionDocument(g,{reading:true,api:path=>{
  reads.push(path);
  return f.platform.images.image(path.split('/')[2]);
 }});
 assert.deepEqual(reads,['images/jobs/'+g.flow.selectionExample.jobId+'/image']);
 assert.equal(html.match(/<img\b/g)?.length,1);
 assert.match(html,/画面主角与所选商品不符/);
 await f.restart();await f.pumpImages();
 assert.equal(f.renders.length,2);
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
 assert.match(log,/商品主图.*画面主体 手持花洒.*未启用看图复核/);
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


test('证据仍待补齐时，仅给逐款复核支持的具体首选制作两份概念图，重启不重新计费',async t=>{
 const f=await fixture(t,{structured:true,partial:true});
 const g=await f.run();
 assert.equal(g.stage,'review');
 assert.equal(g.flow.supervision.verdict.state,'partial');
 const card=g.artifacts.find(a=>a.opportunity);
 assert.equal(card.opportunity.decision,'verify');
 assert.equal(g.flow.selectionExample?.cardId,card.id);
 assert.equal(g.flow.selectionExample?.status,'queued');
 await f.pumpImages();
 await f.restart();
 await f.pumpImages();
 await f.pumpImages();
 const result=f.goal();
 assert.equal(result.flow.supervision.verdict.state,'partial');
 assert.equal(result.flow.selectionExample.subject,'手持花洒');
 assert.equal(result.flow.selectionDetail.subject,'手持花洒');
 assert.equal(result.flow.selectionDetail.mainJobId,result.flow.selectionExample.jobId);
 assert.equal(f.renders.length,2);
 const files=result.artifacts.filter(a=>a.selectionExample);
 assert.deepEqual(files.map(a=>a.title),['商品主图','商品详情页图']);
 assert.ok(files.every(a=>a.selectionExample.cardId===card.id&&a.body.includes('选品仍待补证')&&a.body.includes('非商品实拍')));
 const {html}=await selectionDocument(result,{reading:true,api:path=>f.platform.images.image(path.split('/')[2])});
 for(const file of files)assert.ok(html.includes((await f.platform.images.image(file.imageJobId)).base64));
 assert.equal(f.renders.length,2);
});
