// Exercise the shipped extension, real workbench/server and browser downloads.
// All upstream webpages and model replies are local fixtures. No account is used.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {supervisorVersion} from '../public/deliberation.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const simulated=process.argv.includes("--simulate-extension-api");
const temp=await mkdtemp('/tmp/supervisor-demo-'),ext=temp+'/extension';
const server=spawn(process.execPath,['--import','./scripts/fixtures/supervisor.mjs','src/server.js'],{
 stdio:['ignore','pipe','inherit'],env:{PATH:process.env.PATH,HOST:'127.0.0.1',PORT:'0',DATA_DIR:temp+'/data',
  CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:'',AGENT_ALLOWED_HOSTS:'api.openai.com',MODEL_SECRET_DEMO:'fixture-never-export'}
});
let ctx,page;
try{
 let base;
 for await(const line of createInterface({input:server.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 const post=async(path,data)=>{
  const res=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await res.json();assert(res.ok,JSON.stringify(result));return result;
 };
 const model='gpt-6.3-astra';
 const analyst=await post('models',{name:model,model,provider:'api',secretEnv:'MODEL_SECRET_DEMO',endpoint:'https://api.openai.com/v1/chat/completions'});
 await post('models/'+analyst.id+'/test',{});
 execFileSync('unzip',['-q','public/cloud-browser.zip','-d',ext]);
 ctx=await chromium.launchPersistentContext(temp+'/profile',{executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',
  headless:true,ignoreDefaultArgs:['--disable-extensions','--disable-popup-blocking'],
  args:['--no-sandbox',...(simulated?[]:['--disable-extensions-except='+ext,'--load-extension='+ext])],viewport:{width:1440,height:1000}});
 ctx.setDefaultTimeout(20000);
 const worker=simulated?null:ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
 if(worker)assert.match(worker.url(),/mbbgfpiakdofbpceibocmbbnenocfdeb/);
 const errors=[],queries=[];
 await ctx.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===base)return route.continue();
  if(url.hostname!=='s.1688.com')return route.abort();
  queries.push(url.searchParams.get('keywords'));
  const body=Array.from({length:12},(_,i)=>`<article><a href="https://detail.1688.com/offer/${100+i}.html"><h3>厨房水龙头 ${i}</h3><span>¥${12+i}</span></a></article>`).join('');
  return route.fulfill({contentType:'text/html; charset=utf-8',body:'<main>'+body+'</main>'});
 });
 page=ctx.pages()[0];
 page.on('pageerror',e=>errors.push(e.message));
 if(simulated){
  // For managed Chromium installations that prohibit unpacked extensions,
  // use the actual archived worker modules, swapping only Chrome's transport.
  const tabs=new Map();
  const storage=()=>{
   const values={};
   return {get:async k=>structuredClone(k===null?values:{[k]:values[k]}),
    set:async v=>Object.assign(values,structuredClone(v)),remove:async keys=>[keys].flat().forEach(k=>delete values[k])};
  };
  let external;
  globalThis.chrome={runtime:{onMessage:{addListener(){}},onMessageExternal:{addListener:fn=>{external=fn;}}},
   permissions:{contains:async({origins})=>origins.every(o=>o==='https://s.1688.com/*')},
   storage:{session:storage(),local:storage()},
   tabs:{
    query:async({url})=>url.includes('s.1688.com')?[...tabs].map(([id,p])=>({id,windowId:5,url:p.url()})):[],
    create:async({url,active,windowId})=>{
     assert.equal(active,false);assert.equal(windowId,5);
     const tab=await ctx.newPage(),id=tabs.size+10;
     tabs.set(id,tab);await tab.goto(url);await page.bringToFront();
     return {id,windowId,url};
    }
   },
   scripting:{executeScript:async({target,func,args})=>[{documentId:'fixture-'+target.tabId,
    result:await tabs.get(target.tabId).evaluate(func,args[0])}]}
  };
  await import(ext+'/worker.js');
  await page.exposeFunction('supervisorBridge',(cmd,url)=>new Promise(resolve=>{
   external(cmd,{tab:{id:1,windowId:5,active:true},frameId:0,url,documentId:'local-workbench'},resolve);
  }));
  await page.addInitScript(()=>{
   window.chrome.runtime={sendMessage:(id,cmd,receive)=>window.supervisorBridge(cmd,location.href).then(receive)};
  });
 }
 await page.goto(base+'/');
 await page.bringToFront();
 const submit=async()=>{
  await page.locator('.sidebar-create').click();
  await page.locator('#goal').fill('在1688搜寻合适的水龙头产品，并生成商品主图和商品详情页图片');
  await page.locator('#submit-task').click();
  await page.locator('.analysis-bar').waitFor();
  await page.locator('.analysis-summary').getByText(/抽拉管回收空间受限/).first().waitFor();
 };
 await submit();
 await page.locator('.analysis-bar').getByText(/扩展中连接|允许自动打开/).waitFor();
 assert.equal(queries.length,0,'No grant must leave Chrome tabs untouched');
 assert.equal(ctx.pages().length,1);
 // Equivalent to the single explicit grant in the popup, not a session pairing.
 const workspace=await page.locator('.chat-area').getAttribute('data-cloud-workspace');
 assert(workspace);
 const grant={scope:base+'/',workspace};
 if(worker)await worker.evaluate(searchGrant=>chrome.storage.local.set({searchGrant}),grant);
 else await chrome.storage.local.set({searchGrant:grant});
 await page.evaluate(()=>document.dispatchEvent(new Event('commerce-cloud-ready')));
 const assertResult=async count=>{
  await page.locator('.analysis-summary').getByText(/12 款报价/).first().waitFor();
  assert.deepEqual(queries,Array(count).fill('水龙头'));
  assert.equal((worker?await worker.evaluate(()=>chrome.storage.session.get('pair')):await chrome.storage.session.get('pair')).pair,undefined);
  assert.equal(await page.evaluate(()=>document.hidden),false);
  await page.locator('[data-analysis-jump]').click();
  assert(await page.locator('.analysis-summary').evaluate(e=>e===document.activeElement));
  const downloaded=page.waitForEvent('download');
  await page.locator('[data-analysis-export]').click();
  const download=await downloaded;
  assert.match(download.suggestedFilename(),/^总控排错记录-.+\.md$/);
  const md=await readFile(await download.path(),'utf8');
  for(const expected of [supervisorVersion,'gpt-6.3-astra','扩展已打开或复用搜索页','报价已回传','复核 1688 实际报价','首选','已采纳并核对','厨房水龙头','12'])
   assert(md.includes(expected),expected+' not found in export\n'+md);
  assert.doesNotMatch(md,/fixture-never-export|MODEL_SECRET|#pick-|chrome-extension:/);
 };
 await assertResult(1);
 // A new document and goal must use the grant without the manual open button.
 await page.goto(base+'/#overview');
 await page.reload();
 await submit();
 await assertResult(2);
 assert.deepEqual(errors,[]);
 console.log('PASS real Chromium, packaged connector, one explicit grant, two unattended 12-offer runs, decision card and Markdown export. External data simulated.',simulated?'Chrome extension APIs simulated.':'Chrome extension installed.');
}catch(e){
 if(page)console.error((await page.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(-1200));
 throw e;
}finally{
 await ctx?.close();
 if(server.exitCode===null){server.kill();await once(server,'exit');}
 await rm(temp,{recursive:true,force:true});
}
