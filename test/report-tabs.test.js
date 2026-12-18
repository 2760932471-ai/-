import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {reportEntries,reportView} from '../src/browser/report-sites.js';
import {navigationUrl} from '../src/browser/report-navigation.js';
import {openReportTab,reportTabCommand,reportOrigin} from '../browser-connector/report-tabs.js';

const tables=[[['商品名称','销量'],['测试花洒','15']]];
function fixture(t,site='dmp',entry=reportEntries[site]){
 const initial=globalThis.chrome;
 t.after(()=>{if(initial)globalThis.chrome=initial;else delete globalThis.chrome;});
 const grant={scope:'https://demo.app.github.dev/',workspace:'sample',windowId:5,tabId:9,
  approval:randomUUID(),documentId:'workbench-doc',sites:[{site,endpoint:entry,epoch:'first'}]};
 const state={},tabs=new Map(),calls=[],actions=[],created=[];
 let n=120;
 function create(input){
  const tab={status:'complete',windowId:5,id:++n,doc:randomUUID(),...input};
  tabs.set(tab.id,tab);
  return tab;
 }
 const app={grant,state,calls,actions,tabs,create,created,
  scan(tab){return {condition:'ok',url:tab.url,tables,section:'untrusted'};}};
 globalThis.chrome={
  tabs:{
   get:async id=>{if(!tabs.has(id))throw Error('closed');return tabs.get(id);},
   query:async query=>{
    assert.equal(query.windowId,5);
    assert.equal(query.url,new URL(entry).origin+'/*');
    return [...tabs.values()];
   },
   create:async input=>{created.push(input);return create(input);},
   update:async(id,change)=>{
    if(change.url)assert.deepEqual(change,{url:reportEntries.dmp});
    else assert.deepEqual(change,{active:true});
    actions.push({id,...change});
    return Object.assign(tabs.get(id),change);
   }
  },
  storage:{session:{
   async get(k){return {[k]:structuredClone(state[k])};},
   async set(obj){Object.assign(state,structuredClone(obj));}
  }},
  scripting:{
   async executeScript({target,files,func,args}){
    const tab=tabs.get(target.tabId);
    if(!tab||target.documentIds&&target.documentIds[0]!==tab.doc)throw Error('changed');
    if(files){
     assert.deepEqual(files,['report-reader.js']);
     return [{documentId:tab.doc}];
    }
    if(func.name==='inspectDmp'){
     assert.equal(site,'dmp');
     assert.deepEqual(target.documentIds,[tab.doc]);
     return [{documentId:tab.doc,result:app.navigate?.(tab,...args)||'portal'}];
    }
    assert.equal(func.name,'inspect');
    assert.deepEqual(target.documentIds,[tab.doc]);
    assert.equal(tab.windowId,5);
    assert.equal(args[0],site);
    calls.push({id:tab.id,args});
    return [{documentId:tab.doc,result:await app.scan(tab,...args)}];
   }
  }
 };
 return app;
}

test('the report extension accepts only HTTPS report hosts and canonical operator entries',()=>{
 for(const [site,endpoint] of Object.entries(reportEntries))assert.equal(reportOrigin(site,endpoint),new URL(endpoint).origin);
 assert.equal(reportOrigin('bi','https://other.ecbis.cn/path'),'https://other.ecbis.cn');
 assert.equal(reportOrigin('dmp','https://dmp.alimama.com/#/report'),'https://dmp.alimama.com');
 for(const invalid of ['http://dmp.taobao.com/','https://dmp.taobao.com.evil/','https://sycm.taobao.com/',
  'https://dmp.taobao.com:1234/','https://a@dmp.taobao.com/','https://dmp.taobao.com/?secret=xyz',
  'https://dmp.taobao.com/#/a%3Fx%3D0','https://dmp.taobao.com/%25','https://dmp.taobao.com/#x',
  'https://dmp.taobao.com/path/../','https://dmp.taobao.com/#/report&private','file:///tmp/report'])
  assert.equal(reportOrigin('dmp',invalid),'');
 assert.equal(reportOrigin('bi','https://fakeecbis.cn/'),'');
 assert.equal(reportOrigin('bi','https://login.ecbis.cn/'),'');
 assert.equal(reportOrigin('bi','https://other.ecbis.cn.evil/'),'');
});

test('supervised sign-in checks, clicks and scrolls pass only JSON values to Chrome and work on a custom portal',async t=>{
 const site='dmp',url='https://dmp.taobao.com/';
 const f=fixture(t,site,url);
 f.grant.supervised=true;
 const session=randomUUID(),ref=randomUUID();
 const run=(op,extras={})=>reportTabCommand(f.grant,{site,session,op,...extras},{authorize:async()=>{}});
 const opening=run('signIn');
 await assert.rejects(run('signIn'),{code:'report_busy'});
 assert.deepEqual(await opening,{opened:true,supervised:true});
 const [tab]=f.tabs.values();
 const getTab=chrome.tabs.get;
 let loading=true;
 chrome.tabs.get=async id=>{
  if(!loading)return getTab(id);
  loading=false;
  return {...tab,url:undefined,status:'loading'};
 };
 const actions=[];
 let controls=[{label:'货品',ref,actions:['click']}];
 chrome.scripting.executeScript=({target,files,func,args})=>{
  assert.equal(target.tabId,tab.id);
  if(files)return Promise.resolve([{documentId:tab.doc}]);
  // The real MV3 API validates args synchronously before returning a promise.
  assert.deepEqual(args,JSON.parse(JSON.stringify(args)));
  assert.deepEqual(target.documentIds,[tab.doc]);
  const screen={condition:'ok',portal:true,controls,tables:[],url};
  if(func.name==='interact'){
   assert.equal(args.length,7);
   const deadline=args.at(-1);
   assert.ok(Number.isSafeInteger(deadline)&&deadline>Date.now()&&deadline<=Date.now()+6000);
   actions.push(args.slice(3,-1));
  }
  const result=func.name==='observe'?screen:'acted';
  return Promise.resolve([{documentId:tab.doc,result}]);
 };
 assert.deepEqual(await run('signInCheck'),{condition:'ok'});
 const selector='热销新品';
 assert.deepEqual((await run('observe',{selector})).controls,controls);
 assert.equal((await run('interact',{selector,ref})).condition,'ok');
 assert.equal((await run('interact',{selector,scroll:'down'})).condition,'ok');
 assert.deepEqual(actions,[[ref,null,false],[null,'down',false]]);
 controls=[];
 assert.deepEqual(await run('signInCheck'),{condition:'portal'});
});

// Model the MV3 lifecycle after a click, including a destroyed execution
// context and a later popup. Advance only this test's polling clock.
async function guidedTab(t){
 let clock=0;
 t.mock.method(Date,'now',()=>clock);
 t.mock.method(globalThis,'setTimeout',(fn,ms)=>{clock+=ms;queueMicrotask(fn);});
 const site='sycm',f=fixture(t,site),session=randomUUID();
 let ref;
 f.grant.supervised=true;
 const run=(op,extra={})=>reportTabCommand(f.grant,{op,site,session,selector:'市场排行',...extra},{authorize:async()=>f.authorize?.()});
 const query=chrome.tabs.query;
 f.injected=[];f.clicks=0;f.scrolls=0;
 chrome.tabs.query=async q=>{
  if(f.clicks)f.poll?.();
  return query(q);
 };
 chrome.scripting.executeScript=async({target,files,func,args})=>{
  const tab=f.tabs.get(target.tabId),documentId=tab.doc;
  if(files){f.injected.push(tab.url);return [{documentId}];}
  assert.deepEqual(target.documentIds,[documentId]);
  if(func.name==='interact'){
   if(args[4])f.scrolls++;
   else f.clicks++;
   if(!f.reply)return [];
   return [{documentId,result:'acted'}];
  }
  if(func.name==='feedback')return [{documentId}];
  assert.equal(func.name,'observe');
  ref=randomUUID();
  const screen={condition:'ok',url:navigationUrl(reportEntries.sycm,tab.url),section:['市场洞察'],controls:[{label:'市场排行',ref}],tables:tab===f.opener?[]:tables};
  screen.scroll={up:f.scrolls>0,down:true,position:f.scrolls*600};
  f.project?.(screen);
  return [{documentId,result:screen}];
 };
 await run('signIn');
 f.opener=[...f.tabs.values()][0];
 assert.equal((await run('observe')).condition,'ok');
 f.injected.length=0;
 f.click=(target=ref)=>run('interact',{ref:target});
 f.scroll=()=>run('interact',{scroll:'down'});
 f.cursor=()=>Object.values(f.state)[0].explore;
 f.observe=()=>run('observe');
 f.check=()=>run('signInCheck',{session:randomUUID()});
 f.advance=ms=>{clock+=ms;};
 return f;
}

test('人工关弹窗后只为原标签、原文档返回一次交接标记，页面刷新后不复用',async t=>{
 const f=await guidedTab(t);
 const popup=()=>{f.project=screen=>screen.condition='popup';};
 popup();
 assert.equal((await f.observe()).condition,'popup');
 f.project=null;
 assert.deepEqual(await f.check(),{condition:'ok',samePopup:true});
 assert.deepEqual(await f.check(),{condition:'ok'});
 popup();
 assert.equal((await f.observe()).condition,'popup');
 f.project=null;
 f.opener.doc=randomUUID();
 assert.deepEqual(await f.check(),{condition:'ok'});
});

test('an interrupted click follows the authorized SYCM daily ranking child and waits outside transient URLs',async t=>{
 const f=await guidedTab(t),openerTabId=f.opener.id;
 const url=reportEntries.sycm+'mc/free/search_rank';
 const daily=url+'?dateRange=2025-01-02%7C2025-01-02&dateType=day&parentCateId=1234&cateId=12345678';
 f.create({openerTabId,url});
 let polls=0,child;
 f.poll=()=>{
  if(++polls===1){
   f.create({openerTabId:33,url});
   f.create({openerTabId,windowId:77,url});
   f.create({openerTabId,incognito:true,url});
  }
  if(polls===7)child=f.create({openerTabId,url:url+'?transient=private',status:'loading'});
  if(polls===9)Object.assign(child,{url:daily,status:'complete',doc:randomUUID()});
 };
 const result=await f.click();
 assert.equal(result.condition,'ok');
 assert.equal(result.url,url);
 assert.deepEqual(result.tables,tables);
 assert.equal(f.cursor().id,child.id);
 assert.deepEqual(f.injected,[daily]);
 assert.doesNotMatch(JSON.stringify([f.state,result]),/private|dateRange|parentCateId|12345678/);
 assert.equal(f.clicks,1);
});

test('a confirmed click can open a child after its original page looks stable',async t=>{
 const f=await guidedTab(t),url=reportEntries.sycm+'mc/mq/search_analyze.htm';
 f.reply=true;
 let polls=0;
 f.poll=()=>{if(++polls===6)f.create({openerTabId:f.opener.id,url});};
 const result=await f.click();
 assert.equal(result.url,url);
 assert.deepEqual(result.tables,tables);
 assert.equal(f.clicks,1);
});

test('a mounted ranking and scrollbar do not finish an empty SPA projection before its data arrives',async t=>{
 const f=await guidedTab(t),start=Date.now();
 f.reply=true;
 f.poll=()=>{f.opener.url=reportEntries.sycm+'mc/free/search_rank?dateType=day';};
 f.project=screen=>{
  if(Date.now()-start<600)screen.condition='changed';
  else if(Date.now()-start<4600)screen.tableShell=true;
  else screen.tables=tables;
 };
 const result=await f.click();
 assert.equal(result.url,reportEntries.sycm+'mc/free/search_rank');
 assert.deepEqual(result.tables,tables);
 assert.equal(f.clicks,1);
 assert.equal(f.scrolls,0);
 assert.doesNotMatch(JSON.stringify([f.state,result]),/dateType|tableShell|loadingRows/);
});

test('a slow board switch suppresses old rows, waits for replacement and uses fresh controls once',async t=>{
 const f=await guidedTab(t),start=Date.now();
 const updated=[[['商品名称','销量'],['新品花洒','213']]];
 f.reply=true;
 f.project=screen=>{
  const age=Date.now()-start;
  if(age<4000){screen.stale=true;screen.tables=tables;}
  else if(age<8000){screen.loadingRows=true;screen.tables=tables;}
  else screen.tables=updated;
 };
 const ref=f.cursor().refs[0];
 const result=await f.click(ref);
 assert.deepEqual(result.tables,updated);
 assert.deepEqual(await f.click(ref),{condition:'changed'});
 assert.equal(f.clicks,1);
 assert.equal(f.scrolls,0);
});

test('virtualized rows that appear late after scrolling are read without replaying the scroll',async t=>{
 const f=await guidedTab(t);
 f.reply=true;
 f.project=screen=>{screen.tables=tables;};
 await f.click();
 const start=Date.now();
 f.project=screen=>{if(Date.now()-start>=2600)screen.tables=tables;};
 const result=await f.scroll();
 assert.deepEqual(result.tables,tables);
 assert.equal(result.scroll.position,600);
 assert.equal(f.scrolls,1);
});

test('the first viewport scroll also gives a delayed grid time to mount',async t=>{
 const f=await guidedTab(t),start=Date.now();
 f.reply=true;
 f.project=screen=>{if(Date.now()-start>=2200)screen.tables=tables;};
 assert.deepEqual((await f.scroll()).tables,tables);
 assert.equal(f.scrolls,1);
 assert.equal(f.clicks,0);
});

test('a hover expansion returns its fresh choices promptly and persistent empty frames stop waiting',async t=>{
 const f=await guidedTab(t),start=Date.now();
 f.reply=true;
 f.project=screen=>{screen.controls.push({label:'销量明星',ref:randomUUID()});};
 assert.equal((await f.click()).controls[1].label,'销量明星');
 assert(Date.now()-start<=2000);
 f.project=screen=>{screen.tableShell=true;};
 const empty=await f.click();
 assert.equal(empty.condition,'ok');
 assert.deepEqual(empty.tables,[]);
 assert(!('tableShell' in empty));
 assert(Date.now()-start<10000);
});

test('a loading overlay cannot publish stale rows or continue polling a revoked grant',async t=>{
 const f=await guidedTab(t),start=Date.now();
 f.reply=true;
 f.project=screen=>{screen.loadingRows=true;screen.tables=tables;};
 f.authorize=()=>{if(Date.now()-start>=2000)throw Error('revoked');};
 await assert.rejects(f.click(),/revoked/);
 assert(Date.now()-start<3000);
 assert.equal(f.clicks,1);
});

test('an unresolved running request cannot be cited as an empty or a successful report',async t=>{
 const f=await guidedTab(t),start=Date.now();
 f.reply=true;
 f.project=screen=>{screen.loadingRows=true;screen.tables=tables;};
 assert.deepEqual(await f.click(),{condition:'loading'});
 assert(Date.now()-start<20000);
 assert.equal(f.clicks,1);
 assert.equal(f.cursor(),undefined);
});

test('an interrupted click cannot return the unchanged opener or use the handle twice',async t=>{
 const f=await guidedTab(t);
 assert.deepEqual(await f.click(),{condition:'changed'});
 assert.deepEqual(await f.click(),{condition:'changed'});
 assert.equal(f.clicks,1);
 assert.deepEqual(f.injected,[]);
});

test('multiple new children of one click must not be read',async t=>{
 const f=await guidedTab(t);
 f.poll=()=>{for(let i=0;i<2;i++)f.create({openerTabId:f.opener.id,url:reportEntries.sycm});};
 assert.deepEqual(await f.click(),{condition:'multipleTabs'});
 assert.deepEqual(f.injected,[]);
 assert.equal(f.clicks,1);
});

for(const [route,status,condition] of [
 ['https://other.example/mc/','loading','unapproved'],
 ['/account/profile?transient=test','loading','unapproved'],
 ['/login.htm','loading','login'],
 ['/mc/index.htm?transient=test','complete','unapproved']
])test('no injection after a click lands on '+route,async t=>{
 const f=await guidedTab(t);
 f.poll=()=>Object.assign(f.opener,{url:new URL(route,reportEntries.sycm).href,status});
 assert.deepEqual(await f.click(),{condition});
 assert.deepEqual(f.injected,[]);
 assert.equal(f.clicks,1);
});

test('guided clicks and scrolls continue past 100 while still rejecting stale controls',async t=>{
 const f=await guidedTab(t);
 const oldRef=f.cursor().refs[0];
 f.reply=true;
 for(let i=1;i<=101;i++){
  assert.equal((await f.click()).condition,'ok');
  assert.equal((await f.scroll()).scroll.position,i*600);
 }
 assert.deepEqual(await f.click(oldRef),{condition:'changed'});
 assert.equal((await f.click()).condition,'ok');
 assert.equal((await f.scroll()).condition,'ok');
 assert.equal(f.clicks,102);
 assert.equal(f.scrolls,102);
});

test('a guided scroll cannot reuse an expired or consumed observation',async t=>{
 const f=await guidedTab(t);
 f.cursor().until=Date.now();
 assert.deepEqual(await f.scroll(),{condition:'changed'});
 assert.equal(f.scrolls,0);
 f.cursor().until=Date.now()+180000;
 // Missing result consumes this observation and cannot replay its scroll.
 assert.deepEqual(await f.scroll(),{condition:'changed'});
 assert.deepEqual(await f.scroll(),{condition:'changed'});
 assert.equal(f.scrolls,1);
});

test('the fixed report reader retains its independent 12-step limit',async t=>{
 const f=fixture(t,'sycm');
 const input={site:'sycm',session:randomUUID(),selector:'首页'};
 assert.equal((await reportTabCommand(f.grant,{...input,op:'read'})).condition,'ok');
 Object.values(f.state)[0].cursor.steps=12;
 const next=await reportTabCommand(f.grant,{...input,op:'scroll',scroll:'down'});
 assert.deepEqual(next,{condition:'changed'});
 assert.equal(f.calls.length,1);
});

test('manual check reuses the matching tab in this window and shares no table or login data',async t=>{
 const f=fixture(t),site='dmp',url=reportEntries.dmp;
 f.create({url,windowId:7,active:true});
 f.create({url,incognito:true,active:true});
 f.create({url,pendingUrl:'https://example.org/',active:true});
 f.create({url:'https://dmp.taobao.com/'});
 const right=f.create({url:url.replace('#','?spm=test#')});
 assert.deepEqual(await openReportTab(f.grant,site),{opened:true});
 assert.deepEqual(f.actions,[{id:right.id,active:true}]);
 assert.equal(f.created.length,0);
 const check=()=>reportTabCommand(f.grant,{op:'check',site});
 assert.deepEqual(await check(),{condition:'ok'});
 assert.deepEqual(f.calls,[{id:right.id,args:[site,url,'首页',null]}]);
 const other=f.create({url,active:true});
 const read=await reportTabCommand(f.grant,{op:'read',site,selector:'首页',session:randomUUID()});
 assert.equal(read.url,url);
 assert.equal(f.calls.at(-1).id,right.id);
 f.tabs.delete(other.id);
 for(const [path,condition] of [
  ['https://dmp.taobao.com/','portal'],['https://login.taobao.com/?s=secret','login'],
  ['https://dmp.taobao.com/another','changed'],[undefined,'login']
 ]){
  right.url=path;
  assert.deepEqual(await check(),{condition});
 }
 f.tabs.delete(right.id);
 assert.deepEqual(await check(),{condition:'changed'});
 assert.equal(f.calls.length,2);
 assert(!JSON.stringify(f.state).includes('spm=')&&!JSON.stringify(f.state).includes('测试花洒'));
 await assert.rejects(openReportTab(f.grant,'bi'));
});

test('automation keeps every scroll on the approved grant and original document, even after MV3 worker restart',async t=>{
 const f=fixture(t,'bi'),site='bi',session=randomUUID(),selector='默认报表';
 const read={op:'read',site,session,selector};
 const scroll={...read,op:'scroll',scroll:'down'};
 const first=await reportTabCommand(f.grant,read);
 assert.equal(first.condition,'ok');
 assert.deepEqual(first.tables,tables);
 assert.equal(first.section,'');
 assert.deepEqual(f.created,[{url:reportEntries.bi,windowId:5,active:false}]);
 const {reportTabCommand:again}=await import('../browser-connector/report-tabs.js?workerRestart');
 assert.equal((await again(f.grant,scroll)).condition,'ok');
 assert.equal(f.calls.at(-1).args[3],'down');
 for(const changed of [{workspace:'other'},{scope:'https://elsewhere.app.github.dev/'},{tabId:77}]){
  assert.deepEqual(await again({...f.grant,...changed},scroll),{condition:'changed'});
 }
 assert.deepEqual(await again(f.grant,{...scroll,session:randomUUID()}),{condition:'changed'});
 assert.deepEqual(await again(f.grant,{...scroll,selector:'首页'}),{condition:'changed'});
 await assert.rejects(again(f.grant,{...scroll,scroll:'left'}));
 await assert.rejects(again(f.grant,{...read,selector:'javascript:alert(1)'}));
 f.tabs.get(f.calls[0].id).doc=randomUUID();
 assert.deepEqual(await again(f.grant,scroll),{condition:'changed'});
 assert.equal(f.calls.length,2);
 assert.equal((await again(f.grant,read)).condition,'ok');
 assert.deepEqual(await again({...f.grant,approval:randomUUID()},scroll),{condition:'changed'});
 assert.deepEqual(await again(f.grant,scroll),{condition:'changed'});
 assert.equal((await again(f.grant,read)).condition,'ok');
 assert.deepEqual(await again(f.grant,{op:'release',site,session}),{released:true});
 assert.deepEqual(await again(f.grant,scroll),{condition:'changed'});
 assert.equal(f.tabs.size,1);
});

test('SYCM follows only approved menu indices, waits for the SPA and does not navigate a custom report',async t=>{
 const f=fixture(t,'sycm'),site='sycm',selector='市场排行';
 const [rank,market]=reportView(site,selector).routes;
 const read={site,selector,op:'read',session:randomUUID()};
 let waits=0;
 f.scan=tab=>{
  if(tab.url===reportEntries.sycm)return {condition:'next',index:1};
  if(tab.url===market.url)return {condition:'next',index:0};
  if(!waits++)return {condition:'loading'};
  return {condition:'ok',url:rank.url,tables,section:'市场排行'};
 };
 assert.deepEqual(await reportTabCommand(f.grant,read),{condition:'ok',url:rank.url,tables,section:'市场排行'});
 assert.deepEqual(f.created.map(tab=>tab.url),[reportEntries.sycm,market.url,rank.url]);
 assert.equal(f.calls.length,4);
 assert.equal((await reportTabCommand(f.grant,{op:'check',site})).condition,'ok');
 assert.equal(f.created.length,3);
 const custom={...f.grant,sites:[{site,endpoint:market.url,epoch:randomUUID()}]};
 assert.deepEqual(await reportTabCommand(custom,read),{condition:'changed'});
 assert.equal(f.calls.at(-1).args[2],'首页');
 f.scan=()=>({condition:'next',index:3});
 assert.deepEqual(await reportTabCommand(f.grant,read),{condition:'changed'});
 f.scan=()=>({condition:'ok',url:'https://sycm.taobao.com/private',tables});
 assert.deepEqual(await reportTabCommand(f.grant,read),{condition:'unavailable'});
 assert.equal(f.created.length,3);
});

test('a redirect during capture discards the page result and errors never expose the provider URL',async t=>{
 const f=fixture(t),site='dmp';
 await openReportTab(f.grant,site);
 assert.deepEqual(f.created,[{url:reportEntries.dmp,windowId:5,active:true}]);
 const read={op:'read',site,session:randomUUID(),selector:'首页'};
 f.scan=tab=>{
  const url=tab.url;
  tab.url='https://login.taobao.com/?secret=hidden';
  return {condition:'ok',url,tables};
 };
 assert.deepEqual(await reportTabCommand(f.grant,read),{condition:'changed'});
 f.scan=()=>{throw Error('https://login.taobao.com/?secret=hidden');};
 assert.deepEqual(await reportTabCommand(f.grant,read),{condition:'unavailable'});
});

test('an empty or permission-gated page cannot authorize a report and loading never repeats scroll',async t=>{
 const site='dmp',f=fixture(t),session=randomUUID(),selector='首页';
 const tab=f.create({url:reportEntries.dmp});
 const check=()=>reportTabCommand(f.grant,{op:'check',site});
 for(const condition of ['permission','region','login','empty','portal','unavailable']){
  f.scan=()=>({condition,tables,url:tab.url});
  assert.deepEqual(await check(),{condition});
 }
 f.scan=()=>({condition:'ok',url:tab.url,tables:[]});
 assert.deepEqual(await check(),{condition:'unavailable'});
 f.scan=()=>({condition:'ok',url:tab.url,tables});
 assert.equal((await reportTabCommand(f.grant,{op:'read',site,session,selector})).condition,'ok');
 f.scan=()=>({condition:'loading'});
 const scroll={op:'scroll',site,selector,session,scroll:'down'};
 assert.deepEqual(await reportTabCommand(f.grant,scroll),{condition:'loading'});
 assert.deepEqual(await reportTabCommand(f.grant,scroll),{condition:'changed'});
 assert.equal(f.calls.filter(row=>row.args[3]).length,1);
});

test('a report task follows its own signed-in popup then pins scroll to the resulting document',async t=>{
 const f=fixture(t),site='dmp',url=reportEntries.dmp;
 await openReportTab(f.grant,site);
 const opener=[...f.tabs.values()][0];
 opener.url='https://dmp.taobao.com/';
 const old=f.create({url:opener.url,openerTabId:opener.id});
 const log=[];
 let child;
 f.navigate=(tab,action)=>{
  if(action==='observe')return tab===opener?'enter-0':tab.url===url?'report':'rank-0';
  log.push([tab.id,action]);
  if(tab===opener){
   f.create({url,openerTabId:old.id,active:true});
   f.create({url,openerTabId:opener.id,windowId:10});
   child=f.create({url:'https://dmp.taobao.com/index_new.html#!/home',openerTabId:opener.id});
  }else if(tab===child)tab.url=url;
  return 'clicked';
 };
 const command={site,op:'read',selector:'搜索热门',session:randomUUID()};
 const phases=[];
 const read=await reportTabCommand(f.grant,command,{report:p=>phases.push(p)});
 assert.equal(read.condition,'ok');
 assert.deepEqual(log,[[opener.id,'enter-0'],[child.id,'rank-0']]);
 assert.deepEqual(phases,['enter','rank','table']);
 assert.equal(f.calls.at(-1).id,child.id);
 assert.equal(f.calls.at(-1).args[2],'搜索热门');
 assert.equal((await reportTabCommand(f.grant,{...command,op:'scroll',scroll:'down'})).condition,'ok');
 assert.equal(f.calls.at(-1).id,child.id);
 assert.equal(log.length,2);
});

test('a DMP click that leaves the portal unchanged cannot loop or produce evidence',async t=>{
 const f=fixture(t),site='dmp',clicks=[];
 await openReportTab(f.grant,site);
 const [tab]=f.tabs.values();
 tab.url='https://dmp.taobao.com/';
 f.navigate=(tab,action)=>{
  if(action==='observe')return 'enter-0';
  clicks.push(action);return 'clicked';
 };
 const result=await reportTabCommand(f.grant,{site,op:'check'});
 assert.deepEqual(result,{condition:'portal'});
 assert.deepEqual(clicks,['enter-0']);
 assert.deepEqual(f.actions,[{id:tab.id,url:reportEntries.dmp}]);
 assert.equal(f.calls.length,0);
});

test('DMP never follows an unbound popup or acts after a cancelled or revoked grant',async t=>{
 const f=fixture(t),site='dmp';
 await openReportTab(f.grant,site);
 const [tab]=f.tabs.values();
 tab.url='https://dmp.taobao.com/';
 let clicks=0;
 f.navigate=(tab,action)=>{
  if(action==='observe')return 'enter-0';
  clicks++;
  for(let i=0;i<2;i++)f.create({url:reportEntries.dmp,openerTabId:tab.id});
  return 'clicked';
 };
 const check=opts=>reportTabCommand(f.grant,{site,op:'check'},opts);
 assert.deepEqual(await check({authorize:async()=>{throw Error('revoked');}}),{condition:'unavailable'});
 assert.deepEqual(await check({signal:AbortSignal.abort()}),{condition:'changed'});
 assert.equal(clicks,0);
 assert.deepEqual(await check(),{condition:'ambiguous'});
 assert.equal(clicks,1);
 assert.equal(f.calls.length,0);
});

test('DMP hands a verification redirect to the operator without running the reader on a login page',async t=>{
 const f=fixture(t),site='dmp';
 await openReportTab(f.grant,site);
 const [tab]=f.tabs.values();
 tab.url='https://dmp.taobao.com/';
 let clicks=0;
 f.navigate=(target,action)=>{
  if(action==='observe')return 'enter-0';
  clicks++;
  target.url='https://dmp.taobao.com/login.htm?next=private';
  return 'clicked';
 };
 assert.deepEqual(await reportTabCommand(f.grant,{site,op:'check'}),{condition:'login'});
 assert.equal(clicks,1);
 assert.equal(f.calls.length,0);
 assert(!JSON.stringify(f.state).includes('private'));
});

for(const flag of ['frozen','discarded','unloaded']){
 test('SYCM wakes a '+flag+' tab, retires the stale handle and requires a new observation',async t=>{
  const f=await guidedTab(t),old=f.cursor().refs[0];
  const before=f.actions.length;
  if(flag==='unloaded')f.opener.status='unloaded';
  else f.opener[flag]=true;
  assert.deepEqual(await f.click(old),{condition:'changed'});
  assert.equal(f.clicks,0);
  assert.equal(f.cursor(),undefined);
  assert.deepEqual(f.actions.slice(before),[{id:f.opener.id,active:true}]);
  Object.assign(f.opener,{status:'complete',frozen:false,discarded:false,doc:randomUUID()});
  const fresh=await f.observe();
  assert.equal(fresh.condition,'ok');
  assert.notEqual(fresh.controls[0].ref,old);
  assert.deepEqual(await f.click(old),{condition:'changed'});
  assert.equal(f.clicks,0);
  f.reply=true;
  assert.equal((await f.click()).condition,'ok');
  assert.equal(f.clicks,1);
 });
}

test('a worker interrupted during authorization cannot replay the previous observation',async t=>{
 const f=await guidedTab(t),old=f.cursor();
 f.authorize=()=>{throw Error('grant expired');};
 await assert.rejects(f.click(old.refs[0]),/grant expired/);
 assert.equal(f.cursor(),undefined);
 const {reportTabCommand:restarted}=await import('../browser-connector/report-tabs.js?interrupted');
 const reply=await restarted(f.grant,{site:'sycm',op:'interact',session:old.session,selector:'市场排行',ref:old.refs[0]},
  {authorize:async()=>{}});
 assert.deepEqual(reply,{condition:'changed'});
 assert.equal(f.clicks,0);
 f.authorize=undefined;
 assert.equal((await f.observe()).condition,'ok');
 assert.notEqual(f.cursor().refs[0],old.refs[0]);
});

test('an authorization delay or a changed destination cannot extend the lifetime of a click',async t=>{
 const f=await guidedTab(t);
 f.authorize=()=>f.advance(180001);
 assert.equal((await f.click()).condition,'changed');
 assert.equal(f.clicks,0);
 f.authorize=undefined;
 assert.equal((await f.observe()).condition,'ok');
 f.authorize=()=>{f.opener.pendingUrl='https://example.org/';};
 assert.equal((await f.click()).condition,'changed');
 assert.equal(f.clicks,0);
});

test('a stalled injection expires without replaying the command, even after the tab resumes',async t=>{
 const f=await guidedTab(t);
 const old=f.cursor().refs[0];
 let request,actualClicks=0;
 t.mock.method(AbortSignal,'timeout',ms=>{
  const controller=new AbortController();
  queueMicrotask(()=>{f.advance(ms);controller.abort();});
  return controller.signal;
 });
 chrome.scripting.executeScript=input=>{request=input;return new Promise(()=>{});};
 const previous=globalThis.muyajuInteract;
 t.after(()=>{if(previous)globalThis.muyajuInteract=previous;else delete globalThis.muyajuInteract;});
 globalThis.muyajuInteract=()=>{actualClicks++;};
 assert.equal((await f.click(old)).condition,'loading');
 assert.equal(request.func.name,'interact');
 assert.equal(await request.func(...request.args),'loading');
 assert.equal(actualClicks,0);
 assert.equal((await f.click(old)).condition,'changed');
 assert.equal(f.cursor(),undefined);
});

test('生意参谋空白首屏和滚动外壳不能提前结束，菜单出现后沿用本页继续',async t=>{
 const f=await guidedTab(t);
 for(const scroll of [false,true]){
  const start=Date.now();
  f.project=screen=>{
   if(Date.now()-start<4000){
    screen.section=[];
    screen.controls=[];
    screen.scroll.down=scroll;
   }
  };
  const fresh=await f.observe();
  assert.equal(fresh.controls?.[0]?.label,'市场排行');
  assert.equal(f.clicks+f.scrolls,0);
  assert.equal(f.created.length,1);
  assert(Date.now()-start<6500);
 }
});

test('生意参谋等待菜单期间发现登录或验证就停止，不能重放或继续读取',async t=>{
 const f=await guidedTab(t),start=Date.now();
 f.project=screen=>{
  screen.controls=[];
  screen.section=[];
  if(Date.now()-start>=3300)screen.condition='login';
 };
 assert.deepEqual(await f.observe(),{condition:'login'});
 assert.equal(f.clicks+f.scrolls,0);
});

test('边界 BI 默认入口在授权后直接打开上新监控',async t=>{
 const f=fixture(t,'bi');
 f.grant.supervised=true;
 const session=randomUUID();
 const result=await reportTabCommand(f.grant,{site:'bi',session,op:'signIn'},{authorize:async()=>{}});
 assert.equal(result.opened,true);
 assert.deepEqual(f.created.map(t=>t.url),['https://muyajuweiyu.ecbis.cn/workTable/newMonitoring']);
});
