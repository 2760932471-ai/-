import {titleLead,bathroomScope,departmentRow,sinkCategory,sinkRow} from './selection-subject.js';
import {reportRowDay} from './report-store.js';
import {cleanCell,conflictingProduct} from './selection-measures.js';

// A request to reconcile or ingest a report needs proof of coverage. A
// selection brief needs a reason to inspect another page of the same table.
export function researchMode(request,planned=false){
 if(/逐日|按天|每日|每天|日报|初始化|补齐日期|逐天/.test(request))return 'daily';
 // A visit to every monitored shop or hardware leaf is still a product
 // study. Preserve explicit daily/whole-table requirements elsewhere.
 if(planned)request=request.replace(/(?:遍历|读完)?(?:全部|所有|每个|各个|每家|逐个|逐家)?(?:已监控的?|监控的?|五金(?:类目)?下的?|卫浴五金(?:类目)?下的?)?(?:子分类|子类目|子类|细分类目|店铺|竞店|对标店)/g,'');
 if(/全量|全部|所有|全表|整表|全榜|逐条|逐行|遍历|读完|完整(?:采集|读取|报表|榜单|数据)|前\s*[一二三四五六七八九十百\d]+|top\s*\d|同步|增量入库|重新采集/i.test(request))return 'full';
 return planned||/选品|调研|推荐|值得|跟进|新品机会|新款机会|潜力款|初筛|抽样|趋势分析|分析.{0,8}趋势|(?:看看|有哪些|有什么|找出?).{0,16}(?:新品|新款)/.test(request)?'study':'full';
}

const product=/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|款式|信息)?$/;
const ident=/^(?:天猫)?(?:商品|宝贝|产品)(?:ID|编号)$/i;
const term=/^(?:搜索词|关键词|搜索关键[词字]|搜索热词|热搜词)$/;
const scopedItem=(page,scope,item)=>page.marketSample?.target===scope&&item?.normalize('NFKC').replace(/\s/g,'').includes(scope);
const shop=/^(?:所属店铺|店铺|竞店)(?:名称|名)?$/;
const price=/^(?:单价|价格|售价|到手价|标价|成交价|零售价)$/;
const demand=/搜索(?:人数|量|次数|人气|热度|指数|涨幅|榜?排名)$/;
const sales=/已售|销量|销售额|销售量|成交量|成交件数|成交金额|交易|支付|排名|名次|GMV/i;
const windowHeader=/^(?:统计窗口|统计周期|时间窗口)$/;
const listing=/^上(?:架|新)(?:日期|时间)$/;
const numeric=value=>/^[¥￥<>≤≥约+-]?\s*\d/.test(value);
const asDay=value=>reportRowDay(['日期'],[value]);
const absoluteDate=/^(?:统计|榜单|数据)?日期$/;
const requestedCount=text=>{
 const n=text.match(/(?:推荐|挑出|找出|选出|筛出|选)\s*([一二两三四五六七八九十]|\d+)\s*(?:款|种|个)/)?.[1];
 return n?Number(n)||' 一二三四五六七八九十'.indexOf(n.replace('两','二')):1;
};

// Evaluate the current question independently from the navigator. Progress
// is a new kind of evidence about this decision, never a new URL or row ID.
// A new screen may test a missing fact once. Repeated unproductive scans of
// that frontier must return control to the supervisor, even for a live feed.
const informative=s=>!!s&&!/^(?:[-—–_/.\s*＊]+|暂无(?:数据)?|无数据|数据不足|不展示|无权限|未披露|加载中[.。…]*|\[已隐藏\]|未知|null|undefined|n\/a)$/i.test(s.trim());
const identifierOrTime=/(?:编号|编码|名称|标题|型号|日期|时间|周期|id)$|^(?:商品|宝贝|产品|搜索词|关键词|类目|店铺|规格|sku)$/i;
const canonical=s=>s.normalize('NFKC').replace(/\s/g,'').replace(/\((?:元|件|天|人|次|%)\)$/,'').toLowerCase();
const unwindowed=name=>name.replace(/^(?:近?\d+[日天]|本周|上周|本期|上期|昨日|今日|累计)/,'');
// A general sales-volume question can be answered by an explicit item
// count. Keep the original field for comparisons, and never broaden a
// request for a specific metric to orders, buyers, rank or revenue.
const signalChoices=signal=>canonical(signal).split('|').filter(Boolean).flatMap(name=>
 name==='销量'||name==='销售量'?['销量','销售量','成交件数','销售件数','已售','已售件数']:[name]);
// A lead needs a recognisable subject and a separate observation from the
// same row. A title, identifier, shop or reporting date alone is not a signal.
function directionalLead(subject,names,cells,fields,scope){
 if(!/\p{L}/u.test(cleanCell(subject))||conflictingProduct(cells.filter((_,i)=>
  product.test(names[i])||term.test(names[i])||/^(?:品名|品类|类目|类目名称|规格|型号|sku)$/.test(names[i])).join(' '),scope))return false;
 return fields.some(i=>{
  if(i===undefined||!cleanCell(cells[i])||cleanCell(cells[i])===cleanCell(subject))return false;
  const name=names[i];
  if(listing.test(name))return !!asDay(cells[i]);
  if(product.test(name)||ident.test(name)||shop.test(name)||term.test(name)||windowHeader.test(name)||
    /^(?:品类|渠道|来源|操作|原表|行号|采集日|按钮|链接|网址|序号)$/.test(name)||
    identifierOrTime.test(name)&&!/^(?:规格|型号)$/.test(name))return false;
  if(sales.test(name)||demand.test(name)||price.test(name)||/人数|人气|转化率|退款率|访客数/.test(name))return numeric(cells[i]);
  return /[\p{L}\p{N}]/u.test(cells[i]);
 });
}
function questionCheck({mission,category,goal,days=[],site,qualitative=false}){
 const {question,signals,enoughWhen:criterion}=mission;
 const terms=signals.map(signalChoices);
 const trend=mission.comparison?mission.comparison==='periods':/趋势|增速|同比|环比|增长|多期|变化/.test(question+criterion);
 const compare=mission.comparison==='peers';
 const count=mission.subject==='product'?requestedCount(goal):1;
 const scope=site==='sycm'&&mission.category==='水槽单品'?'水槽单品':category||'';
 const facts=new Set(),subjects=new Set(),series=new Map(),peers=new Map(),seen=new Set();
 // Keep source coordinates private to this check. Never put raw rows in
 // progress events or the plan. A navigator can leave a useful report
 // before it supplies a final citation, especially when changing menus.
 const observed=new Map(),menus=new Set();
 let rows=0,summary='',pending,contributed=false,testing=false,exhausted=false;
 function inspect(page,move){
  const before=facts.size;
  let visible=false;
  for(const [table,[header,...batch]] of page.tables.entries()){
   const names=header.map(canonical);
   const matches=terms.map(choices=>names.map((name,i)=>choices.includes(name)||choices.includes(unwindowed(name))?i:-1).filter(i=>i>=0));
   for(const [row,cells] of batch.entries()){
    if(cells.length!==header.length||!cells.some(informative))continue;
    const get=re=>cells[names.findIndex((h,i)=>re.test(h)&&informative(cells[i]))]||'';
    const path=get(/^(?:类目|品类|类目名称|商品类目)$/)||page.market?.category||
     (site==='sycm'?page.section?.find(s=>s.startsWith('分析类目 · '))?.slice('分析类目 · '.length):undefined);
    const item=get(product)||(qualitative?get(/^品名$/):''),word=get(term),label=item||word;
    const namedLead=qualitative&&titleLead(item,scope,path||page.marketSample?.category);
    const sinkScope=site==='dmp'&&mission.fallbackCategory==='水槽'&&sinkCategory(path)||
     (/^水槽(?:单品|套餐)?$/.test(scope)?scope:'');
    if(sinkScope){
     if(!sinkRow(path,item,sinkScope))continue;
    }else if(bathroomScope(scope)){
     if(!departmentRow(path||page.marketSample?.category,label))continue;
    }else if(scope&&!namedLead&&!scopedItem(page,scope,item)&&(path?!path.includes(scope):label&&!label.includes(scope)))continue;
    const window=get(windowHeader)||page.market?.period;
    const day=reportRowDay(header,cells,site)||(trend&&asDay(get(absoluteDate)));
    if(days.length&&(day?!days.includes(day):!/^近(?:5|五)[日天]$/.test(window)))continue;
    const owner=get(shop),id=mission.subject==='shop'?owner:
     mission.subject==='category'?path:mission.subject==='keyword'?word:
     mission.subject==='product'?get(ident)||item:get(ident)||label||owner||path;
    // An unrelated table with the right header is still not evidence. In
    // particular a shop ranking or search term is not a product observation.
    if(mission.subject&&mission.subject!=='any'&&!id||scope&&!path&&!label)continue;
    visible=true;
    const fields=matches.map(indices=>indices.find(i=>informative(cells[i])));
    // Signals selected by the planner can omit a useful station field. A
    // directly visible sale, launch or estimate can still be cited as such.
    const direct=mission.sweep&&qualitative&&item&&names.findIndex((name,i)=>
     /^(?:支付买家数|支付件数|交易增速|成交件数|成交人数|昨日销量|昨日预估销量|已售|已售件数|销量|上新日期|上架日期)$/.test(name)&&informative(cells[i]));
    const stationField=Number.isInteger(direct)&&direct>=0;
    const board=get(/^(?:来源)?榜单(?:名称|类型)?$/);
    const valid=fields.map(i=>i!==undefined);
    const key=JSON.stringify([path,page.marketSample?.category,header,cells,window]);
    if(!seen.has(key)){
     seen.add(key);
     // Unrecognized columns still go to the model. This cheap check never
     // treats the fact that a table exists as validation of a hypothesis.
     facts.add('visible');
     if(stationField||!fields.length||valid.some(Boolean)){
      contributed=true;
      const lead=qualitative?directionalLead(mission.subject==='product'?item:mission.subject==='any'?label||owner||path:id,
       names,cells,stationField?[...fields,direct]:fields,sinkScope||scope):mission.comparison&&id&&valid.some(Boolean);
      if(lead&&!page.blocked&&!page.monitor.filterGap&&page.snapshotId){
       if(!observed.has(page))observed.set(page,[]);
       observed.get(page).push({table:table+1,row:row+1,quote:cells.join('\t')});
      }
      if(id&&valid.every(Boolean)){
       subjects.add(id);
       if(subjects.size<=count)facts.add('requested:'+subjects.size);
      }
      if(day||window)facts.add('period');
      if(path&&scope||label&&scope)facts.add('scope');
      if(valid.length&&valid.every(Boolean)){
       facts.add('paired');
       if(compare&&id){
        const group=JSON.stringify([path,page.marketSample?.category,board,header,day,window,page.scopeHash]);
        if(peers.has(group)&&peers.get(group)!==id)facts.add('comparison');
        else peers.set(group,id);
       }
      }
      for(const [i,present] of valid.entries()){
       if(!present)continue;
       facts.add(i);
       if(trend&&id&&day&&valid.every(Boolean)&&!identifierOrTime.test(names[fields[i]])&&numeric(cells[fields[i]])){
        const seriesId=JSON.stringify([path,page.marketSample?.category,board,owner,id,names[fields[i]],asDay(window)===day?'':window]);
        if(series.has(seriesId)&&series.get(seriesId)!==day)facts.add('series:'+i);
        else series.set(seriesId,day);
       }
      }
     }
    }
   }
  }
  const gained=facts.size>before;
  // Opening another menu over the same rows, changing a UI handle, or
  // returning to an empty menu cannot reset evidence progress. A genuinely
  // new intermediate menu still gets a chance to reach a different report.
  const sawRows=contributed||rows>0;
  const menu=sawRows&&!page.tables.length&&JSON.stringify([page.url,(page.controls||[]).map(c=>c.label).sort()]);
  const testingBatch=!!move&&(page.tables.length?(sawRows||move.direction||page.scroll?.report||page.monitor.added):
    menu&&menus.has(menu));
  if(menu)menus.add(menu);
  if(gained){testing=exhausted=false;menus.clear();}
  else if(testingBatch){
   exhausted=testing;
   testing=true;
  }
  const missing=signals.filter((_,i)=>!facts.has(i));
  if(!missing.length&&!facts.has('paired'))missing.push('同一对象上能够一起核对的原始字段');
  if(trend&&!signals.some((_,i)=>facts.has('series:'+i)))missing.push('同口径跨期依据');
  if(compare&&!facts.has('comparison'))missing.push('同口径对照对象');
  if(count>subjects.size&&count>1)missing.push('委托要求的候选数量');
  pending=missing.length?'待核实 '+missing.join('、'):'核对反例及结束条件';
  rows=page.monitor.rows;
  summary=page.monitor.filterGap||page.monitor.stop||(exhausted?'新增记录没有补到本题所缺的依据，停止扩读。':
   testing?'本批未新增判断依据。只检查能补足缺口的线索。':visible?pending:'查找与本题相关的资料。');
  return {ready:visible||contributed,exhausted,criterion,summary,pending,
   matched:signals.filter((_,i)=>facts.has(i)),testing,
   limitation:missing.length?'尚未核实'+missing.join('、')+'，仅保留已读线索。':'引用行未覆盖本题必需的依据，仅保留已读线索。'};
 }
 function supports(used){
  const replay=questionCheck({mission,category,goal,days,site});
  for(const [page,refs] of used){
   const tables=page.tables.map(([header,...batch],i)=>[header,...batch.filter((_,j)=>refs.some(r=>r.table===i+1&&r.row===j+1))]);
   replay.inspect({...page,tables});
  }
  return replay.supported();
 }
 const supported=()=>contributed&&facts.has('paired')&&signals.length>0&&signals.every((_,i)=>facts.has(i))&&
  (!trend||signals.some((_,i)=>facts.has('series:'+i)))&&(!compare||facts.has('comparison'))&&
  (count===1||subjects.size>=count);
 const progress=()=>({status:'reading',rows,subjects:subjects.size,summary,criterion,question});
 return {inspect,supports,supported,progress,sample:()=>observed};
}

// Only aggregate progress crosses into task state. Subject values, prices,
// credentials and page text must never become part of an activity summary.
export function createResearchCheck(options){
 const {mode,site,goal,category,days=[],strictDays}=options;
 const study=mode==='study';
 if(study&&options.mission)return questionCheck(options);
 const fiveDayStudy=study&&days.length&&/(?:近|过去)\s*(?:5|五)\s*[天日]/.test(goal);
 const trend=/趋势|增长|增速|起量|环比|同比|涨幅|变化/.test(goal);
 // Compatibility for older tasks created before a research plan was
 // recorded. Interpret the requested evidence, never infer it from a host.
 const intent=options.clause||goal;
 const search=/搜索|关键词|热搜/.test(intent)&&!/竞店.{0,8}上新/.test(intent);
 const launches=/竞店|竞品|同行/.test(intent)&&/上新|上架/.test(intent);
 const requireNew=!launches&&!search&&/新品|新款|上架/.test(goal);
 const requested=requestedCount(goal);
 const need=trend&&!/推荐|选出|筛出/.test(goal)?requested:requested+1;
 const criterion=trend?'至少 '+need+' 个对象各有同一指标的两期数据':'至少 '+need+' 个同期可比对象，含 1 个对照';
 const target=category||goal.match(/花洒|水龙头|地漏|卫浴/)?.[0]||'';
 const scopeName=launches?'竞店、上新日期与商品':search?'搜索词与搜索指标':requireNew?'商品、上架依据与成交或排名':'商品与成交或排名';
 const all=new Set();
 let scope,groups,periods,features,stale=0,ready=false,best=0,summary='',lastCount=0;
 function inspect(page,move){
  const key=JSON.stringify([page.scanId,page.url,page.scopeHash,page.tables.map(t=>t[0])]);
  const same=scope===key;
  if(!same){
   scope=key;groups=new Map();periods=new Map();features=new Set();
   ready=false;stale=best=0;
  }
  const before=features.size,prior=best;
  for(const [header,...rows] of page.tables){
   const names=header.map(label=>label.replace(/\s/g,'').replace(/[（(].*$/,''));
   for(const cells of rows){
    const get=pattern=>cells[names.findIndex((name,i)=>pattern.test(name)&&cells[i])]||'';
    const title=get(product),label=search?get(term):title||get(ident)||(!launches&&get(term));
    if(!label)continue;
    const path=get(/^(?:品类|类目|类目名称)$/)||page.market?.category;
    if(bathroomScope(target)){
     if(!departmentRow(path||page.marketSample?.category,label))continue;
    }else if(target&&!scopedItem(page,target,title)&&!(path?path.includes(target):label.includes(target)))continue;
    // A report end date paired with a rolling window identifies a
    // series point. It never establishes complete daily coverage.
    const day=reportRowDay(header,cells,site)||(trend&&!strictDays&&asDay(get(absoluteDate)));
    if(days.length&&(strictDays||day)&&!days.includes(day))continue;
    const owner=get(shop),newDate=get(listing);
    const metric=names.findIndex((name,i)=>(launches?price:search||get(term)?demand:sales).test(name)&&numeric(cells[i]));
    const datedListing=launches&&owner&&!/^(?:本店|自家店铺|自营本店|我方店铺)$/.test(owner)&&asDay(newDate);
    if(launches&&days.length&&!days.includes(datedListing))continue;
    if(launches?!datedListing:metric<0)continue;
    const id=JSON.stringify([owner,search?label:get(ident)||label]);
    features.add('对象');
    const period=day||get(windowHeader)||page.market?.period;
    if(!period||fiveDayStudy&&!day&&!/^近(?:5|五)[日天]$/.test(period))continue;
    features.add('时间');
    const board=get(/^(?:来源)?榜单(?:名称|类型)?$/);
    if(requireNew&&!(/热销新品/.test(board)||/^\d+(?:天)?$/.test(get(/^上架天数$/))||asDay(newDate)))continue;
    if(launches&&/价格|售价|标价|价位/.test(goal)&&metric<0)continue;
    if(launches&&/SKU|规格/i.test(goal)&&!get(/^(?:SKU(?:名称|规格)?|规格|型号)$/i))continue;
    if(!launches&&/价格带|价位/.test(goal)&&!get(price)&&!get(/^价格(?:带|区间)$/))continue;
    if(trend&&(!day||metric<0))continue;
    all.add(id);
    if(metric>=0)features.add(header[metric]);
    const window=get(windowHeader);
    const basis=trend?(asDay(window)===day?'':window):launches?(days.length?'目标日期内上新':'已注明上架日期的记录'):period;
    const group=JSON.stringify([board,path,page.marketSample?.category,header[metric],basis]);
    if(!groups.has(group))groups.set(group,new Set());
    const objects=groups.get(group);
    if(trend){
     const series=JSON.stringify([group,id]);
     if(!periods.has(series))periods.set(series,new Set());
     const dates=periods.get(series);
     dates.add(day);
     if(dates.size<2)continue;
    }
    objects.add(id);
    best=Math.max(best,objects.size);
    ready=best>=need;
   }
  }
  const scanning=move?.direction||/^(下一页|下页|下一屏|加载更多)$/.test(move?.label);
  const improved=features.size>before||Math.min(best,need)>Math.min(prior,need);
  // The first extra batch tests whether a gap was accidental. A second
  // consecutive batch adding no new criterion confirms diminishing returns.
  // This is scoped to one filtered table, never a task-wide action quota.
  stale=same&&scanning&&page.tables.length&&!improved?stale+1:0;
  const exhausted=study&&stale>=2;
  lastCount=page.monitor.rows;
  const pending=trend?'同一对象、同一指标的两期记录':scopeName+'及同口径对照';
  summary=page.monitor.filterGap||page.monitor.stop||(!page.tables.length?'正在查找'+scopeName+'。':
   !study?page.monitor.coverage:exhausted?'连续两批未补到新的判断依据，正在核对已读范围。':
   ready?'已有'+best+'个可比对象，正在核对引用和反例。':'正在核对'+pending+'。');
  const limitation=trend?'缺少同一对象和同一指标的多期对照，只能描述已读现状。':
   '尚未满足'+scopeName+'的可比条件，仅保留已核实的线索。';
  return {ready:study&&ready,exhausted,pending,summary,...(study?{criterion}:{}),...(study&&!ready?{limitation}:{})};
 }
 function progress(status='reading',message=summary){
  return {status,rows:lastCount,subjects:all.size,summary:message,...(study?{criterion}:{})};
 }
 // Finish decisions must point to the actual comparison, not just see a
 // promising screen. Replay the same rules over the cited rows only.
 function supports(used){
  const verifier=createResearchCheck(options);
  for(const [page,refs] of used){
   const tables=page.tables.map(([header,...rows],i)=>[header,
    ...rows.filter((_,j)=>refs.some(r=>r.table===i+1&&r.row===j+1))]);
   if(verifier.inspect({...page,tables}).ready)return true;
  }
  return false;
 }
 return {inspect,progress,supports};
}
