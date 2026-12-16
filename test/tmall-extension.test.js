import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {tmallSearchUrl} from '../src/workforce/consumer-evidence.js';
import {browserTools} from '../src/browser/protocol.js';
import {validateToolOutput} from '../src/connectors-mcp.js';

const manifest=JSON.parse(await readFile(new URL('../browser-connector/manifest.json',import.meta.url)));
const scope='https://shop-3000.app.github.dev/',workspace='my-workspace',goalId=crypto.randomUUID();
const origins=['https://list.tmall.com/*','https://detail.tmall.com/*',scope+'*'];
const product='https://detail.tmall.com/item.htm?id=16801';
const search=tmallSearchUrl('花洒');
const snapshot='workbench_browser_snapshot',release='workbench_browser_release',act='workbench_browser_action';
const store=()=>{
 const data={};
 return {data,get:async k=>({[k]:structuredClone(data[k])}),set:async v=>Object.assign(data,structuredClone(v)),remove:async k=>delete data[k]};
};
async function fixture(t){
 const initial=globalThis.chrome;
 t.after(()=>{if(initial)globalThis.chrome=initial;else delete globalThis.chrome;});
 let external,internal,number=10;
 const tabs=new Map(),session=store(),local=store();
 local.data.searchGrant={scope,workspace};
 const live={scope,workspace,hash:'#ai-config/connectors'};
 const page={tab:{id:1,windowId:8},documentId:'wb-document',frameId:0,url:scope+'#overview/home'};
 const state={allowed:false,blocked:'',redirect:'',actions:0};
 const chrome=globalThis.chrome={
  runtime:{getManifest:()=>manifest,getURL:path=>'chrome-extension://fake/'+path,
   onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  storage:{session,local},
  permissions:{contains:async p=>state.allowed&&JSON.stringify(p.origins)===JSON.stringify(origins)},
  tabs:{
   create:async input=>{
    const tab={...input,id:++number,status:'complete'};
    if(!input.active&&state.redirect)tab.url=state.redirect;
    tabs.set(tab.id,tab);return tab;
   },
   get:async id=>{if(id===page.tab.id)return {...page.tab,active:state.foreground};if(!tabs.has(id))throw Error('closed');return tabs.get(id);},
   update:async(id,opts)=>{if(opts.active)state.activated=id;},remove:async id=>tabs.delete(id)
  },
  scripting:{executeScript:async({target,func,args})=>{
   if(target.tabId===1){
    assert.deepEqual(target.documentIds,[state.documentId||'wb-document']);
    assert.equal(func.name,'currentWorkBench');
    return [{result:{...live}}];
   }
   const tab=tabs.get(target.tabId);
   assert(!tab.active&&tab.windowId===8);
   assert.equal(func.name,'readTmallPage');
   const [options]=args;
   assert.equal(options.entryUrl,tab.url);
   if(state.redirectDuringRead){tab.url=state.redirectDuringRead;throw Error('Frame navigated');}
   if(options.probe){
    state.probes=(state.probes||0)+1;
    const result={readable:!state.blocked&&!state.empty};
    if(!result.readable)result.reason=state.empty?'unreadable':state.blocked.includes('登录')?'login':'verification';
    state.afterProbe?.(tab);
    return [{result}];
   }
   if(options.action){state.actions++;assert.deepEqual(target.documentIds,['tmall-document']);}
   return [{documentId:'tmall-document',result:{text:'',blocked:state.blocked,controls:[],tables:
    state.blocked?[]:options.entryUrl===search?[[['商品标题','天猫链接'],['花洒',product]]]:[[['评价内容','SKU','日期'],['接头漏水','单头','2026-12-11']]]}}];
  }}
 };
 await import('../browser-connector/worker.js?tmall='+crypto.randomUUID());
 const send=(action,args={},from={})=>new Promise(resolve=>{
  if(external({op:'tmallBrowser',action,workspace,...args},{...page,...from},resolve)!==true)resolve({error:'ignored'});
 });
 const call=(tool,args,extras={})=>send('call',{goalId,tool,args,...extras});
 const confirm=(op,tab,from={})=>new Promise(resolve=>internal({op,id:new URL(tab.url).searchParams.get('request')},
  {tab,url:tab.url,frameId:0,...from},resolve));
 const connect=async()=>{
  assert((await send('authorize')).confirmationRequired);
  const tab=tabs.get(number);
  assert.deepEqual((await confirm('searchGrantReview',tab)).value,{scope,workspace,tmallOrigins:origins});
  state.allowed=true;
  assert((await confirm('approveSearch',tab)).value.approved);
  live.hash='#overview/goal/'+goalId+'/steps';
 };
 return {call,send,connect,confirm,state,local,tabs,live,session};
}

test('Tmall requires a separate user grant with the two site permissions and a live workbench document',async t=>{
 assert(origins.slice(0,2).every(origin=>manifest.optional_host_permissions.includes(origin)&&!manifest.host_permissions.includes(origin)));
 const {send,confirm,state,local,tabs,live}=await fixture(t);
 assert.equal((await send('status')).ready,false);
 for(const from of [{frameId:1},{url:'https://evil.app.github.dev.evil/'},{tab:{id:1,incognito:true}}])
  assert((await send('authorize',{},from)).error);
 assert.equal(tabs.size,0);
 assert((await send('authorize')).confirmationRequired);
 assert.equal((await send('status',{awaitingConsent:true})).pending,true);
 const prompt=tabs.get(11);
 assert((await confirm('approveSearch',prompt)).error);
 assert.deepEqual((await confirm('searchGrantReview',prompt)).value.tmallOrigins,origins);
 assert((await confirm('approveSearch',prompt)).error);
 state.allowed=true;
 assert((await confirm('approveSearch',prompt,{tab:{id:39}})).error);
 live.workspace='other';
 assert((await confirm('approveSearch',prompt)).error);
 live.workspace=workspace;
 assert((await confirm('approveSearch',prompt)).value.approved);
 assert((await confirm('approveSearch',prompt)).error);
 assert.deepEqual(await send('status'),{version:manifest.version,installed:true,ready:true});
 assert.equal((await send('status',{workspace:'other'})).ready,false);
 assert.equal((await send('status',{}, {url:scope+'other/'})).ready,false);
 state.allowed=false;
 assert.equal((await send('status')).ready,false);
 state.allowed=true;
 assert.equal((await send('revoke')).ready,false);
 assert.equal((await send('status')).ready,false);
 assert.deepEqual(local.data,{searchGrant:{scope,workspace}});
});

test('cancelled Tmall consent is reported to the waiting workbench without granting access',async t=>{
 const {send,confirm,tabs}=await fixture(t);
 assert((await send('authorize')).confirmationRequired);
 const prompt=tabs.get(11);
 await confirm('searchGrantReview',prompt);
 assert.equal((await send('status',{awaitingConsent:true})).pending,true);
 assert.equal((await confirm('cancelSearch',prompt)).value.approved,false);
 const status=await send('status',{awaitingConsent:true});
 assert.equal(status.pending,false);
 assert.equal(status.ready,false);
});

test('extension consent asks for Tmall hosts only following explicit approval and handles declining them',async()=>{
 const source=await readFile(new URL('../browser-connector/authorize.js',import.meta.url),'utf8');
 const fields={},paragraphs=[{},{}],ops=[];
 const document={querySelector:q=>fields[q]??={},querySelectorAll:()=>paragraphs};
 let allow=false,calls=0;
 const chrome={runtime:{sendMessage:({op},cb)=>{ops.push(op);cb({value:{tmallOrigins:origins,scope,workspace}});}},
  permissions:{request:async req=>{calls++;assert.deepEqual(req.origins,origins);return allow;}}};
 runInNewContext(source,{document,chrome,URLSearchParams,location:{search:'?request=auth'},window:{close(){}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(document.title,/天猫/);assert.equal(calls,0);
 await fields['#approve'].onclick();
 assert.deepEqual(ops,['searchGrantReview']);
 allow=true;await fields['#approve'].onclick();
 assert.deepEqual(ops,['searchGrantReview','approveSearch']);
});

test('Tmall agent uses task-bound tabs, validates targets, releases only its own tabs and never persists reviews',async t=>{
 const {call,connect,tabs,live,session}=await fixture(t);
 const query={sessionId:'s1',entryUrl:search,reviewMode:'tmall_search'};
 const item={sessionId:'s2',entryUrl:product,reviewMode:'tmall'};
 assert((await call(snapshot,query)).error);
 await connect();
 for(const input of [{...query,entryUrl:search+'&extra=1'},{...query,entryUrl:tmallSearchUrl('花洒')+'%3C'},
   {...item,entryUrl:product+'&id=345'},{...item,entryUrl:product.replace('detail.','fake.')},{...item,reviewMode:'tmall_search'}])
  assert((await call(snapshot,input)).error);
 assert((await call(snapshot,item,{goalId:'another'})).error);
 live.workspace='different';
 assert((await call(snapshot,item)).error);
 live.workspace=workspace;
 assert.equal(tabs.size,1);
 const list=(await call(snapshot,query)).value;
 validateToolOutput(list,browserTools[0].outputSchema);
 assert.equal(list.tables[0][1][1],product);
 assert.equal(tabs.size,2);
 assert(!(await call(release,{sessionId:'other'})).value.released);
 assert((await call(release,{sessionId:'s1'})).value.released);
 assert.equal(tabs.size,1);
 const page=(await call(snapshot,item)).value;
 validateToolOutput(page,browserTools[0].outputSchema);
 assert.equal(page.tables[0][1][0],'接头漏水');
 const scroll={sessionId:item.sessionId,snapshotId:page.snapshotId,commandId:'c1',action:'scroll',value:'down'};
 assert((await call(act,{...scroll,action:'fill'})).error);
 assert((await call(act,{...scroll,action:'click',ref:'#buy'})).error);
 const next=(await call(act,scroll)).value;
 validateToolOutput(next,browserTools[1].outputSchema);
 assert.notEqual(page.snapshotId,next.snapshotId);
 assert((await call(act,scroll)).error);
 assert((await call(act,{...scroll,snapshotId:next.snapshotId})).error);
 assert.doesNotMatch(JSON.stringify(session.data),/接头漏水|单头/);
 const tab=[...tabs.values()].find(tab=>tab.url===product);
 tab.url=product+'0';
 assert((await call(act,{...scroll,snapshotId:next.snapshotId,commandId:'c2'})).error);
 await call(release,{sessionId:item.sessionId});
 assert(tabs.has(tab.id));
});

test('manual verification wakes the owning task only on its unchanged item, once, and reuses the operator tab',async t=>{
 const {connect,state,tabs,call,send,live}=await fixture(t);
 await connect();
 state.foreground=true;
 const params={entryUrl:product,reviewMode:'tmall',sessionId:'manual'};
 state.blocked='请在 Chrome 完成验证';
 const blocked=await call(snapshot,params);
 const target=[...tabs.values()].find(tab=>tab.url===product);
 assert.equal(state.activated,target.id);
 assert(blocked.challenge);
 const probe=(extra={})=>send('check',{goalId,challenge:blocked.challenge,...extra});
 assert.deepEqual(await probe({challenge:'different'}),{readable:false});
 await call(release,{sessionId:'manual'});
 assert.deepEqual(await probe(),{readable:false});
 assert.deepEqual(await probe({show:true}),{readable:false,waiting:true,reason:'verification'});
 state.blocked='';
 target.url=product+'9';
 assert.deepEqual(await probe(),{readable:false});
 target.url='https://login.taobao.com/';
 assert.deepEqual(await probe(),{readable:false});
 assert.deepEqual(await probe({show:true}),{readable:false,waiting:true,reason:'redirect'});
 target.url=product;
 target.windowId++;
 assert.deepEqual(await probe(),{readable:false});
 target.windowId--;
 assert.equal(state.probes,2);
 assert.deepEqual(await probe(),{readable:false});
 assert.deepEqual(await probe({show:true}),{readable:false,expired:true});
 state.foreground=false;
 state.blocked='请在 Chrome 完成验证';
 const again=await call(snapshot,{...params,sessionId:'manual2'});
 assert.equal(state.activated,target.id);
 await call(release,{sessionId:'manual2'});
 state.blocked='';
 live.workspace='changed';
 assert((await probe({challenge:again.challenge})).error);
 live.workspace=workspace;
 assert.deepEqual(await probe({challenge:again.challenge}),{readable:true});
 assert.deepEqual(await probe({challenge:again.challenge}),{readable:false});
 assert.deepEqual(await probe({challenge:again.challenge,show:true}),{readable:true});
 const count=tabs.size;
 const read=await call(snapshot,{...params,sessionId:'fresh'});
 assert.equal(read.value.tables[0][1][0],'接头漏水');
 assert.equal(tabs.size,count);
 await call(release,{sessionId:'fresh'});
 assert.equal(tabs.size,count);
 assert.equal(state.actions,0);
 assert.deepEqual(await probe({challenge:again.challenge,show:true}),{readable:false,expired:true});
});

test('manual checks wait for redirects, pending navigation and actual controls without injecting into login or unrelated pages',async t=>{
 const {connect,state,tabs,call,send,session}=await fixture(t);
 await connect();
 state.redirect='https://login.taobao.com/auth?tracking=private-login';
 const params={entryUrl:product,reviewMode:'tmall',sessionId:'verify-redirect'};
 const {challenge}=await call(snapshot,params);
 assert(challenge);
 await call(release,{sessionId:params.sessionId});
 const probe=()=>send('check',{goalId,challenge,show:true});
 const target=[...tabs.values()].find(tab=>tab.url===state.redirect);
 const waiting=reason=>({readable:false,waiting:true,reason});
 state.activated=null;
 assert.deepEqual(await send('check',{goalId,challenge}),{readable:false});
 assert.equal(state.activated,null);
 assert.deepEqual(await send('check',{goalId,challenge:'wrong',show:true}),{readable:false,expired:true});
 assert.equal(state.activated,null);
 assert.deepEqual(await probe(),waiting('redirect'));
 assert.equal(state.activated,target.id);
 assert.equal(target.url,state.redirect);
 assert.doesNotMatch(JSON.stringify(session.data),/private-login|login.taobao.com/);
 target.url=product;
 target.pendingUrl='https://login.taobao.com/';
 assert.deepEqual(await probe(),waiting('loading'));
 delete target.pendingUrl;
 target.status='loading';
 assert.deepEqual(await probe(),waiting('loading'));
 target.status='complete';
 target.url=product+'1';
 assert.deepEqual(await probe(),waiting('redirect'));
 assert.equal(state.probes,undefined);
 target.url=product;
 state.blocked='登录';
 assert.deepEqual(await probe(),waiting('login'));
 state.blocked='';
 state.empty=true;
 assert.deepEqual(await probe(),waiting('unreadable'));
 state.empty=false;
 state.afterProbe=tab=>tab.url=product+'1';
 assert.deepEqual(await probe(),waiting('redirect'));
 target.url=product;
 state.afterProbe=null;
 assert.deepEqual(await probe(),{readable:true});
 tabs.delete(target.id);
 assert.deepEqual(await probe(),{readable:false,expired:true});
 assert.equal(tabs.size,1);
 assert.equal(state.actions,0);
});

test('a redirect during the first read remains bound to the original workbench document',async t=>{
 const {connect,state,tabs,call,send}=await fixture(t);
 await connect();
 state.redirectDuringRead='https://login.taobao.com/';
 const params={entryUrl:product,reviewMode:'tmall',sessionId:'race'};
 const {challenge}=await call(snapshot,params);
 assert(challenge);
 await call(release,{sessionId:params.sessionId});
 state.activated=null;
 const target=[...tabs.values()].find(tab=>tab.url===state.redirectDuringRead);
 state.documentId='reloaded';
 assert.deepEqual(await send('check',{goalId,challenge,show:true},{documentId:state.documentId}),{readable:false,expired:true});
 assert.equal(state.activated,null);
 assert.equal(state.probes,undefined);
 assert.equal(target.url,state.redirectDuringRead);
 state.documentId='wb-document';
 assert.deepEqual(await send('check',{goalId,challenge,show:true}),{readable:false,waiting:true,reason:'redirect'});
 assert.equal(state.activated,target.id);
 assert.equal(state.probes,undefined);
});

test('a search challenge does not replace the already verified product tab for the same task',async t=>{
 const {connect,state,tabs,call,send}=await fixture(t);
 await connect();
 const item={entryUrl:product,reviewMode:'tmall'};
 const query={entryUrl:search,reviewMode:'tmall_search'};
 const verify=async(params,sessionId)=>{
  state.blocked='请完成验证';
  const {challenge}=await call(snapshot,{...params,sessionId});
  await call(release,{sessionId});
  state.blocked='';
  assert.deepEqual(await send('check',{goalId,challenge}),{readable:true});
 };
 await verify(item,'item-check');
 await verify(query,'search-check');
 const count=tabs.size;
 for(const [params,sessionId] of [[query,'search-retry'],[item,'item-retry']]){
  const {value}=await call(snapshot,{...params,sessionId});
  assert.equal(value.url,params.entryUrl);
  assert.equal(tabs.size,count);
  await call(release,{sessionId});
  assert.equal(tabs.size,count);
 }
 assert.equal(state.actions,0);
});

test('revoking the grant invalidates verified Tmall tabs even after a fresh approval',async t=>{
 const {connect,state,tabs,call,send,live}=await fixture(t);
 await connect();
 const params={entryUrl:product,reviewMode:'tmall',sessionId:'revoked'};
 state.blocked='需要验证';
 const {challenge}=await call(snapshot,params);
 await call(release,{sessionId:params.sessionId});
 state.blocked='';
 assert.deepEqual(await send('check',{goalId,challenge}),{readable:true});
 await send('revoke');
 live.hash='#ai-config/connectors';
 await connect();
 assert.deepEqual(await send('check',{goalId,challenge,show:true}),{readable:false,expired:true});
 const count=tabs.size;
 assert((await call(snapshot,{...params,sessionId:'new-approval'})).value);
 assert.equal(tabs.size,count+1);
});

test('Tmall login and challenge tabs stay open for manual completion',async t=>{
 const {connect,state,tabs,call}=await fixture(t);
 await connect();
 const sessionId='needs-user';
 const params={entryUrl:product,reviewMode:'tmall',sessionId};
 state.blocked='请在 Chrome 登录天猫';
 const blocked=await call(snapshot,params);
 assert.match(blocked.value.blocked,/登录/);
 await call(release,{sessionId});
 assert.equal(tabs.size,2);
 state.redirect='https://login.taobao.com/';
 assert.match((await call(snapshot,params)).error,/验证/);
 await call(release,{sessionId});
 assert.equal(tabs.size,3);
 assert.equal(state.actions,0);
});
