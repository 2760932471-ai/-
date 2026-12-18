import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';

test('网页模型按工作空间重新排序、保存、重载、恢复默认并保留手动设置',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip("Set BROWSER_TEST_PLAYWRIGHT for the interactive model order test.");
 const dir=await mkdtemp('/tmp/model-order-http-');let browser,page;
 const child=spawn(process.execPath,['--import','./test/helpers/model-order-probe.mjs','src/server.js'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{...process.env,PORT:'0',DATA_DIR:dir,AGENT_ALLOWED_HOSTS:'models.example.test',MODEL_SECRET_PRIMARY:'fixture-chat-private',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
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
 const flows=()=>send('flows',undefined,'GET');
 const terra='gpt-6.1-terra',sol='gpt-6.2-sol';
 const models={};
 for(const model of [terra,sol]){
  const m=await send('models',{name:model,model,provider:'api',secretEnv:'MODEL_SECRET_PRIMARY',endpoint:'https://models.example.test/v1/chat/completions'});
  models[model]=m;
  await send('models/'+m.id+'/test',{});
 }
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 page=await browser.newPage({viewport:{width:1440,height:960}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(7500);
 await page.goto(base+'/#ai-config/models');
 const map=page.locator('.model-map'),edit=map.locator('[data-model-order=page]');
 const dialog=page.locator('.model-order-dialog'),save=dialog.getByRole('button',{name:'保存顺序'});
 const row=map.locator('.model-route').filter({has:page.locator('[data-model-order=page]')});
 const actual=row.locator(':scope > span').nth(1);
 await map.locator('summary').click();
 await edit.waitFor();
 assert.equal(await map.locator('[data-model-order]').count(),4);
 assert.equal(await actual.innerText(),terra);
 const original=await flows();
 const promote=dialog.getByRole('button',{name:'上移 '+sol});
 await edit.click();
 assert(await save.isDisabled());
 assert(await dialog.getByRole('button',{name:'上移 '+terra}).isDisabled());
 assert.match(await dialog.innerText(),/未添加/);
 await promote.click();
 assert.match(await dialog.locator('li').first().innerText(),/gpt-6\.2-sol/);
 await page.keyboard.press('Escape');
 assert.equal((await flows()).settings.revision,original.settings.revision);
 await edit.click();
 await promote.click();
 await save.click();
 await actual.filter({hasText:sol}).waitFor();
 const result=await flows();
 assert.equal(result.settings.modelOrder.page[0],sol);
 assert.equal(result.modelRoutes.page.id,models[sol].id);
 assert.equal(result.analysisRoute.source,original.analysisRoute.source);
 assert.equal(result.settings.revision,original.settings.revision+1);
 await page.reload();
 await page.setViewportSize({width:360,height:780});
 await map.locator('summary').click();
 await edit.click();
 assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
 assert.equal(await map.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
 assert.match(await dialog.locator('li').first().innerText(),/gpt-6\.2-sol/);
 const manual=await send('flows/settings',{...result.settings,modelId:models[sol].id},'PUT');
 await dialog.getByRole('button',{name:'恢复默认'}).click();
 await save.click();
 await dialog.getByRole('alert').filter({hasText:'已更新'}).waitFor();
 assert.equal((await flows()).settings.revision,manual.revision);
 await page.reload();
 await map.locator('summary').click();
 await edit.click();
 assert.match(await dialog.innerText(),/当前未启用自动分工/);
 await dialog.getByRole('button',{name:'恢复默认'}).click();
 await save.click();
 await dialog.waitFor({state:'detached'});
 const restored=await flows();
 assert.equal(restored.settings.modelId,models[sol].id);
 assert.equal(restored.settings.modelOrder?.page,undefined);
 assert.deepEqual(errors,[]);
});
