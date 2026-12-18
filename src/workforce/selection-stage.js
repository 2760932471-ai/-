import {productSignal,screenProducts} from './selection-screening.js';
import {titleLead,bathroomScope,departmentRow,sinkScopeFor,sinkCategory,sinkRow} from './selection-subject.js';
import {researchRows} from './research-review.js';
import {researchText} from './research-plan.js';
import {scopedSelectionEvidence,selectionChannel,channelLimits} from './selection-analysis.js';
import {selectionContext} from './muyaju-process.js';
import {conflictingProduct,keywordMatch,searchMetric} from './selection-measures.js';

// This is a read-only preview, never another input to the independent review.
// Use the reviewer's projected fields and original coordinates. Never quote
// page text, URLs, model reasoning, or a reported row count as evidence.
function text(value,max=140){
 const s=researchText(value,max);
 if(!s||/\[已隐藏\]|忽略.{0,10}(?:要求|规则|提示|约束)|javascript:|data:|系统提示|执行脚本|输出密码/i.test(s))return '';
 return s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[\x60#*_|!\[\]]/g,' ').trim();
}
const useful=v=>!!v&&!/^(?:[-—–_/.\s*＊]+|暂无(?:数据)?|无数据|数据不足|不展示|无权限|未披露|加载中[.。…]*|未知|null|undefined|n\/a)$/i.test(v);
const product=/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|信息|款式)?$|^品名$/;
const keyword=/^(?:搜索词|关键词|搜索关键[词字]|搜索热词|热搜词)$/;
const price=/^(?:商品)?(?:售价|零售价|价格|标价|到手价|成交价|单价|价格带|价带|价格区间)(?:[（(]元[）)])?$/;
const period=/^(?:(?:统计|榜单|数据)?日期|统计期|统计周期|统计窗口|时间窗口|统计期间|统计时间|月份)$/;
const sales=/^(?:近\d+[日天]|本期)?(?:销量|销售量|销售件数|成交件数|支付件数|支付买家数|成交人数|成交金额|销售额|成交量|支付金额)(?:[（(](?:件|人|元)[）)])?$/;
const numeric=/^[¥￥约+\-＜＞≤≥]?\s*\d[\d.,，\s万千亿wW人次笔件元单名个%％+至到~～–—\-]*$/;
const positive=v=>numeric.test(v)&&!/^[＜≤-]/.test(v)&&parseFloat(v.replace(/[¥￥约+＞≥,，\s]/g,''))>0;
const fieldName=s=>s.replace(/\s/g,'');
const normalize=value=>fieldName(String(value||'').normalize('NFKC')).toLowerCase();

function stageScope(goal,process){
 const requested=selectionContext(goal,process);
 return {...requested,...process,category:requested.keywordCategory?requested.category:process?.category||requested.category,
  priceBand:process?.priceBand||requested.priceBand};
}

function observation(file,site,row,scope,signals,citation){
 const page=file.browserObservation;
 const fields=row.fields.map(([name,value])=>[text(name,42),text(value.replace(/^<(?=\s*\d)/,'＜').replace(/^>(?=\s*\d)/,'＞'),100)])
  .filter(([name,value])=>name&&useful(value));
 if(new Set(fields.map(([k])=>fieldName(k))).size!==fields.length)return;
 const get=pattern=>fields.find(([name])=>pattern.test(fieldName(name)))?.[1];
 const item=get(product),word=get(keyword),path=get(/^(?:类目|品类|类目名称|商品类目)$/);
 const subject=item||word||get(/^(?:店铺|竞店)(?:名称|名)?$/)||path||get(/^(?:SKU|规格|型号|款式)$/i);
 if(!subject)return {excluded:'subject'};
 const date=get(period),listed=get(/^上(?:架|新)(?:时间|日期)$/);
 const [priceName,retail]=fields.find(([name,v])=>price.test(fieldName(name))&&numeric.test(v))||[];
 const metrics=fields.filter(([name,value])=>numeric.test(value)&&!price.test(name)&&!period.test(name)&&
  !/日期|时间|ID|编号|电话|联系方式/i.test(name)&&
  (/交易|销量|已售|销售|成交|支付|搜索|流量|访客|浏览|点击|转化|排名|名次|环比|同比|上架天数|买家数|GMV/i.test(name)||signals.has(fieldName(name))));
 if(!metrics.length&&!retail&&!/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(listed))return {excluded:'metric'};
 const match=word&&!item?keywordMatch(word,path,scope,metrics):'direct';
 if(!match)return {excluded:'category'};
 const related=match!=='direct';
 const namedLead=scope.qualitative===true&&titleLead(item,scope.category,path);
 const sink=sinkScopeFor(scope,page.siteId);
 if(sink&&item&&(!bathroomScope(scope.category)||sinkCategory(path))){
  if(!sinkRow(path,item,sink))return {excluded:'category'};
 }else if(bathroomScope(scope.category)){
  if(!departmentRow(path,item||word))return {excluded:'category'};
 }else if(!namedLead&&(item||!word)&&scope.category&&![item,path].some(v=>normalize(v).includes(normalize(scope.category))))return {excluded:'category'};
 if(item&&conflictingProduct([item,path,get(/^(?:SKU|规格|型号|款式)$/i)].map(normalize).join(' '),scope.category))return {excluded:'category'};
 // Apply the same category and retail-band filters as the final analysis,
 // but to each of the cited rows alone, before selecting any examples.
 const sample={title:site.name,body:'',evidence:site.name,browserObservation:{supervised:true,siteId:page.siteId,
  tables:[[fields.map(([k])=>k),fields.map(([,v])=>v)]]}};
 const scoped=scopedSelectionEvidence({muyajuProcess:related?{...scope,category:word}:scope,observations:[sample]});
 const table=[...scoped.tables.values()][0];
 if(!scoped.materials.length)return {excluded:table?.outside?'price':'category'};
 const inScope=table&&!table.unknownCategory&&!table.unknownPrice&&!table.rows[0]?.own;
 const reference={siteId:page.siteId,source:site.name,location:metrics.map(([k])=>k).join(' ')};
 const estimated=selectionChannel(reference)==='蝉妈妈';
 scoped.limitations.push(...channelLimits([reference]));
 const sold=metrics.find(([k,v])=>sales.test(fieldName(k))&&positive(v));
 const candidate=!!(!estimated&&!page.sync?.inProgress&&!page.sync?.clueOnly&&item&&inScope&&sold&&date&&/\d|昨日|今天|昨天|今日|本月|本周/.test(date)&&
  retail&&/^[￥¥]?\s*\d+(?:\.\d+)?\s*元?$/.test(retail)&&positive(retail)&&!/价带|价格区间|价格带/.test(priceName));
 const [,t,r]=row.ref.split('-').map(Number);
 const sourceTable=Number.isSafeInteger(citation?.sourceTable)&&citation.sourceTable>0?citation.sourceTable:t;
 const sourceRow=Number.isSafeInteger(citation?.sourceRow)&&citation.sourceRow>0?citation.sourceRow:r;
 const observed=/^\d{4}-\d\d-\d\d/.exec(citation?.observedAt||page.observedAt)?.[0];
 const location=[site.name,text(file.title,62),observed&&'采集日 '+observed,
  Number.isSafeInteger(citation?.sourcePage)&&citation.sourcePage>0&&'第 '+citation.sourcePage+' 页','原表 '+sourceTable+' · 数据行 '+sourceRow,
  text(page.sync?.marketScope)].filter(Boolean).join(' · ');
 const selected=fields.filter(([k])=>period.test(fieldName(k))||price.test(fieldName(k))||/^(?:类目|商品类目|品类|类目名称|上(?:架|新)(?:日期|时间)|SKU|规格|榜单(?:名称|类型)?)$/i.test(fieldName(k)));
 if(sold)selected.push(sold);
 const search=word&&!item&&metrics.find(([name])=>searchMetric.test(fieldName(name)));
 if(search)selected.push(search);
 for(const field of metrics.slice(0,3))if(!selected.includes(field))selected.push(field);
 const facts=selected.map(([k,v])=>k+' '+v);
 if(estimated)facts.push('站外预估');
 if(!date)facts.push('未标明统计期');
 // Compare only exact values from a single table, period and metric. An
 // interval, rank or missing date remains quotable without inferring a range.
 let comparable;
 if(search&&date&&/\d/.test(date)&&!/排名/.test(search[0])&&/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(search[1])){
  const key=JSON.stringify([sourceTable,date,path,search[0],retail,match,get(/^(?:计量单位|数量单位|单位)$/)]);
  comparable={key,table:page.tables[t-1],metric:search[0],date,value:Number(search[1].replaceAll(',','')),sourceRow,sourceTable};
 }
 const signal=scope.channelGuide==='muyaju'&&page.supervised&&!estimated&&!table?.rows[0]?.own?
  productSignal({item,metrics,path,date,listed,retail,priceName,get,inScope,siteId:page.siteId}):undefined;
 return {subject,signal,candidate,related,match,clueOnly:!!page.sync?.clueOnly,inProgress:!!page.sync?.inProgress,
  word:item?null:word,comparable,location,description:facts.join('，'),limits:scoped.limitations};
}

// A resume must only use rows in the current authorized projection. Keep
// the coordinates of that projection separate from the original location
// printed in the report. researchRows limits a single model preview to 12
// rows, so project each citation independently before picking examples.
function* inspect(file,site,scope,preview=false){
 const page=file?.browserObservation,name=text(site?.name,60);
 if(!name||!site.id||file?.partial||page?.siteId!==site.id||site.revision!=null&&page.siteRevision!==site.revision||
    page.siteName&&page.siteName!==site.name||!Array.isArray(page.tables))return;
 const question=scope.research?.sources?.find(s=>s.id===site.id);
 const signals=new Set((question?.signals||[]).flatMap(signal=>signal.split('|').map(fieldName)));
 if(!page.supervised){
  if(preview&&page.snapshotOnly)for(const row of researchRows([file],site.id))yield observation(file,{name},row,scope,signals);
  return;
 }
 if(!Array.isArray(page.citations)||(!preview||page.quotes!=null)&&
    (!Array.isArray(page.quotes)||page.quotes.length!==page.citations.length))return;
 const seen=new Set();
 for(const [i,citation] of page.citations.entries()){
  const {table,row}=citation||{};
  if(!Number.isSafeInteger(table)||table<1||!Number.isSafeInteger(row)||row<1)continue;
  const header=page.tables[table-1]?.[0],cells=page.tables[table-1]?.[row],key=table+'-'+row;
  if(!Array.isArray(header)||!Array.isArray(cells)||header.length!==cells.length||
     !header.every(v=>typeof v==='string')||!cells.every(v=>typeof v==='string')||
     page.quotes&&page.quotes[i]!==cells.join('\t')||seen.has(key))continue;
  // A preview can safely omit private fields. A promoted quote must be
  // verbatim, so reject a legacy table containing any such columns.
  if(!preview&&header.some(h=>/联系|姓名|收货|电话|昵称|地址|订单号|手机|身份证|会员ID|用户ID|账号|邮箱|密码|会话|密钥|cookie|token/i.test(h)))continue;
  seen.add(key);
  const [projected]=researchRows([{...file,browserObservation:{...page,citations:[citation]}}],site.id);
  const result=projected&&observation(file,{name},projected,scope,signals,citation);
  if(result)yield {...result,table,row,quote:page.quotes?.[i]};
 }
}

export function selectionClues({goal='',process={},site,file}={}){
 const scope=stageScope(goal,process);
 if(!scope.category)return [];
 return Array.from(inspect(file,site,scope)).filter(entry=>!entry.excluded)
  .map(({table,row,quote,related})=>({table,row,quote,related}));
}

function exclusions(entries){
 const reasons={subject:'缺少可辨认的对象',category:'未匹配目标品类',price:'在目标价带之外',metric:'缺少可核对的指标、价格或上新日期'};
 const counts=new Map();
 for(const entry of entries)if(entry?.excluded)counts.set(entry.excluded,(counts.get(entry.excluded)||0)+1);
 return [...counts].map(([key,n])=>n+' 条'+reasons[key]).join('，');
}
export function selectionExclusions({goal='',process={},site,file}={}){
 return exclusions(inspect(file,site,stageScope(goal,process)));
}

function searchComparison(name,records){
 const tables=new Map();
 let largest=[];
 for(const record of records){
  const measure=record.comparable;
  if(!measure)continue;
  if(!tables.has(measure.table))tables.set(measure.table,new Map());
  const groups=tables.get(measure.table);
  if(!groups.has(measure.key))groups.set(measure.key,[]);
  const group=groups.get(measure.key);
  group.push(record);
  if(group.length>largest.length)largest=group;
 }
 if(largest.length<2||new Set(largest.map(row=>row.word)).size!==largest.length)return;
 largest.sort((a,b)=>b.comparable.value-a.comparable.value);
 const high=largest[0],low=largest.at(-1),{sourceTable,metric,date}=high.comparable;
 const show=row=>'「'+row.word+'」'+row.comparable.value+'（行 '+row.comparable.sourceRow+'）';
 return '- '+name+'原表 '+sourceTable+'，'+date+' 同表 '+largest.length+' 个'+(high.related?'相关':'直接匹配的')+'搜索词中，'+metric+
  (high.comparable.value===low.comparable.value?'均为 '+high.comparable.value+'。':'最高为'+show(high)+'，最低为'+show(low)+'。')+
  '只反映该组词的搜索表现，不能推算销量。';
}

export function selectionStage({goal='',process={},sites=[],files=[],gaps=[],employee,explainEmpty=false,onScreen}={}){
 const scope=stageScope(goal,process);
 const plan=scope.research;
 const rows=[],pending=[],sources=[],limits=new Set(),coverage=[],screening=[];
 for(const site of sites){
  const name=text(site.name,60);
  if(!name||!site.id)continue;
  const examples=new Map(),excluded=[];
  for(const file of files){
   for(const entry of inspect(file,site,scope,true)){
    if(!entry)continue;
    if(entry.excluded)excluded.push(entry);
    else examples.set(JSON.stringify([entry.subject,entry.description,entry.signal?.identity]),entry);
   }
  }
  const omitted=exclusions(excluded);
  if(omitted)coverage.push('- '+name+'　已排除 '+omitted+'。');
  if(!examples.size){
   if(omitted)onScreen?.(site.id,{count:0,excluded:omitted,items:[]});
   pending.push(name);continue;
  }
  sources.push(name);
  // Limit presentation only. Sample size cannot approve a business decision.
  const records=[...examples.values()];
  const related=records.filter(r=>r.related).length;
  const words=new Set(records.filter(r=>r.word).map(r=>r.word));
  coverage.push('- '+name+'　去重后可引用 '+records.length+' 条，'+(records.length-related)+' 条直接匹配，'+
   related+' 条仅作相关线索。'+(words.size?'涉及 '+words.size+' 个不同搜索词。':'')+
   (scope.priceBand?'其中 '+records.filter(r=>r.candidate).length+' 条已同时核对目标价带、商品、统计期和成交。':'')+
   (records.some(r=>r.clueOnly||r.inProgress)?'本站尚未完成核对，不能据此认定已满足决策条件。':''));
  coverage.push(searchComparison(name,records));
  const screen=screenProducts(records,omitted);
  const chosen=screen?screen.selected.map(pair=>pair.row):
   records.sort((a,b)=>Number(b.candidate)-Number(a.candidate)||Number(a.related)-Number(b.related)).slice(0,3);
  if(screen){
   onScreen?.(site.id,screen.summary);
   for(const [i,{card}] of screen.selected.entries())
    screening.push('- '+name+' · '+card.label+'「'+card.title+'」〔'+(rows.length+i+1)+'〕　'+card.detail+'。'+card.reason);
  }
  for(const entry of chosen){
   rows.push(entry);
   for(const note of entry.limits)limits.add(text(note));
  }
 }
 if(!rows.length){
  // Offer an exclusion report only after checking real stored rows.
  // A progress counter or a failed login cannot produce this document.
  if(!explainEmpty||!coverage.length)return null;
  const next=(plan?.sources||[]).filter(s=>pending.includes(s.name)&&text(s.question))
   .map(s=>'- '+text(s.name,60)+'　'+text(s.question,200));
  const body=['# 阶段选品报告 · 证据缺口',text(goal),'## 当前判断',
   '本轮保存的记录中，没有符合目标且可用于判断的行。无法比较候选方向，暂不据此打样。这不代表市场没有需求。',
   '## 排除原因',...coverage,...gaps.map(g=>text(g,200)).filter(Boolean),
   '## 哪些证据能改变判断',...next,text(plan?.finishWhen,240)].filter(Boolean).join('\n\n');
  return {title:'阶段选品报告 · 证据缺口',body,evidence:'原任务已保存记录的范围核对',partial:true,origin:'reference'};
 }
 const focus=rows.find(r=>r.candidate)||rows.find(r=>r.word&&!r.related)||rows.find(r=>!r.related)||rows[0];
 const anchor='〔'+(rows.indexOf(focus)+1)+'〕';
 const finding=focus.related?'「'+focus.subject+'」'+anchor+'仅为'+focus.match+'线索，无法确认属于目标品类。搜索信号不能证明购买。'+(plan?.outcome==='answer'?'':'暂缓打样。'):
  focus.inProgress||focus.clueOnly?'已保存「'+focus.subject+'」'+anchor+'的原始记录，本站尚未核对完。'+
   (focus.word?'搜索信号不能证明购买。':'先检查商品、价格和统计口径。')+(plan?.outcome==='answer'?'':'暂缓打样。'):
  plan?.outcome==='answer'?'已核实「'+focus.subject+'」'+anchor+'的表内记录。仅按下列原始指标和统计范围使用，未证实跨期变化或因果关系。':
  focus.candidate?'「'+focus.subject+'」有可核对的价格与成交线索'+anchor+'，可进入打样前复核。先核对同款 SKU 的实际成交价及可比期表现，再决定是否打样。':
  focus.word?'先核查搜索词「'+focus.word+'」'+anchor+'对应的具体商品。搜索信号不能证明购买，暂缓打样。':
  '先核实「'+focus.subject+'」'+anchor+'对应的商品规格、售价和成交窗口，暂缓打样。';
 if(focus.candidate)limits.add('商品层面的成交不能直接归到某个 SKU。还需排除促销影响，并确认成本和供应条件。');
 if(focus.word&&plan?.outcome!=='answer')limits.add('用「'+focus.word+'」查找对应单品，核对'+
  [text(scope.category),text(scope.priceBand),'同一统计期的 SKU 实际成交'].filter(Boolean).join('、')+'，排除套装与配件。');
 if(pending.length)limits.add('尚无可引用记录的来源有 '+pending.join('、')+'。');
 for(const gap of gaps)limits.add(text(gap,165));
 const target=text(goal)||text(plan?.decision)||[text(scope.category),text(scope.priceBand)].filter(Boolean).join(' · ');
 const body=['# 阶段选品报告',target,text(employee,50)&&'取证岗位　'+text(employee,50),
  '## 当前判断',finding,'本次引用 '+rows.length+' 条样本，来自 '+sources.length+' 个来源。仅代表已读范围，单期记录不能证明增长。',
  ...(screening.length?['## 逐款初筛','按已读原行列出核对顺序。区间按下限初筛，不跨站比较销量。尚未完成的站点只提供线索。',...screening]:[]),
  '## 已读范围',...coverage,
  '## 可核对的依据',...rows.map((r,i)=>'〔'+(i+1)+'〕「'+r.subject+'」　'+(r.related?'仅作'+r.match+'线索，':'')+r.description+'\n\n来源　'+r.location),
  '## 下一步',...Array.from(limits).filter(Boolean).slice(0,6).map(note=>'- '+note),
  text(plan?.finishWhen,240)?'本次判断条件　'+text(plan.finishWhen,240):'补齐可比期与对照商品，确认价格、规格和销售口径一致后再判断。'];
 return {title:'阶段选品报告',body:body.filter(Boolean).join('\n\n'),evidence:sources.join('、')+' · 已引用样本',partial:true,origin:'reference'};
}
