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

test('remembered search permission only grants background 1688 searches to the authorized workbench and workspace',async t=>{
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
   {url:sender.url.replace('/workbench/','/')},{frameId:3},{tab:{...sender.tab,incognito:true}}]){
  assert((await send({},update)).error);
 }
 assert.deepEqual((await send({action:'status'})).value,{installed:true,paired:false,searchGranted:true,version:'1.9.0'});
 assert.equal((await send({action:'status',workspace:'other'})).value.searchGranted,false);
 allow=false;assert((await send()).error);
 assert.equal((await send({action:'status'})).value.searchGranted,false);
 allow=true;
 assert.equal(tabs.length,0);
 const replies=await Promise.all([send(),send(),send({},{tab:{...sender.tab,active:false}})]);
 assert(replies.every(r=>r.value===true));
 assert.equal((await send()).value,true);
 assert.equal(tabs.length,1);
 const url=new URL(tabs[0].url);
 // A single-page workbench can switch from creation to a goal without
 // navigating the document. The live browser tab must still match this goal.
 const old={url:scope+'#overview/new',tab:{...sender.tab,url:sender.url}};
 assert.equal((await send({action:'status'},old)).value.searchGranted,true);
 const cup={key:crypto.randomUUID(),query:'杯子 不锈钢真空保温杯'};
 assert.equal((await send(cup,old)).value,true);
 assert.equal(new URL(tabs[1].url).searchParams.get('keywords'),cup.query);
 for(const live of [scope+'#overview/goal/other',scope+'#ai-config/connectors',sender.url.replace('/workbench/','/')]){
  const blocked=await send(cup,{tab:{...sender.tab,url:live}});
  assert.equal(blocked.code,'task_mismatch');
  assert.equal(blocked.requiresGrant,false);
 }
 assert.equal((await send({...cup,workspace:'other'},old)).requiresGrant,true);
 assert.equal((await send({key:'invalid'})).requiresGrant,false);
 tabs.pop();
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

test('connect 1688 before there is a goal, confirm in a bound extension tab, reuse or revoke per workspace',async t=>{
 const previous=globalThis.chrome;
 t.after(()=>{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;});
 let external,internal,nonce=5;
 const scope='https://test-3000.app.github.dev/',workspace='demo-team';
 const config={tab:{id:1,windowId:3,active:true},frameId:0,url:scope+'#ai-config/connectors',documentId:'doc'};
 const tabs=new Map();
 const store=()=>{
  const values={};
  return {get:async key=>({[key]:structuredClone(values[key])}),set:async obj=>Object.assign(values,structuredClone(obj)),remove:async key=>delete values[key]};
 };
 globalThis.chrome={
  runtime:{getURL:path=>'chrome-extension://test/'+path,getManifest:()=>({version:'1.9.1'}),
   onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  permissions:{contains:async({origins})=>origins.every(host=>host==='https://s.1688.com/*')},
  storage:{session:store(),local:store()},
  tabs:{query:async()=>[...tabs.values()],get:async id=>tabs.get(id),update:async()=>{},
   create:async data=>{const tab={...data,id:++nonce};tabs.set(tab.id,tab);return tab;}}
 };
 await import('../browser-connector/worker.js?preflight-consent');
 const send=(action,from=config,extra={})=>new Promise(resolve=>{
  if(external({op:'workspaceBrowser',action,workspace,...extra},from,resolve)!==true)resolve({error:'ignored'});
 });
 const confirm=(op,tab,extra={})=>new Promise(resolve=>internal({op,id:new URL(tab.url).searchParams.get('request')},
  {tab,url:tab.url,frameId:0,...extra},resolve));
 assert.equal((await send('status')).value.searchGranted,false);
 assert((await send('connectSearch',{...config,url:scope+'#overview/home'})).error);
 assert((await send('connectSearch',{...config,frameId:1})).error);
 assert.equal((await send('connectSearch')).value.confirmationRequired,true);
 const first=tabs.get(6);
 assert((await confirm('approveSearch',first)).error);
 assert((await confirm('searchGrantReview',first,{url:config.url})).error);
 assert.deepEqual((await confirm('searchGrantReview',first)).value,{scope,workspace});
 assert((await confirm('approveSearch',first,{tab:{id:77}})).error);
 assert.equal((await send('status')).value.searchGranted,false);
 await send('connectSearch');assert.equal(tabs.size,1);
 tabs.delete(first.id);
 await send('connectSearch');const second=tabs.get(7);
 assert((await confirm('approveSearch',first)).error);
 await confirm('searchGrantReview',second);
 assert.equal((await confirm('cancelSearch',second)).value.approved,false);
 assert.equal((await send('status')).value.searchGranted,false);
 await send('connectSearch');const last=tabs.get(8);
 await confirm('searchGrantReview',last);
 assert.equal((await confirm('approveSearch',last)).value.approved,true);
 assert((await confirm('approveSearch',last)).error);
 assert.deepEqual((await send('status')).value,{installed:true,version:'1.9.1',paired:false,searchGranted:true});
 for(const goalId of ['task1','task2']){
  const page={...config,tab:{id:nonce+40,windowId:3},documentId:goalId,url:scope+'#overview/goal/'+goalId+'/steps'};
  assert.equal((await send('openSearch',page,{key:crypto.randomUUID(),goalId,query:'保温杯'})).value,true);
 }
 assert.equal([...tabs.values()].filter(tab=>tab.url.includes('s.1688.com')).length,2);
 await send('revokeSearch',config,{workspace:'other'});
 assert.equal((await send('status')).value.searchGranted,true);
 await send('revokeSearch');assert.equal((await send('status')).value.searchGranted,false);
});

test('native 1688 search keeps its original tab through verification and rejects stale documents, tasks and workspace changes',async t=>{
 const previous=globalThis.chrome;
 t.after(()=>{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;});
 const scope='https://store-3000.app.github.dev/workbench/',workspace='shop',goalId='order-a',windowId=2;
 const current={scope,workspace,route:'#overview/goal/'+goalId};
 const sender={tab:{id:1,windowId},documentId:'first',url:scope+'#overview/new',frameId:0};
 const saved={},opened=[],focused=[];
 let external,documentId=sender.documentId,authorized=true;
 globalThis.chrome={
  runtime:{getManifest:()=>({version:'1.13.10'}),onMessage:{addListener(){}},onMessageExternal:{addListener:f=>{external=f;}}},
  permissions:{contains:async({origins})=>authorized&&origins.includes('https://s.1688.com/*')&&origins.includes('https://store-3000.app.github.dev/*')},
  storage:{session:{get:async()=>structuredClone(saved),set:async data=>Object.assign(saved,structuredClone(data)),remove:async key=>delete saved[key]},
   local:{get:async()=>({searchGrant:{scope,workspace}})}},
  tabs:{get:async id=>id===1?{...sender.tab,url:scope+current.route}:opened.find(t=>t.id===id),
   query:async()=>opened.filter(t=>t.url?.startsWith('https://s.1688.com/')),
   create:async data=>{const tab={...data,id:opened.length+2};opened.push(tab);return tab;},
   update:async(id,data)=>{assert.equal(data.active,true);focused.push(id);}},
  scripting:{executeScript:async({target})=>{
   assert.equal(target.tabId,1);
   return target.documentIds?.[0]===documentId?[{result:current}]:[];
  }}
 };
 await import('../browser-connector/worker.js?native-supply');
 const cmd={op:'workspaceBrowser',action:'openSearch',query:'手持花洒',goalId,key:crypto.randomUUID(),workspace,native:true};
 const send=(update={})=>new Promise(resolve=>external({...cmd,...update},sender,resolve));
 assert.equal((await send()).value,true);
 assert.equal(opened.length,1);
 delete opened[0].url; // Chrome hides a cross-origin verification URL.
 assert.equal((await send({focus:true})).value,true);
 assert.deepEqual(focused,[2]);
 assert.equal(opened.length,1);
 assert((await send({query:'水槽'})).error);
 assert.equal((await send({op:'pick1688',native:false})).phase,'unavailable');
 current.route='#overview/goal/order-b';
 assert.equal((await send()).code,'task_mismatch');
 assert((await send({goalId:'order-b'})).error);
 current.route='#overview/goal/'+goalId;
 current.workspace='another';
 assert.equal((await send()).code,'task_mismatch');
 current.workspace=workspace;
 documentId='second';
 assert.equal((await send()).code,'task_mismatch');
 authorized=false;
 assert.equal((await send()).requiresGrant,true);
 assert.equal(opened.length,1);
});
