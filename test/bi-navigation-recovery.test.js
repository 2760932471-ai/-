import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';
import {createBiSweep} from '../src/workforce/report-bi-sweep.js';

const guide=()=>createBiSweep({category:'卫浴五金'},{subject:'product',sweep:true,question:'上新监控中有哪些同类商品已售？'});
const frame=(labels,section)=>({section,tables:[],controls:labels.map((label,i)=>({ref:'r'+i,label,actions:['click']}))});

test('未打开上新监控时明确指出所需界面，保留本站重试，不把空白页当作查完',()=>{
 const g=guide();
 assert.equal(g.inspect(frame(['上新监控'],['竞争分析'])).label,'上新监控');
 assert.equal(g.inspect(frame(['上新监控'],['竞争分析'])),undefined);
 assert.match(g.gap(),/尚未核实.*左侧店铺.*上新日期.*重试本站/);
 assert.doesNotMatch(g.gap(),/0 款|0 家/);
 assert.equal(g.finish(),'');
 assert.equal(g.position(),undefined);
 const other=guide();
 assert.equal(other.inspect(frame(['上新监控（1）','上新监控（2）'],['竞争分析'])),undefined);
 assert.match(other.gap(),/多个上新入口/);
});

test('边界 BI 排版容器内的上新卡片按实际点击区进入，并识别店铺和当日商品',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage(),entry=reportEntries.bi;
 const body='<h2>竞争分析</h2><div class="layout-item"><div style="cursor:pointer" id="tile">'+
  '<span>NEW</span><div><strong>上新监控</strong><p>实时追踪新品市场表现，快速调整营销与生产策略以适应市场反馈。</p></div></div></div>';
 await page.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body}));
 await page.goto(entry);
 await page.addScriptTag({content:await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8')});
 const now=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 await page.evaluate(day=>{
  document.getElementById('tile').addEventListener('click',()=>{
   document.body.innerHTML='<h2>上新监控</h2><div class="store active" data-store-id="1">示例卫浴旗舰店 (52)<small>添加时间：2025/03/15 未分组</small></div>'+
   '<div class="store" data-store-id="2">示例官方店 (42)<small>添加时间：2025/02/15 未分组</small></div>'+
   '<section><h3>'+day+' （上新数 1）</h3><a style="display:inline-block" href="https://detail.tmall.com/item.htm?id=3000001">'+
   '<img width="120" height="120" alt="花洒"></a></section>';
  });
 },now);
 const see=async()=>{
  const state=await page.evaluate(e=>globalThis.muyajuObserve('bi',e,'bi-sweep','默认报表',true,'bi:卫浴五金'),entry);
  assert.equal(state.condition,'ok');
  return {...state,controls:state.controls.map(c=>({...c,actions:['click']}))};
 };
 const g=guide(),start=await see();
 const choice=g.inspect(start);
 assert.equal(choice?.label,'上新监控',JSON.stringify(start.controls));
 assert.equal(await page.evaluate(([e,r])=>globalThis.muyajuInteract('bi',e,'bi-sweep',r),[entry,choice.ref]),'acted');
 const next=await see();
 assert.ok(next.controls.some(c=>c.label.includes('监控店铺（2）')));
 assert.equal(g.inspect(next)?.label,'上新商品已售（1）');
 await page.evaluate(html=>{document.body.innerHTML=html;document.querySelector('#tile').title='开通授权';},body);
 assert.equal((await see()).controls.some(c=>c.label.includes('上新监控')),false);
});
