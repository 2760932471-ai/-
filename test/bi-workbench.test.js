import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';
import {createBiSweep} from '../src/workforce/report-bi-sweep.js';
import {explore} from '../browser-connector/report-explore.js';

// The workbench-card tests model a saved home-page override, not the monitoring page.
const entry=new URL('/workTable/workTableHome',reportEntries.bi).href;
const shell='<nav><button>工作台</button></nav><aside>AI助手 帮助您进行数据分析</aside>'+
 '<section class="group"><div>竞争分析</div><div>识别竞争优势 制定有效竞争对策</div><main></main></section>';
const tile='<div class="module"><div class="application" tabindex="0" style="cursor:pointer" id="target">'+
 '<div><strong id="title">上新监控</strong><p>实时追踪新品市场表现，快速调整营销与生产策略以适应市场反馈。</p></div>'+
 '<span>NEW</span></div></div>';
const sweep=()=>createBiSweep({category:'卫浴五金'},{sweep:true,subject:'product',question:'逐家查看上新监控'});
async function fixture(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:shell}));
 await page.goto(entry);
 const reader=await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
 await page.addScriptTag({content:reader});
 return {page,reader};
}

test('边界 BI 先展示工作台后异步加载权限卡片，等到操作入口再进入店铺列表',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {page,reader}=await fixture(t);
 const previous=globalThis.chrome;
 t.after(()=>{globalThis.chrome=previous;});
 const ctx={site:'bi',windowId:1,origin:new URL(entry).origin,entry,mark:async()=>{}};
 const tab=()=>({id:2,windowId:1,url:page.url(),active:true,status:'complete'});
 let started=false,sawShell=false;
 globalThis.chrome={
  tabs:{get:async()=>tab(),query:async()=>[tab()],create:async()=>tab()},
  scripting:{executeScript:async({files,func,args=[]})=>{
   if(files)await page.evaluate(reader);
   const result=files?undefined:await page.evaluate('('+func+')(...'+JSON.stringify(args)+')');
   if(!started&&result?.controls){
    started=true;sawShell=result.tableShell&&result.controls.length===1;
    await page.evaluate(html=>setTimeout(()=>{
     document.querySelector('main').innerHTML=html;
     document.getElementById('target').addEventListener('click',()=>{
      document.body.innerHTML='<h2>上新监控</h2><div class="store active">样品旗舰店 (12)<small>添加时间：2025/03/15 未分组</small></div>'+
       '<div class="store">样品卫浴店 (11)<small>添加时间：2025/04/20 未分组</small></div>';
     });
    },1250),tile);
   }
   return [{documentId:'doc',result}];
  }}
 };
 const state={},guide=sweep();
 const call=(op,ref)=>explore(ctx,state,{op,ref,session:'entry',ranking:'bi:卫浴五金',selector:'默认报表'},async()=>{});
 const landing=await call('observe');
 assert.equal(sawShell,true);
 assert.equal(landing.condition,'ok');
 assert.deepEqual(landing.controls.map(c=>c.label),['上新监控','工作台']);
 assert.doesNotMatch(JSON.stringify(landing),/策略|反馈|AI助手|tableShell/);
 const choice=guide.inspect(landing);
 assert.equal(choice.label,'上新监控');
 const next=await call('interact',choice.ref);
 assert.equal(next.condition,'ok');
 assert.ok(next.section.some(s=>s.includes('监控店铺（1）')));
 assert.match(guide.inspect(next)?.label,/监控店铺（2）/);
});

test('边界 BI 同一完整卡片无变化后只允许尝试一次独立标题，撤销、替换和额外操作均不点',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {page}=await fixture(t);
 let session=0;
 const observe=()=>page.evaluate(([e,id])=>globalThis.muyajuObserve('bi',e,id,'默认报表',false,'bi:卫浴五金'),[entry,String(session)]);
 const click=ref=>page.evaluate(([e,id,r])=>globalThis.muyajuInteract('bi',e,id,r),[entry,String(session),ref]);
 for(const extra of ['success','noop','replaced','gated','disabled','multiple','href','loaded']){
  session++;
  await page.evaluate(([html,enabled])=>{
   document.body.innerHTML=html;window.actions=[];
   document.getElementById('target').addEventListener('click',ev=>{
    window.actions.push(ev.target.id);
    if(enabled&&ev.target.id==='title')document.body.innerHTML='<h2>上新监控</h2><div class="store active">样品店 (1)<small>添加时间：2025/12/16</small></div>';
   });
  },[shell.replace('<main></main>','<main>'+tile+'</main>'),extra==='success']);
  const guide=sweep();
  const first=guide.inspect(await observe());
  assert.equal(first.label,'上新监控');
  assert.equal(await click(first.ref),'acted');
  const second=guide.inspect(await observe());
  assert.equal(second.label,'上新监控 · 标题');
  assert.notEqual(second.ref,first.ref);
  await page.evaluate(mode=>{
   const node=document.getElementById('title');
   if(mode==='replaced')node.replaceWith(node.cloneNode(true));
   if(mode==='gated')node.setAttribute('aria-label','开通');
   if(mode==='disabled')node.setAttribute('aria-disabled','true');
   if(mode==='multiple')document.querySelector('main').append(document.getElementById('target').cloneNode(true));
   if(mode==='href')node.parentElement.dataset.url='/purchase';
   if(mode==='loaded')document.body.insertAdjacentHTML('beforeend','<table><tr><td>已载入上新表格</td></tr></table>');
  },extra);
  const allowed=['success','noop'].includes(extra);
  assert.equal(await click(second.ref),allowed?'acted':'changed',extra);
  assert.deepEqual(await page.evaluate(()=>window.actions),allowed?['target','title']:['target']);
  if(allowed){
   const final=await observe();
   assert.equal(guide.inspect(final),undefined);
   assert.ok(!final.controls.some(c=>c.label.includes('标题')));
   if(extra==='success')assert.ok(final.section.includes('监控店铺（1）'));
   else assert.match(guide.gap(),/尚未核实/);
  }
 }
});

test('只看到工作台时不点击当前页，不把空壳算作店铺已核对',()=>{
 const guide=sweep();
 const page={tables:[],section:[],controls:[{label:'工作台',actions:['click'],ref:'only'}]};
 assert.equal(guide.inspect(page),undefined);
 assert.match(guide.gap(),/工作台.*上新监控/);
 assert.equal(guide.finish(),'');
});

test('工作台模块不能吞掉内部上新监控，识别后实际进入已监控店铺并取得上新商品',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {page}=await fixture(t);
 const caption='实时追踪新品市场表现，快速调整营销与生产策略以适应市场反馈。';
 const app='<div class="app-item" id="target" style="cursor:pointer;pointer-events:auto">'+
  '<div><div>上新监控</div><p>'+caption+'</p></div><span>NEW</span></div>';
 const wrap=(attrs='',card=app)=>'<div class="module" '+attrs+'>'+card+'</div>';
 const stamp='<div aria-hidden="true" class="watermark" style="position:absolute;pointer-events:none">示例空间 · 私有水印</div>';
 const day=new Date(Date.now()+28800000).toISOString().slice(0,10);
 let seq=0;
 const show=async html=>{
  seq++;
  await page.evaluate(([body,day])=>{
   document.body.innerHTML=body;
   window.clicks=0;
   document.querySelector('#target').addEventListener('click',()=>{
    window.clicks++;
    document.body.innerHTML='<h2>上新监控</h2><div class="shop-card active">示例卫浴旗舰店 (52)<p>添加时间：2025/03/15 未分组</p></div>'+
     '<div class="shop-card">样品官方店 (11)<p>添加时间：2025/04/20 未分组</p></div>'+
     '<section><h3>'+day+' （上新数 15）</h3>'+
      '<a style="display:inline-block" href="https://detail.tmall.com/item.htm?id=3000001">'+
       '<img width="120" height="120" alt="手持花洒"></a></section>';
   });
  },[shell.replace('<main></main>','<main>'+html+'</main>'),day]);
 };
 const see=()=>page.evaluate(([e,s])=>globalThis.muyajuObserve('bi',e,s,'默认报表',true,'bi:卫浴五金'),[entry,String(seq)]);
 const click=ref=>page.evaluate(([e,s,r])=>globalThis.muyajuInteract('bi',e,s,r),[entry,String(seq),ref]);
 for(const html of [wrap('title="竞争分析"'),wrap('aria-label="应用列表"'),wrap('tabindex="0"'),
    wrap('aria-label="竞争分析列表"'),wrap('title="功能模块"'),
    wrap('title="'+caption+'"'),wrap('title="上新监控 '+caption+'"'),
    wrap('',app+stamp),wrap('aria-label="竞争分析列表"',app+stamp.replace('watermark','water-mark')),
    wrap('',app.replace('id="target"','id="target" title="'+caption+'"')),
    wrap('',app.replace('<span>NEW</span>','<svg aria-hidden="true" tabindex="-1"></svg>')),
    '<div class="item-list">'+app.replace('cursor:pointer;','')+'</div>',
    '<div class="card"><div class="item-list">'+app.replace('cursor:pointer;','')+'</div></div>',
    '<div id="target">上新监控<br>'+caption+'</div>',
    wrap('style="pointer-events:none"'),wrap().replace('class="module"','class="module active"'),
    wrap('',app.replace('app-item','app-item active')),wrap('',app+'<div>AI助手帮助您进行数据分析</div>'),
    wrap('',app.replace('反馈。','反馈.')),wrap('',app.replace('NEW','→')),
    wrap('',app.replace('style="cursor:pointer;pointer-events:auto"','').replace('app-item','custom'))]){
  await show(html);
  const guide=sweep(),first=await see();
  assert.deepEqual(first.controls.map(c=>c.label),['上新监控','工作台'],html);
  assert.doesNotMatch(JSON.stringify(first),/实时追踪|竞争分析列表|功能模块|示例空间|私有水印/);
  const action=guide.inspect(first);
  assert.equal(action?.label,'上新监控');
  assert.equal(await click(action.ref),'acted');
  assert.equal(await page.evaluate(()=>window.clicks),1,html);
  const monitor=await see();
  assert.ok(monitor.section.some(s=>s.includes('监控店铺（1）')),JSON.stringify(monitor));
  assert.ok(monitor.controls.some(c=>c.label.includes('监控店铺（2）')));
  assert.equal(monitor.tables[0][1][4],'3000001');
  assert.equal(guide.inspect(monitor)?.label,'上新商品已售（1）');
 }
 for(const html of [wrap('title="开通权限"'),wrap('aria-label="开通"'),wrap('aria-current="page"'),
    wrap('title="'+caption+'开通"'),wrap('aria-label="竞争分析列表导出"'),
    wrap('',app+stamp.replace('pointer-events:none','pointer-events:auto')),
    wrap('',app+stamp.replace('watermark','buy-now')),
    wrap('',app+stamp.replace('示例空间','购买权限')),
    wrap('',app.replace('<span>NEW</span>','<svg tabindex="-1" aria-hidden="true" aria-label="购买"></svg>')),
    wrap('',app.replace('<span>NEW</span>','<svg tabindex="0" aria-hidden="true"></svg>')),
    wrap('',app.replace('id="target"','id="target" title="查看其他商品"')),
    '<div id="target">上新监控<br>'+caption+'购买</div>',
    wrap('',app.replace('app-item','app-item" aria-pressed="true')),
    wrap('',app.replace('cursor:pointer;pointer-events:auto','cursor:pointer;pointer-events:none')),
    wrap('',app+'<div>立即购买</div>'),wrap('data-url="/purchase"')]){
  await show(html);
  assert.ok(!(await see()).controls.some(c=>c.label.includes('上新监控')),html);
 }
 await show(wrap('title="竞争分析"'));
 const saved=sweep().inspect(await see());
 await page.evaluate(()=>document.querySelector('.module').title='开通');
 assert.equal(await click(saved.ref),'changed');
 assert.equal(await page.evaluate(()=>window.clicks),0);
});
