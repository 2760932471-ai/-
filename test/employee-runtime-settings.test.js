import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {agentRuntime} from '../src/workforce/agent-runtime.js';
import {designRole,validateEmployee} from '../src/workforce/employees.js';

test('岗位描述、职责边界及默认交付条件按保存长度生效，本次委托只覆盖本次目标和验收',()=>{
 const {employee}=designRole({description:'客服分诊，输出回复草稿'});
 const profile={...employee.profile,position:'售后核验',audience:'售后组',responsibilities:'责'.repeat(1600),boundaries:'界'.repeat(800),deliverable:'验'.repeat(600)};
 const actor={...validateEmployee({...employee,profile}),id:'staff'};
 const runtime=agentRuntime({actor,goal:'整理证据',constraints:['只读'],skills:[...actor.skillIds,'other']});
 assert.equal(runtime.identity.position,profile.position);
 assert.equal(runtime.identity.audience,profile.audience);
 assert.equal(runtime.responsibilities,profile.responsibilities);
 assert.deepEqual(runtime.constraints,[profile.boundaries,'只读']);
 assert.equal(runtime.completionCriteria,profile.deliverable);
 assert.equal(runtime.authority.externalWrites,false);
 assert(!runtime.skills.includes('other'));
 assert.equal(agentRuntime({actor,goal:'回访',completionCriteria:'按工单提供原文'}).completionCriteria,'按工单提供原文');
 assert.equal(actor.profile.deliverable,profile.deliverable);
});

test('岗位运行设置可手填、预览、保存、重载、修改，也可从描述生成再调整',async t=>{
 const {BROWSER_TEST_PLAYWRIGHT:pw,BROWSER_TEST_EXECUTABLE:browserPath}=process.env;
 if(!pw)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run the Chromium UI regression.');
 const {chromium}=await import(pw);
 const dir=await mkdtemp('/tmp/employee-runtime-ui-');
 let server,browser;
 t.after(async()=>{
  await browser?.close();
  if(server&&server.exitCode===null){server.kill();await once(server,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 const manager=await createWorkspaceManager(dir);
 const scope=await ensureMuyajuWorkspace(manager);
 await manager.close();
 server=spawn(process.execPath,['src/server.js','--no-agent-browser'],{cwd:new URL('../',import.meta.url),
  stdio:['ignore','pipe','inherit'],env:{PATH:process.env.PATH,HOME:dir,PORT:'0',DATA_DIR:dir,WORKSPACE_ACCESS:'',CODESPACES:'false',NODE_ENV:'test'}});
 let base;
 for await(const line of createInterface({input:server.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:browserPath||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1360,height:850}});
 page.setDefaultTimeout(6000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route(/^https?:/,route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),scope.id);
 const field=id=>page.locator('#employee-'+id);
 const save=async method=>{
  const response=page.waitForResponse(r=>r.request().method()===method&&r.url().includes('/api/employees'));
  await field('save').click();
  const saved=await response;
  assert.equal(saved.status(),200);
  await field('dialog').waitFor({state:'hidden'});
  return saved.json();
 };
 await page.goto(base+'/#employees/'+selectionOwnerId);
 await page.locator('.staff-runtime-preview summary').click();
 assert((await page.locator('.staff-runtime-preview').innerText()).includes('本轮证据'));
 await page.locator('[data-runtime-settings="guide"]').click();
 await page.locator('[data-rt-tab="guide"][aria-pressed="true"]').waitFor();
 assert((await page.locator('.runtime-dialog').innerText()).includes('蝉妈妈'));
 await page.locator('.runtime-dialog [data-rt="close"]').click();
 await page.goto(base+'/#employees/new');
 await page.locator('#role-manual').click();
 await field('name').fill('岗位核对员');
 await field('responsibilities').fill('核对原始工单');
 await field('deliverable').fill('逐单标明依据');
 await field('boundaries').fill('禁止发送回复');
 await field('role').selectOption('service');
 await page.locator('#employee-runtime-preview summary').click();
 await field('runtime-fields').locator('dd').first().waitFor();
 const preview=await field('runtime-fields').innerText();
 for(const phrase of ['核对原始工单','逐单标明依据','禁止发送回复','本次目标','业务记忆','本轮证据','可用工具','操作权限'])assert(preview.includes(phrase),phrase);
 await field('boundaries').fill('仅核对 <原文>');
 assert((await field('runtime-fields').innerText()).includes('仅核对 <原文>'));
 const created=await save('POST');
 assert.equal(created.instructions,'核对原始工单');
 assert.equal(created.profile.boundaries,'仅核对 <原文>');
 assert(created.skillIds.includes('service.triage'));
 const edit=page.locator('[data-employee-edit="'+created.id+'"]');
 await edit.waitFor();
 await page.reload();
 await edit.click();
 assert.equal(await field('boundaries').inputValue(),created.profile.boundaries);
 assert.equal(await field('deliverable').inputValue(),'逐单标明依据');
 await field('responsibilities').fill('核对原始工单与售后记录');
 const saved=await save('PUT');
 assert.equal(saved.instructions,'核对原始工单与售后记录');
 assert.equal(saved.profile.responsibilities,saved.instructions);
 await page.setViewportSize({width:390,height:820});
 await page.goto(base+'/#employees/new');
 await page.locator('#role-name').fill('售后助手');
 await page.locator('#role-brief').fill('岗位定位为售后核验员，面向客服组，负责客服分诊，输出回复草稿，禁止直接发送。');
 await page.locator('#role-design-submit').click();
 await field('deliverable').waitFor();
 assert.equal(await field('position').inputValue(),'售后核验员');
 assert.equal(await field('deliverable').inputValue(),'回复草稿');
 await field('deliverable').fill('按工单出具回复建议');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal((await save('POST')).profile.deliverable,'按工单出具回复建议');
 assert.deepEqual(errors,[]);
});
