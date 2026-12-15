import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {reportTabCommand} from '../browser-connector/report-tabs.js';
import {reportMessage} from '../browser-connector/report-worker.js';
import {reportEntries} from '../browser-connector/report-sites.js';
import {navigationUrl} from '../browser-connector/report-navigation.js';
import {reportTabRemoved,revokeReportGroups} from '../browser-connector/report-groups.js';

const manual=randomUUID();
const manifest=JSON.parse(await readFile(new URL('../browser-connector/manifest.json',import.meta.url)));
function fixture(t){
 const saved=globalThis.chrome;
 t.after(()=>{if(saved)globalThis.chrome=saved;else delete globalThis.chrome;});
 let clock=0;
 t.mock.method(Date,'now',()=>clock);
 t.mock.method(globalThis,'setTimeout',(fn,ms)=>{clock+=ms;queueMicrotask(fn);});
 const session={},groups=new Map(),tabs=new Map(),updates=[];
 const scope='https://demo.app.github.dev/',workspace='sample',windowId=8;
 const grant={scope,windowId,workspace,tabId:1,approval:randomUUID(),documentId:randomUUID(),supervised:true,
  sites:['dmp','sycm','bi'].map(site=>({site,endpoint:reportEntries[site],epoch:'first'}))};
 function create(url,p={}){
  const tab={id:tabs.size+1,groupId:-1,windowId,status:'complete',incognito:false,doc:randomUUID(),url,...p};
  tabs.set(tab.id,tab);
  return tab;
 }
 const bench=create(scope+'#overview/task'),other=create(reportEntries.sycm);
 let counter=101;
 const f={grant,tabs,groups,session,updates,create,bench,other,condition:'ok'};
 globalThis.chrome={
  runtime:{getManifest:()=>manifest},
  permissions:{contains:async()=>true},
  storage:{
   session:{
    async get(key){return {[key]:structuredClone(session[key])};},
    async set(values){Object.assign(session,structuredClone(values));},
    async remove(key){delete session[key];}
   },
   local:{get:async key=>({[key]:grant})}
  },
  tabs:{
   get:async id=>({...tabs.get(id)}),
   create:async opts=>create(opts.url,opts),
   update:async(id,changes)=>Object.assign(tabs.get(id),changes),
   query:async q=>[...tabs.values()].filter(tab=>tab.windowId===q.windowId&&tab.url.startsWith(q.url.slice(0,-1))),
   group:async({tabIds,createProperties,groupId})=>{
    if(groupId===undefined){
     const id=counter++;
     groups.set(id,{id,windowId:createProperties?.windowId});
     groupId=id;
    }
    for(const id of tabIds)tabs.get(id).groupId=groupId;
    return groupId;
   },
   ungroup:async id=>{tabs.get(id).groupId=-1;}
  },
  tabGroups:{
   get:async id=>groups.get(id),
   update:async(id,props)=>{updates.push(id);Object.assign(groups.get(id),props);}
  },
  scripting:{executeScript:async({target,files,func,args})=>{
   const tab=tabs.get(target.tabId);
   if(tab===bench)return [{result:{scope,workspace}}];
   if(files)return [{documentId:tab.doc}];
   const ref=randomUUID();
   let result;
   if(func.name==='observe'){
    f.ref=ref;
    result={condition:f.condition,url:navigationUrl(args[1],tab.url),controls:[{label:'市场',ref}],tables:[]};
   }else if(func.name==='interact'){
    f.afterClick?.(tab);
    result='acted';
   }else if(func.name==='inspect')result={condition:f.condition,url:tab.url,tables:[[['商品','销量'],['花洒','22']]]};
   return [{documentId:tab.doc,result}];
  }}
 };
 f.run=(site,session,op='observe',extra={})=>reportTabCommand(grant,
  {op,site,session,selector:'默认报表',...extra},{authorize:async()=>{}});
 f.call=(action,extra={})=>reportMessage({
  workspace,approval:grant.approval,action,site:'dmp',plan:{id:randomUUID(),sites:grant.sites},...extra
 },{frameId:0,tab:bench,documentId:grant.documentId,url:bench.url});
 f.marker=()=>groups.get(bench.groupId);
 return f;
}

test('an authorized read groups the workbench, its merchant tab and a newly opened report only',async t=>{
 assert(manifest.permissions.includes('tabGroups'));
 assert(!manifest.permissions.includes('tabs'));
 const f=fixture(t),session=randomUUID();
 const initial=await f.run('sycm',session);
 assert.equal(initial.condition,'ok');
 const source=f.tabs.get(3);
 assert.equal(f.marker().color,'purple');
 assert.match(f.marker().title,/采集.*请勿关闭/);
 assert.equal(f.marker().windowId,f.grant.windowId);
 assert.equal(source.groupId,f.bench.groupId);
 assert.equal(f.other.groupId,-1);
 let child,foreign;
 f.afterClick=tab=>{
  foreign=f.create(reportEntries.sycm,{openerTabId:tab.id,windowId:10});
  child=f.create(reportEntries.sycm+'mc/free/search_rank?cateId=12345678',{openerTabId:tab.id});
 };
 const result=await f.run('sycm',session,'interact',{ref:f.ref});
 assert.equal(result.condition,'ok');
 assert.equal(foreign.groupId,-1);
 assert.equal(child.groupId,f.bench.groupId);
 assert.equal(f.groups.size,1);
 assert.doesNotMatch(JSON.stringify(f.session.reportTabGroups),/cateId|12345678|https|sample/);
 assert(!('groupId' in result||'tabId' in result));
 await f.run('sycm',session,'release');
 assert.equal(f.marker().color,'grey');
 assert.match(f.marker().title,/本站浏览结束/);
 const next=randomUUID();
 await f.run('bi',next);
 assert.equal(f.marker().color,'purple');
 assert.equal(f.groups.size,1);
 await f.run('sycm',session,'release');
 assert.equal(f.marker().color,'purple');
 await f.run('bi',next,'release');
 assert.equal(f.marker().color,'grey');
});

test('popup, login and manual takeover stay orange through release and clear on the matching resume or cancel',async t=>{
 const f=fixture(t),session=randomUUID();
 f.condition='popup';
 const result=await f.run('dmp',session);
 assert.equal(result.condition,'popup');
 await f.run('dmp',session,'release');
 assert.equal(f.marker().color,'orange');
 assert.match(f.marker().title,/弹窗/);
 await f.call('open',{lease:manual,supervised:true});
 assert.equal(f.marker().color,'orange');
 const cancel=lease=>f.call('command',{command:{site:'dmp',op:'cancelCheck',lease}});
 await cancel(randomUUID());
 assert.equal(f.marker().color,'orange');
 await cancel(manual);
 assert.equal(f.marker().color,'grey');
 f.condition='login';
 const lease=randomUUID();
 await f.run('dmp',lease);
 await f.run('dmp',lease,'release');
 assert.match(f.marker().title,/登录/);
 f.condition='ok';
 const actual=randomUUID();
 await f.run('dmp',actual);
 assert.equal(f.marker().color,'purple');
 await f.run('dmp',lease,'release');
 assert.equal(f.marker().color,'purple');
 await f.run('dmp',actual,'release');
 assert.equal(f.marker().color,'grey');
});

test('fixed reports also mark their selected tab and relay popup handoff',async t=>{
 const f=fixture(t),session=randomUUID();
 f.grant.supervised=false;
 f.condition='popup';
 const result=await f.run('sycm',session,'read');
 assert.equal(result.condition,'popup');
 assert.equal(f.marker().color,'orange');
 assert.equal(f.other.groupId,f.bench.groupId);
 await f.run('sycm',session,'release');
 assert.equal(f.marker().color,'orange');
});

test('only a confirmed receipt or cancellation ends the operator handoff',async t=>{
 const f=fixture(t),lease=randomUUID(),site='dmp';
 await f.call('open',{lease,supervised:true});
 const command=op=>({command:{op,site,lease,supervised:true}});
 const {receipt}=await f.call('command',command('check'));
 assert(receipt);
 assert.match(f.marker().title,/等待确认/);
 const confirm=receipt=>f.call('command',{command:{...command('confirm').command,receipt}});
 await assert.rejects(confirm(randomUUID()));
 assert.equal(f.marker().color,'orange');
 await confirm(receipt);
 assert.equal(f.marker().color,'grey');
});

test('a new workspace grant has its own group and ignores the earlier release',async t=>{
 const f=fixture(t),session=randomUUID(),previous=structuredClone(f.grant);
 await f.run('dmp',session);
 const old=f.marker();
 f.grant.approval=randomUUID();
 f.grant.workspace='new';
 await f.run('bi',randomUUID());
 assert.notEqual(f.marker().id,old.id);
 assert.equal(f.tabs.get(3).groupId,old.id);
 assert.equal(old.color,'grey');
 assert.equal(f.marker().color,'purple');
 await reportTabCommand(previous,{op:'release',site:'dmp',session});
 assert.equal(f.marker().color,'purple');
});

test('groups survive overlapping site sessions and do not repaint renamed or pinned tabs',async t=>{
 const f=fixture(t),one=randomUUID(),two=randomUUID();
 f.bench.pinned=true;
 await Promise.all([f.run('sycm',one),f.run('bi',two)]);
 assert.equal(f.groups.size,1);
 assert.equal(f.bench.groupId,-1);
 const group=[...f.groups.values()][0];
 assert.equal(group.color,'purple');
 assert.equal(f.tabs.get(3).groupId,f.tabs.get(4).groupId);
 await f.run('bi',two,'release');
 assert.equal(group.color,'purple');
 group.title='我的工作';
 await f.run('sycm',one,'release');
 assert.equal(group.title,'我的工作');
 const writes=f.updates.length;
 await revokeReportGroups(f.grant.approval);
 assert.equal(f.updates.length,writes);
});

test('user groups remain untouched, the reporting grant controls only the extension-owned group',async t=>{
 const f=fixture(t);
 const user={windowId:8,id:42,title:'客户资料',color:'red'};
 f.groups.set(42,user);
 f.bench.groupId=42;
 await f.run('dmp',randomUUID());
 const reportGroup=f.groups.get(f.tabs.get(3).groupId);
 assert.equal(reportGroup.color,'purple');
 assert.equal(f.bench.groupId,42);
 await revokeReportGroups(f.grant.approval);
 assert.equal(user.title,'客户资料');
 assert.equal(reportGroup.color,'grey');
 assert.equal(f.bench.groupId,42);
 assert(!f.updates.includes(42));
});

test('closing an active tab signals interruption, closing the workbench retires the marker',async t=>{
 const f=fixture(t),session=randomUUID();
 await f.run('dmp',session);
 const group=f.marker();
 await reportTabRemoved(f.other.id);
 assert.equal(group.color,'purple');
 f.tabs.delete(3);
 await reportTabRemoved(3);
 assert.equal(group.color,'orange');
 assert.match(group.title,/已关闭/);
 f.tabs.delete(f.bench.id);
 await reportTabRemoved(f.bench.id);
 assert.equal(group.color,'grey');
 assert.deepEqual(f.session.reportTabGroups,{});
});

test('unsupported groups and temporary group errors cannot block authorized reads',async t=>{
 const f=fixture(t),session=randomUUID();
 chrome.tabs.group=async()=>{throw Error('tab is being dragged');};
 assert.equal((await f.run('bi',session)).condition,'ok');
 delete chrome.tabGroups;
 await f.run('bi',session,'release');
 assert.equal((await f.run('dmp',randomUUID())).condition,'ok');
 assert.equal(f.groups.size,0);
});
