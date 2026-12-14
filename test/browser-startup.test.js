import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {browserStartup} from '../src/browser/startup.js';
import {startAgentBrowser} from '../src/browser/agent-browser.js';

const log={info(){},warn(){}};
test('startup serializes button clicks, switches to portable Chromium once, preserves the live workspace',async()=>{
 const events=[];
 const ctl=browserStartup({log,portableFallback:true,
  async provision({portable,onProgress}){events.push(portable);onProgress('测试中');return {portable};},
  probe:async({portable})=>portable?{}:null,
  createService:()=>({forWorkspace:path=>'active-'+path}),remember:async portable=>events.push('saved-'+portable)
 });
 assert.equal(ctl.forWorkspace('a'),undefined);
 const pending=ctl.start();
 assert.equal(ctl.start(),pending);
 assert.deepEqual(ctl.status,{status:'starting',message:'测试中'});
 assert.equal((await pending).status,'ready');
 await ctl.start();
 assert.deepEqual(events,[false,true,'saved-true']);
 assert.equal(ctl.forWorkspace('a'),'active-a');
});

test('installation is explicit, failed probes do not leak command output, disabled cannot be overridden',async()=>{
 let tries=0;
 const options={log,portableFallback:true,
  provision:async({install})=>{
   assert.equal(install,false);
   if(++tries===1)throw Error('private.com/?token=secret');
   return {run:async()=>{throw Object.assign(Error('private.com'),{stderr:'private.com permission denied'});}};
  },probe:startAgentBrowser};
 const off=browserStartup({...options,disabled:true});
 assert.equal((await off.start()).status,'disabled');
 assert.equal(tries,0);
 const ctl=browserStartup(options);
 for(let i=0;i<2;i++){
  const result=await ctl.start({install:false});
  assert.equal(result.status,'failed');
  assert(!/private|secret/.test(result.message));
 }
 assert.match(ctl.status.message,/权限/);
 assert.equal(tries,2);
});

test('an existing workspace starts the actual CLI through authenticated workbench controls and restores on restart',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(!bin)return t.skip('Set AGENT_BROWSER_TEST_BIN to test the live CLI');
 const dir=await mkdtemp('/tmp/workbench-startup-');
 let child;
 const stop=async()=>{
  if(child?.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}
 };
 t.after(async()=>{await stop();await rm(dir,{recursive:true,force:true});});
 const launch=async flags=>{
  child=spawn(process.execPath,['src/server.js',...flags],{cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
   env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:'0',DATA_DIR:dir,WORKSPACE_ACCESS:'',CODESPACES:'false',NODE_ENV:'test',
    AGENT_BROWSER_BIN:bin,AGENT_BROWSER_EXECUTABLE_PATH:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium'}});
  for await(const line of createInterface({input:child.stdout})){
   const port=line.match(/port (\d+)/);
   if(port)return 'http://127.0.0.1:'+port[1];
  }
  assert.fail('server failed to start');
 };
 let base=await launch([]);
 const health=async()=>await (await fetch(base+'/api/health')).json();
 const post=(body,headers={})=>fetch(base+'/api/browser-sessions',{method:'POST',
  headers:{'Content-Type':'application/json','X-Workspace-Id':'default',...headers},body:JSON.stringify(body)});
 assert.equal((await health()).agentBrowserStatus.status,'idle');
 assert.equal((await health()).agentBrowserStatus.siteManagement,true);
 assert.equal((await post({action:'start',site:'tmall'})).status,409);
 assert.equal((await post({action:'frame',site:'tmall'})).status,409);
 assert.equal((await post({action:'status'})).status,200);
 assert.equal((await health()).agentBrowser,false);
 assert.equal((await post({action:'boot'},{Origin:'https://other.example'})).status,403);
 assert.equal((await post({action:'boot',bin:'bad'})).status,400);
 assert.equal((await post({action:'boot'},{'X-Workspace-Id':'invalid'})).status,404);
 assert.equal((await post({action:'boot'})).status,202);
 const end=Date.now()+25000;
 while((await health()).agentBrowserStatus.status==='starting'&&Date.now()<end)await delay(100);
 assert.equal((await health()).agentBrowser,true);
 const state=await (await post({action:'status'})).json();
 assert.deepEqual(state.sites.map(s=>s.site).sort(),['1688','bi','dmp','sycm','tmall']);
 assert.equal((await readFile(dir+'/.agent-browser-enabled','utf8')).trim(),'enabled');
 await stop();
 base=await launch([]);
 assert.equal((await health()).agentBrowserStatus.status,'ready');
 await stop();
 base=await launch(['--no-agent-browser']);
 assert.equal((await health()).agentBrowserStatus.status,'disabled');
 assert.equal((await post({action:'status'})).status,409);
 assert.equal((await post({action:'boot'})).status,409);
});
