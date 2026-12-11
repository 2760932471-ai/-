import test from 'node:test';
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
