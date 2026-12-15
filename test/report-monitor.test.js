import test from 'node:test';
import assert from 'node:assert/strict';
import {createReportMonitor} from '../src/workforce/report-monitor.js';

const header=['商品名称','销量'];
const counts=({rows,added,clicks,scrolls})=>({rows,added,clicks,scrolls});
const page=(labels=[],rows=[],extra={})=>({
 url:'https://dmp.taobao.com/rank',
 controls:labels.map((label,i)=>({label,ref:'item-'+i})),
 tables:rows.length?[[header,...rows]]:[],...extra
});
const click=(label,outcome='observed')=>({label,outcome});
const down={direction:'down',label:'向下滚动',outcome:'observed'};
const up={direction:'up',label:'向上滚动',outcome:'observed'};

test('row identity includes source, header and cell values, independent of order and snapshot metadata',()=>{
 const {observe}=createReportMonitor();
 const a=['花洒','102'],b=['水龙头','0'];
 const first=observe(page([], [a,b,a,header,['',''],['残缺行']]));
 assert.deepEqual(counts(first),{rows:2,added:2,clicks:0,scrolls:0});
 const reordered=observe(page([],[],{snapshotId:'new',title:'第二屏',scroll:{position:520},
  tables:[[[' 商品名称 ','销量'],b,['  花洒 ',102]],[header,a]]}),down);
 assert.deepEqual(counts(reordered),{rows:2,added:0,clicks:0,scrolls:1});
 const changed=observe(page([],[],{tables:[[['商品名称','排名'],a],[header,b]]}),click('排名'));
 assert.deepEqual(counts(changed),{rows:3,added:1,clicks:1,scrolls:1});
 const elsewhere=observe(page([], [a],{url:'https://sycm.taobao.com/report'}),click('商品排行'));
 assert.deepEqual(counts(elsewhere),{rows:4,added:1,clicks:2,scrolls:1});
 const blocked=observe(page([], [['未核实','123']],{blocked:'请登录'}),click('市场'));
 assert.equal(blocked.rows,4);
 assert.equal(blocked.added,0);
});

test('the fourteen-step market route keeps advancing through menus before the first data row',()=>{
 const {observe}=createReportMonitor();
 const labels=['进入后台','市场','向下滚动','市场排行','查看行业排行','查看品类分析','查看商品类目','查看花洒类目',
  '查看商品排名','查看统计周期','查看分析维度','查看交易指标','查看商品明细','查看数据'];
 observe(page([labels[0]]));
 let status;
 for(const [i,label] of labels.entries()){
  const next=labels[i+1];
  const screen=next==='向下滚动'?page([],[],{scroll:{position:0,down:true}}):
   next?page([next]):page([], [['可调花洒','165']]);
  status=observe(screen,label==='向下滚动'?down:click(label));
  assert.equal(status.stop,undefined,label);
 }
 assert.deepEqual(counts(status),{rows:1,added:1,clicks:13,scrolls:1});
});

test('overlapping, virtualized lists continue past a hundred screens while yielding new data',()=>{
 const {observe}=createReportMonitor();
 const row=i=>['款式 '+i,'15'];
 observe(page(['商品榜'],[row(0)]));
 for(let i=1;i<=180;i++){
  const next=observe(page(['商品榜'],[row(i-1),row(i)],{scroll:{position:500}}),down);
  assert.deepEqual(counts(next),{rows:i+1,added:1,clicks:0,scrolls:i});
 }
});

test('a changed heading, position and control handles do not count as fresh rows or links',()=>{
 const {observe}=createReportMonitor();
 const same=i=>page([], [['花洒','10']],{title:'第 '+i+' 屏',scroll:{position:i*600},
  controls:[{label:'市场排行',ref:'regenerated-'+i}]});
 observe(same(0));
 for(let i=1;i<6;i++)assert.equal(observe(same(i),down).stop,undefined);
 const stalled=observe(same(6),down);
 assert.match(stalled.stop,/滚动/);
 assert.equal(stalled.rows,1);
 assert.equal(stalled.added,0);
 assert.equal(stalled.scrolls,6);
 assert.deepEqual(observe(same(7),down),stalled);
});

test('new menu choices and fresh rows reset a stalled scroll streak',()=>{
 const {observe}=createReportMonitor();
 let screen=page();
 observe(screen);
 for(const next of [page(['展开类目']),page(['展开类目'],[['花洒','1']])]){
  for(let i=0;i<5;i++)assert.equal(observe(screen,down).stop,undefined);
  screen=next;
  assert.equal(observe(screen,down).stop,undefined);
 }
});

test('three different column, date and ranking choices leave the supervisor free to find the table',()=>{
 const {observe}=createReportMonitor();
 const labels=['销量明星','2026-12-13','市场榜单NEW','2026-12-12','2026-12-11','2026-12-10','花洒类目'];
 observe(page(labels));
 for(const label of labels.slice(0,-1)){
  const status=observe(page(labels,[],{title:label}),click(label,'unchanged'));
  assert.equal(status.stop,undefined,label);
  assert.equal(status.rows,0);
  assert.equal(status.atEnd,false);
 }
 const data=observe(page(labels,[['花洒','10']],{scroll:{report:true,down:false}}),click(labels.at(-1)));
 assert.equal(data.stop,undefined);
 assert.equal(data.added,1);
 assert.equal(data.atEnd,true);
});

test('two recurring menu layouts are not a loop when the supervisor tries a different visible entry',()=>{
 const {observe}=createReportMonitor();
 const menu=page(['销量明星','市场榜单NEW']),filters=page(['2026-12-13','2026-12-12']);
 observe(menu);
 assert(!observe(filters,click('销量明星')).stop);
 assert(!observe(menu,click('2026-12-13')).stop);
 assert(!observe(filters,click('市场榜单NEW')).stop);
 assert(!observe(menu,click('2026-12-12')).stop);
 assert.equal(observe(page([],[['花洒','10']]),down).added,1);
});

test('three ineffective clicks on one target stop despite a shifted view and changing badges',()=>{
 const {observe}=createReportMonitor();
 const screen=page(['销量明星','市场榜单']);
 observe(screen);
 assert(!observe(page(['销量明星NEW','市场榜单']),click('销量明星','unchanged')).stop);
 const shifted=page(['销量明星NEW','市场榜单'],[],{scroll:{position:450}});
 assert(!observe(shifted,down).stop);
 assert(!observe(page(['销量明星（3）','市场榜单']),click('销量明星NEW','unchanged')).stop);
 const stalled=observe(shifted,click('销量明星（3）','unchanged'));
 assert.match(stalled.stop,/连续三次点击同一入口/);
 assert.equal(stalled.clicks,3);
 assert.equal(stalled.scrolls,1);
});

test('selecting different dates does not turn an empty menu into progress or hide a stalled scroll',()=>{
 const labels=Array.from({length:9},(_,i)=>'2026-12-'+(10+i));
 for(const direction of ['click','scroll']){
  const {observe}=createReportMonitor();
  observe(page(labels));
  const limit=direction==='click'?8:6;
  for(let i=1;i<=limit;i++){
   const status=direction==='click'?observe(page(labels),click(labels[i],'unchanged')):
    observe(page([labels[i]],[],{scroll:{position:i*500,down:true}}),down);
   if(i<limit)assert.equal(status.stop,undefined);
   else assert.match(status.stop,direction==='click'?/菜单操作/:/滚动/);
  }
 }
});

test('returning to a menu permits a new choice but repeated reversals and short cycles stop',()=>{
 const {observe}=createReportMonitor();
 const first=page(['首页','榜单']),second=page(['市场']);
 observe(first);
 assert(!observe(second,down).stop);
 assert(!observe(first,up).stop);
 assert(!observe(page(['新品排行']),click('榜单')).stop);
 assert.equal(observe(page([], [['花洒','13']]),click('新品排行')).added,1);

 const bouncing=createReportMonitor();
 bouncing.observe(first);
 bouncing.observe(second,down);
 bouncing.observe(first,up);
 assert.match(bouncing.observe(second,down).stop,/往返/);

 for(const length of [2,3,4]){
  const cycle=createReportMonitor();
  for(let i=0;i<2*length;i++){
   const status=cycle.observe(page([['商品榜','行业榜','品牌榜','搜索榜'][i%length]]),i?click('查看'):undefined);
   if(i<2*length-1)assert.equal(status.stop,undefined);
   else assert.match(status.stop,/往返/);
  }
 }
});

test('changing among known menus without useful progress is bounded even without a regular cycle',()=>{
 const {observe}=createReportMonitor();
 const labels=['市场','搜索排行','竞店上新','行业榜单'];
 observe(page(labels));
 const paths=[[0],[1,2],[0,2],[1],[2,3],[3],[0,1],[0,3]];
 for(const [i,path] of paths.entries()){
  const status=observe(page(path.map(index=>labels[index])),click(labels[i%labels.length]));
  if(i<paths.length-1)assert.equal(status.stop,undefined);
  else assert.match(status.stop,/菜单操作/);
 }
});

test('the inactivity clock is renewed by fresh rows and not by time spent on a healthy long report',()=>{
 let now=0;
 const monitor=createReportMonitor({clock:()=>now});
 monitor.observe(page());
 for(let i=1;i<=4;i++){
  now+=29*60*1000;
  const result=monitor.observe(page([], [['花洒',i]],{scroll:{report:true,down:false}}),down);
  assert.equal(result.atEnd,true);
  monitor.confirmedBoundary();
  assert.equal(result.added,1);
  assert.equal(result.stop,undefined);
 }
 now+=29*60*1000;
 assert(!monitor.observe(page(['下一个新菜单'],[['花洒',4]]),click('查看')).stop);
 now+=60*1000;
 const stalled=monitor.observe(page(['另一个新菜单'],[['花洒',4]]),click('继续查看'));
 assert.match(stalled.stop,/长时间未取得/);
 assert.equal(stalled.rows,4);
 assert.equal(stalled.added,0);
 assert.equal(stalled.atEnd,false);
 assert.deepEqual(monitor.observe(page(),up),stalled);
});

const bottom={report:true,position:500,up:true,down:false};
const table=(scroll=bottom,labels=[])=>page(labels,[['花洒','18']],{scroll});

test('completion requires current rows and an explicit bottom of the verified table container',()=>{
 const {observe}=createReportMonitor();
 for(const screen of [table(null),table({down:false}),table({report:false,down:false}),table({report:true}),
  table({...bottom,down:true}),page([],[],{scroll:bottom}),page([], [['','']],{scroll:bottom}),
  {...table(),blocked:'请登录'}]){
  const status=observe(screen);
  assert.equal(status.atEnd,false);
  assert(status.coverage);
 }
 const verified=observe(table(bottom,['更多功能','上一页']));
 assert.equal(verified.atEnd,true);
 assert.match(verified.coverage,/已到底/);
 assert.equal(verified.rows,1);
 assert.equal(verified.added,0);
 const moved=observe(table({...bottom,down:true}),up);
 assert.equal(moved.atEnd,false);
 assert.match(moved.coverage,/仍可向下/);
});

test('pagination hints override a scrollbar at its lower boundary, including separate plugin signals',()=>{
 for(const label of ['下一页','下 页','查看更多（15）','加载更多','下一屏','继续加载','展示更多商品','Next page','下一批']){
  const {observe}=createReportMonitor();
  const status=observe(table(bottom,[label]));
  assert.equal(status.atEnd,false,label);
  assert.match(status.coverage,/翻页/);
 }
 const {observe}=createReportMonitor();
 const status=observe(table({...bottom,more:true}));
 assert.equal(status.atEnd,false);
 assert.match(status.coverage,/加载更多/);
 const last=observe(page([], [['花洒','19']],{scroll:{...bottom,more:false}}),click('下一页'));
 assert.equal(last.atEnd,true);
 assert.equal(last.rows,2);
});

test('a later bottom cannot prove completeness after truncation earlier in the report',()=>{
 const {observe}=createReportMonitor();
 const partial=observe(table({...bottom,truncated:true,down:true}));
 assert.equal(partial.atEnd,false);
 assert.match(partial.coverage,/截断/);
 const last=observe(page([], [['花洒','19']],{scroll:bottom}),down);
 assert.equal(last.rows,2);
 assert.equal(last.atEnd,false);
 assert.match(last.coverage,/截断/);
});

test('dynamic button counters and changing captions cannot mask empty scrolling',()=>{
 for(const inReport of [false,true]){
  const {observe}=createReportMonitor();
  const screen=i=>page([inReport?'不同入口'+'甲乙丙丁戊己庚'[i]:'操作入口（'+i+'）'],
   inReport?[['花洒','18']]:[],{title:'画面 '+i,scroll:{report:inReport,down:true,position:i*600}});
  observe(screen(0));
  let result;
  for(let i=1;i<=6;i++)result=observe(screen(i),down);
  assert.equal(result.atEnd,false);
  assert.match(result.stop,/滚动/);
  assert.equal(result.rows,inReport?1:0);
 }
});

test('a streaming table cannot keep its task alive by appending unique rows with no verifiable end',()=>{
 let now=0;
 const watch=createReportMonitor({clock:()=>now,timeoutMs:100});
 const feed=()=>page([], [['新行',String(now)]],{scroll:{report:true,down:true,position:now}});
 watch.observe(feed());
 now=70;
 assert(!watch.observe(feed(),down).stop);
 watch.confirmedBoundary(); // no end was observed, cannot begin a new window
 now=115;
 const stopped=watch.observe(feed(),down);
 assert.equal(stopped.added,1);
 assert.match(stopped.stop,/未核实报表边界/);
 assert.equal(stopped.atEnd,false);
});

test('a confirmed end allows a new reporting window, even across a long daily run',()=>{
 let now=0;
 const watch=createReportMonitor({clock:()=>now,timeoutMs:100});
 for(let day=0;day<7;day++){
  for(const downwards of [true,false]){
   now+=80;
   const current=watch.observe(page([], [['商品',String(now)]],{scroll:{report:true,down:downwards}}),down);
   assert.equal(current.atEnd,!downwards);
   assert.equal(current.stop,undefined);
  }
  watch.confirmedBoundary();
 }
});

test('changing URLs, fresh rows and pagination controls without a scroll sensor cannot reset the stream watchdog',()=>{
 let now=0;
 const watch=createReportMonitor({clock:()=>now,timeoutMs:100});
 const current=()=>({...page(['下一页'],[['新商品',String(now)]]),url:'https://example.org/list/'+now});
 watch.observe(current());
 now=60;
 assert(!watch.observe(current(),click('下一页')).stop);
 now=110;
 const paused=watch.observe(current(),click('下一页'));
 assert.equal(paused.rows,3);
 assert.match(paused.stop,/未核实报表边界/);
 assert.equal(paused.atEnd,false);
});

test('a new full screen on every click still has to be verified before another expansion',()=>{
 let now=0;
 const watch=createReportMonitor({clock:()=>now,timeoutMs:100});
 watch.observe(table());
 now=110;
 const last=watch.observe(page([], [['花洒A','12']],{scroll:bottom}),click('另一个榜单'));
 assert.equal(last.reviewDue,true);
 assert.equal(last.atEnd,true);
 assert(!last.stop);
 assert.equal(watch.observe(page([], [['花洒B','13']],{scroll:bottom}),down).added,0);
 watch.confirmedBoundary();
 assert.equal(watch.observe(page([], [['花洒C','14']],{scroll:bottom}),down).reviewDue,undefined);
});
