import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {biReportCardLabel,navigationLabel,navigationUrl} from '../src/browser/report-navigation.js';

const entry=reportEntries.bi;
const details='实时追踪新品市场表现，快速调整营销与生产策略以适应市场反馈。';
const title='上新监控';
const card='<div><h3>'+title+'</h3><p>'+details+'</p></div><span>NEW</span>';

test('BI cards disclose only a report title, keeping ordinary menu and same-origin URL checks',()=>{
 assert.equal(biReportCardLabel(title+details+'NEW'),title);
 assert.equal(biReportCardLabel('竞店上新监控查看竞店新品'), '竞店上新监控');
 assert.equal(navigationLabel(title+details),false);
 assert.equal(navigationLabel(title),true);
 for(const text of ['AI助手','进入个人中心','上新监控立即购买','上新监控'+details+'申请试用','上新监控'+details+'点击商品','上新监控登录验证'])
  assert.ok(!biReportCardLabel(text),text);
 const report=new URL('/app/#/reports/newGoods',entry).href;
 assert.equal(navigationUrl(entry,report),report);
 for(const path of ['/login','/reports/delete','/app/#/payment','/app/#/reports/newGoods?token=private','https://example.org/'])
  assert.equal(navigationUrl(entry,new URL(path,entry).href),'');
});

async function visitBI({question='核对竞店上新中手持花洒的上新日期和售价',condition='ok',ambiguous=false,unchanged=false,blocked=false}={}){
 const clicked=[],decisions=[];
 const target=new URL('/app/#/reports/newGoods',entry).href;
 const row=['样品店','手持花洒','2026-01-13','159'];
 const api=createAgentReports({enabled:site=>site==='bi',supervised:()=>true,monitored:()=>true,
  openSession:async()=>{
   let controls=[];
   return {async open(){},async blocked(){return false;},async handoff(){},async close(){},
    async localSnapshot({ref}){
     if(ref)clicked.push(controls.find(c=>c.ref===ref)?.label);
     const report=!!ref&&!unchanged;
     const menu=['工作台',biReportCardLabel(title+details+'NEW'),...(ambiguous?['竞店上新']:[])];
     controls=report?[]:menu.map(label=>({ref:randomUUID(),label}));
     return {condition,url:report?target:entry,controls,section:[report?title:'竞争分析'],
      tables:report?[[['店铺','商品名称','上新日期','售价'],row]]:[],scroll:{position:0,up:false,down:false,report}};
    }};
  }});
 const mission={id:'agent-browser-bi',required:true,subject:'product',question,why:'核对竞店样本',
  signals:['售价'],enoughWhen:'有商品与对应售价'};
 const muyajuProcess={category:'花洒',research:{decision:'是否打样',hypothesis:'有同类产品',counterexample:'售价偏高',
  finishWhen:'核实同类商品售价',sources:[mission]}};
 const result=await runBrowserAgent({goal:'99–199 元手持花洒，近期哪些产品方向值得打样。',muyajuProcess},{
  ...api,model:{},guidedReports:true,watchReportProgress:true,reportSites:api.sites(),
  modelCall:async(_,messages)=>{
   const {page}=JSON.parse(messages[1].content);
   const decision=!page?{}:blocked?{action:'blocked',reason:'请先登录'}:page.tables.length?
    {action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]}:{action:'no_data'};
   if(page)decisions.push(decision.action);
   return {message:{content:JSON.stringify(decision)}};
  }});
 return {result,clicked,decisions,target,row};
}

test('a BI new-listing mission recovers from no_data on the workbench and cites only the destination row',async()=>{
 const {result,clicked,decisions,target,row}=await visitBI();
 assert.deepEqual(clicked,[title]);
 assert.deepEqual(decisions,['no_data','finish']);
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].evidence,target);
 assert.deepEqual(result.artifacts[0].browserObservation.quotes,[row.join('\t')]);
 assert.deepEqual((await visitBI({unchanged:true})).clicked,[title]);
});

test('BI recovery never guesses an ambiguous, unrelated or gated entry',async()=>{
 for(const options of [{ambiguous:true},{question:'核对同类竞店的月度退货率'},{condition:'login'},{blocked:true}]){
  const {clicked,decisions}=await visitBI(options);
  assert.deepEqual(clicked,[],JSON.stringify(options));
  assert.equal(decisions[0],options.condition?undefined:options.blocked?'blocked':'no_data');
 }
});

test('BI guided reader revalidates the whole tile, clicks its owner once and reads the destination',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const source=await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 const table='<table><tr><th>店铺</th><th>商品名称</th><th>上新日期</th></tr><tr><td>样品店</td><td>手持花洒</td><td>2026-01-13</td></tr></table>';
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body>'+table+'</body>'}));
 await page.goto(entry);
 await page.addScriptTag({content:source});
 const show=html=>page.evaluate(html=>{document.body.innerHTML='<h2>竞争分析</h2>'+html;},html);
 const see=()=>page.evaluate(e=>globalThis.muyajuObserve('bi',e,'bi-test','默认报表'),entry);
 const click=ref=>page.evaluate(([e,r])=>globalThis.muyajuInteract('bi',e,'bi-test',r),[entry,ref]);

 await show('<div style="height:1200px">竞争分析</div><div class="application-module" id="tile">'+card+'</div>');
 await page.evaluate(()=>document.querySelector('#tile').addEventListener('click',()=>document.body.dataset.entered='true'));
 const below=await see();
 assert.deepEqual(below.controls.map(c=>c.label),[title]);
 assert.equal(await click(below.controls[0].ref),'acted');
 assert.equal(await page.evaluate(()=>scrollY>0&&document.body.dataset.entered==='true'),true);

 await show('<div style="cursor:pointer" id="card">'+card+'</div>');
 await page.evaluate(table=>{
  const node=document.getElementById('card');
  node.addEventListener('click',event=>{
   if(event.target!==node)throw Error('Expected a click on the owner');
   history.pushState(null,'','/app/#/reports/newGoods');
   document.body.innerHTML=table;
  });
 },table);
 const first=await see();
 assert.deepEqual(first.controls.map(c=>c.label),[title]);
 assert.doesNotMatch(JSON.stringify(first),/追踪|生产策略/);
 await page.evaluate(()=>document.querySelector('p').textContent='查看竞店上新');
 assert.equal(await click(first.controls[0].ref),'changed');
 const ref=(await see()).controls[0].ref;
 assert.equal(await click(ref),'acted');
 assert.equal(await click(ref),'changed');
 const result=await see();
 assert.equal(result.url,new URL('/app/#/reports/newGoods',entry).href);
 assert.deepEqual(result.tables,[[['店铺','商品名称','上新日期'],['样品店','手持花洒','2026-01-13']]]);

 for(const html of ['<a href="https://example.org/">'+card+'</a>','<a href="/delete">'+card+'</a>',
   '<div style="cursor:pointer"><span>上新监控</span>开通付费</div>',
   '<div role="button">'+card+'<button>开通</button></div>','<button disabled>'+card+'</button>']){
  await show(html);
  assert.deepEqual((await see()).controls,[],html);
 }
 await show('<div class="app-card">'+card+'</div><input type="password">');
 assert.deepEqual(await see(),{condition:'login'});
 const target='/reports/newGoods';
 await show('<div class="app-card"><a target="_blank" rel="noopener" href="'+target+'">'+card+'</a></div>');
 const old=(await see()).controls[0].ref;
 await page.evaluate(()=>document.querySelector('a').href='/reports/other');
 assert.equal(await click(old),'changed');
 await page.evaluate(url=>document.querySelector('a').href=url,target);
 const link=(await see()).controls[0].ref;
 const arrived=page.waitForURL(new URL(target,entry).href);
 await page.evaluate(([e,r])=>{globalThis.muyajuInteract('bi',e,'bi-test',r);},[entry,link]);
 await arrived;
 assert.equal(page.context().pages().length,1);
 await page.addScriptTag({content:source});
 assert.deepEqual((await see()).tables,result.tables);
});

test('边界 BI 切店后等待商品区实际更新，延迟期间不转记旧店商品或已售',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 const body='<style>img{width:120px;height:120px}a{display:inline-block}</style><h2>上新监控</h2>'+
  '<button class="active">示例甲旗舰店 (52)<small>添加时间：2025/02/10 未分组</small></button>'+
  '<button>示例乙官方旗舰店 (42)<small>添加时间：2023/02/03 未分组</small></button>'+
  '<section><h3>2026年12月16日 （上新数 15）</h3><a href="https://detail.tmall.com/item.htm?id=3000001">'+
  '<img alt="商品主图"></a></section>';
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body}));
 await page.goto(entry);
 await page.addScriptTag({content:await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8')});
 await page.evaluate(()=>{
  const [a,b]=document.querySelectorAll('button');
  b.onclick=()=>{a.className='';b.className='active';document.querySelector('h3').textContent='2026年12月15日 （上新数 8）';};
 });
 const see=()=>page.evaluate(e=>globalThis.muyajuObserve('bi',e,'shop-test','默认报表',true,'bi:卫浴五金'),entry);
 const first=await see();
 assert.deepEqual(first.tables[0]?.[1]?.slice(0,5),['示例甲旗舰店','','2026年12月16日','','3000001'],JSON.stringify(first));
 const next=first.controls.find(c=>c.label.includes('监控店铺（2）'));
 assert.equal(await page.evaluate(([e,r])=>globalThis.muyajuInteract('bi',e,'shop-test',r),[entry,next.ref]),'acted');
 for(let i=0;i<2;i++){
  const stale=await see();
  assert.ok(stale.stale);
  assert.deepEqual(stale.tables,[]);
  assert.equal(stale.controls.some(c=>c.label.startsWith('上新商品已售')),false);
 }
 await page.evaluate(()=>{document.querySelector('a').href='https://detail.tmall.com/item.htm?id=4000002';});
 const fresh=await see();
 assert.equal(fresh.stale,false);
 assert.deepEqual(fresh.tables[0][1].slice(0,5),['示例乙官方旗舰店','','2026年12月15日','','4000002']);
 assert.ok(fresh.controls.some(c=>c.label.startsWith('上新商品已售')));
});
