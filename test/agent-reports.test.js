import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {analysisEvidence} from '../src/workforce/selection-analysis.js';
import {selectionSignals} from '../src/workforce/selection-signals.js';

const bi='https://muyajuweiyu.ecbis.cn/workTable/newMonitoring';
const dmp='https://dmp.taobao.com/index_new.html#!/compete/market-rank';
const tool=(site,action)=>'agent-browser-'+site+'-workbench_browser_'+action;
const start={entryUrl:bi,sessionId:'s1'};
const action={sessionId:'s1',action:'scroll',value:'down',commandId:'c1'};
const sample=[[['商品名称','近7天销量','会员ID','手机'],['花洒','85','secret','13812345678']]];

function setup(driver={},enabled=site=>site==='bi'){
 const events=[];
 const openSession=async site=>{
  events.push(['site',site]);
  return {
   async open(url){events.push(['open',url]);},
   async evaluate(){events.push(['evaluate']);return {tables:sample};},
   async blocked(){return false;},
   async handoff(reason){events.push(['handoff',reason]);},
   async scroll(dir){events.push(['scroll',dir]);},
   async close(){events.push(['close']);},
   ...driver
  };
 };
 return {...createAgentReports({openSession,enabled}),events};
}

test('private reports only expose authorized sites, fixed routes and bounded scroll actions',async()=>{
 let granted=false;
 const api=setup({},site=>site==='bi'&&granted);
 const call=(kind,args)=>api.invoke(tool('bi',kind),args);
 assert.deepEqual(api.sites(),[]);
 assert.deepEqual(api.definitions(),[]);
 await assert.rejects(call('snapshot',start));
 granted=true;
 assert.deepEqual(api.sites().map(r=>r.id),['agent-browser-bi']);
 assert(api.definitions().length===3&&api.definitions().every(r=>api.owns(r.id)));
 assert(!api.owns('agent-browser-tmall-workbench_browser_snapshot'));
 await assert.rejects(api.invoke(tool('dmp','snapshot'),{...start,entryUrl:dmp}));
 await assert.rejects(api.invoke(tool('bi','snapshot'),start,{revision:2}));
 for(const args of [{entryUrl:dmp},{entryUrl:bi+'?token=secret'},{entryUrl:bi+'#admin'},{entryUrl:'https://example.org/'},
  {reviewMode:'tmall'},{sessionId:'../workspace'},{script:'x()'}])await assert.rejects(call('snapshot',{...start,...args}));
 assert.equal(api.events.length,0);
 const opening=call('snapshot',start);
 await assert.rejects(call('snapshot',start));
 const {structuredContent:page}=await opening;
 assert.equal(page.url,bi);
 assert.deepEqual(page.controls,[]);
 assert.deepEqual(page.tables,[[['商品名称','近7天销量'],['花洒','85']]]);
 assert.doesNotMatch(JSON.stringify(page),/会员ID|secret|13812345678/);
 const scroll={...action,snapshotId:page.snapshotId};
 for(const args of [{action:'click',ref:'r0'},{action:'fill'},{ref:'r0'},{value:'right'},{sessionId:'s2'},{commandId:'{}'},{snapshotId:'old'}])
  await assert.rejects(call('action',{...scroll,...args}));
 await assert.rejects(api.invoke(tool('dmp','action'),scroll));
 const {structuredContent:next}=await call('action',scroll);
 assert.notEqual(next.snapshotId,page.snapshotId);
 await assert.rejects(call('action',{...scroll,snapshotId:next.snapshotId}));
 await assert.rejects(call('action',{...scroll,commandId:'c2'}));
 granted=false;
 await assert.rejects(call('action',{...scroll,commandId:'c2',snapshotId:next.snapshotId}));
 assert.deepEqual(api.events,[['site','bi'],['open',bi],['evaluate'],['scroll','down'],['evaluate'],['close']]);
});

test('login interruptions hand off the live report, never returning credentials or invented evidence',async()=>{
 for(const interrupted of [true,false]){
  const api=setup({async blocked(){return true;},...(interrupted?{async open(){throw Error('secret');}}:{})});
  const result=await runBrowserAgent({goal:'在边界 BI 读取花洒报表',browserSiteId:'agent-browser-bi'},
   {...api,reviewMode:'report',model:{},modelCall:async()=>assert.fail('unexpected model call')});
  assert.equal(result.status,'needs_input');
  assert.match(result.summary,/接管浏览器/);
  assert.deepEqual(result.artifacts,[]);
  assert.doesNotMatch(JSON.stringify(result),/secret|credential/);
  assert.deepEqual(api.events.slice(-2).map(r=>r[0]),['handoff','close']);
  assert(!api.events.some(r=>r[0]==='evaluate'));
 }
});

test('an empty report, misplaced route or driver failure cannot become market evidence',async()=>{
 for(const evaluate of [async()=>({tables:[]}),async()=>({changed:true}),async()=>{throw Error('secret=invalid');}]){
  const api=setup({evaluate});
  const result=await runBrowserAgent({goal:'边界 BI',browserSiteId:'agent-browser-bi'},{...api,snapshotOnly:true});
  assert.equal(result.status,'needs_input');
  assert.doesNotMatch(JSON.stringify(result),/secret|接管浏览器/);
  assert.deepEqual(api.events,[['site','bi'],['open',bi],['close']]);
 }
});

test('Chromium reads only visible report metrics, preserving DMP dated item rankings for downstream skills',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run Chromium integration');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`
  <h1>secret 滚动条以外的内容</h1>
  <input value="secret">
  <table hidden><tr><th>商品</th><th>排名</th></tr><tr><td>隐形商品</td><td>1</td></tr></table>
  <table><tr><th>手机号</th><th>邮箱</th></tr><tr><td>13912345678</td><td>mail@example.com</td></tr></table>
  <table><tr><th>商品ID</th><th>昵称</th><th>商品标题</th><th>日期</th><th>类目</th><th>榜单</th><th>排名</th><th>近7天销量</th></tr>
   <tr><td>123456789123</td><td>张三</td><td>手持花洒<span style="opacity:0">隐形商品</span></td><td>2026-12-01</td><td>卫浴</td><td>搜索榜</td><td>23</td><td>41</td></tr>
   <tr><td>123456789123</td><td>李四</td><td>商品 13912345678</td><td>2026-12-02</td><td>卫浴</td><td>搜索榜</td><td>12</td><td>67</td></tr>
   <tr aria-hidden="true"><td>456</td><td>王五</td><td>隐形商品</td><td>2026-12-03</td><td>卫浴</td><td>搜索榜</td><td>7</td><td>99</td></tr>
  </table>`}));
 const api=setup({async open(url){assert.equal(url,dmp);await page.goto(url);},async evaluate(expr){return page.evaluate(expr);}},()=>true);
 const goal='在达摩盘查商品单榜增长';
 const result=await runBrowserAgent({goal,browserSiteId:'agent-browser-dmp'},
  {...api,model:{},modelCall:async()=>assert.fail('built-in reports only read projected snapshots')});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].evidence,dmp);
 assert.equal(result.artifacts[0].browserObservation.snapshotOnly,true);
 const evidence=analysisEvidence({observations:result.artifacts});
 assert.doesNotMatch(JSON.stringify(evidence),/secret|张三|李四|隐形|13912345678|mail@/);
 const signals=selectionSignals(goal,evidence);
 assert.equal(signals.history.examples[0].rankImprovement,11);
 assert.equal(signals.history.examples[0].sold7dChange,26);
});

test('report sessions bind to a single saved login revision, including pending page reads',async()=>{
 let version=3,closeCount=0,replaceDuringRead=false;
 const api=createAgentReports({enabled:()=>true,revision:site=>site==='bi'?version:5,
  openSession:async()=>({async open(){},async blocked(){return false;},
   async evaluate(){if(replaceDuringRead)version++;return {tables:sample};},async close(){closeCount++;}})});
 const call=(kind,args,revision)=>api.invoke(tool('bi',kind),args,{revision});
 assert.deepEqual(api.sites().map(s=>[s.revision,s.executorRevision]),[[3,3],[5,5],[5,5],[5,5]]);
 assert.deepEqual(api.definitions().map(t=>t.revision),[3,3,3,5,5,5,5,5,5,5,5,5]);
 await assert.rejects(call('snapshot',start,1));
 const first=await call('snapshot',start,3);
 version++;
 await assert.rejects(call('action',{...action,snapshotId:first.structuredContent.snapshotId},4));
 assert.equal(closeCount,1);
 replaceDuringRead=true;
 await assert.rejects(call('snapshot',start,4));
 assert.equal(closeCount,2);
 assert.equal(api.definitions()[0].revision,5);
 version=0;
 assert.deepEqual(api.sites().map(s=>s.id),['agent-browser-dmp','agent-browser-sycm','agent-browser-chanmama']);
});

test('real CLI resumes the same DMP page after expiry, persists across restart and can revoke the report',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(!bin)return t.skip('Set AGENT_BROWSER_TEST_BIN for the end-to-end driver check');
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {agentSessions}=await import('../src/browser/agent-browser.js');
 const {createBrowserService}=await import('../src/browser/browser-sessions.js');
 const execute=promisify(execFile);
 const dir=await mkdtemp('/tmp/agent-report-e2e-');
 let attempts=0;
 function run(file,args,options){
  if(args.at(-2)!=='open')return execute(file,args,options);
  const flags=args.slice(0,-2),ser=++attempts;
  assert.equal(args.at(-1),dmp);
  // Every navigation is intercepted. Simulate expiration on the third visit.
  const render=`const show=()=>document.body.innerHTML='<table><tr><th>商品</th><th>排名</th><th>账号</th></tr><tr><td>浴巾</td><td>7</td><td>secret</td></tr></table>';
  if (document.cookie==='demo=ok'&&${ser}!==3) show();else{
  document.body.innerHTML='<input type=password style="position:fixed;left:0;top:0;width:100px;height:80px">';
  document.querySelector("input").onclick=()=>{document.cookie='demo=ok; Path=/; Secure; SameSite=Lax';show();};
  }
  true`;
  return execute(file,[...flags,'network','route','**/*','--body','{}'],options)
  .then(()=>execute(file,args,options)).then(async opened=>{
   await execute(file,[...flags,'eval',render],options);
   return opened;
  });
 }
 function create(){return createBrowserService({openSession:agentSessions({run,bin})});}
 let service=create(),ws=service.forWorkspace(dir);
 const node={id:'a',capability:'browser.investigate',status:'running',runId:'r1'};
 const goal={id:'g',mode:'flow',version:1,flow:{nodes:[node],calls:0,plan:{dispatch:{siteId:'agent-browser-dmp'}}}};
 const target={goalId:'g',nodeId:'a',version:1};
 let resumed=0;
 const request=(action,data)=>ws.exchange({action,site:'dmp',...data},{owner:'test',getGoal:()=>goal,resume:()=>{resumed++;}});
 async function manual(redirect=false){
  const {sessionId}=await request('start',redirect?target:{entry:'landing'});
  const frame=await request('frame',{sessionId});
  assert.equal(frame.host,'dmp.taobao.com');
  await assert.rejects(request('finish',{sessionId}),/登录|验证/);
  await request('input',{sessionId,input:{kind:'click',x:30,y:25}});
  await request('frame',{sessionId});
  const result=await request('finish',{sessionId});
  assert.equal(result.saved,true);
  assert.equal(result.resumed,redirect);
 }
 async function auto(){
  const reports=ws.reports();
  return ws.run(goal,node,()=>runBrowserAgent({goal:'达摩盘查排名',browserSiteId:'agent-browser-dmp'},
   {...reports,model:{},modelCall:async()=>assert.fail('no model needed for dashboard extraction')}));
 }
 try{
  assert.equal(ws.reports().sites().filter(s=>!s.loginRequired).length,0);
  await manual();
  const firstGrant=ws.reports().sites().find(row=>row.id==='agent-browser-dmp').revision;
  await service.close();service=create();ws=service.forWorkspace(dir);
  assert.equal(ws.reports().sites().find(row=>row.id==='agent-browser-dmp').revision,firstGrant);
  const first=await auto();
  assert.equal(first.status,'succeeded',first.summary);
  assert.equal(first.artifacts[0].body,'商品\t排名\n浴巾\t7');
  const second=await auto();
  assert.equal(second.browserHandoff,'dmp',second.summary);
  assert.equal(second.status,'needs_input');
  node.status='needs_input';node.browserHandoff=second.browserHandoff;
  await manual(true);
  assert.equal(attempts,3);
  assert(ws.reports().sites().find(row=>row.id==='agent-browser-dmp').revision>firstGrant);
  assert.equal(resumed,1);
  node.status='running';
  const third=await auto();
  assert.equal(third.status,'succeeded',third.summary);
  await request('clear',{});
  assert.equal(ws.reports().sites().filter(s=>!s.loginRequired).length,0);
 }finally{await service.close();await rm(dir,{force:true,recursive:true});}
});

test('preinstalled dashboards only offer handoff until each site is authorized, even on public tables',async t=>{
 const {createBrowserService}=await import('../src/browser/browser-sessions.js');
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
 const dir=await mkdtemp('/tmp/report-grants-');
 const calls=[];
 const service=createBrowserService({openSession:async(site,{directory})=>({
  async open(url){calls.push(url);},
  async blocked(){return false;},
  async evaluate(){calls.push('read');return {tables:sample};},
  async preview(){calls.push('preview');return null;},
  async frame(){return {image:'test',width:500,height:400,host:'sycm.taobao.com'};},
  async save(){await writeFile(directory+'/'+site+'.bin','demo');},
  async close(){}
 })});
 t.after(async()=>{await service.close();await rm(dir,{recursive:true,force:true});});
 const ws=service.forWorkspace(dir);
 const node={id:'a',capability:'browser.investigate',status:'running',runId:'r1'};
 const goal={id:'g',mode:'flow',version:1,flow:{nodes:[node],calls:0}};
 const read=site=>ws.run(goal,node,()=>runBrowserAgent({goal:'查看经营报表',browserSiteId:'agent-browser-'+site},
   {...ws.reports(),snapshotOnly:true}));
 const third=()=>ws.reports().sites().find(s=>s.id==='agent-browser-sycm');
 const request=msg=>ws.exchange({site:'sycm',...msg},{owner:'test',getGoal:()=>goal,resume:()=>{}});
 assert.equal(third().loginRequired,true);
 const first=await read('sycm');
 assert.equal(first.browserHandoff,'sycm');
 assert.equal(first.status,'needs_input');
 assert.deepEqual(first.artifacts,[]);
 assert.deepEqual(calls,['https://sycm.taobao.com/']);
 node.status='needs_input';node.browserHandoff=first.browserHandoff;
 const {sessionId}=await request({action:'start',goalId:'g',nodeId:'a',version:1});
 await request({action:'frame',sessionId});
 assert.equal((await request({action:'finish',sessionId})).resumed,true);
 assert.equal(third().loginRequired,false);
 assert(third().revision>1);
 assert(ws.reports().sites().filter(s=>s.id!==third().id).every(s=>s.loginRequired));
 assert(service.forWorkspace(dir+'/other').reports().sites().every(s=>s.loginRequired));
 node.status='running';node.runId='r2';
 const result=await read('sycm');
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].evidence,'https://sycm.taobao.com/');
 assert.equal(result.artifacts[0].body,'商品名称\t近7天销量\n花洒\t85');
 await request({action:'clear'});
 assert.equal(third().loginRequired,true);
 node.runId='r3';
 assert.equal((await read('sycm')).browserHandoff,'sycm');
 assert.equal(calls.filter(c=>c==='read').length,1);
 assert.equal(calls.filter(c=>c==='preview').length,1);
 // Other sites may have returned valid data before this first-time login.
 // Retain their record and pause so the user can finish explicit verification.
 node.capability='evidence.collect';node.runId='r4';
 const brief={rows:[{source:'达摩盘',text:'花洒 排名 3'}]};
 const partial=await ws.run(goal,node,async()=>{
  const page=await runBrowserAgent({goal:'核对生意参谋',browserSiteId:'agent-browser-sycm'},{...ws.reports(),snapshotOnly:true});
  assert.equal(page.status,'needs_input');
  return {status:'succeeded',marketBrief:brief};
 });
 assert.equal(partial.browserHandoff,'sycm');
 assert.equal(partial.status,'needs_input');
 assert.deepEqual(partial.marketBrief,brief);
});

test('SYCM homepage redirects keep verifiable, scrubbed transaction data and reject other paths',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run Chromium integration');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`
  <table><tr><th>类目</th><th>统计周期</th><th>市场排名</th><th>价格带</th><th>交易总量</th><th>交易增速</th><th>会员名</th></tr>
   <tr><td>花洒</td><td>2026-10-01 至 2026-10-07</td><td>10</td><td>50-80元</td><td>137</td><td>23.8%</td><td>敏感信息</td></tr>
  </table>`}));
 async function read(url){
  const api=setup({async open(entry){assert.equal(entry,'https://sycm.taobao.com/');await page.goto(url);},async evaluate(expr){return page.evaluate(expr);}},()=>true);
  return runBrowserAgent({goal:'从生意参谋核对市场排名',browserSiteId:'agent-browser-sycm'},{...api,snapshotOnly:true});
 }
 const result=await read('https://sycm.taobao.com/portal/home.htm?spm=secret');
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].evidence,'https://sycm.taobao.com/portal/home.htm');
 assert.match(result.artifacts[0].body,/花洒\t2026-10-01 至 2026-10-07\t10\t50-80元\t137\t23.8%/);
 assert.doesNotMatch(JSON.stringify(result),/secret|敏感信息|spm=|会员名/);
 for(const url of ['https://sycm.taobao.com/admin','https://sycm.taobao.com/?token=secret','https://example.org/portal/home.htm']){
  const blocked=await read(url);
  assert.equal(blocked.status,'needs_input');
  assert.deepEqual(blocked.artifacts,[]);
 }
});

test('report reader keeps public brand and shop dimensions without projecting account fields',async()=>{
 const api=setup({async evaluate(){return {tables:[[['店铺名称','品牌名称','账号','成交量'],['厨卫旗舰店','测试品牌','private','19']]]};}});
 const {structuredContent:page}=await api.invoke(tool('bi','snapshot'),start);
 assert.deepEqual(page.tables,[[['店铺名称','品牌名称','成交量'],['厨卫旗舰店','测试品牌','19']]]);
});
