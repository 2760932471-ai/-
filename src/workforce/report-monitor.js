// One monitor per authorized site. It sees only projected snapshots and
// counts progress independently of the model and regenerated control refs.
const cell=value=>String(value??'').replace(/\s+/g,' ').trim();
const scrollStall=6,menuStall=8;
const moreLabel=/下(?:一)?(?:页|屏|批|组)|后一页|(?:查看|加载|展开|显示|展示|获取)更多|^更多(?:数据|商品|记录|结果|排名|搜索词|条目)?$|继续加载|继续查看|全部展开|展开全部|^next(?:page)?$|loadmore|showmore/i;

const stableLabel=label=>cell(label).normalize('NFKC').replace(/[\p{N}\p{P}\p{S}\s]/gu,'').replace(/(?:NEW|HOT)$/i,'');
// A date is a distinct choice when clicked. In a scrolling viewport, moving
// past calendar numbers or changing counters still cannot establish progress.
function clickTarget(label){
 const text=cell(label).normalize('NFKC').replace(/\s/g,'');
 return /^(?:\d{4}(?:-\d{2}-\d{2}|年\d{1,2}月\d{1,2}日)|近\d+[天日])$/.test(text)?text:stableLabel(text);
}

export const marketSampleScope=sample=>sample.channel==='dmp-fallback'?
 '达摩盘未确认卫浴五金和花洒，当前样本只来自「'+sample.category+'」宝贝榜，不代表花洒或其他水槽类目。':
 sample.channel==='dmp-entry'?'起始类目「'+sample.category+'」'+sample.board+'的水槽样本，套餐和单品分别核对，不代表卫浴五金的成交。':
 sample.channel==='dmp-observation'?'「'+sample.category+'」已读取更新后的商品记录，未核实榜单名称，不作为热销新品的榜单依据。':
 sample.channel==='dmp-leaf'?'仅保留「'+sample.category+'」当前榜单中可核对的商品行，其他行未计入。':
 sample.channel==='sink'?'仅保留「'+sample.category+'」中可核实的'+sample.target+'商品，排除配件及其他类目。':
 sample.channel==='chanmama'?
 '蝉妈妈多选类目仅保留名称可核对的卫浴五金商品，站外预估不代表站内成交。':(sample.category===sample.target?'仅在榜单类目「':'仅在上级类目「')+sample.category+'」按商品名称筛选「'+sample.target+'」样本，排名和指标保留原榜口径，未核实该子类整榜。';

function incompleteReason(page,labels,visible,truncated,stop){
 if(page.blocked)return '当前页面访问受限，未核实表格末尾。';
 if(page.scanInterrupted)return '翻页或滚动期间页面发生变化，未核实前后数据是否连续。';
 if(page.marketSample)return marketSampleScope(page.marketSample);
 if(truncated)return '本次读取中有内容被截断，无法确认已读完。';
 if(!visible)return '当前画面没有可核对的数据行，未核实表格末尾。';
 if(page.scroll?.report!==true)return '未确认滚动区域属于当前报表。';
 if(page.scroll.more===true||labels.some(label=>moreLabel.test(label)))return '仍有翻页或加载更多的提示，未确认已读完。';
 if(page.scroll.down===true)return '当前报表仍可向下滚动。';
 if(page.scroll.down!==false||stop)return '未核实当前表格是否到底。';
 return '';
}

function repeatingRoute(frames){
 for(let length=2;length<=4&&frames.length>=length*2;length++){
  const tail=frames.slice(-length);
  // Different tabs can lead through the same two menu layouts. Require a
  // repeated choice too, except on the initial snapshot with no action.
  if(new Set(tail.map(f=>f.view)).size>1&&tail.every(({view,target},i)=>{
   const prior=frames.at(i-2*length);
   return view===prior.view&&(prior.target===undefined||target===prior.target);
  }))return true;
 }
 return false;
}

export function createReportMonitor({clock=Date.now,timeoutMs=30*60*1000}={}){
 const knownRows=new Map(),knownLabels=new Set(),frames=[];
 let clicks=0,scrolls=0,unchanged=0,staleClicks=0,staleScrolls=0;
 let previousDirection,previousTarget,reversals=0,stop;
 let lastRowAt=clock(),truncated=false,incomplete,openStreamAt,reviewDue=false;
 // A dashboard can keep generating distinct records indefinitely. The
 // inactivity window is also a watchdog for a stream with no verified end.
 // Only a committed boundary can renew it, not a cursor or a new row.
 const confirmedBoundary=()=>{
  if(incomplete===undefined||incomplete)return;
  openStreamAt=undefined;
  reviewDue=false;
 };
 const result=added=>({rows:knownRows.size,added,clicks,scrolls,...(stop?{stop}:{}),
  ...(reviewDue?{reviewDue:true}:{}),atEnd:!incomplete,coverage:incomplete||'当前报表滚动区域已到底，未见翻页或加载更多的提示。'});

 function observe(page,move){
  if(stop||reviewDue)return result(0);
  const before=knownRows.size,visible=new Set();
  // Titles, table order, scroll offsets and snapshot IDs are not evidence.
  // Store only numeric row IDs in the bounded route history.
  for(const table of page.blocked?[]:page.tables||[]){
   if(!Array.isArray(table)||!Array.isArray(table[0]))continue;
   const header=table[0].map(cell);
   if(!header.some(Boolean))continue;
   for(const row of table.slice(1)){
    if(!Array.isArray(row)||row.length!==header.length)continue;
    const cells=row.map(cell);
    if(!cells.some(Boolean)||cells.every((v,i)=>v===header[i]))continue;
    const key=JSON.stringify([page.url,header,cells]);
    if(!knownRows.has(key))knownRows.set(key,knownRows.size+1);
    visible.add(knownRows.get(key));
   }
  }
  const added=knownRows.size-before,now=clock();
  if(added)lastRowAt=now;
  // Ignore changing badges and counters. Once a table is being scrolled,
  // even a newly visible button is not progress through the data.
  const labels=[...new Set((page.controls||[]).map(c=>stableLabel(c.label)).filter(Boolean))].sort();
  const scanning=move?.direction&&(page.scroll?.report===true||knownRows.size>0);
  const progress=added>0||page.rankingAdvanced===true||!scanning&&labels.some(label=>!knownLabels.has(label));
  for(const label of labels)knownLabels.add(label);
  const view=JSON.stringify([labels,[...visible].sort((a,b)=>a-b)]);
  const target=move?(move.direction?null:clickTarget(move.label)):undefined;
  if(progress)unchanged=staleClicks=staleScrolls=reversals=0;
  if(move?.direction){
   scrolls++;
   if(!progress){
    staleScrolls++;
    reversals=previousDirection&&previousDirection!==move.direction?reversals+1:0;
   }
   previousDirection=move.direction;
  }else if(move){
   clicks++;
   previousDirection=undefined;
   reversals=0;
   if(!progress)staleClicks++;
   const ineffective=!progress&&(move.outcome==='unchanged'||view===frames.at(-1)?.view);
   unchanged=ineffective?(target===previousTarget?unchanged+1:1):0;
   previousTarget=target;
  }
  frames.push({view,target});
  if(frames.length>8)frames.shift();

  // A live board may expose only "next" links, or rotate among many
  // individually short tables. A new page cannot reset the watchdog.
  openStreamAt??=now;
  if(now-lastRowAt>=timeoutMs)stop='本站长时间未取得新的有效数据行，已暂停浏览。';
  else if(now-openStreamAt>=timeoutMs){
   if(incompleteReason(page,labels,visible.size,truncated||page.scroll?.truncated))
    stop='持续读取仍未核实报表边界，已停止扩读。仅保留已读范围，不能视为完整。';
   // An actual end can still be cited and committed. Do not let a model
   // move into a fresh page until the current boundary is accounted for.
   else reviewDue=true;
  }
  else if(unchanged>=3)stop='连续三次点击同一入口均未取得新内容。';
  else if(!progress&&(reversals>=2||repeatingRoute(frames)))stop='在相同页面间重复往返，未发现新入口或新数据。';
  else if(staleScrolls>=scrollStall)stop='已滚动 '+scrollStall+' 次，仍未取得新数据。';
  else if(staleClicks>=menuStall)stop='已尝试 '+menuStall+' 次菜单操作，仍未发现新入口或新数据。';
  truncated||=page.scroll?.truncated===true;
  incomplete=incompleteReason(page,labels,visible.size,truncated,stop);
  return result(added);
 }
 return {observe,confirmedBoundary};
}
