import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelectionGuide,selectionScopeNote} from '../src/workforce/selection-guide.js';
import {createBrowserBookmarks} from '../public/browser-bookmarks.js';

const role={channelGuide:'muyaju',qualitative:true,category:'卫浴五金'};
const headers=['商品','昨日销量','直播销量','视频销量','商品卡销量','关联达人','关联视频','数据口径'];
const sample=['三挡手持花洒','1万~2.5万','1万~2.5万','0~250','0','65','36','蝉妈妈预估'];
const page=(choices=[],section=[],rows=[],fields=headers)=>({
 section,controls:choices.map((label,i)=>({label,actions:['click'],ref:'r'+i})),
 tables:rows.length?[[fields,...rows]]:[],text:''
});

test('蝉妈妈先核对商品榜，再展开两级或三级的可见分类，展开不等于选中',()=>{
 for(const path of [['家居建材','五金卫浴'],['家具建材','厨房卫浴','卫浴五金']]){
  const guide=createSelectionGuide('chanmama',role,{subject:'product'});
  const start=page(['商品榜',path[0]],['达人榜'],[['旧表','999']],['商品','销量']);
  assert.equal(guide.inspect(start).label,'商品榜');
  assert.equal(start.tables.length,0);
  for(let i=0;i<path.length;i++){
   const screen=page(path.slice(0,i+1),['商品榜'],[sample]);
   assert.equal(guide.inspect(screen).label,path[i]);
   assert.equal(screen.tables.length,0);
  }
  const unconfirmed=page([],['商品榜',path[0]],[sample]);
  assert.equal(guide.inspect(unconfirmed),undefined);
  assert.match(guide.gap(),/未确认/);
  assert.equal(unconfirmed.tables.length,0);
  const selected=page([],['商品榜',path.at(-1)],[sample]);
  assert.equal(guide.inspect(selected),undefined);
  assert.equal(guide.gap(),'');
  assert.deepEqual(selected.tables,[[headers,sample]]);
  assert.match(selectionScopeNote('chanmama',new Map([[selected,[{table:1,row:1}]]])),/站外预估/);
 }
});

test('蝉妈妈多选类目仅保留有站外销量的同类商品，保留原表行号与缺失渠道',()=>{
 const guide=createSelectionGuide('chanmama',role,{subject:'product'});
 const list=page([],['商品榜','多类目','卫浴五金'],[
  ['保暖毛衣','1万~2万','5000'],['淋浴花洒','',''],['面盆龙头','1万~2万','0']
 ],['商品名称','昨日销量','昨日直播销量']);
 guide.inspect(list);
 assert.deepEqual(list.tables[0].slice(1),[['面盆龙头','1万~2万','0']]);
 assert.deepEqual(list.marketSample.source,[{table:1,rows:[3]}]);
 assert.match(guide.note(),/多个类目.*视频销量、商品卡销量/);
 const stale=page([],['商品榜','五金卫浴'],[['毛衣','300']],['商品','昨日销量']);
 stale.scroll={report:true,down:true,position:120};
 assert.equal(guide.inspect(stale).value,'down');
 assert.deepEqual(stale.tables,[]);
 const date=page(['昨日'],['商品榜','五金卫浴'],[['手持花洒','202']],['商品','今日销量']);
 assert.equal(guide.inspect(date).label,'昨日');
 assert.deepEqual(date.tables,[]);
});

test('蝉妈妈未添加和移除后均有显式入口，仍需单站授权',t=>{
 const previous=globalThis.document;
 t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document;});
 globalThis.document={addEventListener(){},querySelectorAll:()=>[]};
 const ui=createBrowserBookmarks({state:{agentBrowser:true},active:()=>true,esc:s=>s});
 const row={site:'chanmama',name:'蝉妈妈'};
 ui.paint([],false,'',[{...row,optional:true}]);
 assert.match(ui.panel(),/商品榜.*家居建材.*五金卫浴.*单独授权.*添加蝉妈妈/);
 ui.paint([],false,'',[row]);
 assert.match(ui.panel(),/恢复蝉妈妈/);
 ui.paint([{...row,preset:true}]);
 assert.doesNotMatch(ui.panel(),/添加蝉妈妈|恢复蝉妈妈/);
});
