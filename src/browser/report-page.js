import {reportEntries,reportUrl,reportView,reportSelectors} from './report-sites.js';
import {dashboardState,reportPopup} from './report-access.js';
import {dmpBoard} from './dmp-navigation.js';
import {validatePreset} from './site-presets.js';

// This projection runs both in-page and on the server. Never expose whole
// pages, form fields or unknown columns to the planner, even on a known site.
export function reportTables(raw,view,allowListings,custom,scan){
 if(!Array.isArray(raw))return [];
 const businessDimension=/^(?:指标(?:名称)?|项目(?:名称)?|渠道名称|部门|区域|地区|月份|季度|周期|统计时间|仓库(?:名称)?|货品(?:名称)?|物料(?:名称)?|产品线|广告计划|Date|Month|Period|Category|Product(?:Name)?|Brand|Channel|Region|Metric|Warehouse|Campaign)$/i;
 const businessMetric=/^(?:数量|数值|指标值|总数|合计|金额|库存(?:量|数量)?|可用库存|在途库存|出库量|入库量|销售收入|营收|成本|支出|预算|花费|消耗|利润|净利润|毛利|广告费|展现量|访问量|订单量|成交笔数|退款金额|投产比|ROI|ROAS|CTR|CPC|CPM|Revenue|Sales|Stock|Inventory|Units|Orders|Quantity|Amount|Price|Cost|Profit|Clicks|Impressions|Views|Value|Count|Total|ConversionRate)$/i;
 const dimension=/^(?:(?:天猫)?(?:产品|宝贝|商品)(?:ID|编号|名称|标题|名|款式|信息)?|类目(?:名称)?|品类|品牌(?:名称)?|(?:所属)?店铺(?:名称|名)?|商品关键词|数据口径|款式|规格|型号|SKU(?:名称|规格)?|渠道|关键词|搜索词|搜索关键[词字]|搜索热词|热搜词|宝贝标题|价格带|价格区间|上架时间|上架日期|上新时间|上新日期|统计窗口|统计周期|时间窗口|榜单(?:名称|类型)?|来源榜单|(?:快照|统计|榜单|采集|数据)?日期|上架天数)$/i;
 const metric=/^(?:近?\d{1,3}[天日]|本月|上月|本周|上周|当前|本期|上期|昨日|今日|累计|日均)?(?:成交量|销量|已售(?:数量)?|(?:直播|视频|商品卡)销量|关联达人|关联视频|付费点击量(?:环比)?|交易总量|交易量|交易金额|交易额|交易指数|交易增长率|交易增速|成交增速|销量增速|增速|销售量|销售额|销售金额|成交件数|成交金额|成交额|支付金额|支付件数|支付订单数|支付买家数|支付人数|支付转化率|转化率|点击率|访客数|浏览量(?:环比)?|曝光量|点击量|点击人气|点击转化率|搜索量|搜索人数|搜索指数|搜索热度|搜索人气|搜索次数|搜索涨幅|加购人数|加购件数|收藏人数|客单价|单价|价格|售价|到手价|标价|成交价|零售价|订单数|退款率|退货率|毛利率|增长率|环比|同比|(?:市场|类目|行业|榜单|营销榜?|搜索榜?|销量榜?|热销新品榜?)?排名|名次|UV|PV|GMV)$/i;
 const selectedBoards=view?.board&&view.explicit?new Set(view.tabs.map(name=>name.replace(/热门|明星|榜/g,''))):null;
 const output=[];
 let size=0,index=0;
 for(const [tableIndex,table] of raw.slice(0,20).entries()){
  if(!Array.isArray(table)||!Array.isArray(table[0]))continue;
  const columns=[];
  for(const [i,label] of table[0].entries()){
   if(typeof label!=='string'||label.length>32)continue;
   const header=label.replace(/\s+/g,'').replace(/^[\ue000-\uf8ff▲▼△▽⇅↕↑↓]+|[\ue000-\uf8ff▲▼△▽⇅↕↑↓]+$/gu,'');
   const name=header.replace(/[（(](?:元|件|天|人|次|%)[）)]$/,'');
   const numeric=metric.test(name)||custom&&businessMetric.test(name);
   // A wide table can have one ranking column per board, with or without
   // a separate board column. Retain generic measures for the selected rows.
   const rank=selectedBoards&&numeric&&name.match(/(营销|搜索|销量|热销新品)榜?排名$/)?.[1];
   if(rank&&!selectedBoards.has(rank))continue;
   if(numeric||dimension.test(name)||allowListings&&/^(?:上新序号|上新图标识|店铺旁计数|当日上新数|详情展示价|主图说明)$/.test(name)||custom&&businessDimension.test(name))columns.push({i,header,numeric,rank,item:/(?:ID|编号)$/i.test(name)});
   if(scan?.ranking)continue;
   if(columns.length>12){columns.pop();if(scan)scan.truncated=true;break;}
   if(columns.length===12&&!scan)break;
  }
  // Wide product rankings frequently append the item ID and age after
  // advertising metrics. Reserve room for the verified board and window.
  if(scan?.ranking){
   const order=scan.ranking==='dmp'?/^(?:商品ID|宝贝ID|上架天数|成交件数|成交金额|销量|支付买家数|付费点击量)$/:
    scan.ranking==='sycm'?/^(?:支付买家数|支付金额|支付件数|交易总量|交易增速|交易指数|商品关键词|排名|售价|价格带)$/:
    /^(?:(?:昨日|商品卡|直播|视频)?销量|关联达人|关联视频|数据口径)$/;
   const cap=scan.ranking==='sycm'?8:scan.ranking==='dmp'?9:11;
   if(columns.length>cap){
    const priority=h=>/^(?:天猫)?(?:商品|宝贝)(?:ID|名称|标题|信息)?$|^(?:所属)?店铺(?:名|名称)?$|^统计(?:时间|日期|周期|窗口)$/.test(h)?0:order.test(h)?1:2;
    columns.sort((a,b)=>priority(a.header)-priority(b.header)||a.i-b.i);
    columns.splice(cap);
    columns.sort((a,b)=>a.i-b.i);
   }
  }
  // A new listing can be observed before any price or transaction is
  // shown. Require the shop, item and a dated listing in that same row.
  const listing=allowListings?[/^店铺/,/^(?:天猫)?(?:产品|宝贝|商品)/,/^上(?:架|新)(?:时间|日期)$/]
   .map(pattern=>columns.findIndex(c=>pattern.test(c.header))):[];
  if(columns.length<2||!columns.some(c=>c.numeric)&&(!allowListings||listing.includes(-1)))continue;
  const board=columns.findIndex(c=>/^(?:来源)?榜单(?:名称|类型)?$/.test(c.header));
  if(selectedBoards&&board<0&&!columns.some(c=>c.rank))continue;
  const rows=[columns.map(c=>c.header)];
  for(const row of table.slice(1,scan?undefined:61)){
   if(!Array.isArray(row)||row.length!==table[0].length)continue;
   const cells=columns.map(({i,numeric,item,header})=>{
    if(typeof row[i]!=='string')return '';
    let value=row[i].replace(/\s+/g,' ').trim();
    if(/^(?:加载中|loading)[.…]*$/i.test(value)){if(scan)scan.pending=true;return '';}
    if(/^(?:[-—–….*#\s•\ue000-\uf8ff]+|暂无(?:数据)?|待加载|未公开|已隐藏)$/i.test(value))return '';
    if(numeric)value=value.replace(/[０-９，．]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0));
    if(scan&&value.length>120)scan.truncated=true;
    if(!value||value.length>120||/(?:^|\D)1[3-9](?:[ -]?\d){9}(?:\D|$)/.test(value))return '';
    if(custom&&/(?:[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|[a-z0-9_-]{24,}|密钥|口令|姓名|客户编号|身份证|收货|卡号|手机号|api[_ -]?key|session|credential|passwd|access[_ -]?key|^sk-)/i.test(value))return '';
    if(header==='店铺旁计数'||header==='当日上新数')return /^\d{1,5}$/.test(value)?value:'';
    if(header==='详情展示价')return /^(?:平台补贴后|店铺优惠后|券后|优惠前|到手价|活动价|售价)?[¥￥]\d{1,6}(?:\.\d{1,2})?起?$/.test(value)?value:'';
    if(header==='上新序号')return /^(?:[1-9]|1[0-2])$/.test(value)?value:'';
    if(header==='上新图标识')return allowListings&&/^[a-p]{24}$/.test(value)?value:'';
    if(header==='数据口径')return value==='蝉妈妈预估'||allowListings&&['天猫商品页已售','天猫商品详情'].includes(value)?value:'';
    if(item)return /^\d{1,22}$/.test(value)?value:'';
    if(/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?(?:\s*(?:至|~|-|—)\s*\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)?$/.test(value)&&/日期|窗口|周期|上架时间|上新时间/.test(header))return value;
    if(numeric){
     // Keep a lower bound as such. "已售 100+" must never become exactly 100.
     if(/^已售/.test(header))value=value.replace(/^已售\s*[:：]?\s*/,'');
     if(/^(?:行业|市场|榜单)?排名$/.test(header))
      value=value.replace(/^([1-9]\d{0,5})\s*(?:持平|新上榜|(?:上升|下降|升|降)\s*\d{1,6}\s*名)$/,'$1');
     // Keep only the primary measure if a separately labelled comparison
     // follows it. Never concatenate a change percentage with a count.
     value=value.replace(/(?:环比|同比|较昨日|较上期)\s*[:：]?\s*[↑↓+−-]?\s*[\d,.]+[%％]$/,'')
      .replace(/^[\ue000-\uf8ff]+|[\ue000-\uf8ff]+$/gu,'').trim();
     return !/\d{9,}/.test(value)&&/^[\d,.¥￥$%％+−\- 万千亿元人件次↑↓~～至—–]+$/.test(value)&&/\d/.test(value)?value:'';
    }
    return /(?:[<>@:=：]|https?|www\.|[\d -]{9,}|密码|昵称|地址|账号|电话|微信|收件|订单|令牌|验证码|cookie|password|token|bearer|secret|authoriza)/i.test(value)?'':value;
   });
   if(selectedBoards&&board>=0&&!selectedBoards.has(cells[board].replace(/热门|明星|榜单|榜/g,'')))continue;
   if(selectedBoards&&board<0&&!columns.some((column,i)=>column.rank&&cells[i]))continue;
   // A dated, image-only BI tile may still identify the exact item. It is
   // navigable as a lead, never a sale or evidence of the target category.
   const tile=allowListings&&!cells[listing[1]]&&cells[listing[0]]&&
    (/^\d{5,22}$/.test(cells[columns.findIndex(c=>c.header==='天猫商品ID')])||
     cells[columns.findIndex(c=>c.header==='上新图标识')])&&
    cells[columns.findIndex(c=>c.header==='上新序号')];
   const newListing=allowListings&&(tile||listing.every(i=>cells[i]))&&/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?$/.test(cells[listing[2]]);
   // Rank numbers may be rendered long before the search terms or
   // products. A numbered skeleton is not evidence of a business result.
   const hasMeasure=cells.some((v,i)=>v&&columns[i].numeric&&!/排名|名次/.test(columns[i].header));
   const rankedItem=cells.some((v,i)=>v&&columns[i].numeric)&&cells.some((v,i)=>
    v&&!columns[i].numeric&&!/日期|时间|窗口|周期|榜单|上架天数|数据口径/.test(columns[i].header));
   if(!newListing&&!hasMeasure&&!rankedItem){
    if(scan)scan.tableShell=true;
    continue;
   }
   // The optional local digest sees exactly the same projected fields.
   // Its full input is never returned as part of a page snapshot.
   if(scan?.digest){
    if(!scan.digest.length)scan.digest.push(rows[0]);
    scan.digest.push(cells);
    continue;
   }
   // An isolated guided reader can page through a dense viewport without
   // increasing the per-snapshot payload or returning raw rows to the model.
   if(scan){
    scan.targets.add(scan.elements[tableIndex]);
    if(index++<scan.offset)continue;
   }
   size+=JSON.stringify(cells).length;
   if(size>4800||rows.length===30||output.length===3){
    if(scan)scan.next=index-1;
    break;
   }
   rows.push(cells);
   if(!scan&&rows.length===30)break;
  }
  if(rows.length>1)output.push(rows);
  if(scan?scan.next:output.length===3||size>4800)break;
 }
 return output;
}

// Prefer a linked ARIA panel. The DMP plugin also recognizes a small set
// of sibling board controls on the exact market-rank page. A menu may
// only identify a preset route. Never submit forms or run task text.
export async function readReport(entry,project,canonical,view,allowListings,custom,{guard,scroll,board,observeOnly,viewportScan}={}){
 const scan=observeOnly&&viewportScan;
 const visible=node=>node&&node.getClientRects().length&&!node.closest('[hidden],[aria-hidden="true"]')&&
  (node.checkVisibility?node.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(node).visibility!=='hidden');
 const label=node=>node.innerText?.replace(/\s+/g,'');
 function text(cell,header=false){
  const tree=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
  let value='';
  while(tree.nextNode()&&value.length<121){
   const parent=tree.currentNode.parentElement;
   if(!parent||!visible(parent)||parent.closest('script,style,svg,[role=img],.next-icon,.anticon,.iconfont,[data-username],[data-nickname]'))continue;
   if(!header&&parent.closest('button'))continue;
   // Template indentation must not clip a visible listing age and ID.
   const chunk=tree.currentNode.data;
   value+=dmp?chunk.replace(/\s+/g,' '):chunk;
  }
  return value.slice(0,121);
 }
 function collectItems(cell,ids){
  // A generic ID does not establish the marketplace. Only keep a Tmall ID
  // from an unambiguous visible product anchor, never its tracking data.
  for(const a of cell.querySelectorAll('a[href]')){
   if(!visible(a))continue;
   try{
    const u=new URL(a.href),id=u.searchParams.get('id');
    if(u.origin==='https://detail.tmall.com'&&!u.username&&!u.password&&u.pathname==='/item.htm'&&
       u.searchParams.getAll('id').length===1&&/^\d{1,22}$/.test(id))ids.add(id);
   }catch{}
  }
 }
 // Some rankings render secondary metrics beneath the primary count.
 // Only take a separately rendered primary value, never concatenate digits.
 const external=!custom&&location.hostname==='www.chanmama.com';
 const dmp=!custom&&['dmp.taobao.com','dmp.alimama.com'].includes(location.hostname);
 const estimate=external&&/蝉妈妈(?:的)?预估(?:数据|值)/.test(document.body.innerText.replace(/\s+/g,''));
 function externalCount(cell){
  const count=/^\d[\d,.]*[wW万]?(?:[~～至—-]\d[\d,.]*[wW万]?)?\+?$/;
  if(cell.querySelector('[data-username],[data-nickname],button'))return '';
  const clean=value=>value.normalize('NFKC').replace(/\s+/g,'').replace(/[–—]/g,'~');
  const total=clean(cell.innerText);
  let node=cell;
  // A cell may wrap the primary interval and the smaller reference figure
  // in one container. Do not append the second number to the upper bound.
  for(let depth=0;depth<5;depth++){
   const visibleParts=[...node.children].filter(el=>visible(el)&&clean(el.innerText||''));
   const parts=visibleParts.map(el=>clean(el.innerText));
   if(parts.join('')!==total)break;
   if(parts.length===1){node=visibleParts[0];continue;}
   if(parts.length===2&&parts.every(part=>count.test(part)))return parts[0].replace(/[wW]/g,'万');
   break;
  }
  const first=clean(cell.innerText.trim().split(/\n/)[0]);
  if(!count.test(first))return '';
  return first.replace(/[wW]/g,'万');
 }
 const tableSelector='table,[role=table],[role=grid]';
 const safeCell=cell=>visible(cell)&&!cell.querySelector('input,select,textarea,form,[contenteditable],table,[role=table],[role=grid]');
 function headerSource(table){
  // Some component libraries split their fixed header and scroll body
  // into adjacent native tables. Never borrow headings from another panel.
  if(!scan||!table.matches('table')||table.tHead||table.querySelector('th,[role=columnheader]'))return table;
  const body=table.parentElement,head=body?.previousElementSibling;
  if(!head||!visible(head)||body.querySelectorAll(tableSelector).length!==1||head.querySelectorAll(tableSelector).length!==1)return table;
  const samePair=[['.ant-table-body','.ant-table-header'],['.next-table-body','.next-table-header'],['.el-table__body-wrapper','.el-table__header-wrapper']]
   .some(([b,h])=>body.matches(b)&&head.matches(h));
  const candidate=samePair&&head.querySelector('table');
  return candidate?.tHead&&!candidate.querySelector('tbody tr')?candidate:table;
 }
 function headerNames(headers){
  if(headers.length>4)return [];
  const grid=headers.map(()=>[]);
  for(const [i,row] of headers.entries()){
   let x=0;
   for(const cell of row.cells){
    while(grid[i][x]!==undefined)x++;
    const w=cell.colSpan,h=cell.rowSpan;
    if(!h||i+h>grid.length||x+w>60)return [];
    const name=safeCell(cell)?text(cell,true):'';
    // Unknown group headings can change the period or meaning of every
    // child metric. Project only standalone columns or explicit groups.
    const group=w>1||i+h<grid.length;
    const blocked=group&&!/^(?:搜索|交易|成交|支付|商品|货品|宝贝|市场|流量|排名|排行|转化)(?:指标|数据|概况|信息|表现|情况)?$/.test(name.trim());
    for(let y=i;y<i+h;y++)for(let j=x;j<x+w;j++){
     if(grid[y][j]!==undefined)return [];
     grid[y][j]=blocked||i&&grid[i-1][j]===null?null:group?'':name;
    }
    x+=w;
   }
  }
  if(grid.some(row=>row.length!==grid[0].length||row.includes(undefined)))return [];
  return grid.at(-1).map(v=>v||'');
 }
 // DMP places the ID and listing age in the title cell. Split only
 // explicitly labelled, visible suffixes. An ID here is not a Tmall link.
 function dmpTitle(value){
  // A decoration or copy icon between ID and age must not cause the
  // long ID to be treated as part of the title (and redact the title).
  const clean=value.replace(/[\u200b-\u200d\ufeff\ue000-\uf8ff]/g,' ');
  const age=/(?:已)?上架(?:已|时间)?\s*[:：]?\s*(\d{1,5})\s*天\s*$/;
  const id=/(?:商品|宝贝)?ID(?:\s*[:：]\s*|\s+)(\d{1,22})\s*$/i;
  const prefix=(s,match)=>s.slice(0,match.index).replace(/[|｜·•\s]+$/,'');
  let title=clean,days=age.exec(title);
  if(days)title=prefix(title,days);
  // Only a labelled item with an age can have CSS-rendered punctuation.
  const source=days?title.replace(/复制(?:ID)?$/i,'').trimEnd():title;
  const code=id.exec(source)||(days&&/(?<![a-z0-9])(?:商品|宝贝)?ID(\d{5,22})$/i.exec(source));
  if(code){
   title=prefix(source,code);
   if(!days){
    days=age.exec(title);
    if(days)title=prefix(title,days);
   }
  }
  return {title:title.trim(),id:code?.[1],age:days?.[1]};
 }
 function appendProductFields(rows,header){
  const index=header.findIndex(h=>/^(?:宝贝|商品)(?:名称|标题|信息)?$/.test(h));
  if(index>=0){
   const ids=[],ages=[];
   for(const [i,row] of rows.entries()){
    if(!i||row.length!==header.length)continue;
    const {age,id,title}=dmpTitle(row[index]);
    if(!age&&!id)continue;
    row[index]=title;
    ids[i]=id;
    ages[i]=age;
   }
   if(ages.some(Boolean)&&!header.includes('上架天数'))rows.forEach((row,i)=>row.push(i?ages[i]||'':'上架天数'));
   if(ids.some(Boolean)&&!header.some(h=>/(?:商品|宝贝)(?:编号|ID)$/i.test(h)))rows.forEach((row,i)=>row.push(i?ids[i]||'':'商品ID'));
  }
 }
 // The ranking may be in a separate scrolling pane below a fixed
 // toolbar. Find it by rendered product column headings, even if the
 // first row still lies below the pane's fold. No off-screen values
 // are returned. Keep candidates in the original document only.
 function dmpPane(table,header){
  if(!scan?.dmpAnchor?.isConnected||scan.ranking!=='dmp'||!header||
     table.matches(tableSelector)&&!table.querySelector('td,[role=cell],[role=gridcell]')||
     !(scan.dmpAnchor.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING)||
     table.closest('nav,aside,footer,form,dialog,[role=dialog],[role=menu],[inert],[aria-busy=true]'))return;
  const names=header.map(name=>name.replace(/[\s\ue000-\uf8ff▲▼△▽⇅↕↑↓]/g,''));
  if(!names.some(h=>/^(?:宝贝|商品)(?:名称|标题|信息)?$/.test(h))||
     !names.some(h=>/^(?:成交件数|成交金额|支付买家数|销量|付费点击量)(?:[（(][件人元][）)])?$/.test(h)))return;
  (scan.dmpGrids??=new Set()).add(table);
 }
 // Some market rankings use a flat CSS grid or a fixed header and a
 // separate body. Read one unambiguous, adjacent column layout only.
 // Never join by screen coordinates or use a board click as evidence.
 function dmpRanking(root){
  const blocked='form,fieldset,[contenteditable],dialog,[role=dialog],nav,aside,footer,[inert],[aria-busy=true],[data-username],[data-nickname],[data-account-id]';
  const children=el=>[...el.children].filter(visible);
  const clean=cell=>text(cell,true).replace(/[\s\ue000-\uf8ff▲▼△▽⇅↕↑↓]/g,'');
  const heads=new Set();
  for(const cell of root.querySelectorAll('div,span,li,th,td,[role=columnheader]')){
   if(cell.textContent.length>48||!cell.textContent.replace(/\s/g,'').includes('成交件数')||!visible(cell)||
      cell.closest(blocked)||clean(cell)!=='成交件数')continue;
   let row=cell.parentElement;
   while(row&&row.childElementCount<=12&&clean(row)==='成交件数')row=row.parentElement;
   if(!row||row.childElementCount>12)continue;
   const names=children(row).map(clean);
   if(/^排名\|(?:宝贝|商品)名称\|所属店铺\|成交件数(?:\|付费点击量(?:\|付费点击量环比)?)?(?:\|操作)?$/.test(names.join('|')))
    heads.add(row);
  }
  if(heads.size!==1)return;
  const [head]=heads,header=children(head).map(clean);
  // Fixed headings sometimes put a colgroup and a hidden sizing thead in
  // each table. Ignore only structural children, never another panel.
  const parts=el=>el.matches('table')?[...el.children].filter(n=>!n.matches('colgroup')&&
    !(n.matches('thead')&&!visible(n))):[...el.children];
  const unwrap=el=>{
   while(el){
    const inner=parts(el);
    if(inner.length!==1)break;
    el=inner[0];
   }
   return el;
  };
  let top=head;
  while(top.parentElement&&parts(top.parentElement).length===1)top=top.parentElement;
  if(!top.nextElementSibling||top.parentElement===document.body)return;
  const count=header.length;
  const layout=[...head.children].map(visible);
  const direct=el=>el?.childElementCount===layout.length&&[...el.children].every((cell,i)=>!!visible(cell)===!!layout[i]);
  let first=unwrap(top.nextElementSibling);
  if(direct(unwrap(first?.firstElementChild)))first=first.firstElementChild;
  if(!direct(unwrap(first))||first.closest(blocked)||!visible(first))return;
  dmpPane(first.closest(tableSelector)||first.parentElement,header);
  const rows=[header],operations=header.at(-1)==='操作';
  for(let group=first;group;group=group.nextElementSibling){
   const row=unwrap(group);
   if(!visible(row)||!scan.inView(row))continue;
   if(!direct(row)||row.closest(blocked)||row.querySelector(blocked+',input,select,textarea,table,th,[role=columnheader]'))break;
   if(rows.length>=301){scan.truncated=true;break;}
   const fields=children(row);
   if(fields.some(el=>!safeCell(el)||el.rowSpan>1||el.colSpan>1))continue;
   const values=fields.map((cell,i)=>operations&&i===count-1?'':text(cell));
   // Only a labelled ID and listing age inside this same product cell
   // establish the position of the title and metrics in a non-native row.
   const data=dmpTitle(values[1]);
   if(!data.age||!data.id||!data.title||!values[2].trim()||!/[0-9]/.test(values[3]))continue;
   rows.push(values);
  }
  if(rows.length<2)return;
  appendProductFields(rows,header);
  return {node:first.parentElement,rows};
 }
 function readTable(table){
  const rows=[],products=[];
  const source=headerSource(table);
  const headers=source.tHead?[...source.tHead.rows].filter(visible):[];
  if(source.tHead&&!headers.length)return [];
  if(headers.length){
   const names=headerNames(headers);
   if(!names.length)return [];
   rows.push(names);
   products.push('');
  }

  for(const row of table.querySelectorAll('tr,[role=row]')){
   if(headers.includes(row)||row.closest('thead'))continue;
   // Retain the matching header even once it has scrolled out of view.
   if(scan&&rows.length&&!scan.inView(row))continue;
   if(!visible(row)||row.closest(tableSelector)!==table)continue;
   if(row.matches('.ant-table-placeholder')){if(scan)scan.tableShell=true;continue;}
   if(row.matches('[aria-busy=true],.ant-skeleton,.next-skeleton')||
    [...row.querySelectorAll('[aria-busy=true],.ant-skeleton,.next-skeleton')].some(visible)){
    if(scan)scan.pending=true;
    continue;
   }
   if(scan&&rows.length>=(scan.digest?3001:301)){scan.truncated=true;break;}
   const fields=row.querySelectorAll('td,th,[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]');
   if(scan&&fields.length>60)scan.truncated=true;
   if(!fields.length||fields.length>60)continue;
   const values=[],ids=new Set();
   for(const cell of fields){
    if(cell.colSpan>1||cell.rowSpan>1||cell.closest('tr,[role=row]')!==row){values.length=0;break;}
    const safe=safeCell(cell);
    const header=rows[0]?.[values.length]?.replace(/\s+/g,'');
    if(!custom&&safe&&/^(?:天猫)?(?:产品|商品|宝贝|竞品)(?:名称|标题|信息|名|链接|详情)?$/.test(header)){
     collectItems(cell,ids);
    }
    if(safe&&external&&/^(?:(?:昨日|今日)?(?:商品卡|直播|视频)?销量|关联达人|关联视频)$/.test(
      header?.replace(/^[\ue000-\uf8ff▲▼△▽⇅↕↑↓]+|[\ue000-\uf8ff▲▼△▽⇅↕↑↓]+$/gu,'').replace(/[（(](?:件|人|次)[）)]$/,'')))
     values.push(externalCount(cell));
    else values.push(safe?text(cell,!rows.length):'');
   }
   if(values.length){
    const given=rows[0]?.findIndex(h=>/^(?:天猫)?(?:商品|宝贝)(?:编号|ID)$/i.test(h.trim()));
    const [id]=ids;
    products.push(ids.size===1&&(!values[given]||values[given].trim()===id)?id:'');
    rows.push(values);
   }
   if(!scan&&rows.length>=61)break;
  }
  const header=rows[0]?.map(name=>name.replace(/\s+/g,''));
  if(!header)return [];
  if(dmp){dmpPane(table,header);appendProductFields(rows,header);}
  if(estimate&&!header.includes('数据口径')&&header.some(h=>/销量$/.test(h)))
   rows.forEach((row,i)=>row.push(i?'蝉妈妈预估':'数据口径'));
  if(products.some(Boolean)&&!header.some(h=>/^天猫(?:商品|宝贝)(?:编号|ID)$/i.test(h)))
   rows.forEach((row,i)=>row.push(i?products[i]:'天猫商品ID'));
  return rows;
 }
 let clicked=false;
 const previous=new Set();
 // A redraw can replace the DOM node or change unrelated cells while
 // retaining the old business rows. Compare only the permitted projection.
 const signature=rows=>JSON.stringify(project([rows],null,false,false));
 function select(target){
  // Several dashboards mark the next tab active while they still display
  // the old rows. Never attach a new board name to those stale cells.
  if(view.board){
   for(const t of document.querySelectorAll('table,[role=table],[role=grid]')){
    if(visible(t))previous.add(signature(readTable(t)));
    if(previous.size>=20)break;
   }
  }
  clicked=true;
  target.click();
 }
 const wait=()=>new Promise(resolve=>setTimeout(resolve,250));
 for(let pass=0;pass<15;pass++){
  const issue=guard?.();
  if(issue)return {condition:issue};
  const url=canonical(entry,location.href);
  if(!url)return {changed:true};
  let root=document,tab='';
  if(view){
   const tabs=[...document.querySelectorAll('[role="tablist"] [role="tab"][aria-controls]')].filter(visible);
   const title=view.tabs.find(name=>tabs.some(t=>label(t)===name));
   if(title){
    const matches=tabs.filter(t=>label(t)===title);
    if(matches.length!==1)return {tables:[],url};
    const target=matches[0],id=target.getAttribute('aria-controls');
    if(!/^[\w.:_-]{1,140}$/.test(id))return {tables:[],url};
    if(target.getAttribute('aria-selected')!=='true'){
     if(!scroll&&!clicked&&target.getAttribute('aria-selected')==='false'&&target.matches('div,li,span,button')&&
       !target.closest('a,form,[disabled],[aria-disabled=true],[onclick],[contenteditable]')&&
       !target.querySelector('a,input,textarea,select,button')&&!target.hasAttribute('form')){
      select(target);
     }
     await wait();continue;
    }
    root=document.getElementById(id);
    if(!visible(root)||root.getAttribute('role')!=='tabpanel'||root.getAttribute('aria-busy')==='true'){
     await wait();continue;
    }
    tab=title;
   }else if(view.board&&board){
    const choice=board(view.tabs,visible,label);
    if(choice?.condition)return {condition:choice.condition};
    if(choice?.selected&&choice.root){
     root=choice.root;tab=choice.title;
    }else if(choice||clicked){
     if(choice?.target&&!scroll&&!clicked)select(choice.target);
     await wait();continue;
    }
   }else if(clicked){
    await wait();continue;
   }else if(view.routes?.length){
    const links=[...document.querySelectorAll('a[href]')].filter(a=>visible(a)&&
     !a.closest('table,[role=grid],[role=table],form,[download],[aria-disabled=true]'));
    const next=view.routes.findIndex(route=>links.some(a=>route.labels.includes(label(a))&&canonical(route.url,a.href)===route.url));
    if(next!==-1)return {url,next};
   }
  }
  const raw=[];
  for(const table of root.querySelectorAll('table,[role=table],[role=grid]')){
   if(!visible(table))continue;
   if(scan&&!scan.inView(table)){
    if(dmp&&scan.dmpAnchor){
     const first=headerSource(table).querySelector('tr,[role=row]');
     if(first&&visible(first))dmpPane(table,[...first.querySelectorAll('th,[role=columnheader]')].filter(safeCell).map(c=>text(c,true)));
    }
    continue;
   }
   if(table.closest('[aria-busy=true],.ant-spin-blur')||table.querySelector('tbody[aria-busy=true]')){
    if(scan)scan.pending=true;
    continue;
   }
   if(scan&&raw.length===20){scan.truncated=true;break;}
   const rows=readTable(table);
   if(scan&&rows.length<2&&!table.matches('.ant-table-header table,.next-table-header table,.el-table__header-wrapper table'))scan.tableShell=true;
   if(!rows.length||previous.size&&previous.has(signature(rows)))continue;
   if(tab&&view?.board&&!rows[0].some(h=>/^(?:来源)?榜单(?:名称|类型)?$/.test(h.replace(/\s+/g,''))))
    rows.forEach((row,i)=>row.push(i?tab:'榜单'));
   raw.push(rows);
   if(scan)scan.elements.push(table);
   if(!scan&&raw.length===20)break;
  }
  if(dmp&&scan?.ranking==='dmp'&&!view&&!scan.pending&&raw.length<20&&
     (scan.dmpAnchor?.isConnected||/^#!?\/compete\/market-rank(?:[/?]|$)/.test(location.hash))&&
     !raw.some(rows=>rows.length>1&&rows[0]?.some(s=>/^(?:宝贝|商品)(?:名称|信息|标题)?$|^成交件数$/.test(s.trim())))){
   const grid=dmpRanking(root);
   if(grid){
    scan.elements.push(grid.node);
    raw.push(grid.rows);
   }
  }
  let tables=project(raw,view,allowListings,custom,scan);
  if(scan?.offset&&!tables.length){
   // A virtual grid can redraw between two samples. A vanished cursor
   // must not be mistaken for the end of a report.
   scan.offset=0;
   scan.truncated=true;
   tables=project(raw,view,allowListings,custom,scan);
  }
  // Allow delayed navigation controls to appear before using an already
  // populated landing page. Do not attribute a fallback to the desired tab.
  if(observeOnly||tables.length&&(tab||!view||pass>=3)||pass===14)return {tables,url,tab};
  await wait();
 }
 return {tables:[],url:canonical(entry,location.href)};
}

// Invoked inside the extension's isolated world in the approved document.
// The worker binds the exact entry to a workspace grant. Here we also check
// the provider and live location before every interaction and after any wait.
export async function inspectReportPage(site,entry,selector,scroll,cancelled){
 try{
  if(window!==window.top||!Object.hasOwn(reportEntries,site)||!reportSelectors.includes(selector)||
     scroll!=null&&!['up','down'].includes(scroll))return {condition:'changed'};
  const target=new URL(entry);
  if(target.protocol!=='https:'||target.username||target.password||target.port||target.href!==entry||
     /[?&=]/.test(entry)||target.hash&&!/^#!?\//.test(target.hash))return {condition:'changed'};
  validatePreset({site,endpoint:entry,loginUrl:entry});
  function guard(){
   if(cancelled?.()||location.origin!==target.origin)return 'changed';
   const state=dashboardState(site);
   if(state==='login'||state==='account')return 'login';
   if(state==='dmpPortal')return reportPopup()?'popup':'portal';
   if(!reportUrl(entry,location.href))return 'changed';
   if(state==='ready')return reportPopup()?'popup':'';
   return ['region','permission','loading'].includes(state)?state:'unavailable';
  }
  const initial=guard();
  if(initial)return {condition:initial};
  let view=reportView(site,selector);
  const route=view?.routes?.findIndex(row=>row.url===entry)??-1;
  if(entry!==reportEntries[site]&&route<0)view=undefined;
  if(view?.routes){
   // SYCM's list is ordered most specific first. A matched menu can
   // only advance towards an earlier entry, never loop or widen access.
   if(scroll)view.routes=[];
   else if(route>=0)view.routes=view.routes.slice(0,route);
  }
  if(scroll){
   window.scrollBy({top:scroll==='down'?650:-650,behavior:'instant'});
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  const page=await readReport(entry,reportTables,reportUrl,view,site==='bi',false,{guard,scroll,board:dmpBoard});
  const condition=page.condition||guard();
  if(condition)return {condition};
  if(page.changed||!page.url||page.url!==reportUrl(entry,location.href))return {condition:'changed'};
  if(page.next!==undefined)return {condition:'next',index:page.next};
  if(!page.tables?.length)return {condition:'empty'};
  return {condition:'ok',url:page.url,tables:page.tables,section:page.tab||''};
 }catch{return {condition:'unavailable'};}
}
