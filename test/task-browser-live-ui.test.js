import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

// Installed in the child server only. The CLI, page reader and screenshots
// are real. All requests are intercepted before the first navigation.
async function startAgentBrowser(){
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const {existsSync}=await import('node:fs');
 const {setTimeout:sleep}=await import('node:timers/promises');
 const execute=promisify(execFile);
 function fixture(){
  document.body.style='background:#f7f5f1;padding:30px;font:24px sans-serif;color:#312f2e';
  document.body.innerHTML='<h1 style="font-size:36px;color:#c44f19">保温杯 · 模拟报价页</h1>'+
   '<main style="display:grid;grid-template-columns:repeat(4,1fr);gap:20px">'+
   Array.from({length:12},(_,i)=>'<a style="background:white;padding:20px;color:inherit;text-decoration:none" href="https://detail.1688.com/offer/'+(10000+i)+'.html">'+
    '<h2 style="font-size:24px">保温杯 '+(i+1)+'</h2><span style="color:#c44f19">￥'+(20+i)+'/只</span></a>').join('')+'</main>';
  return true;
 }
 function run(file,args,options){
  if(args.at(-2)!=='open')return execute(file,args,options);
  const flags=args.slice(0,-2);
  if(new URL(args.at(-1)).origin!=='https://s.1688.com')throw Error('Unexpected navigation');
  return (async()=>{
   const route=await execute(file,[...flags,'network','route','**/*','--body','{}'],options);
   if(!JSON.parse(route.stdout).success)throw Error('Network was not isolated');
   const result=await execute(file,args,options);
   const loaded=await execute(file,[...flags,'eval','('+fixture+')()'],options);
   if(!JSON.parse(loaded.stdout).success)throw Error('Test page unavailable');
   return result;
  })();
 }
 const launch=agentSessions({bin:process.env.AGENT_BROWSER_TEST_BIN,run,executable:process.env.BROWSER_TEST_EXECUTABLE});
 return {async openSession(...args){
  const driver=await launch(...args);
  return {...driver,async evaluate(expr){
   // Hold the read until the UI has exercised its live controls. Waiting
   // here also catches implementations that only show an image on success.
   const deadline=Date.now()+45000;
   while(!existsSync(process.env.DATA_DIR+'/continue')&&Date.now()<deadline)await sleep(100);
   return driver.evaluate(expr);
  }};
 }};
}

test('task discussion follows the actual 1688 browser without an extension or login prompt',async t=>{
 const {BROWSER_TEST_PLAYWRIGHT,BROWSER_TEST_EXECUTABLE,AGENT_BROWSER_TEST_BIN,BROWSER_TEST_CAPTURE_DIR}=process.env;
 if(!BROWSER_TEST_PLAYWRIGHT||!AGENT_BROWSER_TEST_BIN)return t.skip('Set BROWSER_TEST_PLAYWRIGHT and AGENT_BROWSER_TEST_BIN to check the live task browser');
 const {chromium}=await import(BROWSER_TEST_PLAYWRIGHT);
 const dir=await mkdtemp('/tmp/task-browser-live-');
 const proceed=()=>writeFile(dir+'/continue','ok');
 let child,browser;
 t.after(async()=>{
  await proceed();
  await browser?.close();
  if(child&&child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 const real=new URL('../src/browser/agent-browser.js',import.meta.url);
 await writeFile(dir+'/provision.mjs','export const supportsPortable=()=>false,provisionBrowser=async()=>({});');
 await writeFile(dir+'/driver.mjs',`import {agentSessions} from '${real}';\nexport ${startAgentBrowser}`);
 await writeFile(dir+'/hook.mjs',`export function resolve(name,context,next){
  if(name==='./browser/provision.js'&&context.parentURL?.endsWith('/src/server.js'))
   return {shortCircuit:true,url:new URL('./provision.mjs',import.meta.url).href};
  if(name==='./browser/agent-browser.js'&&context.parentURL?.endsWith('/src/server.js'))
   return {shortCircuit:true,url:new URL('./driver.mjs',import.meta.url).href};
  return next(name,context);
 }`);
 await writeFile(dir+'/preload.mjs',`import {register} from 'node:module';register('./hook.mjs',import.meta.url);
  globalThis.fetch=async()=>{throw Error('External requests disabled');};`);
 child=spawn(process.execPath,['--import',dir+'/preload.mjs','src/server.js','--agent-browser'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:dir,PORT:'0',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:'',
   AGENT_BROWSER_TEST_BIN,BROWSER_TEST_EXECUTABLE}
 });
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:process.env.BROWSER_UI_EXECUTABLE||BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[],actions=[];
 page.setDefaultTimeout(20000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',request=>{
  if(request.url().endsWith('/api/browser-sessions'))actions.push(request.postDataJSON()?.action);
 });
 async function create(text){
  const response=await page.request.post(base+'/api/goals',{data:{requestId:randomUUID(),executionMode:'flow',text}});
  assert.equal(response.status(),201);
  return response.json();
 }
 const other=await create('只用附件分析客户反馈');
 const goal=await create('在1688找保温杯，只查报价');
 const observe=async(extra={})=>{
  const response=await page.request.post(base+'/api/browser-sessions',{
   headers:{'X-Workspace-ID':'default'},data:{action:'observe',goalId:goal.id,version:goal.version,...extra}
  });
  assert.equal(response.status(),200);
  assert.equal(response.headers()['cache-control'],'no-store');
  return response.json();
 };
 await page.goto(base+'/#overview/goal/'+goal.id);
 const panel=page.locator('[data-task-browser]');
 const frame=panel.locator('img[data-task-browser-frame]');
 const toggle=panel.locator('[data-task-browser-toggle]');
 const capture=async name=>{
  if(BROWSER_TEST_CAPTURE_DIR)await page.screenshot({path:BROWSER_TEST_CAPTURE_DIR+'/task-browser46-'+name+'.png'});
 };
 const verifyLayout=async name=>{
  try{await frame.waitFor();}
  catch(error){
   const current=(await (await page.request.get(base+'/api/goals')).json()).find(g=>g.id===goal.id);
   t.diagnostic(JSON.stringify({errors,steps:current?.flow.nodes.map(n=>[n.capability,n.status,n.error]),
    panel:await panel.innerText(),status:(await observe()).status}));
   throw error;
  }
  await page.waitForFunction(()=>document.querySelector('img[data-task-browser-frame]')?.naturalWidth>300);
  await capture(name);
  const box=await frame.boundingBox();
  const {width,height}=page.viewportSize();
  assert(box.width>180&&box.height>90&&box.x>=-1&&box.x+box.width<=width+1&&box.y>=-1&&box.y+box.height<=height+1,JSON.stringify(box));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 };
 await verifyLayout('desktop');
 assert.match(await panel.innerText(),/1688/);
 assert(!actions.includes('start'),'automatic viewing must not acquire a manual login session');
 const active=await observe();
 assert.equal(active.status,'reading');
 assert.equal(active.host,'s.1688.com');
 assert.match(active.image,/^data:image\/jpeg;base64,/);
 assert.equal((await observe({knownFrame:active.frameId})).image,undefined);
 assert.equal((await observe({version:goal.version+1})).image,undefined);
 assert.equal((await observe({goalId:other.id,version:other.version})).image,undefined);
 await frame.click();
 const enlarged=page.getByRole('dialog',{name:'任务浏览器大图'});
 const largeImage=enlarged.locator('img');
 await largeImage.waitFor();
 assert((await largeImage.boundingBox()).width>(await frame.boundingBox()).width);
 await capture('zoom');
 await enlarged.getByRole('button',{name:'关闭'}).click();
 await enlarged.waitFor({state:'hidden'});
 await toggle.click();
 await frame.waitFor({state:'hidden'});
 await toggle.click();
 await frame.waitFor();
 await page.setViewportSize({width:375,height:812});
 await verifyLayout('mobile');
 await page.setViewportSize({width:1440,height:900});
 const visit=async task=>{
  await page.locator('.rail-recent-item[href="#overview/goal/'+task.id+'"]').click();
  await page.locator('#chat-form[data-goal="'+task.id+'"]').waitFor();
 };
 await visit(other);
 assert.equal(await page.locator('img[data-task-browser-frame][src]').count(),0);
 await visit(goal);
 await frame.waitFor();
 await proceed();
 const deadline=Date.now()+30000;
 let current;
 do{
  await delay(250);
  current=(await (await page.request.get(base+'/api/goals')).json()).find(g=>g.id===goal.id);
 }while(current.stage!=='review'&&Date.now()<deadline);
 assert.equal(current.stage,'review',JSON.stringify(current.flow.nodes.map(n=>[n.status,n.error])));
 assert.equal(current.flow.nodes.find(n=>n.capability==='sourcing.1688').offers.length,12);
 assert.equal((await observe()).status,'ended');
 await panel.getByText(/最后画面|浏览已结束/).first().waitFor();
 await capture('ended');
 assert.doesNotMatch(JSON.stringify(current)+await readFile(dir+'/platform.json','utf8'),/data:image\/jpeg;base64/);
 assert(!await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('data:image/jpeg;base64')));
 assert.deepEqual(errors,[]);
});
