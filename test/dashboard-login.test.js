import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {agentSessions} from '../src/browser/agent-browser.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {presetFor,independentLogin} from '../src/browser/site-presets.js';
import {dashboardState,missingResource,resourceHost} from '../src/browser/report-access.js';

test('Havana is an authentication host, dashboard assets do not become task or credential destinations',async()=>{
 const calls=[];
 const sessions=agentSessions({run:async (_,args,options)=>{
  calls.push({args,options});return {stdout:JSON.stringify({success:true,data:{result:1}})};
 },localReports:true});
 for(const site of ['sycm','dmp','bi','1688','tmall']){
  const driver=await sessions(site);
  await driver.landing();
  const {args,options}=calls.at(-1);
  const allow=args[args.indexOf('--allowed-domains')+1].split(',');
  assert.equal(allow.includes('havanalogin.taobao.com'),site!=='bi');
  assert(!allow.includes('*')&&!allow.includes('*.taobao.com'));
  if(['sycm','dmp','bi'].includes(site)){
   assert(!Object.keys(options.env).some(k=>/proxy/i.test(k)));
   assert.equal(args.includes('--no-proxy-server'),site!=='dmp');
  }
  if(site==='sycm'||site==='dmp'){
   const home=presetFor(site).endpoint;
   await assert.rejects(driver.open('https://havanalogin.taobao.com/example'));
   await assert.rejects(driver.open('https://other.alimama.com/admin'));
   await driver.interactive('taobao');
   assert(calls.at(-1).args.at(-1).includes(independentLogin(site==='dmp'?'https://dmp.taobao.com/':home)));
   if(site==='dmp'){
    await driver.interactive('homepage');
    assert(calls.at(-1).args.at(-1).includes('target="https://dmp.taobao.com/"'));
   }else assert.throws(()=>driver.interactive('homepage'));
  }else assert.throws(()=>driver.interactive('taobao'));
  await driver.close({discard:true});
 }
});

test('local DMP uses OS networking throughout, keeps the report route and respects explicit login settings',async t=>{
 const calls=[];
 const previous=process.env.AGENT_BROWSER_PROXY;
 process.env.AGENT_BROWSER_PROXY='http://proxy.invalid:8888';
 t.after(()=>{
  if(previous===undefined)delete process.env.AGENT_BROWSER_PROXY;
  else process.env.AGENT_BROWSER_PROXY=previous;
 });
 const run=async (_,args,{env})=>{
  calls.push({args,env});return {stdout:JSON.stringify({success:true,data:{result:1}})};
 };
 const preset=presetFor('dmp');
 const portal='https://dmp.taobao.com/';
 for(const dmpDirect of [false,true]){
  const sessions=agentSessions({run,localReports:true,dmpDirect});
  const manual=await sessions('dmp',{headed:true});
  await manual.interactive('login');
  assert(calls.at(-1).args.at(-1).includes(independentLogin(portal)));
  await manual.interactive('landing');
  assert(calls.at(-1).args.at(-1).includes(preset.endpoint));
  await manual.close({discard:true});
  const task=await sessions('dmp');
  await task.open(preset.endpoint);
  assert.equal(calls.at(-1).args.at(-1),preset.endpoint);
  await task.close({discard:true});
  for(const {args,env} of calls.splice(0)){
   assert.equal(args.includes('--no-proxy-server'),dmpDirect);
   assert(!Object.keys(env).some(k=>/proxy/i.test(k)));
  }
 }
 const sessions=agentSessions({run,localReports:true});
 const endpoint=portal+'reports/custom';
 const loginUrl='https://login.alimama.com/entry';
 for(const [profile,url] of [[{...preset,endpoint},independentLogin(endpoint)],[{...preset,loginUrl},loginUrl]]){
  const custom=await sessions('dmp',{preset:profile});
  await custom.login();
  assert.equal(calls.at(-1).args.at(-1),url);
  await custom.close({discard:true});
 }
 const cloud=await agentSessions({run})('dmp');
 await cloud.login();
 assert.equal(calls.at(-1).args.at(-1),independentLogin(preset.endpoint));
 assert.equal(calls.at(-1).env.AGENT_BROWSER_PROXY,process.env.AGENT_BROWSER_PROXY);
 await cloud.close({discard:true});
});

test('open login frames, loading dashboards, unavailable accounts and BI regional gates cannot be saved',async t=>{
 const path=await mkdtemp(join(tmpdir(),'report-gates-'));
 const site='bi';
 let state={},writes=0;
 const service=createBrowserService({openSession:async()=>({
  async interactive(){},async frame(){return {host:'tenant.ecbis.cn',width:600,height:400,image:'same',documentId:1,...state};},
  async blocked(){return false;},async save(){writes++;},async close(){}
 })});
 t.after(async()=>{await service.close();await rm(path,{force:true,recursive:true});});
 const ws=service.forWorkspace(path),ask=(action,extra={})=>ws.exchange({action,site,includeFrame:true,...extra},{owner:'test'});
 const {sessionId,frame}=await ask('start');
 for(const flags of [{loginRequired:true},{loading:true},{problem:'地区限制',condition:'region'}]){
  state=flags;
  const result=await ask('frame',{sessionId,previousFrameId:frame.frameId});
  assert(result.unchanged);
  for(const [k,v] of Object.entries(flags))assert.equal(result[k],v);
  await assert.rejects(ask('finish',{sessionId}),/登录|地区限制/);
 }
 assert.equal(writes,0);
 await assert.rejects(ask('taobao',{sessionId}),/未知/);
 await ask('cancel',{sessionId});
});

test('Chromium distinguishes blank application spinners and the BI anonymous overseas landing from actual records',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.context().setOffline(true);
 for(const [site,html,expected] of [
  ['sycm','<input type=password>','login'],
  ['dmp','<div role=progressbar>加载中...</div><canvas></canvas>','loading'],
  ['dmp','<div><svg width="150" height="200"></svg></div>','loading'],
  ['dmp','<div class=spinner>达摩盘</div>','loading'],
  ['dmp','<div>达摩盘 进入达摩盘 旗舰店 进入后台 退出账户</div>','dmpPortal'],
  ['dmp','<button>进入后台</button><table><tr><td>热销新品</td></tr></table>','ready'],
  ['dmp','<div>热销新品</div><table><tr><td>花洒</td></tr></table>','ready'],
  ['bi','您好，-- 当前登录 IP：192.0.2.7 | IP 归属地：新加坡 Singapore','region'],
  ['bi','当前网络不在中国大陆，无法访问','region'],
  ['bi','您好，-- 当前登录 IP：192.0.2.7 | IP 归属地：中国上海','account'],
  ['bi','您好，运营 用户 市场信息 新加坡 竞店上新 <table><tr><td>花洒</td></tr></table>','ready'],
  ['bi','无权访问','permission']
 ]){
  await page.setContent('<body>'+html+'</body>');
  assert.equal(await page.evaluate(dashboardState,site),expected);
 }
 await page.setContent('<iframe src="https://havanalogin.taobao.com/login?mobile=1234"></iframe>'+
  '<script src="https://g.alicdn.com/abc.js"></script>'+
  '<script src="https://private.example.org/message"></script>'+
  '<script src="https://account-123.taobao.com/private"></script>'+
  '<script src="https://report.taobao.com/app.js?code=never-return-this"></script>');
 const check=allowed=>page.evaluate('('+missingResource+')('+JSON.stringify(allowed)+','+resourceHost+')');
 assert.equal(await check([]),'havanalogin.taobao.com');
 const allow=['*.alicdn.com','havanalogin.taobao.com'];
 assert.equal(await check(allow),'report.taobao.com');
 assert.equal(await check([...allow,'report.taobao.com']),'');
});

test('agent-browser permits the actual SYCM login iframe host and DMP resources and continues to reject unrelated domains',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(!bin)return t.skip('Set AGENT_BROWSER_TEST_BIN');
 const exec=promisify(execFile);
 function run(bin,args,opt){
  if(args.at(-2)!=='open')return exec(bin,args,opt);
  // Only synthetic pages. Fulfil every allowed request locally in this test.
  return exec(bin,[...args.slice(0,-2),'network','route','**/*','--body','{"status":"ok"}'],opt).then(()=>exec(bin,args,opt));
 }
 const open=agentSessions({run,bin});
 for(const site of ['sycm','dmp']){
  const driver=await open(site);
  try{
   await driver.landing();
   const host=site==='sycm'?'havanalogin.taobao.com':'login.alimama.com';
   const resource=site==='sycm'?'havanalogin.taobao.com':'biz.alimama.com';
   await driver.evaluate(`document.body.innerHTML='<p>受控页面 · 登录域名检查</p><iframe src="https://${host}/fixture" style="width:400px;height:300px"></iframe>';
    window.probe=async host=>{try{await fetch('https://'+host+'/test.json',{mode:'no-cors'});return 'ok';}catch{return 'denied';}};true`);
   assert.equal(await driver.evaluate(`probe('${resource}')`),'ok');
   assert.equal(await driver.evaluate(`probe('${host}')`),'ok');
   assert.equal(await driver.evaluate(`probe('havanalogin.taobao.com.example.org')`),'denied');
   await wait(200);
   const frame=await driver.frame();
   assert.equal(frame.loginRequired,true);
   assert.equal(await driver.blocked(),true);
   assert.equal(await driver.preview(presetFor(site).endpoint),null);
   if(process.env.BROWSER_TEST_CAPTURE_DIR)await writeFile(join(process.env.BROWSER_TEST_CAPTURE_DIR,site+'-iframe.jpg'),Buffer.from(frame.image.split(',')[1],'base64'));
   await driver.evaluate('document.body.innerHTML="<div class=spinner><svg></svg></div>";true');
   assert.equal((await driver.frame()).loading,true);
   assert.equal(await driver.blocked(),true);
   if(site==='dmp'){
    await driver.evaluate('performance.now=()=>9000;true');
    assert.equal((await driver.frame()).condition,'dmpReportSlow');
    await driver.evaluate('history.replaceState(null,"","/");true');
    assert.equal((await driver.frame()).condition,'dmpHomeSlow');
    await driver.evaluate('document.body.innerHTML="<button>进入达摩盘</button><p>模拟店铺 进入后台 退出账户</p>";true');
    assert.equal((await driver.frame()).condition,'dmpPortal');
    assert.equal(await driver.blocked(),true);
    assert.equal(await driver.preview(presetFor(site).endpoint),null);
    await driver.evaluate('history.replaceState(null,"",'+JSON.stringify(presetFor(site).endpoint)+');true');
   }
   await driver.evaluate('document.body.innerHTML="<table><tr><td>手持花洒</td></tr></table>";true');
   assert.equal(await driver.blocked(),false);
  }finally{await driver.close({discard:true});}
 }
});
