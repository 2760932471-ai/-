import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {allowListingDetail,createSelectionGuide,rankingContext} from '../src/workforce/selection-guide.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportTables} from '../src/browser/report-page.js';
import {navigationLabel} from '../src/browser/report-navigation.js';
import {checkCurrentPage} from '../browser-connector/selection-check.js';
import {explore,joinListing} from '../browser-connector/report-explore.js';

const head=['店铺名称','商品名称','上新日期','已售','天猫商品ID','上新序号'];
const row=['厨卫旗舰店','手持花洒','2025年12月16日','','1234567890123','2'];
const pick={shop:row[0],id:row[4],day:row[2]};
const facts={title:'三档手持花洒',sold:'100+',variants:'单头、套装'};
test('只在双站授权的上新核对中使用商品编号，保留已售口径，错店、错日期、重复商品和禁用意图均不合并',()=>{
 for(const goal of ['先别打开天猫','不要访问天猫','只查边界 BI','只看报表里的上新','仅使用工作空间资料','不打开外链','暂不跨站','天猫先不要打开','天猫商品页不看'])
  assert.equal(allowListingDetail(goal),false,goal);
 assert.equal(allowListingDetail('根据边界 BI 上新查同款已售'),true);
 const source=()=>({tables:[[[...head],[...row]]]});
 const screen=source();
 assert.ok(joinListing(screen,pick,facts));
 const [[fields,cells]]=reportTables(screen.tables,null,true,false);
 assert.deepEqual(cells,[...row.slice(0,3),'100+',...row.slice(4),'天猫商品页已售',facts.title,facts.variants]);
 assert.equal(fields[6],'数据口径');
 for(const change of [{shop:'其他店'},{id:'1111111'},{day:'2025年12月15日'}])assert.equal(joinListing(source(),{...pick,...change},facts),false);
 assert.equal(joinListing(source(),pick,{...facts,shop:'别的旗舰店'}),false);
 const token='p'.repeat(24);
 const picture=()=>({tables:[[[...head,'上新图标识'],[...row.slice(0,3),'','',row[5],token]]]});
 const tile={...pick,key:token,number:row[5]};
 assert.equal(joinListing(picture(),tile,facts),false);
 assert.equal(joinListing(picture(),tile,{...facts,shop:'其他店'}),false);
 assert.ok(joinListing(picture(),tile,{...facts,shop:row[0]}));
 const partial=source();partial.tables[0][1][1]='';
 assert.ok(joinListing(partial,pick,{title:'手持花洒',titleOnly:true,variants:'单头'}));
 assert.equal(partial.tables[0][1][3],'');
 assert.equal(partial.tables[0][1][6],'天猫商品详情');
 assert.equal(partial.tables[0][1][7],'单头');
 const duplicate=source();
 duplicate.tables[0].push([...row]);
 assert.equal(joinListing(duplicate,pick,facts),false);
 assert.equal(joinListing({...source(),stale:true},pick,facts),false);
 for(const label of ['商品详情受限','上新商品已核对已售','上新商品已售未核实','上新商品已售（2）'])assert.ok(navigationLabel(label),label);
});

test('BI 读取器和插件在独立商品标签核对同一件上新，验证时保留原行且不重试',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const context=await browser.newContext();
 const script=await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
 const entry=reportEntries.bi;
 const href='https://detail.tmall.com/item.htm?id='+row[4];
 const card=(id,name)=>'<a href="https://detail.tmall.com/item.htm?id='+id+'&spm=redacted"><img alt="'+name+'"></a>';
 const report='<style>img{width:100px;height:100px}a{display:inline-block}</style><h2>上新监控</h2><div>监控中的店铺 2 家</div>'+
  '<button>查看商品明细</button><button>商品详情</button><button class="active">厨卫旗舰店 (76)</button><button>其他店 (32)</button>'+
  '<section><h3>2025年12月16日 (上新数 3)</h3>'+card('3333311111','水槽')+card(row[4],row[1])+card('55555&id=99999','伪造重复编号')+'</section>';
 const offer='<main><section><h1>三档手持花洒</h1><span>已售 100+</span><span>用户评价 20</span></section>'+
  '<span data-offer-price>平台补贴后 ￥24.35 起</span><div data-sku-name>单头</div><div data-sku-name>套装</div></main><aside><span>已售 9999+</span></aside>';
 let challenge=false;
 await context.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:route.request().url()===entry?report:
  challenge?'<div>Please drag the slider to verify</div>'+offer:offer}));
 const workbench={scope:'http://127.0.0.1:3339/',tabId:1,documentId:'doc1',windowId:1,workspace:'room'};
 const ctx={workbench,site:'bi',windowId:1,origin:new URL(entry).origin,entry,mark:async()=>{}};
 const tabs=new Map(),urls=[];
 let approval='grant-a',goal='task1';
 const saved=globalThis.chrome;
 t.after(()=>{globalThis.chrome=saved;});
 const children=new Set();
 const tabInfo=id=>({id,windowId:1,url:tabs.get(id).url(),active:id===2,status:'complete',...(children.has(id)?{openerTabId:2}:{})});
 let next=2;
 globalThis.chrome={
  storage:{local:{get:async key=>({[key]:approval})}},permissions:{contains:async()=>true},
  tabs:{get:async id=>tabInfo(id),query:async()=>[...tabs.keys()].map(tabInfo),
   create:async({url,active})=>{
    urls.push(url);if(url!==entry)assert.equal(active,false);
    const tab=await context.newPage();
    await tab.goto(url);
    const id=next++;tabs.set(id,tab);return tabInfo(id);
   },
   remove:async id=>{await tabs.get(id).close();tabs.delete(id);}},
  scripting:{executeScript:async({target:{tabId,documentIds},files,func,args=[]})=>{
   if(documentIds)assert.deepEqual(documentIds,['doc'+tabId]);
   if(tabId===1)return [{result:{scope:workbench.scope,workspace:'room',hash:'#overview/goal/'+goal}}];
   const page=tabs.get(tabId);
   if(files)await page.evaluate(script);
   const result=files?undefined:await page.evaluate('('+func+')(...'+JSON.stringify(args)+')');
   return [{documentId:'doc'+tabId,result}];
  }}
 };
 // The popup checks the actual DOM with only a fixed, local status.
 const local=await context.newPage();
 const inspect=()=>checkCurrentPage({
  tabs:{query:async()=>[{id:8,url:local.url()}],get:async()=>({active:true,url:local.url()})},
  scripting:{executeScript:async({func,args=[]})=>{
   const result=await local.evaluate('('+func+')(...'+JSON.stringify(args)+')');
   assert.doesNotMatch(JSON.stringify(result),/三档|100|旗舰店|tmall/);
   return [{result}];
  }}
 });
 await local.goto(entry);
 assert.match(await inspect(),/可见天猫商品标识/);
 await local.goto(href);
 assert.match(await inspect(),/主商品和已售/);
 await local.evaluate(()=>document.querySelector('section span').remove());
 assert.match(await inspect(),/未找到可唯一对应的已售/);
 await local.evaluate(()=>document.body.innerHTML='<div>Please drag the slider to verify</div>');
 assert.match(await inspect(),/要求验证/);
 await local.goto('https://www.tmall.com/');
 assert.match(await inspect(),/已打开天猫首页/);
 await local.goto('https://detail.tmall.com.invalid/');
 assert.match(await inspect(),/请在天猫首页/);
 await local.close();
 const state={};
 const call=(op,options={})=>explore(ctx,state,{op,session:'case',ranking:'bi:手持花洒',listingGoal:'task1',selector:'默认报表',...options},async()=>{});
 const choose=page=>createSelectionGuide('bi',{channelGuide:'muyaju',category:'手持花洒'},{subject:'product'}).inspect({...page,observedAt:'2025-12-16T00:00:00Z'});
 const page=await call('observe');
 assert.equal(page.condition,'ok',JSON.stringify(page));
 assert.ok(!page.controls.some(c=>/商品明细|商品详情/.test(c.label)));
 assert.ok(page.controls.filter(c=>c.label.startsWith('上新商品已售')).length===2,JSON.stringify(page));
 assert.doesNotMatch(JSON.stringify(page),/spm|tmall\.com/);
 const ref=choose(page)?.ref;
 assert.ok(ref);
 const result=await call('interact',{ref});
 assert.deepEqual(urls,[entry,href]);
 assert.equal(tabs.size,1);
 assert.ok(result.section.includes('上新商品已核对已售'),JSON.stringify(result));
 assert.deepEqual(reportTables(result.tables,null,true,false)[0][1],[...row.slice(0,3),'100+',...row.slice(4),'76','3','天猫商品页已售',facts.title,facts.variants,'平台补贴后￥24.35起']);
 assert.equal((await call('interact',{ref})).condition,'changed');
 const shown=await call('observe');
 approval='grant-b';
 assert.equal((await call('interact',{ref:choose(shown).ref})).condition,'changed');
 goal='task2';
 assert.ok(!(await call('observe')).controls.some(c=>c.label.startsWith('上新商品已售')));
 goal='task1';
 const fresh=await call('observe');
 await tabs.get(2).evaluate(()=>document.querySelectorAll('a')[1].href='https://detail.tmall.com/item.htm?id=1234569999999');
 assert.equal((await call('interact',{ref:choose(fresh).ref})).condition,'changed');
 assert.deepEqual(urls,[entry,href]);
 await tabs.get(2).reload();
 await tabs.get(2).evaluate(()=>{
  const card=document.querySelectorAll('a')[1];
  card.removeAttribute('href');
  card.setAttribute('data-tmall-item-id','1234567890123');
  card.firstElementChild.removeAttribute('alt');
 });
 const imageOnly=await call('observe');
 assert.ok(imageOnly.tables[0].some(r=>r[4]===row[4]&&!r[1]&&r[5]==='2'));
 const read=await call('interact',{ref:choose(imageOnly).ref});
 assert.equal(read.tables[0][1][1],facts.title);
 assert.equal(read.tables[0][1][3],facts.sold);
 // Product image only, delegated JS listener, independent QR control.
 const source=tabs.get(2);
 await context.route('https://img.alicdn.com/**',route=>route.fulfill({contentType:'image/svg+xml',
  body:'<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><rect width="220" height="220"/></svg>'}));
 await context.route('https://detail.tmall.com/item.htm?id=788999**',route=>route.fulfill({contentType:'text/html;charset=utf-8',
  body:'<div class="ShopHeader--seller"><a class="shopName">厨卫旗舰店 ›</a><span>已售 7777</span></div><main><div class="ItemTitle--V2"><h1>三档手持花洒</h1>'+
  '<div><span>已售 </span><b>0</b> 可开发票</div></div><div class="price">店铺优惠后 ￥12 起</div>'+
  '<div class="price">优惠前 ￥22 起</div><aside>已售 888+</aside></main>'}));
 source.on('popup',page=>{const id=next++;tabs.set(id,page);children.add(id);});
 await source.evaluate(()=>{
  document.body.innerHTML='<style>.shop-card,.goodsItem_2{cursor:pointer;width:200px}.activeLook{border:1px solid #4268ff;background:#eef1fe}</style>'+
   '<h2>上新监控</h2><button>添加监控</button><div class="shop-card activeLook">厨卫旗舰店 (52) <p>添加时间：2025/03/15 未分组</p></div>'+
   '<div class="shop-card">其他旗舰店 (42) <p>添加时间：2025/01/02 未分组</p></div>'+
   '<section><div><div><strong>2025年12月16日</strong> （上新数 15）</div></div><div><div class="goodsItem_2">'+
   '<img src="https://img.alicdn.com/product.jpg?private=abc"><div class="qrcode"><img alt="二维码"></div></div></div></section>';
  document.querySelector('.goodsItem_2').addEventListener('click',e=>{
   if(e.target.matches('.goodsItem_2 > img'))window.open('https://detail.tmall.com/item.htm?id=7889991&spm=private');
  });
 });
 const picture=await call('observe');
 assert.ok(picture.section.includes('监控店铺（1）'),JSON.stringify(picture));
 assert.equal(picture.controls.filter(c=>c.label.startsWith('上新商品已售')).length,1,JSON.stringify(picture));
 assert.doesNotMatch(JSON.stringify(picture),/alicdn|private|二维码/);
 const cardRef=choose(picture)?.ref;
 assert.ok(cardRef);
 approval='grant-c';
 assert.equal((await call('interact',{ref:cardRef})).condition,'changed');
 assert.equal(children.size,0);
 const detail=await call('interact',{ref:choose(await call('observe')).ref});
 const [[headers,cells]]=reportTables(detail.tables,null,true,false);
 assert.deepEqual(cells.slice(0,6),[row[0],facts.title,row[2],'0','7889991','1'],JSON.stringify(detail));
 assert.equal(cells[headers.indexOf('详情展示价')],'店铺优惠后￥12起');
 assert.equal(cells[headers.indexOf('店铺旁计数')],'52');
 assert.equal(cells[headers.indexOf('当日上新数')],'15');
 assert.equal(tabs.size,1);
 await t.test('从竞争分析进入上新监控，连续切换两店，逐个读取真实子窗口中的已售并返回监控',async()=>{
  const tracked=[];
  await context.route('https://detail.tmall.com/item.htm?id=7091**',route=>{
   const id=new URL(route.request().url()).searchParams.get('id');
   tracked.push(id);
   const shop=id==='7091001'?'厨卫旗舰店':'其他旗舰店';
   const sold=({'7091001':'0','7091002':'200+','7091003':'1.2万+'})[id];
   return route.fulfill({contentType:'text/html;charset=utf-8',body:'<div class="shopName">'+shop+'</div>'+
    '<main><h1>不锈钢手持花洒</h1><div>已售 '+sold+' 可开发票</div><aside>已售 9999</aside></main>'});
  });
  await source.evaluate(()=>{
   document.body.innerHTML='<h2>竞争分析</h2><div class="app-card" style="cursor:pointer;width:320px"><h3>上新监控</h3>'+
    '<p>实时追踪新品市场表现，快速调整营销与生产策略以适应市场反馈。</p></div>';
   document.querySelector('.app-card').addEventListener('click',()=>{
    document.body.innerHTML='<style>.shop-card,.goodsItem_2{cursor:pointer;width:210px;display:inline-block}'+
     '.goodsItem_2>img{display:block;width:180px;height:180px} .selectedShop{border:1px solid #4268ff;background:#eef1fe}</style>'+
     '<h2>上新监控</h2><button>添加监控</button><div class="shop-card selectedShop">厨卫旗舰店 (52)<p>添加时间：2025/03/15 未分组</p></div>'+
     '<div class="shop-card">其他旗舰店 (42)<p>添加时间：2025/01/02 未分组</p></div>'+
     '<section><h3>2025年12月16日 （上新数 15）</h3><div class="grid"></div></section>';
    const grid=document.querySelector('.grid');
    const fill=ids=>{
     grid.replaceChildren();
     for(const id of ids){
      const el=document.createElement('div');
      el.className='goodsItem_2';
      el.innerHTML='<img alt="商品主图" src="https://img.alicdn.com/source-'+id+'.jpg?private=abc"><div class="qrcode"><img alt="二维码"></div>';
      el.firstChild.addEventListener('click',()=>window.open('https://detail.tmall.com/item.htm?id='+id));
      grid.append(el);
     }
    };
    fill(['7091001']);
    const [one,two]=document.querySelectorAll('.shop-card');
    two.addEventListener('click',()=>{
     one.className='shop-card';two.className='shop-card selectedShop';
     setTimeout(()=>fill(['7091002','7091003']),2050);
    });
   });
  });
  const sweep=createSelectionGuide('bi',{channelGuide:'muyaju',category:'手持花洒'},{subject:'product',sweep:true});
  let page=await call('observe');
  const seen=[],actions=[];
  for(let i=0;i<8;i++){
   assert.equal(page.condition,'ok',JSON.stringify(page));
   assert.doesNotMatch(JSON.stringify(page),/alicdn|private|二维码/);
   const current={...page,observedAt:'2025-12-16T00:00:00Z',tables:reportTables(page.tables,null,true,false)};
   const next=sweep.inspect(current);
   for(const table of current.tables)for(const line of table.slice(1))seen.push([line[0],line[4],line[3]]);
   if(!next)break;
   actions.push(next.label);
   page=await call('interact',{ref:next.ref});
  }
  assert.equal(actions[0],'上新监控',JSON.stringify(actions));
  assert.deepEqual(tracked,['7091001','7091002','7091003'],JSON.stringify([actions,sweep.finish(),page]));
  assert.deepEqual(seen,[['厨卫旗舰店','7091001','0'],['其他旗舰店','7091002','200+'],['其他旗舰店','7091003','1.2万+']]);
  assert.match(sweep.finish(),/已核对 2 \/ 2 家店.*已读到 3 款已售.*其中 2 款已售非零/);
  assert.equal(tabs.size,1);
 });
 await tabs.get(2).reload();
 challenge=true;
 const held=await call('interact',{ref:choose(await call('observe')).ref});
 assert.ok(held.section.includes('商品详情受限'),JSON.stringify(held));
 assert.ok(held.tables[0].some(c=>c[4]===row[4]&&c[3]===''));
 assert.equal(tabs.size,2);
 assert.ok(!(await call('observe')).controls.some(c=>c.label.startsWith('上新商品已售')));
 assert.deepEqual(urls,[entry,href,href,href]);
});

test('优先同品类已监控店铺，销量只看对应商品，名称和价位匹配优先于首张图',()=>{
 const process={channelGuide:'muyaju',category:'手持花洒',priceBand:'99-199'};
 const guide=createSelectionGuide('bi',process,{subject:'product'});
 assert.equal(rankingContext('bi','',null,process.category),'bi:手持花洒');
 const page=(labels,section=[],tables=[])=>({observedAt:'2025-12-16T00:00:00Z',controls:labels.map((label,i)=>({label,ref:String(i),actions:['click']})),section,tables});
 const names=['监控店铺（1）','相关监控店铺（2）','同类监控店铺（3）'];
 assert.equal(guide.inspect(page(names)).label,names[2]);
 const controls=['上新商品已售（1）','上新商品已售（2）','上新商品已售（3）'];
 const table=[[...head,'售价'],['甲店','毛巾架',row[2],'500+',row[4],'1','99'],[...row,'79'],[...row.slice(0,4),'99887766','3','139']];
 assert.equal(guide.inspect(page(controls,[names[2]],[table])).label,controls[2]);
 assert.equal(guide.inspect(page(controls,[names[2],'商品详情受限'],[table])),undefined);
 assert.match(guide.note(),/需要登录或验证/);
 const missing=[[...head],['甲店','',row[2],'','','1']];
 assert.deepEqual(reportTables([missing],null,true,false),[]);
});
