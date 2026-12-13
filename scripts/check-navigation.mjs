import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const offline=process.argv.includes('--offline');
let base=process.env.UI_TEST_URL,server,dir,browser;
try {
 if(!offline&&!base){
  dir=await mkdtemp(join(tmpdir(),'workbench-navigation-'));
  server=spawn(process.execPath,['src/server.js'],{cwd:root,env:{...process.env,DATA_DIR:dir,PORT:'0',CODESPACES:'false',ACCESS_MODE:'local'},stdio:['ignore','pipe','inherit']});
  for await(const line of createInterface({input:server.stdout})){const port=line.match(/port (\d+)/);if(port){base='http://127.0.0.1:'+port[1];break;}}
  assert.ok(base,'服务应报告预览端口');
 }
 base=(base||'http://127.0.0.1:3000').replace(/\/$/,'');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'}),errors=[];
 page.setDefaultTimeout(8500);page.on('pageerror',error=>errors.push(error.message));
 const entry=offline?base+'/navigation':base+'/';
 if(offline){
  const html=await readFile(join(root,'deliverables','ai-platform-preview.html'),'utf8');
  await page.route(entry,route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
  await page.context().setOffline(true);
 }
 await page.goto(entry);await page.waitForFunction(()=>document.querySelector('#connection-state')?.textContent.includes('已'));
 const at=hash=>page.waitForURL(url=>url.hash==='#'+hash);
 const sidebar=page.locator('.sidebar nav'),drawer=page.locator('#navigation-dialog'),navOpen=page.getByRole('button',{name:'打开导航'});
 const navTo=async(name,hash)=>{
  if(await navOpen.isVisible()){await navOpen.click();await drawer.getByRole('button',{name,exact:true}).click();await drawer.waitFor({state:'hidden'});}
  else await sidebar.getByRole('button',{name,exact:true}).click();
  await at(hash);
 };
 const configTab=key=>page.locator('.config-section-nav [data-cap-tab="'+key+'"]');
 const selectedTab=key=>page.locator('.config-section-nav [data-cap-tab="'+key+'"][aria-pressed=true]').waitFor();
 const overflow=async label=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' 横向溢出');

 // Tasks retain workflow creation, while reusable skills have their own directory.
 await navTo('任务流','flows');await page.getByRole('link',{name:'新建任务流'}).click();await at('flows/new');
 await page.getByRole('heading',{name:'新建任务流'}).waitFor();await page.getByRole('link',{name:'返回任务流'}).click();await at('flows');
 await navTo('AI基础能力配置','ai-config/skills');await selectedTab('skills');
 await page.locator('a[href="#ai-config/skills/web.read"]').click();await at('ai-config/skills/web.read');
 await page.locator('.ability-detail').getByRole('button',{name:'使用技能'}).waitFor();await page.goBack();await at('ai-config/skills');
 await configTab('models').click();await at('ai-config/models');
 await page.getByRole('button',{name:'添加模型'}).click();await at('ai-config/models/new');
 await page.getByRole('heading',{name:'配置模型'}).waitFor();assert.equal(await page.locator('#model-provider').inputValue(),'codex-local');
 assert.equal(await page.locator('#model-config-form').evaluate(form=>!form.closest('dialog')),true);
 await page.reload();await page.getByRole('link',{name:'返回模型列表'}).click();await at('ai-config/models');
 await configTab('connectors').click();await at('ai-config/connectors');
 await page.getByRole('button',{name:'添加连接器'}).click();
 const addConnector=page.getByRole('dialog',{name:'添加连接器'});
 await addConnector.getByRole('button',{name:/MCP 服务/}).waitFor();await addConnector.getByRole('button',{name:/HTTP API/}).click();
 await page.locator('#connector-editor[open]').waitFor();await page.keyboard.press('Escape');await page.locator('#connector-editor').waitFor({state:'hidden'});
 await page.goBack();await at('ai-config/models');await selectedTab('models');

 // Every job tab, including the shared directory of existing code-backed employees.
 await navTo('数字员工','employees');
 const departments=page.getByRole('navigation',{name:'按所属岗位筛选'});
 for(const [key,name] of [['after-sales','售后服务'],['commerce','商品经营'],['members','会员服务'],['supply','供应协作']]){
  const tab=departments.getByRole('link',{name,exact:true});await tab.click();await at('employees/department/'+key);
  await page.locator('.emp-tabs a[aria-current=page]').filter({hasText:name}).waitFor();
  for(const val of await page.locator('tr[data-staff-card] td:nth-child(2)').allTextContents())assert.equal(val,name);
 }
 await departments.getByRole('link',{name:'全部岗位'}).click();await at('employees');
 const codeEmployee=page.locator('.staff-identity[href^="#employees/agent/"]').first();const codeHash=(await codeEmployee.getAttribute('href')).slice(1);
 await codeEmployee.click();await at(codeHash);await page.getByRole('link',{name:'返回岗位名录'}).click();await at('employees');
 await page.getByRole('button',{name:'创建岗位'}).click();await at('employees/new');await page.getByRole('link',{name:'返回数字员工'}).click();await at('employees');

 // Knowledge import and recall are checked only against isolated test data.
 await navTo('知识库','knowledge');await page.locator('.skip-link').focus();await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
 await page.locator('[data-kb-import]').first().click();
 await at('knowledge/import');const uploader=page.locator('#kb-import-form'),isolated=offline||Boolean(dir);
 const title='导航验证资料';await uploader.getByRole('combobox',{name:/资料分类/}).waitFor();
 if(isolated){
  await uploader.locator('input[type=file]').setInputFiles({name:title+'.txt',mimeType:'text/plain',buffer:Buffer.from('角阀售后核对接口尺寸与材料，并记录订单号。')});
  await uploader.locator('[name=confirmed]').check();await uploader.getByRole('button',{name:'导入资料'}).click();
  await uploader.locator('#kb-import-summary').filter({hasText:/1 份成功/}).waitFor();
 }
 await page.getByRole('link',{name:/返回知识库/}).first().click();await at('knowledge');
 if(isolated)await page.locator('.kb-document-link').filter({hasText:title}).waitFor();
 await page.getByRole('button',{name:'召回测试',exact:true}).click();await at('knowledge/recall');
 if(isolated){await page.locator('#kb-search [name=query]').fill('角阀 接口 尺寸');await page.getByRole('button',{name:'测试召回'}).click();await page.locator('#kb-results').getByText(title,{exact:false}).first().waitFor();}
 await page.getByRole('button',{name:'资料来源',exact:true}).click();await at('knowledge/sources');
 await page.getByRole('button',{name:'添加来源'}).click();await page.locator('#source-config-form [name=kind]').waitFor({state:'attached'});await page.keyboard.press('Escape');
 await page.reload();await page.locator('[data-kb-tab=sources][aria-current=page]').waitFor();

 // Old bookmarks still land on the current business pages and survive reloads.
 for(const [old,current,selector] of [['applications','flows','[data-flow-template-create]'],['connections','ai-config/models','[data-model-new]'],['ai-config/images','ai-config/models','[data-model-new]'],['flows/skills','ai-config/skills','.ability-directory'],['ai-config/sources','knowledge/sources','[data-source-new]'],['runs','operations/logs','.runtime-ledger']]){
  await page.evaluate(hash=>{location.hash=hash;},old);await at(current);await page.locator(selector).first().waitFor();
 }
 await page.goto(entry+'#ai-config/models');await page.reload();await configTab('models').waitFor();await selectedTab('models');
 for(const width of [768,375]){
  await page.setViewportSize({width,height:900});
  if(width===375){
   await navOpen.click();await drawer.waitFor();assert.equal(await navOpen.getAttribute('aria-expanded'),'true');
   await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});assert.ok(await navOpen.evaluate(el=>document.activeElement===el));
  }
  await navTo('知识库','knowledge');await overflow('知识库 '+width);
  await navTo('数字员工','employees');await overflow('数字员工 '+width);
  await navTo('AI基础能力配置','ai-config/skills');await configTab('connectors').click();await at('ai-config/connectors');await overflow('连接器 '+width);
  await page.goBack();await at('ai-config/skills');await selectedTab('skills');
 }
 assert.deepEqual(errors,[]);console.log('PASS '+(offline?'OFFLINE':'LIVE')+' 导航、员工分类、技能、模型、连接器、知识工具、旧链接、返回及移动抽屉');
} finally {
 await browser?.close();
 if(server&&server.exitCode===null){const closed=new Promise(resolve=>server.once('exit',resolve));server.kill();await closed;}
 if(dir)await rm(dir,{recursive:true,force:true});
}
