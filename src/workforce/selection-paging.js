import {bathroomScope,departmentRow,titleLead} from './selection-subject.js';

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
 const want=Math.max(2,Number(goal.match(/(?:推荐|挑出|找出|选出|筛出)\s*(\d+)\s*(?:款|种|个)/)?.[1])||0);
 let scope,state;
 return function inspect(page,raw,selected){
  if(single||!category||!raw.report||raw.tables.length!==1||page.scroll?.filter)return;
  const [header,...rows]=raw.tables[0],names=header.map(compact);
  const title=names.findIndex(s=>nameField.test(s));
  if(title<0||!rows.length)return;
  const {pageNo,totalPages}=rankingPosition(page);
  const unique=re=>{
   const controls=page.controls.filter(c=>re.test(c.label)&&c.actions.includes('click'));
   if(controls.length===1)return {action:'click',label:controls[0].label,ref:controls[0].ref};
  };
  const forward=unique(/^(?:下一页|下页)$/);
  const key=JSON.stringify([page.url,page.scopeHash,selected,header]);
  if(key!==scope){
   if(!pageNo&&!forward&&!page.scroll.more)return;
   scope=key;
   state={seen:new Set(),products:new Set(),grids:new Set(),turned:0};
  }
  if(state.partial)page.scanInterrupted=true;
  const finish=reason=>{state.done=reason;return {reason};};
  if(state.done)return finish(state.done);
  const ids=names.findIndex(s=>/^(?:宝贝|商品|产品)(?:id|编号)$/i.test(s));
  const itemId=row=>compact(row[ids])||compact(row[title]);
  const grid=JSON.stringify(rows.map(itemId));
  const scroll=value=>({action:'scroll',value,label:value==='down'?'向下滚动':'向上滚动'});
  if(state.pending){
   if(state.pending!==true&&pageNo!==state.pending||state.grids.has(grid)){
    page.scanInterrupted=true;
    return {...finish('翻页后未确认新的一页商品，已停止重复点击。'),discard:true};
   }
   if(state.pending===1)state.grids.clear();
   else{
    state.turned++;
    // Distinct products on the next confirmed page are navigation
    // progress even if none can be quoted for this narrower category.
    if(pageNo&&rows.some(row=>itemId(row)&&!state.seen.has(itemId(row))))page.rankingAdvanced=true;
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
  if(!forward&&totalPages>pageNo)page.scanInterrupted=true;
  // Drain each visible portion of the table before following its pager.
  // Some dashboards retain the bottom offset when a page is changed.
  const {up,down,position}=page.scroll;
  if(up&&!state.up&&state.offset===undefined){
   state.up=true;
   return {move:scroll('up')};
  }
  const path=names.findIndex(s=>/^(?:类目|商品类目|品类|类目名称)$/.test(s));
  const price=names.findIndex(s=>/^(?:商品)?(?:价格|售价|单价|零售价|到手价)$/.test(s));
  const measures=names.flatMap((s,i)=>transaction.test(s)?[i]:[]);
  for(const row of rows){
   const item=compact(row[title]);
   if(!item)continue;
   const id=itemId(row);
   if(!state.seen.has(id)){state.seen.add(id);state.added=true;}
   if(bathroomScope(category)?!departmentRow(row[path]||raw.active,item):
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
  if(!state.added&&state.turned)return finish('翻页后商品重复，已停止扩读。');
  if(state.turned&&state.products.size>=want)return finish('已跨页核对同类商品，按样本分析。');
  if(!forward||pageNo&&pageNo===totalPages)return finish(forward||page.scroll.more||totalPages>pageNo?'未确认下一页入口，按已读范围分析。':'已到当前排行末页。');
  if(state.grids.has(grid))return finish('商品页重复，已停止扩读。');
  state.grids.add(grid);
  state.pending=pageNo?pageNo+1:true;
  return {move:forward};
 };
}
