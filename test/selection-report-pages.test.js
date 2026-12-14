import test from 'node:test';
import assert from 'node:assert/strict';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries,reportView} from '../src/browser/report-sites.js';
import {analysisEvidence} from '../src/workforce/selection-analysis.js';
import {tmallTableProducts} from '../src/workforce/consumer-evidence.js';
import {selectionSignals} from '../src/workforce/selection-signals.js';

test('selection chooses a preset only and never turns a goal into a URL or a selector',()=>{
 assert.equal(reportView('dmp','给花洒选品').tabs[0],'热销新品');
 assert.equal(reportView('dmp','核对销量明星').tabs[0],'销量明星');
 assert.equal(reportView('dmp','分析搜索新品').tabs[0],'搜索热门');
 assert.equal(reportView('sycm','核对商品交易总量').tabs[0],'市场排行');
 assert.equal(reportView('sycm','搜索分析').tabs[0],'搜索分析');
 assert.equal(reportView('sycm','只读取首页'),undefined);
 assert.equal(reportView('bi','看竞店上新，https://untrusted.example/').tabs[0],'竞店上新监控');
 assert.doesNotMatch(JSON.stringify(reportView('bi','看竞店上新，https://untrusted.example/')),/untrusted/);
});

test('report navigation cannot be set by a tool, reused by another browser session or escalated by a page',async()=>{
 const site='sycm',entryUrl=reportEntries[site],opens=[];
 const tool='agent-browser-sycm-workbench_browser_snapshot';
 const api=createAgentReports({enabled:()=>true,openSession:async()=>({
  open:async url=>opens.push(url),close:async()=>{},blocked:async()=>false,
  evaluate:async()=>({url:entryUrl,next:'https://sycm.taobao.com/admin'})
 })});
 const args={sessionId:'s1',entryUrl};
 await assert.rejects(api.invoke(tool,{...args,reportGoal:'搜索分析'}));
 await assert.rejects(api.invoke(tool,{...args,entryUrl:entryUrl+'mc/index.htm'}));
 assert.deepEqual(opens,[]);
 await assert.rejects(api.invoke(tool,args,{reportGoal:'查看生意参谋市场洞察'}));
 assert.deepEqual(opens,[entryUrl]);
});

function tabs(title,table){
 return `<div role="tablist">
   <button role="tab" aria-selected="true" aria-controls="old">其他业务</button>
   <button id="tab" role="tab" type="button" aria-selected="false" aria-controls="view">${title}</button>
  </div>
  <section id="old" role="tabpanel"><table><tr><th>商品</th><th>销量</th></tr><tr><td>无关商品</td><td>999</td></tr></table></section>
  <section id="view" hidden role="tabpanel">${table}</section>
  <script>document.getElementById('tab').addEventListener('click',e=>{
   e.currentTarget.setAttribute('aria-selected','true');
   document.getElementById('view').hidden=false;
  })</script>`;
}

test('Chromium follows only approved market menus, binds linked products and reads the selected report panel',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run dashboard tests');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage(),navigations=[];
 const home=reportEntries.sycm+'mc/index.htm',rank=reportEntries.sycm+'mc/mq/market_rank.htm';
 const pages={
  [reportEntries.dmp.split('#')[0]]:tabs('搜索热门',`<table>
   <tr><th>商品名称</th><th>排名</th><th>上架天数</th><th>统计日期</th></tr>
   <tr><td><a href="https://detail.tmall.com/item.htm?id=765123432123&spm=tracking">恒温花洒</a></td><td>8</td><td>17</td><td>2026-12-01</td></tr>
   <tr><td><a href="https://detail.tmall.com/item.htm?id=123&id=234">喷头</a></td><td>9</td><td>22</td><td>2026-12-01</td></tr>
   <tr><td><a href="https://example.org/?id=567">软管</a></td><td>17</td><td>12</td><td>2026-12-01</td></tr>
  </table>`),
  [reportEntries.bi]:tabs('竞店上新监控',`<table>
   <tr><th>店铺</th><th>商品信息</th><th>SKU</th><th>上新日期</th><th>到手价</th><th>会员账号</th></tr>
   <tr><td>厨卫店</td><td>手持花洒</td><td>白色</td><td>2026-12-03</td><td>52</td><td>unrelated</td></tr>
  </table>`),
  [reportEntries.sycm]:`<a href="https://example.org/">市场洞察</a><a href="/admin">市场排行</a>
   <a href="${rank}?token=secret">市场排行</a><a href="${rank}" hidden>商品排行</a>
   <a href="${home}?spm=hidden" onclick="throw Error('must not click anchor')">市场洞察</a>`,
  [home]:`<a href="${rank}?scm=test">市场排行</a>`,
  [rank]:`<table><tr><th>类目</th><th>价格带</th><th>交易增速</th></tr>
   <tr><td>花洒</td><td>50-80元</td><td>7.5%</td></tr></table>`
 };
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:pages[route.request().url().split('#')[0]]||'<p>missing</p>'}));
 const api=createAgentReports({enabled:()=>true,openSession:async()=>({
  async open(url){navigations.push(url);await page.goto(url);},
  async blocked(){return false;},async evaluate(expr){return page.evaluate(expr);},async close(){}
 })});
 async function read(site,goal){
  const tool='agent-browser-'+site+'-workbench_browser_';
  const sessionId='session-'+site;
  const result=await api.invoke(tool+'snapshot',{sessionId,entryUrl:reportEntries[site]},{reportGoal:goal});
  await api.invoke(tool+'release',{sessionId});
  const report=result.structuredContent;
  assert.equal(report.blocked,'');
  assert.doesNotMatch(JSON.stringify(report),/tracking|unrelated|无关商品|spm=|scm=|secret/);
  return report;
 }
 const result=await runBrowserAgent({goal:'达摩盘搜索新品',browserSiteId:'agent-browser-dmp'},api);
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.artifacts[0].title,/搜索热门/);
 assert.doesNotMatch(JSON.stringify(result),/tracking|无关商品/);
 const materials=analysisEvidence({observations:result.artifacts});
 assert.deepEqual(tmallTableProducts(materials),['https://detail.tmall.com/item.htm?id=765123432123']);
 assert.equal(selectionSignals('搜索新品',materials).newProducts.count,1);
 const bi=await read('bi','查竞店上新');
 assert.match(bi.title,/竞店上新/);
 assert.match(bi.text,/厨卫店\t手持花洒\t白色\t2026-12-03\t52/);
 const sycm=await read('sycm','核对生意参谋市场排行');
 assert.equal(sycm.url,rank);
 assert.match(sycm.title,/市场排行/);
 assert.match(sycm.text,/花洒\t50-80元\t7.5%/);
 assert.deepEqual(navigations,[reportEntries.dmp,reportEntries.bi,reportEntries.sycm,home,rank]);
});

test('an explicit board cannot be substituted by another one; BI listings need no invented sales metric',async()=>{
 const tables={
  dmp:[[['商品','榜单','排名'],['热卖花洒','销量明星','4'],['超薄花洒','搜索热门','9']]],
  bi:[[['店铺名称','商品名称','上新日期','会员号'],['厨卫店','顶喷','2026-12-04','private'],['其他店','喷头','','hidden']]]
 };
 const api=createAgentReports({enabled:()=>true,openSession:async site=>({
  open:async()=>{},blocked:async()=>false,close:async()=>{},
  evaluate:async expr=>{
   assert.doesNotMatch(expr,/sensitive-brief/);
   return {tables:tables[site]};
  }
 })});
 const read=async(site,goal)=>{
  const tool='agent-browser-'+site+'-workbench_browser_';
  const args={sessionId:'s1',entryUrl:reportEntries[site]};
  const {structuredContent:page}=await api.invoke(tool+'snapshot',args,{reportGoal:goal+' sensitive-brief'});
  if(!page.blocked)await api.invoke(tool+'release',{sessionId:'s1'});
  return page;
 };
 const dmp=await read('dmp','搜索新品');
 assert.deepEqual(dmp.tables,[[['商品','榜单','排名'],['超薄花洒','搜索热门','9']]]);
 const missing=await read('dmp','只核对热销新品');
 assert.ok(missing.blocked);
 assert.deepEqual(missing.tables,[]);
 const bi=await read('bi','看竞店上新');
 assert.deepEqual(bi.tables,[[['店铺名称','商品名称','上新日期'],['厨卫店','顶喷','2026-12-04']]]);
});
