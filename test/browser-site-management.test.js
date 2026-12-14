import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {presetLogin} from '../src/browser/site-presets.js';

function workspace(t){
 const dir=mkdtempSync(join(tmpdir(),'managed-sites-')),opened=[];
 let service;
 function start(){
  service=createBrowserService({lookup:async host=>[{address:host==='private.example.org'?'10.0.0.1':'93.184.216.34'}],
   async openSession(site,{directory,preset,bookmark}){
    const profile=preset||bookmark;
    return {
     async login(){opened.push(preset?presetLogin(preset):profile.loginUrl);},
     async open(url){opened.push(url);},
     async frame(){return {image:'test',width:100,height:100};},
     async blocked(){return false;},
     async save(){writeFileSync(join(directory,site+'.bin'),'fixture');},
     async close(){},
     async evaluate(){return {url:profile.endpoint,tables:[[['商品名称','近7天销量'],['花洒','33']]]};}
    };
   }});
  return service.forWorkspace(dir);
 }
 let ws=start();
 t.after(async()=>{await service.close();rmSync(dir,{recursive:true,force:true});});
 const request=(action,fields={},space=ws)=>space.exchange({action,...fields},{owner:'operator'});
 const get=async site=>(await request('status')).sites.find(r=>r.site===site);
 const edit=async (site,changes={})=>{
  const {name,description,endpoint,loginUrl,configRevision=1}=await get(site);
  return request('editSite',{site,name,description,endpoint,loginUrl,configRevision,...changes});
 };
 const login=async site=>{
  const {sessionId}=await request('start',{site});
  await request('frame',{site,sessionId});
  await request('finish',{site,sessionId});
 };
 return {dir,request,get,login,edit,opened,reports:()=>ws.reports(),other:()=>service.forWorkspace(join(dir,'other')),
  restart:async()=>{await service.close();ws=start();return ws;}};
}

test('changing a preset changes real report and sign-in routes, never the role or another workspace',async t=>{
 const {dir,request,get,login,edit,opened,reports,other,restart}=workspace(t);
 const site='dmp',endpoint='https://dmp.taobao.com/index_new.html#!/reports/new-products';
 await login(site);
 const tool='agent-browser-dmp-workbench_browser_snapshot';
 const old=reports().sites().find(r=>r.id==='agent-browser-dmp');
 const name='达摩盘 卫浴组';
 assert.equal((await edit(site,{name})).sessionCleared,false);
 assert.equal((await get(site)).state,'saved');
 assert((await get(site)).modified);
 await assert.rejects(edit(site,{configRevision:1}),{status:409});
 for(const url of ['https://sycm.taobao.com/','https://dmp.taobao.com.invalid.org/','https://dmp.taobao.com/a?token=demo','file:///tmp/a'])
  await assert.rejects(edit(site,{endpoint:url}),{status:400});
 await assert.rejects(edit(site,{loginUrl:'https://example.org/'}),{status:400});
 assert.equal((await get(site)).state,'saved');
 assert.equal((await edit(site,{endpoint})).sessionCleared,true);
 assert(!existsSync(join(dir,'browser-sessions',site,site+'.bin')));
 await restart();
 assert.equal((await get(site)).state,'empty');
 const api=reports();
 const current=api.sites().find(row=>row.id===old.id);
 assert.equal(current.endpoint,endpoint);
 assert.equal(current.name,name);
 assert(!current.custom);
 assert(current.loginRequired&&current.revision>old.revision);
 assert(!JSON.stringify(current).includes('login.taobao.com'));
 await assert.rejects(api.invoke(tool,{entryUrl:old.endpoint,sessionId:'s1'}));
 await assert.rejects(api.invoke(tool,{entryUrl:endpoint,sessionId:'s1'},{revision:old.revision}));
 await login(site);
 assert.equal(new URL(opened.at(-1)).searchParams.get('redirectURL'),endpoint);
 const snapshot=await api.invoke(tool,{entryUrl:endpoint,sessionId:'s2'},{reportGoal:'达摩盘市场排行'});
 assert.equal(opened.at(-1),endpoint);
 assert.equal(snapshot.structuredContent.url,endpoint);
 assert.deepEqual(snapshot.structuredContent.tables,[[['商品名称','近7天销量'],['花洒','33']]]);
 await assert.rejects(edit(site,{description:'取数中'}),{status:409});
 await api.invoke('agent-browser-dmp-workbench_browser_release',{sessionId:'s2'});
 assert.equal(other().reports().sites().find(s=>s.id===old.id).endpoint,reportEntries.dmp);
 await request('clear',{site});
 assert.equal((await get(site)).endpoint,endpoint);
 assert.equal((await get(site)).state,'empty');
});

test('workspace preset deletion removes all scheduling and launch access and survives restart, restore resets defaults',async t=>{
 const {request,get,reports,restart,login,edit}=workspace(t);
 const original=(await request('status')).sites;
 const before=reports();
 await edit('bi',{endpoint:'https://shower.ecbis.cn/home',loginUrl:'https://shower.ecbis.cn/login'});
 await login('bi');
 for(const {site} of original){
  await request('removeSite',{site,configRevision:(await get(site)).configRevision});
  await assert.rejects(request('start',{site}),/已删除/);
 }
 assert.deepEqual(before.sites(),[]);
 assert.deepEqual(before.definitions(),[]);
 const ws=await restart();
 assert.equal(ws.supply,undefined);
 assert.equal(ws.tmall(),null);
 const {sites,removedSites}=await request('status');
 assert.deepEqual(sites,[]);
 assert.equal(removedSites.length,5);
 for(const {site,configRevision} of removedSites){
  await assert.rejects(request('restoreSite',{site,configRevision:1}),{status:409});
  await request('restoreSite',{site,configRevision});
  const row=await get(site);
  assert.equal(row.endpoint,original.find(r=>r.site===site).endpoint);
  assert.equal(row.state,'empty');
  assert(row.configRevision>configRevision);
 }
 assert.equal((await request('status')).removedSites.length,0);
 assert.equal(ws.reports().sites().length,3);
 assert(ws.tmall()&&ws.supply);
});

test('editing a custom bookmark enforces uniqueness, public DNS and account invalidation for every origin',async t=>{
 const {request,get,restart,login,edit,reports}=workspace(t);
 const {site:{site}}=await request('addSite',{name:'销售报表',endpoint:'https://sales.example.org/sales'});
 await request('addSite',{name:'售后看板',endpoint:'https://sales.example.org/returns'});
 await login(site);
 await assert.rejects(edit(site,{name:'售后看板'}),{status:409});
 await assert.rejects(edit(site,{loginUrl:'https://private.example.org/'}),{status:400});
 assert.equal((await get(site)).state,'saved');
 await edit(site,{name:'销售明细',description:'仅核对本月'});
 assert.equal((await get(site)).state,'saved');
 await edit(site,{domains:['cdn.example.org']});
 assert.equal((await get(site)).state,'empty');
 const endpoint='https://shop.example.org/#/sales';
 await edit(site,{endpoint,loginUrl:''});
 await restart();
 assert.equal((await get(site)).loginUrl,endpoint);
 assert.equal(reports().sites().find(r=>r.id==='agent-browser-'+site).endpoint,endpoint);
 await request('removeSite',{site});
 assert.equal(await get(site),undefined);
});
