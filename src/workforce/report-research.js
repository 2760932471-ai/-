import {reportRowDay} from './report-store.js';

// A request to reconcile or ingest a report needs proof of coverage. A
// selection brief needs a reason to inspect another page of the same table.
export function researchMode(request){
 if(/逐日|按天|每日|每天|日报|初始化|补齐日期|逐天/.test(request))return 'daily';
 if(/全量|全部|所有|全表|整表|全榜|逐条|逐行|遍历|读完|完整(?:采集|读取|报表|榜单|数据)|前\s*[一二三四五六七八九十百\d]+|top\s*\d|同步|增量入库|重新采集/i.test(request))return 'full';
 return /选品|调研|推荐|值得|跟进|新品机会|新款机会|潜力款|初筛|抽样|趋势分析|分析.{0,8}趋势|(?:看看|有哪些|有什么|找出?).{0,16}(?:新品|新款)/.test(request)?'study':'full';
}

const product=/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|款式|信息)?$/;
const ident=/^(?:天猫)?(?:商品|宝贝|产品)(?:ID|编号)$/i;
const term=/^(?:搜索词|关键词|搜索关键[词字]|搜索热词|热搜词)$/;
const shop=/^(?:店铺|竞店)(?:名称|名)?$/;
const price=/^(?:单价|价格|售价|到手价|标价|成交价|零售价)$/;
const demand=/搜索(?:人数|量|次数|人气|热度|指数|涨幅|榜?排名)$/;
const sales=/销量|销售额|销售量|成交量|成交件数|成交金额|交易|支付|排名|名次|GMV/i;
const windowHeader=/^(?:统计窗口|统计周期|时间窗口)$/;
const listing=/^上(?:架|新)(?:日期|时间)$/;
const numeric=value=>/^[¥￥<>≤≥约+-]?\s*\d/.test(value);
const asDay=value=>reportRowDay(['日期'],[value]);
const absoluteDate=/^(?:统计|榜单|数据)?日期$/;
const requestedCount=text=>{
 const n=text.match(/(?:推荐|挑出|找出|选出|筛出|选)\s*([一二两三四五六七八九十]|\d+)\s*(?:款|种|个)/)?.[1];
 return n?Number(n)||' 一二三四五六七八九十'.indexOf(n.replace('两','二')):1;
};

// Only aggregate progress crosses into task state. Subject values, prices,
// credentials and page text must never become part of an activity summary.
export function createResearchCheck(options){
 const {mode,site,goal,category,days=[],strictDays}=options;
 const study=mode==='study';
 const fiveDayStudy=study&&days.length&&/(?:近|过去)\s*(?:5|五)\s*[天日]/.test(goal);
 const trend=/趋势|增长|增速|起量|环比|同比|涨幅|变化/.test(goal);
 const search=site==='sycm'&&(/搜索|关键词|热搜/.test(goal)||study&&!/交易|成交|销量|支付/.test(goal));
 const bi=site==='bi',dmp=site==='dmp';
 const requireNew=dmp&&/新品|新款|上架/.test(goal);
 const requested=requestedCount(goal);
 const need=trend&&!/推荐|选出|筛出/.test(goal)?requested:requested+1;
 const criterion=trend?'至少 '+need+' 个对象各有同一指标的两期数据':'至少 '+need+' 个同期可比对象，含 1 个对照';
 const target=category||goal.match(/花洒|水龙头|地漏|卫浴/)?.[0]||'';
 const scopeName=bi?'竞店、上新日期与商品':search?'搜索词与搜索指标':requireNew?'商品、上架依据与成交或排名':'商品与成交或排名';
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
    const title=get(product),label=search?get(term):title||get(ident)||(!dmp&&!bi&&get(term));
    if(!label)continue;
    const path=get(/^(?:品类|类目|类目名称)$/)||page.market?.category;
    if(target&&!(path?path.includes(target):label.includes(target)))continue;
    // A report end date paired with a rolling window identifies a
    // series point. It never establishes complete daily coverage.
    const day=reportRowDay(header,cells,site)||(trend&&!strictDays&&asDay(get(absoluteDate)));
    if(days.length&&(strictDays||day)&&!days.includes(day))continue;
    const owner=get(shop),newDate=get(listing);
    const metric=names.findIndex((name,i)=>(bi?price:search?demand:sales).test(name)&&numeric(cells[i]));
    const datedListing=bi&&owner&&!/^(?:本店|自家店铺|自营本店|我方店铺)$/.test(owner)&&asDay(newDate);
    if(bi&&days.length&&!days.includes(datedListing))continue;
    if(bi?!datedListing:metric<0)continue;
    const id=JSON.stringify([owner,search?label:get(ident)||label]);
    features.add('对象');
    const period=day||get(windowHeader)||page.market?.period;
    if(!period||fiveDayStudy&&!day&&!/^近(?:5|五)[日天]$/.test(period))continue;
    features.add('时间');
    const board=get(/^(?:来源)?榜单(?:名称|类型)?$/);
    if(requireNew&&!(/热销新品/.test(board)||/^\d+(?:天)?$/.test(get(/^上架天数$/))||asDay(newDate)))continue;
    if(bi&&/价格|售价|标价|价位/.test(goal)&&metric<0)continue;
    if(bi&&/SKU|规格/i.test(goal)&&!get(/^(?:SKU(?:名称|规格)?|规格|型号)$/i))continue;
    if(!bi&&/价格带|价位/.test(goal)&&!get(price)&&!get(/^价格(?:带|区间)$/))continue;
    if(trend&&(!day||metric<0))continue;
    all.add(id);
    if(metric>=0)features.add(header[metric]);
    const window=get(windowHeader);
    const basis=trend?(asDay(window)===day?'':window):bi&&days.length?'目标日期内上新':period;
    const group=JSON.stringify([board,path,header[metric],basis]);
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
