import {bathroomScope,departmentRow,titleLead,sinkCategory,sinkRow} from './selection-subject.js';

const compact=value=>String(value||'').normalize('NFKC').replace(/\s/g,'');
const nameField=/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|信息|款式)?$|^品名$/;
const transaction=/^(?:近\d+[日天])?(?:支付买家数|支付件数|成交人数|成交金额|交易指数|交易增速|交易总量|成交件数|销量|支付金额|付款人数)/;
function marker(section,pattern){
 const values=section.map(s=>compact(s).match(pattern)?.[1]).filter(Boolean);
 if(values.length===1)return Number(values[0]);
}
export function rankingPosition(page){
 const pageNo=marker(page.section||[],/^第([1-9]\d{0,3})页$/);
 const total=marker(page.section||[],/^共([1-9]\d{0,3})页$/);
 return pageNo?{pageNo,...(total>=pageNo?{totalPages:total}:{})}:{};
}

// A new page is worth inspecting for a competing product, even if it has
// exactly the same columns as the first one. Page numbers alone are never
// proof of new data. Never infer pagination from the date controls.
export function createRankingScan(category,goal,band){
 const restricted=/仅(?:看|查|读)|只(?:看|查|读|用)|不要翻页|不翻页|禁止翻页/;
 const single=/不(?:要)?翻页|禁止翻页/.test(goal)||restricted.test(goal)&&/(?:第[一二三四五六七八九十\d]+页|首页|首屏|当前页)/.test(goal);
 // The number of recommendations is not a browsing limit. Only an
 // explicit page restriction may cut a valid product ranking short.
 const limit=Number(compact(goal).match(/(?:只|仅|最多)(?:看|查|读|浏览|采集|翻)?前?([1-9]\d{0,3})页/)?.[1]);
 let scope,state,saved;
 function inspect(page,raw,selected){
  if(single||!category||page.scroll?.filter)return;
  const finish=reason=>{state.done=reason;return {reason};};
  const stop=reason=>{
   state.interrupted=page.scanInterrupted=true;
   return {...finish(reason),discard:true};
  };
  if(!raw.report||raw.tables.length!==1){
   if(state?.pending)return stop('翻页后未取得可核实的商品表，保留已读范围。');
   return;
  }
  const [header,...rows]=raw.tables[0],names=header.map(compact);
  const title=names.findIndex(s=>nameField.test(s));
  if(title<0||!rows.length){
   if(state?.pending)return stop('翻页后的表格缺少商品记录，保留已读范围。');
   return;
  }
  const {pageNo,totalPages}=rankingPosition(page);
  const unique=re=>{
   const controls=page.controls.filter(c=>re.test(c.label)&&c.actions.includes('click'));
   if(controls.length===1)return {action:'click',label:controls[0].label,ref:controls[0].ref};
  };
  const forward=unique(/^(?:下一页|下页)$/);
  const key=JSON.stringify([page.url,page.scopeHash,selected,header]);
  const ranking=JSON.stringify([page.url,selected[0],selected[1],header]);
  const restored=saved&&JSON.stringify(selected)===JSON.stringify(saved.selected)&&saved.url===page.url&&saved.scopeHash===page.scopeHash;
  if(restored&&pageNo&&pageNo<saved.pageNo&&forward){
   if(pageNo<=saved.last)return {reason:'无法前往已保存的页码，保留原记录。',discard:true};
   saved.last=pageNo;
   page.rankingAdvanced=true;
   return {move:forward,discard:true};
  }
  if(key!==scope){
   // A failed page turn belongs to the old price band. Only retire it
   // after the next requested band is visibly selected on the same report.
   const switched=state?.interrupted&&raw.confirmedBand&&raw.confirmedBand===selected[2]&&
    state.selected[2]!==selected[2]&&state.ranking===ranking;
   if(state?.pending&&!switched)return stop('翻页时榜单筛选或表头发生变化，未合并不同口径的商品。');
   if(!pageNo&&!forward&&!page.scroll.more){scope=state=undefined;return;}
   scope=key;
   state={seen:new Set(),firstPage:new Map(),products:new Set(),grids:new Set(),turned:0,pages:new Set(),selected,ranking};
   if(restored&&pageNo===saved.pageNo){
    state.turned=saved.pages.length;
    state.pages=new Set(saved.pages);
    state.partial=!!saved.partial;
    if(page.scroll.position===saved.offset)state.offset='restored';
   }
   saved=undefined;
  }
  if(state.partial)page.scanInterrupted=true;
  if(state.done)return state.interrupted?stop(state.done):finish(state.done);
  if(totalPages)state.total=totalPages;
  const total=state.total;
  const ids=names.findIndex(s=>/^(?:天猫)?(?:宝贝|商品|产品)(?:id|编号)$/i.test(s));
  const shop=names.findIndex(s=>/^(?:所属)?店铺(?:名称|名)?$/.test(s));
  const sku=names.findIndex(s=>/^(?:sku(?:id|规格|名称)?|规格|型号)$/i.test(s));
  const itemId=row=>{
   const code=compact(row[ids]),name=compact(row[title]);
   const product=/^[a-z0-9][a-z0-9_-]*$/i.test(code)?code:name;
   return product&&JSON.stringify([product,compact(row[shop]),compact(row[sku])]);
  };
  // A new rank or a reordering of the previous products does not prove
  // that the next batch loaded. Check the set before exposing any quotes.
  const grid=JSON.stringify(rows.map(itemId).sort());
  const scroll=value=>({action:'scroll',value,label:value==='down'?'向下滚动':'向上滚动'});
  if(state.pending){
   if(state.pending!==true&&pageNo!==state.pending||state.grids.has(grid)){
    return stop('翻页后未确认新的一页商品，已停止重复点击。');
   }
   if(state.pending===1)state.grids.clear();
   else{
    state.turned++;
    // Distinct products on the next confirmed page are navigation
    // progress even if none can be quoted for this narrower category.
    if(rows.some(row=>itemId(row)&&!state.seen.has(itemId(row))))page.rankingAdvanced=true;
   }
   state.pending=null;
   state.added=false;
   state.offset=undefined;
   state.up=false;
  }
  if(!state.turned&&pageNo>1&&!state.rewound&&!raw.resume){
   const first=unique(/^第一页$/);
   if(first){
    state.rewound=true;
    state.pending=1;
    state.grids.add(grid);
    return {move:first,rewind:true};
   }
  }
  if(!state.turned&&pageNo>1)state.partial=page.scanInterrupted=true;
  if(!forward&&total>pageNo)page.scanInterrupted=true;
  state.current=pageNo;
  state.position={url:page.url,scopeHash:page.scopeHash,selected:state.selected,pageNo,offset:page.scroll.position};
  // Drain each visible portion of the table before following its pager.
  // Some dashboards retain the bottom offset when a page is changed.
  const {up,down,position}=page.scroll;
  if(up&&state.offset===undefined&&state.up!==(position??0)&&!restored){
   state.up=position??0;
   return {move:scroll('up')};
  }
  state.pages.add(pageNo||state.turned+1);
  const path=names.findIndex(s=>/^(?:类目|商品类目|品类|类目名称)$/.test(s));
  const rank=names.findIndex(s=>/^(?:排名|排行|名次|序号)$/.test(s));
  const price=names.findIndex(s=>/^(?:商品)?(?:价格|售价|单价|零售价|到手价)$/.test(s));
  const measures=names.flatMap((s,i)=>transaction.test(s)?[i]:[]);
  for(const [index,row] of rows.entries()){
   const item=compact(row[title]);
   if(!item)continue;
   const id=itemId(row);
   // A live ranking can repeat the previous page's tail at the top of
   // this page. Keep different SKUs, stores and changed measurements.
   const record=JSON.stringify(row.filter((_,column)=>column!==rank));
   if(!state.firstPage.has(record))state.firstPage.set(record,state.turned);
   else if(state.firstPage.get(record)<state.turned)(raw.repeated??=new Set()).add(index+1);
   if(!state.seen.has(id)){state.seen.add(id);state.added=true;}
   if(sinkCategory(category)?!sinkRow(row[path]||raw.active,item,category):
      bathroomScope(category)?!departmentRow(row[path]||raw.active,item):
      !item.includes(category)&&!titleLead(item,category,row[path]))continue;
   const amount=Number(compact(row[price]).replace(/[¥￥元]/g,''));
   if(band&&amount>0&&(amount<band[0]||amount>band[1]))continue;
   if(measures.some(i=>/\d/.test(row[i])))state.products.add(id);
  }
  const frame=JSON.stringify([position,grid]);
  if(down&&state.offset!==frame){
   state.offset=frame;
   return {move:scroll('down')};
  }
  if(down)return finish('表格滚动未取得新内容，保留已读范围。');
  if(!state.added&&state.turned)return stop('翻页后商品重复，已停止扩读。');
  if(!forward||pageNo&&pageNo===total){
   const last=pageNo&&pageNo===total;
   if(!forward&&(last||!page.scroll.more&&!(total>pageNo)))
    return finish(state.partial?'已到当前排行末页，前面页码未全部核实。':'已到当前排行末页。');
   page.scanInterrupted=true;
   return finish('未确认下一页入口，按已读范围分析。');
  }
  if(state.pages.size>=limit)return finish('已按委托核对指定页数。');
  if(state.grids.has(grid))return finish('商品页重复，已停止扩读。');
  state.grids.add(grid);
  state.pending=pageNo?pageNo+1:true;
  return {move:forward};
 }
 inspect.progress=()=>{
  if(!state)return '';
  const filters=state.selected.filter(Boolean).join(' · ').replace('价格带·','价格带');
  const position=state.current?'，第 '+state.current+(state.total?'/'+state.total:'')+' 页':'';
  return filters+'，已读 '+state.pages.size+' 页'+position+'，有交易字段的同类商品 '+state.products.size+' 款。'+(state.done||'');
 };
 inspect.position=()=>state?.position?.pageNo&&state.pages.size?{...state.position,
  pages:[...state.pages].filter(n=>n<state.current),partial:!!state.partial}:undefined;
 inspect.restore=p=>{
  if(p&&Array.isArray(p.selected)&&Number.isSafeInteger(p.pageNo)&&p.pageNo>=1&&p.pageNo<=9999&&
     Array.isArray(p.pages)&&p.pages.every(n=>Number.isSafeInteger(n)&&n>0&&n<p.pageNo))saved={...p,last:0};
 };
 return inspect;
}
