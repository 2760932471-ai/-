import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {createComputerReports,computerPlan} from '../src/browser/computer-reports.js';
import {startComputerServer} from '../src/browser/computer-server.js';
import {reportEntries} from '../src/browser/report-sites.js';

async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'computer-'));
 let clock=Date.now(),serverOpens=0;
 const services=[];
 const cloud=()=>{
  const service=createBrowserService({computer:{hosted:true,pollMs:400,timeoutMs:2000},clock:()=>clock,
   openSession:async()=>{serverOpens++;throw Error('unexpected server browser');}});
  services.push(service);
  return service;
 };
 const main=cloud();
 const ws=main.forWorkspace(join(root,'space'));
 const owner={owner:'current',getGoal:()=>undefined};
 const ask=(action,args={},scope=ws)=>scope.exchange({action,...args},owner);
 const localVisits=[];
 const opts={root:join(root,'desktop'),origin:'https://desk.example.org',clock:()=>clock,headed:true,
  openSession:async(site,{directory,preset,headed})=>{
   const item={site,directory,url:preset.endpoint,headed:!!headed};
   localVisits.push(item);
   return {async open(url){item.opened=url;},async interactive(action){item.entry=action;},
    async input(){},async frame(){return {host:new URL(preset.endpoint).host,image:'browser private page',width:500,height:500,documentId:1};},
    async blocked(){return false;},
    async save(){await writeFile(join(directory,site+'.bin'),'mock saved state');},
    async evaluate(){
     return {tables:[[['商品名称','销量','手机'],['手持花洒','84','13812345678']]],url:preset.endpoint};
    },
    async scroll(value){item.scroll=value;},async close(){item.closed=true;}};
  }};
 const start=async(plan,overrides={})=>{
  const local=await createComputerReports({...opts,plan,...overrides});
  services.push(local);
  return local;
 };
 t.after(async()=>{
  for(const service of services)await service.close();
  await rm(root,{force:true,recursive:true});
 });
 return {root,main,ws,owner,cloud,start,ask,opts,localVisits,server:()=>serverOpens,advance:n=>clock+=n};
}

test('a hosted BI read and a stale login client cannot start the cloud browser without a grant or an explicit choice',async t=>{
 const {ask,server,ws}=await fixture(t);
 const site='bi';
 await assert.rejects(ask('start',{site}),/选择边界 BI 的登录位置/);
 const reports=ws.reports();
 const result=await reports.invoke('agent-browser-bi-workbench_browser_snapshot',
  {sessionId:randomUUID(),entryUrl:reportEntries.bi},{reportGoal:'竞店上新'});
 assert.match(result.structuredContent.blocked,/登录或验证/);
 assert.equal(server(),0);
 await reports.close();
});

test('the paired computer alone handles login and approved table reads and keeps inputs, sessions and other columns off the cloud',async t=>{
 const {ws,root,ask,server,start,localVisits,owner,main,cloud}=await fixture(t);
 const info=await ask('computerInfo');
 const agent=await start(info.plan);
 const initial=await agent.status();
 const {link}=await ask('computerJoin',{...initial,revision:info.revision});
 const calls=[],reports=ws.reports();
 let waiting=true;
 const loop=(async()=>{
  while(waiting){
   const {command,ended}=await ask('computerNext',{link});
   if(ended)break;
   if(!command)continue;
   const result=await agent.command(command);
   calls.push({command,result});
   await ask('computerReply',{link,id:command.id,result});
  }
 })();
 loop.catch(()=>{});
 const site='bi';
 assert((await ask('status')).reportExecution.connected);
 const other=main.forWorkspace(join(root,'elsewhere'));
 assert.equal((await ask('status',{},other)).reportExecution.mode,'server');
 await assert.rejects(ask('computerNext',{link},other));
 await assert.rejects(ws.exchange({action:'computerNext',link},{owner:'another'}));
 await assert.rejects(ask('start',{site}),/连接/);
 const {sessionId:lease,computer}=await ask('start',{site,link,includeFrame:true});
 assert(computer);
 await assert.rejects(ask('frame',{site,sessionId:lease}),/本机/);
 const direct=await agent.manual({action:'start',site,lease,includeFrame:true});
 assert(direct.frame.image);
 const manual={site,lease,sessionId:direct.sessionId};
 await agent.manual({...manual,action:'input',frameId:direct.frame.frameId,input:{kind:'text',text:'example private text'}});
 await assert.rejects(ask('finish',{site,sessionId:lease}),/本机/);
 const {receipt}=await agent.manual({...manual,action:'finish'});
 const saved=await ask('finish',{site,sessionId:lease,receipt});
 assert.equal(saved.saved,true);
 assert((await ask('status')).sites.find(row=>row.site===site).savedAt);
 const prefix='agent-browser-'+site+'-workbench_browser_';
 const id=randomUUID();
 const snap=await reports.invoke(prefix+'snapshot',{sessionId:id,entryUrl:reportEntries.bi},{reportGoal:'竞店上新 机密文本'});
 assert.deepEqual(snap.structuredContent.tables,[[['商品名称','销量'],['手持花洒','84']]]);
 const scroll=await reports.invoke(prefix+'action',{sessionId:id,snapshotId:snap.structuredContent.snapshotId,
  commandId:randomUUID(),action:'scroll',value:'down'});
 assert.equal(scroll.structuredContent.url,reportEntries.bi);
 await reports.invoke(prefix+'release',{sessionId:id});
 assert.equal(server(),0);
 assert.equal(localVisits[0].headed,true);
 assert(!localVisits[1].headed);
 assert.equal(localVisits[1].opened,reportEntries.bi);
 assert.equal(localVisits[1].scroll,'down');
 assert(localVisits[1].closed);
 assert.doesNotMatch(JSON.stringify(calls),/browser private page|private text|13812345678|机密文本|灌入|javascript|cookies|eval/i);
 const detail=(await ask('status')).sites.find(row=>row.site==='bi');
 const bin=join(localVisits[0].directory,'bi.bin');
 assert.equal(String(await readFile(bin)),'mock saved state');
 await ask('editSite',{site,configRevision:detail.configRevision,name:detail.name,endpoint:'https://store.ecbis.cn/selected',loginUrl:'https://store.ecbis.cn/signin'});
 await assert.rejects(readFile(bin),{code:'ENOENT'});
 assert(!(await ask('status')).sites.find(row=>row.site===site).savedAt);
 waiting=false;
 await ask('computerDisconnect',{link});await loop;
 const again=cloud().forWorkspace(join(root,'space'));
 const status=await ask('status',{},again);
 assert.equal(status.reportExecution.mode,'computer');
 assert(!status.reportExecution.connected);
 await assert.rejects(ask('start',{site},again),/本机/);
 assert.equal(server(),0);
 await ask('computerServer',{revision:status.reportExecution.revision},again);
 assert.equal((await ask('status',{},again)).reportExecution.mode,'server');
});

test('a lost tab, an old lease, deleted sites and other workspaces do not inherit desktop authority',async t=>{
 const {ask,server,start,advance,ws,root,main}=await fixture(t);
 const {plan,revision}=await ask('computerInfo');
 const agent=await start(plan);
 const info=await agent.status();
 const {link}=await ask('computerJoin',{...info,revision});
 const site='dmp';
 const {sessionId:lease}=await ask('start',{site,link});
 const {sessionId}=await agent.manual({action:'start',site,lease,includeFrame:true});
 const {receipt}=await agent.manual({action:'finish',site,lease,sessionId});
 await assert.rejects(agent.command({op:'confirm',site:'sycm',receipt,lease}));
 await assert.rejects(agent.command({op:'confirm',site,receipt,lease:randomUUID()}));
 assert((await agent.command({op:'confirm',site,receipt,lease})).savedAt);
 await assert.rejects(agent.command({op:'confirm',site,receipt,lease}));
 await ask('cancel',{site,sessionId:lease});
 await agent.close();
 const reload=await start(plan);
 assert((await reload.status()).sites.find(r=>r.site===site).savedAt);
 await reload.close();
 const other=await start(plan,{origin:'https://other.example.com'});
 assert(!(await other.status()).sites.some(s=>s.savedAt));
 const next=main.forWorkspace(join(root,'new'));
 const different=await start((await ask('computerInfo',{},next)).plan);
 assert(!(await different.status()).sites.some(s=>s.savedAt));
 const secrets=JSON.stringify(await ask('status'));
 assert(!secrets.includes(link));
 advance(31000);
 await assert.rejects(ask('computerNext',{link}),/本机/);
 const status=await ask('status');
 assert(!status.reportExecution.connected);
 const prefix='agent-browser-'+site+'-workbench_browser_';
 const result=await ws.reports().invoke(prefix+'snapshot',{sessionId:randomUUID(),entryUrl:reportEntries.dmp});
 assert(result.structuredContent.blocked);
 assert.equal(server(),0);
 await ask('removeSite',{site,configRevision:1});
 const changed=await ask('computerInfo');
 await assert.rejects(ask('computerJoin',{...info,revision:changed.revision}));
 const updated=await start(changed.plan);
 await assert.rejects(updated.manual({site,action:'start',lease:randomUUID()}));
 await assert.rejects(updated.command({site:'sycm',op:'eval',script:'1'}));
 await assert.rejects(updated.command({site:'sycm',op:'read',selector:'未知任务',session:randomUUID()}));
 assert.throws(()=>computerPlan({...plan,sites:[{...plan.sites[0],endpoint:'http://localhost:123/'}]}));
});

test('local HTTP endpoint enforces loopback, paired origin, one-use code, expiry, and has no URL or script execution API',async t=>{
 const {opts,ask,advance}=await fixture(t);
 const {plan}=await ask('computerInfo');
 let code;
 const server=await startComputerServer({...opts,onCode:v=>{code=v;},port:0});
 t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.port;
 const post=(path,msg={},headers={})=>fetch(base+'/v1/'+path,{method:'POST',headers:{origin:opts.origin,'content-type':'application/json','x-report-client':'1',...headers},body:JSON.stringify(msg)});
 assert.equal((await fetch(base+'/v1/status')).status,403);
 assert.equal((await post('pair',{code,plan},{origin:'null'})).status,403);
 assert.equal((await post('pair',{code,plan},{origin:'http://not-secure.example.org'})).status,403);
 assert.equal((await post('pair',{code,plan},{'x-forwarded-host':'somewhere.xyz'})).status,403);
 assert.equal((await post('pair',{code:'wrong',plan})).status,401);
 const first=code;
 const pair=await post('pair',{code,plan});
 assert(pair.ok);
 const {key,info}=await pair.json();
 assert.notEqual(first,code);
 assert.equal(info.key,plan.key);
 assert.equal((await post('pair',{code:first,plan})).status,401);
 const headers={'x-report-key':key,'x-report-space':plan.id};
 assert((await post('status',{},headers)).ok);
 assert.equal((await post('status',{},{...headers,origin:'https://other.example.org'})).status,401);
 assert.equal((await post('status',{},{...headers,'x-report-space':randomUUID()})).status,401);
 assert.equal((await post('command',{op:'eval',site:'bi',expression:'1+1'},headers)).status,409);
 assert.equal((await post('manual',{action:'addSite',site:'bi',lease:randomUUID()},headers)).status,409);
 advance(31*60*1000);
 assert.equal((await post('status',{},headers)).status,401);
});

test('disconnect releases a pending login, and a late response after release cannot override the next read',async t=>{
 const {ask,start,opts}=await fixture(t);
 const config=await ask('computerInfo');
 const stalled=Promise.withResolvers(),began=Promise.withResolvers();
 let pause=true;
 const agent=await start(config.plan,{openSession:async(...args)=>{
  const driver=await opts.openSession(...args);
  const evaluate=driver.evaluate;
  driver.evaluate=async()=>{
   if(pause){
    pause=false;began.resolve();await stalled.promise;
   }
   return evaluate();
  };
  return driver;
 }});
 const site='sycm';
 const initial=await ask('computerJoin',{...await agent.status(),revision:config.revision});
 const abandoned=await ask('start',{site,link:initial.link});
 await ask('computerDisconnect',{link:initial.link});
 const rejoined=await ask('computerJoin',{...await agent.status(),revision:initial.revision});
 await assert.rejects(ask('finish',{site,sessionId:abandoned.sessionId,receipt:randomUUID()}));
 await assert.rejects(ask('computerNext',{link:initial.link}));
 const lease=randomUUID();
 const {sessionId}=await agent.manual({action:'start',site,lease,includeFrame:true});
 await agent.manual({action:'finish',site,lease,sessionId});
 const old={op:'read',selector:'首页',session:randomUUID(),site};
 const late=agent.command(old);
 await began.promise;
 await agent.command({op:'release',site,session:old.session});
 const current={...old,session:randomUUID()};
 const valid=await agent.command(current);
 assert.equal(valid.condition,'ok');
 stalled.resolve();
 assert.equal((await late).condition,'unavailable');
 assert.equal((await agent.command({...current,op:'scroll',scroll:'down'})).condition,'ok');
 await agent.command({...current,op:'release'});
 await ask('computerDisconnect',{link:rejoined.link});
});

test('if the computer cannot open a new window, login remains in the same local store with an embedded view',async t=>{
 const {start,ask,opts}=await fixture(t);
 const {plan}=await ask('computerInfo');
 const attempts=[];
 const helper=await start(plan,{openSession:async (site,options)=>{
  attempts.push({directory:options.directory,headed:!!options.headed});
  if(options.headed)return {async interactive(){throw Error('No display');},async close(){}};
  return opts.openSession(site,options);
 }});
 const site='dmp',lease=randomUUID();
 const login=await helper.manual({action:'start',site,lease,includeFrame:true});
 assert(login.embedded);
 assert(login.frame.image);
 assert.deepEqual(attempts.map(step=>step.headed),[true,false]);
 assert.equal(attempts[0].directory,attempts[1].directory);
 await helper.manual({action:'cancel',site,lease,sessionId:login.sessionId});
});
