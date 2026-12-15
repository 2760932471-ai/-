import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {agentSessions} from '../src/browser/agent-browser.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {createComputerReports} from '../src/browser/computer-reports.js';

test('real agent-browser persists a local grant through browser and helper restarts on all three report origins',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(!bin)return t.skip('Set AGENT_BROWSER_TEST_BIN');
 const root=await mkdtemp(join(tmpdir(),'report-cli-'));
 const platform=createBrowserService({computer:true});
 let agent;
 t.after(async()=>{
  await agent?.close();
  await platform.close();
  await rm(root,{recursive:true,force:true});
 });
 const {plan}=await platform.forWorkspace(join(root,'server')).exchange({action:'computerInfo'},{owner:'only'});
 const exec=promisify(execFile);
 // This option is only for runs inside a private virtual display (xvfb-run).
 const headed=process.platform==='linux'&&!!process.env.DISPLAY&&process.env.BROWSER_TEST_VIRTUAL_WINDOW==='1';
 const windows=[];
 const run=(file,args,options)=>{
  const manual=args.at(-2)==='eval'&&args.at(-1).includes('location.replace(');
  if(!manual&&args.at(-2)!=='open')return exec(file,args,options);
  windows.push({manual,native:args.includes('--headed'),direct:args.includes('--no-proxy-server')});
  const flags=args.slice(0,-2);
  const send=(...cmd)=>exec(file,[...flags,...cmd],options);
  // Chromium fulfils every provider request with a local synthetic document.
  // Login uses the same screen and input API as manual takeover.
  return send('network','route','**/*','--body','{}').then(()=>send(...args.slice(-2))).then(async result=>{
   const simulate=`(()=>{
    if(location.protocol!=='https:')return false;
    const table=()=>{document.body.innerHTML='<table><tr><th>商品名称</th><th>销量</th><th>密码</th></tr><tr><td>手持花洒</td><td>165</td><td>模拟保密字段</td></tr></table>';};
    if(document.cookie.includes('demo=granted')&&localStorage.getItem("grant")==="local-test")table();
    else{
     document.body.innerHTML='<button style="position:fixed;inset:0">请先登录</button>';
     document.querySelector('button').onclick=()=>{
      document.cookie='demo=granted; Path=/; Secure; SameSite=Lax';
      localStorage.setItem("grant","local-test");
      table();
     };
    }
    return true;
   })()`;
   for(let i=0;i<12;i++){
    const reply=await send('eval',simulate).catch(()=>null);
    if(reply&&JSON.parse(reply.stdout).data?.result===true)return result;
    await wait(100);
   }
   throw Error('Fixture did not load');
  });
 };
 const start=async()=>createComputerReports({plan,origin:'https://sample.example',root:join(root,'device'),headed,
   openSession:agentSessions({bin,run,localReports:true,executable:process.env.BROWSER_TEST_EXECUTABLE})});
 agent=await start();
 for(const {site} of plan.sites){
  const lease=randomUUID();
  const start=await agent.manual({site,lease,action:'start',entry:'landing',includeFrame:true});
  assert.equal(windows.at(-1).direct,site!=='dmp');
  const manual={site,lease,sessionId:start.sessionId};
  let frame=start.frame;
  if(!frame?.image)frame=await agent.manual({...manual,action:'frame'});
  assert(frame?.loginRequired,site+' should first require sign-in');
  const result=await agent.manual({...manual,action:'input',frameId:frame.frameId,
   input:{kind:'click',x:100,y:104},includeFrame:true});
  assert(!result.frame?.loginRequired,site);
  const {receipt}=await agent.manual({...manual,action:'finish'});
  const {savedAt}=await agent.command({op:'confirm',site,lease,receipt});
  assert(savedAt);
 }
 await agent.close();
 const localFiles=await readdir(join(root,'device'),{recursive:true});
 const jars=localFiles.filter(f=>f.endsWith('.bin'));
 assert.equal(jars.length,3);
 for(const name of jars){
  const bytes=await readFile(join(root,'device',name));
  assert(!bytes.includes('local-test')&&!bytes.includes('granted'));
 }
 assert(!(await readdir(join(root,'server'),{recursive:true})).some(name=>name.endsWith('.bin')||name.endsWith('.key')));
 agent=await start();
 for(const {site,endpoint} of plan.sites){
  const session=randomUUID(),selector='首页';
  const result=await agent.command({op:'read',session,site,selector});
  assert.equal(windows.at(-1).direct,site!=='dmp');
  assert.equal(result.condition,'ok',site+' '+result.condition);
  assert.equal(result.url,endpoint);
  assert.deepEqual(result.tables,[[['商品名称','销量'],['手持花洒','165']]]);
  await agent.command({op:'release',site,session});
 }
 assert.equal(windows.length,6);
 assert(windows.every(row=>row.native===(row.manual&&headed)));
});
