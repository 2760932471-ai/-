import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {analysisEvidence} from '../src/workforce/selection-analysis.js';
import {selectionSignals} from '../src/workforce/selection-signals.js';

const bi='https://muyajuweiyu.ecbis.cn/workTable/workTableHome';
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
 const result=await runBrowserAgent({goal,browserSiteId:'agent-browser-dmp'},{...api,model:{},modelCall:async(_,messages)=>{
  const {page}=JSON.parse(messages[1].content);
  assert.doesNotMatch(JSON.stringify(page),/secret|张三|李四|隐形|13912345678|mail@/);
  return {message:{content:JSON.stringify({action:'finish',evidence:[{snapshotId:page.snapshotId,quote:'手持花洒'}]})}};
 }});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].evidence,dmp);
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
 assert.deepEqual(api.sites().map(s=>[s.revision,s.executorRevision]),[[3,3],[5,5]]);
 assert.deepEqual(api.definitions().map(t=>t.revision),[3,3,3,5,5,5]);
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
 assert.deepEqual(api.sites().map(s=>s.id),['agent-browser-dmp']);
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
  const {sessionId}=await request('start',redirect?target:{});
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
   {...reports,model:{},modelCall:async(_,messages)=>{
    const {page}=JSON.parse(messages[1].content);
    assert(!JSON.stringify(page).includes('secret'));
    return {message:{content:JSON.stringify({action:'finish',evidence:[{snapshotId:page.snapshotId,quote:'浴巾'}]})}};
   }}));
 }
 try{
  assert.equal(ws.reports().sites().length,0);
  await manual();
  const firstGrant=ws.reports().sites()[0].revision;
  await service.close();service=create();ws=service.forWorkspace(dir);
  assert.equal(ws.reports().sites()[0].revision,firstGrant);
  const first=await auto();
  assert.equal(first.status,'succeeded',first.summary);
  assert.equal(first.artifacts[0].body,'商品\t排名\n浴巾\t7');
  const second=await auto();
  assert.equal(second.browserHandoff,'dmp',second.summary);
  assert.equal(second.status,'needs_input');
  node.status='needs_input';node.browserHandoff=second.browserHandoff;
  await manual(true);
  assert.equal(attempts,3);
  assert(ws.reports().sites()[0].revision>firstGrant);
  assert.equal(resumed,1);
  node.status='running';
  const third=await auto();
  assert.equal(third.status,'succeeded',third.summary);
  await request('clear',{});
  assert.equal(ws.reports().sites().length,0);
 }finally{await service.close();await rm(dir,{force:true,recursive:true});}
});
