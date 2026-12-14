import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {agentSessions} from '../src/browser/agent-browser.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';

async function sandbox(t,openSession){
 const dir=await mkdtemp('/tmp/browser-fast-');
 const services=[];
 const restart=()=>{
  const service=createBrowserService({openSession,lookup:async()=>[{address:'93.184.216.34',family:4}]});
  services.push(service);
  return {service,ws:service.forWorkspace(dir)};
 };
 t.after(async()=>{
  for(const service of services)await service.close();
  await rm(dir,{recursive:true,force:true});
 });
 return {dir,restart,...restart()};
}

test('a pending refresh yields to a gesture; new documents, other sessions and partial loads cannot reuse a frame',async t=>{
 const {promise,resolve}=Promise.withResolvers(),pending=Promise.withResolvers();
 const actions=[];
 let serial=0,documentId=1,loading=false;
 const {ws}=await sandbox(t,async()=>({
  async interactive(action){actions.push(action);},
  async frame(){
   serial++;
   if(serial===2){pending.resolve();await promise;}
   return {documentId,loading,host:'login.taobao.com',image:'picture'+Math.min(serial,3),width:900,height:600};
  },
  async input({kind}){actions.push(kind);},async blocked(){return false;},
  async close(){actions.push('close');}
 }));
 const ask=(action,args={})=>ws.exchange({action,site:'dmp',...args},{owner:'a'});
 const {sessionId,frame,fastFrames}=await ask('start',{includeFrame:true});
 assert(fastFrames&&frame.frameId);
 assert(!('documentId' in frame));
 const opts={sessionId,includeFrame:true};
 const op={...opts,frameId:frame.frameId,input:{kind:'click',x:2,y:3}};
 const refresh=ask('frame',opts);
 await pending.promise;
 const click=ask('input',op);
 await assert.rejects(ask('input',op),/正在使用/);
 resolve();
 await refresh;
 const after=(await click).frame;
 assert.equal(after.image,'picture3');
 assert.deepEqual(actions,['login','click']);
 const unchanged=await ask('frame',{...opts,previousFrameId:after.frameId});
 assert.deepEqual(unchanged,{frameId:after.frameId,unchanged:true});
 await assert.rejects(ask('input',op),/刷新/);
 documentId=2;
 loading=true;
 const next=await ask('frame',{...opts,previousFrameId:after.frameId});
 assert.notEqual(next.frameId,after.frameId);
 await assert.rejects(ask('input',{...op,frameId:after.frameId}),/刷新/);
 await assert.rejects(ask('finish',opts),/登录/);
 await ask('cancel',opts);
 assert.deepEqual(actions,['login','click','close']);
});

test('real agent-browser sign-in uses only fixed URLs, saves a custom session, and reuses it after a restart',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(!bin)return t.skip('Set AGENT_BROWSER_TEST_BIN for the real CLI test');
 const execute=promisify(execFile);
 const visits=[],flagsSeen=[];
 function run(file,args,options){
  const fast=args.at(-2)==='eval'&&args.at(-1).includes('location.replace(');
  if(!fast&&args.at(-2)!=='open')return execute(file,args,options);
  const flags=args.slice(0,-2);
  flagsSeen.push({flags,env:options.env});
  visits.push(fast?'fast':'open');
  // The real daemon, driver and Chromium run. Every network response for
  // this fixture is supplied locally, including login and automatic reads.
  return execute(file,[...flags,'network','route','**/*','--body','{}'],options)
   .then(()=>execute(file,args,options));
 }
 let browser;
 const open=agentSessions({run,bin});
 const {dir,service,ws,restart}=await sandbox(t,async(...args)=>browser=await open(...args));
 const ask=(action,params={},space=ws)=>space.exchange({action,...params},{owner:'current'});
 const loginUrl='https://id.example.org/signin',endpoint='https://metrics.example.org/sales';
 const {site:{site}}=await ask('addSite',{name:'销售报表',endpoint,loginUrl});
 const other=service.forWorkspace(dir+'/other');
 assert.equal((await ask('status',{},other)).sites.some(s=>s.custom),false);
 await assert.rejects(ask('start',{site},other),/不支持/);
 const start=await ask('start',{site,includeFrame:true});
 const session={site,sessionId:start.sessionId,includeFrame:true};
 async function ready(frame,host){
  for(let i=0;i<20&&frame?.host!==host;i++){
   await wait(80);
   frame=await ask('frame',session);
  }
  assert.equal(frame.host,host,frame.problem);
  assert.match(frame.image,/^data:image\/jpeg/);
  return frame;
 }
 await ready(start.frame,'id.example.org');
 assert(flagsSeen[0].flags.includes('metrics.example.org,id.example.org'));
 assert(flagsSeen[0].flags.some(arg=>arg.includes('--no-proxy-server')&&arg.includes('MAP * ~NOTFOUND')));
 assert.equal(flagsSeen[0].env.AGENT_BROWSER_NO_VERSION_CHECK,'1');
 assert(!Object.keys(flagsSeen[0].env).some(key=>/proxy/i.test(key)));
 await assert.rejects(ask('finish',session),/登录/);
 await assert.rejects(ask('removeSite',{site}),/正在使用/);
 await assert.rejects(browser.open('https://metrics.example.org/admin'));
 const next=await ask('landing',session);
 await ready(next.frame,'metrics.example.org');
 await browser.evaluate(`document.body.innerHTML='<button style="position:absolute;top:0;left:0;width:120px;height:80px">Submit</button>';
 document.querySelector('button').onclick=()=>{document.cookie='demo=synthetic; Path=/; Secure; SameSite=Lax';document.body.textContent='OK'};true`);
 const {frameId}=await ask('frame',session);
 const result=await ask('input',{...session,frameId,input:{kind:'click',x:20,y:20}});
 assert(result.frame.image);
 assert.equal(await browser.evaluate('document.cookie'),'demo=synthetic');
 assert.equal((await ask('finish',session)).saved,true);
 assert.deepEqual(visits,['fast','fast']);
 const path=dir+'/browser-sessions/'+site+'/'+site+'.bin';
 assert(!(await readFile(path)).includes('synthetic'));
 await service.close();
 const again=restart().ws;
 assert.equal((await ask('status',{},again)).sites.find(s=>s.site===site).state,'saved');
 const landing=await ask('start',{site,entry:'landing',includeFrame:true},again);
 assert(landing.fastFrames);
 for(let i=0;i<20&&await browser.evaluate('location.hostname')!=='metrics.example.org';i++)await wait(80);
 assert.equal(await browser.evaluate('document.cookie'),'demo=synthetic');
 await ask('cancel',{site,sessionId:landing.sessionId},again);
 await ask('clear',{site},again);
 assert.equal((await ask('status',{},again)).sites.find(s=>s.site===site).state,'empty');
 await assert.rejects(readFile(path),{code:'ENOENT'});
 await ask('removeSite',{site},again);
 assert.equal((await ask('status',{},again)).sites.some(s=>s.site===site),false);
 await assert.rejects(ask('start',{site},again),/不支持/);
});
