import test from 'node:test';
import assert from 'node:assert/strict';
import {createResearchCheck,researchMode} from '../src/workforce/report-research.js';

const days=['2026-12-14','2026-12-13','2026-12-12','2026-12-11','2026-12-10'];
const page=(header,...rows)=>({tables:[[header,...rows]],monitor:{rows:rows.length}});
const control=(goal,site='dmp')=>createResearchCheck({goal,category:'花洒',mode:researchMode(goal),site,days});
const id=['商品名称','统计日期','销量'];

test('comparison requires the requested count plus a distinct comparator within one reporting period',()=>{
 const check=control('按慕雅居流程调研花洒，推荐3款');
 const row=name=>[name+'花洒',days[0],'20'];
 const first=page(id,row('甲'),row('乙'),row('丙'),row('甲'),['丁花洒',days[1],'50'],['水槽',days[0],'80']);
 assert.equal(check.inspect(first).ready,false);
 const second=page(id,row('丁'));
 assert(check.inspect(second).ready);
 const refs=rows=>rows.map(row=>({row,table:1}));
 assert(!check.supports(new Map([[first,refs([1,2,3,4,5,6])]])));
 assert(check.supports(new Map([[first,refs([1,2,3])],[second,refs([1])]])));
 assert.match(check.progress().criterion,/4 个同期可比对象/);
});
test('a trend requires distinct periods for the same item and measure with the same reporting window',()=>{
 const check=control('分析花洒销量趋势');
 const fields=[...id,'统计周期'];
 const first=page(fields,['浴室花洒',days[0],'80','近7天'],['浴室花洒',days[0],'60','近7天'],['淋浴花洒',days[1],'90','近7天']);
 assert.equal(check.inspect(first).ready,false);
 assert.equal(check.inspect(page(fields,['浴室花洒',days[1],'50','近30天'])).ready,false);
 assert(check.inspect(page(fields,['浴室花洒',days[1],'50','近7天'])).ready);
});
test('unsupported freshness, missing metrics, unmatched subjects and outdated competitor launches cannot finish the brief',()=>{
 const dmp=control('调研花洒新品');
 assert(!dmp.inspect(page(id,['恒温花洒',days[1],'100'],['增压花洒',days[1],'200'])).ready);
 assert.equal(dmp.progress().subjects,0);
 const sycm=control('按慕雅居流程选品','sycm');
 assert(!sycm.inspect(page(id,['恒温花洒',days[0],'100'],['增压花洒',days[0],'200'])).ready);
 assert(!sycm.inspect(page(['搜索词','统计日期','搜索人数'],['恒温花洒',days[0],'--'],['水槽',days[0],'80'])).ready);
 assert.equal(sycm.progress().subjects,0);
 const bi=control('调研竞店上新的花洒','bi');
 const fields=['商品名称','上架日期','店铺名称'];
 assert(!bi.inspect(page(fields,['恒温花洒',days[0],'甲店'],['增压花洒','2025-12-14','乙店'],['手持花洒',days[1],'本店'])).ready);
 assert.equal(bi.progress().subjects,1);
 assert(bi.inspect(page(fields,['增压花洒',days[1],'乙店'])).ready);
});
test('a changed report scope gets a fresh sufficiency check and a full read never stops on a sample',()=>{
 for(const mode of ['study','daily','full']){
  const check=createResearchCheck({mode,site:'dmp',goal:'花洒选品',days});
  const first=page(id,['恒温花洒',days[0],'100'],['增压花洒',days[0],'200']);
  assert.equal(check.inspect(first).ready,mode==='study');
  assert(!check.inspect({...page(id,['手持花洒',days[0],'14']),scopeHash:'other'}).ready);
 }
 assert.equal(researchMode('选品，核对前20名'),'full');
 assert.equal(researchMode('初始化近5天逐日数据并推荐'),'daily');
 assert.equal(researchMode('看看有哪些热销新品'),'study');
});

test('a rolling seven-day view cannot satisfy an explicit recent five-day comparison',()=>{
 const check=control('调研近5天花洒销量');
 const period=value=>page(['商品名称','统计周期','销量'],['恒温花洒',value,'100'],['增压花洒',value,'200']);
 assert.equal(check.inspect(period('近7天')).ready,false);
 const ready=check.inspect(period('近5天'));
 assert(ready.ready);
 assert.equal(ready.limitation,undefined);
});
