import {parentOf,productSample,projectMarketRows} from './report-market.js';

// These are preferences for an assigned product question, never a list of
// mandatory sites. Only current, reader-approved handles can advance a step.
const normalize=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').replace(/NEW$/i,'');
const selected=(page)=>new Set((page.section||[]).map(normalize));
const hasProduct=page=>page.tables.some(([header])=>header.some(h=>/^(?:商品|宝贝|产品)(?:名称|标题|名|信息)?$/.test(normalize(h))));
const suppressed=page=>projectMarketRows(page,[]);
const priceLabel='价格带·';
function interval(label){
 const match=normalize(label).replace(/[¥￥元块]/g,'').match(/(\d+(?:\.\d+)?)(?:[-至到~–—](\d+(?:\.\d+)?)|(以上|以下))/);
 if(!match)return;
 const lo=match[3]==='以下'?0:Number(match[1]);
 const hi=match[3]==='以上'?Infinity:Number(match[2]||match[1]);
 if(hi>lo)return [lo,hi];
}
function bands(values,requested){
 const [min,max]=requested;
 const candidates=[...values].filter(v=>v.startsWith(priceLabel)).map(label=>({label,range:interval(label)}))
  .filter(({range:r})=>r&&r[0]<max&&r[1]>min);
 const covering=candidates.filter(({range:[lo,hi]})=>lo<=min&&hi>=max)
  .sort((a,b)=>(a.range[1]-a.range[0])-(b.range[1]-b.range[0]));
 if(covering.length)return [covering[0]];
 // A custom range may span two native buckets. Inspect the intersecting
 // presets and retain the actual boundaries, even when coverage is partial.
 return candidates.sort((a,b)=>a.range[0]-b.range[0]);
}

export function createSelectionGuide(site,process,mission,goal=''){
 if(process?.channelGuide!=='muyaju'||!['sycm','bi','chanmama'].includes(site))return;
 if(['shop','keyword'].includes(mission?.subject))return;
 const question=mission?.question||goal;
 if(site==='sycm'&&(/搜索排行|搜索词排行|关键词排行/.test(goal)&&!/交易(?:增速|总量)|市场排[名行]/.test(goal)||
    /搜索词|搜索需求|关键词/.test(question)&&!/商品|成交|交易/.test(question)))return;
 const category=normalize(process.category),target=interval(process.priceBand);
 const order=/交易增速/.test(goal)?'交易增速':/交易总量/.test(goal)?'交易总量':
  /交易增速|起量|增长较快|增速排行/.test(question)?'交易增速':'交易总量';
 const attempted=new Set(),seenBands=new Set();
 let gap='',note='';
 function inspect(page){
  gap=note='';
  if(page.blocked)return;
  const current=selected(page);
  const controls=page.controls.filter(c=>c.actions.includes('click'));
  const options=new Set(controls.map(c=>normalize(c.label)));
  const available=new Set([...current,...options]);
  function choose(test,{retain=false,phase=''}={}){
   const choices=controls.filter(c=>test(normalize(c.label)));
   if(choices.length!==1)return;
   const {label,ref}=choices[0],key=phase+normalize(label);
   if(attempted.has(key))return;
   attempted.add(key);
   if(!retain)suppressed(page);
   return {action:'click',label,ref};
  }
  const pick=(...names)=>choose(s=>names.includes(s));
  function reject(message){
   suppressed(page);
   gap=message;
  }
  if(site==='bi'){
   const shops=/^监控店铺\((\d+)\)$/,items=/^近期上新商品\((\d+)\)$/;
   const first=re=>[...options].filter(s=>re.test(s)).sort((a,b)=>Number(a.match(re)[1])-Number(b.match(re)[1]))[0];
   const selectedShop=[...current].some(s=>shops.test(s));
   const shop=first(shops),item=first(items);
   if(shop&&!selectedShop&&!hasProduct(page)){
    const action=pick(shop);
    if(action)return action;
   }
   if(!shop&&!item&&!page.tables.length&&!current.has('上新监控')){
    const action=pick('上新监控','竞店上新监控','竞店上新');
    if(action)return action;
   }
   const hasSales=page.tables.some(([header,...rows])=>header.some((h,i)=>
    /^(?:已售|销量|已售件数|销售件数)$/.test(normalize(h))&&rows.some(row=>/\d/.test(row[i]))));
   if(item&&!hasSales){
    const action=choose(s=>s===item,{retain:hasProduct(page)});
    if(action)return action;
   }
   if(!hasSales&&(current.has('上新商品需跨站')||current.has('商品详情链接未明'))){
    note='上新商品详情需跨站或地址未核实，未打开外链。本站未显示已售，店铺上新数不能当作销量。';
    if(!page.tables.length)gap=note;
   }
   return;
  }
  if(site==='chanmama'){
   const leaf=s=>/^(?:卫浴五金|五金卫浴)$/.test(s);
   if([...current].some(leaf)){
    if(current.has('多类目'))note='页面同时选中多个类目，仅引用可核对的目标商品，不能推断卫浴五金类目整体销量。';
    return;
   }
   const group=s=>/^(?:家具建材|家居建材|厨房卫浴)$/.test(s);
   const action=choose(leaf)||(!current.has('厨房卫浴')&&pick('厨房卫浴'))||
    (![...current].some(group)&&pick('家具建材','家居建材'))||
    (![...available].some(s=>leaf(s)||group(s))&&!current.has('商品榜')&&!current.has('商品榜单')&&(pick('商品榜','商品榜单')||(!current.has('商品')&&pick('商品'))));
   if(action)return action;
   if([...available].some(s=>leaf(s)||group(s))||page.tables.length)
    reject('未确认蝉妈妈卫浴五金筛选已生效，未采用其他类目的预估销量。');
   return;
  }

  delete page.marketSample;
  const active=[...current].find(s=>s.startsWith('分析类目·'))?.split('·')[1]?.split('/').at(-1);
  const hasPicker=[...options].some(s=>s.startsWith('类目·')||s==='分析类目');
  const ranked=[...current].some(s=>/^市场排[行名]$/.test(s))||[...available].some(s=>/^交易(?:总量|增速)$/.test(s));
  if(!ranked){
   const action=pick('市场排行','市场排名')||(!hasProduct(page)&&!current.has('市场')&&pick('市场'));
   if(action)return action;
  }
  if(category&&active!==category&&(hasPicker||active)){
   const parent=s=>s===category||parentOf(s,category);
   // Select a visible ancestor only to reach a matching branch. A broad
   // report may contribute named items, never a whole-category result.
   const labels=[...options].filter(s=>s.startsWith('类目·'));
   const name=s=>s.slice('类目·'.length).split('/').at(-1);
   const priority=s=>s===category?4:category.endsWith(s)?3:parent(s)?2:
    /卫浴|花洒|龙头|地漏|浴室|马桶/.test(category)&&/^(?:家装主材|家居建材|家具建材|厨房卫浴)$/.test(s)?1:0;
   const matching=labels.filter(s=>priority(name(s))).sort((a,b)=>priority(name(b))-priority(name(a))||name(b).length-name(a).length);
   const candidate=matching.find(s=>name(s)!==active&&!attempted.has(s)&&(!parent(active)||priority(name(s))>priority(active)));
   const action=candidate?pick(candidate):!labels.length&&pick('分析类目');
   if(action)return action;
   if(page.scroll?.filter==='category'){
    const direction=page.scroll.down?'down':page.scroll.up?'up':'';
    const key=JSON.stringify([direction,labels]);
    if(direction&&!attempted.has(key)){
     attempted.add(key);
     suppressed(page);
     return {action:'scroll',value:direction,label:direction==='down'?'向下滚动':'向上滚动'};
    }
   }
   if(!parent(active)){
    reject('尚未切换到目标类目，未采用当前类目的市场排行。');
    return;
   }
   // Do not quote the old grid behind a category picker. Once the
   // closest parent is exhausted, close it once before inspecting rows.
   if(labels.length||page.scroll?.filter==='category'){
    const close=choose(s=>s==='分析类目',{phase:'close:'});
    if(close)return close;
    return reject('类目菜单仍在展开，未引用遮挡的商品数据。');
   }
   if(page.tables.length)projectMarketRows(page,productSample(page,category,active));
   note='仅核实了上级类目，按商品名判断关联性，不代表目标细分类目整体。';
  }
  if(!current.has('商品')&&options.has('商品')&&ranked){
   const action=pick('商品');
   if(action)return action;
   if(!hasProduct(page))return reject('未确认市场排行已切换到商品。');
  }
  const metric=[...current].find(s=>/^交易(?:总量|增速)$/.test(s));
  if(metric!==order&&options.has(order)){
   const action=pick(order);
   if(action)return action;
   return reject('未确认市场排行已按'+order+'筛选。');
  }
  if(!metric&&[...available].some(s=>/^交易(?:总量|增速)$/.test(s))){
   const action=pick('交易总量')||pick('交易增速');
   if(action)return action;
   return reject('未确认商品交易榜单，未将流量等其他榜单作为交易依据。');
  }
  if(!target)return;
  if(![...available].some(s=>s.startsWith(priceLabel))){
   if(hasProduct(page)&&!page.tables.some(([header])=>header.some(h=>/^(?:商品)?(?:价格|售价|单价|价格带|价格区间)$/.test(h))))
    note+='未见价格带筛选或单品售价，无法确认目标价位。';
   return;
  }
  const choices=bands(available,target);
  const selectedBand=choices.find(({label})=>current.has(label));
  if(selectedBand){
   if(hasProduct(page))seenBands.add(selectedBand.label);
   if(selectedBand.range.some((value,i)=>value!==target[i]))
    note+='所选平台价带与目标价带仅部分匹配，按行核对售价，未核实目标价带整体成交。';
  }
  if(!selectedBand||seenBands.has(selectedBand.label)){
   const next=choices.find(({label})=>!current.has(label)&&!seenBands.has(label)&&!attempted.has(label));
   if(next){
    const action=choose(s=>s===next.label,{retain:!!selectedBand});
    if(action)return action;
   }
  }
  if(!selectedBand){
   if(!choices.length&&current.has('价格带·不限')){
    note+='平台未提供相交预设，按行核对可见商品售价，缺价仅作线索。';
    return;
   }
   return reject('未确认目标价格带或重叠区间，未引用当前价格榜。');
  }
 }
 return {inspect,gap:()=>gap,note:()=>note};
}


// Check cited rows only. A title, the planner's question or numbers on
// adjacent cards cannot supply a missing measurement.
export function selectionScopeNote(site,used,mission){
 const notes=new Set();
 for(const [page,refs] of used){
  if(page.selectionNote)notes.add(page.selectionNote);
  if(['keyword','shop'].includes(mission?.subject))continue;
  for(const {table,row} of refs){
   const rows=page.tables[table-1];
   const get=re=>rows[row][rows[0].findIndex(h=>re.test(normalize(h)))]||'';
   const numeric=re=>/\d/.test(get(re));
   if(site==='bi'&&!numeric(/^(?:已售|已售件数|销量|销售件数)$/)&&!page.selectionNote)
    notes.add('未核实该商品的已售数，上新数量不能当作销量。');
   if(site==='dmp'&&/热销新品/.test(get(/^(?:来源)?榜单(?:类型|名称)?$/)||page.title)){
    const age=numeric(/^(?:已)?上(?:架|新)(?:天数|时长|日期|时间)(?:\(天\))?$/);
    const sold=numeric(/^(?:近\d+[日天])?(?:成交件数|成交量|支付件数|销量|销售件数|成交人数|支付买家数|交易金额|成交金额)(?:\([件人元]\))?$/);
    if(!age||!sold)notes.add('热销新品缺少同一商品的上架时间或成交依据，仅作候选。');
    else if(!numeric(/^(?:统计窗口|统计周期|日期|统计日期|时间窗口|近\d+[日天].+)$/)&&!page.market?.period)
     notes.add('未确认成交统计周期，上架天数不能用作成交天数推算日销。');
   }
   if(site==='chanmama')notes.add('蝉妈妈销量为站外预估，仅作方向线索，不能认定为站内成交。');
  }
 }
 return [...notes].join('');
}
