import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {createReportSync} from '../src/workforce/report-sync.js';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {marketFilters} from '../src/browser/dmp-filters.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createReportStore} from '../src/workforce/report-store.js';

const goal='按慕雅居选品流程，初始化花洒近5天的逐日报表数据并增量入库。用达摩盘市场排行，逐站说明已覆盖日期和缺口。';
const days=['2025-06-15','2025-06-14','2025-06-13','2025-06-12','2025-06-11'];
const reportNow=Date.parse('2025-06-16T08:00:00+08:00');
const board=reportEntries.dmp;
const reader=readFileSync(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
const fixture=readFileSync(new URL('./fixtures/dmp-market.html',import.meta.url),'utf8');
async function marketTab(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1200,height:900}});
 await tab.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:fixture}));
 await tab.goto(board);
 await tab.addScriptTag({content:reader});
 return tab;
}
const observe=(tab,id)=>tab.evaluate(([entry,id])=>muyajuObserve('dmp',entry,id,'默认报表'),[board,id]);
const interact=(tab,id,ref,scroll)=>tab.evaluate(([entry,id,ref,scroll])=>muyajuInteract('dmp',entry,id,ref,scroll),[board,id,ref,scroll]);

// The controller, checks, injected reader and on-disk database run unchanged.
// The signed-in merchant site, Chrome transport and final model reply are local fixtures.
function run(tab,file,id,stopAfter=Infinity){
 let opened=0,finished=0;
 const decisions=[],actions=[];
 const api=createAgentReports({
  enabled:site=>site==='dmp',supervised:()=>true,monitored:()=>true,
  openSession:async()=>({
   async open(){opened++;},async blocked(){return false;},async close(){},
   async localSnapshot({ref,scroll}){
    if(finished>=stopAfter)throw Error('simulate tab closing');
    if(ref||scroll){
     assert.equal(await interact(tab,id,ref,scroll),'acted');
    }
    return observe(tab,id);
   }
  })
 });
 return runBrowserAgent({goal,muyajuProcess:{category:'花洒'}},{...api,reportNow,
  guidedReports:true,watchReportProgress:true,model:{},reportStore:createReportStore(file),
  record:async e=>{if(e.phase==='browser_action')actions.push(e.label);},
  modelCall:async (_model,messages)=>{
   const {page}=JSON.parse(messages[1].content);
   decisions.push(page);
   if(page.tables.length)finished++;
   return {message:{content:JSON.stringify(page.tables.length?
    {action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]}:{action:'no_data'})}};
  }
 }).then(result=>({...result,actions,decisions,opened}));
}

test('DMP refuses the default sink shop ranking, resumes only missing days and does not rewrite the database on an empty visit',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const dir=mkdtempSync(join(tmpdir(),'report-resume-')),file=join(dir,'reports.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const tab=await marketTab(t);
 const start=await observe(tab,'start');
 assert.deepEqual(start.market,{category:'家装主材/厨房/水槽套餐',subject:'店铺',period:'近7天'});
 assert.deepEqual(start.tables[0][1],['1','测试门店','2500~5000','25万~50万','+80%~90%','销量明星']);
 assert.doesNotMatch(JSON.stringify(start),/添加关注|订阅市场资讯|统计日期|删除类目/);
 const paused=await run(tab,file,'before',2);
 assert.equal(paused.status,'needs_input',paused.summary);
 assert.deepEqual(paused.actions.slice(0,6),['分析类目','类目 · 卫浴','类目 · 花洒','榜单主体 · 宝贝','分析周期','分析周期 · 单日']);
 assert.equal(paused.decisions.length,2,JSON.stringify(paused.actions));
 assert.doesNotMatch(JSON.stringify(paused.decisions),/水槽|测试门店|2500~5000/);
 const saved=readFileSync(file);
 await tab.reload();
 await tab.addScriptTag({content:reader});
 await tab.evaluate(()=>{category.onclick=null;});
 const empty=await run(tab,file,'nothing');
 assert.match(empty.reportGaps.join(' '),/水槽套餐.*花洒.*店铺榜.*近7天/,JSON.stringify([empty.summary,empty.actions,empty.decisions.map(p=>p.title)]));
 assert.equal(empty.artifacts.length,2);
 assert.deepEqual(readFileSync(file),saved);
 await tab.evaluate(()=>{category.disabled=true;});
 const missing=await run(tab,file,'unknown');
 assert.match(missing.reportGaps.join(' '),/类目不可核实/);
 assert.equal(missing.artifacts.length,2);
 assert.deepEqual(readFileSync(file),saved);
 await tab.reload();
 await tab.addScriptTag({content:reader});
 const resumed=await run(tab,file,'after');
 assert.equal(resumed.status,'succeeded',resumed.summary);
 assert.deepEqual(resumed.reportGaps,[],resumed.summary);
 assert.deepEqual(resumed.actions.filter(c=>c.startsWith('2025')),['2025-06-14','2025-06-12','2025-06-11']);
 assert.deepEqual(resumed.trace.find(e=>e.phase==='report_coverage').cachedDays,[days[0],days[2]]);
 assert.deepEqual(resumed.artifacts.map(a=>a.browserObservation.tables[0][1].at(-1)).sort(),[...days].sort());
 for(const {browserObservation:o} of resumed.artifacts){
  assert.equal(o.tables[0][1][1],'花洒测试样本');
  assert.equal(o.quotes[0],o.tables[0][1].join('\t'));
 }
 assert.equal(await tab.evaluate(()=>writes),0);
 const satisfied=await run(tab,file,'cached');
 assert.equal(satisfied.opened,0);
 assert.equal(satisfied.decisions.length,0);
 assert.equal(satisfied.artifacts.length,5);
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  for(const table of ['report_rows','report_captures','daily_reports'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,5);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{db.close();}
});

test('empty DMP runs resume from an observed menu using fresh handles, with no stored report or blind replay',()=>{
 const site={name:'达摩盘',id:'agent-browser-dmp',endpoint:board,revision:9,executorId:'agent-browser-dmp',executorRevision:9};
 const welcome='https://dmp.taobao.com/',home=welcome+'index_new.html';
 const selected={phase:'browser_site_selected',siteId:site.id,siteRevision:9,connectorId:site.id,entryUrl:board};
 const seen=(snapshotId,url,outcome='observed')=>({snapshotId,phase:'browser_observation',siteName:site.name,outcome,url});
 const clicked=(snapshotId,label)=>({snapshotId,phase:'browser_action',siteName:site.name,action:'click',label});
 const trace=[selected,seen('1',welcome),clicked('1','进入后台'),seen('2',home),clicked('2','市场'),seen('3',home),
  clicked('3','市场榜单NEW'),seen('4',board),clicked('4','销量明星'),seen('5',board,'unchanged')];
 const open=(url,...labels)=>({url,controls:labels.map((label,i)=>({label,actions:['click'],ref:'new'+i})),tables:[]});
 const sync=(t=trace)=>createReportSync(null,site,goal,'花洒',days,t);
 const read=sync();
 assert.deepEqual(read.next(open(welcome,'进入后台')),{action:'click',label:'进入后台',ref:'new0'});
 assert.deepEqual(read.next(open(home,'经营','市场')),{action:'click',label:'市场',ref:'new1'});
 assert.equal(read.next(open(home,'市场','市场榜单NEW')).ref,'new1');
 assert.equal(read.next(open(board,'销量明星')),undefined);
 assert.equal(sync().next(open(home,'市场榜单NEW')).ref,'new0');
 for(const page of [open(welcome,'市场'),open(home,'市场','市场'),open(board,'销量明星'),
  {...open(home,'市场'),blocked:'需要验证'},{...open(home,'市场'),market:{subject:'店铺'}},
  {...open(home,'市场'),tables:[[['排名','商品名称'],['1','花洒']]]}])assert.equal(sync().next(page),undefined);
 for(const wrong of [{siteRevision:10},{entryUrl:home},{connectorId:'agent-browser-sycm'}]){
  assert.equal(sync([{...selected,...wrong},...trace.slice(1)]).next(open(welcome,'进入后台')),undefined);
 }
 assert.equal(sync([selected,seen('1',home),clicked('1','市场'),seen('2',home,'unchanged')]).next(open(home,'市场')),undefined);
 const changed=sync();changed.interrupt();
 assert.equal(changed.next(open(home,'市场')),undefined);
});

test('a daily request rejects a rolling endpoint, empty item names and store-only results, even with a metric',()=>{
 const market=createMarketTarget(goal,'花洒',()=>days,()=>undefined);
 const active={subject:'宝贝',category:'家装主材/卫浴/花洒',period:'单日'};
 const page=(period,header,item,metric='成交件数')=>({
  url:board,market:{...active,period},controls:[],scroll:{report:true,down:false},
  tables:[[[header,'统计日期',metric],[item,days[0],'21']]],text:'unverified'
 });
 for(const candidate of [
  page('近7天','商品名称','花洒'),
  page('单日','商品名称',''),
  page('单日','店铺名称','测试店'),
  page('单日','商品名称','花洒','近7天销量')
 ]){
  assert.equal(market.inspect(candidate),undefined);
  assert.deepEqual(candidate.tables,[]);
  assert.equal(candidate.text,'');
  assert.equal(candidate.scroll.report,false);
  assert(market.gap());
 }
 const daily=page('单日','商品名称','花洒');
 market.inspect(daily);
 assert.equal(daily.tables.length,1);
 assert.equal(market.gap(),'');
 const multiple=page('近7天','商品名称','花洒');
 multiple.tables[0].push(['花洒',days[1],'19']);
 market.inspect(multiple);
 assert.equal(multiple.tables.length,1);
 assert.equal(market.gap(),'');
});

test('market projection excludes account data, arbitrary periods and mislabelled filter options',()=>{
 assert.equal(marketFilters({category:'测试旗舰店',period:'2025-06-13',subject:'切换店铺',cookie:'secret'}),undefined);
 assert.deepEqual(marketFilters({category:'家装主材/卫浴/花洒',subject:'宝贝',period:'近7天',token:'secret'}),
  {category:'家装主材/卫浴/花洒',subject:'宝贝',period:'近7天'});
});

test('a retained tab halfway through a DMP product list verifies the full pane from the top without double counting',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const dir=mkdtempSync(join(tmpdir(),'report-middle-')),file=join(dir,'reports.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const tab=await marketTab(t);
 await tab.evaluate(()=>{
  shower.click();product.click();single.click();
  const body=panel.querySelector('tbody');
  body.innerHTML=Array.from({length:64},(_,i)=>'<tr><td>'+(i+1)+'</td><td>花洒'+(i+1)+'</td><td>'+i+'</td><td>175</td><td>12%</td><td></td></tr>').join('');
  panel.style.cssText='height:240px;overflow:auto';
  panel.scrollTop=1400;
  endpoint.remove();
 });
 const resumed=await run(tab,file,'middle');
 assert.equal(resumed.status,'succeeded',resumed.summary);
 assert.equal(resumed.actions[0],'向上滚动');
 assert(resumed.actions.filter(c=>c==='向下滚动').length>6);
 assert.equal(resumed.artifacts.length,1);
 const observation=resumed.artifacts[0].browserObservation;
 assert.equal(observation.sync.complete,true);
 assert.deepEqual(observation.tables[0].slice(1).map(row=>Number(row[0])),Array.from({length:64},(_,i)=>i+1));
 assert.deepEqual(resumed.trace.find(e=>e.phase==='report_coverage').days,['2025-06-13']);
});

test('a DMP period endpoint, stale product rows, unrelated actions and conflicting day captions cannot certify a new day',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const tab=await marketTab(t);
 await tab.evaluate(()=>{
  shower.click();product.click();
  endpoint.setAttribute('aria-pressed','true');
  endpoint.outerHTML='<div aria-label="统计日期">'+endpoint.outerHTML+'</div>';
  document.body.insertAdjacentHTML('beforeend','<div><span>榜单主体</span><button>订阅<span>宝贝</span></button></div>');
 });
 const original=await observe(tab,'limits');
 assert(!original.tables[0][0].includes('统计日期'));
 assert(!original.controls.some(c=>c.label.includes('宝贝')));
 const activate=original.controls.find(c=>c.label==='分析周期');
 await tab.evaluate(()=>category.innerText='家装主材/厨房/水槽套餐');
 assert.equal(await interact(tab,'limits',activate.ref),'changed');
 await tab.evaluate(()=>{
  shower.click();single.click();
  endpoint.parentElement.removeAttribute('aria-label');
  endpoint.removeAttribute('aria-pressed');
  endpoint.innerText='2025-06-14';
 });
 const conflict=await observe(tab,'future');
 assert(!conflict.tables[0][0].includes('统计日期'));
 await tab.evaluate(()=>endpoint.innerText='2025-06-13');
 const confirmed=await observe(tab,'trusted');
 assert.equal(confirmed.tables[0][1].at(-1),'2025-06-13');
 // The filter can update before the old values go away.
 await tab.evaluate(()=>{endpoint.innerText='2025-06-14';caption.innerText='分析周期：2025-06-14~2025-06-14';});
 for(let i=0;i<2;i++)assert.deepEqual((await observe(tab,'trusted')).tables,[]);
 await tab.evaluate(()=>update());
 assert.equal((await observe(tab,'trusted')).tables[0][1].at(-1),'2025-06-14');
});

test('open category and period menus scroll independently of the store ranking and expose the requested filters',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const dir=mkdtempSync(join(tmpdir(),'report-filter-')),file=join(dir,'reports.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const tab=await marketTab(t);
 await tab.evaluate(()=>{
  window.menuScrolls=[];
  const list=(root,options,role)=>{
   root.style.cssText='height:82px;overflow:auto;position:absolute;background:white;z-index:2';
   for(const text of options){
    const node=document.createElement('button');
    node.setAttribute('role',role);
    node.innerText=text;
    root.insertBefore(node,root.firstElementChild);
   }
   for(const child of root.children)child.style.display='block';
   root.addEventListener('scroll',()=>window.menuScrolls.push(root.id));
  };
  list(categories,['户外运动','食品饮料','宠物用品','汽车用品','五金工具','厨具'],'treeitem');
  list(periods,['近三十天','近60天','近15天','近90天','本月'],'option');
  panel.style.cssText='height:75px;overflow:auto;';
  document.body.style.minHeight='1800px';
 });
 const result=await run(tab,file,'popover');
 assert.equal(result.status,'succeeded',JSON.stringify([result.summary,result.actions]));
 assert.equal(result.artifacts.length,5);
 const clicks=result.actions.filter(label=>label!=='向下滚动');
 assert.deepEqual(clicks.slice(0,6),['分析类目','类目 · 卫浴','类目 · 花洒','榜单主体 · 宝贝','分析周期','分析周期 · 单日']);
 const scrolls=await tab.evaluate(()=>window.menuScrolls);
 assert(scrolls.includes('categories')&&scrolls.includes('periods'));
 assert.deepEqual(await tab.evaluate(()=>[window.scrollY,writes]),[0,0]);
});
