import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';

test('image models share the directory and editor with chat models but keep independent credentials and defaults',async t=>{
 const dir=await mkdtemp('/tmp/image-models-http-');let browser,page;
 const child=spawn(process.execPath,['--import','./scripts/fixtures/image-platform.mjs','src/server.js'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{...process.env,PORT:'0',DATA_DIR:dir,AGENT_ALLOWED_HOSTS:'api.openai.com',MODEL_SECRET_PRIMARY:'fixture-chat-private',IMAGE_SECRET_TEST:'fixture-image-private',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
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
  page=await browser.newPage({viewport:{width:1440,height:960}});const errors=[];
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
   await form.locator('.model-connection-state').filter({hasText:'已识别 · 未出图'}).waitFor();
   if(model===flare){
    page.once('dialog',dialog=>dialog.dismiss());
    await form.locator('[data-image-trial]').click();
    assert.equal((await (await fetch(base+'/api/images')).json()).jobs.length,0);
    page.once('dialog',dialog=>dialog.accept());
    await form.locator('[data-image-trial]').click();
    await form.locator('.generation-history').filter({hasText:'文生图 · 出图成功'}).waitFor();
    assert.match(await form.locator('.generation-history').innerText(),/参考图生成 · 尚未调用/);
    await form.locator('[data-image-view]').click();
    await page.locator('#image-result-dialog img').waitFor();
    await page.keyboard.press('Escape');
   }
   await back.click();
  }
  const row=model=>page.locator('.ability-table tr').filter({hasText:model});
  await row(flare).getByText(/试构图与多版创意/).waitFor();
  assert.equal(await row(flare).getByRole('button',{name:'设为默认'}).count(),0);
  await row(sun).getByText(/商品主图、详情页与精修/).waitFor();
  await page.reload();await row(sun).getByText(/商品主图、详情页与精修/).waitFor();
  assert.equal(await page.locator('[data-model-edit]').count(),3);
  assert.equal(await page.locator('[data-cap-tab=images]').count(),0);
  await page.screenshot({path:'/tmp/image-model-list.png'});
  await page.locator('#ability-search').fill('flare');
  assert.equal(await page.locator('[data-model-edit]').count(),1);
  await row(flare).locator('[data-model-edit]').click();
  assert.equal(await form.locator('[name=model]').inputValue(),flare);
  await form.locator('[data-image-create]').click();
  const prompt=page.locator('#image-create-form [name=description]');
  await prompt.fill('陶瓷杯主图，先快速试构图');
  assert.match(await page.locator('#image-connection-note').innerText(),/flare/);
  await page.locator('#image-create-form [name=confirmed]').check();
  await prompt.fill('根据参考图精修商品主图');
  assert.match(await page.locator('#image-connection-note').innerText(),/sunburst/);
  assert.equal(await page.locator('#image-create-form [name=confirmed]').isChecked(),false);
  await page.keyboard.press('Escape');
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
  assert.equal(second.model,sun);
  const trial=await send('images/models/'+first.id+'/trial',{confirmed:true,requestId:crypto.randomUUID(),revision:first.revision});
  assert.equal(trial.model,flare);
  await send('images/models/'+first.id,{...first,name:'场景图'},'PUT');
 }
 const current=await (await fetch(base+'/api/images')).json();
 assert.equal(current.config.model,sun);assert.equal(current.config.lastTest.status,'succeeded');
 assert.equal(current.models.length,2);assert.equal(current.models[0].name,'场景图');
 assert.equal(current.jobs.length,1);assert.equal(current.jobs[0].trial,true);assert.equal(current.jobs[0].model,flare);assert(!JSON.stringify(current).includes('fixture-image-private'));
 const workforce=await (await fetch(base+'/api/workforce')).json();
 assert.deepEqual(workforce.models.map(m=>m.name),['通用模型']);
 if(page){
  const astra='gpt-6.3-astra';
  const analyst=await send('models',{name:astra,model:astra,provider:'api',secretEnv:'MODEL_SECRET_PRIMARY',endpoint:profile.endpoint+'/chat/completions'});
  await send('models/'+analyst.id+'/test',{});
  await page.unroute('**/api/goals');
  await page.goto(base+'/#ai-config/models');
  await page.reload();
  await page.locator('.ability-table tr').filter({hasText:astra}).filter({hasText:'默认分析'}).waitFor();
  await page.locator('.model-map summary').click();
  const map=page.locator('.model-map');
  await map.getByText('复杂规划与关键决策').waitFor();
  assert.match(await map.innerText(),/gpt-6.2-sol/);
  assert.match(await map.innerText(),/gpt-6.1-terra/);
  await map.screenshot({path:'/tmp/43-model-map.png'});
  const g=await send('goals',{requestId:crypto.randomUUID(),executionMode:'flow',text:'仅使用工作空间资料，帮我分析哪些产品适合本季试销'});
  await page.goto(base+'/#overview/goal/'+g.id);
  const card=page.locator('.analysis-summary');
  await card.getByText(/候选商品在本季是否有复购/).first().waitFor({timeout:15000});
  assert.match(await card.innerText(),/gpt-6.3-astra/);
  const picker=page.locator('#chat-model');
  assert.match(await picker.textContent(),/自动分工/);
  assert.match(await picker.textContent(),/桥接未启用/);
  assert.equal(await picker.locator('optgroup[label^="图片"] option:disabled').count(),2);
  assert.equal(await picker.locator('option[value="'+analyst.id+'"]:enabled').count(),1);
  await card.getByText(/分析框架与调用记录/).click();
  await card.getByText(/构建分析框架 · gpt-6.3-astra · 已返回/).waitFor();
  await card.getByText(/调查方法与取证记录/).click();
  await card.locator('.flow-policy').getByText('按商品核对试销台账的复购订单').waitFor();
  await card.getByText(/调查方法与取证记录/).click();
  await page.setViewportSize({width:1440,height:1260});
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({path:'/tmp/analysis-summary.png'});
 }
});
