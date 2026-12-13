import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

test('paired bridge opens the approved search and returns its quotes without unrelated site permissions',async t=>{
 const previous=globalThis.chrome;
 t.after(()=>{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;});
 const pair={tabId:1,doc:'workbench',workspace:'sales',scope:'https://workbench.example/'};
 const sender={tab:{id:1,windowId:8},documentId:'workbench',frameId:0,url:pair.scope};
 const saved={pair},tabs=[],permissions=[];
 let internal,external;
 const rows=Array.from({length:12},(_,i)=>({title:'保温杯 '+i,price:12+i,url:'https://detail.1688.com/offer/'+(100+i)+'.html'}));
 globalThis.chrome={
  runtime:{onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  permissions:{contains:async({origins})=>{permissions.push(origins);return origins.every(origin=>origin==='https://s.1688.com/*');}},
  tabs:{query:async({windowId})=>tabs.filter(tab=>tab.windowId===windowId),create:async data=>{const tab={id:42,...data};tabs.push(tab);return tab;}},
  storage:{session:{get:async key=>structuredClone(key===null?saved:{[key]:saved[key]}),set:async data=>Object.assign(saved,structuredClone(data)),remove:async keys=>keys.forEach(key=>delete saved[key])}},
  scripting:{executeScript:async({target,func})=>{assert.equal(target.tabId,42);return [{documentId:'search-page',result:func.name==='readOfferCards'?rows:'ready'}];}}
 };
 await import('../browser-connector/worker.js');
 const send=(listener,cmd,from=sender)=>new Promise(resolve=>listener(cmd,from,resolve));
 const query='防漏保温杯',key=crypto.randomUUID();
 const open={op:'openSearch',workspace:pair.workspace,query,key};
 for(const from of [{...sender,tab:{id:2,windowId:8}},{...sender,documentId:'different-document'}]){
  assert((await send(internal,open,from)).error);
 }
 assert((await send(internal,{...open,workspace:'other'})).error);
 assert.equal(tabs.length,0);
 assert.equal((await send(external,{...open,op:'workspaceBrowser',action:'openSearch'})).value,true);
 assert.equal((await send(internal,open)).value,true);
 assert.deepEqual(permissions,[['https://s.1688.com/*']]);
 assert.equal(tabs.length,1);assert.equal(tabs[0].active,false);
 assert.equal(new URL(tabs[0].url).searchParams.get('keywords'),query);
 const read={op:'pick1688',workspace:pair.workspace,query,key};
 assert((await send(internal,{...read,workspace:'other'})).error);
 const result=await send(internal,read);
 assert.equal(result.value.phase,'complete');assert.deepEqual(result.value.rows,rows);
 const unrelated=await send(internal,{...read,key:crypto.randomUUID()});
 assert.equal(unrelated.value.phase,'unavailable');assert.equal(unrelated.value.rows,undefined);
});

test('remembered search permission only grants background 1688 searches to that active workbench and workspace',async t=>{
 const previous=globalThis.chrome;
 t.after(()=>{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;});
 const scope='https://console-test-3000.app.github.dev/workbench/',workspace='sales',goalId=crypto.randomUUID();
 const sender={tab:{id:2,windowId:10,active:true},documentId:'restored',url:scope+'#overview/goal/'+goalId,frameId:0};
 let external,grant={scope,workspace},allow=true;
 const tabs=[];
 globalThis.chrome={
  runtime:{getManifest:()=>({version:'1.9.0'}),onMessage:{addListener(){}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  permissions:{contains:async({origins})=>allow&&origins.every(host=>host==='https://s.1688.com/*')},
  storage:{session:{get:async()=>({})},local:{get:async()=>({searchGrant:grant})}},
  tabs:{query:async()=>tabs,create:async data=>{tabs.push(data);return data;}}
 };
 await import('../browser-connector/worker.js?remembered-search');
 const cmd={op:'workspaceBrowser',action:'openSearch',query:'抽拉水龙头',goalId,key:crypto.randomUUID(),workspace};
 const send=(args={},from={})=>new Promise(resolve=>{
  const result=external({...cmd,...args},{...sender,...from},resolve);
  if(result!==true)resolve({error:'ignored'});
 });
 for(const update of [{workspace:'other'},{goalId:'other'},{goalId:undefined},{action:'tabs'},{action:'fill'},{action:'read'},
    {action:'offerDetail',sku:'302'},{action:'cdpPreview'},{query:' '},{query:'a\nb'},{key:'x'}]){
  assert((await send(update)).error,JSON.stringify(update));
 }
 for(const update of [{url:scope+'#overview'},{url:sender.url.replace('.app.','-2.app.')},
   {url:sender.url.replace('/workbench/','/')},{tab:{...sender.tab,active:false}},{frameId:3},{tab:{...sender.tab,incognito:true}}]){
  assert((await send({},update)).error);
 }
 assert.deepEqual((await send({action:'status'})).value,{installed:true,paired:false,searchGranted:true,version:'1.9.0'});
 assert.equal((await send({action:'status',workspace:'other'})).value.searchGranted,false);
 allow=false;assert((await send()).error);
 assert.equal((await send({action:'status'})).value.searchGranted,false);
 allow=true;
 assert.equal(tabs.length,0);
 const replies=await Promise.all([send(),send(),send()]);
 assert(replies.every(r=>r.value===true));
 assert.equal((await send()).value,true);
 assert.equal(tabs.length,1);
 const url=new URL(tabs[0].url);
 assert.equal(url.host,'s.1688.com');
 assert.equal(url.searchParams.get('keywords'),cmd.query);
 assert.equal(tabs[0].active,false);
 grant=null;
 assert.equal((await send({action:'status'})).value.searchGranted,false);
 const result=await send({key:crypto.randomUUID()});
 assert.equal(result.requiresGrant,true);assert(result.error);
 assert.equal(tabs.length,1);
});

test('the extension popup saves and revokes only a task workspace and wakes the authorized document',async()=>{
 const source=await readFile(new URL('../browser-connector/pair.js',import.meta.url),'utf8');
 const nodes={},store={},notifications=[];
 const document={querySelector:id=>nodes[id]??={hidden:true,textContent:''}};
 const scope='https://demo-3000.app.github.dev/',workspace='demo-team';
 const current={scope,workspace,route:'#overview/goal/id-1',secure:true};
 let probe=current;
 const tab={id:4,incognito:false};
 const chrome={
  tabs:{query:async()=>[tab]},
  storage:{local:{get:async()=>({...store}),set:async v=>Object.assign(store,v),remove:async key=>delete store[key]},session:{get:async()=>({})}},
  scripting:{executeScript:async({target,func})=>{
   if(!target.documentIds)return [{documentId:'tab-doc',result:probe}];
   notifications.push([target.tabId,...target.documentIds,func.toString().includes('commerce-cloud-ready')]);
  }}
 };
 const open=()=>runInNewContext(source,{document,chrome,URL});
 open();
 for(const bad of [{secure:false},{scope:'https://demo.app.github.dev.bad.test/'},{scope:'https://2760932471-ai.github.io/another/'},
  {workspace:''},{route:'#overview'},{route:'#overview/goal/'},{route:'#overview/goal/123?token=abc'}]){
  probe={...current,...bad};await nodes['#allow-search'].onclick();assert.equal(store.searchGrant,undefined);
 }
 probe=current;tab.incognito=true;await nodes['#allow-search'].onclick();
 assert.equal(store.searchGrant,undefined);assert.equal(notifications.length,0);
 tab.incognito=false;await nodes['#allow-search'].onclick();
 assert.deepEqual(structuredClone(store),{searchGrant:{scope,workspace}});
 assert.deepEqual(notifications,[[4,'tab-doc',true]]);
 nodes['#forget-search'].hidden=true;
 open();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(nodes['#forget-search'].hidden,false);
 await nodes['#forget-search'].onclick();
 assert.deepEqual(store,{});assert.equal(nodes['#forget-search'].hidden,true);
});
