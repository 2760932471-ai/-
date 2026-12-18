import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {open} from './helpers/muyaju-workbench.js';
import {selectionDelivery,customerSelection,deliveryDownload,selectionDocument} from '../public/selection-report.js';

function proposal(){
 const subject='厨房单槽水槽',name='核对台面开孔和安装条件，再决定是否打样';
 const reference={title:'生意参谋 · 市场排行',location:'表 1 第 3 行',quote:'厨房单槽水槽 · 支付买家数 10～50'};
 const lead={name,subject,priority:'优先验证',path:'new',citations:[reference],scenario:'厨房换槽',
  observation:'有家用单槽链接出现支付记录，具体成交规格仍待核实。',
  requirement:'核对柜体尺寸及安装余量',test:'将开孔尺寸图与现场台面逐项核对。'};
 const opportunity={qualitative:true,decision:'verify',subject,direction:name,directions:[lead],
  concept:{position:'换槽前先量好台面，再核对开孔图',content:{main:'展示槽体与台面的贴合位置。',detail:['用开孔图标出测量点。']}}};
 const base={goalId:'g',version:1,status:'draft'};
 const card={...base,id:'card',runId:'r',taskId:'pick',opportunity};
 const items=[{id:'card-1',conclusion:name,sources:[reference]}];
 const flow={plan:{dispatch:{muyajuProcess:{channelGuide:'muyaju',scopeSource:'employee',category:'卫浴五金',qualitative:true}}},
  evidenceChain:{version:1,items},supervision:{verdict:{state:'partial'}},
  nodes:[{id:'pick',runId:'r',status:'succeeded',capability:'analysis.opportunity',artifactIds:['card']}]};
 const artifacts=[card];
 for(const kind of ['main','detail']){
  const target={kind,cardId:'card',briefId:null,reviewId:null},jobId='art-'+kind;
  flow[kind==='main'?'selectionExample':'selectionDetail']={...target,jobId,subject,status:'succeeded',
   visualReview:'unavailable',...(kind==='detail'?{mainJobId:'art-main'}:{})};
  artifacts.push({...base,id:'file-'+kind,selectionExample:target,outputKind:kind,imageJobId:jobId});
 }
 return {id:'g',text:'近期有哪些方向值得打样',version:1,mode:'flow',stage:'review',flow,artifacts};
}

test('本轮同款图文概念稿与客户版分开，失效或错款图片不随讨论区报告导出',async()=>{
 const goal=proposal(),data=selectionDelivery(goal);
 assert.equal(data.jobId,'art-main');
 assert.equal(data.detailJobId,'art-detail');
 assert.equal(data.conceptOnly,true);
 assert.match(data.report.internal,/画面主体待核/);
 assert.equal(customerSelection(goal).jobId,null);
 for(const change of [
  g=>g.flow.selectionDetail.mainJobId='old',
  g=>g.flow.selectionDetail.subject='花洒',
  g=>g.flow.selectionDetail.visualReview='uncertain',
  g=>g.flow.selectionDetail.status='failed',
  g=>g.artifacts[2].status='superseded',
  g=>g.flow.selectionDetail.jobId='art-main',
  g=>g.artifacts[2].version=0
 ]){
  const variant=proposal();change(variant);
  assert.equal(selectionDelivery(variant).detailJobId,null);
  await assert.rejects(deliveryDownload(variant,'detail',()=>assert.fail('不读取旧图')),/没有通过/);
 }
 goal.flow.selectionExample.visualReview='passed';
 goal.flow.selectionDetail.visualReview='passed';
 assert.equal(selectionDelivery(goal).conceptOnly,true);
 goal.flow.supervision.verdict.state='complete';
 assert.equal(selectionDelivery(goal).conceptOnly,false);
 assert.equal(customerSelection(goal).detailJobId,'art-detail');
 goal.flow.evidenceChain.version=0;
 assert.equal(selectionDelivery(goal),undefined);
});

test('未授权时保留两份报告的文字和明确缺图提示，不泄露接口报错',async()=>{
 const goal=proposal(),api=()=>{throw Error('SECRET')};
 const html=await (await deliveryDownload(goal,'plan',api)).text();
 assert.match(html,/商品主图、商品详情页图未能载入/);
 assert.doesNotMatch(html,/<img\b|SECRET/);
 const report=await selectionDocument(goal,{api,includeConcepts:true});
 assert.equal(report.missingExample,true);
 assert.doesNotMatch(report.html,/<img\b|SECRET/);
});

test('Chromium 验证待补证报告、内容方案及两个独立 PNG 复用同一对原图，读取时重新鉴权',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await open(t);
 await page.route('**/*',route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(!name)return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>报告</title>'});
  if(!/^[a-z-]+\.js$/.test(name))return route.abort();
  return readFile(new URL('../public/'+name,import.meta.url)).then(body=>route.fulfill({contentType:'text/javascript',body}));
 });
 await page.goto('https://workbench.test/');
 const result=await page.evaluate(async goal=>{
  const {selectionDocument,readingPages,deliveryDownload}=await import('/selection-report.js');
  const bytes=async file=>btoa(Array.from(new Uint8Array(await file.arrayBuffer()),x=>String.fromCharCode(x)).join(''));
  const inputs={},calls=[];
  for(const kind of ['main','detail']){
   const c=document.createElement('canvas');
   c.width=kind==='main'?128:72;c.height=128;
   const ctx=c.getContext('2d');
   ctx.fillStyle=kind==='main'?'#6e8887':'#89a5ac';ctx.fillRect(0,0,c.width,c.height);
   ctx.fillStyle='#123345';ctx.font='10px sans-serif';ctx.fillText('TEST '+kind,8,60);
   inputs['art-'+kind]=c.toDataURL().split(',')[1];
  }
  const api=async path=>{
   calls.push(path);
   const id=path.split('/')[2];
   return {mime:'image/png',base64:inputs[id]};
  };
  const report=await selectionDocument(goal,{api,reading:true});
  const view=await readingPages(goal,report);
  const ctx=view.pages[2].getContext('2d');
  const colors=[100,340].map(x=>Array.from(ctx.getImageData(x*4,230*4,1,1).data));
  const plan=await (await deliveryDownload(goal,'plan',api)).text();
  const pdf=await bytes(await deliveryDownload(goal,'pdf',api));
  const both=Object.keys(inputs).every(key=>plan.includes(inputs[key])&&report.html.includes(inputs[key]));
  const main=await bytes(await deliveryDownload(goal,'main',api)),detail=await bytes(await deliveryDownload(goal,'detail',api));
  return {colors,plan,pdf,both,calls,same:main===inputs['art-main']&&detail===inputs['art-detail']};
 },proposal());
 assert.equal(result.both,true);assert.equal(result.same,true);
 assert.deepEqual(result.colors,[[110,136,135,255],[137,165,172,255]]);
 assert.equal(result.calls.length,8);
 assert.match(result.plan,/内部评审 · 画面主体待核/);
 const pdf=Buffer.from(result.pdf,'base64');
 assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length,3);
 if(process.env.BROWSER_TEST_CAPTURE_DIR){
  await writeFile(join(process.env.BROWSER_TEST_CAPTURE_DIR,'delivery-pair.pdf'),pdf);
  await writeFile(join(process.env.BROWSER_TEST_CAPTURE_DIR,'delivery-plan.html'),result.plan);
 }
 for(const width of [1280,375]){
  await page.setViewportSize({width,height:850});
  await page.setContent(result.plan);
  assert.deepEqual(await page.locator('figure img').evaluateAll(nodes=>nodes.map(i=>[i.naturalWidth,i.naturalHeight])),[[72,128],[128,128]]);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
});
