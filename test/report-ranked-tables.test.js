import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportTables} from '../src/browser/report-page.js';

const entry='https://sycm.taobao.com/';
const source=entry+'mc/free/search_rank';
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
 await page.goto(source+'?dateRange=2025-06-13%7C2025-06-13&dateType=day&parentCateId=4186&cateId=58903412');
 await page.evaluate(async entry=>{
  const {observeScreen}=await import('/report-screen.js');
  const args=['sycm',entry,'test','搜索词'];
  window.see=()=>observeScreen(...args);
 },entry);
 return page;
}

test('rank-only placeholders never count as business evidence but zero and a named rank survive',()=>{
 const fields=['排名','搜索词','搜索人气','支付转化率'];
 const table=[fields,['1','','--','--'],['2','加载中…','…','-'],['3','花洒','0','0%'],['4','节水花洒','--','--']];
 assert.deepEqual(reportTables([table]),[[fields,['3','花洒','0','0%'],['4','节水花洒','','']]]);
 assert.deepEqual(reportTables([[['商品','销量排名','榜单'],['--','12','销量明星']]]),[]);
});

test('sortable rank columns, batched loading and grouped heading layout keep visible measures and no private data',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 await page.setContent('<table><thead><tr><th rowspan="2">排名</th><th rowspan="2"><button>搜索词</button></th>'+
  '<th colspan="2">搜索指标</th><th rowspan="2">账号</th></tr><tr><th>搜索人气<i class="next-icon">icon</i></th>'+
  '<th>支付转化率▲</th></tr></thead><tbody><tr><td>1</td><td>--</td><td>--</td><td>--</td><td>private</td></tr></tbody></table>');
 const initial=await page.evaluate(async()=>({screen:await see(),shell:window.muyajuScreen.scan.tableShell,pending:window.muyajuScreen.scan.pending}));
 assert.equal(initial.shell,true);
 assert.ok(!initial.pending);
 assert.deepEqual(initial.screen.tables,[]);
 await page.evaluate(()=>{
  const body=document.querySelector('tbody');
  body.setAttribute('aria-busy','true');
  body.innerHTML='<tr><td>1</td><td>花洒<span hidden>private</span></td><td>１，２３４<span>环比 +3%</span></td><td>2.5%</td><td>private</td></tr>';
 });
 assert.deepEqual((await page.evaluate(()=>see())).tables,[]);
 assert.equal(await page.evaluate(()=>window.muyajuScreen.scan.pending),true);
 await page.evaluate(()=>document.querySelector('tbody').removeAttribute('aria-busy'));
 const screen=await page.evaluate(()=>see());
 assert.equal(screen.url,source);
 assert.deepEqual(screen.tables,[[['排名','搜索词','搜索人气','支付转化率'],['1','花洒','1,234','2.5%']]]);
 assert.doesNotMatch(JSON.stringify(screen),/private|2025-06-13|58903412/);
});

test('only a matching fixed header in the same component can label a separate scroll body',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const page=await fixture(t);
 const header='<table><thead><tr><th>搜索词</th><th>搜索人气</th><th>账号</th></tr></thead></table>';
 const body='<table><tbody><tr><td>花洒</td><td>488</td><td>private</td></tr></tbody></table>';
 await page.setContent('<div class="ant-table-header">'+header+'</div><div class="ant-table-body">'+body+'</div>');
 assert.deepEqual((await page.evaluate(()=>see())).tables,[[['搜索词','搜索人气'],['花洒','488']]]);
 await page.setContent('<div class="next-table-header">'+header+'</div><div class="ant-table-body">'+body+'</div>');
 assert.deepEqual((await page.evaluate(()=>see())).tables,[]);
 await page.setContent('<table><thead><tr><th rowspan=2>搜索词</th><th colspan=2>上月</th></tr><tr><th>搜索人气</th><th>点击量</th></tr></thead>'+
  '<tbody><tr><td>花洒</td><td>310</td><td>100</td></tr></tbody></table>');
 assert.deepEqual((await page.evaluate(()=>see())).tables,[]);
});
