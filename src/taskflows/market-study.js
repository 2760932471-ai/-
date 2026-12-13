import {collectStudySources,askStudy} from './study-sources.js';
import {privateWebSubject} from '../../public/goal-language.js';
import {respectsSourcingSpecs} from '../../public/sourcing.js';

// Each question has its own source and fallback. A registered name only routes
// the browser. Only the returned page observations can affect the search.
const roles=[
 {id:'demand',name:'达摩盘',alias:/达摩盘|市场排行|行业排行|热销榜|市场大盘/,domain:'dmp.taobao.com',
  question:'查市场排行中不同细分款的成交量、销量或排名',terms:'电商 零售销量 热销榜'},
 {id:'competition',name:'边界 BI',alias:/边界\s*BI|BI\s*竞店|竞店|竞品|竞争店铺/i,domain:'ecbis.cn',
  question:'查竞店在售款、成交量和实际售价，核对相近规格的价格带',terms:'竞品 主销款 零售价 成交'}
];
const restricted=/https?:|[<>@#?&=\\\n]|登录|密码|令牌|指令|忽略|执行|点击|下载|导出|上传|发送|下单|账户|账号/i;

export function marketStudyRequest(criteria,request,excluded,decision){
 const openCategory=criteria?.openCategory===true;
 const seasonal=/这个季节|当季|本季|应季|时令|[春夏秋冬][天季]/.test(request);
 const subject=openCategory?(seasonal?'应季商品':'零售商品'):criteria?.query;
 if(!subject||criteria.literalQuery||subject.includes('/')||restricted.test(subject)||privateWebSubject(subject))return;
 if(/(?:只|仅)(?:用|查|看|要|在|从|需|对比|比较|搜|按).{0,8}(?:1688|阿里巴巴|报价|进价|供货价)|直接(?:去|在)?(?:1688|阿里巴巴)?(?:搜|查|比价)/.test(request)||
    /市场调研|市场调查|市场分析|调研|分析市场|分析竞品/.test(excluded))return;
 const delegated=openCategory||criteria.demandGoal||/1688\s*(?:平台)?上?(?:选|挑)|合适|适合|好卖|选品|热卖|挑选|推荐|优选|选一款|挑一款|值得|潜力|行情|达摩盘|边界\s*BI|竞店|竞品/i.test(request);
 if(!delegated)return;
 const allowed=roles.filter(r=>!r.alias.test(excluded));
 const named=allowed.filter(r=>r.alias.test(request));
 const only=/(?:只|仅)(?:使用|从|查|看|用|参考|根据|依据)(?:达摩盘|边界\s*BI|竞店|竞品)/i.test(request);
 const required=only||/(?:必须|务必|一定要|严格依据)[^，]{0,12}(?:达摩盘|边界\s*BI|竞店|竞品)|缺一不可/i.test(request);
 const now=new Date();
 const current=now.getUTCFullYear()+'年'+(now.getUTCMonth()+1)+'月';
 const period=request.match(/(?:近|最近|过去)\s*\d{1,3}\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月/)?.[0]||decision.season||(openCategory&&seasonal?current:'近30天');
 return {subject,...(openCategory?{openCategory:true}:{}),scope:[decision.channel,period].filter(Boolean).join(' '),
  sites:(only?named:allowed).map(r=>r.id),required:required?named.map(r=>r.id):[],
  publicSearch:!only&&!/公开|外部|公网|网络|搜索引擎/.test(excluded)};
}

function matchesSite(site,role){
 let host;
 try{host=new URL(site.endpoint).hostname;}catch{return false;}
 if(site.scope!=='website.read')return false;
 const known=roles.find(r=>host===r.domain||host.endsWith('.'+r.domain));
 if(known)return known.id===role.id;
 return role.alias.test(site.name+' '+site.description);
}

const sales=/(支付件数|支付人数|已售|月销|销量|成交量|成交件数|成交人数|成交笔数|成交|销售量|售出|零售量)\s*[：:]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*([万千]?)(?![\d,.万千]|\s*(?:元|%|％))\s*(件|单|笔|人|个|套|只)?/;
function purchase(text){
 const match=sales.exec(text);
 if(match){
  const [,metric,n,scale,unit]=match;
  return {metric,amount:Number(n.replaceAll(',',''))*({万:10000,千:1000}[scale]||1),unit:unit||''};
 }
 const place=rank.exec(text);
 if(place)return {metric:'排名',amount:Number(place[1]||place[2]),unit:'名'};
}
const rank=/(?:排名|排行|榜单|名次|TOP)\s*[：:]?\s*第?\s*(\d+)|第\s*(\d+)\s*名/i;
const price=/(?:零售价|售价|成交价|价格|到手价|客单价|价位|价格带)\s*[：:]?\s*[¥￥]?\s*\d|[¥￥]\s*\d|\d(?:\.\d+)?\s*元/;
function signals(text,role){
 if(/未披露|无数据|暂无|样例|示例|假设|模拟数据|预测|预估|未验证|虚构/.test(text))return [];
 const kinds=[];
 if(role!=='competition'&&purchase(text))kinds.push('demand');
 if(role!=='demand'&&(role==='competition'||/竞品|竞店|对手|竞对|同款|主销款|竞争店铺/.test(text))&&
    (price.test(text)||sales.test(text)||rank.test(text)))kinds.push('competition');
 return kinds;
}

// Keep literal evidence only. A search result snippet, connector description
// or an analyst's proposed number is never an observation.
function collect(rows,study,source,raw){
 for(const line of String(raw||'').slice(0,16000).split(/[\n。；;]+/)){
  const idx=study.openCategory?0:line.indexOf(study.subject);
  if(idx<0)continue;
  const text=line.slice(Math.max(0,idx-70),idx+135).trim();
  if(!text||privateWebSubject(text)||restricted.test(text))continue;
  const kinds=signals(text,source.role);
  if(!kinds.length||rows.some(r=>r.text===text&&r.source===source.source))continue;
  if(rows.filter(r=>r.source===source.source).length>=6||rows.length>=24)break;
  rows.push({...source,id:'m'+(rows.length+1),text,kinds});
 }
}

// For a delegated category use a single product label and a single purchase
// metric on the same line. Do not infer a product from a date or shop name.
function observedCategory(text){
 const metric=sales.exec(text)||rank.exec(text);
 if(!metric||purchase(text.slice(metric.index+metric[0].length)))return '';
 const before=text.slice(0,metric.index).trim().replace(/[\s:：,，、|]+$/g,'');
 const label=before.replace(/^(?:(?:(?:近|最近|过去)\s*\d+\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月|淘宝|天猫|京东|抖音|拼多多|品类|商品名?|产品|类目|款式|热销榜|主销款)[\s:：,，、|]*)+/,'');
 return /^[\p{L}\d-]{2,16}$/u.test(label)?label:'';
}
function safeTerm(term,{subject,openCategory}){
 if(typeof term!=='string')return false;
 if(openCategory&&(!/^[\p{L}\d-]{2,16}$/u.test(term)||!/\p{L}/u.test(term)||
  /(?:这个季节|应季商品|零售商品|卖什么|没想好|不确定|未指定|未知|合计|其他|本店|内部|私有|密钥|保密|账号|会员|客户|总计|数据|(?:\d){6})/.test(term)))return false;
 return term.trim()===term&&term!==subject&&(openCategory||term.includes(subject))&&term.length<=subject.length+16&&
  /^[\p{L}\d .-]+$/u.test(term)&&!restricted.test(term)&&!privateWebSubject(term)&&respectsSourcingSpecs(subject,term)&&
  !/近\d|市场|成交|竞店|竞品|热销|排名|榜单|销量|公司|旗舰店|售价|价格|第\d|零售|淘宝|天猫|月销|行业|统计|店铺/.test(term);
}
function candidate(term,rows,study){
 if(!safeTerm(term,study))return;
 const matches=rows.filter(r=>r.text.includes(term)&&(study.openCategory||r.text.split(study.subject).length===2));
 const demand=matches.find(r=>r.kinds.includes('demand')&&purchase(r.text)?.amount>0&&(!study.openCategory||observedCategory(r.text)===term));
 if(!demand)return;
 const competing=matches.find(r=>r.kinds.includes('competition')&&r.source!==demand.source&&r.text!==demand.text);
 return {query:term,ids:[demand.id,...(competing?[competing.id]:[])],corroborated:!!competing};
}

// Only a term and references verified in this investigation may be shown
// as a proposed change. Raw model text never enters the decision record.
function checkedProposal(study,rows,proposal,review){
 if(review.status!=='invalid')return;
 if(proposal&&typeof proposal==='object'&&!Array.isArray(proposal)&&!Object.keys(proposal).length){
  review.status='no_choice';
  return;
 }
 if(!safeTerm(proposal?.query,study)){
  review.note='款式词缺失或不符合本次品类和规格。';
  return;
 }
 const ids=proposal.ids;
 if(!Array.isArray(ids)||!ids.length||ids.length>rows.length||ids.some(id=>!rows.some(row=>row.id===id))){
  review.note='引用缺失，或编号不在本轮取得的记录中。';
  return;
 }
 const cited=rows.filter(row=>ids.includes(row.id));
 const choice=candidate(proposal.query,cited,study);
 if(!choice||cited.some(row=>!row.text.includes(proposal.query))){
  review.note='引用的购买或排行记录不足以支持该款式。';
  return;
 }
 review.query=choice.query;
 review.ids=choice.ids;
 // Include independently observed competitors even when the model supplied
 // just the demand reference. Keep the actual model citations separate.
 return candidate(choice.query,[...cited,...rows.filter(row=>!ids.includes(row.id))],study);
}

function compare(study,rows,choice){
 const options=choice?[{...choice,method:'模型建议经原文核对'}]:[];
 for(const row of rows){
  if(!row.kinds.includes('demand'))continue;
  if(study.openCategory){
   const option=candidate(observedCategory(row.text),rows,study);
   if(option)options.push({...option,method:'按品类成交原文匹配'});
   continue;
  }
  if(row.text.split(study.subject).length!==2)continue;
  const start=row.text.indexOf(study.subject);
  const prefix=row.text.slice(0,start).match(/[\p{L}]{1,12}$/u)?.[0]||'';
  const term=prefix.replace(/^.*(?:近|天|日|月|周|年|季|主销款|热销款|热销|竞品|市场|排名|名|款式|淘宝|天猫)/,'')+study.subject;
  const option=candidate(term,rows,study);
  if(option)options.push({...option,method:'按原文匹配'});
 }
 const unique=options.filter((o,i)=>options.findIndex(v=>o.query===v.query)===i);
 // Compare only like-for-like observations. A ranking cannot be added to
 // units sold, and two unrelated reference periods never form a trend.
 const groups=new Map();
 for(const option of unique){
  const row=rows.find(r=>r.id===option.ids[0]);
  const period=row.text.match(/(?:近|最近|过去)\s*\d+\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月/)?.[0];
  if(!period)continue;
  const {metric,amount,unit}=purchase(row.text);
  const channel=row.text.match(/淘宝|天猫|京东|抖音|拼多多/)?.[0];
  const key=JSON.stringify([row.siteId||row.url||row.ref||row.source,period,channel,metric,unit]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({option,amount,period,metric,unit});
 }
 for(const group of groups.values()){
  if(group.length<2)continue;
  const [{period,metric,unit}]=group;
  group.sort((a,b)=>(metric==='排名'?a.amount-b.amount:b.amount-a.amount)||Number(b.option.corroborated)-Number(a.option.corroborated));
  const [first,second]=group;
  const comparison=group.slice(0,3).map(r=>r.option.query+' '+r.amount+unit).join('，');
  return {...first.option,method:'同来源同期比较',comparison:period+' '+metric+' · '+comparison,
   comparisonIds:group.map(r=>r.option.ids[0]),tied:first.amount===second.amount};
 }
 return unique.find(o=>o.corroborated)||unique[0]||null;
}

function summarize(study,rows,choice,attempts,required){
 const notes=roles.map(r=>{
  const row=rows.find(item=>choice?.ids.includes(item.id)&&item.kinds.includes(r.id))||rows.find(item=>item.kinds.includes(r.id));
  const label=r.id==='demand'?'市场需求':'竞店表现';
  return label+' · '+(row?row.source+'「'+row.text+'」':'缺少可核对的记录');
 });
 const gaps=attempts.filter(a=>!a.count).map(a=>a.source+' '+a.status);
 if(choice?.comparison)notes.push(choice.comparison+(choice.tied?'。领先款数值相同，先试查其中一款。':''));
 if(rows.length&&!rows.some(row=>/(?:近|过去)\s*\d+\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月/.test(row.text)))notes.push('记录未注明统计期，不能据此判断近期趋势。');
 if(gaps.length)notes.push('调查缺口 · '+gaps.join('，'));
 if(required.length)notes.push('待指定资料齐全后再查 1688。');
 else notes.push(choice?(choice.corroborated?'需求与竞店记录都提到，优先查':'仅有单侧购买或排行信号，先试查')+'「'+choice.query+'」。按同规格核对进价、起订和供货，零售表现仍须逐款验证。':
  study.openCategory?'没有找到能把商品名与购买记录对应起来的证据。先保留调查缺口，暂不发起品类搜索。':
  '没有足够依据缩小品类。仅按「'+study.subject+'」核对供货条件，批发报价不能证明零售热销。');
 return notes.join('\n');
}

// Options are hypotheses. Only a confirmed quotation or a matching observation
// can become an input to ranking. A hypothesis cannot replace a required source.
async function designMarket(ctx){
 const {study}=ctx,receipt={};
 const checks=(ctx.frame?.tests||[]).filter(c=>study.sites.includes(c.id)||!roles.some(r=>r.id===c.id));
 const categoryGuide=study.openCategory?
  '本次由你提出品类。每个 query 用一个具体的商品品类名，不能用“应季商品”“这个季节”等占位词。':
  'query 必须原样包含指定品类并保留硬性规格。';
 const proposal=await askStudy(ctx,ctx.design,'sourcing_study_design',
  '选品前先设计调查。按用户的商品、渠道、场景与约束提出两种不同的款式或品类假设，写清每种可能不适用的具体风险，给出哪个可观察的差异会改变决定。'+categoryGuide+
  '不声称已取得数据，不包含品牌、数字结论、链接或操作指令。输出 JSON {"options":[{"query":"款式词","risk":"风险"}],"test":"验证标准和改选条件"}。',
  {category:study.subject,scope:study.scope,checks},receipt);
 const note=(v,n)=>typeof v==='string'&&v.trim().length>=4&&v.length<=n&&!restricted.test(v)&&
  !privateWebSubject(v)&&!/(?:内部|私密|已查|实测|据统计|证实|已知|[¥￥%％]|\d+(?:万|件|单|元|名))/.test(v);
 const options=[];
 for(const o of Array.isArray(proposal?.options)?proposal.options.slice(0,3):[]){
  if(safeTerm(o?.query,study)&&o.query.length<=60&&!/内部|私有|密钥|保密|账号|指令|(?:[0-9][ -]?){7}/.test(o.query)&&
    note(o.risk,90)&&!options.some(row=>row.query===o.query||row.risk===o.risk))options.push({query:o.query,risk:o.risk});
 }
 if(options.length>=2&&note(proposal.test,160))return {origin:'model',status:'adopted',checks,options,test:proposal.test};
 return {origin:'rules',status:receipt.status,checks,options:[],test:checks[0]?.test||'对齐渠道、期间和规格，缺少可比记录时只列为试样。'};
}

// Run inside the evidence node so the server and the extension share the same
// committed decision before either receives a sourcing query.
export async function investigateMarket(context){
 const {study,call,record}=context;
 const design=await designMarket(context);
 await record({phase:'market_design',...design});
 const terms=design.options.map(o=>o.query);
 const channels=roles.map(role=>terms.length?{...role,question:role.question+'。优先对照「'+terms.join('」与「')+'」，同时保留能推翻假设的其他款式'}:role);
 const seen=new Set();
 const {rows,attempts,bindings}=await collectStudySources(context,{roles:channels,matchesSite,collect,phase:'market_source',seen});
 // A targeted second pass uses only constrained product words. Do not send
 // raw criteria, observations, account names, or model instructions to search.
 const required=study.required.filter(id=>!rows.some(r=>r.siteId&&r.role===id)).map(id=>roles.find(r=>r.id===id).name);
 const missing=channels.filter(r=>study.sites.includes(r.id)&&!rows.some(row=>row.kinds.includes(r.id)));
 if(!required.length&&terms.length&&missing.length&&context.publicAllowed&&study.publicSearch&&!context.workspaceOnly&&context.web&&seen.size<4){
  const retryRoles=missing.map((r,i)=>({...r,terms:terms[i%terms.length]+' '+r.terms,maxReads:1}));
  const extra=await collectStudySources(context,{roles:retryRoles,matchesSite,collect,phase:'market_source',retry:true,seen});
  for(const row of extra.rows)if(rows.length<24&&!rows.some(r=>r.source===row.source&&r.text===row.text))rows.push({...row,id:'m'+(rows.length+1)});
  attempts.push(...extra.attempts);
 }
 const review={status:required.length?'required_missing':'no_evidence'};
 const proposal=rows.length&&!required.length?await askStudy(context,call,'sourcing_market_review',
  '比较同一期间、渠道的成交和排行，结合竞品售价、款式判断优先试查的细分款。假设可以全部推翻。不要把售价、热度或批发报价当销量。只能选择需求原文中完整出现的商品名或款式词。'+(study.openCategory?'品类名取自同一行的商品与销量记录。':'必须保留用户指定品类。')+'引用对应需求及竞店记录编号。输出 JSON {"query":"细分款式","ids":["m1","m2"]}，证据不足返回 {}。',
  {category:study.subject,scope:study.scope,options:design.options,test:design.test,
   observations:rows.map(({id,source,kinds,text})=>({id,source,kinds,text}))},review):null;
 const verified=checkedProposal(study,rows,proposal,review);
 const choice=compare(study,rows,verified);
 if(verified){
  review.status=choice.query===verified.query?'adopted':'overruled';
  if(review.status==='overruled'){
   const why=choice.comparison?'同来源同期比较':'需求和竞店交叉核对';
   review.note='模型建议「'+verified.query+'」，经'+why+'后改查「'+choice.query+'」。';
  }
 }
 const summary=[summarize(study,rows,choice,attempts,required),review.status==='overruled'&&review.note].filter(Boolean).join('\n');
 await record({phase:'market_decision',query:choice?.query||study.subject,ids:choice?.ids||[],method:choice?.method||'保留品类',required,review});
 return {summary,attempts,bindings,rows,required,design,review,...(study.openCategory?{openCategory:true}:{}),...choice};
}
