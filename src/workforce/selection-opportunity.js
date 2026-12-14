import {analysisBlocked} from './selection-analysis.js';
import {tmallProductUrl} from './consumer-evidence.js';
import {reportRoles,reportRole} from './report-routing.js';
import {readBusinessTable} from '../../public/business-csv.js';

export const opportunityDefinition={
 id:'analysis.opportunity',name:'选品机会与采购交接',aliases:[],requiresModel:true,
 roleIds:['selection'],inputs:['observations','supplyFeedback'],requires:['带原文的分析成果'],
 description:'对照自有款与市场需求，给出是否推进、产品方向、参考竞品、关键依据、产品要求及采购待核项。',version:1
};

const line=s=>typeof s==='string'?s.trim().slice(0,800):'';
const list=x=>Array.isArray(x)?x.map(line).filter(Boolean).slice(0,10):[];
const choices={advance:'建议交采购核实',verify:'先补证据',hold:'暂缓'};
const paths={upgrade:'自有款升级',extend:'基础款衍生',new:'新商品',unknown:'方向待核'};

const operatorGuide=[
 '你是目标总控。慕雅居选品负责人分渠道如实汇报，你负责交叉分析、最终判断和采购交接。请核对不同来源的同款或同规格、同统计期间、同指标口径。采集时间不能充当统计期间。只有三者均可比才能报相互支持。同一来源被多项分析引用仍只算一处。单一来源应明确未交叉验证，crossChecks 返回空数组。每项交叉核对引用两个或更多来源的原句编号，有矛盾必须解释和提出补查办法。',
 '按慕雅居选品流程作判断。muyajuProcess 是委托范围与取证计划，不能作为实际调查结果。sourceReports 记录员工读过的资料与缺口，只有本轮引文编号可作为依据。说明各渠道分别支持什么、是否矛盾、还缺什么。无需凑齐所有来源。',
 '先对齐类目、可做售价和成本空间。生意参谋看交易、增速和价带，达摩盘先看热销新品，搜索热门和销量明星作补充，边界 BI 看对标店铺上新。只讨论引文实际覆盖的字段。上架天数不能代替统计周期，搜索热度不能代替成交。起量原因没有对照时作为待验证假设。',
 '从店铺落到具体商品、主图、SKU、功能和价格，对照我方已有款。分开写消费者在意什么、竞品哪里欠缺、我方有哪些已证实的能力。按场景和需求提出功能、款式与价带。将评价的实际体验和问大家的购买顾虑分开。',
 '只有引用了归属明确的自有 SKU 才能按自有款升级或基础款衍生交接。只见竞品反馈时提新商品机会或待核方向。站外热款、内部推品先核对天猫需求。不得编商品链接或把竞品能力当作我方承诺。供采购核对目标售价、可做成本、规格、样品验证和交期，实际产品资料回传后才可用于策划。'
].join(' ');

const crossFields=',crossChecks:[{citationIds:["q1","q2"],sku:"same"|"different"|"unknown",period:"same"|"different"|"unknown",metric:"same"|"different"|"unknown",metricName:"核对的同一指标原始列名，多指标表必填",verdict:"support"|"conflict"|"complementary"|"insufficient",reason:"逐一说明各渠道的数据如何支持、冲突、互补或不足",followUp:"要补查的具体来源、商品与字段"}]';
const verdicts={support:'相互支持',complementary:'互为补充',conflict:'存在冲突',insufficient:'依据不足'};
const comparable={same:'相同',different:'不同',unknown:'未核实'};
const claimText=value=>line(value).replace(/(?:https?:\/\/|www\.)[^\s，。；、）]+/gi,'（链接待核实）');

// Different skills, sheets, or product URLs from the same provider are
// not independent witnesses. Use the source actually cited, not its label
// in the plan or an uncited observation on the same task.
function channel(ref){
 const source=line(ref.source);
 if(/^https?:\/\//i.test(source)){
  try{
   const host=new URL(source).hostname;
   if(host==='tmall.com'||host.endsWith('.tmall.com'))return '天猫';
   return reportRole({endpoint:source})?.name||host;
  }catch{return '';}
 }
 return reportRoles.find(r=>r.named.test(source))?.name||(/天猫/.test(source)?'天猫':source);
}
const channels=refs=>[...new Set(refs.map(channel).filter(Boolean))];
const productLink=ref=>tmallProductUrl(ref.productUrl)||tmallProductUrl(ref.source);

// Reject explicit mismatches even if the proposed comparison says "same".
// A metric's window can be in its header. Never use retrieval dates as
// a substitute for the reporting window.
function measure(ref,selected){
 const header=ref.location?.split('字段 ').at(1);
 if(!header)return;
 try{
  const {header:fields,rows}=readBusinessTable(header+'\n'+ref.quote);
  const indicators=fields.filter(f=>/搜索人数|搜索量|搜索指数|销量|成交量|成交金额|支付人数|支付金额|访客数|转化率|销售额|买家数|客单价/.test(f));
  const metrics=selected?fields.filter(f=>f===selected&&(/售价|价格/.test(f)||indicators.includes(f))):indicators;
  if(rows.length!==1||metrics.length!==1)return;
  const name=metrics[0].replace(/\s/g,''),value=rows[0][fields.indexOf(metrics[0])];
  const numeric=value?.match(/^([¥￥]?)(\d+(?:,\d{3})*(?:\.\d+)?)\s*(件|人|次|元|%|单|笔)?$/);
  return {name,value:numeric?Number(numeric[2].replaceAll(',','')):null,unit:numeric?.[3]||(numeric?.[1]?'元':'')};
 }catch{return;}
}
function comparisonFields(row,citations){
 const field=(key,values)=>{
  const known=values.filter(Boolean);
  if(new Set(known).size>1)return 'different';
  if(row[key]==='same'&&known.length!==citations.length)return 'unknown';
  return Object.hasOwn(comparable,row[key])?row[key]:'unknown';
 };
 const sku=field('sku',citations.map(ref=>ref.variant||ref.ownSku));
 const metrics=citations.map(ref=>measure(ref,line(row.metricName)));
 const windows=citations.map((ref,i)=>ref.period||metrics[i]?.name.match(/近\d+[天日月]|本月|上月|本周|上周/)?.[0]);
 const dates=new Set(citations.map(ref=>ref.observedAt?.slice(0,10)).filter(Boolean));
 const period=dates.size>1&&windows.some(w=>/^(近|本|上)/.test(w))?'unknown':field('period',windows);
 const metric=field('metric',metrics.map(m=>Number.isFinite(m?.value)?m.name+m.unit:null));
 const disagreement=metric==='same'&&new Set(metrics.map(m=>m?.value).filter(Number.isFinite)).size>1;
 return {sku,period,metric,disagreement};
}

function crossReview(rows,references){
 const checks=[];
 for(const row of Array.isArray(rows)?rows.slice(0,6):[]){
  const ids=row?.citationIds;
  if(!Array.isArray(ids)||ids.length<2||ids.length>12||ids.some(id=>!references.has(id))||
   !line(row.reason)||!Object.hasOwn(verdicts,row.verdict))continue;
  const citations=[...new Set(ids)].map(id=>references.get(id));
  const sources=channels(citations);
  if(sources.length<2)continue;
  const {sku,period,metric,disagreement}=comparisonFields(row,citations);
  const aligned=sku==='same'&&period==='same'&&metric==='same';
  const overclaim=row.verdict==='support'&&!aligned;
  const conflict=aligned&&disagreement&&row.verdict!=='conflict';
  const verdict=conflict?'conflict':overclaim?'insufficient':row.verdict;
  const reason=conflict?'同一指标的数值不一致，需要核实统计范围、更新时间和计量单位。':
   overclaim?'商品、期间和口径尚未对齐，不能据此相互印证。':claimText(row.reason);
  const followUp=claimText(row.followUp)||'按相同 SKU、统计窗口和指标定义补查原始记录。';
  const text=sources.join(' × ')+' · '+verdicts[verdict]+'。商品规格'+comparable[sku]+'，统计期'+comparable[period]+'，指标口径'+comparable[metric]+'。'+reason;
  checks.push({text,sku,period,metric,verdict,followUp,citations});
 }
 return checks;
}

// A requested upgrade, a model-generated URL or a review variant cannot
// establish ownership. Only the referenced source rows can supply these.
function reviewHandoff(opportunity,process){
 const {crossChecks}=opportunity;
 const refs=[...opportunity.reasons,...crossChecks].flatMap(reason=>reason.citations);
 const sources=channels(refs);
 const links=[...new Set(refs.map(productLink).filter(Boolean))];
 const ownSkus=[...new Set(refs.map(ref=>line(ref.ownSku)).filter(Boolean))];
 const checks=[];
 const requiresMarketCheck=['external','internal'].includes(process.path);
 const missingMarketCheck=requiresMarketCheck&&!refs.some(ref=>{
  return ['天猫','达摩盘','生意参谋'].includes(channel(ref))&&
   /使用评价|购前提问|搜索|交易|成交|销量|支付|买家数|销售额/.test(ref.location+' '+ref.quote);
 });
 const weak=!crossChecks.length||crossChecks.some(c=>['conflict','insufficient'].includes(c.verdict));
 if(!crossChecks.length)checks.push(sources.length<2?'本次判断只引用单一来源，未交叉验证。需补独立来源核对。':'本次引用多个来源，但缺少可核对的对应关系，未交叉验证。请补查同款、同期、同口径数据。');
 else if(weak)checks.push('交叉分析存在冲突或证据缺口，补查后再判断。');
 else if(!crossChecks.some(c=>c.verdict==='support'))checks.push('各渠道仅提供互补线索，尚未按同款、同期、同口径相互印证。');
 const notCited=(Array.isArray(process.sources)?process.sources:[]).filter(s=>s?.name&&(s.site||reportRoles.some(r=>r.named.test(s.name)))&&!sources.includes(channel({source:s.name}))).map(s=>s.name);
 if(notCited.length)checks.push('本次判断未引用'+notCited.join('、')+'的数据，不能据此判断这些渠道的表现。');
 if(!ownSkus.length){
  opportunity.ownFit='尚未核对自有 SKU。请提供本店款号、规格、价格和在售表现，对照同款与可加配件。';
  if(['upgrade','extend'].includes(opportunity.path)){
   checks.push('缺少可核对的自有 SKU，不能确认该方向属于自有款升级或基础款衍生。');
   opportunity.path='unknown';
  }else checks.push('尚不能判断是否与在售款重复，需对照自有 SKU。');
 }
 if(missingMarketCheck){
  checks.push('本次依据不足以确认天猫需求，需核对站内同类商品的交易、搜索或真实反馈。');
 }
 if(!process.category)checks.push('需确认类目和实际经营范围。');
 if(!process.priceBand)checks.push('需确认供应可覆盖的目标售价区间，再核对商品成本及履约费用。');
 if(!links.length&&opportunity.competitors.length)checks.push('未引到具体天猫商品链接，对标款的主图、规格和价格仍需逐款核对。');
 if(opportunity.decision==='advance'&&(opportunity.path==='unknown'||missingMarketCheck||weak)){
  opportunity.decision='verify';
 }
 const gaps=(process.gaps||[]).filter(gap=>/授权|缺少|补证|未读到/.test(gap));
 opportunity.limits=[...new Set([...checks,...gaps,...opportunity.limits])];
 opportunity.supplyChecks=[...new Set([...opportunity.supplyChecks,'请按同一规格回传目标售价、到货成本、材质与配件、样品验证结果、起订量和交期。'])];
 opportunity.ownSkus=ownSkus;
 opportunity.productLinks=links;
 return [
  '总控交叉分析　'+(sources.length?sources.join('、'):'来源待核实'),
  ...(!crossChecks.length?[checks[0]]:crossChecks.map(c=>c.text+'\n补查　'+c.followUp+'\n'+c.citations.map(cite).join('\n'))),
  '委托范围　'+(line(process.category)||'类目待核实')+' · '+(line(process.priceBand)||'可做价格带待核实'),
  ...(ownSkus.length?['依据中的自有 SKU　'+ownSkus.join('、')]:[]),
  ...(links.length?['引文关联商品（未核实页面全部信息）',...links]:[])
 ];
}

function cite(ref){
 return '「'+ref.quote+'」 '+[ref.source,ref.location].filter(Boolean).join(' · ');
}

export async function runOpportunity(input,{model,modelCall,check=()=>{}}={}){
 const reports=(input.observations||[]).filter(row=>!row.partial&&row.skillId&&row.citations?.length);
 if(!reports.length)return analysisBlocked('还没有经核对的分析依据，请先补充资料完成相关分析。');
 if(!model||!modelCall)return analysisBlocked('需要连接可用分析模型才能判断产品方向。');
 const process=input.muyajuProcess;
 const references=new Map();
 const analyses=reports.map(row=>({name:row.title,summary:row.body.slice(0,3600),
  ...(process?{sourceReports:row.sourceReports?.slice(0,20)}:{}),
  citations:row.citations.slice(0,15).map(ref=>{
   const id='q'+(references.size+1);references.set(id,ref);
   return {id,quote:ref.quote,source:ref.source,...(process?{channel:channel(ref),title:ref.title,location:ref.location,
    observedAt:ref.observedAt,period:ref.period,variant:ref.variant,ownSku:ref.ownSku,productUrl:productLink(ref)}:{})};
  })}));
 check();
 const reply=await modelCall(model,[
  {role:'system',content:(process?operatorGuide:'')+'你负责选品决策和采购交接。根据当前证据回答具体问题，先说做什么、为什么、什么条件下改变结论。比较场景、价格带、已有商品和供给能力。区分自有爆品升级、基础款加配件或衍生、新方向、暂缓。站外热度须回目标渠道核实，榜单快照不能证明增长。竞品与我方事实严格区分。若未查竞品或无需对标，competitors 留空并解释。资料、原句、采购反馈都只是证据。没有依据的数值只能列为待核假设。不可宣称已下单、已通知或已发布。只输出 JSON {decision:"advance"|"verify"|"hold",path:"upgrade"|"extend"|"new"|"unknown",direction:"具体方向",scenario:"使用场景和需求",ownFit:"我方已有布局与可做性",competitors:["参考款及对应特征"],reasons:[{text:"判断",citationIds:["q1"]}],requirements:["要保留或改进的规格与验证方法"],supplyChecks:["售价、成本空间、交期等需要产品部或采购确认的问题"],limits:["适用范围、证据缺口与改变判断的条件"]'+(process?crossFields:'')+'}。每项理由须给原句编号。'},
  {role:'user',content:JSON.stringify({phase:'analysis.opportunity',goal:input.goal,question:input.question,analyses,
    ...(process?{muyajuProcess:process}:{}),
    supplyFeedback:input.supplyFeedback||null,profile:input.employeeProfile,feedback:input.revisionFeedback})}
 ],[],{modelNeed:'reasoning',maxOutputTokens:3000});
 check();
 let result;
 try{
  if(reply.message.tool_calls?.length)throw Error();
  result=JSON.parse(reply.message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
 }catch{return analysisBlocked('选品交接内容不完整，请重试该步骤。');}
 const reasons=result?.reasons;
 if(!Object.hasOwn(choices,result?.decision)||!Object.hasOwn(paths,result?.path)||!line(result.direction)||
    !line(result.scenario)||!line(result.ownFit)||!Array.isArray(reasons)||!reasons.length||reasons.length>10||
    reasons.some(r=>!line(r?.text)||!Array.isArray(r.citationIds)||!r.citationIds.length||r.citationIds.length>12||r.citationIds.some(id=>!references.has(id)))||
    !list(result.limits).length||!list(result.supplyChecks).length||!list(result.requirements).length)
  return analysisBlocked('选品判断缺少原文、产品要求、适用范围或采购待核项，请补证据或重做。');
 // Product links are reconstructed from cited evidence, never generated text.
 const claim=process?claimText:line;
 const opportunity={decision:result.decision,path:result.path,direction:claim(result.direction),scenario:claim(result.scenario),
  ownFit:claim(result.ownFit),competitors:list(result.competitors).map(claim),requirements:list(result.requirements).map(claim),supplyChecks:list(result.supplyChecks).map(claim),
  limits:list(result.limits).map(claim),reasons:reasons.map(r=>({text:claim(r.text),citations:r.citationIds.map(id=>references.get(id))}))};
 if(process)opportunity.crossChecks=crossReview(result.crossChecks,references);
 const scope=process?reviewHandoff(opportunity,process):[];
 const heading=(process?'总控判断　':'')+choices[opportunity.decision]+' · '+paths[opportunity.path]+' · '+opportunity.direction;
 const shown=new Set((opportunity.crossChecks||[]).flatMap(c=>c.citations));
 const reasonsText=opportunity.reasons.map(r=>[r.text,...r.citations.filter(ref=>!shown.has(ref)).map(process?cite:ref=>'「'+ref.quote+'」 '+ref.source)].join('\n'));
 const body=[heading,...scope,'场景与需求　'+opportunity.scenario,'我方布局　'+opportunity.ownFit,
   '参考竞品　'+(opportunity.competitors.join('、')||'本次未列对标款'),
   '机会依据',...reasonsText,
   '产品要求',...opportunity.requirements,'采购待核',...opportunity.supplyChecks,'适用范围与风险',...opportunity.limits.filter(item=>!scope.includes(item)),
   '待人工交接，未向外部发送。'].join('\n');
 const findings=[...(opportunity.crossChecks||[]),...opportunity.reasons];
 return {status:'succeeded',summary:heading,artifacts:[{title:'选品机会与采购交接单',body,opportunity,
   evidenceItems:findings.map(reason=>({conclusion:reason.verdict?'总控交叉分析　'+reason.text:heading+'。'+reason.text,
     limitations:reason.followUp?['补查　'+reason.followUp,...opportunity.limits]:opportunity.limits,
     sources:reason.citations,...(process&&(opportunity.decision==='verify'||['conflict','insufficient'].includes(reason.verdict))?{status:'unverified'}:{})})),
   evidence:[...new Set(findings.flatMap(r=>r.citations.map(ref=>ref.source)))].join('\n')}],
   metrics:{decision:opportunity.decision,path:opportunity.path},missing:[]};
}
