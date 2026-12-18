// A running, read-only shortlist of cited products. Do not pass these
// heuristics to the analyst as facts or use them to finish a station.
const amount=/^(?:近\d+[日天]|本期)?(?:销量|销售量|销售件数|成交件数|支付件数|支付买家数|成交人数|成交量|交易总量|已售|已售件数)(?:[（(](?:件|人)[）)])?$/;
const money=/^(?:成交金额|支付金额|销售额|销售金额)(?:[（(]元[）)])?$/;
const clean=v=>String(v??'').normalize('NFKC').replace(/\s/g,'');
function lowerBound(v){
 const match=/^(\d+(?:\.\d+)?)(万|千|亿|[wW])?(?:[~～—–至-]\d+(?:\.\d+)?(?:万|千|亿|[wW])?)?\+?(?:件|人|元|单)?$/.exec(clean(v).replace(/(\d),(?=\d{3}(?:\D|$|,))/g,'$1'));
 if(match)return +match[1]*({万:10000,w:10000,W:10000,千:1000,亿:100000000}[match[2]]||1);
}

function checkFor(title){
 if(/大小号|大中小|多尺寸/.test(title)&&/洗菜盆|水槽|单槽/.test(title))
  return '先拆分尺寸和套餐，确认小号单槽的支付情况，再决定是否打样。'+(/带支架/.test(title)?'支架单独询价，核对加价接受度。':'');
 if(/单双(?:槽|三槽)/.test(title)&&/水槽|厨盆/.test(title))
  return '分开核对单槽、双槽和组合规格的报价与支付情况，确认目标槽型的实际需求。';
 if(/小号|小尺寸|小单槽|迷你|窄边|小户型/.test(title)&&/洗菜盆|水槽|单槽/.test(title))
  return '核对小柜体开孔尺寸、盆深和配件差价，分清裸槽与套装成交。';
 if(/水槽|厨盆|洗菜盆|单槽/.test(title))return '按槽体尺寸、材质和开孔方式对照，剔除低价配件的影响。';
 if(/增压|低水压/.test(title)&&/花洒|喷头/.test(title))return '与同价普通款做低水压出水对照，核实喷头单品成交。';
 if(/花洒|喷头/.test(title))return '拆分喷头、软管和整套配置，核对同配置的成交价与使用差异。';
 if(/龙头/.test(title))return '核对阀芯、安装孔距和接口适配，再比较同规格成交。';
 if(/地漏|排水|下水器/.test(title))return '按管径和安装深度分组，复核排水和防臭表现。';
 return '核对同规格实际成交价、配件构成与我方打样成本。';
}

export function productSignal({item,metrics,path,date,listed,retail,priceName,get,inScope,siteId}){
 if(!item||!['agent-browser-dmp','agent-browser-sycm','agent-browser-bi'].includes(siteId))return;
 const sale=metrics.find(([k])=>amount.test(clean(k)))||metrics.find(([k])=>money.test(clean(k)));
 const age=get(/^(?:已)?上架天数(?:[（(]天[）)])?$/)?.replace(/天$/,'').trim(),band=priceName&&/价带|价格带|价格区间/.test(priceName);
 const metric=sale?.[0],value=sale?.[1],floor=lowerBound(value);
 const shop=get(/^(?:所属)?店铺(?:名称|名)?$/);
 const id=get(/^(?:天猫)?(?:商品|宝贝)(?:编号|ID)$/i);
 const board=get(/^(?:来源)?榜单(?:名称|类型)?$/);
 const visits=get(/^访客数$/);
 const detail=[metric&&metric+' '+value,visits&&'访客数 '+visits,age&&'上架 '+age+' 天',listed&&'上新记录 '+listed,
  retail&&priceName+' '+retail,date||'统计期未标明'].filter(Boolean).join(' · ');
 const identity=JSON.stringify([id||item,shop]);
 const comparable=siteId!=='agent-browser-bi'&&path&&date&&/\d|昨日|本周|本月/.test(date)&&
  (board||siteId==='agent-browser-sycm'||age)&&retail&&metric&&inScope;
 // Different quoted prices do not establish the same price band.
 const group=JSON.stringify([siteId,path,date,board,priceName,retail,metric,comparable?'':identity]);
 let reason;
 if(!(floor>0)){
  reason=clean(value)==='0'?'可见值为 0，暂缓打样，跟踪后续是否有成交。':
   '未核实正向成交，先观察，不能仅凭上新、访问或排名打样。';
 }else{
  const why=siteId==='agent-browser-bi'?'已售的统计期需单独核对，不能归到上新窗口。':
   !date?'有成交线索，先核对统计期。':age?'同一商品有上架天数与期内成交，需排除在售时长差异。':
   band?'该价带有成交线索，仍需确认实际成交规格。':'有成交线索，仍需验证具体款式。';
  reason=why+checkFor(item);
 }
 return {group,identity,metric,floor,detail,reason,inScope,comparable};
}

export function screenProducts(records,excluded){
 const groups=new Map(),seen=new Set();
 for(const r of records){
  if(!r.signal)continue;
  const {group}=r.signal;
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push(r);
 }
 if(!groups.size)return;
 // Sort lower bounds only inside a single site, category, period, board,
 // band and unit. This is a checking order, not a claim of higher sales.
 const priority=r=>r.candidate&&r.signal.floor>0?0:r.signal.floor>0&&r.signal.inScope?1:r.signal.floor>0?2:3;
 const choices=[];
 for(const list of groups.values()){
  list.sort((a,b)=>priority(a)-priority(b)||(b.signal.floor??-1)-(a.signal.floor??-1));
  const first=list[0].signal;
  const leads=first.comparable&&first.floor>0&&list.some(r=>r.signal.identity!==first.identity&&
    r.signal.floor>=0&&first.floor>r.signal.floor)&&list.every(r=>!(r.signal.floor>first.floor));
  list.forEach((row,i)=>choices.push({row,i,leads:!i&&leads}));
 }
 choices.sort((a,b)=>priority(a.row)-priority(b.row)||a.i-b.i);
 const selected=[];
 for(const {row,leads} of choices){
  const signal=row.signal;
  if(seen.has(signal.identity))continue;
  seen.add(signal.identity);
  const review=signal.floor>0;
  const label=review?(signal.inScope?'优先核对':'待补证'):'暂缓';
  const compare=leads?'同组已读记录中，'+signal.metric+'下限靠前。':'';
  selected.push({row,card:{title:row.subject,label,
   detail:signal.detail,reason:compare+signal.reason,location:row.location}});
  if(selected.length===3)break;
 }
 const count=choices.length;
 return {selected,summary:{count,excluded,items:selected.map(v=>v.card)}};
}
