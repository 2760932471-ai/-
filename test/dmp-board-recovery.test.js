import test from 'node:test';
import assert from 'node:assert/strict';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {reportEntries} from '../src/browser/report-sites.js';

const picker='分析类目',item='榜单主体 · 宝贝',hot='热销新品',other='销量明星';
const sink='家装主材/厨房/水槽套餐',hardware='家装主材/卫浴五金/地漏';
const start=(goal='分析一下近期有哪些卫浴五金值得打样，选出最值得验证的一款。')=>
 createMarketTarget(goal,'卫浴五金',()=>[],()=>{},'product',true,{question:'有哪些新链接已出现成交？'},true);
let serial=0;
function frame(subject='宝贝',board=other,labels=[picker,item,hot],category=sink){
 const row=[category===sink?'旧水槽':'地漏','9','250~500',category,board];
 return {url:reportEntries.dmp,market:{subject,category},section:[board],
  tables:[[['宝贝名称','上架天数','成交件数','类目','榜单'],row]],text:row.join('\t'),
  controls:labels.map(label=>({label,ref:String(++serial),actions:['click']}))};
}
function expectStep(target,page,expected){
 const step=target.inspect(page);
 if(expected==='gap')assert.equal(step?.action,'gap');
 else assert.deepEqual(step,{action:'click',label:expected,ref:page.controls.find(c=>c.label===expected).ref});
 assert.deepEqual(page.tables,[]);
 assert.equal(page.text,'');
 assert.equal(target.coverage().sampled,0);
}

test('达摩盘分析类目没有展开时，确认宝贝和热销新品后用新控件重开，保留指定类目',()=>{
 for(const initial of ['宝贝','店铺']){
  const target=start();
  expectStep(target,frame(initial),picker);
  if(initial==='店铺')expectStep(target,frame(initial),item);
  expectStep(target,frame(),hot);
  expectStep(target,frame('宝贝',hot),picker);
  const option='类目 · 卫浴五金/地漏';
  expectStep(target,frame('宝贝',hot,[picker,option]),option);
  const verified=frame('宝贝',hot,[picker],hardware);
  assert.equal(target.inspect(verified),undefined);
  assert.equal(verified.tables[0][1][0],'地漏');
  assert.equal(target.coverage().paired,1);
 }
});

test('达摩盘无变化、主体未确认和错误榜单都不能重复点或接受水槽行',()=>{
 const stale=start();
 expectStep(stale,frame(),picker);
 expectStep(stale,frame(),hot);
 expectStep(stale,frame(),'gap');
 assert.match(stale.gap(),/热销新品/);
 const subject=start();
 expectStep(subject,frame('店铺'),picker);
 expectStep(subject,frame('店铺'),item);
 expectStep(subject,frame('店铺'),'gap');
 assert.match(subject.gap(),/宝贝/);
 const wrong=start();
 expectStep(wrong,frame(),picker);
 expectStep(wrong,frame(),hot);
 expectStep(wrong,frame('宝贝',hot),picker);
 expectStep(wrong,frame('宝贝',hot),'gap');
 assert.match(wrong.gap(),/未能打开分析类目/);
 const duplicate=start();
 expectStep(duplicate,frame(),picker);
 expectStep(duplicate,frame('宝贝',other,[picker,item,hot,hot]),'gap');
});

test('达摩盘修复类目时遵守指定榜单，已有目标榜不重按',()=>{
 const explicit=start('达摩盘只看卫浴五金搜索热门');
 const open=()=>frame('宝贝',other,[picker,item,'搜索热门',hot]);
 expectStep(explicit,open(),picker);
 expectStep(explicit,open(),'搜索热门');
 const active=start();
 expectStep(active,frame('宝贝',hot),picker);
 expectStep(active,frame('宝贝',hot),'gap');
});
