import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Chrome 检查网站短暂 502 后按原请求恢复，不再开标签页或重放检查',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT for the workbench in Chromium');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 page.setDefaultTimeout(7500);
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.host!=='workbench.test')return route.abort();
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><body><main data-browser-card-groups><div data-browser-card></div></main></body>'});
  if(!/^\/[a-z-]+\.js$/.test(url.pathname))return route.abort();
  return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../public'+url.pathname,import.meta.url))});
 });
 await page.goto('https://workbench.test/');
 await page.evaluate(async()=>{
  const {createBrowserSessions}=await import('/browser-sessions.js');
  const {requestAPI}=await import('/api-response.js');
  const sites=['sycm','dmp','bi'].map(site=>({site,name:site==='sycm'?'生意参谋':site,preset:true,endpoint:'https://'+site+'.test/',state:'saved',supervised:true,monitored:true}));
  const plan={sites,key:'K',id:'space'};
  const reportExecution=window.execution={mode:'computer',extension:true,connected:false,revision:1,reconnectable:true,checkRetry:true};
  const log=window.log={plugin:[],posts:[],toasts:[],faults:{status:[502],start:[502],finish:[504]}};
  window.chrome??={};
  window.chrome.runtime={sendMessage(id,msg,reply){
   const op=msg.command?.op||msg.action;
   if(op!=='status')log.plugin.push(op);
   const value=op==='status'?{sites,device:'D',approval:'A',pluginVersion:'1.14.11'}:
    op==='open'?{opened:true,supervised:true}:{receipt:'receipt'};
   reply({installed:true,value});
  }};
  async function send(_,options){
   const body=JSON.parse(options.body),action=body.action;
   log.posts.push(body);
   const fault=log.faults[action]?.shift();
   if(fault)return new Response('<h1>proxy</h1>',{status:fault});
   if(action==='computerJoin')reportExecution.connected=true;
   if(action==='computerNext')return new Promise(()=>{});
   return Response.json(({status:{sites,reportExecution},computerInfo:{...reportExecution,plan},computerJoin:{...reportExecution,link:'L'},
    start:{sessionId:'lease',computer:true},finish:{saved:true,message:'检查完成'},cancel:{ok:true}})[action]);
  }
  const ui=window.ui=createBrowserSessions({state:{agentBrowser:false,agentBrowserStatus:{siteManagement:true,reportExtension:true}},
   api:(route,options)=>requestAPI(route,options,'W',send),esc:String,currentWorkspace:()=>'W',refresh(){},toast:text=>log.toasts.push(text)});
  await ui.restoreReports();
  await ui.tick();
 });
 const open=()=>page.locator('[data-browser-card=sycm] [data-browser-start=sycm]').click();
 const count=action=>page.evaluate(action=>log.posts.filter(row=>row.action===action).length,action);
 const dialog=page.locator('.report-extension-dialog');
 const alert=dialog.locator('[role=alert]');
 assert.equal(await count('status'),2);
 await open();
 await page.waitForFunction(()=>log.toasts.includes('检查完成'));
 const {posts,plugin}=await page.evaluate(()=>log);
 const starts=posts.filter(p=>p.action==='start'),ends=posts.filter(p=>p.action==='finish');
 for(const pair of [starts,ends]){
  assert.equal(pair.length,2);assert.deepEqual(pair[0],pair[1]);
  assert.ok(pair[0].requestId);assert.equal(pair[0].link,'L');
 }
 assert.notEqual(starts[0].requestId,ends[0].requestId);
 assert.deepEqual(plugin,['open','check']);
 await page.evaluate(()=>{log.faults.finish=[502,502,502];log.toasts=[];});
 await open();
 await alert.filter({hasText:/HTTP 502.*端口转发/}).waitFor();
 assert.match(await dialog.locator('[data-tab-intro]').textContent(),/工作台连接中断/);
 assert.equal(await count('finish'),5);
 assert.deepEqual(await page.evaluate(()=>log.toasts),[]);
 await dialog.locator('[data-extension-retry]').click();
 await page.waitForFunction(()=>log.toasts.includes('检查完成'));
 const resumed=await page.evaluate(()=>log);
 assert.equal(new Set(resumed.posts.filter(p=>p.action==='finish').slice(2).map(p=>p.requestId)).size,1);
 assert.deepEqual(resumed.plugin,['open','check','open','check']);
 await page.evaluate(()=>{log.faults.start=[403];});
 await open();
 await alert.filter({hasText:/未获授权/}).waitFor();
 assert.equal(await count('start'),4);
 await dialog.locator('[data-browser-cancel]').click();
 await page.evaluate(()=>{log.faults.start=[502];});
 await open();
 await dialog.locator('[data-tab-intro]').filter({hasText:'正在重新确认'}).waitFor();
 await dialog.locator('[data-browser-cancel]').click();
 await page.waitForTimeout(600);
 assert.equal(await count('start'),5);
 assert.deepEqual(await page.evaluate(()=>log.plugin),resumed.plugin);
 // A task handback and an older server have no ordinary-check retry contract.
 await page.evaluate(async()=>{
  log.faults.start=[502];
  await ui.open('sycm',{id:'goal',version:1},{id:'step'});
 });
 await alert.filter({hasText:/HTTP 502/}).waitFor();
 const taskStart=await page.evaluate(()=>log.posts.filter(p=>p.action==='start').at(-1));
 assert.equal(taskStart.goalId,'goal');assert.equal(taskStart.requestId,undefined);
 assert.equal(await count('start'),6);
 await dialog.locator('[data-browser-cancel]').click();
 await page.evaluate(async()=>{
  execution.checkRetry=false;
  log.faults.start=[503];
  await ui.tick();
 });
 await open();
 await alert.filter({hasText:/HTTP 503/}).waitFor();
 assert.equal(await count('start'),7);
 assert.equal(await page.evaluate(()=>log.posts.filter(p=>p.action==='start').at(-1).requestId),undefined);
 assert.deepEqual(errors,[]);
});
