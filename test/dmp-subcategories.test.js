import test from 'node:test';
import assert from 'node:assert/strict';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {marketFilters} from '../src/browser/dmp-filters.js';
import {departmentRow} from '../src/workforce/selection-subject.js';

const root='家装主材/卫浴五金/',kitchen='家装主材/厨房/水槽套餐';
const market=(category='卫浴五金',goal='近期什么值得打样')=>
 createMarketTarget(goal,category,()=>[],()=>{},'product',true,{question:'比较近期商品成交与上架天数'},true);
const child=name=>'类目 · 卫浴五金/'+name;
const names=['普通花洒套装','面盆龙头/台盆龙头/浴室柜龙头','过滤器/净水器','恒温花洒套装','地漏','洗衣机龙头','浴缸龙头/淋浴龙头'];
const picker='分析类目',item='榜单主体 · 宝贝',hot='热销新品';
function screen(category,options=[],{subject='宝贝',board=hot,scroll,age='18',sold='50~100',source=category}={}){
 const rows=[['商品名称','商品ID','上架天数','成交件数','类目'],[category.slice(root.length),'123',age,sold,source]];
 return {url:reportEntries.dmp,section:[board],market:{category,subject,period:'近7天'},
  controls:options.map((label,i)=>({label,ref:String(i),actions:['click']})),
  tables:[rows],text:rows.flat().join(' '),scroll};
}
function click(target,page,label,keep=false){
 const action=target.inspect(page);
 assert.equal(action?.label,label);
 assert.equal(action.ref,page.controls.find(c=>c.label===label).ref);
 assert.equal(page.tables.length,keep?1:0);
}

test('达摩盘从厨房切到卫浴五金，复核每个叶子的榜单并保留换类前的商品表',()=>{
 const target=market();
 click(target,screen(kitchen,[picker,item,hot]),picker);
 click(target,screen(kitchen,['类目 · 家装主材','类目 · 五金/工具']),'类目 · 家装主材');
 click(target,screen(kitchen,['类目 · 卫浴五金','类目 · 厨房龙头']),'类目 · 卫浴五金');
 const menu=category=>screen(category,[picker,'类目 · 五金/工具','类目 · 厨房龙头',child('全部'),...names.map(child)]);
 let previous=kitchen;
 for(const [i,name] of names.entries()){
  const path=root+name;
  assert.equal(marketFilters({category:path}).category,path);
  click(target,menu(previous),child(name));
  click(target,screen(path,[picker,item,hot],{subject:'店铺',board:'销量明星'}),item);
  click(target,screen(path,[picker,hot],{board:'销量明星'}),hot);
  const result=screen(path,[picker],{age:i?'20':''});
  if(i<names.length-1)click(target,result,picker,true);
  else assert.equal(target.inspect(result),undefined);
  assert.equal(result.tables[0][1][4],path);
  assert.equal(target.coverage().visited,i+1);
  previous=path;
 }
 const coverage=target.coverage();
 assert.equal(coverage.total,names.length);
 assert.equal(coverage.complete,true);
 assert.equal(coverage.sampled,names.length);
 assert.equal(coverage.paired,names.length-1);
 assert.ok(departmentRow(root+names[2],'卫浴净水器'));
 assert.ok(departmentRow(root+names[5],'洗衣机龙头'));
 assert.ok(!departmentRow('厨房','过滤器'));
});

test('接管后只重新找尚未核对的叶子，不重复统计已完成类目',()=>{
 const first=market(),here=root+'地漏';
 click(first,screen(here,[picker]),picker,true);
 const next=market();
 next.restore(JSON.parse(JSON.stringify(first.position())));
 click(next,screen(here,[picker]),picker);
 click(next,screen(here,[picker,child('地漏'),child('洗衣机龙头')]),child('洗衣机龙头'));
 assert.equal(next.coverage().visited,1);
 assert.equal(next.coverage().pending,1);
});

test('从已选中的子类出发，重开菜单后滚到未显示的右侧叶子',()=>{
 const target=market(),first=root+'地漏',second=root+'洗衣机龙头',last=root+'新卫浴配件';
 click(target,screen(first,[picker]),picker,true);
 const menu=path=>screen(path,[picker,child('地漏'),child('洗衣机龙头')],{scroll:{filter:'category',down:true,position:0}});
 click(target,menu(first),child('洗衣机龙头'));
 click(target,screen(second,[picker]),picker,true);
 assert.equal(target.coverage().complete,false);
 const batch=menu(second);
 assert.equal(target.inspect(batch).value,'down');
 assert.equal(batch.tables.length,0);
 const bottom=screen(second,[picker,child('新卫浴配件')],{scroll:{filter:'category',down:false,up:false,position:250}});
 click(target,bottom,child('新卫浴配件'));
 assert.ok(bottom.rankingAdvanced);
 assert.equal(target.inspect(screen(last,[picker])),undefined);
 assert.equal(target.coverage().complete,true);
 assert.equal(target.coverage().total,3);
});

test('切换未生效时排除旧行，继续下一子类，单个空榜不算成交证据',()=>{
 const target=market(),one=root+'地漏',two=root+'洗衣机龙头';
 const menu=()=>screen(kitchen,[child('地漏'),child('洗衣机龙头'),child('普通花洒套装')]);
 click(target,menu(),child('地漏'));
 click(target,screen(kitchen,[picker]),picker);
 click(target,menu(),child('洗衣机龙头'));
 click(target,screen(two,[picker],{source:one}),picker);
 click(target,screen(two,[picker,child('普通花洒套装')]),child('普通花洒套装'));
 assert.equal(target.inspect(screen(root+'普通花洒套装',[picker])),undefined);
 const info=target.coverage();
 assert.equal(info.complete,false);
 assert.equal(info.visited,2);
 assert.equal(info.sampled,1);
 assert.match(info.summary,/地漏/);
});

test('点名单品和指定榜单不扩展为其它业务',()=>{
 const target=market('地漏'),path=root+'地漏';
 assert.equal(target.inspect(screen(path,[picker])),undefined);
 assert.equal(target.coverage(),undefined);
 const specific=market('卫浴五金','只看达摩盘搜索热门');
 click(specific,screen(path,[picker,'搜索热门']),'搜索热门');
 click(specific,screen(path,[picker],{board:'搜索热门'}),picker,true);
});

test('已有筛选不代表已展开子类列表，折叠菜单需要逐级重开',()=>{
 const target=market(),current=root+'地漏';
 click(target,screen(current,[picker]),picker,true);
 click(target,screen(current,[picker,'类目 · 家装主材']),'类目 · 家装主材');
 click(target,screen(current,[picker,'类目 · 卫浴五金']),'类目 · 卫浴五金');
 click(target,screen(current,[picker,child('地漏'),child('洗衣机龙头')]),child('洗衣机龙头'));
 assert.equal(target.coverage().complete,false);
 assert.equal(target.inspect(screen(root+'洗衣机龙头',[picker])),undefined);
 assert.equal(target.coverage().complete,true);
});
