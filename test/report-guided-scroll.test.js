import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {reportTables} from '../src/browser/report-page.js';

const entry='https://sycm.taobao.com/';
const source=entry+'mc/free/search_rank';
const header='<tr><th>搜索词</th><th>搜索人气</th><th>账号</th></tr>';
const rows=(n,extra='')=>Array.from({length:n},(_,i)=>'<tr><td>花洒'+extra+'</td><td>'+(i+1)+'</td><td>私密</td></tr>').join('');
async function fixture(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1200,height:800}});
 await page.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  return file?route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))}):
   route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 await page.goto(source+'?dateType=day&cateId=124');
 await page.evaluate(async entry=>{
  const {observeScreen,interactScreen}=await import('/report-screen.js');
  const args=['sycm',entry,'test','搜索词'];
  window.muyajuInteract=interactScreen;
  window.see=()=>observeScreen(...args);
  window.down=()=>interactScreen(...args.slice(0,3),undefined,'down');
 },entry);
 return page;
}
async function collect(page,expected){
 const seen=new Set();
 let samples=0;
 while(true){
  assert.ok(++samples<=expected,'scroll must terminate');
  const screen=await page.evaluate(()=>see());
  assert.equal(screen.condition,'ok');
  assert.equal(screen.url,source);
  assert.equal(screen.scroll.report,true);
  assert.equal(screen.scroll.truncated,undefined);
  assert.deepEqual(screen.tables,reportTables(screen.tables));
  assert.doesNotMatch(JSON.stringify(screen),/私密|控件外|cateId|账号/);
  // The extension waits for samples to settle before each command.
  assert.deepEqual(await page.evaluate(()=>see().then(s=>s.tables)),screen.tables);
  for(const table of screen.tables){
   assert.ok(table.length<=30);
   for(const row of table.slice(1))seen.add(Number(row[1]));
  }
  if(!screen.scroll.down)break;
  assert.equal(await page.evaluate(()=>down()),'acted');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 }
 assert.deepEqual([...seen],Array.from({length:expected},(_,i)=>i+1));
 return samples;
}
test('guided reports read overlapping viewports of the table pane rather than a menu or document',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 await page.evaluate(html=>document.body.innerHTML=html,
  '<nav style="overflow:auto;height:120px"><div style="height:900px">控件外</div></nav>'+
  '<div id="pane" style="height:220px;overflow:auto"><table>'+header+rows(104)+'</table></div><div style="height:1200px"></div>');
 await collect(page,104);
 assert.deepEqual(await page.evaluate(()=>[scrollY,document.querySelector('nav').scrollTop,pane.scrollTop===pane.scrollHeight-pane.clientHeight]),[0,0,true]);
 await page.evaluate(()=>document.body.innerHTML='<input type="password">');
 assert.deepEqual(await page.evaluate(()=>see()),{condition:'login'});
});
test('guided report batches advance within one dense viewport past both row and payload limits',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 for(const [count,extra] of [[63,''],[50,'款'.repeat(100)]]){
  await page.evaluate(html=>document.body.innerHTML=html,
   '<style>table{border-collapse:collapse;font-size:8px;line-height:9px}td,th{padding:0}</style><table>'+header+rows(count,extra)+'</table>');
  assert.equal(await page.evaluate(()=>document.scrollingElement.scrollHeight),800);
  assert.equal(await collect(page,count),count===63?3:2);
 }
});
test('guided virtual table reads freshly rendered rows and reports omitted columns',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 await page.evaluate(header=>{
  document.body.innerHTML='<style>table{border-collapse:collapse}th,td{padding:0;height:25px}</style><div id="scrollbox" style="height:250px;overflow:auto"><div style="height:1750px;position:relative"><table style="position:absolute"></table></div></div>';
  scrollbox.onscroll=()=>{
   const start=Math.floor(scrollbox.scrollTop/25);
   const table=document.querySelector('table');
   table.style.top=start*25+'px';
   table.innerHTML=header+Array.from({length:9},(_,i)=>'<tr><td>花洒</td><td>'+(start+i+1)+'</td><td>私密</td></tr>').join('');
  };
  scrollbox.onscroll();
 },header);
 await collect(page,69);
 await page.evaluate(()=>document.body.innerHTML='<table><tr><th>商品</th>'+'<th>排名</th>'.repeat(12)+'</tr><tr><td>花洒</td>'+'<td>1</td>'.repeat(12)+'</tr></table>');
 const report=await page.evaluate(()=>see());
 assert.equal(report.scroll.truncated,true);
 assert.equal(report.tables[0][0].length,12);
});
test('a scroll boundary does not imply the last report page',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 for(const [pager,more] of [
  ['<button aria-label="下一页">›</button>',true],
  ['<a rel="next" href="/mc/free/search_rank">›</a>',true],
  ['<button>加载更多</button>',true],
  ['<button>下一屏</button>',true],
  ['<ul class="ant-pagination"><li aria-current="page">2</li><li>3</li></ul>',true],
  ['<nav><a aria-current="page">1</a><a>2</a></nav>',true],
  ['<nav aria-label="分页"><a>1</a><a>2</a></nav>',true],
  ['<div class="pager">2 / 2</div>',undefined],
  ['<button disabled>下一页</button>',undefined],
  ['<button hidden aria-label="下一页">›</button>',undefined],
  ['<ul class="ant-pagination"><li>1</li><li aria-current="page">2</li><li class="ant-pagination-next ant-pagination-disabled"><button aria-label="下一页">›</button></li></ul>',undefined]
 ]){
  await page.evaluate(html=>document.body.innerHTML=html,'<table>'+header+rows(2)+'</table>'+pager);
  const screen=await page.evaluate(()=>see());
  assert.equal(screen.scroll.more,more,pager);
 }
});
test('a complete native table publishes only a hash of the canonical projected business rows at the top',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 const data=Array.from({length:92},(_,i)=>['花洒',String(i+1)]);
 const digest=()=>createHash('sha256').update(JSON.stringify([['搜索词','搜索人气'],...data])).digest('hex');
 const html='<table>'+header+rows(data.length)+rows(1)+'</table>';
 for(const table of [html,'<div style="height:210px;overflow:auto">'+html+'</div>']){
  await page.evaluate(html=>document.body.innerHTML=html,table);
  let sample=await page.evaluate(()=>see());
  assert.equal(sample.scroll.contentRows,data.length);
  assert.equal(sample.scroll.contentHash,digest());
  assert.ok(sample.tables[0].length<30);
  assert.doesNotMatch(JSON.stringify(sample.tables),/私密|92/);
  await page.evaluate(()=>{
   const row=document.querySelector('table').rows[92];
   row.cells[2].textContent='隐藏标签';
   row.cells[0].insertAdjacentHTML('beforeend','<span hidden>不可读</span>');
  });
  assert.equal((await page.evaluate(()=>see())).scroll.contentHash,digest());
  await page.evaluate(()=>document.querySelector('table').rows[92].cells[1].textContent='9876');
  data.at(-1)[1]='9876';
  sample=await page.evaluate(()=>see());
  assert.equal(sample.scroll.contentHash,digest());
  assert.doesNotMatch(JSON.stringify(sample.tables),/不可读|隐藏标签|9876/);
  data.at(-1)[1]='92';
  assert.equal(await page.evaluate(()=>down()),'acted');
  assert.equal((await page.evaluate(()=>see())).scroll.contentHash,undefined);
 }
});
test('unconfirmed, paged, virtual, hidden and multiple tables never mark an entire dataset as reusable',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 const html='<table>'+header+rows(40)+'</table>';
 for(const frame of [html+html,html+'<div style="height:100px"></div>','<button disabled>下一页</button>'+html,
  '<div class="pager">2/2</div>'+html,'<div class="virtual-list">'+html+'</div>',html.replace('<table>','<table aria-rowcount="120">'),
  html.replace('<tr><td>','<tr hidden><td>'),html.replace('<tr><td>','<tr style="transform:translateY(1px)"><td>'),
  html.replace('<tr><td>','<tr><td>'+('长'.repeat(124))),html.replace('<table>','<table data-has-more="true">')]){
  await page.evaluate(body=>document.body.innerHTML='<div style="height:190px;overflow:auto">'+body+'</div>',frame);
  const info=await page.evaluate(()=>see().then(s=>s.scroll));
  assert.equal(info.contentHash,undefined);
  assert.equal(info.contentRows,undefined);
 }
});
const controls='<div role="group" aria-label="统计日期"><button aria-pressed="true">2024-02-28</button><button aria-pressed="false">2024-02-29</button></div>';
test('selected daily filter applies to the projected report, digest and only fresh rows after switching dates',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 await page.evaluate(html=>{
  document.body.innerHTML=html;
  const [a,b]=document.querySelectorAll('button');
  b.onclick=()=>{a.setAttribute('aria-pressed','false');b.setAttribute('aria-pressed','true');};
 },controls+'<div style="height:230px;overflow:auto"><table>'+header+rows(55)+'</table></div>');
 const first=await page.evaluate(()=>see());
 assert.deepEqual(first.tables[0][0],['搜索词','搜索人气','统计日期']);
 assert.deepEqual(first.tables[0][1],['花洒','1','2024-02-28']);
 const data=[first.tables[0][0],...Array.from({length:55},(_,i)=>['花洒',String(i+1),'2024-02-28'])];
 assert.equal(first.scroll.contentHash,createHash('sha256').update(JSON.stringify(data)).digest('hex'));
 const next=first.controls.find(c=>c.label==='2024-02-29');
 assert.equal(await page.evaluate(([entry,ref])=>window.muyajuInteract('sycm',entry,'test',ref),[entry,next.ref]),'acted');
 for(let i=0;i<2;i++){
  const wait=await page.evaluate(()=>see());
  assert.equal(wait.stale,true);
  assert.deepEqual(wait.tables,[]);
  assert.equal(wait.scroll.contentHash,undefined);
 }
 assert.equal(await page.evaluate(()=>down()),'changed');
 await page.evaluate(()=>document.querySelector('table').rows[1].cells[1].textContent='165');
 const fresh=await page.evaluate(()=>see());
 assert.equal(fresh.stale,false);
 assert.notEqual(fresh.scopeHash,first.scopeHash);
 assert.deepEqual(fresh.tables[0][1],['花洒','165','2024-02-29']);
 assert.equal(await page.evaluate(()=>down()),'acted');
 const later=await page.evaluate(()=>see());
 assert.equal(later.scopeHash,fresh.scopeHash);
 assert.ok(later.tables[0].slice(1).every(row=>row[2]==='2024-02-29'));
});
test('daily projection never infers a date from a URL, ambiguous filters or a conflicting report',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 const table='<table>'+header+rows(2)+'</table>';
 const day='?dateType=day&dateRange=2024-02-28%7C2024-02-28';
 const caption='<div aria-label="统计日期"><span>2024-02-28</span></div>';
 for(const [group,query,content=table,date] of [
  [caption,day,table,'2024-02-28'],[caption,''],[caption.replace('28','29'),day],
  [caption.replace('span','button'),day],[caption.replace('span','span hidden'),day],
  [caption.replace('统计日期','上架日期'),day],[caption+controls,day],
  ['',day],[controls.replace('统计日期','上架日期'),day],[controls.replace('2024-02-28','2023-02-29'),''],
  [controls.replace('false','true'),day],[controls+controls,day],[controls+'<button aria-pressed="true">近5天</button>',day],
  [controls,'?dateRange=2024-02-25%7C2024-02-28'],[controls,'?dateType=recent30'],[controls,'?date=2024-02-27'],
  [controls,day+'#/search?dateRange=2024-02-27%7C2024-02-27'],
  [controls,day,table.replace('搜索人气','近7日搜索人气')],[controls,day,table+table],
  [controls,day,table,'2024-02-28'],[controls.replace('2024-02-28','2024年2月28日'),day,table,'2024-02-28']
 ]){
  const screen=await page.evaluate(([html,query])=>{
   delete globalThis.muyajuScreen;
   history.replaceState(null,'',location.pathname+query);
   document.body.innerHTML=html;
   return see();
  },[group+content,query]);
  assert.equal(screen.condition,'ok');
  assert.equal(screen.tables[0][1][2],date,group+query);
 }
 await page.evaluate(html=>document.body.innerHTML=html,controls+'<table><tr><th>统计日期</th><th>搜索人气</th></tr><tr><td>2024-02-21</td><td>32</td></tr></table>');
 assert.deepEqual((await page.evaluate(()=>see())).tables,[[['统计日期','搜索人气'],['2024-02-21','32']]]);
});

test('menu hover tolerates an unrelated rerender, but never clicks a replaced target or an expanded submenu',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 for(const mode of ['rerender','replace','expand']){
  const result=await page.evaluate(async({mode,entry})=>{
   document.body.innerHTML='<nav><button>市场</button><button>货品</button></nav>';
   const [market,other]=document.querySelectorAll('button');
   let clicks=0;
   document.querySelector('nav').onclick=()=>{clicks++;};
   market.onmouseover=()=>{
    if(mode==='replace')market.replaceWith(market.cloneNode(true));
    if(mode==='rerender')other.replaceWith(other.cloneNode(true));
    if(mode==='expand')market.parentElement.insertAdjacentHTML('beforeend','<button>搜索排行</button>');
   };
   const initial=await see();
   const status=await muyajuInteract('sycm',entry,'test',initial.controls.find(c=>c.label==='市场').ref);
   return [clicks,status];
  },{mode,entry});
  assert.deepEqual(result,[mode==='rerender'?1:0,mode==='replace'?'changed':'acted'],mode);
 }
});
