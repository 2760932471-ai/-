import {readBusinessTable} from '../../public/business-csv.js';
import {requestParts} from '../../public/goal-language.js';

const positiveInt=(text,min=1)=>/^\d+$/.test(text)&&Number.isSafeInteger(Number(text))&&+text>=min?+text:null;
function dayOf(value){
 const parts=value?.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
 if(!parts)return '';
 const [,y,m,d]=parts.map(Number),date=new Date(Date.UTC(y,m-1,d));
 return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?date.toISOString().slice(0,10):'';
}

const boards=[['搜索',/^(?:搜索|搜索榜|搜索热门)(榜单|榜)?$/],['销量',/^(?:销量|销售|销量明星)(榜单|榜)?$/],['营销',/^(?:营销|营销明星)(榜单|榜)?$/],['热销新品',/^热销新品(榜单|榜)?$/]];
function rankingRows(row){
 let table;
 try{table=readBusinessTable(row.text,{maxChars:60000,maxRows:3000});}catch{return [];}
 const col=re=>table.header.findIndex(value=>re.test(value));
 const product=col(/^(?:天猫)?(?:商品|宝贝)(?:ID|编号)$/i),date=col(/^(?:日期|快照日期|统计日期|榜单日期|采集日期)$/);
 if(product<0||date<0)return [];
 const category=col(/^(?:类目|类目名称|品类)$/),days=col(/^上架天数(?:[（(]天[）)])?$/),kind=col(/^(?:榜单|来源榜单|榜单名称|榜单类型)$/);
 const rank=col(/^(?:排名|当前排名|榜单排名|名次)$/),window=col(/^(?:统计窗口|统计周期|时间窗口)$/);
 const wide=boards.map(([name])=>[name,col(new RegExp('^'+name+'(?:榜)?排名$'))]).filter(([,index])=>index>=0);
 const sold=col(/^(?:近7天|近7日|7天|7日)(?:成交件数|成交量|销量)$/);
 return table.rows.flatMap((values,i)=>{
  const item=values[product],day=dayOf(values[date]);
  if(!item||!day)return [];
  const named=boards.find(([,re])=>re.test(values[kind]))?.[0];
  const ranks=named&&rank>=0?[[named,rank]]:wide;
  return ranks.flatMap(([board,index])=>{
   const position=positiveInt(values[index]);
   return position?[{item,day,category:values[category]||'',window:values[window]||'',days:positiveInt(values[days],0),
    sold7d:positiveInt(values[sold],0),board,position,id:row.id,row:i+2}]:[];
  });
 });
}

// Use the selection center's defaults only for explicitly scoped snapshots.
// Join on day + category + window + item, never on a similar-looking title.
export function selectionSignals(goal,evidence){
 const {requested,excluded}=requestParts(goal);
 const scoped=/达摩盘|选品中心|搜索新品|单榜增长/.test(requested);
 const materials=evidence.filter(r=>r.kind==='table'&&(scoped||/达摩盘|选品中心/.test(r.title)));
 if(!materials.length||/达摩盘|选品中心/.test(excluded))return null;
 const rows=materials.flatMap(rankingRows);
 if(!rows.length)return null;
 const snapshots=new Map(),series=new Map(),latest=new Map();
 const key=(...parts)=>JSON.stringify(parts);
 const insert=(map,id,value)=>{if(!map.has(id))map.set(id,[]);map.get(id).push(value);};
 for(const row of rows){
  const {category,window,item,day,board}=row;
  insert(snapshots,key(category,window,item,day),row);
  insert(series,key(category,window,item,board),row);
  const scope=key(category,window,board);
  if(!latest.has(scope)||day>latest.get(scope))latest.set(scope,day);
 }
 const research=/搜索新品/.test(requested),growth=/单榜增长/.test(requested);
 const result={sourceRows:rows.length,scope:'仅限导入的有效榜单快照。排名改善不证明销量上涨，近七天成交不能除以上架天数。'};
 const customized=/自定义|改用|调为|排名.{0,6}\d|前\s*\d+|上架.{0,9}\d+/.test(requested);
 if(!/搜索新品/.test(excluded)&&(!growth||research)){
  const candidates=[];
  let unknownAge=0,ambiguous=0;
  for(const snapshot of snapshots.values()){
   const search=snapshot.filter(row=>row.board==='搜索');
   if(!search.length)continue;
   const row=search[0];
   if(row.day!==latest.get(key(row.category,row.window,'搜索')))continue;
   if(search.length!==1){ambiguous++;continue;}
   if(row.days===null)unknownAge++;
   if(!customized&&(row.days===null||row.days>120||row.position>30))continue;
   const extra=snapshot.filter(r=>['销量','营销'].includes(r.board)&&snapshot.filter(s=>s.board===r.board).length===1);
   candidates.push({search:row,sameDay:extra});
  }
  candidates.sort((a,b)=>a.search.position-b.search.position);
  result.newProducts={basis:customized?'按委托另核条件，仅列可比搜索记录。':'选品中心默认口径，取各范围最近搜索快照前 30、上架不超过 120 天。销量和营销只补充同日资料，候选仍待验证。',
   unknownAge,ambiguous,count:candidates.length,examples:candidates.slice(0,30)};
 }
 if(!/单榜增长/.test(excluded)&&(!research||growth)){
  const changes=[];let single=0,ambiguous=0;
  for(const seriesRows of series.values()){
   const ordered=seriesRows.sort((a,b)=>b.day.localeCompare(a.day));
   if(new Set(ordered.map(r=>r.day)).size!==ordered.length){ambiguous++;continue;}
   if(ordered.length===1){single++;continue;}
   const [current,previous]=ordered;
   changes.push({current,previous,rankImprovement:previous.position-current.position,
    sold7dChange:current.sold7d===null||previous.sold7d===null?null:current.sold7d-previous.sold7d});
  }
  result.history={basis:'同商品、同榜、同类目与窗口下的最近两次观测。保留改善、持平及下降，缺基期或同日重复则不计算。',single,ambiguous,
   count:changes.length,examples:changes.slice(0,30)};
 }
 return result.newProducts||result.history?result:null;
}
