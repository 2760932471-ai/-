import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import net from 'node:net';

test('browser drawer saves general websites through the authenticated API and survives a reload',async t=>{
 const dir=await mkdtemp('/tmp/browser-website-http-');let child,browser;
 t.after(async()=>{await browser?.close();if(child&&child.exitCode===null){child.kill();await once(child,'exit');}await rm(dir,{recursive:true,force:true});});
 const socket=net.createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
 const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 child=spawn(process.execPath,['src/server.js'],{cwd:new URL('../',import.meta.url),env:{...process.env,DATA_DIR:dir,PORT:String(port),CODESPACES:'false',WORKSPACE_ACCESS:'account',WORKSPACE_TRUST_HTTPS_PROXY:'1',WORKSPACE_ADMIN_USER:'fixture',WORKSPACE_ADMIN_PASSWORD:'browser-test-password-001'},stdio:['ignore','pipe','pipe']});
 await Promise.race([once(child.stdout,'data'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Server did not start')),8000).unref())]);
 const base='http://127.0.0.1:'+port,headers={'X-Forwarded-Proto':'https','Content-Type':'application/json'};
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({username:'fixture',password:'browser-test-password-001'})});
 assert.equal(login.status,200);headers.Cookie=login.headers.get('set-cookie').split(';')[0];
 const endpoint='https://dmp.taobao.com/index_new.html#!/compete/market-rank';let site;
 if(process.env.BROWSER_TEST_PLAYWRIGHT){
  const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
  browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:1000},extraHTTPHeaders:{'X-Forwarded-Proto':'https',Cookie:headers.Cookie}});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/#ai-config/connectors');
  await page.getByRole('button',{name:'添加连接器',exact:true}).click();
  await page.locator('[data-connector-action="new"][data-connector-kind="browser"]').click();
  const editor=page.locator('#connector-editor');
  assert.equal(await editor.getByRole('heading',{level:2}).innerText(),'添加 浏览器');
  assert.equal(await editor.locator('[data-mapping-key]').count(),0);
  assert.doesNotMatch(await editor.innerText(),/CDP|人群|CSS/);
  await editor.locator('[name="name"]').fill('达摩盘');
  await editor.locator('[name="endpoint"]').fill(endpoint);
  await editor.locator('[name="description"]').fill('查看市场排行榜和类目表现');
  assert.equal(await editor.getByRole('button',{name:'打开并检测'}).isDisabled(),true);
  const saved=page.waitForResponse(response=>response.url()===base+'/api/connectors'&&response.request().method()==='POST');
  await editor.getByRole('button',{name:'保存',exact:true}).click();site=await (await saved).json();
  await editor.getByText('网站已保存。关联执行浏览器并通过检测后，总控才能操作网页。',{exact:true}).waitFor();
  await page.reload();
  await page.locator('[data-connector-action="edit"][data-connector-id="'+site.id+'"]').first().click();
  assert.equal(await page.locator('#connector-editor [name="endpoint"]').inputValue(),endpoint);
  assert.equal(await page.locator('#connector-editor [name="description"]').inputValue(),'查看市场排行榜和类目表现');
  await page.screenshot({path:'/tmp/browser-website-form.png'});
  assert.deepEqual(errors,[]);
 }else{
  const response=await fetch(base+'/api/connectors',{method:'POST',headers,body:JSON.stringify({provider:'browser',scope:'website.read',name:'达摩盘',endpoint,enabled:true,description:'查看市场排行榜和类目表现'})});
  assert.equal(response.status,201);site=await response.json();
  t.diagnostic('Set BROWSER_TEST_PLAYWRIGHT to exercise the actual browser drawer.');
 }
 assert.equal(site.scope,'website.read');assert.equal(site.ready,false);assert.equal(site.endpoint,endpoint);assert(!('mapping' in site));
 const list=await (await fetch(base+'/api/connectors',{headers})).json();assert(list.connectors.some(row=>row.id===site.id));
 const second=await fetch(base+'/api/connectors',{method:'POST',headers,body:JSON.stringify({provider:'browser',scope:'website.read',name:'边界 BI',endpoint:'https://muyajuweiyu.ecbis.cn/workTable/workTableHome',enabled:true})});
 assert.equal(second.status,201);
 const other=await (await fetch(base+'/api/workspaces',{method:'POST',headers,body:JSON.stringify({name:'其他空间'})})).json();
 const isolated=await (await fetch(base+'/api/connectors',{headers:{...headers,'X-Workspace-ID':other.id}})).json();
 assert(!isolated.connectors.some(row=>row.id===site.id));
});
