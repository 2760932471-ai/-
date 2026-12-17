import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {reportOrigin} from '../browser-connector/report-tabs.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportPreset} from '../src/browser/bookmarks.js';
import {navigationLabel,navigationUrl} from '../src/browser/report-navigation.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {computerPlan} from '../src/browser/computer-reports.js';
import {namedReports,reportRole,selectReports} from '../src/workforce/report-routing.js';
import {createBrowserBookmarks} from '../public/browser-bookmarks.js';

const site='chanmama',id='agent-browser-chanmama',home=reportEntries.chanmama;
test('蝉妈妈按空间添加，默认三站授权不变，启用与移除都不继承旧授权',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'optional-report-'));
 const service=createBrowserService({computer:{},openSession:()=>assert.fail('登记不应启动浏览器')});
 t.after(async()=>{await service.close();await rm(dir,{recursive:true,force:true});});
 const ws=service.forWorkspace(dir),other=service.forWorkspace(join(dir,'other'));
 const call=(action,fields={})=>ws.exchange({action,...fields},{owner:'operator'});
 const before=(await call('computerInfo')).plan;
 assert.deepEqual(before.sites.map(s=>s.site),['bi','dmp','sycm']);
 const first=await call('status');
 assert.match(selectReports(ws.reports().sites(),namedReports('只看蝉妈妈'),'只看蝉妈妈').issue,/常用网站.*蝉妈妈.*总控浏览/);
 assert.equal(first.sites.some(s=>s.site===site),false);
 assert.equal(first.removedSites.length,0);
 assert.deepEqual(first.optionalSites,[{site,name:'蝉妈妈',configRevision:1}]);
 assert.equal(ws.reports().sites().some(s=>s.id===id),false);
 await assert.rejects(call('start',{site}));
 await call('restoreSite',{site,configRevision:1});
 const row=ws.reports().sites().find(s=>s.id===id);
 assert.equal(row.endpoint,home);
 assert.equal(row.loginRequired,true);
 assert.equal(reportRole(row).id,'external');
 assert.deepEqual(selectReports([row],namedReports('只看蝉妈妈的商品榜'),'蝉妈妈').sites,[row]);
 assert.deepEqual(namedReports('蝉妈妈、达摩盘','蝉妈妈').map(r=>r.site),['dmp']);
 assert.equal(other.reports().sites().some(s=>s.id===id),false);
 const plan=computerPlan((await call('computerInfo')).plan);
 assert.deepEqual(plan.sites.filter(s=>s.site!==site),before.sites);
 const profile=plan.sites.find(s=>s.site===site);
 assert.equal(profile.loginUrl,home);
 assert.notEqual(profile.epoch,'first');
 await call('editSite',{site,name:'蝉妈妈',endpoint:home+'promotionRank',configRevision:row.revision});
 const edited=computerPlan((await call('computerInfo')).plan).sites.find(s=>s.site===site);
 assert.equal(edited.endpoint,home+'promotionRank');
 assert.notEqual(edited.epoch,profile.epoch);
 assert.equal(edited.loginUrl,edited.endpoint);
 await call('removeSite',{site});
 assert.deepEqual((await call('computerInfo')).plan.sites,before.sites);
 assert.deepEqual((await call('status')).optionalSites,[]);
 assert(!ws.reports().sites().some(s=>s.id===id));
});

test('旧空间同名自定义网站保留原身份，不能无提示替换为新的内置授权',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'optional-report-'));
 const service=createBrowserService({lookup:async()=>[{address:'93.184.216.34'}],openSession:()=>assert.fail()});
 t.after(async()=>{await service.close();await rm(dir,{recursive:true,force:true});});
 const ws=service.forWorkspace(dir);
 const call=(action,fields={})=>ws.exchange({action,...fields},{owner:'operator'});
 const existing=await call('addSite',{name:'蝉妈妈',endpoint:home});
 await assert.rejects(call('restoreSite',{site,configRevision:1}),{status:409});
 const row=ws.reports().sites().find(s=>s.name==='蝉妈妈');
 assert(row.custom);
 assert.equal(row.id,'agent-browser-'+existing.site.site);
 assert.equal(reportRole(row),undefined);
 assert(!ws.reports().sites().some(s=>s.id===id));
});

test('蝉妈妈入口需为授权官网的固定商品列表，筛选参数不进入引用',()=>{
 const listing=home+'promotionRank';
 for(const href of [home,listing,home+'product/rank',home+'#/goods/list']){
  assert.equal(reportOrigin(site,href),new URL(home).origin);
  assert.equal(reportPreset(site,href,href).endpoint,href);
 }
 const filtered=listing+'?categoryId=7743&page=1';
 assert.equal(navigationUrl(home,filtered),listing);
 assert.equal(reportOrigin(site,filtered),'');
 for(const href of ['https://chanmama.com/','https://store.chanmama.com/','https://www.chanmama.com.evil.test/',
   'https://user@www.chanmama.com/',home+'login',home+'order',home+'admin',home+'product/edit',
   listing+'?token=secret',listing+'?shopId=23',listing+'?cateId=12&cateId=56',listing+'#/redirect',
   listing+'?redirect=https://detail.tmall.com/','https://www.chanmama.com:8888/']){
  assert.equal(reportOrigin(site,href),'',href);
  assert.equal(navigationUrl(home,href),'',href);
  assert.throws(()=>reportPreset(site,href,home),{code:'INVALID_BROWSER_SITE'});
  assert.throws(()=>reportPreset(site,home,href),{code:'INVALID_BROWSER_SITE'});
 }
 assert.equal(reportRole({name:'蝉妈妈',endpoint:'https://example.org/'}),undefined);
});

test('只放行明确的品类和价带控件，BI 商品监控只接收本域的数字标识',()=>{
 for(const name of ['家具建材','家居建材','厨房卫浴','五金卫浴','卫浴五金','昨日销量','类目 · 甲醛清除剂',
   '价格带 · 不限','价格带 · 99-199','价格带 · 0-45.5','价格带 · 2380以上'])assert(navigationLabel(name),name);
 for(const name of ['清除','清除全部','类目 · 清除账号','价格带 · 45-1','价格带 · 12345以上','价格带 · 0-2.999',
   '卫浴五金 购买','卫浴五金 登录','添加监控'])assert(!navigationLabel(name),name);
 const bi=reportEntries.bi,base=new URL('/goodsDetail',bi).href;
 assert.equal(navigationUrl(bi,base+'?goodsId=424553341&shopId=556'),base);
 for(const href of [base+'?shopId=123&token=secret',base+'?itemId=223&itemId=337',base+'?itemId=notANumber',
  base+'?itemId=123&action=save','https://detail.tmall.com/item.htm?id=103',new URL('/addMonitor?shopId=32',bi).href])
  assert.equal(navigationUrl(bi,href),'',href);
});

test('网站目录展示单独添加的入口，不把未启用的网站显示为已删除',t=>{
 const old=globalThis.document;
 t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document;});
 globalThis.document={addEventListener(){},querySelectorAll:()=>[]};
 const ui=createBrowserBookmarks({state:{agentBrowser:true},active:()=>true,esc:v=>v});
 ui.paint([],false,'',[{site,name:'蝉妈妈',optional:true}]);
 assert.match(ui.panel(),/添加蝉妈妈/);
 assert.doesNotMatch(ui.panel(),/已删除的预设网站/);
 ui.paint([{site,name:'蝉妈妈',preset:true}]);
 assert.doesNotMatch(ui.panel(),/添加蝉妈妈/);
});
