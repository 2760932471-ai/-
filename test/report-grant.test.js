import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {reportMessage} from '../browser-connector/report-worker.js';
import {reportGrant,reportApproval} from '../browser-connector/report-grant.js';
import {reportSites} from '../src/browser/report-sites.js';

const manifest=JSON.parse(await readFile(new URL('../browser-connector/manifest.json',import.meta.url)));
function fixture(t,scope='https://store-3000.app.github.dev/'){
 const saved=globalThis.chrome;
 t.after(()=>{if(saved)globalThis.chrome=saved;else delete globalThis.chrome;});
 const store=()=>{
  const data={};
  return {data,async get(k){return {[k]:structuredClone(data[k])};},async set(changes){Object.assign(data,structuredClone(changes));},
   async remove(k){delete data[k];}};
 };
 const session=store(),local=store(),permissions=new Set(),tabs=new Map();
 const workspace='report-team',live={scope,workspace};
 const plan={id:crypto.randomUUID(),sites:reportSites.map(({site,endpoint})=>({site,endpoint,epoch:'first',loginUrl:'https://login.taobao.com/member/login.jhtml'}))};
 const sender={frameId:0,tab:{id:1,windowId:4},documentId:'workbench',url:scope+'#ai-config/skills/browser.investigate'};
 const calls=[];
 let serial=2;
 globalThis.chrome={runtime:{getURL:path=>'chrome-extension://test/'+path},storage:{session,local},
  permissions:{contains:async ({origins})=>origins.every(o=>permissions.has(o))},
  scripting:{executeScript:async ({target})=>{
   assert.deepEqual(target,{tabId:1,documentIds:['workbench']});
   return [{result:live}];
  }},
  tabs:{async create(input){tabs.set(++serial,{...input,id:serial});},async update(id){calls.push(id);},async get(id){return tabs.get(id);}}};
 const call=(action='status',fields={},from=sender)=>reportGrant({workspace,plan,action,...fields},from);
 const request=async site=>{
  const {confirmationRequired,approval}=await call('authorize',{site});
  assert(confirmationRequired);
  const tab=tabs.get(serial);
  const page={tab,url:tab.url,frameId:0,documentId:'review-'+serial};
  const send=(action,sites,from=page)=>reportApproval({action,id:approval,sites},from);
  return {approval,page,send};
 };
 return {scope,workspace,plan,live,sender,permissions,request,call,local,session,calls,tabs};
}
const chosen=review=>review.sites.filter(row=>row.selected).map(row=>row.site);
const permitted=result=>result.sites.map(row=>row.site);
const allow=(permissions,review)=>{
 permissions.add(review.origin);
 for(const row of review.sites)if(row.selected)permissions.add(row.origin);
};
test('Chrome report access is opt-in, workspace bound and checked against the live document on every use',async t=>{
 const {scope,plan,sender,live,request,call,permissions,calls,local}=fixture(t);
 for(const host of ['dmp.taobao.com','dmp.alimama.com','sycm.taobao.com','*.ecbis.cn']){
  assert(manifest.optional_host_permissions.includes('https://'+host+'/*'));
  assert(!manifest.host_permissions.includes('https://'+host+'/*'));
 }
 assert(!manifest.permissions.includes('cookies'));
 assert.deepEqual(await call(),{sites:[]});
 const {page,approval,send}=await request('dmp');
 assert.equal((await call('status',{pending:approval})).pending,true);
 await assert.rejects(send('approve',['dmp']));
 await assert.rejects(send('review',undefined,sender));
 const review=await send('review');
 assert.deepEqual(chosen(review),['dmp']);
 assert.equal(review.origin,scope+'*');
 assert(!JSON.stringify(review).includes('login.taobao.com'));
 await assert.rejects(send('approve',['dmp']),/允许/);
 allow(permissions,review);
 await assert.rejects(send('approve',['dmp'],{...page,documentId:'changed'}));
 await assert.rejects(send('approve',['dmp','dmp']));
 await assert.rejects(send('approve',['dmp','bi']));
 live.workspace='other';
 await assert.rejects(send('approve',['dmp']),/已切换/);
 live.workspace='report-team';
 assert.deepEqual(await send('approve',['dmp']),{approved:true});
 await assert.rejects(send('approve',['dmp']),/失效/);
 const grant=await call('status',{pending:approval});
 assert.equal(grant.approval,approval);
 assert(Number.isFinite(Date.parse(grant.authorizedAt)));
 assert.equal(grant.pending,false);
 assert.deepEqual(permitted(grant),['dmp']);
 assert(!JSON.stringify(local.data).includes('login.taobao.com'));
 assert.deepEqual(calls,[sender.tab.id]);
 sender.url=scope+'#overview/goal/test';
 assert.equal((await call('command',{site:'dmp'})).device,grant.device);
 assert.deepEqual(await call('status',{workspace:'default'}),{sites:[]});
 assert.deepEqual(await call('status',{plan:{...plan,id:crypto.randomUUID()}}),{sites:[]});
 assert.deepEqual(await call('status',{}, {...sender,url:scope+'other/'}),{sites:[]});
 live.scope='https://other.app.github.dev/';
 await assert.rejects(call('command'),/已切换/);
 live.scope=scope;
 plan.sites.find(row=>row.site==='dmp').epoch=crypto.randomUUID();
 assert.deepEqual(await call(),{sites:[]});
});
test('updating a grant selects previously authorized sites, respects per-site revocation and invalidates stale prompts',async t=>{
 const {request,call,permissions,plan,tabs}=fixture(t,'http://localhost:3341/');
 const first=await request('bi'),review=await first.send('review');
 assert.equal(review.origin,'http://localhost/*');
 assert.deepEqual(chosen(review),['bi']);
 assert.equal(review.sites.find(row=>row.site==='bi').origin,'https://muyajuweiyu.ecbis.cn/*');
 allow(permissions,review);
 await first.send('approve',['bi']);
 const initial=await call();
 const second=await request('dmp'),updated=await second.send('review');
 assert.deepEqual(chosen(updated),['bi','dmp']);
 allow(permissions,updated);
 await second.send('approve',['bi','dmp']);
 const grant=await call();
 assert.equal(initial.device,grant.device);
 assert.notEqual(initial.approval,grant.approval);
 permissions.delete('https://dmp.taobao.com/*');
 assert.deepEqual(permitted(await call()),['bi']);
 permissions.add('https://dmp.taobao.com/*');
 plan.sites.find(row=>row.site==='bi').endpoint='https://other.ecbis.cn/reports';
 assert.deepEqual(permitted(await call()),['dmp']);
 const stale=await request(),current=await request();
 await assert.rejects(stale.send('review'),/失效/);
 await current.send('review');
 await current.send('cancel');
 assert.equal((await call('status',{pending:current.approval})).pending,false);
 assert.equal((await call()).approval,grant.approval);
 const closed=await request();
 await closed.send('review');
 tabs.delete(closed.page.tab.id);
 assert.equal((await call('status',{pending:closed.approval})).pending,false);
 const pending=await request();
 await pending.send('review');
 await call('revoke');
 await assert.rejects(pending.send('approve',['dmp']),/失效/);
 assert.deepEqual(await call(),{sites:[]});
});
test('the report permission dialog rejects unsupported origins, frame requests and altered URLs',async t=>{
 const {call,plan,sender,tabs}=fixture(t);
 for(const endpoint of ['https://dmp.taobao.com.example.org/','http://dmp.taobao.com/','https://dmp.taobao.com/?key=x',
  'https://admin@dmp.taobao.com/','https://login.taobao.com/','https://dmp.taobao.com/%3fsecret','https://dmp.taobao.com:8000/']){
  await assert.rejects(call('authorize',{plan:{...plan,sites:[{site:'dmp',epoch:'first',endpoint}]}}));
 }
 await assert.rejects(call('authorize',{plan:{...plan,sites:[{site:'bi',epoch:'first',endpoint:'https://login.ecbis.cn/'}]}}));
 for(const change of [{frameId:1},{documentId:''},{tab:{...sender.tab,incognito:true}},{url:'https://bad.invalid/'}])
  await assert.rejects(call('authorize',{}, {...sender,...change}));
 assert.deepEqual(await call('status',{}, {...sender,url:'https://bad.invalid/'}),{sites:[]});
 assert.equal(tabs.size,0);
});
test('external report messages distinguish missing grants, Chrome access, expired leases and tab changes without leaking errors',async t=>{
 const {workspace,sender,plan,request,permissions,live}=fixture(t);
 let listener;
 chrome.runtime.onMessage={addListener(){}};
 chrome.runtime.onMessageExternal={addListener(fn){listener=fn;}};
 chrome.runtime.getManifest=()=>manifest;
 await import('../browser-connector/worker.js?reportErrors');
 const {approval,send}=await request('dmp');
 const invoke=(action,extras={})=>new Promise(resolve=>{
  const cmd={op:'reportBrowser',action,workspace,plan,site:'dmp',approval,...extras};
  assert.equal(listener(cmd,sender,resolve),true);
 });
 assert.equal((await invoke('open')).code,'report_grant');
 const review=await send('review');
 allow(permissions,review);
 await send('approve',['dmp']);
 assert.equal((await invoke('status')).value.pluginVersion,manifest.version);
 assert.equal((await invoke('open',{approval:crypto.randomUUID()})).code,'report_grant');
 for(const origin of [review.origin,'https://dmp.taobao.com/*']){
  permissions.delete(origin);
  assert.equal((await invoke('open')).code,'report_permission');
  assert.deepEqual((await invoke('status')).value.sites,[]);
  permissions.add(origin);
 }
 live.workspace='other';
 assert.equal((await invoke('open')).code,'report_workspace');
 live.workspace=workspace;
 assert.equal((await invoke('command',{command:{site:'dmp',op:'confirm'}})).code,'report_lease');
 assert.equal((await invoke('command',{command:{site:'bi',op:'check'}})).code,'report_request');
 chrome.storage.local.get=async()=>{throw Error('https://example.org/?secret=private');};
 const result=await invoke('status');
 assert.equal(result.installed,true);
 assert.equal(result.code,'report_unavailable');
 assert.doesNotMatch(JSON.stringify(result),/example|secret|private/);
});

test('the permission request is made from the approval click and includes only the selected exact origins',async t=>{
 const {request}=fixture(t),{approval,send}=await request('dmp');
 const source=await readFile(new URL('../browser-connector/report-authorize.js',import.meta.url),'utf8');
 const fields={},boxes=[],events=[];
 const document={querySelector:key=>fields[key]??={append(){}},createElement:tag=>{
  const node={dataset:{},append(){}};
  if(tag==='input')boxes.push(node);
  return node;
 }};
 let accepted=false;
 const review=await send('review');
 const chrome={runtime:{sendMessage:({op,id,action,sites},callback)=>{
  assert.equal(op,'reportApproval');assert.equal(id,approval);
  events.push([action,...sites||[]]);
  callback({value:action==='review'?review:{approved:true}});
 }},permissions:{request:async ({origins})=>{events.push([...origins]);return accepted;}}};
 runInNewContext(source,{chrome,document,URLSearchParams,location:{search:'?request='+approval},window:{close(){events.push('closed');}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,[['review']]);
 await fields['#approve'].onclick();
 assert.deepEqual(events.at(-1),[review.origin,'https://dmp.taobao.com/*']);
 assert.match(fields['#status'].textContent,/未授权/);
 accepted=true;
 boxes.find(box=>box.dataset.reportSite==='bi').checked=true;
 await fields['#approve'].onclick();
 assert.deepEqual(events.slice(-3),[[review.origin,'https://muyajuweiyu.ecbis.cn/*','https://dmp.taobao.com/*'],['approve','bi','dmp'],'closed']);
});

test('extension report checks require one live grant and issue a single-use receipt for the same tab, site and lease',async t=>{
 const {plan,sender,workspace,request,permissions,tabs,live}=fixture(t);
 const blank=await request();
 assert.deepEqual(chosen(await blank.send('review')),[]);
 await blank.send('cancel');
 const {approval,send}=await request('dmp');
 allow(permissions,await send('review'));
 await send('approve',['dmp']);
 const url=plan.sites.find(r=>r.site==='dmp').endpoint;
 const tab={id:31,windowId:4,url,status:'complete'};
 tabs.set(tab.id,tab);
 chrome.tabs.query=async()=>[tab];
 const run=chrome.scripting.executeScript;
 let change=false;
 chrome.scripting.executeScript=async input=>{
  if(input.target.tabId===1)return run(input);
  assert.equal(input.target.tabId,tab.id);
  if(change)live.workspace='other';
  return [{documentId:'dashboard',result:{condition:'ok',url,tables:[[['商品','销量'],['花洒','80']]]}}];
 };
 const lease=crypto.randomUUID(),check={op:'check',site:'dmp',lease};
 const cmd=(command,extra={})=>reportMessage({workspace,plan,approval,site:'dmp',action:'command',command,...extra},sender);
 await assert.rejects(cmd(check,{approval:crypto.randomUUID()}));
 await assert.rejects(cmd({...check,site:'bi'}));
 const result=await cmd(check);
 assert.deepEqual(Object.keys(result).sort(),['condition','receipt']);
 const confirm={...check,op:'confirm',receipt:result.receipt};
 await assert.rejects(cmd({...confirm,lease:crypto.randomUUID()}));
 await assert.rejects(cmd({...confirm,receipt:crypto.randomUUID()}));
 const replies=await Promise.allSettled([cmd(confirm),cmd(confirm)]);
 assert.equal(replies.filter(r=>r.value?.savedAt).length,1);
 await assert.rejects(cmd(confirm));
 change=true;
 await assert.rejects(cmd(check),/切换/);
});

test('添加蝉妈妈不会扩大已有插件授权，只有逐项勾选和精确主机许可后才生效',async t=>{
 const {plan,permissions,request,call}=fixture(t);
 const host='https://www.chanmama.com/*';
 assert(manifest.optional_host_permissions.includes(host));
 assert(!manifest.host_permissions.some(h=>h.includes('chanmama')));
 const first=await request('sycm');
 allow(permissions,await first.send('review'));
 await first.send('approve',['sycm']);
 plan.sites.push({site:'chanmama',endpoint:'https://www.chanmama.com/',epoch:crypto.randomUUID()});
 assert.deepEqual(permitted(await call()),['sycm']);
 const next=await request(),review=await next.send('review');
 assert.deepEqual(chosen(review),['sycm']);
 assert.deepEqual(review.sites.find(r=>r.site==='chanmama'),{site:'chanmama',name:'蝉妈妈',
  endpoint:'https://www.chanmama.com/',origin:host,selected:false});
 await assert.rejects(next.send('approve',['sycm','chanmama']),/允许/);
 permissions.add(host);
 await next.send('approve',['sycm','chanmama']);
 assert.deepEqual(permitted(await call()),['sycm','chanmama']);
 plan.sites.at(-1).epoch=crypto.randomUUID();
 assert.deepEqual(permitted(await call()),['sycm']);
});
