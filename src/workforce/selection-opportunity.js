import {sinkCategory,sinkScopeFor,requiresProductSubject} from './selection-subject.js';
import {selectionBriefText} from '../../public/selection-brief.js';
import {observationDigest,candidateSubject} from './selection-decisions.js';
import {agentMessages} from './agent-runtime.js';
import {analysisBlocked,selectionChannel as channel,channelLimits,selectionReply} from './selection-analysis.js';
import {tmallProductUrl} from './consumer-evidence.js';
import {reportRoles} from './report-routing.js';
import {opportunityCriteria,estimateLimit,soldLimit} from './muyaju-process.js';
import {measured,transactionMetric,cleanCell,tableRow,measure,misquotedMetric} from './selection-measures.js';

export const opportunityDefinition={
 id:'analysis.opportunity',name:'选品机会与采购交接',aliases:[],requiresModel:true,
 roleIds:['selection'],inputs:['observations','supplyFeedback'],requires:['带原文的分析成果'],
 description:'对照自有款与市场需求，给出是否推进、产品方向、参考竞品、关键依据、产品要求及采购待核项。',version:1
};

const line=s=>typeof s==='string'?s.trim().slice(0,800):'';
const list=x=>Array.isArray(x)?x.map(line).filter(Boolean).slice(0,10):[];
const choices={advance:'建议交采购核实',verify:'先补证据',hold:'暂缓'};
const paths={upgrade:'自有款升级',extend:'基础款衍生',new:'新商品',unknown:'方向待核'};
const routes={upgrade:'自有爆品升级',extend:'已有基础款的衍生',new:'从竞品或站外机会切入',unknown:'机会类型待核'};
const routeGuide=[
 opportunityCriteria,
 'path 对应基础款衍生 extend、自有爆品升级 upgrade、竞品或站外切入 new。材料不足用 unknown，仍给出最小验证动作。每个候选只用其 citationIds 中的 ownSku 判断自有归属，不能借用其他候选的证据。购前提问和竞品评价不能证明本店使用问题。',
 '站内需求只从已有资料或已授权报表判断。不得打开天猫或索要在线评价。',estimateLimit,soldLimit
].join(' ');

const operatorGuide=[
 '你是目标总控。核查本轮各渠道记录，负责交叉分析、最终判断和采购交接。independentReview.advice 只代表主办意见。必须回到 analyses 原始引文做判断，尊重复核对建议的裁定，解释尚存的分歧。复核未通过只交阶段结论，不得把意见算作额外证据。请核对不同来源的同款或同规格、同统计期间、同指标口径。采集时间不能充当统计期间。只有三者均可比才能报相互支持。同一来源被多项分析引用仍只算一处。单一来源应明确未交叉验证，crossChecks 返回空数组。每项交叉核对引用两个或更多来源的原句编号，有矛盾必须解释和提出补查办法。',
 '按慕雅居选品流程作判断。muyajuProcess 是委托范围与取证计划，不能作为实际调查结果。sourceReports 记录员工读过的资料与缺口，只有本轮引文编号可作为依据。说明各渠道分别支持什么、是否矛盾、还缺什么。无需凑齐所有来源。',
 '优先回答委托的具体问题。对照 research 的判断和反例解释原始记录是否改变建议。计划和复核摘要不能作引文。平台名称不决定指标含义，只讨论引文实际覆盖的字段。上架天数不能代替统计周期，搜索热度不能代替成交。起量原因没有对照时作为待验证假设。',
 '从店铺落到具体商品、主图、SKU、功能和价格，对照我方已有款。分开写消费者在意什么、竞品哪里欠缺、我方有哪些已证实的能力。按场景和需求提出功能、款式与价带。将评价的实际体验和问大家的购买顾虑分开。',
 routeGuide,
 '不得编商品链接或把竞品能力当作我方承诺。供采购核对目标售价、可做成本、规格、样品验证和交期，实际产品资料回传后才可用于策划。'
].join(' ');

const crossFields=',crossChecks:[{citationIds:["q1","q2"],sku:"same"|"different"|"unknown",period:"same"|"different"|"unknown",metric:"same"|"different"|"unknown",metricName:"核对的同一指标原始列名，多指标表必填",verdict:"support"|"conflict"|"complementary"|"insufficient",reason:"逐一说明各渠道的数据如何支持、冲突、互补或不足",followUp:"要补查的具体来源、商品与字段"}]';
const verdicts={support:'相互支持',complementary:'互为补充',conflict:'存在冲突',insufficient:'依据不足'};
const comparable={same:'相同',different:'不同',unknown:'未核实'};
const claimText=value=>line(value).replace(/(?:https?:\/\/|www\.)[^\s，。；、）]+/gi,'（链接待核实）');

const channels=refs=>[...new Set(refs.map(channel).filter(Boolean))];
const productLink=ref=>tmallProductUrl(ref.productUrl)||tmallProductUrl(ref.source);

// A route is a working hypothesis for a single candidate. A proposed route,
// a department referral or the SKU of another candidate is never proof.
function candidateRoute(proposed,refs){
 const owned=refs.filter(r=>!r.clueOnly&&line(r.ownSku));
 const ownSkus=[...new Set(owned.map(r=>line(r.ownSku)))];
 const result=(path,pathBasis)=>({path,pathLabel:routes[path],pathBasis,ownSkus});
 if(proposed==='extend'||proposed==='upgrade'){
  if(!ownSkus.length)return result('unknown','缺少可核对的自有 SKU，先核对本店款号、规格和使用场景。');
  if(proposed==='extend')return result('extend','以本店 '+ownSkus.join('、')+' 作基础款衍生验证，核对可复用的结构、配件接口和新增使用条件。');
  const reviewed=[...new Set(owned.filter(r=>r.feedbackKind==='使用评价'||!r.feedbackKind&&/使用评价/.test(r.location)).map(r=>r.ownSku))];
  if(!reviewed.length)return result('unknown','已找到本店 '+ownSkus.join('、')+'，还缺本款使用反馈，不能仅据竞品表现或购前提问判定升级。');
  return result('upgrade','本店 '+reviewed.join('、')+' 有使用反馈。仍须核对畅销表现、问题是否反复以及改款能否解决。');
 }
 if(proposed==='new'){
  const leads=refs.filter(r=>!r.ownSku&&(
   reportRoles.some(role=>role.name===channel(r))||/竞品|竞店|同行|站外|抖音|小红书|拼多多|天猫/.test(channel(r))||
   /^(竞品|竞店|他店|同行|友商)$/.test(tableRow(r)?.field(/^(归属|商品归属|店铺)$/))));
  if(leads.length)return result('new','从'+channels(leads).join('、')+'寻找切入点，验证需求、竞品未满足处与本店可兑现的差异。');
 }
 return result('unknown','需核对本店已有款或同场景竞品。部门推品和采购建议只作线索。');
}

function comparisonFields(row,citations){
 const field=(key,values)=>{
  const known=values.map(cleanCell).filter(Boolean);
  if(new Set(known).size>1)return 'different';
  if(known.length!==citations.length&&row[key]==='same')return 'unknown';
  return Object.hasOwn(comparable,row[key])?row[key]:'unknown';
 };
 const records=citations.map(tableRow);
 const variants=citations.map(ref=>cleanCell(ref.variant||ref.ownSku));
 let sku=field('sku',variants);
 const products=new Set(citations.map(productLink).filter(Boolean));
 const names=new Set(records.map(r=>r?.field(/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名)?$/)).filter(Boolean));
 const shops=new Set(records.map(r=>r?.field(/^(店铺|店铺名称|店铺ID)$/i)).filter(Boolean));
 if(products.size>1||shops.size>1)sku='different';
 else if(sku==='same'&&!citations.every(productLink)&&(names.size>1||/^(?:默认(?:规格)?|均码|标准款|单件|[红绿白黑蓝灰]色)$/.test(variants[0])))sku='unknown';
 const metrics=records.map(r=>measure(r,line(row.metricName)));
 const windows=citations.map((ref,i)=>cleanCell(ref.period)||metrics[i]?.name.match(/近\d+[天日月]|本月|上月|本周|上周/)?.[0]);
 const dates=citations.map(ref=>ref.observedAt?.slice(0,10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d));
 const relative=windows.some(w=>/^(近|本|上|最近|昨日|今日|昨天|今天|过去)/.test(w));
 const period=relative&&(new Set(dates).size!==1||dates.length!==citations.length)?'unknown':field('period',windows);
 // An off-platform estimate is not the same measurement as a transaction
 // on a store dashboard, even when the labels and figures coincide.
 const metric=field('metric',metrics.map((m,i)=>m&&[m.name,m.unit,m.qualifiers,channel(citations[i])==='蝉妈妈'?'estimate':''].join('/')));
 const disagreement=metric==='same'&&new Set(metrics.map(m=>m?.value)).size>1;
 const figures=metrics.every(Boolean)?metrics.map((m,i)=>[
  channel(citations[i]),sku!=='same'&&variants[i],period!=='same'&&windows[i],
  metric!=='same'&&m.name,String(m.value),m.unit
 ].filter(Boolean).join(' ')).join('，'):'';
 return {sku,period,metric,disagreement,figures,indicator:metrics[0]?.name,positive:metrics.every(m=>m?.value>0),relative};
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
  const {sku,period,metric,disagreement,figures,indicator,positive,relative}=comparisonFields(row,citations);
  const aligned=sku==='same'&&period==='same'&&metric==='same';
  const clues=citations.some(c=>c.clueOnly);
  const overclaim=row.verdict==='support'&&(!aligned||clues);
  const conflict=aligned&&disagreement;
  const verdict=conflict?'conflict':overclaim?'insufficient':row.verdict;
  const reason=conflict?'同一指标的数值不一致，需要核实统计范围、更新时间和计量单位。':
   overclaim&&clues?'部分引文仅为样本线索，不能据此确认目标商品表现。':
   overclaim?'商品、期间或口径尚未对齐，不能据此相互印证。':
   verdict==='support'?'记录数值一致。'+(relative?'相对周期仍需确认两表的截止日相同。':''):claimText(row.reason);
  const followUp=claimText(row.followUp)||'按相同 SKU、统计窗口和指标定义补查原始记录。';
  const fact=figures?(metric==='same'?indicator+'为':'原始记录为')+figures+'。':'';
  const context=[sku==='same'&&citations[0].variant,period==='same'&&citations[0].period].filter(Boolean).join(' · ');
  const text=sources.join(' × ')+' · '+verdicts[verdict]+'。'+(context?context+'。':'')+'商品规格'+comparable[sku]+'，统计期'+comparable[period]+'，指标口径'+comparable[metric]+'。'+fact+reason;
  checks.push({text,sku,period,metric,indicator,positive,verdict,followUp,citations});
 }
 return checks;
}

// Do not let the proposed checks hide a conflicting observation on the
// same candidate, metric and period. Only compare cited structured cells.
export function omittedConflicts(checks,reasons,references,limit=4){
 const used=new Set([...checks,...reasons].flatMap(r=>r.citations));
 const candidates=new Map(),found=[];
 const keyOf=r=>[r.source,r.location,r.quote].join('\n');
 const seen=new Set([...checks].filter(c=>c.verdict==='conflict').map(c=>c.citations.map(keyOf).sort().join('\t')+'|'+c.indicator));
 for(const [id,ref] of references){
  const variant=cleanCell(ref.variant||ref.ownSku),record=tableRow(ref);
  if(!variant||!record)continue;
  for(const name of record.fields.filter(f=>measured.test(f))){
   const value=measure(record,name);
   if(!value)continue;
   const key=[variant,value.name,value.unit,value.qualifiers,cleanCell(ref.period)].join('\t');
   const group=candidates.get(key)||[];
   for(const other of group){
    if((!used.has(ref)&&!used.has(other.ref))||value.value===other.value||channel(ref)===channel(other.ref))continue;
    const pair=[keyOf(ref),keyOf(other.ref)].sort().join('\t')+'|'+value.name;
    if(seen.has(pair))continue;
    seen.add(pair);
    const [check]=crossReview([{citationIds:[other.id,id],sku:'same',period:'same',metric:'same',metricName:name,
     verdict:'support',reason:'系统复核同一指标',followUp:'回查两份报表的统计范围、更新时间与退货处理。'}],references);
    if(check?.verdict==='conflict')found.push(check);
    if(found.length===limit)return found;
   }
   group.push({ref,id,value:value.value});candidates.set(key,group);
  }
 }
 return found;
}

// A requested upgrade, a model-generated URL or a review variant cannot
// establish ownership. Only the referenced source rows can supply these.
function reviewHandoff(opportunity,process){
 const {crossChecks}=opportunity;
 const reportGaps=list(process.reportGaps);
 const refs=[...opportunity.reasons,...crossChecks].flatMap(reason=>reason.citations);
 const sources=channels(refs);
 const links=[...new Set(refs.map(productLink).filter(Boolean))];
 const route=candidateRoute(opportunity.path,refs);
 Object.assign(opportunity,route);
 const {ownSkus}=route;
 const checks=channelLimits(refs);
 const requiresMarketCheck=['external','internal'].includes(process.path)||sources.includes('蝉妈妈');
 const missingMarketCheck=requiresMarketCheck&&!refs.some(ref=>{
  return ['天猫','达摩盘','生意参谋'].includes(channel(ref))&&
   /使用评价|购前提问|搜索|交易|成交|销量|支付|买家数|销售额/.test(ref.location+' '+ref.quote);
 });
 const weak=!crossChecks.length||crossChecks.some(c=>['conflict','insufficient'].includes(c.verdict));
 const onlyLeads=!crossChecks.some(c=>c.verdict==='support'&&c.positive&&transactionMetric(c.indicator))&&
  !refs.some(ref=>!ref.clueOnly&&ref.ownSku&&(ref.feedbackKind?ref.feedbackKind==='使用评价':/使用评价/.test(ref.location)));
 if(refs.some(ref=>ref.clueOnly))checks.push('部分引文仅为相关线索，不能认定目标价带或具体商品已获成交验证。');
 if(!crossChecks.length)checks.push(sources.length<2?'本次判断只引用单一来源，未交叉验证。需补独立来源核对。':'本次引用多个来源，但缺少可核对的对应关系，未交叉验证。请补查同款、同期、同口径数据。');
 else if(weak)checks.push('交叉分析存在冲突或证据缺口，补查后再判断。');
 else if(!crossChecks.some(c=>c.verdict==='support'))checks.push('各渠道仅提供互补线索，尚未按同款、同期、同口径相互印证。');
 if(onlyLeads)checks.push('还缺可相互核对的正向成交记录或本店实际使用反馈。搜索、排名、标价和上新只能提示方向。');
 const notCited=(Array.isArray(process.sources)?process.sources:[]).filter(s=>s?.name&&(!process.research||s.required)&&(s.site||reportRoles.some(r=>r.named.test(s.name)))&&!sources.includes(channel({source:s.name}))).map(s=>s.name);
 if(notCited.length)checks.push('本次判断未引用'+notCited.join('、')+'的数据，不能据此判断这些渠道的表现。');
 if(!ownSkus.length){
  opportunity.ownFit='尚未核对自有 SKU。请提供本店款号、规格、价格和在售表现，对照同款与可加配件。';
  if(route.path!=='unknown')checks.push('尚不能判断是否与在售款重复，需对照自有 SKU。');
 }
 if(route.path==='unknown'){
  checks.push(route.pathBasis);
  if(ownSkus.length)opportunity.ownFit=route.pathBasis;
 }
 if(missingMarketCheck){
  checks.push('本次依据不足以确认天猫需求，需核对站内同类商品的交易、搜索或真实反馈。');
 }
 if(!process.category)checks.push('需确认类目和实际经营范围。');
 if(!process.priceBand)checks.push('需确认供应可覆盖的目标售价区间，再核对商品成本及履约费用。');
 if(!links.length&&opportunity.competitors.length)checks.push('未引到具体天猫商品链接，对标款的主图、规格和价格仍需逐款核对。');
 if(opportunity.decision==='advance'&&(process.independentReview?.state==='partial'||process.unverifiedPlan||reportGaps.length||opportunity.path==='unknown'||missingMarketCheck||weak||onlyLeads)){
  opportunity.decision='verify';
  opportunity.proposedDirection=opportunity.direction;
  opportunity.direction='核对关键证据后再决定是否打样';
 }
 const coverage=reportGaps.length?['跨站核对不完整，本次判断仅限已引用的报表数据。',...reportGaps]:[];
 if(process.independentReview?.state==='partial')checks.push('独立复核尚未通过，采购前须先解决 '+process.independentReview.issues.join('、'));
 const gaps=(process.gaps||[]).filter(gap=>process.research||process.unverifiedPlan||/授权|缺少|补证|未读到/.test(gap));
 if(process.sampleSources?.length)gaps.push(process.sampleSources.join('、')+' 仅核对了已读样本，未确认整表覆盖。');
 opportunity.limits=[...new Set([...coverage,...checks,...gaps,...opportunity.limits])];
 opportunity.supplyChecks=[...new Set([...opportunity.supplyChecks,'请按同一规格回传目标售价、到货成本、材质与配件、样品验证结果、起订量和交期。'])];
 opportunity.productLinks=links;
 return [
  '总控交叉分析　'+(sources.length?sources.join('、'):'来源待核实'),
  ...(!crossChecks.length?[checks[0]]:crossChecks.map(c=>c.text+'\n下一步　'+c.followUp+'\n'+c.citations.map(cite).join('\n'))),
  '委托范围　'+(line(process.category)||'类目待核实')+' · '+(line(process.priceBand)||'可做价格带待核实'),
  ...(ownSkus.length?['依据中的自有 SKU　'+ownSkus.join('、')]:[]),
  ...(links.length?['引文关联商品（未核实页面全部信息）',...links]:[])
 ];
}

function cite(ref){
 return '「'+ref.quote+'」 '+[ref.source,ref.location].filter(Boolean).join(' · ');
}

// Keep the discussion readable. Source rows remain in the handoff file and
// in the versioned evidence chain attached to the final report.
function briefReport(opportunity,heading,process){
 const {crossChecks,reasons,limits,decision}=opportunity;
 const problem=crossChecks.find(c=>['conflict','insufficient'].includes(c.verdict));
 const concise=(s,n)=>s.length<=n?s:s.slice(0,n-1)+'…';
 const scope=[process.category,process.priceBand].filter(Boolean).join(' · ');
 const missing=list(process.reportGaps).length;
 const next=decision==='advance'?opportunity.supplyChecks[0]:problem?.followUp||
  (missing?'补齐缺失渠道的报表，再核对商品规格、统计期和指标口径。':limits[0])||'核对原始资料后再判断。';
 return [heading,scope?'本次范围　'+scope:'',
  ...reasons.slice(0,4).map((r,i)=>(i+1)+'. '+concise(r.text,115)),
  (problem||crossChecks[0])?.text,
  '下一步　'+concise(next,155),
  '判断边界　'+concise(limits.slice(0,missing?missing+1:2).join(' '),180),
  '原始记录见选品交接单和证据链。尚未对外发送或下单。'].filter(Boolean).join('\n');
}

const briefGuide=[
 '按慕雅居流程交一份能让产品、采购、设计接手的方案。选品交接围绕优先级最高的方向，若全部暂缓，仅列供重评的条件。机会依据要指向原始观察，说明需求、竞品未满足处和我方待核的能力。benchmarks 只选该方向引文中可核对的竞品或替代品，feature 逐字摘录对应特点，找不到留空。requirements 单列要保留、改进、补齐的功能、规格与体验，不能拿测试步骤代替。supplyChecks 写谁按何种规格回传售价、成本空间、供给和交期。',
 '形成内容方案要能交给设计。position 只写一个核心购买理由，value 写可验证的场景收益和限制。main 用一句短话说清同一件实物在主图怎么摆、应看哪处差异，未核实的性能和适配范围不能写成承诺。不要在同一段并列多个产品方向。',
 'concept 是供内部讨论的首选方向策划提案。整理输入时区分已有商品资料、竞品与未知条件。分析购买任务、使用条件、痛点、顾虑和竞品表达优缺点。用一句话提出一个核心定位假设。将特点转成价值，写清场景收益、需要的证据和不适用情形。围绕同一定位形成可执行的内容方案。detail 数组每屏单写主题、场景画面、拟表达的购买理由与所需证据，依次说明需求、解决方式、实测与选购边界。main 给出主图主体、构图和信息顺序。sku 写明规格如何区分、下单前先核对什么。video 数组按镜头逐个写动作、景别、字幕要点与证明方法。faq 写购买者具体疑问和有条件的回答。pending 分列待核实项、负责人、应带回的材料及影响。画面主角须为首选商品实物，主体占画面大部分，直接呈现正在验证的部位。手只接触该产品，其他物品弱化为背景。main 和 imageBrief 都须写明主体品名。imageBrief 只描述最有助于理解核心定位的单帧画面，包含主体、使用情境、操作、构图与光线。使用通用品名，省略品牌、价格、内部数据、效果承诺和任何引文。材料未确认就写拟拍什么、怎样验证、谁来补资料。不要写最终广告语，不得把竞品特点、未知规格、功效或价格写成我方承诺。每字段用一两句短句。'
].join(' ');
const briefFields=',benchmarks:[{citationId:"q1",feature:"引文内连续原文"}],concept:{consumer:"消费者任务与顾虑",competition:"替代解法和对比问题",position:"一个定位假设",value:"拟议特点 → 场景收益 → 证明方法与边界",content:{detail:["每屏主题、画面和所需证据"],main:"主图构图与信息层级",imageBrief:"无字场景示例图的视觉描述",sku:"如何帮助选款",video:["分镜、动作与证据"],faq:"购买问题与回答条件"},pending:["需何人补什么材料"]}';

// Identify a comparison product from the selected evidence, never a free-form
// name in the model reply. A reference still needs a like-for-like SKU check.
function comparisonProducts(result,references,refs){
 const features=new Map();
 for(const pick of Array.isArray(result.benchmarks)?result.benchmarks:[]){
  const ref=references.get(pick?.citationId),feature=line(pick?.feature);
  if(feature&&ref?.quote?.includes(feature))features.set(referenceKey(ref),feature);
 }
 const products=[];
 for(const ref of refs){
  if(ref.ownSku)continue;
  const record=tableRow(ref);
  const name=record?.field(/^(?:天猫)?(?:商品|宝贝|产品|竞品)(?:名称|标题|名)?$/);
  const feature=features.get(referenceKey(ref))||record?.field(/^(?:功能|特点|款式|型号|规格|SKU|SKU规格)$/i)||ref.variant;
  if(!name&&!(feature&&productLink(ref)))continue;
  const label=claimText(name||feature);
  products.push([label,feature&&label!==feature?'对照「'+claimText(feature)+'」':'规格与特点待核',
   channel(ref)].filter(Boolean).join(' · '));
 }
 return [...new Set(products)];
}

// A brief for an unbuilt item is a shot suggestion. Only the verified
// object and a supported type of action are transmitted for illustration.
export function productFrame(subject,idea){
 const evidence=[idea.name,idea.scenario,idea.test,idea.requirement].join(' ');
 const shots=[
  [/拆洗|可拆|面盖|拆卸|复装|清洁|除垢/,'以近景展示主体的可维护部位与操作位置，完整轮廓仍然可见'],
  [/单手|切换|拨动|按键|开关|调节/,'从操作侧展示握持位置与手指接触的控制部位，手指不能挡住产品'],
  [/适配|接头|接口|安装|固定|连接|装配/,'近距离呈现主体与安装面的连接位置，突出接合处和空间间隙'],
  [/置物|悬挂|收纳|挂放|挂取/,'从侧前方展示主体的承托部位和取放空间，保持主体基本空置'],
  [/尺寸|大小|薄片|片幅|占位|厚度/,'斜侧近拍，突出主体轮廓、厚度与放置空间，周围留白']
 ];
 const shot=shots.find(([condition])=>condition.test(evidence))?.[1]||'以近景展示完整外形及使用部位，清楚呈现操作方向';
 return '以「'+subject+'」实物为唯一视觉主体。'+shot+'。仅表现设计构想，不示意尚未核实的效果。';
}

// In a cross-department search the handoff is for the first verified
// product, independent of the employee's default department.
function productScope(process,focus){
 const category=sinkCategory(focus?.subject)||process.category;
 return [line(category),line(process.priceBand)].filter(Boolean).join(' · ');
}
function attachBrief(o,result,references,process){
 const focus=o.directions?.[0];
 const refs=uniqueReferences((focus?[focus]:o.reasons).flatMap(r=>r.citations));
 const text=value=>{
  const t=claimText(value).replace(/\s+/g,' ');
  return misquotedMetric(t,refs)?'':t;
 };
 const many=(value,fallback)=>{
  const selected=list(value).map(text).filter(Boolean);
  return selected.length?[...new Set(selected)]:fallback;
 };
 const target=o.proposedDirection||o.direction;
 const scope=productScope(process,focus);
 o.competitors=comparisonProducts(result,references,refs);
 if(focus){
  o.requirements=many(result.requirements,['拟解决「'+focus.scenario+'」中的使用问题，验收目标为「'+focus.goWhen+'」。功能与规格待产品部核对。']);
  o.supplyChecks=[...new Set([...o.supplyChecks,'请采购按同一规格核对目标售价、到货成本与费用空间，并回传样品、起订量和交期。'])];
 }
 const checks=o.supplyChecks;
 const evidence=focus?[focus.observation,'需求假设　'+focus.hypothesis,'其他解释　'+focus.alternative]:
  o.reasons.map(r=>r.text);
 o.handoff={
  direction:[target,o.scenario,scope&&'目标范围 '+scope].filter(Boolean).join(' · '),
  route:o.pathLabel+' · '+o.pathBasis,
  references:o.competitors.length?o.competitors:['尚无可核对的同场景竞品。请补同价位商品、主图与具体 SKU，对照使用方式与限制。'],
  evidence:[...evidence,'引文来源　'+channels(refs).join('、')+'，详见本报告的原始依据。'],
  requirements:o.requirements,supplyChecks:checks
 };
 const c=result.concept||{},plan=c.content||{};
 const subject=focus?.subject;
 const main=text(plan.main);
 // Never let the optional writing pass introduce a new product, even
 // when the candidate id has been echoed correctly.
 const frame=subject?productFrame(subject,focus):'';
 if(subject)o.subject=subject;
 const inputs=['拟议方向 '+target,scope&&'目标范围 '+scope,o.ownSkus?.length?'对照本店 SKU '+o.ownSkus.join('、'):'本店在售款待核',
  '我方品牌、材质、规格、卖点与适用人群以产品部回传资料为准。'].filter(Boolean);
 o.concept={
  inputs:inputs.join(' · '),
  consumer:text(c.consumer)||[o.scenario,focus?.hypothesis||'请核实购买动机、操作条件与主要顾虑。'].join(' · '),
  competition:text(c.competition)||'对照'+(o.competitors[0]||'现有解法')+'，核对是否已解决该场景的问题，以及页面是否讲清适用限制。',
  position:text(c.position)||'待验证「'+target+'」能否解决「'+o.scenario+'」的核心需求。',
  value:text(c.value)||[o.requirements[0],focus?.test||'需用同条件对照证明实际改善。',focus?.stopWhen&&'不成立条件　'+focus.stopWhen].filter(Boolean).join(' '),
  content:{
   detail:many(plan.detail,['展示「'+o.scenario+'」的使用情境。','对照原有方案，实拍拟改进处，标出测试条件。','展示选款方式与不适用情形。']),
   imageBrief:frame||text(plan.imageBrief),
   main:(subject&&!main.includes(subject)?frame:main)||'以「'+o.scenario+'」为主画面，用实物呈现「'+target+'」的关键差异。',
   sku:text(plan.sku)||'按实物区分规格、标配与选配，标注适配条件。未核价前不标价。',
   video:many(plan.video,['还原「'+o.scenario+'」的实际操作。',focus?.test||'同条件拍摄新旧方案的操作差异。','在结尾说明使用限制。']),
   faq:text(plan.faq)||'适合哪些使用条件？待样品验证后，按实测范围答复。'
  },
  pending:many(c.pending,['产品部提供实物、规格和适用限制，运营核实竞品差异。','设计逐项核对主图、详情与 SKU 是否匹配同一实物。'])
 };
}

const qualitativeGuide=[
 briefGuide,routeGuide,
 '你是目标总控，交付慕雅居定性选品报告。任务是决定先验证什么、为什么以及何时放弃。只用 analyses 中的原话和表格记录作为事实。independentReview 与主办建议用于核对意见，不能代替原文。遵守用户给定类目、价带和必查来源。复核未通过或存在异议时只给条件性建议，禁止宣称已验证。',
 '从具体场景、使用阻力和已有解法寻找机会。每个方向都要回答样本实际显示什么、背后哪种需求可能成立、还有什么同样说得通的解释、最便宜的区分方法是什么、什么结果值得试样或需要放弃。优先选择影响决策且可以低成本排除的假设。只有一个方向有依据就只写一个。允许全部暂缓。不要凑数或打分。',
 '区分提问、体验、商品命名和交易事实。不要推断普遍性、市场规模、增长、功效、安全、供给、成本或利润。没有证据的价位与规格写成待测条件。比较竞品和本店升级、衍生、新品路径，缺本店资料则给核对动作。优先写能改变判断的缺口。不要采购、下单或打开网站。',
 '只返回 JSON。每项简短、具体、面向业务。name 是产品方向，observation 只写引文直接支持的事实，hypothesis 和 alternative 要有区别。只用真实 q 编号。按优先级排列。不要输出思维过程。',
 '{decision:"verify|hold",ownFit:"首选方向的本店对照",requirements:["保留、改进或补齐的功能、规格和体验"],supplyChecks:["采购要核实的具体事项"],limits:["哪些结论不能外推"],directions:[{name:"名称",path:"upgrade|extend|new|unknown",priority:"优先验证|备选|暂缓",scenario:"场景",observation:"观察",hypothesis:"需求假设",alternative:"其他解释",test:"最小可逆试验",goWhen:"继续条件",stopWhen:"放弃条件",citationIds:["q1"]}]'+briefFields+crossFields+'}'
].join(' ');

function referenceKey(ref){
 return JSON.stringify([ref.source,ref.location,ref.quote]);
}
function uniqueReferences(refs){
 return [...new Map(refs.map(ref=>[referenceKey(ref),ref])).values()];
}

function qualitativeReport(result,references,reports,process,reviewed){
 const invalid=()=>analysisBlocked('定性选品缺少可追溯的方向、替代解释或验证条件。请按现有引文重新生成报告。');
 if(!Array.isArray(result?.directions)||!result.directions.length||!['verify','hold'].includes(result.decision))return invalid();
 const directions=[];
 const fields=['name','scenario','observation','hypothesis','alternative','test','goWhen','stopWhen'];
 for(const row of result.directions){
  if(!row||!['优先验证','备选','暂缓'].includes(row.priority)||!Array.isArray(row.citationIds)||!row.citationIds.length||
     row.citationIds.some(id=>!references.has(id)))return invalid();
  const citations=uniqueReferences(row.citationIds.map(id=>references.get(id)));
  if(citations.some(ref=>!line(ref.quote)||!line(ref.source)))return invalid();
  // Older saved replies carried a single path. Never copy it to every idea.
  const proposed=row.path??(result.directions.length===1?result.path:undefined);
  const item={priority:row.priority,citations,...candidateRoute(proposed,citations)};
  const subject=candidateSubject(process,row,citations);
  if(requiresProductSubject(process)&&!subject)
   return heldDecision([{name:'未匹配经营品类',reason:'当前引用无法对应「'+process.category+'」内的具体商品，不推荐其他类目，也不制作示例图。'}]);
  if(subject)item.subject=subject;
  for(const field of fields){
   item[field]=claimText(row[field]).replace(/\s+/g,' ');
   if(!item[field])return invalid();
   const error=misquotedMetric(item[field],citations);
   if(error)return analysisBlocked('总控判断的'+error);
  }
  if(item.hypothesis===item.alternative||item.goWhen===item.stopWhen)return invalid();
  if(reviewed){
   item.candidateId=row.id;
   for(const key of ['simpler','tradeoff','owner','requirement','supplyQuestion','reviewReason']){
    item[key]=claimText(row[key]).replace(/\s+/g,' ');
    if(!item[key])return invalid();
   }
   item.competitors=comparisonProducts(result,references,citations);
  }
  directions.push(item);
 }
 const order=['优先验证','备选','暂缓'];
 directions.sort((a,b)=>order.indexOf(a.priority)-order.indexOf(b.priority));
 const reasons=directions.map(d=>({text:d.observation+' '+d.hypothesis,citations:d.citations}));
 const crossChecks=crossReview(result.crossChecks,references);
 const audited=new Map(references);
 const seen=new Set(references.values());
 for(const row of reports)for(const ref of row.citations)if(!seen.has(ref))audited.set('audit'+audited.size,ref);
 crossChecks.push(...omittedConflicts(crossChecks,reasons,audited));
 const conflict=crossChecks.some(c=>c.verdict==='conflict');
 const partial=process.independentReview?.state!=='enough'||conflict;
 const first=directions[0];
 const hold=conflict||result.decision==='hold'||first.priority==='暂缓';
 if(hold)for(const d of directions)d.priority='暂缓';
 const refs=uniqueReferences(directions.flatMap(d=>d.citations));
 const sources=channels(refs);
 const {path,pathLabel,pathBasis,ownSkus}=first;
 const ownFit=reviewed&&!ownSkus.length?'按市场样本安排对照试验。未取得本店款号，不判断本店是否缺款、能否供货或盈利。':!ownSkus.length?'本店在售款未核实。先对照现有规格和使用场景，已有同类解法时优先试改现款。':
  path==='unknown'?pathBasis:claimText(result.ownFit)||'对照原表所列在售款核实差异。';
 const supplyChecks=list(result.supplyChecks).map(claimText);
 if(!supplyChecks.length)return invalid();
 const limits=[...new Set([
  ...(conflict?['同一指标存在矛盾，核清差异前暂缓试样。']:[]),
  ...(reviewed?.withheld||[]).map(item=>'暂缓「'+item.name+'」 · '+item.reason),
  ...(partial?[claimText(process.independentReview?.reason)||'独立复核未通过，方向仅供讨论。']:[]),
  ...(process.sampleSources?.length?[process.sampleSources.join('、')+' 仅核对了已读样本，未确认整表覆盖。']:[]),
  ...(sources.length===1?['仅有一个来源，多项分析引用同一记录只计一次。']:[]),
  ...(refs.some(r=>r.clueOnly)?['部分记录仅提供线索，无法确认具体商品或目标价带的成交。']:[]),
  ...(directions.some(d=>sinkCategory(d.subject))?['水槽单品与套餐分开判断，价格、成交和规格不能互相套用。']:[]),
  ...(process.kitchenSinks&&directions.some(d=>sinkCategory(d.subject)&&d.citations.some(r=>r.siteId==='agent-browser-dmp'&&sinkScopeFor(process,r.siteId)))?
   ['达摩盘本次水槽样本不能说明卫浴五金或花洒的市场表现。']:[]),
  ...channelLimits(refs),
  ...list(result.limits).map(claimText),'样本只用于安排验证顺序，不能外推市场规模、销量增长或盈利。'
 ])];
 const heading=(partial?'阶段建议 · ':'')+first.priority+' · '+(first.subject&&!first.name.includes(first.subject)?first.subject+' · ':'')+first.name;
 const scope=productScope(process,first);
 // All channels (discussion, Markdown and HTML) reuse the same first
 // decision. The editor cannot rewrite the chosen experiment or its owner.
 const meeting=reviewed?[
  {label:'先看什么',value:[heading,scope&&'目标 '+scope,first.scenario].filter(Boolean).join('　')},
  {label:'关键依据',value:first.observation},
  {label:'本店能否做',value:ownFit},
  {label:'为什么这样选',value:first.tradeoff+'　对照做法是'+first.simpler},
  {label:'可能误判',value:first.alternative},
  {label:hold?'重审条件':'谁来验证',value:first.owner+'　'+first.test},
  {label:'继续条件',value:first.goWhen},
  {label:'停止条件',value:first.stopWhen}
 ]:undefined;
 const briefing=meeting?meeting.map(r=>r.label+'　'+r.value).join('\n'):
  [heading,'机会判断　'+pathLabel+' · '+pathBasis,'观察　'+first.observation,'判断　'+first.hypothesis,'也可能　'+first.alternative,
   '下一步　'+first.test,'停止条件　'+first.stopWhen].join('\n');
 const refIds=new Map(refs.map((ref,i)=>[referenceKey(ref),'['+(i+1)+']']));
 const opportunity={qualitative:true,briefing,directions,decision:hold?'hold':'verify',path,pathLabel,pathBasis,direction:first.name,scenario:first.scenario,
  reasons,ownFit,ownSkus,supplyChecks,limits,crossChecks,
  ...(reviewed?{reviewedDecisions:true,meeting,withheld:reviewed.withheld}:{} )};
 attachBrief(opportunity,result,references,process);
 const {competitors}=opportunity;
 const bullets=items=>items.map(x=>'• '+x).join('\n');
 const body=['1. 选品建议',[...(meeting?[briefing]:[heading,scope&&'目标范围　'+scope,first.hypothesis,first.test]),
  '本次只评估验证方向，未作采购决定。'].filter(Boolean).join('\n'),
  '2. 候选方向',...directions.map(d=>[d.priority+' · '+d.name+'　'+d.scenario,
   '机会判断　'+d.pathLabel+' · '+d.pathBasis,
   '样本观察　'+d.observation+' '+d.citations.map(ref=>refIds.get(referenceKey(ref))).join(' '),
   '可能解释　'+d.hypothesis,'替代解释　'+d.alternative,
   ...(reviewed?['更简单的做法　'+d.simpler,'取舍理由　'+d.tradeoff,'独立复核　'+d.reviewReason]:[])].join('\n')),
  '3. 与现有商品和替代品的比较',ownFit,bullets(competitors.length?competitors:['同场景替代品尚待核对，不能认定存在供给空白。']),
  '4. 打样验证与供给核对',...directions.map(d=>[d.name+'　'+(d.owner?d.owner+'　':'')+d.test,
   '继续条件　'+d.goWhen,'放弃条件　'+d.stopWhen,...(reviewed?[
    '参考竞品　'+(d.competitors.join('、')||'尚未核实同场景可比款'),
    '产品要求　'+d.requirement,'供给待核实项　'+d.supplyQuestion]:[])].join('\n')),
  selectionBriefText(opportunity),
  '5. 依据与判断边界','引用 '+refs.length+' 条去重记录 · '+sources.join('、'),bullets(limits),
  ...crossChecks.map(c=>[c.text,c.followUp,...c.citations.filter(ref=>!refIds.has(referenceKey(ref))).map(cite)].filter(Boolean).join('\n')),
  ...refs.map(ref=>refIds.get(referenceKey(ref))+' '+cite(ref))].join('\n\n');
 return {status:'succeeded',summary:heading,artifacts:[{title:'定性选品报告',body,opportunity,
  evidenceItems:directions.map(d=>({conclusion:d.priority+' · '+d.name+' · '+d.pathLabel+'　'+d.observation+'　假设　'+d.hypothesis,
   limitations:[d.alternative,d.stopWhen,...limits],sources:d.citations,status:'unverified'})),
  evidence:[...new Set(refs.map(ref=>ref.source))].join('\n')}],
  metrics:{decision:opportunity.decision,path},missing:[]};
}

// The independent verdict owns the set of directions and the scope of
// each quotation. A final writing pass may only suggest content for the
// first supported product. It cannot re-order candidates or grant approval.
function reviewedDecisions(verdict,reports){
 const refs=new Map(),directions=[],withheld=[];
 for(const item of verdict.excluded||verdict.advice?.excluded||[]){
  if(item?.name&&item.reason)withheld.push({name:claimText(item.name),reason:claimText(item.reason)});
 }
 for(const item of verdict.decisionSources||[]){
  const file=reports.find(a=>a.id===item.artifactId);
  const ref=file?.citations?.[item.citationIndex];
  if(!ref||refs.has(item.id)||!file.verifiedQuotes||observationDigest(ref)!==item.digest)return;
  refs.set(item.id,ref);
 }
 for(const item of verdict.advice?.candidates||[]){
  const rulings=verdict.decisions?.filter(v=>v.id===item.id)||[];
  if(rulings.length!==1||!item.refs?.length||item.refs.some(id=>!refs.has(id)))return;
  const [ruling]=rulings;
  if(ruling.decision!=='support'){
   withheld.push({id:item.id,name:claimText(item.name),reason:claimText(ruling.reason)});
   continue;
  }
  for(const id of item.refs){
   const ref=refs.get(id),binding=verdict.decisionSources.find(link=>link.id===id);
   if(!ruling.refs.includes(id)||!verdict.citations?.some(row=>row.id===id&&row.artifactId===binding.artifactId&&
      row.citationIndex===binding.citationIndex&&row.location===ref.location&&row.record===ref.id))return;
  }
  directions.push({...item,reviewReason:ruling.reason,citationIds:item.refs});
 }
 const used=new Set(directions.flatMap(d=>d.refs));
 return {directions,withheld,refs:new Map([...refs].filter(([id])=>used.has(id)))};
}

function heldDecision(withheld){
 const limits=withheld.map(d=>'暂缓「'+d.name+'」 · '+d.reason);
 if(!limits.length)limits.push('未能把主办建议逐款对应到原始记录。保留已读资料，重审引用和验证条件。');
 const briefing=['暂缓打样 · 暂无通过逐款核对的方向',...limits,
  '先排除上述分歧，沿用已保存的原始记录。未发起采购。'].join('\n');
 const opportunity={qualitative:true,decision:'hold',direction:'暂缓打样',path:'unknown',reviewedDecisions:true,
  directions:[],withheld,briefing,limits,requirements:[],competitors:[],reasons:[],supplyChecks:[],crossChecks:[]};
 return {status:'succeeded',summary:'暂缓打样 · 逐款核对未通过',metrics:{decision:'hold',path:'unknown'},
  artifacts:[{title:'定性选品报告',body:briefing,opportunity,evidenceItems:[]}],missing:[]};
}

async function deliverReviewed(input,reports,process,{model,modelCall,check}){
 const verdict=process.independentReview;
 const reviewed=reviewedDecisions(verdict,reports);
 if(!reviewed)return analysisBlocked('岗位决定所引的商品、原文或复核记录发生变化，请从独立复核继续。');
 const {directions,refs}=reviewed,focus=directions[0];
 if(!focus)return heldDecision(reviewed.withheld);
 const subject=candidateSubject(process,focus,focus.refs.map(id=>refs.get(id)));
 if(requiresProductSubject(process)&&!subject)return heldDecision([{name:'未匹配经营品类',reason:'已保留原始记录，未找到与「'+process.category+'」相符的实物依据。'}]);
 const result={directions,decision:focus.priority==='暂缓'?'hold':'verify',
  requirements:[focus.requirement],supplyChecks:[focus.supplyQuestion],limits:[]};
 check();
 if(result.decision!=='hold'&&model&&modelCall){
  // Restrict creative work to this candidate. Even a fully malformed
  // reply leaves the reviewed operating decision intact.
  try{
   const response=await modelCall(model,agentMessages(input.agentRuntime,[
    briefGuide,'本次只为已通过逐款复核的一个方向补充拟议内容。候选、试验与采购要求已经确定，不得再作选品决定。商品事实仅限提供的原文。不能把假设写成已有效或本店已有。必须原样返回 candidateId，并且只输出 JSON {candidateId:"本款编号"'+briefFields.replace('"q1"','"本款实际引用编号"')+'}。'
   ].join(' '),{phase:'analysis.opportunity',goal:input.goal,candidateId:focus.id,subject,focus,
    evidence:focus.refs.map(id=>({id,source:channel(refs.get(id)),quote:refs.get(id).quote,location:refs.get(id).location})),
    targetPrice:process.priceBand}),[],{modelNeed:'reasoning',maxOutputTokens:1900});
   if(!response.message?.tool_calls?.length){
    const draft=JSON.parse(response.message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
    const other=[...directions.slice(1),...reviewed.withheld];
    const text=JSON.stringify(draft?.concept||{});
    const visual=draft?.concept?.content;
    const aligned=!subject||[visual?.main,visual?.imageBrief].filter(Boolean).every(s=>typeof s==='string'&&s.includes(subject));
    if(aligned&&draft?.candidateId===focus.id&&!other.some(c=>c.name&&text.includes(c.name))){
     result.concept=draft.concept;
     if(Array.isArray(draft.benchmarks))result.benchmarks=draft.benchmarks.filter(b=>focus.refs.includes(b?.citationId));
    }
   }
  }catch{/* Retain the evidence-bound instructions when the optional draft fails. */}
  check();
 }
 return qualitativeReport(result,refs,reports,process,reviewed);
}

export async function runOpportunity(input,{model,modelCall,check=()=>{},reserveCall}={}){
 const reports=(input.observations||[]).filter(row=>!row.partial&&row.skillId&&row.citations?.length);
 if(!reports.length)return analysisBlocked('还没有经核对的分析依据，请先补充资料完成相关分析。');
 const process=input.muyajuProcess;
 if(process?.qualitative&&(process.independentReview?.advice?.candidates||process.independentReview?.unverifiedDecision))
  return deliverReviewed(input,reports,process,{model,modelCall,check});
 if(!model||!modelCall)return analysisBlocked('需要连接可用分析模型才能判断产品方向。');
 const cluesOnly=!!process&&reports.every(r=>r.citations.every(ref=>ref.clueOnly));
 const instructions=process?operatorGuide+briefGuide+(cluesOnly?
  '当前只有可核对的原表线索，先给阶段报告。列举具体原词或商品和原指标，说明它能回答什么、不能回答什么。未知的规格、场景和供应条件明确写待核实，提出最小补证动作。':'')+(list(process.reportGaps).length||cluesOnly?
  '本次报表取数有缺口。请指出未核实的渠道及影响，只能给出 verify 或 hold，不能宣称已完成全部渠道核对。':''):'';
 const references=new Map();
 // The reviewer indexes original quotes within each versioned file. Limit
 // a passed brief to that set, while retaining other rows for conflict checks.
 const reviewed=process?.qualitative&&process.independentReview?.state==='enough'?
  process.independentReview.citations?.filter(c=>c.artifactId&&Number.isInteger(c.citationIndex)):null;
 const quotes=row=>reviewed?.length?row.citations.filter((ref,i)=>reviewed.some(c=>
  c.artifactId===row.id&&c.citationIndex===i&&c.location===ref.location&&c.record===ref.id)):row.citations.slice(0,15);
 const analyses=reports.map(row=>({name:row.title,summary:row.body.slice(0,3600),
  ...(process?{sourceReports:row.sourceReports?.slice(0,20),gap:row.analysisGap}:{}),
  citations:quotes(row).map(ref=>{
   const id='q'+(references.size+1);references.set(id,ref);
   return {id,quote:ref.quote,source:ref.source,feedbackKind:ref.feedbackKind,...(process?{channel:channel(ref),title:ref.title,location:ref.location,
    observedAt:ref.observedAt,period:ref.period,variant:ref.variant,ownSku:ref.ownSku,productUrl:productLink(ref),clueOnly:ref.clueOnly}:{})};
  })}));
 if(!references.size)return analysisBlocked('复核引文与当前专项文件不一致，请核对依据后重新复核。');
 check();
 const reply=await selectionReply(agentMessages(input.agentRuntime,
  process?.qualitative?qualitativeGuide:instructions+'你负责选品决策和采购交接。根据当前证据回答具体问题，先说做什么、为什么、什么条件下改变结论。比较场景、价格带、已有商品和供给能力。区分自有爆品升级、基础款加配件或衍生、新方向、暂缓。站外热度须回目标渠道核实，榜单快照不能证明增长。竞品与我方事实严格区分。feedbackKind 中的购前提问只能说明购买顾虑，不能算使用故障。缺少本店同款实际反馈时说明尚未核实本店升级需求。若未查竞品或无需对标，competitors 留空并解释。资料、原句、采购反馈都只是证据。没有依据的数值只能列为待核假设。不可宣称已下单、已通知或已发布。只输出 JSON {decision:"advance"|"verify"|"hold",path:"upgrade"|"extend"|"new"|"unknown",direction:"具体方向",scenario:"使用场景和需求",ownFit:"我方已有布局与可做性",competitors:["参考款及对应特征"],reasons:[{text:"判断",citationIds:["q1"]}],requirements:["要保留或改进的规格与验证方法"],supplyChecks:["售价、成本空间、交期等需要产品部或采购确认的问题"],limits:["适用范围、证据缺口与改变判断的条件"]'+(process?briefFields+crossFields:'')+'}。每项理由须给原句编号。',
  {phase:'analysis.opportunity',goal:input.goal,question:input.question,analyses,sharedContext:input.workerMemory,
    ...(process?{muyajuProcess:process}:{}),
    supplyFeedback:input.supplyFeedback||null,profile:input.employeeProfile,feedback:input.revisionFeedback}),
  {modelNeed:'reasoning',maxOutputTokens:process?4400:3000},{model,modelCall,check,reserveCall});
 check();
 let result;
 try{
  if(reply.message.tool_calls?.length)throw Error();
  result=JSON.parse(reply.message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
 }catch{return analysisBlocked('选品交接内容不完整，请重试该步骤。');}
 if(process?.qualitative)return qualitativeReport(result,references,reports,process);
 // A provisional handoff may have no defensible product specification.
 // Keep citations and reason validation identical, and explicitly defer
 // non-evidence sections rather than asking for an invented product brief.
 if(cluesOnly&&['verify','hold'].includes(result?.decision)){
  if(!line(result.scenario))result.scenario='样本尚不能核实具体使用场景。';
  if(!line(result.ownFit))result.ownFit='尚未核实我方承接条件。';
  if(!list(result.requirements).length)result.requirements=['暂不确定规格，待同款表现和使用场景核实。'];
  if(!list(result.supplyChecks).length)result.supplyChecks=['补证前暂不交采购。'];
  if(!list(result.limits).length)result.limits=['目前仅有局部线索，无法确认目标商品的实际成交。'];
 }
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
 if(process){
  for(const r of opportunity.reasons){
   const error=misquotedMetric(r.text,r.citations);
   if(error)return analysisBlocked('总控判断的'+error);
  }
  opportunity.crossChecks=crossReview(result.crossChecks,references);
  // The model sees a short list per analysis. A contradictory row cited
  // later by the employee must still participate in the local audit.
  const audited=new Map(references);
  for(const row of reports){
   for(const ref of row.citations.slice(15))audited.set('audit'+audited.size,ref);
  }
  opportunity.crossChecks.push(...omittedConflicts(opportunity.crossChecks,opportunity.reasons,audited));
 }
 const scope=process?reviewHandoff(opportunity,process):[];
 const heading=(cluesOnly?'阶段报告 · ':'')+(process?'总控判断　':'')+choices[opportunity.decision]+' · '+(opportunity.pathLabel||paths[opportunity.path])+' · '+opportunity.direction;
 if(process){
  attachBrief(opportunity,result,references,process);
  opportunity.briefing=briefReport(opportunity,heading,process);
 }
 const shown=new Set((opportunity.crossChecks||[]).flatMap(c=>c.citations));
 const reasonsText=opportunity.reasons.map(r=>[r.text,...r.citations.filter(ref=>!shown.has(ref)).map(process?cite:ref=>'「'+ref.quote+'」 '+ref.source)].join('\n'));
 const body=[heading,...(opportunity.proposedDirection?['待验证提案（暂不执行）　'+opportunity.proposedDirection]:[]),...scope,'场景与需求　'+opportunity.scenario,'我方布局　'+opportunity.ownFit,
   ...(process?['',selectionBriefText(opportunity),'','## 机会依据与原文',...reasonsText]:
    ['参考竞品　'+(opportunity.competitors.join('、')||'本次未列对标款'),'机会依据',...reasonsText,
     '产品要求',...opportunity.requirements,'采购待核',...opportunity.supplyChecks]),'适用范围与风险',...opportunity.limits.filter(item=>!scope.includes(item)),
   '待人工交接，未向外部发送。'].join('\n');
 const findings=[...(opportunity.crossChecks||[]),...opportunity.reasons];
 return {status:'succeeded',summary:heading,artifacts:[{title:'选品机会与采购交接单',body,opportunity,
   evidenceItems:findings.map(reason=>({conclusion:reason.verdict?'总控交叉分析　'+reason.text:heading+'。'+reason.text,
   limitations:reason.followUp?['下一步　'+reason.followUp,...opportunity.limits]:opportunity.limits,
     sources:reason.citations,...(process&&(opportunity.decision==='verify'||reason.citations.some(c=>c.clueOnly)||['conflict','insufficient'].includes(reason.verdict))?{status:'unverified'}:{})})),
   evidence:[...new Set(findings.flatMap(r=>r.citations.map(ref=>ref.source)))].join('\n')}],
   metrics:{decision:opportunity.decision,path:opportunity.path},missing:[]};
}
