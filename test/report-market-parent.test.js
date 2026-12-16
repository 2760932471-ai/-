import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {reportSites} from '../src/browser/report-sites.js';
import {createReportSync} from '../src/workforce/report-sync.js';
import {createReportStore} from '../src/workforce/report-store.js';
import {createReportMonitor} from '../src/workforce/report-monitor.js';
import {createResearchCheck} from '../src/workforce/report-research.js';
import {collectReportArtifacts} from '../src/workforce/report-collection.js';

const site={...reportSites.find(s=>s.site==='dmp'),revision:1};
const goal='99–199 元手持花洒，近期哪些产品方向值得打样。';
const category='手持花洒',wrong='家装主材/厨房/水槽套餐',parent='家装主材/卫浴/花洒';
const mission={subject:'product',question:'目标商品成交情况',signals:['成交件数'],comparison:'peers',enoughWhen:'同榜比较'};
const header=['商品名称','类目','规格','成交件数','统计日期'],day='2026-12-14';
const row=(name,spec='单只',path='花洒')=>[name,path,spec,'90',day];
const target=(study=true,subject='product',days=[])=>createReportSync(null,site,goal,category,days,null,study,{...mission,subject}).market;
function frame(path,labels=[],tables=[[header,row('手持花洒')]]){
 return {sessionId:'a',snapshotId:'b',scanId:1,observedAt:'2026-12-15T10:00:00Z',title:'商品榜',url:site.endpoint,
  tables,text:tables.flat().join('\n'),market:{category:path,subject:'宝贝'},scopeHash:'b'.repeat(64),
  controls:labels.map((label,i)=>({ref:'item'+i,label,actions:['click']})),
  scroll:{report:true,contentHash:'1'.repeat(64),contentRows:100,down:false,up:false}};
}

test('a narrower product goal can follow visible ancestors and prefers its own filter',()=>{
 const market=target(),page=frame(wrong,['分析类目']);
 assert.equal(market.inspect(page).label,'分析类目');
 assert.deepEqual(page.tables,[]);
 for(const options of [['家装主材','厨具'],['家装主材/卫浴','厨房'],['花洒','卫浴','浴巾'],['手持花洒','花洒','花洒/全部']]){
  const current=frame(wrong,options.map(name=>'类目 · '+name));
  assert.equal(market.inspect(current)?.label,'类目 · '+options[0]);
  assert.equal(current.text,'');
 }
 const exact=frame(parent+'/手持花洒');
 assert.equal(market.inspect(exact),undefined);
 assert.equal(exact.marketSample,undefined);
 assert.equal(exact.tables.length,1);
 assert.equal(market.gap(),'');
});

test('a visible child takes precedence over the grid behind a category selector',()=>{
 const market=target(),visible=frame(parent,['类目 · 手持花洒','类目 · 其他']);
 assert.equal(market.inspect(visible)?.label,'类目 · 手持花洒');
 assert.deepEqual(visible.tables,[]);
 assert.equal(visible.marketSample,undefined);
 const unrelated=frame('家装主材/厨房/全部',['类目 · 厨房/全部']);
 assert.equal(market.inspect(unrelated)?.action,'gap');
 assert.deepEqual(unrelated.tables,[]);
 const general=frame(wrong,['类目 · 花洒/全部','类目 · 水槽/全部']);
 assert.equal(market.inspect(general)?.label,'类目 · 花洒/全部');
});

test('an unambiguous, visible product family also works outside bathroom departments',()=>{
 const market=createReportSync(null,site,'调研折叠雨伞','折叠雨伞',[],null,true,mission).market;
 const menu=frame(wrong,['类目 · 雨伞','类目 · 雨衣']);
 assert.equal(market.inspect(menu)?.label,'类目 · 雨伞');
 const visible=frame('家居/雨伞',[],[[['商品名称','SKU规格','销量'],
  ['便携折叠雨伞','单只','70'],['折叠雨伞','配件','150'],['长柄伞','单只','130']]]);
 market.inspect(visible);
 assert.deepEqual(visible.tables,[[['商品名称','SKU规格','销量'],['便携折叠雨伞','单只','70']]]);
 assert.equal(visible.marketSample.category,'家居/雨伞');
});

test('only item research can accept an explicitly named product from the related board',()=>{
 for(const market of [target(false),target(false,'product',[day]),target(true,'category'),target(true,'shop'),target(true,'keyword')]){
  const page=frame(parent);
  market.inspect(page);
  assert.deepEqual(page.tables,[]);
  assert.match(market.gap(),/未切到/);
 }
 const market=target(),shop=frame(parent,['榜单主体 · 宝贝']);
 shop.market.subject='店铺';
 assert.equal(market.inspect(shop).label,'榜单主体 · 宝贝');
 assert.equal(shop.text,'');
 const empty=frame(parent,[],[[header,row('厨房水槽'),row('手持花洒支架')],[['商品ID','成交量'],['123','77']]]);
 empty.scroll.down=true;
 assert.equal(market.inspect(empty)?.value,'down');
 assert.equal(empty.text,'');
 assert.equal(empty.marketSample,undefined);
 assert.match(market.gap(),/未见/);
 const none=frame(wrong);
 market.inspect(none);
 assert.equal(none.text,'');
});

test('two parent boards never establish a like-for-like comparison on the strength of a shared child column',()=>{
 const market=target(),check=createResearchCheck({mode:'study',mission,category,goal,site:site.id});
 for(const [path,name] of [[parent,'手持花洒甲'],['家装主材/卫浴','手持花洒乙']]){
  const page=frame(path,[],[[header,row(name,'单只',category)]]);
  market.inspect(page);
  page.monitor=createReportMonitor().observe(page);
  assert.ok(check.inspect(page).ready);
 }
 assert.equal(check.supported(),false);
});

test('a sample keeps the original board, source coordinates and partial coverage across SQLite reads',t=>{
 const market=target(),one=row('轻量手持花洒'),two=row('静音手持花洒');
 const page=frame(parent,[],[
  [['店铺名称','成交件数'],['手持花洒店','70']],
  [header,row('手持花洒套装'),one,row('手持花洒','配件'),row('手持花洒','单只',wrong),
   row('增压花洒'),two,row('手持花洒厨房水槽款')]
 ]);
 assert.equal(market.inspect(page),undefined);
 assert.equal(market.gap(),'');
 assert.deepEqual(page.tables,[[header,one,two]]);
 assert.equal(page.market.category,parent);
 assert.deepEqual(page.marketSample,{category:parent,target:category,source:[{table:2,rows:[2,6]}]});
 assert.doesNotMatch(page.text,/套装|配件|水槽|增压花洒|花洒店/);
 assert.equal(page.scroll.contentHash,undefined);
 assert.equal(page.scroll.contentRows,undefined);
 page.monitor=createReportMonitor().observe(page);
 assert.equal(page.monitor.atEnd,false);
 assert.match(page.monitor.coverage,/上级类目.*原榜口径/);
 const check=createResearchCheck({mode:'study',mission,category,goal,site:site.id});
 assert.equal(check.inspect(page).ready,true);
 const used=check.sample();
 assert.ok(check.supports(used));
 const {artifacts,readGap}=collectReportArtifacts({pages:[page],used,sessionId:page.sessionId,site});
 assert.match(readGap,/上级类目.*花洒.*原榜口径/);
 const obs=artifacts[0].browserObservation;
 const coords=o=>o.citations.map(c=>[c.sourceTable,c.sourceRow]);
 assert.deepEqual(coords(obs),[[2,2],[2,6]]);
 assert.deepEqual(obs.batches[0].sourceRows,[2,6]);
 const dir=mkdtempSync(join(tmpdir(),'dmp-market-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const store=createReportStore(join(dir,'reports.sqlite')),key='a'.repeat(64);
 store.save(key,{route:[],artifacts,complete:!readGap});
 const saved=store.read(key,page.scopeHash);
 assert.equal(saved.complete,false);
 assert.deepEqual(saved.rows.map(r=>[r.table,r.row]),[[2,2],[2,6]]);
 assert.ok(store.saveDay(key,{day,scopeHash:page.scopeHash,artifacts,complete:false}));
 const [record]=store.days(key,[day]);
 assert.equal(record.complete,false);
 assert.deepEqual(coords(record.artifacts[0].browserObservation),[[2,2],[2,6]]);
 const sync=createReportSync(null,site,goal,category,[],null,true,mission);
 assert.equal(sync.commit(artifacts,true).complete,false);
 assert.match(obs.sync.marketScope,/上级类目.*原榜口径/);
});
