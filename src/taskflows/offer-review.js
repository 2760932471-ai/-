import {askStudy} from './study-sources.js';
import {sourcingPriority,verifiedOfferChoice,matchesSourcingQuery,offerFacts} from '../../public/sourcing.js';

const metrics={
 price:['展示价','元'],repurchase:['采购方回购率','%'],dispatchHours:['标注发货时限','小时'],
 firstBatchCost:['按起订量估算首批货款','元'],margin:['估算单件收益','元']
};
const priorities={quote:'核对报价与采购方回购率',repeat:'优先看采购方回购率',supply:'优先看履约与交期',
 minimumOrder:'优先比较同单位起订量',periodMargin:'比较同期收益',unitMargin:'比较同规格单件收益',marketDemand:'核对细分款和供货条件'};
const directions={
 shape:['突出商品完整轮廓与使用方向。','对照整体和局部外观，说明可见结构。'],
 detail:['选择能够看清主体和一个真实结构细节的角度。','先呈现整件商品，再近看参考图中可核对的结构细节。'],
 context:['在真实使用场景中展示商品，保持合理的支撑、比例和安装关系。','按使用顺序展示商品与场景的关系，未核实的适配条件留待确认。']
};

function card(row){
 const {sku,title,price,terms,repurchase,dispatchHours,firstBatchCost,margin,minimumOrder}=row;
 return {sku,title,price,terms,repurchase,dispatchHours,firstBatchCost,margin,minimumOrder,facts:offerFacts(row.facts).slice(0,8)};
}

export function visualDirection(review,sku,kind){
 if(!review||review.sku!==sku||typeof review.focus!=='string'||!Object.hasOwn(directions,review.focus)||!['main','detail'].includes(kind))return '';
 return '选款后的画面重点 · '+directions[review.focus][kind==='main'?0:1]+
  '以本款实物和委托要求为准，不照搬其他候选。采购价、回购率、动销假设和竞店数据不可作为图片文案。';
}

const proposalGuide='复核供应候选。按目标、市场原文与实际可比指标决定试样款。不能用批发数据推断零售销量。每项都来自 candidates，禁止生成新 SKU。尊重 explicitPriority 和市场方向，一般保留初筛首选 baseline。只有用户委托综合选择（priority 为 quote）时，可以因更高采购方回购率、更低首批货款或更短发货时限改选，改选时 against 必须是原首选。metric 为 price、repurchase、firstBatchCost、dispatchHours、margin 中两款都有数字的一项，values 原样依次引用两款的该字段。若有试样偏好 trialFeature，综合选择时也可依据这种特征改选，metric 填 feature，values 第一项为 trialFeature，第二项为对照款的相应差异特征。两项都必须是对应标题或 facts 中独有的逐字短语。focus 按商品挑选画面重点 shape（外形）、detail（结构）或 context（使用场景）。仅输出 {"sku":"首选编号","against":"对照编号","metric":"字段名","values":[首选数值,对照数值],"focus":"画面重点"}。不足以比较就返回 {}。';

export async function reviewOffers(ctx,{ranked,criteria,market,methods}){
 const eligible=ranked.filter(r=>r.eligibility==='eligible');
 if(!eligible.length)return;
 const priority=sourcingPriority(criteria,ctx.request);
 const candidates=eligible.slice(0,12).map(card);
 const receipt={status:'single'};
 let decision,focus;
 if(candidates.length>1){
  const raw=await askStudy(ctx,ctx.call,'sourcing_offer_review',proposalGuide,{
   priority,explicitPriority:criteria.priceFirst?'price':criteria.decisionPriority,marketQuery:criteria.marketQuery,
   approach:market?.design?.strategy,rationale:market?.design?.reason,trialFeature:criteria.trialFeature,
   trial:market?.tentative?{reason:market.reason,risk:market.risk}:undefined,
   checks:market?.design?.checks,options:market?.design?.options,test:market?.design?.test,
   observations:(market?.rows||[]).filter(row=>market.ids?.includes(row.id)||market.comparisonIds?.includes(row.id))
    .slice(0,6).map(({id,text,kinds})=>({id,text,kinds})),
   methods:methods?.map(m=>m.name),baseline:eligible[0].sku,candidates
  },receipt);
  if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&!Object.keys(raw).length)receipt.status='abstained';
  if(raw&&[raw.sku,raw.against].every(id=>candidates.some(c=>c.sku===id))&&
    verifiedOfferChoice(eligible,criteria,priority,raw)){
   const {sku,against,metric,values}=raw;
   decision={sku,against,metric,values};
   focus=typeof raw.focus==='string'&&Object.hasOwn(directions,raw.focus)?raw.focus:null;
   receipt.status='adopted';
  }
 }
 return {status:receipt.status,baseline:eligible[0].sku,considered:candidates.map(r=>r.sku),decision,focus};
}

function label(row){
 return '「'+row.title.slice(0,54)+'」展示价 ¥'+row.price+
  (row.repurchase==null?'，回购率未披露':'，采购方回购率 '+row.repurchase+'%')+
  (row.minimumOrder?'，'+row.minimumOrder.count+row.minimumOrder.unit+'起订':'');
}

export function summarizeOffers(review,ranked,criteria,request){
 const eligible=ranked.filter(r=>r.eligibility==='eligible');
 const first=eligible[0];
 if(!first)return;
 const decision=review.decision;
 const runner=eligible.find(r=>r.sku===decision?.against)||eligible[1];
 const changed=first.sku!==review.baseline;
 const priority=sourcingPriority(criteria,request);
 const marketFit=criteria.marketQuery&&matchesSourcingQuery(first,criteria.marketQuery);
 const basis=criteria.priceFirst&&priority==='quote'?'按指定的低价优先条件比较。':marketFit?(criteria.tentative?'符合试样假设「':'与调查方向「')+criteria.marketQuery+(criteria.tentative?'」。':'」一致。'):criteria.marketQuery?'暂缺符合条件的调查款，只保留同品类试样。':'';
 const route={single:'仅一款符合条件，未作双款复核',no_model:'未连接可用分析模型，按规则初筛',budget:'复核预算不足，按规则初筛',
  abstained:'模型未给出可比较的两款，按规则初筛',invalid:'模型建议未通过报价或条件核对，保留初筛结果',failed:'模型复核请求未完成，保留初筛结果',adopted:'模型复核已通过报价核对'}[review.status];
 const lines=['共比较 '+ranked.length+' 款，符合采购条件 '+eligible.length+' 款。'+basis+route+'。',
  (changed?'改为优先试样':'优先试样')+label(first)+'。'+(runner?'对照款'+label(runner)+'。':'')];
 let reason=priorities[priority]+'，先核实样品与对应报价规格。';
 if(decision?.metric==='feature'){
  const [feature,other]=decision.values;
  reason='按查报价前定下的试样偏好，首选款标有「'+feature+'」，对照款标有「'+other+'」。拿样时要确认实际发货规格。';
  if(first.price>runner.price)reason+='首选展示价多 ¥'+(first.price-runner.price).toFixed(2)+'，需核实溢价能否接受。';
 }else if(decision){
  const [name,unit]=metrics[decision.metric];
  const [a,b]=decision.values;
  const delta=Math.round(Math.abs(a-b)*100)/100;
  const comparison=delta?'，首选'+(a>b?'高 ':'低 ')+delta+(unit==='%'?' 个百分点':unit):'，两款持平';
  reason=(criteria.priceFirst&&priority==='quote'?'按可核实的进价从低到高排序':priorities[priority])+'。'+name+'分别为 '+a+unit+' 和 '+b+unit+comparison+'。';
  if(changed&&first.price>runner.price)reason+='首选展示价多 ¥'+(first.price-runner.price).toFixed(2)+'，需核实溢价能否接受。';
  if(decision.metric==='price')reason+='需核实对应的规格、计价单位和阶梯价。';
 }else if(runner&&priority==='quote'){
  const delta=first.price-runner.price;
  const both=first.repurchase!=null&&runner.repurchase!=null;
  reason=delta?'首选展示价比对照款'+(delta<0?'低 ':'高 ')+'¥'+Math.abs(delta).toFixed(2)+'。':'两款展示价相同。';
  if(both){
   const diff=Math.round((first.repurchase-runner.repurchase)*100)/100;
   reason+=diff?'采购方回购率'+(diff>0?'高 ':'低 ')+Math.abs(diff)+' 个百分点。':'采购方回购率相同。';
  }else reason+='采购方回购率资料不齐，无法直接比较。';
  reason+='先核对规格、计价单位和阶梯价。';
 }
 lines.push(reason);
 const removed=ranked.find(r=>r.eligibility!=='eligible'&&r.eligibilityReasons?.length);
 if(removed)lines.push('暂不选「'+removed.title.slice(0,42)+'」，'+removed.eligibilityReasons[0]+'。');
 lines.push('采购报价不能证明同款零售动销。'+(first.margin==null?'售价或成本资料不全，利润待核实。':'')+
  '若起订条件、规格或到手成本不符，需重新比较。');
 return {...review,sku:first.sku,reason,summary:lines.join('\n'),focus:review.focus||'shape'};
}
