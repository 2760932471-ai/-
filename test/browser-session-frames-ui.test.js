import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testFrame} from './helpers/main-image-png.js';

// Serve only the actual workbench module and CSS. The API can hold a JPEG
// response in flight while the operator clicks or a redirect completes.
test('login paints inline frames immediately, sends input ahead of stale pixels and pauses polling off-screen',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to test login frames');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1050,height:740}});
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',route=>{
  const file=new URL(route.request().url()).pathname.slice(1);
  if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser-sessions.css"><body></body>'});
  if(!['style.css','browser-sessions.css','task-browser.js','deliberation.js','goal-language.js','employee-categories.js','browser-sessions.js','browser-bookmarks.js','report-computer.js','report-extension.js'].includes(file))return route.abort();
  return readFile(new URL('../public/'+file,import.meta.url)).then(body=>route.fulfill({contentType:file.endsWith('js')?'text/javascript':'text/css',body}));
 });
 await page.goto('https://workbench.test/');
 await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
 await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
 const dmp='dmp.taobao.com',login='login.taobao.com';
 await page.evaluate(async image=>{
  const {createBrowserSessions}=await import('/browser-sessions.js');
  const first={host:'login.taobao.com',image,width:960,height:540,frameId:'first'};
  const next={...first,host:'dmp.taobao.com',frameId:'next',loading:true};
  const custom='custom-12085dfe-bd89-4611-b8b1-a30f19c7f10b';
  const name='业务<em>报表</em>';
  const node={id:'reports',runId:'run',status:'needs_input',browserHandoff:custom};
  const goal={id:'task',version:4,flow:{nodes:[node]}};
  window.calls=[];
  window.paused=false;
  Object.defineProperty(document,'hidden',{get:()=>window.paused});
  const api=async(_,options)=>{
   const msg=JSON.parse(options.body);
   calls.push(msg);
   if(msg.action==='status')return {sites:[{custom:true,site:custom,name,endpoint:'https://business.test/',state:'waiting'}]};
   if(msg.action==='start'&&msg.site===custom)return {sessionId:'other',fastFrames:true,frame:{...first,host:'business.test',problem:'网站正在维护。'}};
   if(msg.action==='start')return {sessionId:'lease',ttlMs:300000,fastFrames:true,frame:first};
   if(msg.action==='frame'){
    if(msg.previousFrameId==='first')return new Promise(resolve=>{window.release=()=>resolve(first);});
    return msg.previousFrameId?{frameId:'next',unchanged:true,loading:true}:next;
   }
   if(msg.action==='input'&&msg.input.kind==='text')throw Error('Unconfirmed text submission');
   if(msg.action==='input')return {ok:true,frame:next};
   if(msg.action==='login')return {ok:true,frame:{loading:true,problem:'登录页暂时无法访问。'}};
   if(msg.action==='landing')return {ok:true,frame:next};
   return {};
  };
  const esc=value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;');
  const ui=createBrowserSessions({state:{agentBrowser:true,goals:[goal]},api,currentWorkspace:()=>'w',esc});
  window.taskLink=ui.button(custom,goal,node);
  await ui.open('dmp');
 },'data:image/png;base64,'+testFrame(960,540));
 const host=page.locator('[data-browser-host]'),progress=page.locator('[data-browser-progress]');
 const commands=()=>page.evaluate(()=>calls);
 assert.equal(await host.textContent(),login);
 assert.deepEqual(await commands(),[{action:'start',site:'dmp',includeFrame:true}]);
 await page.clock.runFor(200);
 assert.equal((await commands())[1].previousFrameId,'first');
 await page.evaluate(()=>{
  document.querySelector('[data-remote-key="Enter"]').click();
 });
 assert.equal(await host.textContent(),dmp);
 assert(await page.locator('[data-browser-finish]').isDisabled());
 const input=(await commands())[2];
 assert.equal(input.frameId,'first');
 assert.equal(input.includeFrame,true);
 assert.deepEqual(input.input,{kind:'key',key:'Enter'});
 await page.evaluate(()=>release());
 assert.equal(await host.textContent(),dmp);
 await page.clock.runFor(9000);
 assert.match(await progress.textContent(),/重新验证/);
 assert.equal(await page.locator('[data-browser-reload]').count(),0);
 assert(await page.locator('[data-browser-homepage]').isVisible());
 const events=await commands();
 assert.equal(events.filter(r=>r.action==='input').length,1);
 const idle=events.slice(3);
 assert(idle.length>=6&&idle.length<30);
 assert(idle.every(r=>r.action==='frame'&&r.previousFrameId==='next'));
 await page.evaluate(()=>{
  const screen=document.querySelector('[data-browser-frame]');
  for(let i=0;i<3;i++)screen.dispatchEvent(new WheelEvent('wheel',{deltaY:120}));
 });
 const scrolls=(await commands()).filter(r=>r.input?.kind==='scroll');
 assert.deepEqual(scrolls.map(r=>r.input.dy),[120,240]);

 // A lost acknowledgment may mean the text was accepted remotely. Re-read
 // the page, clear the local field and never send the same input on a timer.
 await page.evaluate(()=>{
  document.querySelector('[data-browser-text]').value='test-only';
  document.querySelector('[data-browser-send]').click();
 });
 assert.equal(await page.locator('[data-browser-text]').inputValue(),'');
 await page.clock.runFor(900);
 assert.equal((await commands()).filter(r=>r.input?.kind==='text').length,1);
 assert.equal(await host.textContent(),dmp);
 assert.match(await page.locator('dialog [role=alert]').textContent(),/未确认/);
 await page.evaluate(()=>document.querySelector('[data-browser-login]').click());
 assert.equal(await progress.textContent(),'登录页暂时无法访问。');
 assert(await page.locator('[data-browser-frame]').isHidden());
 assert(await page.locator('[data-browser-finish]').isDisabled());
 await page.evaluate(()=>document.querySelector('[data-browser-landing]').click());
 assert.equal(await host.textContent(),dmp);
 await page.setViewportSize({width:375,height:760});
 assert(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
 await page.evaluate(()=>{window.paused=true;document.dispatchEvent(new Event('visibilitychange'));});
 const n=(await commands()).length;
 await page.clock.runFor(8000);
 assert.equal((await commands()).length,n);
 assert.equal(await page.locator('[data-browser-frame]').getAttribute('src'),null);
 await page.evaluate(()=>document.querySelector('[data-browser-cancel]').click());
 assert.equal((await commands()).at(-1).action,'cancel');

 // Opening a task directly has no settings panel or cached bookmark list.
 await page.evaluate(()=>{
  window.paused=false;
  document.body.innerHTML=window.taskLink;
  document.querySelector('[data-browser-start]').click();
 });
 assert.equal(await host.textContent(),'business.test');
 const [status,handoff]=(await commands()).slice(-2);
 assert.deepEqual(status,{action:'status'});
 assert.deepEqual(handoff,{action:'start',site:'custom-12085dfe-bd89-4611-b8b1-a30f19c7f10b',goalId:'task',nodeId:'reports',version:4,runId:'run',includeFrame:true});
 assert.equal(await page.locator('dialog h2').textContent(),'业务<em>报表</em> · 接管浏览器');
 assert.doesNotMatch(await page.locator('dialog header').textContent(),/淘宝/);
 assert.equal(await progress.textContent(),'网站正在维护。');
 assert(await page.locator('[data-browser-finish]').isDisabled());
 assert.deepEqual(errors,[]);
});
