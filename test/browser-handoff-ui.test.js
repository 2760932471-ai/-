import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {testFrame} from './helpers/main-image-png.js';

// Stub the CLI installer and driver in the child server. All workspace storage,
// session ownership, task scheduling, HTTP requests and UI logic are real.
async function startAgentBrowser(){
 const {existsSync,writeFileSync}=await import('node:fs');
 const image='data:image/png;base64,'+testFrame(1280,720);
 return {async openSession(site,{directory}){
  const file=directory+'/'+site+'.bin';
  let verified=existsSync(file),entry='',manual=false;
  function save(){
   if(!verified)throw Error('Unverified session');
   writeFileSync(file,'synthetic login',{mode:0o600});
  }
  return {
   async login(){manual=true;verified=false;},
   async landing(){entry='homepage';},
   async open(url){entry=url;},
   async frame(){return {image,width:1280,height:720,host:manual?'login.taobao.com':entry==='homepage'?site==='tmall'?'www.tmall.com':'www.1688.com':new URL(entry).hostname};},
   async blocked(){return !verified;},
   async input(value){if(value.kind==='drag'||!manual&&value.kind==='click')verified=true;},
   ...(site==='tmall'?{async pointer(phase){if(phase==='end')verified=true;}}:{}),
   async save(){save();},
   async close({discard}){if(!discard)save();},
   async scroll(){},
   async evaluate(){
    if(!verified)return {blocked:'verification'};
    if(site==='sycm')return {url:entry,tables:[[['商品名称','访客数'],['花洒','125']]]};
    return {entry,rows:Array.from({length:12},(_,i)=>({
     title:'保温杯 '+i,price:20+i,url:'https://detail.1688.com/offer/'+(10000+i)+'.html'
    }))};
   }
  };
 }};
}

test('without extensions the workbench recovers failed setup, scales input and resumes 1688 and SYCM after login',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to test browser takeover');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const dir=await mkdtemp('/tmp/browser-handoff-ui-');
 let child,browser;
 t.after(async()=>{
  await browser?.close();
  if(child&&child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 await writeFile(dir+'/driver.mjs',`import {testFrame} from '${new URL('./helpers/main-image-png.js',import.meta.url)}';\nexport ${startAgentBrowser}`);
 await writeFile(dir+'/provision.mjs',`let attempts=0;
  export const supportsPortable=()=>false;
  export async function provisionBrowser(){
   if(!attempts++)throw Object.assign(Error(),{publicMessage:'模拟首次安装失败，请重试。'});
   return {};
  }`);
 await writeFile(dir+'/hook.mjs',`export function resolve(name,context,next){
  if(name==='./browser/provision.js'&&context.parentURL?.endsWith('/src/server.js'))
   return {shortCircuit:true,url:new URL('./provision.mjs',import.meta.url).href};
  if(name==='./browser/agent-browser.js'&&context.parentURL?.endsWith('/src/server.js'))
   return {shortCircuit:true,url:new URL('./driver.mjs',import.meta.url).href};
  return next(name,context);
 }`);
 await writeFile(dir+'/preload.mjs',`import {register} from 'node:module';register('./hook.mjs',import.meta.url);
  globalThis.fetch=async()=>{throw Error('External requests disabled');};`);
 child=spawn(process.execPath,['--import',dir+'/preload.mjs','src/server.js'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:dir,PORT:'0',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1100,height:820}});
 const errors=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#ai-config/skills/browser.investigate');
 const boot=page.locator('[data-browser-boot]');
 // Administration is available even if Chromium has never been launched.
 await page.locator('[data-bookmark-edit=dmp]').click();
 const offline=page.locator('.browser-bookmark-dialog');
 assert(!await offline.locator('[value=login]').isVisible());
 await offline.locator('[name=name]').fill('新品周榜');
 await offline.locator('[value=save]').click();
 await page.locator('[data-browser-catalog-item=dmp]').filter({hasText:'新品周榜'}).waitFor();
 // In an idle workspace only the extension path may be offered for reports.
 const connect=page.locator('[data-browser-start=dmp]');
 assert.equal(await connect.innerText(),'连接插件');
 await connect.click();
 await page.locator('[data-plugin-setup] a[href="/cloud-browser.zip"]').waitFor();
 assert.equal(await page.locator('#browser-session-dialog').count(),0);
 await page.locator('.report-extension-dialog [data-dismiss]').click();
 assert.equal(await page.locator('[data-browser-start=tmall]').count(),0);
 const startBrowser=async()=>{
  const response=page.waitForResponse(r=>r.url().endsWith('/api/browser-sessions')&&r.request().postDataJSON()?.action==='boot');
  await boot.click();
  assert.deepEqual((await response).request().postDataJSON(),{action:'boot'});
 };
 await startBrowser();
 await page.locator('.browser-boot').filter({hasText:'模拟首次安装失败'}).waitFor();
 await page.goto(base+'/#ai-config/connectors');
 await boot.filter({hasText:'重试启动'}).waitFor();
 await page.locator('[data-browser-card=dmp]').filter({hasText:'新品周榜'}).waitFor();
 await page.locator('[data-bookmark-edit=dmp]').waitFor();
 await startBrowser();
 await boot.waitFor({state:'detached'});
 for(const site of ['1688','tmall','bi','dmp','sycm'])await page.locator('[data-browser-card="'+site+'"] [data-browser-start]').waitFor();
 await page.locator('[data-browser-card=dmp]').filter({hasText:'新品周榜'}).waitFor();
 page.once('dialog',d=>d.accept());
 await page.locator('[data-bookmark-restore=dmp]').click();
 await page.locator('[data-bookmark-restore=dmp]').waitFor({state:'detached'});
 const screen=page.locator('img[data-browser-frame]'),dialog=page.locator('#browser-session-dialog');
 const finish=dialog.locator('[data-browser-finish]');
 const next=action=>page.waitForResponse(r=>r.url().endsWith('/api/browser-sessions')&&r.request().postDataJSON()?.action===action);
 // No frame was returned, but the website can be reopened without
 // making the user select a login URL.
 let intercepted=false;
 const failedFirstFrame=async route=>{
  if(intercepted||route.request().postDataJSON()?.action!=='start')return route.continue();
  intercepted=true;
  return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:'页面暂不可用。'})});
 };
 await page.route('**/api/browser-sessions',failedFirstFrame);
 await page.locator('[data-browser-card="1688"] [data-browser-start]').click();
 await page.locator('#browser-session-dialog[data-browser-recovery]').waitFor();
 assert(await finish.isHidden());
 assert.equal(await dialog.locator('[data-browser-login],[data-browser-reload]').count(),0);
 assert.equal(await dialog.getByText('在本机查看 1688 ↗').getAttribute('href'),'https://www.1688.com/');
 const homeStart=next('start');
 await dialog.getByRole('button',{name:'重新打开 1688'}).click();
 assert.equal((await homeStart).request().postDataJSON().entry,'landing');
 await dialog.locator('[data-browser-host]').filter({hasText:'www.1688.com'}).waitFor();
 await page.unroute('**/api/browser-sessions',failedFirstFrame);
 const aborted=next('cancel');
 await dialog.getByRole('button',{name:'取消'}).click();
 await aborted;
 const send=async gesture=>{
  const response=next('input');
  await gesture();
  const reply=await response;
  assert.equal(reply.status(),200);
  await page.locator('[data-browser-frame][aria-busy=false]').waitFor();
  return reply.request().postDataJSON().input;
 };
 await page.locator('[data-browser-start=tmall]').click();
 await screen.waitFor();
 await dialog.locator('[data-browser-host]').filter({hasText:'www.tmall.com'}).waitFor();
 assert.equal(await dialog.locator('[data-browser-login],[data-browser-reload]').count(),0);
 await dialog.getByRole('button',{name:'重新打开天猫'}).waitFor();
 await finish.click();
 await dialog.locator('[role=alert]').filter({hasText:'验证'}).waitFor();
 const move=async(x,y)=>{
  const box=await screen.boundingBox();
  assert(box.width>320&&box.width<1280);
  await page.mouse.move(box.x+box.width*x,box.y+box.height*y);
 };
 const click=await send(async()=>{await move(.25,.5);await page.mouse.down();await page.mouse.up();});
 assert.equal(click.kind,'click');
 assert(Math.abs(click.x-320)<=3&&Math.abs(click.y-360)<=3);
 // The remote driver must see motion before release, at the right scale.
 await move(.125,.25);await page.mouse.down();
 const down=await send(()=>move(.4,.3));
 assert.equal(down.kind,'pointer');assert.equal(down.phase,'start');
 assert(Math.abs(down.points[0].x-160)<=3&&Math.abs(down.points[0].y-180)<=3);
 assert(await finish.isDisabled());
 await dialog.locator('[data-browser-pointer]').waitFor();
 const drag=await send(()=>move(.75,.75));
 assert.equal(drag.phase,'move');assert.equal(drag.seq,1);
 assert(Math.abs(drag.points.at(-1).x-960)<=3&&Math.abs(drag.points.at(-1).y-540)<=3);
 const end=await send(()=>page.mouse.up());
 assert.equal(end.phase,'end');assert.equal(end.id,down.id);assert.equal(end.seq,2);
 await dialog.locator('[data-browser-pointer]').waitFor({state:'hidden'});
 // A quick release may be delivered without an intermediate movement event.
 await move(.25,.5);await page.mouse.down();
 await screen.evaluate(img=>img.addEventListener('pointermove',e=>e.stopImmediatePropagation(),{capture:true,once:true}));
 await move(.5,.5);
 const released=page.waitForResponse(r=>r.url().endsWith('/api/browser-sessions')&&r.request().postDataJSON()?.input?.phase==='end');
 const quick=await send(()=>page.mouse.up());
 const reply=await released;
 assert.equal(quick.phase,'start');assert.equal(quick.points.length,1);
 assert.equal(reply.status(),200);
 const up=reply.request().postDataJSON().input;
 assert.equal(up.id,quick.id);assert.equal(up.seq,1);
 assert.equal(up.points.length,1);assert(Math.abs(up.points[0].x-640)<=3);
 await dialog.locator('[data-browser-pointer]').waitFor({state:'hidden'});
 await move(.15,.2);await page.mouse.down();
 assert.equal((await send(()=>move(.3,.3))).phase,'start');
 const blurCancel=await send(()=>page.evaluate(()=>window.dispatchEvent(new Event('blur'))));
 assert.equal(blurCancel.phase,'cancel');await page.mouse.up();
 await dialog.locator('[data-browser-pointer]').waitFor({state:'hidden'});
 const input=dialog.locator('[data-browser-text]');
 await input.fill('sample-input-only');
 assert(await finish.isDisabled());
 assert.deepEqual(await send(()=>dialog.locator('[data-browser-send]').click()),{kind:'text',text:'sample-input-only'});
 assert.equal(await input.inputValue(),'');
 await finish.click();
 await dialog.waitFor({state:'detached'});
 await page.reload();
 const clear=page.locator('[data-browser-clear=tmall]');
 await clear.waitFor();
 page.once('dialog',d=>d.accept());
 await clear.click();
 await clear.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('sample-input-only')),false);

 await page.setViewportSize({width:375,height:800});
 await page.locator('[data-browser-start=tmall]').click();
 await screen.waitFor();
 assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
 const cancel=next('cancel');
 await dialog.locator('[data-browser-cancel]').click();
 assert.equal((await cancel).status(),200);
 await dialog.waitFor({state:'detached'});
 await page.setViewportSize({width:1100,height:820});

 // No new order or client-side retry. Finish must target this exact run.
 const created=await page.request.post(base+'/api/goals',{data:{requestId:randomUUID(),executionMode:'flow',text:'在1688找保温杯，只查报价'}});
 assert.equal(created.status(),201);
 const goal=await created.json();
 await page.goto(base+'/#overview/goal/'+goal.id);
 const button=page.locator('[data-browser-start="1688"][data-browser-goal="'+goal.id+'"]').first();
 await button.waitFor();
 const nodeId=await button.getAttribute('data-browser-node');
 const start=next('start');
 await button.click();
 const request=(await start).request().postDataJSON();
 assert.equal(request.entry,'landing');
 assert.equal(await dialog.locator('[data-browser-login],[data-browser-reload]').count(),0);
 assert.deepEqual({goalId:request.goalId,nodeId:request.nodeId,version:request.version},{goalId:goal.id,nodeId,version:goal.version});
 // The original challenge page must survive the handoff.
 await dialog.locator('[data-browser-host]').filter({hasText:'s.1688.com'}).waitFor();
 await send(()=>screen.click());
 const finished=next('finish');
 await finish.click();
 assert.equal((await (await finished).json()).resumed,true);
 await dialog.waitFor({state:'detached'});
 const deadline=Date.now()+18000;
 let tasks;
 do{
  await delay(250);
  tasks=await (await page.request.get(base+'/api/goals')).json();
 }while(tasks[0]?.stage!=='review'&&Date.now()<deadline);
 assert.equal(tasks[0]?.stage,'review',JSON.stringify(tasks[0]?.flow.nodes.map(n=>[n.id,n.status,n.error])));
 assert.equal(tasks.length,1);
 const node=tasks[0].flow.nodes.find(n=>n.id===nodeId);
 assert.equal(node.status,'succeeded');
 assert.equal(node.offers.length,12);
 assert.equal(tasks[0].version,goal.version);
 assert.doesNotMatch(JSON.stringify(tasks),/sample-input-only|data:image\/png;base64|synthetic login/);
 // A request to just open the site has a direct entry and does not
 // fabricate a product, a market study, or an authenticated search.
 const createdOpen=await page.request.post(base+'/api/goals',{data:{requestId:randomUUID(),executionMode:'flow',text:'打开1688'}});
 const openGoal=await createdOpen.json();
 await page.goto(base+'/#overview/goal/'+openGoal.id);
 const home=page.locator('[data-task-browser] [data-browser-entry="landing"][data-browser-start="1688"]');
 await home.waitFor();
 await home.click();
 await dialog.locator('[data-browser-host]').filter({hasText:'www.1688.com'}).waitFor();
 await dialog.locator('[data-browser-cancel]').click();
 await dialog.waitFor({state:'detached'});
 // With no configured model, the dashboard should still be readable and
 // should hand back exactly this task after the operator saves its session.
 await page.goto(base+'/#ai-config/skills/browser.investigate');
 const sycm='https://sycm.taobao.com/mc/mq/search_analyze.htm';
 await page.locator('[data-bookmark-search]').fill('sycm.taobao.com');
 const edit=page.locator('[data-bookmark-edit="sycm"]');
 await edit.waitFor();
 assert.equal(await page.locator('[data-browser-catalog-item]:visible').count(),1);
 await edit.click();
 const form=page.locator('.browser-bookmark-dialog');
 await form.locator('[name=endpoint]').fill('https://other.example.org/dashboard');
 await form.getByText('保存修改').click();
 await form.locator('[role=alert]').filter({hasText:'业务域名'}).waitFor();
 await form.locator('[name=endpoint]').fill(sycm);
 await form.getByText('保存修改').click();
 await form.waitFor({state:'detached'});
 await page.reload();
 await page.locator('[data-browser-catalog-item=sycm]').filter({hasText:sycm}).waitFor();
 const capture=process.env.BROWSER_TEST_CAPTURE_DIR;
 if(capture){
  await page.setViewportSize({width:1512,height:1050});
  await page.locator('[data-browser-bookmarks]').scrollIntoViewIfNeeded();
  await page.screenshot({path:capture+'/managed-sites.png'});
 }
 const report=page.locator('.browser-report-tools [data-seed*="生意参谋"]');
 await report.click();
 assert.equal(await page.locator('#goal').inputValue(),'用浏览器读取生意参谋报表');
 await page.locator('#submit-task').click();
 const takeover=page.locator('[data-browser-start=sycm][data-browser-goal]').first();
 await takeover.waitFor();
 const reportId=await takeover.getAttribute('data-browser-goal');
 await takeover.click();
 await dialog.locator('[data-browser-host]').filter({hasText:'sycm.taobao.com'}).waitFor();
 await send(()=>screen.click());
 const confirmed=next('finish');
 await finish.click();
 assert.equal((await (await confirmed).json()).resumed,true);
 await dialog.waitFor({state:'detached'});
 const until=Date.now()+12000;
 let step;
 do{
  const found=(await (await page.request.get(base+'/api/goals')).json()).find(g=>g.id===reportId);
  step=found.flow.nodes.find(n=>n.capability==='browser.investigate');
  if(step.status==='succeeded')break;
  await delay(250);
 }while(Date.now()<until);
 assert.equal(step.status,'succeeded',step.error);
 const completed=(await (await page.request.get(base+'/api/goals')).json()).find(g=>g.id===reportId);
 assert(completed.artifacts.some(a=>a.runId===step.runId&&a.evidence===sycm&&a.browserObservation?.tables.length));
 assert(completed.flow.evidenceChain.items.some(i=>i.sources.some(s=>s.url===sycm&&s.quote.includes('125'))));
 await page.goto(base+'/#ai-config/connectors');
 const connected=page.locator('[data-browser-card=sycm]');
 await connected.filter({hasText:sycm}).waitFor();
 await connected.filter({hasText:'会话已保存'}).waitFor();
 page.once('dialog',d=>d.accept());
 await connected.getByText('删除',{exact:true}).click();
 await connected.waitFor({state:'detached'});
 await page.reload();
 await page.locator('.bookmark-trash summary').click();
 assert.equal(await connected.count(),0);
 page.once('dialog',d=>d.accept());
 await page.locator('[data-bookmark-restore=sycm]').click();
 await connected.filter({hasText:'未保存会话'}).waitFor();
 assert(!(await connected.innerText()).includes(sycm));
 assert.deepEqual(errors,[]);
});
