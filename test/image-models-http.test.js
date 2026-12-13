import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';

test('image models share the directory and editor with chat models but keep independent credentials and defaults',async t=>{
 const dir=await mkdtemp('/tmp/image-models-http-');let browser;
 const child=spawn(process.execPath,['--import','./scripts/fixtures/image-platform.mjs','src/server.js'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{...process.env,PORT:'0',DATA_DIR:dir,AGENT_ALLOWED_HOSTS:'api.openai.com',IMAGE_SECRET_TEST:'fixture-image-private',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 t.after(async()=>{await browser?.close();if(child.exitCode===null){child.kill();await once(child,'exit');}await rm(dir,{recursive:true,force:true});});
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert.ok(base);
 const send=async(path,data,method='POST')=>{
  const response=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();assert(response.ok,JSON.stringify(result));return result;
 };
 const flare='gpt-image-2.6-flare',sun='gpt-image-2.6-sunburst';
 const profile={provider:'openai',enabled:true,endpoint:'https://api.openai.com/v1',secretEnv:'IMAGE_SECRET_TEST'};
 await send('models',{name:'通用模型',provider:'codex-local'});
 if(process.env.BROWSER_TEST_PLAYWRIGHT){
  const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
  browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
  page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/#ai-config/models');
  const back=page.getByRole('link',{name:'返回模型列表'});
  const form=page.locator('#image-config-form');
  for(const model of [flare,sun]){
   await page.locator('[data-model-new]').click();
   await page.getByRole('link',{name:'图片模型',exact:true}).click();
   await form.locator('[name=model]').fill(model);
   await form.locator('[name=secretEnv]').fill(profile.secretEnv);
   if(model===flare)await page.screenshot({path:'/tmp/image-model-add.png'});
   await form.getByRole('button',{name:'保存模型'}).click();
   await page.waitForURL('**/#ai-config/models/edit/*');
   await form.locator('[data-image-test]:enabled').click();
   await form.locator('.model-connection-state').filter({hasText:'已核验'}).waitFor();
   await back.click();
  }
  const row=model=>page.locator('.ability-table tr').filter({hasText:model});
  await row(flare).getByText(/默认出图/).waitFor();
  await row(sun).getByRole('button',{name:'设为默认'}).click();
  await row(sun).getByText(/默认出图/).waitFor();
  await page.reload();await row(sun).getByText(/默认出图/).waitFor();
  assert.equal(await page.locator('[data-model-edit]').count(),3);
  assert.equal(await page.locator('[data-cap-tab=images]').count(),0);
  await page.screenshot({path:'/tmp/image-model-list.png'});
  await page.locator('#ability-search').fill('flare');
  assert.equal(await page.locator('[data-model-edit]').count(),1);
  await row(flare).locator('[data-model-edit]').click();
  assert.equal(await form.locator('[name=model]').inputValue(),flare);
  await form.locator('[name=name]').fill('场景图');
  await form.getByRole('button',{name:'保存模型'}).click();
  await form.locator('.model-connection-state').filter({hasText:'已配置'}).waitFor();
  await back.click();await row(flare).getByText('场景图').waitFor();
  // Exercise the real task submit handler while goal creation is still pending.
  await page.locator('.sidebar-create').click();
  assert.doesNotMatch(await page.locator('#create-model').textContent(),/gpt-image/);
  const popups=[];page.on('popup',popup=>popups.push(popup));
  const waiting=Promise.withResolvers();
  await page.route('**/api/goals',route=>{
   if(route.request().method()!=='POST')return route.continue();
   waiting.resolve(route);
  });
  await page.locator('#goal').fill('在1688搜寻合适卖的杯子，并生成商品主图和商品详情页图片');
  await page.locator('#submit-task').click();
  const route=await Promise.race([waiting.promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('Goal creation did not start')),8000).unref())]);
  assert.equal(route.request().postDataJSON().executionMode,'flow');
  assert.equal(page.context().pages().length,1);
  await route.fulfill({status:400,json:{error:'本地测试结束'}});
  await page.locator('#form-error').filter({hasText:'本地测试结束'}).waitFor();
  assert.equal(popups.length,0);
  assert.deepEqual(errors,[]);
 }else{
  const first=await send('images/models',{...profile,model:flare});
  const second=await send('images/models',{...profile,model:sun});
  await send('images/models/'+second.id+'/test',{revision:second.revision});
  await send('images/models/'+second.id+'/default',{revision:second.revision,defaultId:first.id});
  await send('images/models/'+first.id,{...first,name:'场景图'},'PUT');
 }
 const current=await (await fetch(base+'/api/images')).json();
 assert.equal(current.config.model,sun);assert.equal(current.config.lastTest.status,'succeeded');
 assert.equal(current.models.length,2);assert.equal(current.models[0].name,'场景图');
 assert.equal(current.jobs.length,0);assert(!JSON.stringify(current).includes('fixture-image-private'));
 const workforce=await (await fetch(base+'/api/workforce')).json();
 assert.deepEqual(workforce.models.map(m=>m.name),['通用模型']);
});
