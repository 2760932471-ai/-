import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {reportEntries} from '../src/browser/report-sites.js';

test('the plugin pairs and confirms a Chrome report without starting Chromium, unless browser access was explicitly disabled',async t=>{
 const root=await mkdtemp(join(tmpdir(),'report-plugin-'));
 let child;
 async function stop(){
  if(child?.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}
 }
 t.after(async()=>{await stop();await rm(root,{recursive:true,force:true});});
 async function launch(...flags){
  child=spawn(process.execPath,['src/server.js',...flags],{
   cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
   env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:'0',DATA_DIR:root,CODESPACES:'false',NODE_ENV:'test'}
  });
  for await(const line of createInterface({input:child.stdout})){
   const port=line.match(/port (\d+)/);
   if(port)return 'http://127.0.0.1:'+port[1];
  }
  assert.fail('server failed to start');
 }
 let base=await launch();
 const health=async()=>await (await fetch(base+'/api/health')).json();
 async function ask(action,options={},expected=200){
  const response=await fetch(base+'/api/browser-sessions',{method:'POST',
   headers:{'Content-Type':'application/json','X-Workspace-Id':'default'},body:JSON.stringify({action,...options})});
  const data=await response.json();
  assert.equal(response.status,expected,action+' '+(data.error||''));
  return data;
 }
 const status=(await health()).agentBrowserStatus;
 assert.equal(status.status,'idle');
 assert.equal(status.reportExtension,true);
 const asset=await fetch(base+'/report-extension.js');
 assert.equal(asset.status,200);
 assert.match(asset.headers.get('Content-Type'),/javascript/);
 const {revision,plan}=await ask('computerInfo');
 assert.deepEqual(plan.sites.map(s=>s.site),['bi','dmp','sycm']);
 const joinRequest={device:randomUUID(),revision,key:plan.key,
  sites:['dmp','sycm'].map(site=>({site,savedAt:new Date().toISOString()}))};
 const site='dmp';
 await ask('start',{site},409);
 await ask('computerJoin',joinRequest,409);
 const {link,extension}=await ask('computerJoin',{...joinRequest,extension:true});
 assert.equal(extension,true);
 assert.equal((await ask('status')).reportExecution.connected,true);
 await ask('start',{site},409);
 for(const id of ['tmall','1688','custom-fake'])await ask('start',{site:id,link},409);
 assert.match((await ask('start',{site:'bi',link},409)).error,/授权/);
 const lease=await ask('start',{site,link,includeFrame:true});
 assert.equal(lease.computer,true);
 assert(!lease.frame);
 const {sessionId}=lease;
 for(const action of ['frame','input','login'])await ask(action,{site,sessionId},409);
 const receipt=randomUUID();
 const pending=ask('finish',{site,sessionId,receipt});
 const {command}=await ask('computerNext',{link});
 assert.equal(command.op,'confirm');
 assert.equal(command.lease,sessionId);
 assert.equal(command.receipt,receipt);
 await ask('computerReply',{link,id:command.id,result:{savedAt:new Date().toISOString()}});
 const saved=await pending;
 assert(saved.saved);
 assert.match(saved.message,/Chrome 插件/);
 // Exercise the actual task engine using only simulated Chrome responses.
 const created=await fetch(base+'/api/goals',{method:'POST',headers:{'Content-Type':'application/json','X-Workspace-Id':'default'},
  body:JSON.stringify({requestId:randomUUID(),executionMode:'flow',text:'读取达摩盘报表'})});
 assert.equal(created.status,201);
 const {id}=await created.json();
 let op;
 for(let i=0;i<12&&op!=='release';i++){
  const {command:read}=await ask('computerNext',{link});
  assert.equal(read?.site,site);
  op=read.op;
  assert(['read','scroll','release'].includes(op));
  const result=op==='release'?{ok:true}:{condition:'ok',url:reportEntries[site],
   tables:[[['商品名称','近30天销量(件)','账号'],['恒温花洒','611','hidden-account']]]};
  await ask('computerReply',{link,id:read.id,result});
 }
 assert.equal(op,'release');
 let task;
 for(let i=0;i<60;i++){
  const goals=await (await fetch(base+'/api/goals')).json();
  task=goals.find(row=>row.id===id);
  if(task?.stage==='review')break;
  await delay(100);
 }
 assert.equal(task.stage,'review');
 assert.equal(task.artifacts[0].browserObservation.siteName,'达摩盘');
 assert.match(task.artifacts[0].body,/611/);
 assert.doesNotMatch(JSON.stringify(task),/hidden-account/);
 const next=await ask('start',{site:'sycm',link});
 await ask('cancel',{site:'sycm',sessionId:next.sessionId});
 await ask('computerDisconnect',{link});
 await ask('start',{site,link},409);
 assert.equal((await health()).agentBrowser,false);
 await stop();
 base=await launch('--no-agent-browser');
 assert.equal((await health()).agentBrowserStatus.reportExtension,false);
 await ask('computerInfo',{},409);
 await ask('computerJoin',{...joinRequest,extension:true},409);
});

test('the plugin-only task runtime exposes report reads with workspace grants and never opens a server browser',async t=>{
 const root=await mkdtemp(join(tmpdir(),'report-scope-'));
 let serverOpens=0;
 const service=createBrowserService({runtimeError:()=>'probe failed',computer:{hosted:true,pollMs:400,timeoutMs:2000},
  openSession:async()=>{serverOpens++;throw Error('unexpected server browser');}});
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const ws=service.forWorkspace(join(root,'active'));
 const ask=(action,options={})=>ws.exchange({action,...options},{owner:'operator'});
 await assert.rejects(ask('start',{site:'tmall'}),/probe failed/);
 assert.equal(ws.extensionBrowser,undefined);
 const {plan,revision}=await ask('computerInfo');
 const {link,revision:paired}=await ask('computerJoin',{extension:true,device:randomUUID(),revision,key:plan.key,
  sites:[{site:'bi',savedAt:new Date().toISOString()}]});
 assert.equal(service.forWorkspace(join(root,'other')).extensionBrowser,undefined);
 const runtime=ws.extensionBrowser;
 assert.equal(runtime.tmall,undefined);
 assert.equal(runtime.supply,undefined);
 const reports=runtime.reports();
 assert.deepEqual(reports.sites().map(s=>s.id).sort(),['agent-browser-bi','agent-browser-dmp','agent-browser-sycm']);
 const sessionId=randomUUID();
 const snapshot=site=>reports.invoke('agent-browser-'+site+'-workbench_browser_snapshot',{
  entryUrl:reportEntries[site],sessionId});
 async function challenge(site){
  const goal={id:randomUUID(),version:1};
  const node={capability:'browser.investigate',id:randomUUID(),runId:randomUUID()};
  const result=await runtime.run(goal,node,()=>snapshot(site));
  assert.equal(result.browserHandoff,site);
  await runtime.abandon(goal.id);
  return result.summary;
 }
 assert.match(await challenge('dmp'),/尚未授权.*Chrome 插件/);
 const pending=snapshot('bi');
 const {command}=await ask('computerNext',{link});
 assert.equal(command.op,'read');
 assert.equal(command.site,'bi');
 await ask('computerReply',{link,id:command.id,result:{condition:'ok',url:reportEntries.bi,
  tables:[[['商品名称','销量','手机'],['手持花洒','84','13812345678']]]}});
 assert.deepEqual((await pending).structuredContent.tables,[[['商品名称','销量'],['手持花洒','84']]]);
 const released=reports.close();
 const release=await ask('computerNext',{link});
 assert.equal(release.command.op,'release');
 await ask('computerReply',{link,id:release.command.id,result:{ok:true}});
 await released;
 await ask('computerDisconnect',{link});
 assert.match(await challenge('bi'),/Chrome 插件.*连接插件/);
 await ask('computerServer',{revision:paired});
 assert.equal(ws.extensionBrowser,undefined);
 assert.deepEqual(reports.sites(),[]);
 assert.equal(serverOpens,0);
});
