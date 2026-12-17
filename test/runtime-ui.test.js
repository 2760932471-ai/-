import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {access,readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';

test('task evidence, outcomes, withdrawal and versioned guidance survive browser reload on desktop and mobile',async t=>{
 const {BROWSER_TEST_PLAYWRIGHT:pw,BROWSER_TEST_EXECUTABLE:executablePath,RUNTIME_CAPTURE_DIR:shots}=process.env;
 if(!pw)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run the Chromium UI regression.');
 const {chromium}=await import(pw);
 const dir=await mkdtemp('/tmp/mission-ui-');
 let child,browser;
 t.after(async()=>{
  await browser?.close();
  if(child&&child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 const manager=await createWorkspaceManager(dir,{factory:(path,scope)=>createPlatform(path,{...scope,
  flowSkillCall:async name=>({status:'succeeded',summary:name,artifacts:[{title:name,body:'功能说明',evidence:'用户提供的属性'}]})})});
 const scope=await ensureMuyajuWorkspace(manager),target=await manager.get(scope.id);
 const task=await target.create({executionMode:'flow',requestId:randomUUID(),text:'为手持花洒制作标题和卖点'});
 for(let i=0;i<4;i++)await target.pump();
 assert(target.goals()[0].artifacts.length);
 await manager.close();
 child=spawn(process.execPath,['src/server.js','--no-agent-browser'],{cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:dir,PORT:'0',DATA_DIR:dir,WORKSPACE_ACCESS:'',CODESPACES:'false',NODE_ENV:'test'}});
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:executablePath||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1360,height:850}});
 page.setDefaultTimeout(6000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route(/^https?:/,route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),scope.id);
 const dialog=page.locator('.runtime-dialog');
 const shot=async name=>{if(shots)await page.screenshot({path:shots+'/'+name+'.png'});};
 const tab=id=>dialog.locator('[data-rt-tab="'+id+'"]').click();
 const submit=async key=>{
  const form=dialog.locator('[data-rt-form="'+key+'"]');
  await form.locator('button[type=submit]').click();
  await dialog.locator('.rt-ok').waitFor();
 };
 try{
  await page.goto(base+'/#overview/goal/'+task.id);
  await page.locator('[data-runtime-goal]').click();
  await dialog.locator('.rt-state').waitFor();
  await shot('runtime-task');
  await tab('usage');
  await dialog.getByText('尚无模型请求。').waitFor();
  await tab('outcomes');
  const form=dialog.locator('[data-rt-form="outcome"]');
  await form.locator('[name="kind"]').selectOption('purchasing_rejected');
  await form.locator('[name="category"]').fill('手持花洒');
  await form.locator('[name="subject"]').fill('新接头');
  await form.locator('[name="source"]').fill('询价记录');
  await form.locator('[name="sku"]').fill('A-02');
  await form.locator('[name="reason"]').fill('采购最低数量超过预期');
  await submit('outcome');
  await page.reload();
  await page.locator('[data-runtime-goal]').click();
  await tab('outcomes');
  await dialog.getByText('采购最低数量超过预期',{exact:true}).waitFor();
  await dialog.getByText('撤回这条记录').click();
  await dialog.locator('[data-rt-form="retract"] textarea').fill('供应条件已改变');
  await submit('retract');
  await dialog.locator('article h4').filter({hasText:'已撤回'}).waitFor();
  await page.setViewportSize({width:375,height:780});
  await shot('runtime-phone');
  const bounded=await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth);
  assert(bounded);
  await dialog.locator('[data-rt="close"]').click();
  // Lose the HTTP reply after the server commits. Another click in the
  // original tab must replay the same ID and preserve one human message.
  await page.setViewportSize({width:1260,height:800});
  const actions=base+'/api/goals/'+task.id+'/actions',sent=[];
  const message='请解释一下当前依据';
  await page.route(actions,async route=>{
   const payload=route.request().postDataJSON();
   if(payload.kind!=='message')return route.continue();
   sent.push(payload.requestId);
   if(sent.length===1){
    const response=await route.fetch();
    if(!response.ok())return route.fulfill({response});
    return route.abort('failed');
   }
   return route.continue();
  });
  const enter=async()=>{
   await page.locator('#chat-input').fill(message);
   await page.locator('#chat-form [type=submit]').click();
  };
  await enter();
  await page.locator('#chat-error').filter({hasText:'连接工作台'}).waitFor();
  const [reply]=await Promise.all([page.waitForResponse(r=>r.url()===actions&&r.ok()),enter()]);
  assert(sent[0]&&sent.length===2&&sent[0]===sent[1]);
  assert.equal((await reply.json()).messages.filter(m=>m.requestId===sent[0]).length,1);
  await page.goto(base+'/#flows');
  await page.locator('#flow-directory-settings>summary').click();
  await page.locator('[data-runtime-settings]').click();
  await tab('guide');
  await page.setViewportSize({width:1260,height:800});
  await dialog.locator('[name="when0"]').fill('需要确认交易表现时');
  await dialog.locator('[data-rt-form="guide"] [name="reason"]').fill('细化判断窗口');
  await submit('guide');
  await dialog.getByText('慕雅居选品负责人 · 指引 v1').waitFor();
  await shot('runtime-guide');
  await dialog.locator('[data-rt="close"]').click();
  assert.deepEqual(errors,[]);
 }catch(error){
  await shot('runtime-error');
  t.diagnostic(JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(-550)}));throw error;
 }
});

test('single-file preview boots offline and can inspect the task mission',async t=>{
 const pw=process.env.BROWSER_TEST_PLAYWRIGHT;
 if(!pw)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run the offline preview regression.');
 const {chromium}=await import(pw);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 page.setDefaultTimeout(6500);
 const errors=[],requests=[];
 await page.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
 page.on('pageerror',e=>errors.push(e.message));
 let preview=new URL('../deliverables/ai-platform-preview.html',import.meta.url);
 try{await access(preview);}catch(e){
  if(e.code!=='ENOENT')throw e;
  preview=new URL('../先打开预览.html',import.meta.url);
 }
 // Managed Chromium may block file URLs. In that case exercise exactly
 // the packed document in memory, with no network or local web server.
 try{await page.goto(preview.href);}catch(error){
  if(!error.message.includes('ERR_BLOCKED_BY_ADMINISTRATOR'))throw error;
  const body=await readFile(preview,'utf8'),url='http://127.0.0.1:46123/';
  await page.route(url,route=>route.fulfill({contentType:'text/html;charset=utf-8',body}));
  await page.context().setOffline(true);
  await page.goto(url);
 }
 try{
  const trigger=page.locator('[data-runtime-goal]');
  if(!await trigger.count())await page.locator('[data-open]').first().click();
  await trigger.first().click();
  await page.locator('.runtime-dialog .rt-state').waitFor();
 }catch(error){t.diagnostic(JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(-300)}));throw error;}
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
});
