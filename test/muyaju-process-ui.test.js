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
 assert.match(owner,/智能体运行机制.*Agent Runtime/);
 assert.match(owner,/暂无主办或咨询委托记录/);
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
 assert.equal(plans[1].dispatch.requiresTmall,false);
 assert(!plans[1].nodes.some(n=>n.capability==='browser.investigate'));
 assert.match(employees[0].instructions,/暂不打开天猫页面/);
 state.employeeId='flow-sourcing';
 assert.doesNotMatch(ui.employeesPage(),/data-employee-example|智能体运行机制/);
 state.flows.employees=workspaceFlowEmployees({id:'other',name:'慕雅居'});
 state.employeeId=selectionOwnerId;
 assert.doesNotMatch(ui.employeesPage(),/data-employee-example|智能体运行机制/);
});

test('岗位概览按当前工作空间和绑定版本展示委托，区分主办、咨询和总控自办',t=>{
 const before=globalThis.document;
 globalThis.document={addEventListener(){}};
 t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before;});
 const employees=workspaceFlowEmployees({id:'here',name:'慕雅居',bindingRevision:3,employeeBindings:[selectionOwnerId]});
 const state={employeeId:selectionOwnerId,goals:[],runs:[],flows:{employees,modelReady:true},agents:[]};
 const ui=createWorkforceUI({state,esc:value=>String(value).replaceAll('<','&lt;')});
 const job={mode:'lead',employeeId:selectionOwnerId,revision:3,goal:'判断<花洒>打样方向',completionCriteria:'区分单品和店铺'};
 const dispatch={workspaceId:'here',bindingRevision:3,commission:job,employeeId:selectionOwnerId,skills:[{name:'市场趋势分析'}],
  muyajuProcess:{sources:[{name:'生意参谋',url:'https://hidden.invalid'}]}};
 const supervision={finishWhen:'已找到可比窗口',memory:{previous:[{text:'private memory'}],userNotes:[]}};
 const goal={id:'a',createdAt:'2026-01-01',flow:{plan:{dispatch},supervision}};
 state.goals=[goal,...[{workspaceId:'other'},{bindingRevision:4},{commission:{...job,mode:'self'}}].map(change=>({
  id:'skip',createdAt:'2026-01-02',flow:{plan:{dispatch:{...dispatch,...change}}}
 }))];
 const page=ui.employeesPage();
 assert.match(page,/最近委托 · 主办/);
 assert.match(page,/#overview\/goal\/a"/);
 assert.match(page,/判断&lt;花洒>打样方向/);
 assert.match(page,/本轮验收.*区分单品和店铺.*停止调研.*已找到可比窗口/);
 assert.match(page,/计划使用的技能.*市场趋势分析.*计划核对的来源.*生意参谋.*参考 1 个同类任务/);
 assert.doesNotMatch(page,/hidden.invalid|private memory|#overview\/goal\/skip/);
 supervision.verdict={state:'partial',citations:[{id:'private citation'}],reason:'缺少基期对照'};
 assert.match(ui.employeesPage(),/仍有缺口 · 1 条原始引文 · 缺少基期对照/);
 assert.doesNotMatch(ui.employeesPage(),/private citation/);
 supervision.verdict.state='checking';
 assert.doesNotMatch(ui.employeesPage(),/缺少基期对照/);
 dispatch.employeeId=null;job.mode='consult';
 dispatch.considered={consultedId:selectionOwnerId,responded:false};
 assert.match(ui.employeesPage(),/最近委托 · 咨询 · 未收到有效意见/);
 dispatch.considered.responded=true;
 assert.match(ui.employeesPage(),/最近委托 · 咨询 · 已提供意见/);
 goal.trashedAt='2026-01-03';
 assert.doesNotMatch(ui.employeesPage(),/最近委托/);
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
  assert.doesNotMatch(upgrade,/天猫商品评价/);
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
