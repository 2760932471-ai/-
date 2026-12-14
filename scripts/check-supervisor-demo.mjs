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
  CODESPACES:'false',NODE_ENV:'test',FIXTURE_REVISE_STUDY:'1',WORKSPACE_ACCESS:'',AGENT_ALLOWED_HOSTS:'api.openai.com',MODEL_SECRET_DEMO:'fixture-never-export',IMAGE_SECRET_DEMO:'test-image-only'}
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
 const sol=await post('models',{name:'常规分析',model:'gpt-6.2-sol',provider:'api',secretEnv:'MODEL_SECRET_DEMO',endpoint:'https://api.openai.com/v1/chat/completions'});
 await post('models/'+sol.id+'/test',{});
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
  const product=queries.at(-1).includes('杯子')?'杯子 不锈钢真空保温杯':'厨房水龙头';
  const body=Array.from({length:12},(_,i)=>`<article><a href="https://detail.1688.com/offer/${100+i}.html"><h3>${product} ${i}</h3><span>¥${12+i}</span></a></article>`).join('');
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
  let external,internal;
  const getURL=path=>'chrome-extension://mbbgfpiakdofbpceibocmbbnenocfdeb/'+path;
  const manifest=JSON.parse(await readFile(ext+'/manifest.json'));
  globalThis.chrome={runtime:{getURL,getManifest:()=>manifest,onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
   permissions:{contains:async({origins})=>origins.every(o=>o==='https://s.1688.com/*')},
   storage:{session:storage(),local:storage()},
   tabs:{
    update:async id=>{if(id===1)await page.bringToFront();},
    query:async({url})=>url.includes('s.1688.com')?[...tabs].map(([id,p])=>({id,windowId:5,url:p.url()})):[],
    create:async({url,active,windowId})=>{
     if(url.startsWith(getURL('authorize.html'))){
      assert.equal(active,true);
      const tab=await ctx.newPage(),id=6;
      await tab.exposeFunction('authorizeBridge',cmd=>new Promise(resolve=>{
       internal(cmd,{tab:{id,windowId,active:true},frameId:0,url},resolve);
      }));
      await tab.addInitScript(()=>{window.chrome.runtime={sendMessage:(msg,cb)=>window.authorizeBridge(msg).then(cb)};});
      await tab.route(base+'/authorize.html*',r=>r.fulfill({contentType:'text/html',path:ext+'/authorize.html'}));
      await tab.route(base+'/authorize.js',r=>r.fulfill({contentType:'text/javascript',path:ext+'/authorize.js'}));
      await tab.goto(base+'/authorize.html'+new URL(url).search);
      return {id,windowId,url};
     }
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
  await page.exposeFunction('supervisorBridge',(cmd,url,initial)=>new Promise(resolve=>{
   // The second task exercises Chrome without workbench host access.
   // Only the initial document URL is exposed until the page is refreshed.
   const opening=cmd.action==='openSearch';
   const tab={id:1,windowId:5,active:true};
   if(!queries.length)tab.url=url;
   external(cmd,{tab,frameId:0,url:opening?initial:url,documentId:'local-workbench'},resolve);
  }));
  await page.addInitScript(()=>{
   const initial=location.href;
   window.chrome.runtime={sendMessage:(id,cmd,receive)=>window.supervisorBridge(cmd,location.href,initial).then(receive)};
  });
 }
 await page.goto(base+'/');
 await page.bringToFront();
 // Run the same post-save probe from the model form, before any task exists.
 await page.goto(base+'/#ai-config/models/edit/'+analyst.id);
 const timeout=page.locator('#model-timeout');
 assert.equal(await timeout.inputValue(),'120000');
 assert.equal(await timeout.getAttribute('max'),'300000');
 await page.locator('[data-model-diagnose]:enabled').click();
 await page.locator('#run-diagnosis').filter({hasText:'总控联调通过'}).waitFor();
 const diagnostic=await page.locator('#run-output').textContent();
 assert.match(diagnostic,/设计调查与备选方案/);
 assert.match(diagnostic,/修正调查与备选方案/);
 assert.match(await page.locator('#run-diagnosis').textContent(),/已修正一次[\s\S]*test 缺失/);
 assert.doesNotMatch(diagnostic,/fixture-never-export|MODEL_SECRET|请核对证据/);
 assert.deepEqual(queries,[]);
 await page.locator('#close-run').click();
 const submit=async(cup=false)=>{
  await page.locator('.sidebar-create').click();
  await page.locator('#goal').fill(cup?'在1688上选一款适合冬天卖的杯子，并制作主图':'在1688搜寻合适的水龙头产品，并生成商品主图和商品详情页图片');
  await page.locator('#submit-task').click();
  await page.locator('.analysis-bar').waitFor();
  await page.locator('.analysis-summary').getByText(cup?/杯盖密封需要验证/:/抽拉管回收空间受限/).first().waitFor();
 };
 // Connect from the workbench before creating any goal, with no toolbar popup.
 await page.goto(base+'/#ai-config/connectors');
 const card=page.locator('[data-search-connection]');
 const opened=ctx.waitForEvent('page');
 await card.getByRole('button',{name:'连接 1688',exact:true}).click();
 const confirm=await opened;
 await confirm.locator('#approve:enabled').waitFor();
 assert.equal(await confirm.locator('#scope').textContent(),base+'/');
 assert.equal(await confirm.locator('#workspace').textContent(),'default');
 await confirm.locator('#approve').click();
 await page.bringToFront();
 await card.getByText('已连接',{exact:true}).waitFor();
 assert.equal(queries.length,0,'A workspace grant must not open 1688 before a goal');
 if(process.env.CHECK_SCREENSHOT)await page.screenshot({path:process.env.CHECK_SCREENSHOT});
 // Creating or switching a workspace may change the URL or reload the app.
 // An unrelated team at the same address must never inherit this grant.
 const workspace=async()=>page.locator('[data-workspaces]:visible').first().click();
 await workspace();
 await page.locator('[data-workspace-new]').click();
 await page.locator('#workspace-form [name=name]').fill('未授权的第二个工作空间');
 await page.locator('#workspace-save').click();
 await page.locator('[data-workspace-name]').first().filter({hasText:'未授权的第二个工作空间'}).waitFor();
 await page.goto(base+'/#ai-config/connectors');
 await card.getByText('待连接',{exact:true}).waitFor();
 assert.notEqual(await card.getAttribute('data-cloud-workspace'),'default');
 await workspace();
 await page.locator('[data-workspace-switch=default]').click();
 await page.locator('[data-workspace-name]').first().filter({hasText:'我的工作空间'}).waitFor();
 await page.goto(base+'/#ai-config/connectors');
 await card.getByText('已连接',{exact:true}).waitFor();
 assert.equal(await card.getAttribute('data-cloud-workspace'),'default');
 await page.reload();
 await card.getByText('已连接',{exact:true}).waitFor();
 await submit();
 const assertResult=async count=>{
  await page.locator('.analysis-summary').getByText(/12 款报价/).first().waitFor();
  assert.deepEqual(queries,['水龙头','杯子 不锈钢真空保温杯'].slice(0,count));
  assert.equal((worker?await worker.evaluate(()=>chrome.storage.session.get('pair')):await chrome.storage.session.get('pair')).pair,undefined);
  assert.equal(await page.evaluate(()=>document.hidden),false);
  await page.locator('[data-analysis-jump]').click();
  assert(await page.locator('.analysis-summary').evaluate(e=>e===document.activeElement));
  const downloaded=page.waitForEvent('download');
  await page.locator('[data-analysis-export]').click();
  const download=await downloaded;
  assert.match(download.suggestedFilename(),/^总控排错记录-.+\.md$/);
  const md=await readFile(await download.path(),'utf8');
  for(const expected of [supervisorVersion,'gpt-6.3-astra','HTTP 200','X-Client-Request-Id','时限 120 秒','扩展已打开或复用搜索页','报价已回传','复核 1688 实际报价','首选','已采纳并核对',count===2?'不锈钢真空保温杯':'厨房水龙头','实际 gpt-6.2-sol','12'])
   assert(md.includes(expected),expected+' not found in export\n'+md);
  if(simulated&&count===2)assert.match(md,/工作空间已连接，当前任务页未同步/);
  assert.doesNotMatch(md,/fixture-never-export|MODEL_SECRET|#pick-|chrome-extension:/);
 };
 await assertResult(1);
 // A new document and goal must use the grant without the manual open button.
 await page.goto(base+'/#overview');
 await page.reload();
 await submit(true);
 await assertResult(2);
 await page.goto(base+'/#ai-config/connectors');
 await card.getByRole('button',{name:'断开 1688'}).click();
 await card.getByText('待连接',{exact:true}).waitFor();
 // Use only a synthetic gradient to verify framing, reporting and the
 // downloaded bytes. This is not an OCR or visual quality test.
 await post('images/models',{provider:'openai',enabled:true,model:'gpt-image-2.6-sunburst',endpoint:'https://api.openai.com/v1',secretEnv:'IMAGE_SECRET_DEMO'});
 await page.goto(base+'/#overview');
 await page.reload();
 await page.locator('.sidebar-create').click();
 await page.locator('#goal').fill('仅用工作空间资料，为冬天的马克杯制作一张商品主图概念稿');
 await page.locator('#submit-task').click();
 const report=page.locator('.message-bubble').filter({hasText:'销售渠道未指定'}).filter({hasText:'冬日的窗边'}).first();
 await report.waitFor();
 assert.match(await report.innerText(),/864×1536.*9:16/);
 await page.locator('[data-preview]').filter({hasText:'商品主图'}).first().click();
 const modal=page.locator('#image-result-dialog[open]');
 await modal.locator('.image-use-note').filter({hasText:'手机信息流封面'}).waitFor();
 const saving=page.waitForEvent('download');
 await modal.locator('.image-download').click();
 const file=await saving,bytes=await readFile(await file.path());
 assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[864,1536]);
 assert.deepEqual(errors,[]);
 console.log('PASS main image design, report, preview and 9:16 PNG download.');
 console.log('PASS real Chromium, packaged connector, one explicit grant, isolated workspaces, two unattended 12-offer runs, decision card and Markdown export. External data simulated.',simulated?'Chrome extension APIs simulated.':'Chrome extension installed.');
}catch(e){
 if(page)console.error((await page.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(-1200));
 throw e;
}finally{
 await ctx?.close();
 if(server.exitCode===null){server.kill();await once(server,'exit');}
 await rm(temp,{recursive:true,force:true});
}
