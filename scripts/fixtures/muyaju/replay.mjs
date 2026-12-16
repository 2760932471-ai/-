// A deterministic test double for *only* the demo's model transport. Exercises
// actual attachments, assignment, skills, row matching, supervisor checks,
// human handoff and planning. No credentials, platform or AI API are contacted.
import {readBusinessTable} from '../../../public/business-csv.js';
import {sampleFacts,estimate,estimateBalance,period,prior} from './data.mjs';

const reply=value=>({message:{content:JSON.stringify(value)}});
const one=(row,conclusion,limit)=>({
 conclusion,evidence:[{id:row.id,quote:row.quote??row.text}],limitations:[limit]
});
function lines(table){
 if(!table)return [];
 const {header,rows}=readBusinessTable(table.text);
 return rows.map((cells,i)=>({id:table.id,quote:table.text.split('\n')[i+1],...Object.fromEntries(header.map((name,j)=>[name,cells[j]]))}));
}
const growth=(a,b)=>Math.round((a-b)*1000/b)/10;
function report({phase,evidence,sampleScope}){
 const from=label=>lines(evidence.find(row=>row.source.includes(label)));
 const findings=[];
 if(phase==='analysis.market_trend'){
  const first=from('达摩盘'),second=from('商品成交');
  for(const row of first.filter(r=>r.统计周期===period)){
   const old=first.find(r=>r.SKU===row.SKU&&r.统计周期===prior);
   if(!old)continue;
   const change=growth(row.销量,old.销量);
   findings.push({conclusion:row.SKU+' 两周销量为 '+old.销量+' 件和 '+row.销量+' 件。变化率为 ('+row.销量+' − '+old.销量+') ÷ '+old.销量+' ≈ '+change+'%。',
    evidence:[row,old].map(({id,quote})=>({id,quote})),limitations:['仅两周观察。促销、上新和流量变化都可能影响销量。']});
  }
  for(const row of second)findings.push(one(row,row.SKU+' 在 '+row.统计周期+' 的销量字段为 '+row.销量+' '+row.计量单位+'。','核对平台定义与退货口径后再使用。'));
 }
 if(phase==='analysis.market_competition')for(const r of from('边界 BI'))
  findings.push(one(r,r.店铺+' 的 '+r.SKU+' 于 '+r.上架日期+' 上架，标价 '+r.售价+' 元，'+r.功能+'。','监测到上新和标价，缺少成交价与全市场分母。'));
 if(phase==='analysis.keyword_demand')for(const r of from('搜索词'))
  findings.push(one(r,'「'+r.搜索词+'」当周有 '+r.搜索人数+' 人搜索。','搜索人数不能换算成销量，两组人群也可能重叠。'));
 if(phase==='analysis.product_styles'){
  for(const r of from('本店'))findings.push(one(r,r.SKU+' 为'+r.面盖+'面盖，已有'+r.功能+'，标价 '+r.售价+' 元。','仅覆盖本次提交的款式清单。'));
  for(const r of from('边界 BI'))findings.push(one(r,r.SKU+' 以'+r.包装+'出售，页面记录为'+r.功能+'。','缺少内部结构和实物复核。'));
 }
 if(phase==='analysis.customer_feedback'){
  const reviews=evidence.filter(r=>r.kind==='使用评价');
  const issues=reviews.filter(r=>/洗里面|有水垢/.test(r.text));
  if(issues.length)findings.push({conclusion:'去重后的 '+sampleScope.reviews+' 条评价中有 '+issues.length+' 条谈到内侧清洁或水垢。',evidence:issues.map(({id,text})=>({id,quote:text})),
   limitations:['定向小样本，仅用于发现问题。不能推算整体投诉率。']});
  for(const r of reviews.filter(r=>!issues.includes(r)))findings.push(one(r,'使用反馈 · '+r.text,'单条体验，保留与主要假设不同的声音。'));
  for(const r of evidence.filter(r=>r.kind==='购前提问'))findings.push(one(r,'购前顾虑 · '+r.text,'尚未使用，不能记为故障。'));
 }
 if(!findings.length)throw Error('案例输入不完整 '+phase);
 return {findings};
}

function decision({analyses}){
 const all=analyses.flatMap(row=>row.citations);
 const at=(source,sku,when,fragment)=>all.find(r=>r.source.includes(source)&&(!sku||r.variant===sku)&&(!when||r.period===when)&&(!fragment||r.quote.includes(fragment)));
 const ids=(...rows)=>[...new Set(rows.filter(Boolean).map(r=>r.id))];
 const amount=ref=>ref?Number(readBusinessTable(ref.location.split('字段 ').at(-1)+'\n'+ref.quote).rows[0][4]):NaN;
 const a=at('达摩盘','A17',period),b=at('达摩盘','B26',period);
 const check=at('商品成交','A17')||all.find(r=>r.source.includes('商品成交'));
 const oldA=at('达摩盘','A17',prior),oldB=at('达摩盘','B26',prior);
 const own=at('本店'),voice=at('天猫',null,null,'水垢'),pain=at('天猫',null,null,'洗里面');
 const preferA=!!a&&!!b&&!!voice&&!!pain&&growth(amount(a),amount(oldA))>growth(amount(b),amount(oldB));
 const reasons=[];
 if(a&&b)reasons.push({
  text:'A17 从 '+amount(oldA)+' 件到 '+amount(a)+' 件，变化 '+growth(amount(a),amount(oldA))+'%。B26 从 '+amount(oldB)+' 件到 '+amount(b)+' 件，变化 '+growth(amount(b),amount(oldB))+'%。'+
   (preferA?'A17 变化更快，单周样本仍不足以推断长期走势。':'A17 没有表现出更快的增长，先延长观察期。'),citationIds:ids(a,oldA,b,oldB)});
 if(b)reasons.push({text:'三挡款 B26 与 M10 的挡位卖点重合。'+(a?'A17 的可拆结构适合作为差异点核查。':'目标价带内没有可比的可拆款。'),
  citationIds:ids(at('边界 BI','A17'),at('边界 BI','B26'),own)});
 reasons.push({text:'两条评价提到清洗困难。另一条评价偏好切换挡位，单模式新品需验证取舍，保留现款作对照。',
  citationIds:ids(voice,pain,at('天猫',null,null,'喜欢切'),own)});
 const search=all.filter(r=>r.source.includes('搜索词'));
 if(search.length)reasons.push({text:'搜索样本更偏向三挡款。可拆方案针对清洁问题，需另外验证购买意愿。',citationIds:ids(...search)});
 return {
  decision:preferA?'advance':'hold',path:'upgrade',direction:preferA?'先打样可拆面盖手持花洒，保留现有三挡款':'暂不增加可拆款，复查两周后再定',
  scenario:'家庭淋浴后想冲洗面盖内侧，担心拆下后难以装回或渗水。',
  ownFit:'本次清单中的 M10 面盖固定，已有三挡功能。可拆结构及复装密封需要重新验样。',
  competitors:[...new Set(all.filter(r=>r.source.includes('边界 BI')).map(r=>'样本 '+r.variant+' · '+r.quote.split(',')[6]))],
  reasons,requirements:['面盖可拆，能冲洗内侧，复装后不渗水。','保留单头装，更换前核对软管接口。'],
  supplyChecks:['请按 139 元试售价核对含包到仓价、起订量与补货周期。','取样与 M10 同水压对照，记录拆洗用时、复装渗漏和挡位偏好。'],
  limits:['两份样表可能来自同一交易系统，数值一致只能说明记录能对上。','仅凭这两个七天窗口不能推断热销或增长原因。若复装漏水、成本超限或用户需要多挡，停止推进。'],
  // The double deliberately proposes agreement even in mismatch tests.
  // Production validation, rather than this script, must reject those.
  crossChecks:a&&check?[{citationIds:ids(a,check),sku:'same',metric:'same',period:'same',metricName:'销量',verdict:'support',
   reason:'两张样表中的当周销量可以核对。',followUp:'补查两份报表的退款处理方式、流量与活动记录。'}]:[]
 };
}

function proposal({phase,product}){
 const f=product.facts;
 const part=(title,text,...idx)=>({title,text,factQuotes:idx.map(i=>f[i])});
 const sections={
  'planning.position':[part('把清洗动作讲清楚','面向想定期冲洗花洒内部的家庭，优先展示可拆面盖与清洗动作。单一出水模式需提前说明。',1,3)],
  'planning.main':[part('面盖可拆','3:4 竖图用于手机端带字展示。副标题用「拆下后可冲洗内侧」，角落标注「手持花洒 / 单头装」。用 1:1 白底无字图单独核对轮廓。',0,1,2,5,6)],
  'planning.detail':[part('从清洗问题切入','首屏拍清面盖与本体的接缝。下一屏用实物依次展示拆下、冲洗和复装。',1),part('怎么装回去','拍摄密封复核动作，再展示包装清单与模式限制。',2,3,4)],
  'planning.sku':[part('M11 · 象牙白 · 单头','单一出水模式。单头装，不含软管和支架。请先核实自家接口。',0,2,3)],
  'planning.video':[part('15 秒实拍清单','0–3 秒拍面盖接缝。3–8 秒拆下并冲洗内侧。8–12 秒复装检查。最后 3 秒展示单头包装。',1,2,4)],
  'planning.review':[part('发布前复核','主图与 SKU 均写单头装。提示只有一种出水模式。不得声称增压、除菌、防堵或永久防漏。',0,2,3)]
 }[phase];
 if(!sections)throw Error('未定义的策划分支 '+phase);
 const design=phase==='planning.main'?{ratio:'3:4',use:'feed',placement:'top',typeStyle:'editorial',headline:'面盖可拆',
  subtitle:'拆下后可冲洗内侧',packLabel:'手持花洒 / 单头装'}:null;
 return {sections,design,issues:[],pending:['演示回执只用于测试。上线前需同款实拍、核对包装、实测复装密封并确认所投图位要求。']};
}

export function fixtureModel(calls){
 return async(_,messages)=>{
  if(messages.length===1)return reply('ok');
  const c=JSON.parse(messages[1].content);
  calls.push(c);
  if(c.phase==='selection_dispatch')return reply({fit:'high',category:'花洒',reason:'在目标价格带内对照新品和在售款，核对使用问题后向采购交接。',skills:[
   'market_trend','market_competition','keyword_demand','product_styles','customer_feedback'
  ].map(id=>({id:'analysis.'+id})),research:{
   decision:'在目标价格带内判断哪款手持花洒值得打样。',outcome:'recommend',
   hypothesis:'面盖可拆的款式在使用反馈和实际成交上都值得关注。',counterexample:'搜索热度没有转化，或原始成交记录互相冲突。',
   finishWhen:'核实同款同周的成交记录、评价与已有款式，说明不足并给出采购待核问题。',
   sources:[{id:'workspace',question:'对照本次附件中的实际成交和使用反馈',signals:['商品名称','销量'],subject:'product',comparison:'single',
    why:'搜索热度无法单独证明实际成交。',enoughWhen:'找到带商品款号和统计周期的成交引文。'}]}});
  if(c.phase==='employee_proposal')return reply({skills:c.assigned.map(s=>({id:s.id,question:'核对本人负责的原始记录，辨明对象和统计口径。'})),
   reason:'按委托拆开核对搜索、成交和实际体验。',objection:'热度更高的款式，成交是否也更好？'});
  if(c.phase==='goal_review'){
   const refs=c.evidence.map(e=>e.ref);
   const conflict=c.conflicts.length>0;
   const sales=c.evidence.filter(r=>r.period===period&&r.fields&&Object.fromEntries(r.fields).计量单位==='件'&&Object.fromEntries(r.fields).销量);
   const target=sales.filter(r=>r.variant==='A17');
   const comparable=new Set(target.map(r=>r.document)).size>1;
   const state=conflict?'conflict':comparable?'enough':'missing';
   const current=sku=>sales.find(r=>r.variant===sku);
   const units=sku=>Object.fromEntries(current(sku).fields).销量;
   const resolution=state==='enough'&&current('B26')?'本周三挡款 B26 销量 '+units('B26')+' 件，可拆款 A17 销量 '+units('A17')+' 件。绝对销量与增速应分开判断。':'成交记录还不能相互验证，无法用搜索热度补齐缺口。';
   return reply({state,refs,reason:conflict?'同款同期销量不一致，暂不主张采购。':!comparable?'缺少另一份同款、同周、按件统计的销量记录。':'两张表可对照本周销量，也有实际使用反馈。初筛可以结束，采购仍需核对样品和成本。',
    objections:c.objections.map(o=>({id:o.id,decision:'upheld',resolution,refs:sales.map(r=>r.ref)}))});
  }
  if(c.phase==='goal_replan')return reply({reason:'本次仅允许用附件，需补充来源方的说明。',skillId:null,source:null});
  if(c.phase==='analysis.opportunity'&&c.muyajuProcess?.qualitative){
   const quote=c.analyses.flatMap(a=>a.citations).find(row=>row.quote.includes('洗里面'));
   return reply({decision:'verify',path:'new',directions:[{name:'可拆面盖',priority:'优先验证',scenario:'清洗花洒内侧',
    observation:quote.quote,hypothesis:'拆开面盖可能改善清洁体验。',alternative:'用清洁工具可能也能解决。',
    test:'在相同水垢下对比拆洗和使用清洁工具。',goWhen:'拆洗更方便且密封完好',stopWhen:'复装后漏水',
    citationIds:[quote.id]}],supplyChecks:['核对密封件的耐用性。']});
  }
  if(c.phase==='analysis.opportunity')return reply(decision(c));
  if(c.phase?.startsWith('analysis.'))return reply(report(c));
  if(c.phase?.startsWith('planning.'))return reply(proposal(c));
  throw Error('未预期的演示调用 '+c.phase);
 };
}
export function sampleReply(opportunityId,budget=estimate){
 if(estimateBalance(budget)<budget.required)return null;
 return {...sampleFacts,opportunityId};
}
