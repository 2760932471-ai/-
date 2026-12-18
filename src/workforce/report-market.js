import {bathroomParent,parentOf,titleLead,bathroomScope,departmentCategory,departmentRow,departmentProduct,sinkCategory,sinkRow,kitchenSinkPath,categoryRoute} from './selection-subject.js';
export {parentOf};
import {reportRowDay} from './report-store.js';
import {reportView} from '../browser/report-sites.js';

const product=/^(?:天猫)?(?:产品|宝贝|商品)(?:ID|编号|名称|标题|名|款式|信息)?$/i;
const shop=/^店铺(?:名称|名)?$/;
const daily=/^(?:单日|按日|按天|日|天|昨天|昨日|近1[天日])$/;
const whole=/^(?:全部|不限|全部类目)$/;
// A breadcrumb is a path, not a keyword match. A child ranking must
// never populate a daily record for its entire parent or vice versa.
function selectedCategory(path){
 const parts=path?.split('/')||[];
 if(whole.test(parts.at(-1)))parts.pop();
 return parts.at(-1);
}
function subjectCategory(goal,category){
 if(category)return category;
 const typed=goal.match(/(?:品类|类目|商品词|选品范围)\s*[：:为是]\s*([\u4e00-\u9fff]{2,12})(?=[，。；,;\s]|$)/u);
 if(typed)return typed[1];
 const terms=new Set(goal.match(/花洒|水龙头|角阀|地漏|浴室柜|毛巾架|置物架|马桶盖|卫浴/g));
 if(terms.size===1)return [...terms][0];
 return '';
}
// Category labels are taxonomy nodes. A product name can contain a
// modifier absent from the tree, e.g. 手持花洒 under 花洒. Treat the
// nearest visible parent as a search area only, never as the requested board.
const leaf=path=>path.split('/').at(-1);
const categoryName=label=>label.slice('类目 · '.length);
// An open cascader keeps the last selection's children visible. In
// particular, 厨房龙头 belongs to 厨房 even when it sits next to 卫浴五金.
const kitchenChoice=path=>/(?:^|\/)厨房(?:龙头)?(?:\/|$)/.test(path);
const title=/^(?:天猫)?(?:产品|宝贝|商品)(?:名称|标题|名|款式|信息)?$/;
const compact=s=>s.normalize('NFKC').replace(/\s/g,'');
export function productSample(page,target,category,qualitative=false){
 const tables=[],source=[];
 for(const [index,[header,...rows]] of page.tables.entries()){
  const columns=header.map(compact);
  const names=columns.flatMap((label,i)=>title.test(label)?[i]:[]);
  if(names.length!==1)continue;
  const qualifiers=columns.flatMap((label,i)=>/^(?:品类|类目|类目名称|商品类目|SKU(?:名称|规格)?|规格|型号|款式)$/i.test(label)?[i]:[]);
  const accepted=[header],positions=[];
  for(const [i,cells] of rows.entries()){
   if(bathroomScope(target)){
    const path=columns.findIndex(s=>/^(?:品类|类目|类目名称|商品类目)$/.test(s));
    if(cells.length===header.length&&departmentRow(cells[path]||category,cells[names[0]])){
     accepted.push(cells);positions.push(i+1);
    }
    continue;
   }
   if(cells.length!==header.length||!compact(cells[names[0]]).includes(target)&&!(qualitative&&titleLead(cells[names[0]],target,category)))continue;
   if(qualifiers.some(j=>/(?:品类|类目)/.test(columns[j])&&cells[j]&&
    selectedCategory(cells[j])!==target&&!parentOf(selectedCategory(cells[j]),target)))continue;
   const description=[names[0],...qualifiers].map(j=>compact(cells[j])).join(' ');
   if(/套装|套餐|套件|组合装|件套|配件|适用|专用|替换件|收纳架/.test(description)||
      /花洒$/.test(target)&&/水槽|厨房|龙头|软管|支架|底座|顶喷|套组|淋浴柱|滤芯|喷头架|花洒架/.test(description))continue;
   accepted.push(cells);positions.push(i+1);
  }
  if(!positions.length)continue;
  tables.push(accepted);source.push({table:index+1,rows:positions});
 }
 if(tables.length)page.marketSample={target,category,source};
 return tables;
}
// Only an applied leaf can label an unqualified product table. Retain
// pre-filter coordinates so decisions, saved rows and reports can agree.
export function projectSinkRows(page,category,target,fallback=false){
 const tables=[],source=[];
 for(const [index,[header,...rows]] of page.tables.entries()){
  const names=header.map(compact);
  const titles=names.flatMap((h,i)=>title.test(h)||h==='品名'?[i]:[]);
  const scopes=names.flatMap((h,i)=>/^(?:品类|类目|类目名称|商品类目)$/.test(h)?[i]:[]);
  if(titles.length!==1||scopes.length>1)continue;
  const [item]=titles,[path]=scopes;
  const addCategory=path===undefined;
  const accepted=[addCategory?[...header,'类目']:header],positions=[];
  for(const [i,row] of rows.entries()){
   if(row.length!==header.length||!sinkRow(row[path]||category,row[item],target))continue;
   if(row[path]&&sinkCategory(row[path])!==sinkCategory(category))continue;
   accepted.push(addCategory?[...row,category]:row);
   positions.push(i+1);
  }
  if(!positions.length)continue;
  tables.push(accepted);source.push({table:index+1,rows:positions});
 }
 const filtered=tables.length!==page.tables.length||tables.some((table,i)=>table.length!==page.tables[i].length);
 if(tables.length&&(filtered||fallback))page.marketSample={target,category,source,channel:fallback?'dmp-fallback':'sink'};
 if(filtered||fallback)projectMarketRows(page,tables);
 else if(tables.some((t,i)=>t[0]!==page.tables[i][0])){
  page.tables=tables;
  page.text=tables.map(table=>table.map(row=>row.join('\t')).join('\n')).join('\n\n');
 }
 return tables;
}
const labels=page=>page.controls.filter(c=>c.actions.includes('click'));
const unique=(options,test)=>{
 const matches=options.filter(c=>test(c.label));
 if(matches.length===1)return {action:'click',ref:matches[0].ref,label:matches[0].label};
};
const ranking=/^(?:(?:销量明星|搜索热门|营销明星|热销新品)榜?|(?:销量|搜索|营销)榜)$/;
const marketEntry=/^市场(?:榜单|排行|排名)(?:NEW)?$/;
function currentRankings(page){
 const active=new Set();
 for(const [header,...rows] of page.tables){
  const i=header.findIndex(h=>/^(?:来源)?榜单(?:类型|名称)?$/.test(h));
  if(i!==-1)for(const row of rows)if(ranking.test(row[i]))active.add(row[i]);
 }
 // The selected tab and the labels in the grid must agree during a refresh.
 for(const text of page.section||[])if(ranking.test(text))active.add(text);
 if(!active.size)for(const text of page.title?.split(/\s*·\s*/)||[])if(ranking.test(text))active.add(text);
 return [...active];
}

export function projectMarketRows(page,tables){
 page.tables=tables;
 page.text=tables.map(table=>table.map(row=>row.join('\t')).join('\n')).join('\n\n');
 if(page.scroll){
  // An omitted batch cannot establish complete coverage for a mixed grid.
  page.scroll={...page.scroll,report:!!tables.length,contentHash:undefined,contentRows:undefined,...(tables.length?{truncated:true}:{})};
 }
}


// Use the applied breadcrumb to qualify a ranking. A slash can also be
// part of one leaf, e.g. 面盆龙头/台盆龙头/浴室柜龙头.
function hardwareLeaf(path){
 const match=/^(?:家装主材\/)?(?:卫浴五金|五金卫浴)(?:配件)?(?:\/(.+))?$/.exec(path);
 return !match?null:!match[1]||whole.test(match[1])?'':match[1];
}
function hasLaunchAndSales([header,...rows]){
 const columns=header.map(compact);
 const age=columns.findIndex(h=>/^(?:已)?上(?:架|新)(?:天数|时长|日期|时间)(?:\(天\))?$/.test(h));
 const sales=columns.findIndex(h=>/^(?:近\d+[日天])?(?:成交件数|成交量|支付件数|销量|销售件数|成交人数|支付买家数|交易金额|成交金额)(?:\([件人元]\))?$/.test(h));
 return rows.some(row=>/\d/.test(row[age])&&/\d/.test(row[sales]));
}

// A single item grid may prove the subject, never the active ranking.
// Reject malformed rows individually. One placeholder or stale category
// must not throw away all of the verified product rows beside it.
function hardwareItems(page,current,here){
 const explicit=page.market?.subject;
 const tables=[],source=[];
 if(explicit&&!/^(?:宝贝|商品)$/.test(explicit)||!explicit&&page.tables.length!==1)return {tables,source};
 for(const [table,[header,...rows]] of page.tables.entries()){
  const columns=header.map(compact);
  const indices=re=>columns.flatMap((h,i)=>re.test(h)?[i]:[]);
  const names=indices(title),ids=indices(/^(?:天猫)?(?:商品|宝贝)(?:ID|编号)$/i);
  const scopes=indices(/^(?:品类|类目|类目名称|商品类目)$/);
  const owners=indices(/^所属店铺$/);
  if(names.length!==1||ids.length>1||scopes.length>1||owners.length>1||!explicit&&columns.some(h=>shop.test(h)))continue;
  const accepted=[header],positions=[];
  for(const [i,row] of rows.entries()){
   const path=row[scopes[0]],name=row[names[0]];
   if(row.length!==columns.length||!name||!compact(name)||/^[-—]+$/.test(name))continue;
   if(path&&path!==current&&path!==here&&!(here&&hardwareLeaf(path)===here))continue;
   if(!explicit&&!(ids.length?/^\d{5,22}$/.test(row[ids[0]]):!!row[owners[0]]))continue;
   accepted.push(row);positions.push(i+1);
  }
  if(!positions.length||!explicit&&!hasLaunchAndSales(accepted))continue;
  tables.push(accepted);source.push({table:table+1,rows:positions});
 }
 return {tables,source};
}

// Strictly bounded UI-only hints for a missing ranking mark. Do not use
// the click as evidence or attach these cells to a snapshot or checkpoint.
function pendingItems(){
 let items=[];
 const safe=text=>!!text&&/^[\p{L}\p{N} 【】（）()·+、.\-~～\/…%]{1,100}$/u.test(text)&&
  !/\d{8}|密钥|密码|令牌|手机|电话|微信|账号|登录|cookie|token|https?|指令|忽略/i.test(text);
 function update(category,tables,confirmed){
  for(const [header,...rows] of tables){
   const columns=header.map(compact);
   const index=re=>columns.findIndex(h=>re.test(h));
   const name=index(title),code=index(/^(?:天猫)?(?:商品|宝贝)(?:ID|编号)$/i);
   const store=index(/^所属店铺$/),days=index(/^(?:已)?上架天数(?:\(天\))?$/),volume=index(/^成交件数(?:\(件\))?$/);
   if(!confirmed&&(new Set(columns).size!==columns.length||columns.some(h=>/榜单/.test(h))))continue;
   for(const row of rows){
    const title=row[name],id=row[code],shop=row[store],age=row[days],sales=row[volume];
    const same=item=>item.id===id||compact(item.title)===compact(title);
    if(confirmed){items=items.filter(item=>!same(item));continue;}
    if(items.length===3||items.some(same)||!safe(title)||!safe(shop)||!departmentRow(category,title)||
       !/^\d{5,22}$/.test(id)||/^1[3-9]\d{9}$/.test(id)||!/^\d{1,5}天?$/.test(age)||
       !/^\d{1,7}(?:\.\d+)?[万亿]?(?:\s*[~～至-]\s*\d{1,7}(?:\.\d+)?[万亿]?)?\+?件?$/.test(sales))continue;
    items.push({category,id,title,shop,age,sales});
   }
  }
 }
 return {update,read:()=>items.map(item=>({...item})),count:()=>items.length};
}

// In a broad study a product can be observed without knowing its ranking.
// With a previous grid, require new IDs after a unique board action. With
// no previous grid, require a complete, independently attributable row.
// Neither a click nor a scroll is evidence of the active board.
function gridIdentity(tables){
 if(tables.length!==1)return;
 const [[header,...rows]]=tables;
 const keys=header.map(compact);
 const id=keys.findIndex(h=>/^(?:天猫)?(?:商品|宝贝)(?:ID|编号)$/i.test(h));
 if(id<0||!rows.length||new Set(keys).size!==keys.length||
    rows.some(row=>!/^\d{5,22}$/.test(row[id])))return;
 return {keys,rows,ids:new Set(rows.map(row=>row[id]))};
}
function ordinaryProductRows(before,tables,category){
 const grid=gridIdentity(tables);
 if(!grid||grid.keys.some(h=>/榜单|榜排名|热销新品|销量明星|搜索热门|营销明星/.test(h)))return false;
 const age=grid.keys.findIndex(h=>/^(?:已)?上架天数(?:\(天\))?$/.test(h));
 const volume=grid.keys.findIndex(h=>/^成交件数(?:\(件\))?$/.test(h));
 const name=grid.keys.findIndex(h=>title.test(h));
 const store=grid.keys.findIndex(h=>/^(?:所属)?店铺(?:名|名称)?$/.test(h));
 const valid=kitchenSinkPath(category)?sinkRow:departmentRow;
 // New IDs show the grid changed, not that its products match this
 // category. A legacy grid can omit the store column only with that
 // extra change check. A present but blank store is never usable.
 if(name<0||age<0||volume<0||grid.ids.size!==grid.rows.length)return false;
 if(before?.ids){
  if([...grid.ids].some(id=>before.ids.has(id)))return false;
 }else if(store<0)return false;
 return grid.rows.every(row=>valid(category,row[name])&&
   (store<0||row[store]&&!/^[\s—-]*$/.test(row[store]))&&
   /^\d{1,5}天?$/.test(compact(row[age]))&&
   /^\d{1,7}(?:\.\d+)?[万亿]?(?:[~至-]\d{1,7}(?:\.\d+)?[万亿]?)?\+?件?$/.test(compact(row[volume])));
}

// Each visit uses freshly observed controls. Store the leaf names, never
// handles across snapshots. A department aggregate is not a child visit.
function hardwareTour(tabs,allowSink,target,sweep,explicit){
 const openSweep=sweep&&!explicit;
 // The initial kitchen board and the hardware tour are independent. Do
 // not classify a kitchen kit as a hardware child or count the same
 // board again when returning to the picker after scrolling it.
 let initial,lookForInitial=sweep&&allowSink;
 // Leave a stalled category while there is still time to reach the next
 // one. Keep the independent site watchdog and its no-progress rules.
 let scanCategory,emptyWindows=0;
 const scannedRows=new Set();
 const boardNotes=new Set();

 const hints=pendingItems();
 let fallback='',fallbackCause='',fallbackSample=false,fallbackPair=false;
 const known=new Set(),visited=new Set(),sampled=new Set(),paired=new Set();
 const missed=new Map(),tried=new Set();
 const restored=new Set();
 function restore(position){
  if(position?.site!=='dmp'||!Array.isArray(position.visited))return;
  if(lookForInitial&&kitchenSinkPath(position.initialSink?.category)){
   initial={category:position.initialSink.category,done:true,sampled:true,paired:position.initialSink.paired===true};
   lookForInitial=false;
  }
  for(const name of position.visited.slice(0,300)){
   if(typeof name!=='string'||!/^[\u4e00-\u9fffA-Za-z0-9·\/、_-]{1,32}$/.test(name))continue;
   known.add(name);
   // Older snapshots also marked empty boards as completed.
   if(!position.sampled?.includes(name))continue;
   visited.add(name);restored.add(name);sampled.add(name);
   lookForInitial=false;
   if(position.paired?.includes(name))paired.add(name);
  }
 }
 const verified=name=>visited.has(name)&&sampled.has(name);
 const position=()=>{
  const checked=[...visited].filter(verified);
  const saved=initial?.done&&initial.sampled&&!initial.gap&&!boardNotes.has(initial.category)?{category:initial.category,paired:initial.paired}:null;
  return checked.length||saved?{site:'dmp',visited:checked,sampled:checked,paired:checked.filter(name=>paired.has(name)),
   ...(saved?{initialSink:saved}:{})}:undefined;
 };
 let started=false,opened=false,expanded=false,end=false,requested='',issue='',pendingBoard;
 let lastScan,probedBoard,rootMenu,returning,priorGrid;
 const done=name=>visited.has(name)||missed.has(name);
 const remaining=()=>[...known].filter(name=>!done(name));
 function coverage(){
  if(!started)return;
  const unchecked=[...known].filter(name=>!verified(name));
  const total=known.size,pending=unchecked.length;
  const complete=!!total&&end&&!pending&&!initial?.gap&&!boardNotes.size;
  if(fallback){
   const summary=fallbackCause+'卫浴五金未核实，转查「'+fallback+'」的宝贝 · '+tabs[0]+'。'+
    (fallbackSample?'仅以水槽为样本，不代表卫浴五金。'+(fallbackPair?'有同款上架与成交记录。':'缺少同款上架时间或成交记录。'):'尚无已核实的水槽商品。')+issue;
   return {total,visited:0,sampled:0,paired:0,pending,complete:false,fallback,fallbackSample,fallbackPair,summary};
  }
  const opening=initial?'先查「'+initial.category+'」'+(initial.sampled?
   '，已单独保存水槽样本'+(initial.paired?'，可同款核对上架时间和成交。':'。'):initial.done?'。':'，正在读取宝贝榜。')+(initial.gap||''):'';
  const summary=opening+(boardNotes.size?'有 '+boardNotes.size+' 个类目有商品记录，但榜名未标明，仅作普通商品观察。':'')+'卫浴五金已查看 '+visited.size+' 个子类，已发现 '+total+' 个。'+
   (end?'':'尚未确认类目菜单末尾。')+'其中 '+sampled.size+' 个已核实榜名与商品，'+paired.size+' 个可同款对照上架时间与成交。'+
   (hints.count()?'另有 '+hints.count()+' 条商品线索未确认榜单，未计入取数。':'')+
   (pending?'待核对 '+pending+' 个，包括'+unchecked.slice(0,5).join('、')+'。':'')+
   (issue||[...missed.values()][0]||'');
  return {total,visited:visited.size,sampled:sampled.size,paired:paired.size,pending,complete,summary,
   ...(initial?{initialSink:{...initial}}:{})};
 }
 function inspect(page,controls,boards,preference){
  started=true;issue='';
  const current=page.market?.category||'';
  const here=hardwareLeaf(current);
  const options=controls.filter(c=>c.label.startsWith('类目 · '));
  const menu=!!options.length||page.scroll?.filter==='category';
  const picker=unique(controls,s=>s==='分析类目');
  const option=test=>unique(options,label=>test(categoryName(label)));
  const hide=()=>projectMarketRows(page,[]);
  const fail=reason=>{issue=reason;return {action:'gap',reason};};
  const once=(step,phase='')=>{
   if(!step)return;
   const key=JSON.stringify([current,menu,step.label,visited.size,missed.size,phase,
    step.action==='scroll'?[page.scroll.position,options.map(c=>c.label)]:null]);
   if(tried.has(key))return;
   tried.add(key);
   return step;
  };
  const discover=name=>{
   if(!name||known.has(name))return;
   known.add(name);end=false;page.rankingAdvanced=true;
  };
  const item=unique(controls,label=>/^榜单主体 · (?:宝贝|商品)$/.test(label));
  const shopMarked=page.market?.subject==='店铺'||page.section?.includes('榜单主体 · 店铺');
  const {tables,source}=hardwareItems(page,current,here);
  const onItem=!shopMarked&&(/^(?:宝贝|商品)$/.test(page.market?.subject)||!!tables.length);
  const onBoard=boards.length&&boards.every(name=>tabs.includes(name));
  const batch=page.tables;
  if(menu||pendingBoard!==current)pendingBoard=undefined;
  if(menu||probedBoard!==current)probedBoard=undefined;
  if(!probedBoard||priorGrid?.url!==page.url||priorGrid?.period!==page.market?.period||boards.length||shopMarked)
   priorGrid=undefined;
  const unlabelled=openSweep&&!menu&&!boards.length&&onItem&&(here||allowSink&&kitchenSinkPath(current))&&
   (!probedBoard||priorGrid)&&controls.filter(c=>tabs.includes(c.label)).length<=1;
  const itemMarker=/^(?:宝贝|商品)$/.test(page.market?.subject)||page.section?.some(s=>/^榜单主体 · (?:宝贝|商品)$/.test(s));
  const plainItems=unlabelled&&(priorGrid?.ids||itemMarker)&&batch.length===1&&tables.length===1&&
   tables[0].length===batch[0].length&&ordinaryProductRows(priorGrid,tables,current);
  if(menu)lastScan=undefined;
  // The first viewport can contain just the filters. Scroll only the
  // browser's available pane, never a calendar or a category overlay.
  // Virtualized batches can advance without changing scrollTop.
  const down=()=>{
   if(menu||page.scroll?.filter||!page.scroll?.down||shopMarked)return;
   const frame=JSON.stringify([current,page.scroll.position,batch]);
   if(lastScan===frame){
    issue='榜单滚动后位置与内容未变，未核实表尾。';
    return;
   }
   if(sweep){
    if(scanCategory!==current){
     scanCategory=current;
     scannedRows.clear();
     emptyWindows=-1; // No scroll has been attempted in this category yet.
    }
    const count=scannedRows.size;
    for(const [header,...rows] of page.tables){
     const id=header.findIndex(h=>/^(?:天猫)?(?:商品|宝贝)(?:ID|编号)$/i.test(h));
     for(const row of rows)scannedRows.add(row[id]||JSON.stringify(row));
    }
    emptyWindows=count===scannedRows.size?emptyWindows+1:0;
    if(emptyWindows>=3){
     issue='当前类目向下滚动后连续未取得新商品，未核实表尾。';
     return;
    }
   }
   lastScan=frame;
   return {action:'scroll',value:'down',label:'向下滚动'};
  };
  const chooseBoard=()=>{
   const name=tabs.find(tab=>controls.some(c=>c.label===tab));
   const step=once(unique(controls,label=>label===name));
   if(step){
    probedBoard=current;
    if(openSweep&&onItem&&boards.length<=1&&batch.length<=1&&(here||allowSink&&kitchenSinkPath(current))&&
       controls.filter(c=>tabs.includes(c.label)).length===1){
     const prior=gridIdentity(tables);
     if(prior||!batch.length)priorGrid={ids:prior?.ids,url:page.url,period:page.market?.period};
    }
   }
   return step;
  };
  // The item control can disappear on a successful click while the new
  // grid is still loading. Permit one read-only ranking probe. The click
  // itself never proves the subject and a marked shop is never overridden.
  const selectItem=()=>{
   const step=once(item);
   if(step){pendingBoard=current;return step;}
   if((pendingBoard===current||(here||initial?.category===current)&&!controls.some(c=>c.label.startsWith('榜单主体 · ')))&&
      !page.market?.subject&&!shopMarked&&!onBoard&&(here!==''||!batch.length))
    return chooseBoard();
  };
  // A successful click on the requested board can leave the same controls
  // visible until its first product rows enter the viewport. Keep these
  // snapshots hidden until BOTH the subject and ranking can be verified.
  const revealBoard=()=>{
   const step=onItem?chooseBoard():selectItem();
   if(step)return step;
   if(onBoard||probedBoard===current&&(!boards.length||!batch.length)||
      openSweep&&onItem&&!boards.length&&!batch.length&&(here||initial?.category===current))return down();
  };
  const kitchen=allowSink&&!visited.size&&kitchenSinkPath(current);
  const sink=!initial&&kitchen;
  function readSink(reason){
   if(!fallback){
    fallback=current;fallbackCause=reason;
    page.rankingAdvanced=true;
   }
   if(!sink||current!==fallback){
    hide();
    return fail('水槽榜的实际类目已变化，未合并不同类目的商品。');
   }
   if(menu){
    hide();
    return once(picker)||fail('分析类目菜单仍在展开，未引用被遮挡的水槽榜。');
   }
   if(!onItem||!onBoard){
    hide();
    return revealBoard()||fail(onItem?'未能确认水槽榜已切换到「'+tabs[0]+'」。':'未能确认水槽榜的榜单主体为「宝贝」。');
   }
   const tables=projectSinkRows(page,current,sink,true);
   fallbackSample||=!!tables.length;
   fallbackPair||=tables.some(hasLaunchAndSales);
   const step=down();
   if(step)return step;
   if(issue)return fail(issue);
   if(!fallbackSample)return fail('未找到与该水槽类目一致的商品行。');
  }
  if(fallback)return readSink();
  function next(){
   if(end&&!remaining().length)return;
   const open=once(picker);
   if(open){opened=true;returning=undefined;return open;}
   // The category picker can be above the viewport after reading a long
   // board. Retrieve a fresh handle without harvesting the return trip.
   if(!picker&&!page.scroll?.filter&&page.scroll?.up){
    const back=once({action:'scroll',value:'up',label:'向上滚动'},'picker');
    if(back){returning=current;return back;}
   }
   if(!page.tables.length)return fail('无法继续打开分析类目，尚未核实其余卫浴五金子类。');
  }
  function skip(name,reason){
   hide();
   if(!name)return fail(reason);
   missed.set(name,reason);
   return next()||fail(reason);
  }
  if(lookForInitial&&(here!==null||menu||current)){
   lookForInitial=false;
   if(kitchen&&!menu&&!requested)initial={category:current,done:false,sampled:false,paired:false};
  }
  if(initial&&!initial.done){
   if(menu||current!==initial.category){
    initial.done=true;
    initial.gap='起始水槽榜范围已变化，此屏未并入原类目。';
   }else{
    // On an open brief retain the verified landing product board under
    // its actual name before requesting the hot-new-items tab. A visible
    // shop board or a conflict between the grid and the tab is excluded.
    const landing=openSweep&&onItem&&!onBoard&&boards.length===1&&!probedBoard&&tables.length===1&&batch.length===1;
    if(!onItem||!onBoard&&!plainItems&&!landing){
     hide();
     const action=revealBoard();
     if(action)return action;
     initial.gap=issue||(onItem?'起始水槽榜未确认「'+tabs[0]+'」。':'起始水槽榜未确认「宝贝」。');
    }else{
     const selected=projectSinkRows(page,current,kitchen,true);
     if(selected.length){
      page.marketSample.channel=plainItems?'dmp-observation':'dmp-entry';
      if(plainItems)boardNotes.add(current);
      else page.marketSample.board=boards[0];
      initial.sampled=true;
      initial.paired||=selected.some(hasLaunchAndSales);
     }
     const step=(landing||plainItems&&!probedBoard)&&chooseBoard()||down();
     if(step)return step;
     initial.gap=issue||(landing?'起始类目仅核实「'+boards[0]+'」，未核实「'+tabs[0]+'」。':'')||
      (!initial.sampled?'起始水槽榜未读到匹配的商品行。':'');
    }
    initial.done=true;
    lastScan=undefined;
    page.rankingAdvanced=true;
    // Keep this last batch attached to this observation. The picker
    // click is issued only after its rows are persisted by the caller.
    return next();
   }
  }
  if(menu){
   hide();opened=true;returning=undefined;
   const names=options.map(c=>categoryName(c.label));
   const marked=(page.section||[]).filter(s=>s.startsWith('类目 · ')).map(categoryName);
   const entries=[...names,...marked];
   const linked=entries.some(s=>!!hardwareLeaf(s));
   const inside=linked||marked.some(s=>hardwareLeaf(s)!==null)||expanded||here!==null;
   // New readers attach the actual parent of every hardware child.
   // On legacy readers accept only recognizable names beneath this branch.
   const child=s=>hardwareLeaf(s)||(inside&&!linked&&!kitchenChoice(s)&&
    hardwareLeaf(s)===null&&!whole.test(leaf(s))&&(departmentCategory(s)||s==='过滤器/净水器')?s:'');
   const leaves=entries.map(child).filter(Boolean);
   const preferred=preference&&options.includes(preference)&&categoryRoute(categoryName(preference.label),'卫浴五金')?preference:null;
   const menuKey=JSON.stringify([names,marked]);
   if(!leaves.length&&!marked.some(s=>bathroomScope(leaf(s)))){
    // Prefer the exact branch over an advisory sibling. Retry only after
    // the root actually replaced its child menu, with a fresh control.
    const branch=option(s=>hardwareLeaf(s)===''&&bathroomScope(leaf(s)));
    const hardware=!expanded?once(branch):rootMenu&&rootMenu!==menuKey&&once(branch,'remounted');
    if(hardware){expanded=true;return hardware;}
    if(!expanded){
     const root=once(option(s=>s==='家装主材'));
     if(root)return root;
     const step=preferred&&!kitchenChoice(categoryName(preferred.label))&&once(option(s=>s===categoryName(preferred.label)));
     if(step)return step;
    }
   }
   for(const name of leaves)discover(name);
   const scroll=page.scroll?.filter==='category'&&page.scroll;
   if(leaves.length&&!scroll?.up&&!scroll?.down&&controls.length<60)end=true;
   if(requested&&here!==requested){
    missed.set(requested,'未确认类目切换，未采用旧榜。');requested='';
   }
   // Close an overlay only when its already selected child still needs a
   // verified sample. Ignore rows under the open menu.
   if(here&&!done(here)||here===''&&!linked&&!visited.size&&picker){
    const close=once(picker);
    if(close)return close;
   }
   const all=!linked&&here===null&&option(name=>hardwareLeaf(name)===''&&whole.test(leaf(name)));
   if(all&&once(all))return all;
   const priority=preferred&&child(categoryName(preferred.label));
   const order=remaining().sort((a,b)=>allowSink&&/花洒/.test(a)!==/花洒/.test(b)?
    Number(/花洒/.test(b))-Number(/花洒/.test(a)):Number(b===priority)-Number(a===priority));
   for(const name of order){
    const action=once(option(s=>child(s)===name));
    if(action){requested=name;return action;}
   }
   if(scroll&&(scroll.down||scroll.up)){
    const step=once({action:'scroll',value:scroll.down?'down':'up',label:scroll.down?'向下滚动':'向上滚动'});
    if(step)return step;
   }
   if(kitchen&&expanded&&!leaves.length&&!rootMenu){
    const root=once(option(s=>s==='家装主材'));
    if(root){rootMenu=menuKey;return root;}
   }
   if(sink)return readSink('类目菜单未能选中可核实的卫浴五金子类。');
   if(end&&!remaining().length)return once(picker);
   return fail('当前类目菜单未能选中可核实的卫浴五金子类。');
  }
  expanded=false;rootMenu=undefined;
  if(returning!==undefined){
   hide();
   if(returning!==current)return fail('返回分析类目时榜单范围发生变化，未合并不同类目的商品。');
   return next();
  }
  if(requested&&here!==requested){
   const stale=requested;requested='';
   if(sink&&remaining().every(name=>name===stale)){
    missed.set(stale,'未确认切换。');
    return readSink('未确认切换到「'+stale+'」。');
   }
   return skip(stale,'未确认切换到「'+stale+'」，未采用上一类目商品。');
  }
  requested='';
  if(here===null){
   if(initial?.done&&current===initial.category){hide();return next();}
   const open=once(picker);
   if(open){hide();opened=true;return open;}
   if(sink)return readSink('未能打开分析类目。');
   hide();
   // DMP may remount the category picker when the product board changes.
   // Switch each filter once. Only a verified transition permits one
   // more attempt with the new picker, never a read of the old category.
   if(!onItem||!onBoard){
    const change=onItem?chooseBoard():selectItem();
    if(change){pendingBoard=current;return change;}
    return fail('未能打开分析类目，未确认'+(onItem?'榜单「'+tabs[0]+'」':'榜单主体「宝贝」')+'。尚未核实卫浴五金。');
   }
   if(pendingBoard===current){
    pendingBoard=undefined;
    const retry=once(picker,'product-board');
    if(retry)return retry;
   }
   return fail('已确认宝贝 · '+tabs[0]+'，未能打开分析类目并确认卫浴五金。未采用其他类目商品。');
  }
  discover(here);
  if(restored.has(here)){hide();return next();}
  if(!here&&!opened&&picker){hide();return next();}
  if(!onItem||!onBoard&&!plainItems){
   if(here&&onItem&&!boards.length&&probedBoard===current&&tabs.includes('热销新品')&&batch.length===1)
    hints.update(current,tables,false);
   hide();
   return revealBoard()||skip(here,onItem?'未能确认已切换到「'+tabs[0]+'」。':'未能确认榜单主体为「宝贝」。');
  }
  if(plainItems){
   boardNotes.add(current);
   page.marketSample={target,category:current,source,channel:'dmp-observation'};
  }else if(tables.length!==batch.length||tables.some((table,i)=>table.length!==batch[i].length)){
   if(tables.length)page.marketSample={target,category:current,source,channel:'dmp-leaf'};
   projectMarketRows(page,tables);
  }
  hints.update(current,tables,true);
  if(here&&!plainItems){
   if(tables.length)sampled.add(here);
   if(tables.some(hasLaunchAndSales))paired.add(here);
  }
  const step=plainItems&&!probedBoard&&chooseBoard()||down();
  if(step)return step;
  if(issue)return skip(here,issue);
  if(here){
   if(!visited.has(here))page.rankingAdvanced=true;
   visited.add(here);
   if(sampled.has(here))missed.delete(here);
   else missed.set(here,plainItems?'该子类只有未标明榜名的商品观察。':batch.length?'已排除类目不符或缺少商品信息的行。':'已核实榜单，但未读到商品行。');
  }
  return next();
 }
 return {inspect,coverage,position,restore,pending:hints.read};
}

// Resolve only unambiguous read-only choices supported by the current
// filter panel. Free exploration remains with the supervisor. In particular,
// the selected store in a DMP ranking is unrelated to the signed-in shop.
export function createMarketTarget(goal,category,missing,selectDay,requestedSubject,study=false,muyaju=false,qualitative=false){
 const target=subjectCategory(goal,category);
 const shopGoal=requestedSubject==='shop'||/(?:达摩盘|市场).{0,10}店铺(?:榜|排行|排名|销量)|店铺(?:榜|排行|排名)|榜单主体.{0,3}店铺/.test(goal);
 const selection=!!muyaju&&study&&!shopGoal&&(!requestedSubject||['product','any'].includes(requestedSubject));
 const itemGoal=selection||!shopGoal&&(requestedSubject?requestedSubject==='product':!!(target||/选品|新品|商品|宝贝|单品/.test(goal)));
 // A user-specified board takes priority over a source question. The
 // selection default is advisory when the current UI lacks that board.
 const requested=selection&&reportView('dmp',goal,true);
 const preferred=selection&&(requested?.explicit?requested:reportView('dmp',muyaju.question||'热销新品',true));
 const tabs=preferred?.tabs?.includes('热销新品')?reportView('dmp','热销新品').tabs:preferred?.tabs||[];
 const tour=selection&&bathroomScope(target)?hardwareTour(requested?.explicit?tabs:reportView('dmp','热销新品').tabs,muyaju.fallbackCategory==='水槽',target,muyaju.sweep===true,requested?.explicit):null;
 const visited=new Set();
 let preferenceMet=false;
 const attempts=new Set();
 const expanded=new Map();
 const subjectChecks=new Set();
 const boards=new Set();
 let gap='';
 const key=(page,label)=>JSON.stringify([page.url,page.market,labels(page).map(c=>c.label).sort(),missing(),label,
  page.scroll?.filter?page.scroll.position:null]);
 function once(page,choice){
  if(!choice||attempts.has(key(page,choice.label)))return;
  attempts.add(key(page,choice.label));
  return choice;
 }
 // Scroll positions, sibling labels and ephemeral DOM handles may all
 // change under an open parent. None justify clicking it again.
 function enter(tried,choice){
  if(!choice)return;
  if(tried.has(choice.label))return;
  tried.add(choice.label);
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
 function inspect(page,preference){
  // Source positions are derived here, never accepted from the page.
  delete page.marketSample;
  if(page.blocked)return;
  const controls=labels(page),one=pattern=>unique(controls,label=>pattern.test(label));
  const active=selection?currentRankings(page):[];
  const categoryControls=selection&&controls.some(c=>c.label==='分析类目'||c.label.startsWith('类目 · '));
  const boardControls=categoryControls||selection&&controls.some(c=>/^榜单主体 · /.test(c.label)||ranking.test(c.label));
  if(selection&&!page.market&&!active.length&&!boards.has(page.url)&&
    !categoryControls&&!controls.some(c=>/^榜单主体 · /.test(c.label))&&
    !page.title?.split(/\s*·\s*/).some(part=>marketEntry.test(part))){
   const entry=one(marketEntry)||!boardControls&&!page.tables.length&&(one(/^市场分析$/)||one(/^市场$/));
   if(entry){
    projectMarketRows(page,[]);
    gap='尚未进入市场榜单。';
    return enter(visited,entry)||{action:'gap',reason:'未能从当前入口进入市场榜单。'};
   }
  }
  if(page.market||boardControls)boards.add(page.url);
  // A panel may unmount while new rows are coming in. A known board
  // does not silently lose its scope checks if its controls disappear.
  if(!page.market&&!boards.has(page.url)){
   // A different authorized route may expose a conventional daily table.
   // Do not carry a previous board's warnings into its scroll monitor.
   if(page.tables.length)gap='';
   return;
  }
  const choices=controls.filter(c=>c.label.startsWith('类目 · '));
  const menuOpen=choices.length>0||page.scroll?.filter==='category';
  const canScan=page.scroll?.report&&page.scroll.down&&!page.scroll.filter;
  const market=page.market||{};
  const {category:current,period,subject}=market;
  const wantsDay=missing().length>0;
  const byShop=([header])=>header.some(h=>shop.test(h))&&!header.some(h=>product.test(h));
  const itemTable=([header,...rows])=>rows.length>0&&rows.every(row=>row.some((value,i)=>value&&product.test(header[i])));
  const selected=selectedCategory(current);
  if(tour&&!wantsDay){
   const step=tour.inspect(page,controls,active,preference);
   gap=step?.action==='gap'?step.reason:'';
   return step;
  }
  const bathroom=selection&&!wantsDay&&!!departmentProduct(target,'卫浴五金');
  const sinkTarget=selection&&!wantsDay&&/^水槽(?:单品|套餐)?$/.test(target);
  const showerParts=selection&&!wantsDay&&target==='花洒配件';
  const wrongCategory=target&&selected!==target&&!(sinkTarget&&sinkCategory(current)&&(target==='水槽'||sinkCategory(current)===target));
  const parentStudy=study&&!wantsDay&&itemGoal&&wrongCategory&&parentOf(selected,target);
  // Hovering a parent expands the next column without committing a new
  // filter. Only the applied breadcrumb can unlock the board behind it.
  if((bathroom||sinkTarget||showerParts)&&menuOpen&&!wrongCategory){
   projectMarketRows(page,[]);
   gap='等待关闭分析类目菜单并核实市场榜单。';
   return once(page,one(/^分析类目$/))||{action:'gap',reason:gap};
  }
  if(bathroom&&parentStudy&&!menuOpen&&!expanded.has(page.url)){
   const open=one(/^分析类目$/);
   if(open){
    expanded.set(page.url,new Set([open.label]));
    projectMarketRows(page,[]);
    gap='当前为上级类目「'+current+'」，正在查找「'+target+'」。';
    return open;
   }
  }
  const productTab=/^榜单主体 · (?:宝贝|商品)$/;
  const wrongSubject=itemGoal&&(subject==='店铺'||page.tables.length&&page.tables.every(byShop)||
   selection&&!subject&&(sinkTarget||controls.some(c=>productTab.test(c.label))||subjectChecks.has(current)))||
   shopGoal&&(subject==='宝贝'||subject==='商品');
  function chooseSubject(){
   const choice=one(itemGoal?productTab:/^榜单主体 · 店铺$/);
   if(!bathroom&&!sinkTarget)return once(page,choice);
   if(choice&&!subjectChecks.has(current)){
    subjectChecks.add(current);
    return choice;
   }
   return {action:'gap',reason:'无法确认榜单主体已切换为「宝贝」，保留其他渠道的证据。'};
  }
  // Once the first choice has actually supplied a relevant row, let the
  // supervisor inspect supplementary boards without forcing it back.
  const excludedBoard=requested?.explicit&&active.some(name=>!requested.tabs.includes(name));
  const boardReady=!sinkTarget&&preferenceMet&&!excludedBoard||active.length&&active.every(name=>tabs.includes(name));
  const wanted=!boardReady&&tabs.find(name=>controls.some(c=>c.label===name));
  const wrongBoard=wanted||excludedBoard||!boardReady&&(sinkTarget||visited.has('ranking'));
  function chooseBoard(){
   const action=wanted&&unique(controls,name=>name===wanted);
   if(action&&!visited.has('ranking')){
    visited.add('ranking');
    return action;
   }
   return {action:'gap',reason:'未能确认已切换到「'+tabs[0]+'」，保留其他渠道的证据。'};
  }
  const issues=[];
  if(wrongCategory&&!parentStudy)issues.push(current?'类目为「'+current+'」，未切到「'+target+'」':'类目不可核实，无法确认属于「'+target+'」');
  if(wrongSubject)issues.push(itemGoal?'显示店铺榜，未确认宝贝榜':'显示商品榜，未确认店铺榜');
  if(wrongBoard)issues.push('尚未确认「'+tabs[0]+'」');
  let tables=wrongSubject||wrongBoard||parentStudy&&menuOpen?[]:parentStudy?productSample(page,target,current,qualitative):
   wrongCategory?[]:sinkTarget?projectSinkRows(page,current,sinkCategory(current)||target):page.tables.filter(table=>!itemGoal||itemTable(table));
  if(parentStudy&&!menuOpen&&!wrongSubject&&!wrongBoard&&!tables.length)issues.push('上级类目为「'+current+'」，未见名称可核对的「'+target+'」单品');
  if(itemGoal&&page.tables.length&&!tables.length&&!wrongCategory&&!wrongSubject&&!wrongBoard)issues.push('未取得可核对的商品名称或编号');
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
  if(boardReady&&tables.length)preferenceMet=true;
  if(page.marketSample||tables.length!==page.tables.length)projectMarketRows(page,tables);
  const scan=kind=>{
   if(page.scroll?.filter!==kind)return;
   if(page.scroll.down)return {action:'scroll',value:'down',label:'向下滚动'};
   if(page.scroll.up)return {action:'scroll',value:'up',label:'向上滚动'};
  };
  if(wrongCategory){
   if(!expanded.has(page.url))expanded.set(page.url,new Set());
   const tried=expanded.get(page.url);
   const option=match=>unique(choices,label=>match(categoryName(label)));
   const all=option(name=>whole.test(leaf(name))&&selectedCategory(name)===target);
   if(preference&&selection&&choices.includes(preference)){
    const name=categoryName(preference.label);
    if(categoryRoute(name,target)){
     const step=enter(tried,option(s=>s===name));
     if(step)return step;
    }
   }
   const picked=enter(tried,all)||enter(tried,option(name=>leaf(name)===target));
   if(picked)return picked;
   if(sinkTarget||showerParts){
    if(target==='水槽'){
     const sink=enter(tried,option(name=>leaf(name)==='水槽单品'))||enter(tried,option(name=>leaf(name)==='水槽套餐'));
     if(sink)return sink;
    }
    if(sinkTarget){
     const basin=enter(tried,option(name=>/^(?:厨盆|厨房)\/水槽$/.test(name)));
     if(basin)return basin;
    }
    const parent=enter(tried,option(name=>sinkTarget?leaf(name)==='厨房':/(?:^|\/)卫浴用品\/配件$/.test(name)));
    if(parent)return parent;
   }
   const inHardware=bathroom&&(current?.split('/').some(bathroomScope)||
    [...tried,...(page.section||[])].some(label=>label.startsWith('类目 · ')&&bathroomScope(leaf(categoryName(label)))));
   if(bathroom&&!inHardware&&!showerParts&&!sinkTarget){
    // The root 五金/工具 is a different business. Expand the exact
    // sibling of 厨房, including when looking for a leaf such as 地漏.
    const hardware=enter(tried,option(name=>bathroomScope(leaf(name))));
    if(hardware)return hardware;
   }
   const parents=choices.map(c=>leaf(categoryName(c.label)))
    .filter(name=>parentOf(name,target)&&target.endsWith(name)).sort((a,b)=>b.length-a.length);
   const nearest=parents[0];
   if(nearest&&(!parentStudy||!target.endsWith(selected)||nearest.length>selected.length)){
    const parent=enter(tried,option(name=>leaf(name)===nearest));
    if(parent)return parent;
   }
   if(!inHardware&&/花洒$/.test(target)&&!parentStudy&&!nearest){
    const parent=enter(tried,option(name=>leaf(name)==='卫浴'))||
     enter(tried,option(name=>leaf(name)!=='卫浴'&&bathroomParent.test(leaf(name))));
    if(parent)return parent;
   }
   const step=once(page,scan('category'));
   if(step)return step;
   if(study&&itemGoal&&!wantsDay){
    const wider=enter(tried,option(name=>whole.test(leaf(name))&&parentOf(selectedCategory(name),target)&&
     (!parentStudy||!target.endsWith(selected)&&target.endsWith(selectedCategory(name)))));
    if(wider)return wider;
    if(parentStudy){
     // A menu masks the underlying grid. Re-observe it after the menu
     // closes rather than quoting the stale rows behind the options.
     if(menuOpen)return once(page,one(/^分析类目$/));
     if(wrongSubject)return chooseSubject();
     if(wrongBoard)return chooseBoard();
     if(!tables.length){
      const open=!tried.size&&enter(tried,one(/^分析类目$/));
      if(open)return open;
      if(canScan)return {action:'scroll',value:'down',label:'向下滚动'};
     }
     return;
    }
   }
   if((!inHardware||showerParts||sinkTarget)&&(bathroom||sinkTarget||showerParts||/花洒$/.test(target)||target==='卫浴')&&![...tried].some(name=>name.startsWith('类目 · '))){
    const root=enter(tried,option(name=>name==='家装主材'));
    if(root)return root;
   }
   const open=!menuOpen&&enter(tried,one(/^分析类目$/));
   if(open)return open;
   if(menuOpen||tried.size){
    return {action:'gap',reason:'当前类目菜单未能选中「'+target+'」'+
     (target==='卫浴'?'，无法用单个子类推断全类目':'')+'。'};
   }
   // Some views mount the category picker only after the product tab.
   // The intermediate table is still excluded above until scope matches.
   if(selection&&!current&&!menuOpen){
    if(wrongSubject)return chooseSubject();
    if(wrongBoard)return chooseBoard();
   }
   return;
  }
  if(wrongSubject)return chooseSubject();
  if(wrongBoard)return chooseBoard();
  if(!needDate)return;
  if(period&&!daily.test(period)){
   const choice=unique(controls,label=>label.startsWith('分析周期 · ')&&daily.test(label.slice('分析周期 · '.length)));
   return once(page,choice||scan('period')||(!controls.some(c=>c.label.startsWith('分析周期 · '))&&one(/^分析周期$/)));
  }
  return nextDay(page);
 }
 return {inspect,nextDay,gap:()=>gap,coverage:()=>tour?.coverage(),dmpPending:()=>tour?.pending(),position:()=>tour?.position(),restore:p=>tour?.restore(p)};
}
