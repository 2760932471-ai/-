import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {testFrame} from './helpers/main-image-png.js';
import {startComputerServer} from '../src/browser/computer-server.js';
import {reportEntries} from '../src/browser/report-sites.js';

// Real HTTP app + loopback service + browser UI. Replace only merchant pages
// and browser launch. No merchant credentials or access to external sites.
test('a private tab can pair, log in on the computer, resume a paused report, and return to the server explicitly',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT for paired browser UI');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const root=await mkdtemp('/tmp/report-computer-ui-');
 let child,browser,helper,code;
 const shots=process.env.BROWSER_TEST_CAPTURE_DIR;
 t.after(async()=>{
  await browser?.close();
  await helper?.close();
  if(child&&child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(root,{recursive:true,force:true});
 });
 const image='data:image/png;base64,'+testFrame(640,360);
 const visited=[],inputs=[];
 let region=true;
 helper=await startComputerServer({root:root+'/private',onCode:v=>{code=v;},openSession:async(site,{directory,preset})=>{
  const file=directory+'/'+site+'.bin';
  let approved=existsSync(file),location=preset.endpoint;
  visited.push(site);
  return {
   async interactive(action){location=action==='landing'?preset.endpoint:action==='homepage'?new URL('/',preset.endpoint).href:preset.loginUrl;},
   async open(url){location=url;},
   async input(value){inputs.push(value.kind);approved=true;location=preset.endpoint;},
   async frame(){return {width:640,height:360,image,host:new URL(location).hostname,loginRequired:!approved,
    ...(site==='dmp'&&location==='https://dmp.taobao.com/'?{problem:'达摩盘首页仍在加载',condition:'dmpHomeSlow',loading:true}:{}),
    ...(site==='dmp'&&location===preset.endpoint?{problem:'达摩盘报表仍在加载',condition:'dmpReportSlow',loading:true}:{}),
    ...(site==='bi'&&region?{problem:'边界 BI 显示当前网络在中国大陆以外或登录地区受限。',condition:'region'}:{})};},
   async save(){assert(approved);await writeFile(file,'synthetic local status');},
   async blocked(){return !approved;},
   async scroll(){},
   async evaluate(){return {url:location,tables:[[['商品名称','访客数','手机号'],['花洒','125','13812345678']]]};},
   async close(){}
  };
 }});
 await writeFile(root+'/driver.mjs',`import {writeFile} from 'node:fs/promises';
 export async function startAgentBrowser(){
  return {async openSession(site){
   if(site!=='bi')throw Error('A paired task must not use the server browser');
   await writeFile(new URL('./cloud-opened',import.meta.url),'bi');
   return {async interactive(){},async frame(){return {width:640,height:360,image:${JSON.stringify(image)},
    host:'muyajuweiyu.ecbis.cn',condition:'region',problem:'地区受限'};},async close(){}};
  }};
 }`);
 await writeFile(root+'/provision.mjs',`export const supportsPortable=()=>false;
  export async function provisionBrowser(){return {};}`);
 await writeFile(root+'/hook.mjs',`export function resolve(name,context,next){
  if(name==='./browser/provision.js'&&context.parentURL?.endsWith('/src/server.js'))
   return {shortCircuit:true,url:new URL('./provision.mjs',import.meta.url).href};
  if(name==='./browser/agent-browser.js'&&context.parentURL?.endsWith('/src/server.js'))
   return {shortCircuit:true,url:new URL('./driver.mjs',import.meta.url).href};
  return next(name,context);
 }`);
 await writeFile(root+'/preload.mjs',`import {register} from 'node:module';register('./hook.mjs',import.meta.url);
  globalThis.fetch=async()=>{throw Error('External requests disabled');};`);
 child=spawn(process.execPath,['--import',root+'/preload.mjs','src/server.js','--agent-browser'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:root+'/workspaces',PORT:'0',CODESPACES:'true',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[],body=[],leaks=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>errors.push(e.message));
 const firstCode=code;
 page.on('request',r=>{
  if(!r.url().startsWith(base+'/api/'))return;
  if(!r.postData())return;
  body.push(r.postData());
  if(r.postData().includes(firstCode)||r.postData().includes('private-test-value')||r.postData().includes('data:image/')
   ||r.postData().includes('13812345678'))leaks.push(new URL(r.url()).pathname);
 });
 const pageUrl=base+'/#ai-config/skills/browser.investigate';
 let interruptedPoll=false;
 // A cancelled long poll can arrive before pagehide, or while the page
 // is still open. The pairing must survive both without replaying a command.
 await page.route('**/api/browser-sessions',async route=>{
  if(!interruptedPoll&&route.request().postDataJSON()?.action==='computerNext'){
   interruptedPoll=true;
   return route.abort('aborted');
  }
  await route.continue();
 });
 await page.goto(pageUrl);
 const panel=page.locator('[data-computer-panel]');
 await panel.getByText('服务器',{exact:true}).waitFor();
 await panel.locator('[data-computer-connect]').click();
 const pairing=page.locator('#report-computer-dialog');
 await pairing.waitFor();
 if(shots)await page.screenshot({path:shots+'/pair-browser.png'});
 await page.setViewportSize({width:390,height:780});
 if(shots)await page.screenshot({path:shots+'/pair-mobile.png'});
 assert(await pairing.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await pairing.locator('input').fill('not-a-code');
 await pairing.locator('[data-computer-submit]').click();
 await pairing.locator('[role=alert]').filter({hasText:'12 位'}).waitFor();
 await page.setViewportSize({width:1440,height:1000});
 await pairing.locator('input').fill(firstCode.match(/.{4}/g).join('-'));
 await pairing.locator('[data-computer-submit]').click();
 await panel.getByText('本机已连接',{exact:true}).waitFor();
 assert.notEqual(code,firstCode);
 if(shots)await page.screenshot({path:shots+'/computer-ready.png'});
 const dialog=page.locator('#browser-session-dialog');
 const finish=dialog.locator('[data-browser-finish]');
 await page.locator('[data-report-login=dmp]').click();
 const compare=dialog.locator('[data-dmp-check]');
 await dialog.locator('[data-browser-homepage]').click();
 await compare.filter({hasText:'核对首页'}).waitFor();
 assert.equal(await compare.getAttribute('href'),'https://dmp.taobao.com/');
 assert.equal(await compare.getAttribute('rel'),'noopener noreferrer');
 assert(await finish.isDisabled());
 await dialog.locator('[data-browser-landing]').click();
 await compare.filter({hasText:'核对报表'}).waitFor();
 assert.equal(await compare.getAttribute('href'),reportEntries.dmp);
 assert(await finish.isDisabled());
 // Switching out of a stalled DMP frame releases the manual lease. A missing
 // plugin offers an install path, and cancelling leaves the desktop connected.
 await dialog.locator('[data-switch-extension]').click();
 await dialog.waitFor({state:'detached'});
 await page.locator('[data-plugin-setup] a[href="/cloud-browser.zip"]').waitFor();
 await page.locator('.report-extension-dialog [data-dismiss]').click();
 await panel.getByText('本机已连接',{exact:true}).waitFor();
 assert.deepEqual(visited.splice(0),['dmp']);
 await page.locator('[data-report-login=bi]').click();
 await dialog.locator('[data-browser-progress]').filter({hasText:'DOMAIN-SUFFIX,ecbis.cn,DIRECT'}).waitFor();
 assert.equal(await dialog.locator('[data-bi-check]').getAttribute('href'),reportEntries.bi);
 assert.equal(existsSync(root+'/cloud-opened'),false);
 assert(await finish.isDisabled());
 assert.match(await dialog.locator('h2').innerText(),/本机/);
 region=false;
 await dialog.locator('[data-browser-text]').fill('private-test-value');
 await dialog.locator('[data-browser-send]').click();
 await dialog.locator('[data-browser-finish]:enabled').waitFor();
 await finish.click();
 await dialog.waitFor({state:'detached'});
 await page.locator('[data-report-login=bi]').filter({hasText:'重新登录'}).waitFor();
 assert(interruptedPoll);
 await page.reload();
 await panel.getByText('本机已连接',{exact:true}).waitFor();
 await page.locator('[data-report-login=bi]').filter({hasText:'重新登录'}).waitFor();
 await page.locator('.browser-report-tools [data-seed*="生意参谋"]').click();
 await page.locator('#submit-task').click();
 const takeover=page.locator('[data-browser-start=sycm][data-browser-goal]').first();
 await takeover.waitFor();
 const id=await takeover.getAttribute('data-browser-goal');
 await takeover.click();
 await dialog.locator('[data-browser-host]').filter({hasText:'login.taobao.com'}).waitFor();
 await dialog.locator('[data-browser-frame]').click();
 await dialog.locator('[data-browser-finish]:enabled').waitFor();
 await finish.click();
 await dialog.waitFor({state:'detached'});
 let task;
 for(let i=0;i<70;i++){
  task=(await (await page.request.get(base+'/api/goals')).json()).find(g=>g.id===id);
  if(task.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status==='succeeded'))break;
  await delay(200);
 }
 assert(task.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status==='succeeded'),
  JSON.stringify(task.flow.nodes.map(n=>[n.status,n.summary,n.error])));
 assert(task.flow.evidenceChain.items.some(i=>i.sources.some(s=>s.url===reportEntries.sycm&&s.quote.includes('125'))));
 assert(!JSON.stringify(task).includes('13812345678'));
 assert.deepEqual(inputs,['text','click']);
 assert(visited.filter(s=>s==='sycm').length>=2);
 assert.deepEqual(leaks,[]);
 const store=await page.evaluate(()=>Object.entries(sessionStorage).find(([key])=>key.startsWith('reportComputer:'))[1]);
 const localSecret=JSON.parse(store).key;
 assert(!body.some(v=>v.includes(localSecret)));
 await page.goto(base+'/#ai-config/connectors');
 await panel.locator('[data-computer-stop]').click();
 await panel.getByText('本机待连接',{exact:true}).waitFor();
 await page.locator('[data-browser-start=dmp]').click();
 await pairing.waitFor();
 await pairing.locator('[data-computer-close]').click();
 assert.equal(visited.includes('dmp'),false);
 page.once('dialog',d=>d.accept());
 await panel.locator('[data-computer-server]').click();
 await panel.getByText('服务器',{exact:true}).waitFor();
 // Emulate a private HTTPS front end with the real CSP and origin-aware
 // preflight. All workbench requests terminate on the disposable app above.
 const remote='https://workbench.example.test';
 const hosted=await browser.newPage({viewport:{width:1280,height:920}});
 hosted.setDefaultTimeout(15000);
 hosted.on('pageerror',e=>errors.push(e.message));
 await hosted.context().grantPermissions(['local-network-access'],{origin:remote});
 await hosted.route(remote+'/**',async route=>{
  const req=route.request(),url=req.url().replace(remote,base);
  const headers={...req.headers(),origin:base,host:new URL(base).host};
  try{
   const response=await route.fetch({url,headers});
   await route.fulfill({response});
  }catch{await route.abort().catch(()=>{});}
 });
 await hosted.goto(pageUrl.replace(base,remote));
 // A hosted BI login offers the local route before any cloud navigation.
 const choice=hosted.locator('#report-computer-dialog');
 await hosted.locator('[data-report-login=bi]').click();
 await choice.locator('[data-computer-workspace]').filter({hasText:'我的工作空间'}).waitFor();
 const direct=choice.locator('[data-bi-direct]');
 assert.equal(await direct.getAttribute('href'),reportEntries.bi);
 assert.equal(await direct.getAttribute('rel'),'noopener noreferrer');
 assert.equal(await direct.getAttribute('target'),'_blank');
 assert.equal(existsSync(root+'/cloud-opened'),false);
 await choice.locator('.bi-network summary').click();
 assert.equal(await choice.locator('code').textContent(),'DOMAIN-SUFFIX,ecbis.cn,DIRECT');
 if(shots)await choice.screenshot({path:shots+'/bi-options.png'});
 await hosted.setViewportSize({width:390,height:780});
 assert(await choice.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await hosted.setViewportSize({width:1280,height:920});
 const chooser=hosted.waitForEvent('filechooser');
 await choice.locator('[data-bi-import]').click();
 await (await chooser).setFiles({name:'竞店上新.csv',mimeType:'text/csv',
  buffer:Buffer.from('店铺,商品名称,价格,销量\n甲,花洒,29,45')});
 await hosted.locator('#task-attachments-picker li').filter({hasText:'竞店上新.csv'}).waitFor();
 assert.match(await hosted.locator('#goal').inputValue(),/^只用附件中的边界 BI/);
 assert.equal(existsSync(root+'/cloud-opened'),false);
 await hosted.goto(pageUrl.replace(base,remote));
 await hosted.locator('[data-report-login=bi]').click();
 await choice.locator('[data-bi-server]').click();
 const biDialog=hosted.locator('#browser-session-dialog');
 await biDialog.locator('h2').filter({hasText:'服务器'}).waitFor();
 await biDialog.locator('[data-browser-progress]').filter({hasText:'服务器访问受限'}).waitFor();
 assert.equal(existsSync(root+'/cloud-opened'),true);
 assert(await biDialog.locator('[data-browser-finish]').isDisabled());
 await biDialog.locator('[data-switch-local]').click();
 await hosted.locator('[data-computer-code]').fill(code);
 await hosted.locator('[data-computer-submit]').click();
 await biDialog.locator('h2').filter({hasText:'本机'}).waitFor();
 await biDialog.locator('[data-browser-frame]').waitFor();
 await biDialog.locator('[data-browser-cancel]').click();
 await hosted.locator('[data-computer-panel]').getByText('本机已连接',{exact:true}).waitFor();
 await hosted.locator('[data-report-login=bi]').filter({hasText:/^登录$/}).waitFor();
 await hosted.locator('[data-computer-stop]').click();
 await hosted.locator('[data-computer-panel]').getByText('本机待连接',{exact:true}).waitFor();
 // Switch a real paired helper session over to the extension. Stub just
 // Chrome messaging here. The worker and reader run in the Chrome flow test.
 await hosted.locator('[data-computer-connect]').click();
 await hosted.locator('[data-computer-code]').fill(code);
 await hosted.locator('[data-computer-submit]').click();
 await hosted.locator('[data-computer-panel]').getByText('本机已连接',{exact:true}).waitFor();
 await hosted.locator('[data-report-login=dmp]').click();
 await biDialog.locator('[data-switch-extension]').waitFor();
 await hosted.evaluate(()=>{
  const approval=crypto.randomUUID(),device=crypto.randomUUID();
  // Chromium headless shell omits the Chrome object that this isolated bridge models.
  window.chrome??={};
  window.chrome.runtime={sendMessage(id,msg,reply){
   const value=msg.action==='authorize'?{approval}:msg.action==='status'?
    {approval,device,sites:[{site:'dmp',savedAt:new Date().toISOString()}]}:
    msg.action==='open'&&msg.site==='dmp'?{opened:true}:
    msg.command?.op==='check'?{receipt:crypto.randomUUID()}:
    msg.command?.op==='confirm'?{savedAt:new Date().toISOString()}:null;
   reply({installed:true,value});
  }};
 });
 await biDialog.locator('[data-switch-extension]').click();
 await hosted.locator('[data-report-extension-connected]').waitFor();
 await hosted.locator('[data-report-checked]').waitFor();
 await hosted.locator('.report-extension-dialog').waitFor({state:'detached'});
 await hosted.locator('[data-report-login=dmp]').filter({hasText:/^检查网站$/}).waitFor();
 assert.equal(await hosted.locator('[data-browser-frame]').count(),0);
 assert.deepEqual(errors,[]);
});
