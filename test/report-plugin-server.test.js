import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportLink} from '../src/browser/report-link.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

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
 const denied=await ask('start',{site:'bi',link},409);
 assert.match(denied.error,/授权/);
 assert.equal(denied.browserHandoffIssue,'grant');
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
 assert.equal((await ask('finish',{site,sessionId,receipt},409)).browserHandoffIssue,'lease');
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
 assert.equal((await ask('start',{site,link},409)).browserHandoffIssue,'disconnected');
 assert.equal((await health()).agentBrowser,false);
 const info=await ask('computerInfo');
 const fresh=await ask('computerJoin',{...joinRequest,extension:true,revision:info.revision});
 const poll=ask('computerNext',{link:fresh.link});
 await delay(120);
 await stop();
 assert.equal((await poll).ended,true,'restarting the server must release a pending plugin poll');
 base=await launch('--no-agent-browser');
 assert.equal((await health()).agentBrowserStatus.reportExtension,false);
 await ask('computerInfo',{},409);
 await ask('computerJoin',{...joinRequest,extension:true},409);
});

async function pluginCheck(t){
 const root=await mkdtemp(join(tmpdir(),'report-check-'));
 let now=Date.now();
 const service=createBrowserService({computer:{pollMs:10,timeoutMs:1000},clock:()=>now,runtimeError:()=>'server browser unavailable'});
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const ws=service.forWorkspace(root),site='sycm',savedAt=new Date(now).toISOString();
 const ask=(action,params={},owner='operator')=>ws.exchange({action,...params},{owner});
 const {plan,revision}=await ask('computerInfo');
 const {link}=await ask('computerJoin',{device:randomUUID(),key:plan.key,revision,extension:true,
  sites:[{site,supervised:true,monitored:true,savedAt}]});
 const start={site,link,includeFrame:true,requestId:randomUUID()};
 const finish=sessionId=>({site,link,sessionId,receipt:randomUUID(),requestId:randomUUID()});
 async function reply(op,result){
  const {command}=await ask('computerNext',{link});
  assert.equal(command?.op,op);
  await ask('computerReply',{link,id:command.id,result});
  return command;
 }
 async function idle(ms=0){
  now+=ms;
  // Keep the test alive while waiting for the unref'd long-poll timer.
  const [poll]=await Promise.all([ask('computerNext',{link}),delay(15)]);
  assert.deepEqual(poll,{},'the retry must not issue a second Chrome command');
 }
 return {ws,ask,site,link,start,finish,savedAt,reply,idle};
}

test('a lost check-site response reuses its private lease and confirms one Chrome receipt exactly once',async t=>{
 const {ask,link,start,finish,savedAt,reply,idle}=await pluginCheck(t);
 assert.equal((await ask('status')).reportExecution.checkRetry,true);
 const lease=await ask('start',start);
 await idle(1000);
 const retry=await ask('start',start);
 assert.equal(retry.sessionId,lease.sessionId);
 assert.equal(retry.expiresAt,lease.expiresAt);
 assert.ok(retry.ttlMs<=lease.ttlMs-1000);
 await assert.rejects(ask('start',{...start,requestId:randomUUID()}),{code:'BROWSER_BUSY'});
 await assert.rejects(ask('start',start,'other'));
 await assert.rejects(ask('start',{...start,link:randomUUID()}));
 const request=finish(lease.sessionId);
 const pending=Promise.all([ask('finish',request),ask('finish',request)]);
 const command=await reply('confirm',{savedAt});
 assert.equal(command.receipt,request.receipt);
 const [first,second]=await pending;
 assert.equal(first.saved,true);
 assert.equal(first.resumed,false);
 assert.deepEqual(second,first);
 // A fresh request ID, different session or crossed receipt cannot borrow success.
 for(const key of ['requestId','receipt','sessionId','link'])
  await assert.rejects(ask('finish',{...request,[key]:randomUUID()}));
 await assert.rejects(ask('finish',request,'other'));
 for(let i=0;i<4;i++)await idle(20000);
 assert.deepEqual(await ask('finish',request),first);
 await idle(11000);
 await assert.rejects(ask('finish',request));
 await idle();
});

for(const reason of ['disconnect','revoke','login'])test('a saved check-site result expires on '+reason,async t=>{
 const {ws,ask,link,site,start,finish,savedAt,reply}=await pluginCheck(t);
 const request=finish((await ask('start',start)).sessionId);
 const pending=ask('finish',request);
 await reply('confirm',{savedAt});
 assert.equal((await pending).saved,true);
 if(reason==='disconnect')await ask('computerDisconnect',{link});
 if(reason==='revoke'){
  const clearing=ask('clear',{site,configRevision:1});
  await reply('configure',{sites:[]});
  await clearing;
 }
 if(reason==='login'){
  const reports=ws.reports();
  const snapshot=reports.invoke('agent-browser-sycm-workbench_browser_snapshot',
   {entryUrl:reportEntries.sycm,sessionId:randomUUID()},{supervised:true,reportGoal:'市场排行'});
  await reply('observe',{condition:'login'});
  await reply('release',{ok:true});
  assert.equal((await snapshot).reportIssue,'login');
  assert.equal((await ask('status')).sites.find(s=>s.site===site).state,'empty');
 }
 await assert.rejects(ask('finish',request));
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

test('a guided DMP handoff preserves the exact Chrome problem through the task viewer and permits a fresh confirmation',async t=>{
 const root=await mkdtemp(join(tmpdir(),'report-handoff-'));
 const service=createBrowserService({computer:{pollMs:400,timeoutMs:1500}});
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const ws=service.forWorkspace(root);
 const site='dmp',device=randomUUID();
 const node={id:randomUUID(),runId:randomUUID(),capability:'browser.investigate'};
 const goal={id:randomUUID(),version:1,mode:'flow',flow:{nodes:[node],calls:1,policy:{maxCalls:24}}};
 const resumes=[];
 const ask=(action,params={})=>ws.exchange({action,...params},{
  owner:'operator',getGoal:()=>goal,resume:async(site,target)=>resumes.push({site,target})
 });
 const run=()=>ws.run(goal,node,()=>runBrowserAgent({goal:'在达摩盘查花洒新品',browserSiteId:'agent-browser-dmp'},
  {...ws.reports(),model:{},modelCall:async()=>assert.fail('An error cannot be used as an observation')}));
 const connect=async()=>{
  const {plan,revision}=await ask('computerInfo');
  return (await ask('computerJoin',{device,key:plan.key,revision,extension:true,
   sites:[{site,supervised:true,savedAt:new Date().toISOString()}]})).link;
 };
 let link=await connect();
 for(const [condition,pattern] of [
  ['pluginPermission',/插件缺少访问权限/],['workspace',/工作台标签页/],['grant',/尚未授权/],
  ['unapproved',/路径/],['busy',/其他请求/],['popup',/弹窗/],['permission',/当前账号/],['timeout',/超时/],
  ['unexpected-private-data',/暂时无法读取/],['login',/登录或验证/]
 ]){
  const pending=run();
  const {command}=await ask('computerNext',{link});
  assert.equal(command.op,'observe');
  await ask('computerReply',{link,id:command.id,result:{condition,message:'unexpected-private-data'}});
  const result=await pending;
  assert.equal(result.browserHandoff,site);
  assert.equal(result.browserHandoffIssue,condition.startsWith('unexpected')?'unavailable':condition);
  assert.match(result.summary,pattern);
  assert.deepEqual(result.artifacts,[]);
  const row=(await ask('status')).sites.find(row=>row.site===site);
  assert.equal(row.browserHandoffIssue,result.browserHandoffIssue);
  assert.match(row.reason,pattern);
  assert.doesNotMatch(JSON.stringify([row,result]),/unexpected-private-data/);
  if(condition==='login'){
   // A stale tab probing for a reconnect must not clear this user's handoff.
   const {plan,revision}=await ask('computerInfo');
   await assert.rejects(ask('computerJoin',{extension:true,resume:true,device,revision,key:plan.key,sites:[]}),/其他标签页/);
   const held=(await ask('status')).sites.find(row=>row.site===site);
   assert.equal(held.state,'waiting');
   assert.equal(held.goalId,goal.id);
  }
  await ask('computerDisconnect',{link});
  link=await connect();
 }

 // A Workbench tab can go away while Chrome is delivering the first page.
 // The interrupted run must be resumable with a new link, never replayed.
 const interrupted=run();
 const {command}=await ask('computerNext',{link});
 await ask('computerDisconnect',{link});
 const blocked=await interrupted;
 assert.equal(blocked.browserHandoffIssue,'disconnected');
 assert.match(blocked.summary,/连接已断开/);
 assert.equal(blocked.browserHandoff,site);
 Object.assign(node,blocked);
 await assert.rejects(ask('computerReply',{link,id:command.id,result:{condition:'ok'}}),
  {browserHandoffIssue:'disconnected'});
 link=await connect();
 const target={goalId:goal.id,version:goal.version,nodeId:node.id,runId:node.runId};
 const {sessionId}=await ask('start',{site,link,...target});
 async function confirm(result){
  const pending=ask('finish',{site,sessionId,receipt:randomUUID()});
  const {command}=await ask('computerNext',{link});
  assert.equal(command.op,'confirm');
  assert.equal(command.lease,sessionId);
  await ask('computerReply',{link,id:command.id,result});
  return pending;
 }
 await assert.rejects(confirm({failed:true,condition:'lease'}),{status:409,browserHandoffIssue:'lease'});
 await assert.rejects(confirm({failed:true,condition:'unexpected-private-data'}),{browserHandoffIssue:'unavailable'});
 assert.deepEqual(resumes,[]);
 assert.equal((await confirm({savedAt:new Date().toISOString()})).resumed,true);
 assert.deepEqual(resumes,[{site,target}]);
});

test('原弹窗交还保留取证授权版本，另开页面或重新登录后更新版本',async t=>{
 const root=await mkdtemp(join(tmpdir(),'same-page-handoff-'));
 const service=createBrowserService({computer:{pollMs:500,timeoutMs:2000}});
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const ws=service.forWorkspace(root),site='sycm';
 const node={id:randomUUID(),capability:'browser.investigate'};
 const goal={id:randomUUID(),version:1,mode:'flow',flow:{nodes:[node],calls:1,policy:{maxCalls:24}}};
 const resumed=[];
 const ask=(action,params={})=>ws.exchange({action,...params},{
  owner:'operator',getGoal:()=>goal,resume:async(site,target)=>resumed.push({site,target})
 });
 const {plan,revision}=await ask('computerInfo');
 const {link}=await ask('computerJoin',{device:randomUUID(),key:plan.key,revision,extension:true,
  sites:[{site,supervised:true,monitored:true,savedAt:new Date().toISOString()}]});
 const current=()=>ws.reports().sites().find(r=>r.id==='agent-browser-sycm').revision;
 const reply=async(op,result)=>{
  const {command}=await ask('computerNext',{link});
  assert.equal(command.op,op);
  await ask('computerReply',{link,id:command.id,result});
 };
 for(const [condition,samePopup,retain] of [['popup',true,true],['popup',false,false],['login',true,false]]){
  const before=current();
  Object.assign(node,{runId:randomUUID(),status:'running'});
  const run=ws.run(goal,node,()=>runBrowserAgent({goal:'在生意参谋核对花洒商品交易榜',browserSiteId:'agent-browser-sycm'},
   {...ws.reports(),model:{},modelCall:async()=>assert.fail('不得分析被遮挡的表格')}));
  await reply('observe',{condition});
  Object.assign(node,await run);
  assert.equal(node.browserHandoffIssue,condition);
  const target={goalId:goal.id,version:goal.version,nodeId:node.id,runId:node.runId};
  assert.equal(ws.canRetryPopup(site,target),condition==='popup');
  assert.equal(ws.canRetryPopup(site,{...target,runId:randomUUID()}),false);
  const {sessionId}=await ask('start',{site,link,...target});
  assert.equal(ws.canRetryPopup(site,target),false);
  const finish=ask('finish',{site,sessionId,receipt:randomUUID()});
  await reply('confirm',{savedAt:new Date().toISOString(),samePopup});
  assert.equal((await finish).resumed,true);
  assert.deepEqual(resumed.at(-1),{site,target});
  assert.equal(current()===before,retain,condition+' / '+samePopup);
 }
});

test('Chrome can resume after reload and restart, but cannot displace another tab or undo a deliberate disconnect',async t=>{
 const base=await mkdtemp(join(tmpdir(),'report-rejoin-'));
 t.after(()=>rm(base,{recursive:true,force:true}));
 const config=join(base,'report-location.json');
 const profiles=()=>[{site:'bi',endpoint:reportEntries.bi}];
 const open=()=>reportLink({base,profiles});
 let server=open();
 const ask=(action,params={},owner='operator')=>server.exchange({action,...params},owner);
 const {plan,revision}=await ask('computerInfo');
 const grant={extension:true,key:plan.key,device:randomUUID(),approval:randomUUID(),
  sites:[{site:'bi',supervised:true,savedAt:new Date().toISOString()}]};
 const first=await ask('computerJoin',{...grant,revision});
 const resume={...grant,resume:true,revision:first.revision};
 assert.equal(server.state().reconnectable,false);
 const persisted=await readFile(config,'utf8');
 assert.ok(!persisted.includes(grant.approval)&&!persisted.includes(first.link));
 assert.match(JSON.parse(persisted).approvalHash,/^[a-f0-9]{64}$/);
 assert.ok(!JSON.stringify(await ask('computerInfo')).includes('approval'));
 await assert.rejects(ask('computerJoin',resume),/其他标签页/);
 await assert.rejects(ask('computerJoin',{...resume,link:first.link},'someone-else'),/另一位操作人/);
 const own=await ask('computerJoin',{...resume,link:first.link});
 assert.notEqual(own.link,first.link);
 await assert.rejects(ask('computerDisconnect',{link:first.link}));
 const unloaded=await ask('computerDisconnect',{link:own.link,unloading:true});
 assert.equal(unloaded.reconnectable,true);
 for(const stale of [
  {device:randomUUID()},{key:'another-workspace'},{revision},{extension:false},
  {approval:undefined},{approval:randomUUID()},{approval:'invalid'}
 ])await assert.rejects(ask('computerJoin',{...resume,...stale}));
 const second=await ask('computerJoin',resume);
 assert.equal(second.revision,first.revision);
 server.close();
 server=open();
 assert.equal(server.state().reconnectable,true);
 const restarted=await ask('computerJoin',resume);
 assert.equal(restarted.revision,first.revision);
 await ask('computerDisconnect',{link:restarted.link});
 server=open();
 assert.equal(server.state().reconnectable,false);
 await assert.rejects(ask('computerJoin',resume),/手动断开/);
 const renewed=await ask('computerJoin',{...resume,approval:randomUUID(),resume:false});
 await ask('computerDisconnect',{link:renewed.link,unloading:true});
 assert.equal(server.state().reconnectable,true);
 await assert.rejects(ask('computerJoin',resume),/授权已更改/);
 const moved=await ask('computerServer',{revision:renewed.revision});
 assert.equal(moved.extension,undefined);
 assert.equal(JSON.parse(await readFile(config,'utf8')).approvalHash,undefined);
});

test('legacy Chrome pairing pins its first approval, and an expired interaction is never replayed on resume',async t=>{
 const base=await mkdtemp(join(tmpdir(),'report-poll-expiry-'));
 t.after(()=>rm(base,{recursive:true,force:true}));
 let now=Date.now();
 const site='sycm',device=randomUUID(),approval=randomUUID(),revision=2;
 await writeFile(join(base,'report-location.json'),JSON.stringify({id:randomUUID(),epochs:{},mode:'computer',extension:true,device,revision}));
 const server=reportLink({base,clock:()=>now,profiles:()=>[{site,endpoint:reportEntries[site]}]});
 const ask=(action,params={})=>server.exchange({action,...params},'operator');
 const {plan,reconnectable}=await ask('computerInfo');
 assert.equal(reconnectable,true);
 const resume={extension:true,resume:true,key:plan.key,revision,device,
  sites:[{site,supervised:true,savedAt:new Date().toISOString()}]};
 const legacy=await ask('computerJoin',resume);
 await ask('computerDisconnect',{link:legacy.link,unloading:true});
 const {link}=await ask('computerJoin',{...resume,approval});
 async function observe(link,driver){
  const pending=driver.localSnapshot({supervised:true});
  const {command}=await ask('computerNext',{link});
  assert.equal(command.op,'observe');
  await ask('computerReply',{link,id:command.id,result:{condition:'ok'}});
  await pending;
  return command.session;
 }
 const old=server.driver(site);
 const previous=await observe(link,old);
 const click=old.localSnapshot({supervised:true,ref:randomUUID()});
 const {command}=await ask('computerNext',{link});
 assert.equal(command.op,'interact');
 now+=31000;
 assert.equal(server.state().reconnectable,true);
 await assert.rejects(click,{browserHandoffIssue:'disconnected'});
 await assert.rejects(ask('computerJoin',resume),/授权已更改/);
 const fresh=await ask('computerJoin',{...resume,approval});
 await assert.rejects(ask('computerReply',{link,id:command.id,result:{condition:'ok'}}));
 await assert.rejects(old.localSnapshot({supervised:true}),{browserHandoffIssue:'disconnected'});
 assert.notEqual(await observe(fresh.link,server.driver(site)),previous);
 server.close();
});

test('lost menu observations issue a new read on the same link, never the spent handle or a second click',async t=>{
 const root=await mkdtemp(join(tmpdir(),'report-reobserve-'));
 const service=createBrowserService({computer:{pollMs:300,timeoutMs:1800}});
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const ws=service.forWorkspace(root);
 const site='dmp';
 const ask=(action,params={})=>ws.exchange({action,...params},{owner:'operator'});
 const {plan,revision}=await ask('computerInfo');
 const {link}=await ask('computerJoin',{device:randomUUID(),key:plan.key,revision,extension:true,
  sites:[{site,supervised:true,monitored:true,savedAt:new Date().toISOString()}]});
 const reports=ws.reports();
 const send=async(op,result)=>{
  const {command}=await ask('computerNext',{link});
  assert.equal(command.op,op);
  await ask('computerReply',{link,id:command.id,result});
  return command;
 };
 for(const issue of ['changed','loading']){
  const sessionId=randomUUID(),ref=randomUUID();
  const start=reports.invoke('agent-browser-dmp-workbench_browser_snapshot',{entryUrl:reportEntries.dmp,sessionId},
   {supervised:true,reportGoal:'市场排行'});
  const init=await send('observe',{condition:'ok',url:reportEntries.dmp,controls:[{ref,label:'市场'}]});
  const {snapshotId}= (await start).structuredContent;
  let checks=0;
  const invoke=ref=>reports.invoke('agent-browser-dmp-workbench_browser_action',
   {sessionId,snapshotId,commandId:randomUUID(),action:'click',ref},{beforeObserve:()=>checks++});
  const pending=invoke(ref);
  const click=await send('interact',{condition:issue});
  assert.equal(click.ref,ref);
  const fresh=await send('observe',{condition:'ok',url:reportEntries.dmp,controls:[{ref:randomUUID(),label:'市场排行'}]});
  const updated=await pending;
  assert.equal(checks,1);
  assert.equal(updated.reportRecovery,issue);
  assert.notEqual(updated.structuredContent.snapshotId,snapshotId);
  assert.notEqual(click.id,fresh.id);
  assert.equal(fresh.session,init.session);
  assert.equal(fresh.selector,init.selector);
  assert.equal(fresh.ref,undefined);
  assert.equal(fresh.scroll,undefined);
  assert.equal(JSON.stringify(fresh).includes(ref),false);
  await assert.rejects(invoke(ref),/最新报表快照/);
  const close=reports.close();
  await send('release',{ok:true});
  await close;
 }
});
