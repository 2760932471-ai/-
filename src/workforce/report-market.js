import {reportRowDay} from './report-store.js';

const product=/^(?:天猫)?(?:产品|宝贝|商品)(?:ID|编号|名称|标题|名|款式|信息)?$/i;
const shop=/^店铺(?:名称|名)?$/;
const daily=/^(?:单日|按日|按天|日|天|昨天|昨日|近1[天日])$/;
const labels=page=>page.controls.filter(c=>c.actions.includes('click'));
const unique=(options,test)=>{
 const matches=options.filter(c=>test(c.label));
 if(matches.length===1)return {action:'click',ref:matches[0].ref,label:matches[0].label};
};

// Resolve only unambiguous read-only choices supported by the current
// filter panel. Free exploration remains with the supervisor. In particular,
// the selected store in a DMP ranking is unrelated to the signed-in shop.
export function createMarketTarget(goal,category,missing,selectDay){
 const target=/花洒/.test(category||goal)?'花洒':category||'';
 const shopGoal=/(?:达摩盘|市场).{0,10}店铺(?:榜|排行|排名|销量)|店铺(?:榜|排行|排名)|榜单主体.{0,3}店铺/.test(goal);
 const itemGoal=!shopGoal&&!!(target||/选品|新品|商品|宝贝|单品/.test(goal));
 const attempts=new Set();
 const boards=new Set();
 let gap='';
 const key=(page,label)=>JSON.stringify([page.url,page.market,labels(page).map(c=>c.label).sort(),missing(),label,
  page.scroll?.filter?page.scroll.position:null]);
 function once(page,choice){
  if(!choice||attempts.has(key(page,choice.label)))return;
  attempts.add(key(page,choice.label));
  return choice;
 }
 function nextDay(page){
  if(!missing().length)return;
  const direct=selectDay(page);
  if(direct)return direct;
  // A closed calendar is not evidence that dates do not exist. Do not
  // toggle it closed when the visible dates are disabled or out of range.
  const controls=labels(page);
  if(!controls.some(c=>/^\d{4}[-年]/.test(c.label)))
   return once(page,unique(controls,label=>label==='选择日期'));
 }
 function inspect(page){
  if(page.blocked)return;
  if(page.market)boards.add(page.url);
  // A panel may unmount while new rows are coming in. A known board
  // does not silently lose its scope checks if its controls disappear.
  if(!page.market&&!boards.has(page.url)){
   // A different authorized route may expose a conventional daily table.
   // Do not carry a previous board's warnings into its scroll monitor.
   if(page.tables.length)gap='';
   return;
  }
  const market=page.market||{};
  const {category:current,period,subject}=market;
  const wantsDay=missing().length>0;
  const byShop=([header])=>header.some(h=>shop.test(h))&&!header.some(h=>product.test(h));
  const itemTable=([header,...rows])=>rows.length>0&&rows.every(row=>row.some((value,i)=>value&&product.test(header[i])));
  const wrongCategory=target&&!current?.includes(target);
  const wrongSubject=itemGoal&&(subject==='店铺'||page.tables.length&&page.tables.every(byShop))||
   shopGoal&&(subject==='宝贝'||subject==='商品');
  const issues=[];
  if(wrongCategory)issues.push(current?'类目为「'+current+'」，未切到「'+target+'」':'类目不可核实，无法确认属于「'+target+'」');
  if(wrongSubject)issues.push(itemGoal?'显示店铺榜，未确认宝贝榜':'显示商品榜，未确认店铺榜');
  let tables=wrongCategory||wrongSubject?[]:page.tables.filter(table=>!itemGoal||itemTable(table));
  if(itemGoal&&page.tables.length&&!tables.length&&!wrongCategory&&!wrongSubject)issues.push('未取得可核对的商品名称或编号');
  let needDate=false;
  if(wantsDay){
   // An explicit statistical date must come from the projected rows.
   // A dropdown value alone, even a full ISO date, proves nothing.
   const days=missing();
   const dated=tables.filter(([header,...rows])=>{
    if(header.some(h=>/^近(?:[2-9]|\d{2,})[天日]/.test(h)))return false;
    const dates=rows.map(row=>reportRowDay(header,row,'dmp'));
    return dates.length&&dates.every(Boolean)&&(!period||daily.test(period)||new Set(dates).size>1);
   });
   tables=dated.filter(([header,...rows])=>rows.some(row=>days.includes(reportRowDay(header,row,'dmp'))));
   needDate=!tables.length;
   if(needDate&&period&&!daily.test(period)&&!dated.length)issues.push('周期为「'+period+'」，未核实逐日明细');
   else if(needDate&&!wrongCategory&&!wrongSubject)issues.push(dated.length?'当前日期已覆盖或不在待补日期内':'未读到可核实统计日的明细');
  }
  gap=issues.length?'市场榜单的'+issues.join('，')+'。':'';
  if(tables.length!==page.tables.length){
   page.tables=tables;
   page.text=tables.map(table=>table.map(row=>row.join('\t')).join('\n')).join('\n\n');
   if(page.scroll){
    // An omitted batch cannot establish complete coverage for a mixed grid.
    page.scroll={...page.scroll,report:!!tables.length,contentHash:undefined,...(tables.length?{truncated:true}:{})};
   }
  }
  const controls=labels(page),one=pattern=>unique(controls,label=>pattern.test(label));
  const scan=kind=>page.scroll?.filter===kind&&page.scroll.down&&{action:'scroll',value:'down',label:'向下滚动'};
  if(wrongCategory){
   const choices=controls.filter(c=>c.label.startsWith('类目 · '));
   const select=unique(choices,label=>label==='类目 · '+target)||
    unique(choices,label=>label.includes(target))||
    (target==='花洒'&&unique(choices,label=>/^类目 · (?:卫浴|卫浴用品|卫浴洁具|卫浴五金|淋浴设备|淋浴器)$/.test(label)));
   // Expanding a parent may put the newly mounted child below the fold.
   // A previously tried parent must not shadow a remaining menu scroll.
   return once(page,select)||once(page,scan('category')||(!choices.length&&one(/^分析类目$/)));
  }
  if(wrongSubject)return once(page,one(itemGoal?/^榜单主体 · (?:宝贝|商品)$/:/^榜单主体 · 店铺$/));
  if(!needDate)return;
  if(period&&!daily.test(period)){
   const choice=unique(controls,label=>label.startsWith('分析周期 · ')&&daily.test(label.slice('分析周期 · '.length)));
   return once(page,choice||scan('period')||(!controls.some(c=>c.label.startsWith('分析周期 · '))&&one(/^分析周期$/)));
  }
  return nextDay(page);
 }
 return {inspect,nextDay,gap:()=>gap};
}
