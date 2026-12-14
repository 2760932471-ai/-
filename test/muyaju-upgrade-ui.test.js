import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';

test('start:muyaju restores models and shows the original task recovery action and both server browser states',async t=>{
 const {BROWSER_TEST_PLAYWRIGHT,AGENT_BROWSER_TEST_BIN}=process.env;
 if(!BROWSER_TEST_PLAYWRIGHT||!AGENT_BROWSER_TEST_BIN)return t.skip('Set BROWSER_TEST_PLAYWRIGHT and AGENT_BROWSER_TEST_BIN for upgrade UI checks');
 const {chromium}=await import(BROWSER_TEST_PLAYWRIGHT);
 const dir=await mkdtemp('/tmp/muyaju-upgrade-ui-');
 let child,browser;
 const key='MODEL_SECRET_UPGRADE_TEST',old=process.env[key];
 t.after(async()=>{
  if(old===undefined)delete process.env[key];else process.env[key]=old;
  await browser?.close();
  if(child&&child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 process.env[key]='fixture-only';
 const manager=await createWorkspaceManager(dir,{factory:(path,context)=>createPlatform(path,{...context,modelCall:async()=>({message:{content:'ok'}})})});
 const source=await manager.get('default'),workspace=await ensureMuyajuWorkspace(manager);
 const target=await manager.get(workspace.id);
 const model=await source.workforce.saveModel(null,{name:'原工作空间分析模型',model:'gpt-6.3-astra',provider:'api',secretEnv:key,endpoint:'https://models.example.com/v1/chat/completions'});
 await source.workforce.testModel(model.id);await source.pump();
 const task=await target.create({executionMode:'flow',requestId:randomUUID(),text:'分析天猫花洒消费者的真实使用反馈，判断慕雅居现有花洒有没有值得升级的方向，给出判断依据和采购需要核实的事项。'});
 for(let i=0;i<4;i++)await target.pump();
 assert.equal(target.goals()[0].flow.status,'blocked');
 await Promise.all([source.close(),target.close()]);
 child=spawn(process.execPath,['scripts/start-muyaju.mjs'],{cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:'0',DATA_DIR:dir,WORKSPACE_ACCESS:'',CODESPACES:'false',NODE_ENV:'test',
   AGENT_BROWSER_BIN:AGENT_BROWSER_TEST_BIN,AGENT_BROWSER_EXECUTABLE_PATH:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',[key]:process.env[key]}});
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 assert.equal((await (await fetch(base+'/api/health')).json()).agentBrowser,true);
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.setDefaultTimeout(7000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),workspace.id);
 await page.goto(base+'/#overview/goal/'+task.id);
 const button=page.getByRole('button',{name:'使用已连接模型重新规划',exact:true}).first();
 await button.waitFor();
 await page.setViewportSize({width:375,height:800});
 const box=await button.boundingBox();
 assert(box&&box.x>=0&&box.x+box.width<=375);
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+'/#ai-config/connectors');
 for(const card of ['[data-tmall-card]','[data-search-connection]']){
  await page.locator(card).filter({hasText:'agent-browser 已启动'}).first().waitFor();
 }
 await page.goto(base+'/#ai-config/models');
 await page.getByText('原工作空间分析模型',{exact:true}).first().waitFor();
 assert.deepEqual(errors,[]);
});
