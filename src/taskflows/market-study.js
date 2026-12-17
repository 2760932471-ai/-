import {collectStudySources,askStudy,studyText,studyChecks,studyCatalog,comparisonTopic,sourceLimit,definiteRequests} from './study-sources.js';
import {privateWebSubject,requestParts,requestedWebUrls} from '../../public/goal-language.js';
import {respectsSourcingSpecs,isSourcingQuery,serviceMismatch} from '../../public/sourcing.js';
import {reportRoles as namedSources,builtinReport,eligibleReport,matchCustomReport} from '../workforce/report-routing.js';

const restricted=/https?:|[<>@#?&=\\\n]|登录|密码|令牌|指令|忽略|执行|点击|下载|导出|上传|发送|下单|账户|账号/i;

// A request to check procurement alone must cover planning, study and the
// downstream review stage. It must not suppress the requested 1688 search.
export function procurementOnly(request,excluded=''){
 return excluded.split('，').some(c=>/^(?:做|进行|再做)?(?:市场)?(?:调查|调研|分析市场|市场分析)(?:了|工作)?$/.test(c))||
  /直接(?:去|在)?(?:1688|阿里巴巴)?(?:搜|查|比价)/.test(request)||
  /(?:只|仅)(?:用|查|看|要|在|从|需|对比|比较|搜|按)[^，]{0,8}(?:1688|阿里巴巴|报价|进价|供货价)/.test(request);
}

export function marketStudyRequest(criteria,request,excluded,decision){
 const openCategory=criteria?.openCategory===true;
 const seasonal=/这个季节|当季|本季|应季|时令|[春夏秋冬][天季]/.test(request);
 const subject=openCategory?(seasonal?'应季商品':'零售商品'):criteria?.query;
 if(!subject||criteria.literalQuery||subject.includes('/')||restricted.test(subject)||privateWebSubject(subject))return;
 const noResearch=procurementOnly(request,excluded);
 if(!openCategory&&noResearch)return;
 const delegated=openCategory||criteria.demandGoal||/1688\s*(?:平台)?上?(?:选|挑)|合适|适合|好卖|选品|热卖|挑选|推荐|优选|选一款|挑一款|值得|潜力|行情|达摩盘|生意参谋|蝉妈妈|chanmama|边界\s*BI|竞店|竞品/i.test(request);
 if(!delegated)return;
 const avoidCompetition=comparisonTopic.test(excluded.replace(/边界\s*BI/ig,''));
 const demands=definiteRequests(request);
 const competition=!avoidCompetition&&comparisonTopic.test(demands);
 const named=namedSources.filter(r=>r.named.test(demands)&&!r.named.test(excluded)&&!(avoidCompetition&&r.id==='competition'));
 const only=sourceLimit(demands);
 const mandatory=role=>demands.split('，').some(c=>role.named.test(c)&&/必须|务必|一定要|严格依据|缺一不可/.test(c));
 const required=named.filter(r=>mandatory(r)||only&&r.named.test(only)).map(r=>r.id);
 const verifiedOnly=/(?:必须|务必|只选|仅选|只要|要求|一定要|严格依据|只按|仅按).{0,12}(?:销量|热销|真实成交|购买记录|排行|确切数据)|(?:按|依据|根据)(?:近期|近\d+天)?真实(?:销量|成交|购买记录)|(?:没有|无).{0,8}(?:证据|数据|销量).{0,6}(?:不选|停止|暂停)/.test(demands);
 const requireSales=verifiedOnly&&/(?:销量|成交|购买记录)/.test(demands)&&!/(?:排名|排行|榜单)/.test(demands);
 const salesFirst=/(?:销量|成交量|购买量|销量排名)(?:优先|最高|为主|第一|最重要|越高越好)|(?:优先(?:按|看|考虑|比较)?|只按|按).{0,4}(?:销量|成交量|购买量)(?:选|排序|挑|决定|，|$)/.test(demands);
 const needDemand=verifiedOnly||/真实需求|市场需求|成交量|销量|热销排行|热销榜/.test(demands);
 const research=!!(needDemand||competition||named.length||/调研|调查|查(?:一查|看)?(?:行情|市场|需求|销量|榜单)|热销排行|最近.*(?:好卖|卖得好)|哪些.*热销/.test(demands));
 const now=new Date();
 const current=now.getUTCFullYear()+'年'+(now.getUTCMonth()+1)+'月';
 const period=request.match(/(?:近|最近|过去)\s*\d{1,3}\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月/)?.[0]||decision.season||(openCategory&&seasonal?current:'近30天');
 return {subject,...(openCategory?{openCategory:true}:{}),scope:[decision.channel,period].filter(Boolean).join(' '),
  sites:named.map(r=>r.id),required,competition,avoidCompetition,verifiedOnly,needDemand,research,excluded,...(salesFirst?{salesFirst}:{}),...(requireSales?{requireSales}:{}),
  ...(only?{only}:{}),...(noResearch?{noResearch:true}:{}),
  preferDemand:!!criteria.demandGoal,publicSearch:!noResearch&&!only&&!/公开|外部|公网|网络|搜索引擎/.test(excluded)};
}

function matchesSite(site,role){
 let host;
 try{host=new URL(site.endpoint).hostname;}catch{return false;}
 if(site.scope!=='website.read'||!eligibleReport(site,role.excluded||'')||
   role.avoidCompetition&&comparisonTopic.test(site.name+' '+site.description))return false;
 if(role.only&&!role.only.includes(site.name)&&!role.named?.test(role.only))return false;
 if(site.custom)return role.siteId===site.id&&(role.namedBookmark||!site.loginRequired);
 if(site.loginRequired&&!role.explicit)return false;
 if(role.siteId)return site.id===role.siteId;
 const known=namedSources.find(r=>host===r.domain||host.endsWith('.'+r.domain));
 if(known)return known.id===role.id;
 return !!role.alias?.test(site.name+' '+site.description);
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
function signals(text,role,requireSales){
 const kinds=[];
 const record=purchase(text);
 if(role==='traffic'&&(record||/(?:关键词|搜索词|搜索量|搜索人数|搜索指数|搜索热度|访客数|加购人数|支付金额|转化率|成交金额|交易额|销售额)\s*[：:]?\s*[¥￥]?\d/.test(text)))kinds.push('traffic');
 if(role!=='competition'&&record&&(!requireSales||record.metric!=='排名'))kinds.push('demand');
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
  if(!text||privateWebSubject(text)||restricted.test(text)||serviceMismatch({title:text},study.subject)||
    /未披露|无数据|暂无|样例|示例|假设|模拟数据|预测|预估|未验证|虚构/.test(text))continue;
  if(study.avoidCompetition&&comparisonTopic.test(text))continue;
  const anchored=study.openCategory?study.terms?.some(t=>text.includes(t)):text.includes(study.subject);
  // An unconstrained ranking can be for apps, creators or other unrelated
  // topics. A public page needs a product anchor or a measured sale.
  if(study.openCategory&&source.url&&!source.siteId&&!anchored&&(!sales.test(text)||!observedCategory(text)))continue;
  // The external board shows estimated ranges, never a measured sale.
  // Keep the original row and do not feed a range endpoint into purchase().
  const external=source.siteId==='agent-browser-chanmama';
  const kinds=external?['external']:signals(text,source.role,study.requireSales);
  // A matched, attributable qualitative observation may guide a trial. It
  // cannot be promoted to a sale count or a market ranking.
  for(const c of study.checks||[]){
   if(external||source.role&&source.role!==c.id||kinds.includes(c.id)||['competition','demand'].includes(c.id))continue;
   if(anchored&&c.terms?.split(/[ 、]+/).some(word=>word.length>=2&&text.includes(word)))kinds.push(c.id);
  }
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
 const label=before.replace(/^(?:(?:(?:近|最近|过去)\s*\d+\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月|淘宝|天猫|京东|抖音|拼多多|品类|(?:商品|产品|宝贝)(?:名称|标题|名)?|类目|款式|热销榜|主销款)[\s:：,，、|]*)+/,'');
 return /^[\p{L}\d-]{2,16}$/u.test(label)?label:'';
}
function safeTerm(term,{subject,openCategory}){
 if(!isSourcingQuery(term)||serviceMismatch({title:term},subject))return false;
 if(openCategory&&(!/^[\p{L}\d -]{2,24}$/u.test(term)||!/\p{L}/u.test(term)||
  /(?:这个季节|应季商品|零售商品|卖什么|没想好|不确定|未指定|未知|合计|其他|本店|内部|私有|密钥|保密|账号|会员|客户|总计|数据|(?:\d){6})/.test(term)))return false;
 return term.trim()===term&&term!==subject&&(openCategory||term.includes(subject))&&term.length<=(openCategory?24:subject.length+16)&&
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

// A volume comparison is evidence, not an objective for every brief. Keep
// an analyst's alternative only when a criterion set before retrieval is
// actually present in a cited observation about the selected product.
function supportsTradeoff(study,design,rows,choice,proposal){
 if(!choice||study.salesFirst||design.origin!=='model')return;
 const reason=plainClaim(proposal?.reason);
 if(!reason)return;
 return rows.find(row=>proposal.ids.includes(row.id)&&row.text.includes(choice.query)&&design.checks.some(check=>
  !['demand','competition','supply'].includes(check.id)&&row.kinds.includes(check.id)&&
  check.terms?.split(/[ 、]+/).some(word=>word.length>=2&&!choice.query.includes(word)&&!/(?:销量|热销|成交|购买|排行|排名)/.test(word)&&
   reason.includes(word)&&row.text.includes(word))));
}

function compare(study,rows,choice,support){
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
  if(support&&!group.some(r=>r.option.query===choice.query))continue;
  const selected=support?choice:first.option;
  return {...selected,method:support?'按本次判断标准复核':'同来源同期比较',comparison:period+' '+metric+' · '+comparison,
   comparisonIds:group.map(r=>r.option.ids[0]),tied:!support&&first.amount===second.amount};
 }
 return support?{...choice,method:'按本次判断标准复核'}:unique.find(o=>o.corroborated)||unique[0]||null;
}

const plainClaim=(value,limit=180)=>{
 const text=studyText(value,limit);
 return text.length>=4&&!/(?:已查|实测表明|据统计|证实|事实证明|销量(?:暴|大)?涨|必爆|稳赚|[¥￥%％]|\d+(?:万|件|单|元|名))/.test(text)?text:'';
};
const demandCheck={id:'demand',name:'购买线索',question:'哪些商品有同渠道、近期的购买线索？',test:'核对商品名称、日期和成交口径，区分零售成交与批发价。',terms:'电商 零售销量 热销榜'};
const trafficCheck={id:'traffic',name:'搜索与转化',question:'搜索需求与成交表现是否一致？',test:'区分搜索指数、访客数、支付人数与转化率，不把热度当销量。',terms:'搜索词 搜索人数 支付 转化率',publicSearch:false};
const externalCheck={id:'external',name:'站外商品线索',question:'商品榜中哪些款式有值得验证的渠道表现？',test:'保留昨日销量和各渠道销量的预估区间，不以此判断站内成交。',terms:'昨日销量 直播销量 视频销量 商品卡销量',publicSearch:false};
const rivalCheck={id:'competition',name:'竞品对照',question:'可比商品的实际售价和规格如何？',test:'只在渠道、日期和规格相近时对照价格。',terms:'竞品 主销款 零售价 成交'};

// A test is a proposal, never a measured sale. Keep numeric trial conditions
// out of the evidence parser and out of claims about previous performance.
function proposalField(input,limit,{trial=false,min=4}={}){
 const value=Array.isArray(input)&&input.length<=8&&input.every(v=>typeof v==='string')?input.join('。'):input;
 if(typeof value!=='string')return {problem:value==null?'缺失':'应为文本'};
 const line=value.replace(/\s+/gu,' ').trim();
 // Normalize only numeric comparators in the trial description. Actual
 // markup, browser commands and URLs still go through the usual checks.
 const text=trial?line.replace(/(?:>=|≥)\s*(?=\d)/g,'不低于').replace(/(?:<=|≤)\s*(?=\d)/g,'不超过')
  .replace(/>\s*(?=\d)/g,'高于').replace(/<\s*(?=\d)/g,'低于'):line;
 if(text.length<min||/^(?:无|暂无|不明|未知|待定|不详|无风险|风险|试验或改选条件|依据与取舍)[。.]?$/.test(text))return {problem:'过短或仅有占位文本'};
 if(text.length>limit)return {problem:'超过 '+limit+' 字'};
 if(!studyText(text,limit)||/[\x00-\x1f\x7f]|(?:sk-|ghp_)[A-Za-z0-9_-]{6,}/.test(text))return {problem:'含链接、敏感信息或操作指令'};
 if(/已查|实测表明|据统计|(?<!未)(?<!无法)证实|事实证明|销量(?:暴|大)?涨|必爆|稳赚/.test(text))return {problem:'含未经核实的断言'};
 for(const part of text.split(/[。；;\n]/)){
  if(!/[¥￥%％]|\d\s*(?:万|件|单|元|名)/.test(part))continue;
  if(!trial||!/(?:若|如果|假设|计划|拟|建议|先|试卖|试销|拿样|取样|打样|测试|对比|控制在|不超过|预算|上限|阈值|目标|一旦|低于|高于|超过|不足|则|就改选)/.test(part)||
     /(?:已售|售出|月销|热销|销量|成交|卖出|已达|已超|实际|增长|同比|环比|据统计|排名).{0,10}\d/.test(part))
   return {problem:'含未经核实的数据，请仅写试验条件'};
 }
 return {value:text};
}
function proposalQuery(raw){
 // Keep a qualifier and all supplied specs. Do not extract fragments of URLs,
 // multiple products, or instructions and turn them into a search term.
 return typeof raw==='string'?raw.trim().replace(/[（(]([\p{L}\d -]+)[）)]$/u,' $1').replace(/[ \t]+/g,' ').trim():'';
}
function validateDesign(proposal,study,catalog,receipt){
 const rawOptions=Array.isArray(proposal?.options)?proposal.options:[];
 const options=[],notes=[];
 for(const o of rawOptions.slice(0,4)){
  const query=proposalQuery(o?.query);
  if(!safeTerm(query,study)||/^(?:商品名|具体商品名|商品名称|实物商品名)$/.test(query)||/(?:内部|私有|密钥|保密|账号|指令|(?:[0-9][ -]?){7})/.test(query)){
   notes.push('query 缺失或不符合实物商品和规格要求');continue;
  }
  const risk=proposalField(o?.risk,260,{min:2}),why=proposalField(o?.reason,360);
  if(!risk.value){notes.push('risk '+risk.problem);continue;}
  if(!options.some(item=>item.query===query))options.push({query,risk:risk.value,...(why.value?{reason:why.value}:{})});
 }
 const testField=proposalField(proposal?.test,800,{trial:true});
 const explanation=proposalField(proposal?.reason,600);
 const custom=studyChecks(proposal?.checks,{catalog,avoidCompetition:study.avoidCompetition});
 const requested=proposal?.strategy;
 const direct=requested==='direct'&&!study.openCategory;
 const research=requested==='research'&&!study.noResearch;
 const test=testField.value||(!proposal?.test&&research&&custom?.length?proposalField(custom[0].test,180,{trial:true}).value:'');
 const named=options.find(o=>o.query===proposalQuery(proposal?.preferred));
 const preferred=named||options[0];
 const reason=explanation.value||preferred?.reason;
 // A general comparison does not justify picking the first of several products.
 const unambiguous=named||study.openCategory&&options.length===1&&!proposal?.preferred;
 if(preferred&&!preferred.reason&&reason&&unambiguous)preferred.reason=reason;
 const issues=[];
 if(!test&&!direct)issues.push('test '+testField.problem);
 if(!reason&&options.length<2)issues.push('reason '+explanation.problem);
 if(study.openCategory&&!options.length&&!(research&&custom?.length)){
  issues.push('options 没有可用商品'+(notes.length?'（'+[...new Set(notes)].join('、')+'）':''));
  if(research)issues.push('checks 没有可执行的核验问题');
 }
 if(study.openCategory&&preferred&&!preferred.reason&&!research)issues.push('首选商品缺少试样理由，请补充 options 中的 reason');
 const accepted=!!proposal&&issues.length===0;
 const validation=receipt.status==='invalid'&&!accepted?(receipt.problem||issues.join('，')):undefined;
 return {accepted,options,preferred,test,reason:reason||'',custom,requested,validation};
}

function requestedSites(ctx){
 const {study,request}=ctx;
 const requested=definiteRequests(requestParts(request).requested);
 const bookmark=matchCustomReport(ctx.sites,requested,requestedWebUrls(request)).site;
 return ctx.sites.filter(s=>s.scope==='website.read'&&s.name&&(s.custom?s===bookmark:requested.includes(s.name))&&eligibleReport(s,study.excluded||'')&&
  (!study.only||study.only.includes(s.name))&&!(study.avoidCompetition&&comparisonTopic.test(s.name+' '+s.description)));
}

// Ask for an actionable decision and the minimum evidence that could change
// it. An option is a falsifiable product idea, never an observed market fact.
export async function designMarket(ctx,correction){
 const {study}=ctx,receipt={};
 const catalog=studyCatalog(ctx);
 const named=requestedSites(ctx);
 const constraints={
  allowPublic:!!(ctx.publicAllowed&&study.publicSearch&&!ctx.workspaceOnly),
  required:study.required.map(id=>namedSources.find(r=>r.id===id)?.name),
  requested:named.map(s=>s.name),avoidCompetition:study.avoidCompetition,verifiedOnly:study.verifiedOnly
 };
 const proposal=await askStudy(ctx,ctx.design,'sourcing_study_design',
  '先用商业判断回答本次任务，判断用户究竟要做什么决定，什么信息会改变选择。独立考虑日期、适用人群、具体场景、使用门槛、售后和可验证性，只保留与此目标有关的因素。'+
  '按需选 strategy。direct 为按现有要求直接核对供货，sample 为提出可逆的试卖方案，research 为补查能改变选择的资料。没有理由就不查竞品，不套固定网站。'+
  '品类未定时自主比较具体实物和替代选项，在 preferred 写首选的 query。reason 写明取舍，risk 说明不适用情形，test 说明如何拿样验证以及何时改选。'+
  '例如要看新近表现应找有时间的购买信号。没有可靠数据仍可建议小试，不能声称已经热销或编造事实、数字和网站。'+
  (study.openCategory?'query 只填短的实物商品名，不能填任务描述、做图或摄影服务。':'query 必须原样包含用户的品类和硬性规格。')+
  '若某项可核对的商品特征会改变试样选择，在 feature 填一个简短的正向特征词，并在 reason 中解释为何优先考虑它。它只是试样偏好，不能替代用户指定的优先条件。没有则省略。'+
  '可提零至四个必要问题，id 用简短英文，terms 为本次相关的公开关键词。siteId 只从可用目录选，未提供则按允许范围查公开正文，不允许公开搜索时 publicSearch 为 false。'+
  'reason、test 各不超过 140 字。只在 test 写计划试样的数量和假设门槛，说明什么结果会改选。每个字段只写一行纯文本。options 最多四项，每项必须写 query、reason、risk。'+
  '不要写示例占位值、网址或声称已有销量。未定品类先提出可试样的具体商品，query 用 2 至 24 字，不加括号。检查项的 terms 只用空格分隔。'+
  (correction?'上次设计未通过，请按用户消息中的 correction 重新给出完整简短方案，保留用户约束。':'')+
  '输出 JSON {"strategy":"direct|sample|research","reason":"依据与取舍","feature":"可选特征词","preferred":"商品名","options":[{"query":"商品名","reason":"具体使用场景与选择理由","risk":"风险"}],"test":"试验或改选条件","checks":[{"id":"英文标识","name":"问题简称","question":"要查什么？","test":"怎么判断","terms":"关键词","siteId":"可选","publicSearch":true}]}。',
  {correction,...(ctx.muyajuProcess?{muyajuProcess:ctx.muyajuProcess}:{}),category:study.subject,openCategory:!!study.openCategory,scope:study.scope,sites:catalog,constraints,
   materials:(study.only?[]:ctx.local).slice(0,6).map(r=>studyText(r.source,100)).filter(Boolean),priorMethods:ctx.priorMethods},receipt);
 const {accepted,options,preferred,test,reason,custom,requested,validation}=validateDesign(proposal,study,catalog,receipt);
 const term=studyText(proposal?.feature,18);
 const feature=term&&/^[\p{L}\d.-]{2,18}$/u.test(term)&&reason.includes(term)&&
  !study.excluded?.includes(term)&&!/(?:不要|不选|避免|排除|不建议|不需要|舍弃|放弃|不能|不适合)/.test(reason.split(term)[0].slice(-6))?term:null;
 const autonomous=accepted&&['research','direct','sample'].includes(requested);
 // Prefer authorized in-workspace evidence for delegated selection. A
 // quote-only, local, named, optional or unrelated task keeps its scope.
 const proactive=ctx.preferReports&&!autonomous&&!study.skipDefaultReports&&!study.noResearch&&!ctx.workspaceOnly&&!study.only&&!study.sites.length&&!named.length&&
  !/可选|酌情|如有需要|必要时|按需|不强制/.test(ctx.request)&&!study.excluded?.match(/浏览器|网站|业务报表/);
 const defaults=proactive?ctx.sites.filter(s=>{
  const role=builtinReport(s.id);
  return role&&role.id!=='external'&&s.ready&&!s.loginRequired&&eligibleReport(s,study.excluded||'')&&
   (role.id!=='competition'||!study.avoidCompetition&&(study.competition||study.openCategory));
 }):[];
 const mustLook=study.research||study.only||named.length||defaults.length;
 const strategy=study.noResearch?'sample':mustLook?'research':autonomous?(study.openCategory&&requested==='direct'?'sample':requested):
  study.openCategory||study.preferDemand||study.subject&&(/合适|适合|卖得|好卖|热销|需求/.test(ctx.request)||ctx.local.length)?'research':'direct';
 const checks=strategy==='research'&&accepted&&custom?custom.slice():[];
 const requestedIds=new Set(study.sites);
 for(const site of defaults)requestedIds.add(builtinReport(site.id).id);
 if(study.competition)requestedIds.add('competition');
 if(study.needDemand)requestedIds.add('demand');
 // Explicit requirements and exclusions override the model. A known site
 // that is not configured is mentioned only when the user actually named it.
 if(strategy==='research'){
  if(!checks.length&&!study.only&&!requestedIds.size)checks.push({...demandCheck});
  for(const id of requestedIds){
   const site={...namedSources.find(r=>r.id===id),explicit:study.sites.includes(id)};
   const existing=checks.find(c=>c.id===id||c.siteId&&ctx.sites.some(s=>s.id===c.siteId&&matchesSite(s,site)));
   const spec=id==='demand'?demandCheck:id==='traffic'?trafficCheck:id==='external'?externalCheck:rivalCheck;
   if(!existing)checks.push({...spec});
   else if(study.sites.includes(id)||defaults.some(s=>builtinReport(s.id).id===id)){
    existing.id=id;
    if(!ctx.sites.some(s=>s.id===existing.siteId&&matchesSite(s,site)))delete existing.siteId;
   }
  }
  for(const site of named){
   if(checks.some(c=>c.siteId===site.id||namedSources.some(r=>r.id===c.id&&matchesSite(site,{...r,explicit:true}))))continue;
   checks.push({...demandCheck,id:'site'+checks.length,name:site.name,siteId:site.id,siteName:site.name,publicSearch:false});
  }
 }
 const fallback=strategy==='direct'?'先核对用户指定的商品与采购条件，现有目标可以直接查报价。':
  strategy==='sample'?'先用少量样品核实需求和使用风险。':'先找与本次目标相关的可核对资料，批发报价只能用于判断供货。';
 const criteria=checks.length?checks:[{id:'supply',name:'采购条件',question:'哪款更符合本次采购要求？',test:accepted&&test||'按同规格核实报价、起订和交付条件。'}];
 return {origin:accepted?'model':'rules',status:accepted?'adopted':receipt.status,strategy,
  ...(validation?{validation}:{}),...(correction?{correction}:{}),reason:accepted&&reason||fallback,...(accepted&&feature?{feature}:{}),checks:criteria,options:accepted?options:[],preferred:accepted?preferred?.query:undefined,
  test:accepted&&test||criteria[0].test};
}

function studyRoutes(ctx,design){
 const {study,sites}=ctx;
 if(design.strategy!=='research')return [];
 const terms=design.options.map(o=>o.query);
 const bookmark=requestedSites(ctx).find(s=>s.custom);
 return design.checks.map(check=>{
  const known=namedSources.find(r=>r.id===check.id);
  const explicit=study.sites.includes(check.id);
  const role=known&&{...known,explicit,only:study.only,excluded:study.excluded,avoidCompetition:study.avoidCompetition};
  const preset=role&&!check.siteId&&!role.named.test(study.excluded)&&(explicit||!study.only&&(design.origin==='rules'||ctx.preferReports))&&
   (explicit||sites.some(site=>site.ready&&matchesSite(site,role)&&!study.excluded?.includes(site.name)));
  const focus=terms.length?' 可对照「'+terms.join('」「')+'」，保留反例。':'';
  const query=[study.openCategory&&terms.length?design.preferred:study.subject,study.scope,check.terms].filter(Boolean).join(' ');
  return {...(preset?role:{}),...check,explicit,namedBookmark:!!bookmark&&check.siteId===bookmark.id,only:study.only,excluded:study.excluded,avoidCompetition:study.avoidCompetition,
   name:explicit?role.name:check.name,query,
   skipBrowser:!preset&&!check.siteId,publicName:'公开资料 · '+check.name,
   browserQuestion:'只读查询「'+study.subject+'」'+study.scope+'。'+check.question+check.test+focus+'逐条摘录含商品名称与日期的原文，不修改页面或导出数据。'};
 });
}

function summarize(study,design,rows,choice,attempts,required,review){
 const notes=[design.reason];
 if(rows.some(row=>row.siteId==='agent-browser-chanmama'))notes.push('蝉妈妈销量为站外预估，仅作选品线索，未计入真实成交比较。');
 if(design.validation)notes.push('模型方案未通过核验 · '+design.validation);
 for(const row of rows.filter(r=>choice?.ids?.includes(r.id)).slice(0,3)){
  notes.push('['+row.id+'] '+row.source+'「'+row.text+'」');
 }
 if(choice?.comparison)notes.push(choice.comparison+(choice.tied?'。领先款数值相同，先试查其中一款。':''));
 if(rows.length&&!rows.some(row=>/(?:近|过去)\s*\d+\s*(?:天|日|周|个月)|20\d\d年\d{1,2}月/.test(row.text)))notes.push('记录未注明统计期，不能据此判断近期趋势。');
 const gaps=attempts.filter(a=>!a.count).map(a=>a.source+' '+a.status);
 if(gaps.length)notes.push('调查缺口 · '+gaps.join('，'));
 if(review.status==='rejected')notes.push('本轮候选都不合适，暂不查货或制作图片。');
 else if(required.length)notes.push('待指定资料齐全后再查 1688。');
 else if(choice?.tentative){
  notes.push('先试查「'+choice.query+'」。'+(choice.reason!==design.reason?choice.reason||'':'')+'这是待验证的方向，未证实近期热销或盈利。');
  if(choice.risk)notes.push('主要风险 · '+choice.risk);
 }else if(choice){
  const basis=choice.method==='按本次判断标准复核'?'综合本次判断标准和购买记录':'根据可核对的购买或排行记录';
  notes.push(basis+'，优先查「'+choice.query+'」。零售表现仍须逐款验证。');
 }else if(study.openCategory){
  notes.push('还没有可验证的实物商品方向，暂不发起 1688 搜索。');
 }else{
  notes.push('按「'+study.subject+'」核对供货条件，批发报价不能证明零售热销。');
 }
 notes.push('验证方法 · '+design.test);
 return notes.join('\n');
}

function requiredSources(ctx,channels,rows){
 const {study}=ctx;
 const names=[];
 for(const id of study.required){
  if(!rows.some(r=>r.siteId&&r.role===id&&r.kinds.includes(id)))names.push(namedSources.find(r=>r.id===id)?.name||id);
 }
 for(const site of requestedSites(ctx)){
  const mandatory=study.only||requestParts(ctx.request).requested.split('，').some(s=>s.includes(site.name)&&/必须|一定要|务必|严格依据|缺一不可/.test(s));
  if(mandatory&&!rows.some(row=>row.siteId===site.id))names.push(site.name);
 }
 if(study.only&&!study.required.length&&!channels.some(r=>r.siteId&&rows.some(row=>row.siteId===r.siteId)))names.push(study.only);
 return [...new Set(names)];
}
function pilotChoice(design,rows,review){
 const preferred=design.options.find(o=>o.query===review?.query)||design.options.find(o=>o.query===design.preferred);
 if(!preferred||!preferred.reason||!design.test)return;
 const matches=rows.filter(r=>r.text.includes(preferred.query));
 if(matches.some(r=>purchase(r.text)?.amount===0))return;
 const ids=matches.filter(r=>review?.ids?.includes(r.id)).map(r=>r.id);
 return {...preferred,ids,tentative:true,method:ids.length?'结合相关原文试查，销量待核实':'按使用场景试查，销量待核实'};
}

export async function investigateMarket(context){
 const only=sourceLimit(definiteRequests(requestParts(context.request).requested),context.sites);
 if(only&&!context.study.only)context={...context,study:{...context.study,only,publicSearch:false}};
 const {study,call,record}=context;
 let design=await designMarket(context);
 // A named product already has a usable lookup. Preserve the remaining
 // budget for required sites and login recovery in that case.
 if(study.openCategory&&design.validation&&context.repairDesign){
  const fixed=await designMarket({...context,design:context.repairDesign},design.validation);
  if(!['budget','no_model'].includes(fixed.status))design=fixed;
 }
 await record({phase:'market_design',...design});
 const terms=design.options.map(o=>o.query);
 const channels=studyRoutes(context,design),seen=new Set();
 const gather=(routes,retry=false)=>collectStudySources({...context,
  local:study.only?[]:context.local,
  study:{...study,checks:design.checks,terms,sites:routes.map(r=>r.id),publicSearch:study.publicSearch&&design.strategy==='research'}},
  {roles:routes,matchesSite,collect,phase:'market_source',seen,retry});
 const {rows,attempts,bindings,login}=await gather(channels);
 const required=requiredSources(context,channels,rows);
 if(login&&!required.includes(login))required.push(login);
 // A second pass can only use a precommitted alternative, not text returned
 // by a webpage. No repeated, identical searches or forced second channel.
 const missing=channels.filter(r=>r.publicSearch!==false&&!rows.some(row=>row.kinds.includes(r.id)));
 if(!required.length&&missing.length&&context.publicAllowed&&study.publicSearch&&!context.workspaceOnly&&context.web&&seen.size<4){
  const revised=missing.map(r=>{
   const other=terms.find(t=>!r.query.includes(t));
   if(!other&&!r.alternate)return;
   const query=[other||study.subject,study.scope,r.alternate||r.terms].filter(Boolean).join(' ');
   if(query!==r.query)return {...r,query,maxReads:1};
  }).filter(Boolean);
  if(revised.length){
   await record({phase:'market_revision',reason:'首轮缺少相关正文，改查备选方向',queries:revised.map(r=>r.query)});
   const extra=await gather(revised,true);
   for(const row of extra.rows)if(rows.length<24&&!rows.some(r=>r.source===row.source&&r.text===row.text))rows.push({...row,id:'m'+(rows.length+1)});
   attempts.push(...extra.attempts);
  }
 }
 const review={status:required.length?'required_missing':design.strategy==='direct'?'direct':'no_evidence'};
 const proposal=rows.length&&!required.length&&design.strategy!=='direct'?await askStudy(context,call,'sourcing_market_review',
  (context.muyajuProcess?'你是目标总控。核对员工分渠道提交的原始记录，说明同款、同统计期、同指标是否可比，保留矛盾与缺口。单来源不算交叉验证。不要把站外热度或批发报价作为天猫成交。':'')+
  '按本次成功条件复核候选，允许推翻原方案。检查是否同一期间、渠道和规格。不要把售价、热度、批发报价当销量。'+
  '选择原文中完整出现的商品名，标明可核对的原文编号。若根据销量以外的因素取舍，在 reason 里点明事先选定的判断关键词，引用同时能核实商品和该因素的原文。若只有场景或使用风险的资料，可从备选中选一个小试方向并说明理由，不能宣称热销。'+
  (study.openCategory?'成交判断必须由同一行的商品和销量记录支撑。':'保留用户指定品类。')+
  '输出 JSON {"query":"具体商品词","ids":["m1"],"reason":"采用与放弃的具体原因"}，全部不合适返回 {"reject":true,"reason":"具体风险"}，没有意见返回 {}。',
  {category:study.subject,scope:study.scope,...(context.muyajuProcess?{muyajuProcess:context.muyajuProcess}:{}),options:design.options,checks:design.checks,test:design.test,
   observations:rows.map(({id,source,kinds,text})=>({id,source,kinds,text}))},review):null;
 const verified=checkedProposal(study,rows,proposal,review);
 const support=supportsTradeoff(study,design,rows,verified,proposal);
 if(support){
  verified.ids=[...new Set([...verified.ids,support.id])];
  review.ids=[...new Set([...review.ids,support.id])];
 }
 let choice=required.length||design.strategy==='direct'?null:compare(study,rows,verified,support);
 if(verified){
  review.status=choice.query===verified.query?'adopted':'overruled';
  if(review.status==='overruled'){
   const why=choice.comparison?'同来源同期比较':'独立记录交叉核对';
   review.note='模型建议「'+verified.query+'」，经'+why+'后改查「'+choice.query+'」。';
  }else if(plainClaim(proposal.reason))review.note=plainClaim(proposal.reason);
 }
 if(!choice&&!required.length&&study.verifiedOnly)required.push(study.requireSales?'与商品匹配的真实销量或成交记录':'与商品匹配的购买或排行记录');
 if(!choice&&!required.length&&design.strategy!=='direct'&&!proposal?.reject&&design.origin==='model'){
  const cited=Array.isArray(proposal?.ids)&&proposal.ids.length&&proposal.ids.every(id=>rows.some(row=>row.id===id&&row.text.includes(proposal.query)));
  if(!rows.length||cited||!proposal||review.status==='no_choice'){
   choice=pilotChoice(design,rows,cited?proposal:null);
   if(choice){
    review.status='trial';review.query=choice.query;review.ids=choice.ids;
    review.note=cited&&plainClaim(proposal.reason)||choice.reason;
   }
  }
 }
 if(proposal?.reject===true&&!required.length){
  choice=null;review.status='rejected';review.note=plainClaim(proposal.reason)||'复核后没有适合直接采用的方向。';
 }
 const summary=[summarize(study,design,rows,choice,attempts,required,review),review.note!==choice?.reason&&review.note].filter(Boolean).join('\n');
 await record({phase:'market_decision',query:choice?.query||(study.openCategory||review.status==='rejected'||required.length?'':study.subject),ids:choice?.ids||[],method:choice?.method||(review.status==='rejected'||required.length?'暂缓查货':'保留品类'),required,review});
 return {summary,attempts,bindings,rows,required,design,review,...(study.only?{only:study.only}:{}),...(study.openCategory?{openCategory:true}:{}),...choice};
}
