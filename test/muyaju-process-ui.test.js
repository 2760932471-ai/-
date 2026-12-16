import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {selectionOwnerId,selectionOwnerName} from '../public/employee-categories.js';
import {flowDefaults,workspaceFlowEmployees} from '../src/taskflows/catalog.js';
import {proposeSelection} from '../src/taskflows/selection-dispatch.js';
import {createWorkforceUI} from '../public/workforce.js';

test('only the bound employee offers editable, channel-neutral selection commissions',async t=>{
 const before=globalThis.document;
 globalThis.document={addEventListener(){}};
 t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before;});
 const scope={id:'here',name:'慕雅居',employeeBindings:[selectionOwnerId]};
 const employees=workspaceFlowEmployees(scope);
 const state={employeeId:selectionOwnerId,goals:[],runs:[],flows:{employees},agents:[]};
 const ui=createWorkforceUI({state,esc:String});
 const owner=ui.employeesPage();
 const prompts=[...owner.matchAll(/data-employee-example="([^"]+)" data-prompt="([^"]+)"/g)];
 assert.equal(prompts.length,3);
 assert.match(owner,/主办调研/);
 for(const [,id,prompt] of prompts){
  assert.equal(id,selectionOwnerId);
  assert.doesNotMatch(prompt,/达摩盘|生意参谋|天猫|边界/);
 }
 assert.match(prompts[0][2],/选品.*价格带/);
 assert.match(prompts[1][2],/升级.*评价/);
 const plans=await Promise.all(prompts.map(([,assignedEmployeeId,text])=>
  proposeSelection({assignedEmployeeId,text,flow:{policy:flowDefaults()}},{scope,data:{}})));
 assert.deepEqual(plans.map(p=>p.dispatch.muyajuProcess.path),['opportunity','upgrade','extension']);
 assert.deepEqual(plans[0].dispatch.muyajuProcess.sources,[]);
 assert(!plans[0].nodes.some(n=>n.capability==='browser.investigate'));
 assert.match(plans[0].dispatch.muyajuProcess.gaps.join(''),/未确定/);
 assert.deepEqual(plans[1].dispatch.muyajuProcess.sources.map(s=>s.name),['天猫商品评价']);
 state.employeeId='flow-sourcing';
 assert.doesNotMatch(ui.employeesPage(),/data-employee-example/);
 state.flows.employees=workspaceFlowEmployees({id:'other',name:'慕雅居'});
 state.employeeId=selectionOwnerId;
 assert.doesNotMatch(ui.employeesPage(),/data-employee-example/);
});

test('the employee example goes to a real workspace task and separates planned sources from evidence',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to test the selection screen');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const dir=await mkdtemp('/tmp/muyaju-plan-ui-');
 const child=spawn(process.execPath,['src/server.js','--init-muyaju'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:dir,PORT:'0',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 let browser,base;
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
 const workspace=(await (await fetch(base+'/api/workspaces')).json()).find(row=>row.employeeBindings?.includes(selectionOwnerId));
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1440,height:1080}});
 const errors=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),workspace.id);
 const capture=async name=>{if(process.env.BROWSER_TEST_CAPTURE_DIR)await page.screenshot({path:process.env.BROWSER_TEST_CAPTURE_DIR+'/selection-'+name+'.png'});};
 try{
  await page.goto(base+'/#ai-config/skills/browser.investigate');
  await page.locator('.ability-detail h2').filter({hasText:'慕雅居选品'}).waitFor();
  await page.getByRole('link',{name:selectionOwnerName+' →',exact:true}).click();
  await page.locator('[data-employee-example]').first().waitFor();
  await capture('employee');
  await page.locator('[data-employee-example]').first().click();
  assert.equal(await page.locator('#new-title').textContent(),'交办给'+selectionOwnerName);
  const goal=page.locator('#goal');
  const text=await goal.inputValue();
  assert.doesNotMatch(text,/达摩盘|生意参谋|天猫|边界/);
  await goal.fill(text+'请保留来源和原文。');
  const pending=page.waitForRequest(r=>r.url().endsWith('/api/goals')&&r.method()==='POST');
  await page.click('#submit-task');
  const sent=(await pending).postDataJSON();
  assert.equal(sent.assignedEmployeeId,selectionOwnerId);
  assert.equal(sent.text,text+'请保留来源和原文。');
  const plan=page.locator('.analysis-summary .selection-plan');
  await plan.waitFor();
  await page.locator('[data-analysis-jump]').click();
  const summary=await plan.innerText();
  assert.match(summary,/花洒/);
  assert.match(summary,/99.*199/);
  assert.match(summary,/尚未交办/);
  assert.match(summary,/规划时待补/);
  assert.doesNotMatch(summary,/达摩盘|生意参谋|边界 BI/);
  assert.match(summary,/尚未确定可核对的资料/);
  assert.equal(await page.locator('.evidence-chain').count(),0);
  assert.equal(await page.locator('[data-task-browser] [data-browser-boot]').count(),0);
  await capture('discussion');
  await page.locator('#task-tab-tasks').click();
  const details=page.locator('.selection-dispatch .selection-plan');
  await details.waitFor();
  assert.equal(await details.innerText(),summary);
  await capture('steps');
  await page.setViewportSize({width:390,height:820});
  await details.evaluate(el=>el.scrollIntoView({block:'center'}));
  await capture('mobile');
  assert(await details.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.setViewportSize({width:1440,height:1080});
  await page.goto(base+'/#employees/'+selectionOwnerId);
  await page.locator('[data-employee-example]').nth(1).click();
  await page.click('#submit-task');
  await plan.filter({hasText:'在售款升级'}).waitFor();
  const upgrade=await plan.innerText();
  assert.match(upgrade,/天猫商品评价/);
  assert.doesNotMatch(upgrade,/达摩盘|生意参谋|边界 BI/);
  await page.locator('[data-analysis-jump]').click();
  await capture('upgrade');
  assert.deepEqual(errors,[]);
 }catch(error){
  await capture('failed');
  t.diagnostic(JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(-780)}));
  throw error;
 }
});
