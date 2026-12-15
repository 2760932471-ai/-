import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile,readFile,cp} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const source=new URL('../',import.meta.url);
const extension=new URL('browser-connector/',source);
const extId='mbbgfpiakdofbpceibocmbbnenocfdeb';
const origin='https://extension.test';
const origins=['http://127.0.0.1/*','https://dmp.taobao.com/*'];
const mockPage=`<!doctype html><meta charset="utf-8"><title>模拟报表</title>
<h1>达摩盘 · 模拟市场排行</h1><input type="text" value="secret-field">
<table><tr><th>商品名称</th><th>销量</th><th>手机号</th></tr>
<tr><td>可调花洒</td><td>165</td><td>13812345678</td></tr></table>`;
const sensitive=/13812345678|secret-field|data:image\//;

async function server(cleanup,root){
 // No merchant traffic or agent-browser daemon is needed. Opening a remote window would fail this run.
 await writeFile(root+'/driver.mjs',`import {writeFile} from 'node:fs/promises';
 export async function startAgentBrowser(){return {async openSession(){
  await writeFile(new URL('./unexpected',import.meta.url),'remote');throw Error('Unexpected remote browser');
 }}};`);
 await writeFile(root+'/provision.mjs','export const supportsPortable=()=>false;export async function provisionBrowser(){return {};}');
 await writeFile(root+'/hook.mjs',`export function resolve(name,context,next){
  if(context.parentURL?.endsWith('/src/server.js')){
   if(name==='./browser/provision.js')return {shortCircuit:true,url:new URL('./provision.mjs',import.meta.url).href};
   if(name==='./browser/agent-browser.js')return {shortCircuit:true,url:new URL('./driver.mjs',import.meta.url).href};
  }
  return next(name,context);
 }`);
 await writeFile(root+'/preload.mjs',`import {register} from 'node:module';register('./hook.mjs',import.meta.url);globalThis.fetch=async()=>{throw Error('External requests disabled');};`);
 const child=spawn(process.execPath,['--import',root+'/preload.mjs','src/server.js',...(process.env.REPORT_CHROME_ONLY?[]:['--agent-browser']),'--init-muyaju'],{
  cwd:source,stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:root,DATA_DIR:root+'/data',PORT:'0',CODESPACES:'true',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 cleanup.push(async()=>{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}});
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port)return 'http://127.0.0.1:'+port[1];
 }
 throw Error('Server did not start');
}

function store(){
 const values=new Map();
 return {
  async get(k){return {[k]:structuredClone(values.get(k))};},
  async set(fields){for(const [name,value] of Object.entries(fields))values.set(name,structuredClone(value));},
  async remove(k){values.delete(k);}
 };
}

// On managed test hosts that don't allow unpacked extensions, bridge only MV3 APIs.
// Worker, review UI, report-reader script, workbench, server and task execution are unchanged.
async function mockAPI(t,ctx,base){
 const manifest=JSON.parse(await readFile(new URL('manifest.json',extension)));
 const permitted=new Set(manifest.host_permissions);
 const tabs=new Map(),docs=new WeakMap();
 let activeTab=0,internal,external,nextTab=0;
 const locate=page=>[...tabs.entries()].find(([,p])=>p===page)?.[0];
 const register=p=>{
  if(locate(p))return;
  tabs.set(++nextTab,p);docs.set(p,randomUUID());
  p.on('framenavigated',frame=>{if(frame===p.mainFrame())docs.set(p,randomUUID());});
  p.on('close',()=>tabs.delete(locate(p)));
 };
 const info=id=>{
  const p=tabs.get(id);
  if(!p)throw Error('closed');
  return {id,url:p.url(),active:id===activeTab,incognito:false,windowId:9,status:'complete'};
 };
 const previous=globalThis.chrome;
 t.after(()=>{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;});
 globalThis.chrome={
  runtime:{id:extId,getURL:file=>origin+'/'+file,getManifest:()=>manifest,
   onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  tabs:{
   async create({url,active}){
    const p=await ctx.newPage();register(p);
    const id=locate(p);
    if(active)activeTab=id;
    await p.goto(url);return info(id);
   },
   async update(id,opts){
    const p=tabs.get(id);if(opts.active){activeTab=id;await p.bringToFront();}
    if(opts.url)await p.goto(opts.url);return info(id);
   },
   async get(id){return info(id);},
   async query({url,windowId}){
    return [...tabs.keys()].map(info).filter(row=>row.windowId===windowId&&row.url.startsWith(url.replace(/\*$/,'')));
   }
  },
  storage:{session:store(),local:store()},
  permissions:{async contains({origins}){return origins.every(p=>permitted.has(p));}},
  scripting:{async executeScript({target:{tabId,documentIds},files,func,args=[]}){
   const page=tabs.get(tabId);if(!page)throw Error('tab missing');
   const documentId=docs.get(page);
   if(documentIds&&!documentIds.includes(documentId))throw Error('document mismatch');
   const url=new URL(page.url());
   if(!permitted.has(url.protocol+'//'+url.hostname+'/*'))throw Error('host permission');
   if(files){
    assert.deepEqual(files,['report-reader.js']);
    await page.evaluate(await readFile(new URL('report-reader.js',extension),'utf8'));
    return [{documentId,frameId:0}];
   }
   // Run packaged function in the actual controlled document with serialized arguments.
   const result=await page.evaluate('(async()=>('+String(func)+')(...'+JSON.stringify(args)+'))()');
   return [{documentId,result,frameId:0}];
  }}
 };
 await import(new URL('worker.js?test=report-bridge',extension));
 ctx.on('page',register);
 await ctx.exposeBinding('bridgeMV3',async({page},cmd)=>{
  const tab=info(locate(page)),sender={url:tab.url,tab,documentId:docs.get(page),frameId:0};
  if(cmd.op==='request-permissions'){
   assert.deepEqual(cmd.origins,origins);
   for(const pattern of cmd.origins){
    assert(manifest.optional_host_permissions.includes(pattern),pattern);
    permitted.add(pattern);
   }
   return true;
  }
  const ext=sender.url.startsWith(origin);
  return new Promise(resolve=>{
   const kept=(ext?internal:external)(cmd,sender,resolve);
   if(!kept)resolve(undefined);
  });
 });
 await ctx.addInitScript(({base,origin,id})=>{
  if(location.origin!==base&&location.origin!==origin)return;
  const sendMessage=(...args)=>{
   if(typeof args[0]==='string'&&args.shift()!==id)return;
   const [cmd,cb]=args;
   const pending=window.bridgeMV3(cmd);
   if(cb){pending.then(cb);return;}
   return pending;
  };
  window.chrome.runtime={id,sendMessage};
  window.chrome.permissions={request:({origins})=>window.bridgeMV3({op:'request-permissions',origins})};
 },{base,origin,id:extId});
}

// On hosts allowing unpacked MV3 extensions, test in a fresh disposable profile.
// Predeclare only the two exact test origins so CI needs no native permission click.
async function realExtension(chromium,root,executablePath){
 const dir=root+'/extension';
 await cp(extension,dir,{dereference:true,recursive:true});
 const file=dir+'/manifest.json',manifest=JSON.parse(await readFile(file));
 for(const p of origins)assert(manifest.optional_host_permissions.includes(p));
 manifest.optional_host_permissions=manifest.optional_host_permissions.filter(o=>!origins.includes(o));
 manifest.host_permissions.push(...origins);
 await writeFile(file,JSON.stringify(manifest));
 return chromium.launchPersistentContext(root+'/profile',{executablePath,headless:true,ignoreDefaultArgs:['--disable-extensions'],
  args:['--disable-extensions-except='+dir,'--load-extension='+dir],viewport:{width:1440,height:1000}});
}

// REPORT_CHROME_E2E=mock or native and BROWSER_TEST_PLAYWRIGHT=/path/to/playwright/index.mjs
// REPORT_CHROME_ONLY=1 omits the server browser. All merchant pages are test fixtures.
test('Chrome report extension approval, DMP merchant tab and task evidence',async t=>{
 const mode=process.env.REPORT_CHROME_E2E;
 if(!['mock','native'].includes(mode)||!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set REPORT_CHROME_E2E=mock or native and BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const root=await mkdtemp('/tmp/extension-journey-');
 const cleanup=[()=>rm(root,{force:true,recursive:true})];
 // Close the UI before stopping the server, so pending requests can complete.
 t.after(async()=>{for(const close of cleanup.reverse())await close();});
 const base=await server(cleanup,root);
 const spaces=await (await fetch(base+'/api/workspaces')).json();
 const workspace=spaces.find(row=>row.name==='慕雅居')?.id;assert(workspace);
 const executablePath=process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium';
 const native=mode==='native';
 const browser=native?null:await chromium.launch({executablePath,headless:true});
 if(browser)cleanup.push(()=>browser.close());
 const ctx=browser?await browser.newContext({viewport:{width:1440,height:1000}}):await realExtension(chromium,root,executablePath);
 const shots=process.env.BROWSER_TEST_CAPTURE_DIR;
 const unexpected=[],errors=[],leaks=[];
 cleanup.push(()=>ctx.close());
 ctx.setDefaultTimeout(12000);
 await ctx.route(/^https?:/,async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin===base){
   if(sensitive.test(request.postData()||''))leaks.push(url.pathname);
   return route.continue();
  }
  if(url.origin===new URL(reportEntries.dmp).origin&&url.pathname==='/index_new.html'){
   return route.fulfill({contentType:'text/html;charset=utf-8',body:mockPage});
  }
  if(!native&&url.origin===origin&&/^\/report-authorize\.(js|html)$/.test(url.pathname)){
   const body=await readFile(new URL(url.pathname.slice(1),extension));
   return route.fulfill({contentType:url.pathname.endsWith('.html')?'text/html;charset=utf-8':'text/javascript',body});
  }
  unexpected.push(url.origin);return route.abort();
 });
 if(!native)await mockAPI(t,ctx,base);
 else assert((ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker')).url().includes(extId));
 const page=await ctx.newPage();
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),workspace);
 page.on('pageerror',err=>errors.push(err.message));
 const url=base+'/#ai-config/skills/browser.investigate';
 await page.goto(url);
 const capture=async(p,name)=>{if(shots)await p.screenshot({path:shots+'/chrome-'+name+'.png'});};
 await page.locator('[data-report-extension-connect]').first().waitFor();
 await capture(page,'panel');
 const openedBy=async button=>{
  const [tab]=await Promise.all([ctx.waitForEvent('page'),button.click()]);
  return tab;
 };
 const consent=await openedBy(page.locator('[data-report-extension-connect]').first());
 await consent.locator('[data-report-site="dmp"]').waitFor();
 for(const site of ['dmp','sycm','bi'])await consent.locator('[data-report-site="'+site+'"]').setChecked(site==='dmp');
 await capture(consent,'consent');
 await consent.locator('[data-report-approve]').click();
 const connected=page.locator('[data-report-extension-connected]').first();
 await connected.waitFor();
 await capture(page,'connected');
 const dmp=await openedBy(page.locator('[data-report-login=dmp]').first());
 await dmp.waitForURL(reportEntries.dmp);
 await page.bringToFront();
 const finish=page.locator('[data-extension-finish]');
 await page.locator('[data-extension-finish]:enabled').waitFor();
 await capture(page,'handoff');
 const home=page.locator('.report-extension-dialog a[target=_blank]');
 assert.equal(await home.getAttribute('href'),'https://dmp.taobao.com/');
 // The public portal in the user's screenshot is never sufficient proof.
 await dmp.setContent('<h1>达摩盘</h1><button>进入后台</button>');
 await finish.click();
 const alert=page.locator('.report-extension-dialog [role=alert]');
 await alert.filter({hasText:'首页'}).waitFor();
 await dmp.close();
 await finish.click();
 await alert.waitFor();
 assert.match(await alert.innerText(),/关闭|地址已变化|无法读取/);
 await capture(page,'closed');
 const report=await openedBy(page.locator('[data-extension-open]'));
 await report.waitForURL(reportEntries.dmp);
 await page.bringToFront();
 await finish.click();
 await finish.waitFor({state:'hidden'});
 await page.reload();
 await connected.waitFor();
 // The report can expire between approval and the first automatic read.
 // Recover on the same step without requiring a server-side browser.
 await report.setContent('<h1>达摩盘</h1><button>进入后台</button>');
 const row=page.locator('[data-browser-catalog-item=dmp]');
 await row.locator('[data-seed]').click();
 const taskName=await page.locator('#goal').inputValue();
 await page.locator('#submit-task').click();
 const takeover=page.locator('[data-task-browser] [data-browser-start=dmp][data-browser-goal]').first();
 await takeover.waitFor();
 const originalId=await takeover.getAttribute('data-browser-goal');
 await page.locator('[data-task-browser] .tb-info').filter({hasText:'核对并继续任务'}).waitFor();
 await takeover.click();
 await page.locator('[data-extension-finish]:enabled').waitFor();
 assert.equal(await finish.innerText(),'核对并继续任务');
 await report.setContent(mockPage);
 await page.bringToFront();
 await finish.click();
 await finish.waitFor({state:'hidden'});
 let task;
 for(let i=0;i<130;i++){
  const tasks=await (await fetch(base+'/api/goals',{headers:{'x-workspace-id':workspace}})).json();
  task=tasks.find(row=>row.text===taskName);
  if(task?.flow?.nodes.some(node=>node.capability==='browser.investigate'&&['succeeded','failed'].includes(node.status)))break;
  await delay(200);
 }
 assert(task,taskName);
 assert.equal(task.id,originalId);
 const step=task.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(step.status,'succeeded',step.error||step.summary);
 assert(task.flow.evidenceChain.items.flatMap(i=>i.sources).some(s=>s.url===reportEntries.dmp&&s.quote.includes('165')));
 assert(!sensitive.test(JSON.stringify(task)));
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 assert.equal(ctx.pages().filter(p=>p.url()===reportEntries.dmp).length,1);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
 await page.locator('[data-evidence-jump]').first().click();
 const finding=page.locator('.evidence-finding').filter({hasText:'165'}).first();
 await finding.waitFor();
 if(await finding.getAttribute('open')===null)await finding.locator('summary').click();
 await page.locator('.evidence-finding blockquote').filter({hasText:'165'}).first().waitFor();
 if(shots)await delay(300);
 await capture(page,'evidence');
});
