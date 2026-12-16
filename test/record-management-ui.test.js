import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createWorkspaceManager} from '../src/workspaces.js';

test('workbench operators can search, rename, delete and restore in their actual directories',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT for browser directory verification');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const dir=await mkdtemp('/tmp/workbench-manage-ui-');
 const m=await createWorkspaceManager(dir);
 const p=await m.get();
 const space=await m.save(null,{name:'样品组'});
 const chat=await p.workforce.saveModel(null,{name:'门店分析',model:'demo-analyst',secretEnv:'MODEL_SECRET_TEST',endpoint:'https://models.example.org/v1/chat/completions'});
 const image=await p.images.saveModel(null,{name:'主图制作',provider:'openai',enabled:true,model:'demo-studio',secretEnv:'IMAGE_SECRET_TEST',endpoint:'https://models.example.org/v1'});
 const employee=await p.workforce.saveEmployee(null,{name:'卫浴试销员',mode:'skills',roleId:'analysis',skillIds:['table.profile'],maxSteps:3,enabled:true,instructions:'核对行数'});
 const connector=await p.connectors.save(null,{name:'报表同步',provider:'mcp',enabled:true,endpoint:'https://example.org/mcp',timeoutMs:30000,secretEnv:''});
 const shop=await p.integrations.saveStore(null,{name:'花洒店',platform:'taobao',shopId:'889',url:'https://shop.example.org',enabled:false});
 const source=await p.sources.saveSource(null,{name:'自建资料源',kind:'knowledge',mode:'manual',enabled:true});
 const material=await p.sources.saveMaterial(null,{sourceId:'source-knowledge',type:'document',body:'试销记录样例',title:'销售记录',rights:'reference'});
 const tpl=await p.flowTemplatesManager.save(null,{name:'文案交付',nodes:p.flows.view().templates.find(r=>r.id==='content').nodes});
 const goal=await p.create({requestId:'directory-test-goal',text:'只用本地资料做一个表格概览',executionMode:'flow'});
 await p.action(goal.id,{kind:'pause',expectedVersion:goal.version});
 let browser,base;
 await m.close();
 const child=spawn(process.execPath,['src/server.js','--no-agent-browser'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:dir,PORT:'0',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 t.after(async()=>{
  await browser?.close();
  if(child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 page.setDefaultTimeout(6500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const capture=async name=>{if(process.env.BROWSER_TEST_CAPTURE_DIR)await page.screenshot({path:process.env.BROWSER_TEST_CAPTURE_DIR+'/manage-'+name+'.png'});};
 const go=route=>page.goto(base+'/#'+route);
 const dialog=page.locator('.record-dialog:visible').last();
 const open=async (obj,route)=>{
  await go(route);
  const action=page.locator('[data-record-id="'+obj.id+'"]').first();
  await action.waitFor();
  return action;
 };
 const checkVisible=async name=>{
  await page.waitForFunction(()=>document.fonts.status==='loaded');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' page overflow');
  await capture(name);
 };
 const del=async()=>{
  const response=page.waitForResponse(r=>r.request().method()==='DELETE');
  await dialog.locator('[data-confirm-remove]').click();
  const reply=await response;
  assert(reply.ok(),await reply.text());
  await page.locator('.record-dialog').first().waitFor({state:'detached'});
 };
 const recover=async (name,within)=>{
  await within.locator('[data-record-bin]').first().click();
  await dialog.locator('input[type=search]').fill('没有此项');
  await dialog.getByText('没有找到匹配的记录。').waitFor();
  await dialog.locator('input[type=search]').fill(name);
  await dialog.getByText(name,{exact:true}).waitFor();
  const result=page.waitForResponse(r=>r.url().endsWith('/restore'));
  await dialog.locator('[data-recover]').first().click();
  const reply=await result;
  assert(reply.ok(),await reply.text());
  await dialog.getByText('回收站是空的。').waitFor();
  await dialog.locator('[data-close]').first().click();
 };
 try{
  await go('overview/home');
  const manage=page.locator('.history-time [data-record-task="'+goal.id+'"]');
  await manage.click();
  await dialog.locator('input[name=name]').fill('卫浴周报');
  await dialog.getByText('保存名称').click();
  await dialog.waitFor({state:'detached'});
  await page.locator('#history-search').fill('卫浴');
  await page.locator('.history-name strong').filter({hasText:'卫浴周报'}).waitFor();
  await manage.click();
  await dialog.locator('[data-delete-goal]').click();
  await del();
  await manage.waitFor({state:'detached'});
  await recover('卫浴周报',page.locator('main#main'));
  await manage.waitFor();
  for(const [obj,route] of [[employee,'employees'],[chat,'ai-config/models'],[image,'ai-config/models'],[tpl,'flows'],
    [connector,'ai-config/connectors'],[shop,'ai-config/stores'],[material,'knowledge/sources'],[source,'knowledge/sources']]){
   const action=await open(obj,route);
   if(obj===tpl)assert.equal(await page.locator('[data-record-id="product-planning"]').count(),0);
   if(obj===shop||obj===source){
    const filter=page.locator('[data-record-filter]');
    await filter.fill('没有该记录');
    await action.waitFor({state:'hidden'});
    await filter.fill(obj.name);
    await action.waitFor();
    await filter.clear();
   }
   await checkVisible(route.replace('/','-'));
   await action.click();
   await del();
   await action.waitFor({state:'detached'});
   await recover(obj.name||obj.title,page.locator('#main'));
   await action.waitFor();
  }
  await page.locator('.rail-space').click();
  await page.locator('#workspace-search').fill('样品');
  assert.equal(await page.locator('#workspace-list .workspace-row').count(),1);
  const spaceDelete=page.locator('[data-record-id="'+space.id+'"]');
  await spaceDelete.click();
  await del();
  await spaceDelete.waitFor({state:'detached'});
  await recover(space.name,page.locator('#workspace-picker'));
  await spaceDelete.waitFor();
  await page.locator('[data-setup-close="workspace-dialog"]').click();
  await page.setViewportSize({width:390,height:844});
  for(const [obj,route] of [[chat,'ai-config/models'],[employee,'employees'],[tpl,'flows'],[connector,'ai-config/connectors']]){
   const button=await open(obj,route);
   await button.evaluate(el=>el.closest('tr').scrollIntoView({block:'center'}));
   assert(await button.evaluate(el=>el.getBoundingClientRect().right<=innerWidth&&el.getBoundingClientRect().left>=0),route+' hidden actions');
   await checkVisible(route.replace('/','-')+'-mobile');
   await button.click();
   assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
   await dialog.getByText('取消').click();
  }
  assert.deepEqual(errors,[]);
 }catch(error){
  await capture('error');
  console.error('Directory screen',page.url(),(await page.locator('body').innerText()).slice(-260),errors);
  throw error;
 }
});
