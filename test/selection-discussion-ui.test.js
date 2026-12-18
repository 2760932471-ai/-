import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {open} from './helpers/muyaju-workbench.js';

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

test('讨论只显示本轮决策、内容方案与两张图，内容方案可原地打开，切换版本时不复用',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await open(t);
 await page.route('**/*',route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(!name)return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>报告</title>'});
  if(!/^[a-z0-9-]+\.js$/.test(name))return route.abort();
  return readFile(new URL('../public/'+name,import.meta.url)).then(body=>route.fulfill({contentType:'text/javascript',body}));
 });
 await page.goto('https://workbench.test/');
 await page.evaluate(async goal=>{
  const {createFlowsUI}=await import('/flows.js');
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
  goal.messages=[
   {role:'human',text:'选品问题'},
   {role:'coordinator',text:'初筛分析',runId:'previous',artifactIds:['stale']},
   {role:'coordinator',text:'取证进度',reportStageFor:'read'},
   {role:'agent',text:'图片成功提醒',artifactIds:['file-main']},
   {role:'coordinator',text:'报告正文',reportVersion:1,artifactIds:['card']},
   {role:'coordinator',text:'保留回复',replyTo:'human'}
  ];
  const state={goals:[goal],goal:'g',flows:{capabilities:[]}};
  const blank=()=>'';
  const ui=createFlowsUI({state,api,esc:String,badge:String,expandedPanels:new Set(),drafts:{},
    thumbnail:id=>'<img src="data:image/png;base64,'+inputs[id]+'">',
    discussionUI:{composer:blank,modelPicker:blank,uploadButton:blank}});
  window.paint=()=>{document.body.innerHTML=ui.discussion(goal,m=>m.text);ui.syncSelectionReader();};
  window.g=goal;window.paint();
 },proposal());
 const card=page.locator('.selection-final');
 assert.equal(await card.count(),1);
 assert.match(await card.innerText(),/选品决策报告[\s\S]*形成内容方案[\s\S]*商品主图[\s\S]*商品详情页图[\s\S]*待复核/);
 assert.equal(await card.locator('img').count(),2);
 assert.equal(await card.locator('[data-customer-copy]').count(),4);
 assert.doesNotMatch(await page.locator('.chat-log').innerText(),/初筛分析|取证进度|图片成功提醒|证据链/);
 assert.match(await page.locator('.chat-log').innerText(),/选品问题.*保留回复/s);
 const url=page.url();
 await card.locator('[data-report-kind="plan"]').click();
 const reader=page.locator('.selection-reader[open]');
 await reader.locator('.reader-text main').waitFor();
 assert.equal(await reader.locator('.reader-text img').count(),2);
 assert.equal(page.url(),url);
 await page.evaluate(()=>{window.g.flow.selectionDetail.mainJobId='obsolete';window.paint();});
 assert.equal(await card.locator('img').count(),1);
 await page.evaluate(()=>{window.g.version++;window.paint();});
 assert.equal(await reader.count(),0);
 assert.equal(await card.count(),0);
});
