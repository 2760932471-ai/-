import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {explore} from '../browser-connector/report-explore.js';
import {reportEntries} from '../browser-connector/report-sites.js';
import {navigationUrl} from '../browser-connector/report-navigation.js';

// Drive the extension's normal document polling clock. Only the projected
// condition crosses the bridge, never the overlay text or a DOM selector.
function fixture(t,site='sycm'){
 let now=0;
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'setTimeout',(fn,ms)=>{now+=ms;queueMicrotask(fn);});
 const entry=reportEntries[site],ctx={entry,site,origin:new URL(entry).origin,windowId:5,mark:async()=>{}};
 const state={},tab={id:1,windowId:5,url:entry,active:true,status:'complete'},session=randomUUID();
 const f={tab,state,doc:'original',observations:0,actions:[],masks:0,
  run:(op='observe',extra={})=>explore(ctx,state,{op,session,selector:'默认报表',ranking:true,...extra},async()=>f.authorize?.())};
 const old=globalThis.chrome;
 t.after(()=>{globalThis.chrome=old;});
 globalThis.chrome={
  tabs:{get:async()=>({...tab}),query:async()=>[{...tab}],create:async()=>({...tab})},
  scripting:{executeScript:async({target,files,func,args})=>{
   assert.equal(target.tabId,tab.id);
   if(files)return [{documentId:f.doc}];
   if(target.documentIds[0]!==f.doc)return [];
   if(func.name==='interact'){
    f.actions.push(args.slice(3,5));
    return [{documentId:f.doc,result:'acted'}];
   }
   if(func.name==='feedback')return [{documentId:f.doc}];
   assert.equal(func.name,'observe');
   ++f.observations;
   const documentId=f.doc,condition=f.project?.()||'ok';
   if(condition==='popup')f.masks++;
   const screen=condition==='ok'?{condition,url:navigationUrl(entry,tab.url),section:['市场排行'],
    controls:[{ref:randomUUID(),label:'下一页'}],tables:[[['商品','支付买家数'],['水槽单品','50~100']]]}:{condition};
   return [{documentId,result:screen}];
  }}
 };
 return f;
}

test('生意参谋初次读页的短暂遮罩消失后返回稳定榜单，不要求人工接管',async t=>{
 const f=fixture(t);
 f.project=()=>f.masks<3?'popup':'ok';
 const page=await f.run();
 assert.equal(page.condition,'ok');
 assert.equal(f.masks,3);
 assert.ok(f.observations>4);
 assert.equal(f.state.popup,undefined);
 assert.equal(page.tables[0][1][1],'50~100');
 assert.deepEqual(f.actions,[]);
});

test('生意参谋翻页后短暂遮罩消失只复查新页面，同一点击仅发一次',async t=>{
 const f=fixture(t);
 const ref=(await f.run()).controls[0].ref;
 f.project=()=>f.masks<2?'popup':'ok';
 const next=await f.run('interact',{ref});
 assert.equal(next.condition,'ok');
 assert.notEqual(next.controls[0].ref,ref);
 assert.deepEqual(await f.run('interact',{ref}),{condition:'changed'});
 assert.deepEqual(f.actions,[[ref,null]]);
 assert.equal(f.state.popup,undefined);
});

test('持续弹窗有限复核后仍交给原文档，登录与权限变化直接停止',async t=>{
 const f=fixture(t);
 f.project=()=>'popup';
 const started=Date.now();
 assert.deepEqual(await f.run(),{condition:'popup'});
 assert.ok(f.masks>=2&&f.masks<=6);
 assert.ok(Date.now()-started<2000);
 assert.deepEqual(f.state.popup,{id:f.tab.id,doc:f.doc});
 f.project=()=>'login';
 assert.deepEqual(await f.run(),{condition:'login'});
 assert.equal(f.state.popup,undefined);
 f.project=()=>'permission';
 assert.deepEqual(await f.run(),{condition:'permission'});
 assert.deepEqual(f.actions,[]);
});

test('遮罩复查不得跨页面、跨授权或换文档读取',async t=>{
 for(const mode of ['revoked','navigated','reloaded'])await t.test(mode,async t=>{
  const f=fixture(t);
  f.project=()=>{
   if(mode==='revoked')f.authorize=()=>{throw Error('revoked');};
   if(mode==='navigated')f.tab.url=reportEntries.sycm+'mc/free/market_rank';
   if(mode==='reloaded')f.doc='replacement';
   return 'popup';
  };
  if(mode==='revoked')await assert.rejects(f.run(),/revoked/);
  else assert.deepEqual(await f.run(),{condition:'changed'});
  assert.equal(f.observations,1);
  assert.deepEqual(f.actions,[]);
 });
});
