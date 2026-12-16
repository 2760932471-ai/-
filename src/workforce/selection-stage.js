import {researchRows} from './research-review.js';
import {researchText} from './research-plan.js';
import {scopedSelectionEvidence} from './selection-analysis.js';
import {selectionContext} from './muyaju-process.js';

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
const period=/^(?:(?:统计|榜单|数据)?日期|统计周期|统计窗口|时间窗口|统计期间|统计时间|月份)$/;
const sales=/^(?:近\d+[日天]|本期)?(?:销量|销售量|销售件数|成交件数|支付件数|支付买家数|成交人数|成交金额|销售额|成交量|支付金额)(?:[（(](?:件|人|元)[）)])?$/;
const numeric=/^[¥￥约+\-＜＞≤≥]?\s*\d[\d.,，\s万千亿人次笔件元单名个%％+至到~～–—\-]*$/;
const positive=v=>numeric.test(v)&&!/^[＜≤-]/.test(v)&&parseFloat(v.replace(/[¥￥约+＞≥,，\s]/g,''))>0;
const fieldName=s=>s.replace(/\s/g,'');

function observation(file,site,row,scope,signals){
 const page=file.browserObservation;
 const fields=row.fields.map(([name,value])=>[text(name,42),text(value.replace(/^<(?=\s*\d)/,'＜').replace(/^>(?=\s*\d)/,'＞'),100)])
  .filter(([name,value])=>name&&useful(value));
 if(new Set(fields.map(([k])=>fieldName(k))).size!==fields.length)return;
 const get=pattern=>fields.find(([name])=>pattern.test(fieldName(name)))?.[1];
 const item=get(product),word=get(keyword),path=get(/^(?:类目|品类|类目名称)$/);
 const subject=item||word||get(/^(?:店铺|竞店)(?:名称|名)?$/)||path||get(/^(?:SKU|规格|型号|款式)$/i);
 if(!subject)return;
 const date=get(period),listed=get(/^上(?:架|新)(?:时间|日期)$/);
 const [priceName,retail]=fields.find(([name,v])=>price.test(fieldName(name))&&numeric.test(v))||[];
 const metrics=fields.filter(([name,value])=>numeric.test(value)&&!price.test(name)&&!period.test(name)&&
  !/日期|时间|ID|编号|电话|联系方式/i.test(name)&&
  (/交易|销量|销售|成交|支付|搜索|流量|访客|浏览|点击|转化|排名|名次|环比|同比|上架天数|买家数|GMV/i.test(name)||signals.has(fieldName(name))));
 if(!metrics.length&&!retail&&!/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(listed))return;
 // Apply the same category and retail-band filters as the final analysis,
 // but to each of the cited rows alone, before selecting any examples.
 const sample={title:site.name,body:'',evidence:site.name,browserObservation:{supervised:true,
  tables:[[fields.map(([k])=>k),fields.map(([,v])=>v)]]}};
 const scoped=scopedSelectionEvidence({muyajuProcess:scope,observations:[sample]});
 if(!scoped.materials.length)return;
 const table=[...scoped.tables.values()][0];
 const inScope=table&&!table.unknownCategory&&!table.unknownPrice&&!table.rows[0]?.own;
 const sold=metrics.find(([k,v])=>sales.test(fieldName(k))&&positive(v));
 const candidate=!!(!page.sync?.inProgress&&item&&inScope&&sold&&date&&/\d|昨日|今天|昨天|今日|本月|本周/.test(date)&&
  retail&&/^[￥¥]?\s*\d+(?:\.\d+)?\s*元?$/.test(retail)&&positive(retail)&&!/价带|价格区间|价格带/.test(priceName));
 const [,t,r]=row.ref.split('-').map(Number);
 const i=page.citations?.findIndex(c=>c.table===t&&c.row===r);
 const citation=page.citations?.[i];
 if(page.quotes&&citation&&page.quotes[i]!==page.tables[t-1][r].join('\t'))return;
 const sourceTable=Number.isSafeInteger(citation?.sourceTable)?citation.sourceTable:t;
 const sourceRow=Number.isSafeInteger(citation?.sourceRow)?citation.sourceRow:r;
 const observed=/^\d{4}-\d\d-\d\d/.exec(citation?.observedAt||page.observedAt)?.[0];
 const location=[site.name,text(file.title,62),observed&&'采集日 '+observed,'原表 '+sourceTable+' · 数据行 '+sourceRow].filter(Boolean).join(' · ');
 const selected=fields.filter(([k])=>period.test(k)||price.test(k)||/^(?:类目|品类|上架日期|上新日期|SKU|规格|榜单名称)$/i.test(k));
 if(sold)selected.push(sold);
 for(const field of metrics.slice(0,3))if(field!==sold)selected.push(field);
 const facts=selected.map(([k,v])=>k+' '+v);
 if(!date)facts.push('未标明统计期');
 return {subject,candidate,inProgress:!!page.sync?.inProgress,word:item?null:word,location,description:facts.join('，'),limits:scoped.limitations};
}

export function selectionStage({goal='',process={},sites=[],files=[],gaps=[],employee}={}){
 const requested=selectionContext(goal);
 const scope={...requested,...process,category:process?.category||requested.category,priceBand:process?.priceBand||requested.priceBand};
 const plan=scope.research;
 const rows=[],pending=[],sources=[],limits=new Set();
 for(const site of sites){
  const name=text(site.name,60);
  if(!name||!site.id)continue;
  const question=plan?.sources?.find(s=>s.id===site.id);
  const signals=new Set((question?.signals||[]).flatMap(signal=>signal.split('|').map(fieldName)));
  const examples=new Map();
  for(const file of files){
   const page=file.browserObservation;
   if(!page||file.partial||page.siteId!==site.id||site.revision!=null&&page.siteRevision!==site.revision)continue;
   for(const row of researchRows([file],site.id)){
    const entry=observation(file,{name},row,scope,signals);
    if(entry)examples.set(JSON.stringify([entry.subject,entry.description]),entry);
   }
  }
  if(!examples.size){pending.push(name);continue;}
  sources.push(name);
  // Limit presentation only. Sample size cannot approve a business decision.
  const chosen=[...examples.values()].sort((a,b)=>Number(b.candidate)-Number(a.candidate)).slice(0,3);
  for(const entry of chosen){
   rows.push(entry);
   for(const note of entry.limits)limits.add(text(note));
  }
 }
 if(!rows.length)return null;
 const focus=rows.find(r=>r.candidate)||rows.find(r=>r.word)||rows[0];
 const anchor='〔'+(rows.indexOf(focus)+1)+'〕';
 const finding=focus.inProgress?'已保存「'+focus.subject+'」'+anchor+'的原始记录，本站尚未核对完。先检查商品、价格和统计口径，暂不据此打样。':
  plan?.outcome==='answer'?'已核实「'+focus.subject+'」'+anchor+'的表内记录。仅按下列原始指标和统计范围使用，未证实跨期变化或因果关系。':
  focus.candidate?'「'+focus.subject+'」有可核对的价格与成交线索'+anchor+'，可进入打样前复核。先核对同款 SKU 的实际成交价及可比期表现，再决定是否打样。':
  focus.word?'先核查搜索词「'+focus.word+'」'+anchor+'对应的具体商品。搜索信号不能证明购买，暂缓打样。':
  '先核实「'+focus.subject+'」'+anchor+'对应的商品规格、售价和成交窗口，暂缓打样。';
 if(focus.candidate)limits.add('商品层面的成交不能直接归到某个 SKU。还需排除促销影响，并确认成本和供应条件。');
 if(pending.length)limits.add('尚无可引用记录的来源有 '+pending.join('、')+'。');
 for(const gap of gaps)limits.add(text(gap,165));
 const target=text(goal)||text(plan?.decision)||[text(scope.category),text(scope.priceBand)].filter(Boolean).join(' · ');
 const body=['# 阶段选品报告',target,text(employee,50)&&'取证岗位　'+text(employee,50),
  '## 当前判断',finding,'本次引用 '+rows.length+' 条样本，来自 '+sources.length+' 个来源。仅代表已读范围，单期记录不能证明增长。',
  '## 可核对的依据',...rows.map((r,i)=>'〔'+(i+1)+'〕「'+r.subject+'」　'+r.description+'\n\n来源　'+r.location),
  '## 下一步',...Array.from(limits).filter(Boolean).slice(0,6).map(note=>'- '+note),
  text(plan?.finishWhen,240)?'本次判断条件　'+text(plan.finishWhen,240):'补齐可比期与对照商品，确认价格、规格和销售口径一致后再判断。'];
 return {title:'阶段选品报告',body:body.filter(Boolean).join('\n\n'),evidence:sources.join('、')+' · 已引用样本',partial:true,origin:'reference'};
}
