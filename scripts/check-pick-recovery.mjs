// Local Chromium regression check. Platform HTML and Chrome transport are fixtures;
// the workbench module, extension worker, bridge and offer reader are real code.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',headless:true,ignoreDefaultArgs:['--disable-popup-blocking'],args:['--no-sandbox']});
try{
 const ctx=await browser.newContext(),base='http://127.0.0.1:3099',errors=[];
 const page=await ctx.newPage();page.on('pageerror',error=>errors.push(error.message));
 const goal={id:'browser-recovery',mode:'flow',version:1,text:'在1688选冬季杯子',artifacts:[],flow:{
  calls:0,policy:{maxCalls:12},nodes:[{id:'pick',capability:'sourcing.1688',status:'pending',offers:[]}],
  plan:{contract:{decision:{sources:'available'}},deliberation:{version:1,mode:'open',adaptive:true,
   options:[{id:'commute',label:'通勤用杯'}],actions:[{nodeId:'pick',capability:'sourcing.1688',query:'防漏保温杯',directionIds:['commute']}]}}
 }};
 const html=`<!doctype html><meta charset="utf-8"><button id="start">开始任务</button><div id="panel"></div><script type="module">
 import {createPickBrowser} from '/pick-browser.js';
 window.goal=${JSON.stringify(goal)};window.writes=[];
 const state={goal:goal.id,goals:[goal]},render=()=>document.querySelector('#panel').innerHTML=ui.panel(goal);
 const ui=createPickBrowser({state,esc:String,render,act:async(...args)=>writes.push(args)});
 document.querySelector('#start').onclick=render;
 window.approve=()=>{goal.flow.nodes[0].status='needs_input';render();};
 </script>`;
 await ctx.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===base&&url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(url.origin===base&&/^\/[a-z0-9-]+\.js$/.test(url.pathname))return route.fulfill({contentType:'text/javascript',body:await readFile('public'+url.pathname)});
  if(url.host==='s.1688.com')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<main>'+Array.from({length:12},(_,i)=>`<article><a href="https://detail.1688.com/offer/${100+i}.html"><h3>防漏保温杯 ${i}</h3><span>¥${12+i}</span></a></article>`).join('')+'</main>'});
  return route.abort();
 });
 await page.goto(base);await page.waitForFunction(()=>typeof approve==='function');
 await page.locator('#start').click();
 assert.equal(ctx.pages().length,1);
 assert.equal(await page.locator('[data-pick-open]').count(),0);
 await page.evaluate(()=>approve());
 const popup=ctx.waitForEvent('page');await page.locator('[data-pick-open]').click();const search=await popup;
 await search.waitForURL('https://s.1688.com/**');
 assert.equal(new URL(search.url()).searchParams.get('keywords'),'防漏保温杯');
 assert.equal(ctx.pages().length,2);
 await page.bringToFront();
 assert.equal(await page.locator('[data-pick-open]').count(),1);
 assert.equal(await page.locator('[data-cloud-workspace]').getAttribute('data-cloud-workspace'),'default');
 const saved={pair:{tabId:1,doc:'workbench',workspace:'default',scope:base+'/'}},tab={id:2,windowId:7,url:search.url()};
 let listener;
 globalThis.chrome={
  runtime:{onMessage:{addListener:fn=>{listener=fn;}},onMessageExternal:{addListener(){}}},
  tabs:{query:async()=>[tab]},
  storage:{session:{get:async key=>structuredClone(key===null?saved:{[key]:saved[key]}),set:async data=>Object.assign(saved,structuredClone(data)),remove:async keys=>keys.forEach(key=>delete saved[key])}},
  scripting:{executeScript:async({target,func,args})=>{assert.equal(target.tabId,2);return [{documentId:'search',result:await search.evaluate(func,args?.[0])}];}}
 };
 await import('../browser-connector/worker.js');
 await page.exposeFunction('bridgeMessage',cmd=>new Promise(resolve=>listener(cmd,{tab:{id:1,windowId:7},documentId:'workbench'},resolve)));
 // Simulate the isolated content-script runtime; external extension-ID messaging
 // is unavailable, as on a custom workbench host.
 await page.evaluate(()=>{window.chrome.runtime={sendMessage:(...args)=>{
  if(typeof args[0]==='string')return args[2](null);
  return window.bridgeMessage(args[0]);
 }};});
 await page.addScriptTag({content:await readFile('browser-connector/bridge.js','utf8')});
 await page.waitForFunction(()=>writes.length>0,{},{timeout:20000});
 const [action,payload,id]=await page.evaluate(()=>writes[0]);
 assert.equal(action,'browserOffers');assert.equal(id,goal.id);assert.equal(payload.expectedVersion,1);
 assert.equal(payload.query,'防漏保温杯');assert.equal(payload.directionId,'pick/commute/防漏保温杯');assert.equal(payload.rows.length,12);
 assert.deepEqual(errors,[]);
 console.log('PASS real Chromium: no planning popup, approved search, paired bridge, 12 goal-bound quotations; no live 1688 request.');
}finally{await browser.close();}
