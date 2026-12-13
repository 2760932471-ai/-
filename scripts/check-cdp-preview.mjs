// Chromium exercises the workbench, popup callbacks, worker, and fixture CDP DOM.
// The Chrome extension host is simulated so CI needs no installed extension or enterprise credentials.
import assert from 'node:assert/strict';
import {checkOrderPreview} from './fixtures/cdp-order-preview.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');

const entry='https://audience.example.invalid/console/#/audiences/preview';
const mapping={fields:[{field:'tag',operator:'eq',input:'#tag',appliedText:'会员标签 = {value}'}],
 previewButton:'#preview',resultVersion:'#run',appliedRows:'#applied li',count:'#count',dataUpdatedAt:'#updated'};
const fixture=`<!DOCTYPE html><meta charset="utf-8"><h1>测试人群预览</h1>
 <label>会员标签<input id="tag"></label><button type="button" id="preview">预览人群</button>
 <button type="button" id="save">保存人群</button><span id="run">0</span>
 <ul id="applied"></ul><span id="count">0</span><span id="updated">2026-12-01 09:30</span>
 <script>
 const members=[['A','高意向'],['B','普通'],['C','高意向'],['D','已流失']];
 let wrongCondition=true,saves=0;
 document.querySelector('#save').onclick=()=>saves++;
 document.querySelector('#preview').onclick=()=>{
  const tag=document.querySelector('#tag').value;
  const row=document.createElement('li');
  row.textContent='会员标签 = '+(wrongCondition?'普通':tag);
  document.querySelector('#applied').replaceChildren(row);
  document.querySelector('#count').textContent=String(members.filter(member=>member[1]===tag).length);
  const version=document.querySelector('#run');version.textContent=String(Number(version.textContent)+1);
 };
 </script>`;

async function extensionHost(workbench,target){
 const pages=new Map([[1,workbench],[2,target]]),storage={};
 const popup=await readFile('browser-connector/pair.html','utf8');
 const buttons=new Map([...popup.matchAll(/ id="([^"]+)"/g)].map(match=>['#'+match[1],{}]));
 let activeId=1,internal,external;
 const tab=id=>({id,windowId:1,url:pages.get(id).url()});
 const sender=()=>({tab:tab(1),documentId:'doc-1',frameId:0,url:workbench.url()});
 globalThis.document={querySelector:id=>buttons.get(id)};
 globalThis.chrome={
  runtime:{onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  storage:{session:{
   get:async key=>({[key]:structuredClone(storage[key])}),
   set:async value=>Object.assign(storage,structuredClone(value)),
   remove:async key=>{delete storage[key];}
  }},
  tabs:{query:async()=>[tab(activeId)],get:async id=>tab(id)},
  permissions:{contains:async()=>true},
  scripting:{executeScript:async({target:to,func,args=[],files})=>{
   const page=pages.get(to.tabId),documentId='doc-'+to.tabId;
   assert(page);if(to.documentIds)assert.deepEqual(to.documentIds,[documentId]);
   if(files){
    assert.deepEqual(files,['bridge.js']);
    const bridge=new URL('/fixture-cdp-bridge.js',page.url()).href;
    await page.route(bridge,r=>r.fulfill({path:'browser-connector/bridge.js',contentType:'text/javascript'}));
    await page.addScriptTag({url:bridge});
    return [{documentId}];
   }
   // func always comes from the locally imported worker/pair modules.
   const result=await page.evaluate('('+func.toString()+')(...'+JSON.stringify(args)+')');
   return [{documentId,result}];
  }}
 };
 await import('../browser-connector/worker.js');await import('../browser-connector/pair.js');
 await workbench.exposeFunction('fixtureExtensionMessage',(isExternal,cmd)=>
  new Promise(resolve=>(isExternal?external:internal)(cmd,sender(),resolve)));
 await workbench.evaluate(()=>{
  window.chrome.runtime={sendMessage(first,second,cb){
   if(typeof first==='string'){window.fixtureExtensionMessage(true,second).then(cb);return;}
   return window.fixtureExtensionMessage(false,first);
  }};
 });
 return async(id,button)=>{
  activeId=id;await buttons.get(button).onclick();
  return buttons.get('#status').textContent;
 };
}

const dir=await mkdtemp(join(tmpdir(),'cdp-preview-web-'));
let server,browser,page;
const errors=[];
try{
 server=spawn(process.execPath,['src/server.js'],{env:{...process.env,DATA_DIR:dir,CODESPACES:'true',PORT:'0'},stdio:['ignore','pipe','inherit']});
 const [banner]=await once(server.stdout,'data');
 const port=banner.toString().match(/port (\d+)/)?.[1];assert(port,'工作台 HTTP 服务未启动');
 const base='http://127.0.0.1:'+port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const ctx=await browser.newContext(),target=await ctx.newPage();page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
 page.setDefaultTimeout(8000);
 await target.route(entry.split('#')[0],route=>route.fulfill({contentType:'text/html; charset=utf-8',body:fixture}));
 await target.goto(entry);
 // New browser connectors are general websites. Verify that updating an
 // existing, disabled audience connector still allows preview and nothing else.
 const seed=await page.request.post(base+'/api/connectors',{data:{name:'待配置 CDP',provider:'browser',scope:'audience.preview',endpoint:entry,enabled:false}});
 assert(seed.ok(),await seed.text());
 const saved=await seed.json();
 await page.goto(base+'/#ai-config/connectors');
 await page.locator('[data-connector-action="edit"]').filter({hasText:'待配置 CDP'}).click();
 const editor=page.locator('#connector-editor');
 await editor.locator('#browser-page-mapping summary').click();
 await editor.locator('[data-connector-action="toggle-enabled"]').click();
 await editor.locator('[name="name"]').fill('运营 CDP');await editor.locator('[name="endpoint"]').fill(entry);
 for(const [key,value] of Object.entries(mapping)){
  if(key!=='fields')await editor.locator('[data-mapping-key="'+key+'"]').fill(value);
 }
 await editor.locator('[data-connector-action="add-mapping"]').click();
 const [rule]=mapping.fields;
 await editor.locator('[data-mapping-key="field"]').selectOption(rule.field);
 await editor.locator('[data-mapping-key="operator"]').selectOption(rule.operator);
 await editor.locator('[data-mapping-key="input"]').fill(rule.input);
 await editor.locator('[data-mapping-key="appliedText"]').fill(rule.appliedText);
 const configured=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/api/connectors/'+saved.id));
 await editor.locator('[data-connector-action="save"]').click();
 const config=await configured;assert(config.ok(),await config.text());
 await page.goto(base+'/#overview');
 await page.locator('#main [data-new]:visible').first().click();
 const dialog=page.locator('#task-dialog');
 await dialog.locator('#goal').fill('在公司 CDP 预览标签为高意向的会员人数');
 await dialog.locator('#submit-task').click();await dialog.waitFor({state:'hidden'});
 await page.locator('.goal-tabs [data-tab=tasks]').click();
 const preview=page.locator('[data-cdp-preview]').first();
 await preview.waitFor({timeout:20000});
 const id=await preview.getAttribute('data-goal');
 const pair=await extensionHost(page,target);
 assert.match(await pair(1,'#pair-cdp'),/工作台已连接/);
 assert.match(await pair(1,'#authorize-cdp'),/打开已登记/);
 const action=kind=>page.waitForResponse(r=>{
  if(!r.url().endsWith('/goals/'+id+'/actions')||r.request().method()!=='POST')return false;
  return r.request().postDataJSON()?.kind===kind;
 },{timeout:15000});
 const invalid=action('failCdpPreview');
 assert.match(await pair(2,'#authorize-cdp'),/页面已授权/);
 await page.bringToFront(); // Returning to the paired workbench schedules the first preview.
 const failed=await invalid;assert(failed.ok(),await failed.text());
 const getGoal=async()=>{
  const response=await ctx.request.get(base+'/api/goals');
  const rows=await response.json();
  return (Array.isArray(rows)?rows:rows.goals).find(g=>g.id===id);
 };
 const blocked=await getGoal(),step=goal=>goal.flow.nodes.find(n=>n.capability==='cdp.preview');
 assert.notEqual(step(blocked).status,'succeeded');assert(!step(blocked).cdpReceipt);
 await target.evaluate(()=>{wrongCondition=false;});
 const succeeded=action('finishCdpPreview');await preview.click();
 const finished=await succeeded;assert(finished.ok(),await finished.text());
 const current=await getGoal(),node=step(current);
 assert.equal(node.status,'succeeded');assert.equal(node.cdpReceipt.count,2); // Manually expected members A and C.
 assert.deepEqual(node.cdpReceipt.conditions,[{field:'tag',operator:'eq',value:'高意向'}]);
 assert.equal(node.cdpReceipt.dataUpdatedAt,'2026-12-01 09:30');
 assert(current.artifacts.some(file=>node.artifactIds.includes(file.id)&&file.body.includes('2')));
 assert.equal(await target.evaluate(()=>saves),0);
 assert.equal(await target.locator('#run').innerText(),'2');
 await checkOrderPreview(target);
 console.log('PASS Chromium UI → local HTTP → popup/worker → CDP fixture → verified receipt. Wrong-page authorization and wrong applied condition rejected, 2 members, zero saved audiences (Chrome extension host simulated).');
}catch(error){
 console.error(errors,await page?.locator('body').innerText({timeout:2000}).catch(()=>''));throw error;
}finally{
 await browser?.close();if(server&&!server.exitCode&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
 await rm(dir,{recursive:true,force:true});
}
