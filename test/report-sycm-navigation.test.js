import assert from 'node:assert/strict';
import test from 'node:test';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {navigationUrl} from '../src/browser/report-navigation.js';
import {reportEntries,reportUrl} from '../src/browser/report-sites.js';

const entry=reportEntries.sycm;
const free=entry+'mc/free/search_rank';
const daily=free+'?dateRange=2026-01-09%7C2026-01-09&dateType=day&parentCateId=1234&cateId=50001234';
const rank=entry+'mc/mq/search_rank.htm';
const filtered=rank+'?spm=test&dateType=recent30&cateId=12345#/search/rank?dateType=recent30';
const source=rank+'#/search/rank';

test('guided SYCM market pages can use report filters on either side of a SPA fragment',()=>{
 for(const [url,expected] of [
  [daily,free],
  [filtered,source],
  [entry+'mc/mq/search_analyze.htm?activeKey=search&device=0&dateRange=2026-12-01%7C2026-12-30&cateId=50012345'+
   '&pageSize=50&indexCode=seIpvUvHitsIndex%2CpayRateIndex&keyword=%E8%8A%B1%E6%B4%92',entry+'mc/mq/search_analyze.htm'],
  [entry+'mc/mq/market_rank.htm?scm=abc.123&spm_id_from=a.b&_t=1799577600000#!/rank?cateId=-1&order=desc&page=2',
   entry+'mc/mq/market_rank.htm#!/rank'],
  [entry+'portal/home.htm#/mc/mq/search_rank?device=mobile&dateType=recent7',entry+'portal/home.htm#/mc/mq/search_rank']
 ]){
  assert.equal(navigationUrl(entry,url),expected);
  assert.equal(navigationUrl(entry,expected),expected);
  assert.equal(reportUrl(entry,url),'','fixed access must not inherit guided access');
 }
});

test('market filters cannot grant credentials, redirects, write operations or access on another site',()=>{
 for(const query of ['redirect=%2Fmc%2Fmq','callback=fn','target=https://evil.test','uid=123','%75serId=123',
   'shopId=123','sellerId=123','token=fake','session=1','unknown=1','indexCode=delete','activeKey=logout',
   'from=%2F%2Fevil.test','spm=https://evil.test','dateRange=%26userId%3D123','cateId=123&cateId=456',
   'dateType=recent30%26login','device=1?second','activeKey=%252Flogin']){
  for(const prefix of ['?','#/search/rank?'])assert.equal(navigationUrl(entry,rank+prefix+query),'',prefix+query);
 }
 for(const href of ['https://sycm.taobao.com.evil.test/mc/mq/search_rank.htm','https://user@sycm.taobao.com/mc/',
   'http://sycm.taobao.com/mc/','https://sycm.taobao.com:444/mc/',entry+'mc/login.htm?dateType=recent7',
   entry+'mc/export.htm?activeKey=rank',entry+'other?cateId=123',rank+'#//evil.test?dateType=recent7',
   rank+'#/login?dateType=recent7',rank+'#/search/../delete',rank+'#/account',rank+'#/rank/12345678']){
  assert.equal(navigationUrl(entry,href),'',href);
 }
 for(const site of [reportEntries.dmp,reportEntries.bi,'https://other.test/']){
  assert.equal(navigationUrl(site,new URL('/mc/mq/search_rank.htm?dateType=recent7',site).href),'');
  assert.equal(navigationUrl(site,new URL('/mc/mq/search_rank.htm#/rank?dateType=recent7',site).href),'');
 }
});

test('server rechecks the current filtered URL after scrolling and only returns the stable source',async()=>{
 const urls=[daily,daily+'&page=2',daily+'&userId=private'];
 const api=createAgentReports({enabled:s=>s==='sycm',supervised:()=>true,openSession:async()=>({
  async open(){},async blocked(){return false;},async close(){},
  async localSnapshot({scroll}){
   return {condition:'ok',url:urls.shift(),section:['搜索排行'],controls:[],
    scroll:{position:scroll?600:0,up:!!scroll,down:!scroll},tables:[[['搜索词','搜索人数'],['花洒','481']]]};
  }
 })});
 const sessionId='sycm-guided',tool='agent-browser-sycm-workbench_browser_';
 const options={supervised:true,reportGoal:'生意参谋搜索排行'};
 const step=(snapshotId,value)=>api.invoke(tool+'action',{sessionId,snapshotId,commandId:'scroll-'+value,action:'scroll',value},options);
 const first=await api.invoke(tool+'snapshot',{sessionId,entryUrl:entry},options);
 const next=await step(first.structuredContent.snapshotId,'down');
 for(const {structuredContent:page} of [first,next]){
  assert.equal(page.blocked,'');
  assert.equal(page.url,free);
  assert.match(page.text,/花洒\t481/);
  assert.doesNotMatch(JSON.stringify(page),/dateRange|2026-01-09|dateType|parentCateId|cateId|50001234|page=2/);
 }
 await assert.rejects(step(next.structuredContent.snapshotId,'up'),/入口或会话不可用/);
});
