import {bathroomScope,departmentRow,sinkCategory,sinkRow,sinkScopeFor,departmentProduct,titleLead,requiresProductSubject} from './selection-subject.js';
import {createHash} from 'node:crypto';
import {researchText} from './research-plan.js';
import {tableRow,cleanCell,misquotedMetric} from './selection-measures.js';
import {selectionChannel} from './selection-analysis.js';
import {estimateLimit,soldLimit,opportunityCriteria} from './muyaju-process.js';

// The model interprets consumer behaviour. The host supplies the identities,
// source boundaries and observations that the owner and reviewer share.
const unique=items=>[...new Set(items.filter(Boolean))];
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identity=ref=>[ref.siteId,ref.source,ref.location,ref.quote,ref.period,ref.variant,ref.ownSku,ref.feedbackKind,ref.clueOnly===true];
export const observationDigest=ref=>hash(identity(ref));
const paths=new Set(['new','extend','upgrade','unknown']);
const priorities=['优先验证','备选','暂缓'];
const maxIdeas=5;
const steps=['observation','hypothesis','alternative','test','stopWhen'];

export function decisionFindings(file,ids){
 const rows=Array.isArray(file.selectionFindings)?file.selectionFindings:[];
 return rows.flatMap(row=>{
  if(!Array.isArray(row?.indices)||!row.indices.length||row.indices.some(i=>!Number.isInteger(i)||!ids[i]))return [];
  const result={refs:unique(row.indices.map(i=>ids[i]))};
  for(const key of steps){
   const value=researchText(row[key==='observation'?'conclusion':key],280);
   if(value)result[key]=value;
  }
  return result.observation?[result]:[];
 });
}

// Only contrast cells in one row. Equal buckets do not prove a share,
// and a link's listing age is never a denominator for a reporting window.
function comparisons(row,ref,channel){
 if(!row)return [];
 const cells=pattern=>row.field(pattern);
 const checks=[];
 if(channel==='蝉妈妈'){
  const total=cells(/^昨日销量$/);
  const same=['直播','视频','商品卡'].filter(label=>total&&/\d/.test(total)&&cells(new RegExp('^'+label+'销量$'))===total);
  if(same.length)checks.push(same.join('、')+'销量与昨日销量的预估显示值相同。对照达人覆盖和展示方式，不能据此换算精确占比或认定功能驱动。');
 }
 if(cells(/^上架天数$/)&&cells(/^(成交件数|成交量|销量)$/))
  checks.push('上架时长和成交统计窗口分开。用同一时期相近链接作对照，不推算日销。');
 if(cells(/^(已售|已售件数)$/)&&(!ref.period||channel==='边界 BI'))
  checks.push('已售保留原文和加号。上新日与监控窗口不说明销售周期，不能归为上新后的销量。');
 if(cells(/^(店铺旁计数|当日上新数)$/))checks.push('店铺旁计数和单日上新数只描述监控列表，不能作为本款销量。');
 if(cells(/^详情展示价$/))checks.push('保留详情展示价的优惠和起价限定，未确认实际规格前不归入目标成交价带。');
 if(cells(/^主图说明$/))checks.push('主图说明是页面提供的文字，不代表已检查原图或核实产品效果。');
 if(channel==='达摩盘'&&cells(/^付费点击量$/))
  checks.push('付费点击与成交分别判断。检查投放、促销能否解释表现，只有可比历史或平台增速能说明增长。');
 if(channel==='生意参谋'&&cells(/^榜单类型$/)==='交易增速'&&!cells(/^(交易增速|成交增速|增长率)$/))
  checks.push('入选增速榜只提供候选。没有增速字段或基期，不推断增长幅度。');
 if(cells(/^(支付买家数|支付人数)$/)&&cells(/^访客数$/))
  checks.push('购买和访问分开。比较曝光差异和购买线索，不能用访客数排序需求。');
 if(ref.feedbackKind==='购前提问')checks.push('先验证购买顾虑能否靠选购说明消除，不计为使用故障。');
 if(cells(/^(?:价格带|价带|价格区间)$/)&&!cells(/^(?:单价|零售价|到手价|售价)$/))
  checks.push('仅见价带。核实对应规格、单品和套装，不得认定目标 SKU 成交价。');
 return checks;
}

function facts(ref){
 const row=tableRow(ref);
 const product=row?.field(/^(?:天猫)?(?:商品|宝贝|产品|竞品)(?:名称|标题|名|信息)?$|^品名$/);
 const sku=cleanCell(ref.variant||row?.field(/^(?:商品规格|规格|SKU|SKU编码|型号)$/i));
 const listing=row?.field(/^(?:天猫商品ID|商品ID|宝贝ID)$/i);
 const shop=row?.field(/^(?:所属)?店铺(?:名称|名)?$/);
 const owned=!ref.clueOnly&&cleanCell(ref.ownSku);
 const channel=selectionChannel(ref);
 const label=ref.feedbackKind||(
  channel==='蝉妈妈'?'站外预估':channel==='边界 BI'?'竞店上新':
  !product&&row?.field(/搜索词|关键词|热搜词/)?'搜索线索':owned?'本店记录':product?'商品观察':'原始记录');
 return {channel,product,sku,owned,label,listing,shop,checks:comparisons(row,ref,channel)};
}

// Keep a tangible product separate from a modification, a user action or
// a prop. The candidate's own evidence is the only source for a default
// search. For an explicit brief the operator also supplies the subject.
export function candidateSubject(process,idea,citations){
 const target=cleanCell(process?.category);
 const name=cleanCell(idea?.name);
 const department=bathroomScope(target);
 let sinkSubject='',hardwareSubject='';
 for(const ref of citations){
  if(!ref)continue;
  const row=tableRow(ref);
  const path=row?.field(/^(?:类目|品类|类目名称|商品类目)$/);
  const title=row?.field(/^(?:天猫)?(?:商品|宝贝|产品|竞品)(?:名称|标题|名|信息|款式)?$|^品名$/);
  const word=row?.field(/^(?:搜索词|搜索关键词|关键词|热搜词)$/);
  // No shop, title of the report, metric or adjacent row can name the item.
  const item=title||word||(!row?cleanCell(ref.quote):'');
  if(!item)continue;
  const sink=sinkCategory(path);
  const scope=sinkScopeFor(process,ref.siteId);
  if(scope&&!department&&!title)continue;
  if(title&&(sink&&department||scope&&!department)){
   // Separate directions may cite a kit and a single basin. They must
   // not share a sales figure or become a single procurement item.
   const kind=sink||scope;
   if(!scope||!sinkRow(path,title,scope)||!sinkRow(path||sinkCategory(kind),name,kind))return '';
   if(sinkSubject&&sinkSubject!==kind)return '';
   sinkSubject=kind;
   continue;
  }
  if(department){
   if(!departmentRow(path,item))continue;
   const product=departmentProduct(item,path);
   const named=departmentProduct(name,path);
   if(product&&named&&(product.includes(named)||named.includes(product)&&item.includes(named)))hardwareSubject||=product;
  }else if(target){
   // A linked SKU review may describe the action without repeating the
   // name of the item specified by the operator. Do not infer it for an
   // open brief or from anonymous comments.
   const skuReview=process.scopeSource==='request'&&ref.feedbackKind&&ref.ownSku&&!ref.clueOnly&&!title;
   if(skuReview||item.includes(target)||titleLead(item,target,path)){
    const noun=cleanCell(idea?.subject);
    if(/^[\p{L}]{2,16}$/u.test(noun)&&name.includes(noun)&&title?.includes(noun)&&
       (noun.includes(target)||path?.includes(target)))return noun;
    if(process.scopeSource!=='employee'||name.includes(target))return target;
   }
  }else{
   const product=departmentProduct(item,path);
   if(product)return product;
  }
 }
 return sinkSubject&&hardwareSubject?'':sinkSubject||hardwareSubject;
}

// Even a row with no price or store affiliation can identify a test.
// Only quoted values can establish a variant, period or store attribution.
export function operatingContext(refs,process){
 const observations=[...refs].map(([id,ref])=>{
  const {channel,product,sku,owned,label,listing,shop,checks}=facts(ref);
  return {ref:id,channel,kind:label,...(listing?{listing}:{}),...(shop?{shop}:{}),...(checks.length?{checks}:{}),...(product?{product}:{}),...(sku?{sku}:{}),...(owned?{ownSku:owned}:{})};
 });
 return {observations,ownership:observations.some(r=>r.ownSku)?'仅标有 ownSku 的本款有归属依据':'无已核实的本店款号，按市场样本判断，不等待店铺资料',
  priceGoal:process.priceBand||'未指定目标价带',priceRule:'核对相同规格。榜单价带、链接起价、单品成交价和供方到货成本分列，缺失不猜。'};
}

export const operatingBrief=[
 '每款的 refs 仅填写 evidence 中实际存在的 ref 字符串，例如 ["e1"]。商品 ID、报告行号和上次任务的编号都不能作为 ref。每款单独提供完整依据和验证条件。',
 '作为主办人，由你决定先试哪一种商品改法、为什么、何时换方向。先看原始 evidence。reports 的五项分析、过往判断和调研计划只能提出假设。只引用本轮 e 编号。不要按报告篇数、同一记录的重复出现或固定销量门槛打分。',
 '用一件具体商品、一个可定位的原词或一次使用动作切入。把场景写到人、动作、使用条件、现有解法和不便。区分直接反馈、购前顾虑与根据商品特征推断的问题。榜单快照只说明出现过。比较同周期同规格时保留销量区间和单位，不把单期排名当成增长，不把达人覆盖当成商品力。',
 '逐款提出能竞争的解释。比如功能实际解决了什么、换成低价组合或直播演示是否同样解释观察。指出两种解释各自预期的不同现象。test 写一个能把它们分开的低成本对照办法，保持哪些条件相同、改变什么、观察什么。goWhen 和 stopWhen 必须导致不同动作。若瓶颈在实物或报价，交验证任务，不再刷榜。',
 '先比较维持现状、只改说明、单加配件、改结构、另找供方中最强的便宜替代方案。说明为何这一款更值得先占用一次验证机会、别的办法何时反超。没有可靠对照不编第二款，允许只试一个方向或全部暂缓。优先验证是试验顺序，不能说已打样、下单或批准采购。',
 '先核实每个候选的商品主体属于 brief.category 或 brief.stationCategories 明确允许的本站范围，并由该方向引用的商品标题或用户原话支持。水槽单品和套餐分别判断，配件、店铺名和其他渠道的类目不能扩大范围。subject 填原文中的具体通用品名。name 先写具体实物再写改进点，避免只写尺寸、适配、组合或场景。不能把道具、柜内物品、使用者服装或配套商品当作候选。默认经营范围只限定调查对象，不能证明本店已经销售。没有匹配商品时不推荐其他行业商品。',
 '没有本店资料，直接从市场机会出发。用可见竞品、用户原做法或最简单的替代样作对照，提出具体试法，不要求先提供本店档案。不虚构本店已有、空白、畅销、缺陷、成本、毛利或供应。若用户明确要核实本店事实，标明该事实未决。目标价带是委托条件，不能当作已观察价格。',
 opportunityCriteria,estimateLimit,soldLimit,
 'path 用 new 表示竞品或站外切入，extend 需要引用本店基础款，upgrade 需要同一自有款使用评价、重复问题和畅销依据，否则用 unknown。只有购前提问可先试选购说明。没有证据的性能只写测试目标。仅采用已关联到同一商品的天猫详情已售，不发起额外搜索或评价采集，其他渠道的流量不能等同于站内需求。',
 '仅走 upgrade 时，在该款中另附 usageProof:[{ref:"e编号",quote:"指向同一使用障碍的原话片段"}]，至少两条不同使用原话，并引同一自有款销售或本店明确标注的畅销依据。只有一条也能设计小样对照，此时用 unknown，不声称反复问题或已是爆款。没有实物时可以先试选购说明或对照样，不建议直接改模。',
 '首选方向要能独立交给采购。名称用实物名加一个改动，尽量不超过 16 字。场景写谁在什么情况下遇到什么问题。观察写清具体商品和证据口径，不能把搜索、点击或站外估算写成站内成交。没有本店款号不假设有可复用母款。每项尽量在 45 字内说完整。不要在同一项中揉进其他备选。',
 '对比基准只引用同一方向里的实物和规格。requirement 写需要保留或改变的部件及预期价值。supplyQuestion 写请采购带回的同规格报价、配件或交付条件。test 说明如何做同条件对照，goWhen 与 stopWhen 分别写清可观察的结果和下一步。禁止臆造售价、成本、销量或效果。',
 '只给业务结论，不输出思考过程、网址、联系方式或操作指令。每项一句短话。按先后顺序，最多五个有据可查的不同改法，仅一项可优先验证。若首选有分歧，备选要能单独判断。每款 refs 绑定本款所依据的所有原文，按主要观察在前排序。objection 仅写影响整份委托的实质异议，逐款反例放入 alternative。',
 '只输出 JSON {"candidates":[{"subject":"原文中的通用品名","name":"具体产品与改法","path":"new|extend|upgrade|unknown","priority":"优先验证|备选|暂缓","refs":["e1"],"scenario":"谁在什么条件下完成何种动作","observation":"本款原始观察，保留原口径","hypothesis":"可能的需求和预期现象","alternative":"有力的竞争解释和另一种预期","simpler":"更省投入的替代做法","tradeoff":"为何先试或不试，比备选多解决什么、要付何种代价","test":"保持条件一致的最小验证","goWhen":"什么结果支持什么下一步","stopWhen":"什么结果下停止或改选哪种做法","owner":"负责验证的岗位","requirement":"想保留、改进或补齐的产品要求","supplyQuestion":"采购或产品部可以按具体规格回复的问题"}],"objection":""}。'
].join(' ');

export const operatingReview=[
 '先逐款对照委托品类、商品名称与主要引文。商品不在范围内、用场景道具替换商品或原文只支持另一个品类时必须 reject，不能因有真实数据就通过。名称要能区分具体实物和拟验证的改法。',
 'advice.candidates 是主办人按验证价值排列的独立决定。逐款核对动作、观察、解释、简便替代方案和改判条件。先找能推翻建议的事实。不得编造本店情况或把竞品能力当成我方能力。没有本店资料可以支持市场机会试验，不能以此认定本店缺款。若明确委托核实自有款而没有证据，则保留缺口。',
 '对照同款、同规格和同一统计期间。质疑市场因果、错误计量、把价格带当成交价、把流量或活动当产品力、缺乏区分度的测试。可执行的验证动作只需相关原始观察和合乎边界的假设。逐款判断无需新增网站。支持所有决定或明确采用其中证据成立的子集时，整体可给 enough。全局异议、必查缺口或共同前提不成立仍需给 missing 或 conflict。',
 '核对 usageProof 原话有无描述同一使用障碍。不同问题、同一条评价的转述或不同款号不能合并。仅见零星成交不可断言本店爆款。已售下限和成交统计周期要分开。',
 '用 candidateReviews 代替单条 adviceReview。每个 id 恰好一次，按原始材料分别返回 {"id":"主办候选的id","decision":"support|revise|reject","reason":"说明支持的范围或哪项事实推翻哪种动作","refs":["e1"]}。支持必须覆盖该候选全部 refs。所有裁定所引编号都要列在顶层 refs 中。不得改写方向、顺序或验证动作。'
].join(' ');

const businessFields=['name','scenario',...steps,'simpler','tradeoff','goWhen','owner','requirement','supplyQuestion'];
function claimedOwn(text){
 return /(?:本店|自家|慕雅居|我方|我们)(?:目前|当前|在售|的)?(?:已有|现有|没有|无同款|存在空白|尚无|未覆盖|缺少同款|可复用|能够提供|畅销款|爆[品款]|库存充足|可供货|成本为|毛利为)/.test(text.replace(/(?:如果|若|假设|假如|即使|一旦|核实|确认|核对)(?:本店|自家|慕雅居|我方|我们)/g,''));
}

// Verify wording, identity and distinct observations here. The independent
// reviewer must still decide whether the quoted issues mean the same thing.
function upgradeProof(raw,refs,ids,own){
 if(!Array.isArray(raw.usageProof)||raw.usageProof.length<2||raw.usageProof.length>ids.length)return;
 const seen=new Set(),proof=[];
 let sku;
 for(const item of raw.usageProof){
  const ref=refs.get(item?.ref),quote=researchText(item?.quote,120);
  if(!ids.includes(item?.ref)||!ref?.ownSku||ref.clueOnly||ref.feedbackKind!=='使用评价'||
    !quote||cleanCell(quote).length<2||!cleanCell(ref.quote).includes(cleanCell(quote)))return;
  sku??=cleanCell(ref.ownSku);
  if(!own.includes(sku)||cleanCell(ref.ownSku)!==sku||seen.has(cleanCell(ref.quote)))return;
  seen.add(cleanCell(ref.quote));
  proof.push({ref:item.ref,quote});
 }
 const sold=ids.some(id=>{
  const ref=refs.get(id);
  if(ref.clueOnly||cleanCell(ref.ownSku)!==sku)return false;
  const row=tableRow(ref);
  const label=row?.field(/^(?:商品定位|商品标签|本店定位|款式定位|本店标签)$/);
  if(/^(?:自有|本店)?(?:爆款|畅销款|主力款|热销款)$/.test(label))return true;
  const value=row?.field(/^(?:销量|支付件数|支付买家数|成交件数|销售额|销售件数)$/);
  return /^\d[\d,.]*(?:件|人|元)?$/.test(value)&&Number.parseFloat(value)>0;
 });
 if(sold)return proof;
}
// Normalise only an explicit evidence number. Never guess from a row
// position, item name, product ID, or a link belonging to another worker.
function evidenceId(id,refs){
 if(typeof id!=='string')return;
 const value=id.trim();
 if(refs.has(value))return value;
 const match=value.match(/^(?:\[(e[1-9]\d*)\]|(e[1-9]\d*))$/i);
 if(!match)return;
 const key=(match[1]||match[2]).toLowerCase();
 if(refs.has(key))return key;
}
const fieldLabels={name:'商品和改法',scenario:'使用场景',observation:'样本观察',hypothesis:'待验证需求',
 alternative:'其他解释',test:'对照试验',stopWhen:'停止条件',simpler:'简单替代办法',tradeoff:'取舍理由',
 goWhen:'继续条件',owner:'负责人',requirement:'产品要求',supplyQuestion:'供货核实项'};
function readCandidate(raw,refs,process,reject){
 if(!Array.isArray(raw?.refs)||!raw.refs.length||raw.refs.length>16)return reject('缺少本款可核对的原始引文编号，或超过 16 条。');
 const lookup=raw.refs.map(id=>evidenceId(id,refs));
 if(lookup.some(id=>!id))return reject('引用编号不在本轮证据中。请按原始引文重新核对。');
 if(!priorities.includes(raw.priority)||!paths.has(raw.path))return reject('缺少明确的验证顺序或产品路径。');
 const ids=unique(lookup),citations=ids.map(id=>refs.get(id));
 const row={path:raw.path,priority:raw.priority,refs:ids};
 const own=unique(citations.filter(ref=>!ref.clueOnly).map(ref=>cleanCell(ref.ownSku)));
 for(const key of businessFields){
  const value=researchText(raw[key],key==='name'?90:key==='owner'?32:280);
  if(!value)return reject('缺少可核对的'+fieldLabels[key]+'。');
  if(misquotedMetric(value,citations))return reject(fieldLabels[key]+'的数字或指标口径与所引原文不符。');
  row[key]=value;
 }
 if(row.hypothesis===row.alternative||row.goWhen===row.stopWhen||row.test===row.stopWhen)
  return reject('试验未区分不同解释或继续、停止条件。');
 if(!own.length&&businessFields.some(key=>claimedOwn(row[key])))return reject('本店持有或供货判断缺少同款依据。');
 if(!own.length&&['extend','upgrade'].includes(row.path))row.path='unknown';
 if(row.path==='upgrade'){
  const proof=upgradeProof(raw,refs,ids,own);
  if(proof)row.usageProof=proof;
  else row.path='unknown';
 }
 // Keep the same key when a supplementary quote changes the order of e ids.
 const subject=candidateSubject(process,{name:row.name,subject:raw.subject},citations);
 if(requiresProductSubject(process)&&!subject)return reject('品名、委托类目与本款商品标题无法相互核对。');
 if(subject)row.subject=subject;
 const primary=facts(citations[0]);
 row.id='c'+hash([row.name,primary.owned||primary.listing||primary.product||'',primary.sku]).slice(0,10);
 return row;
}

export function readOwnerDecisions(raw,refs,process,excluded=[]){
 if(!Array.isArray(raw?.candidates)||!raw.candidates.length||raw.candidates.length>maxIdeas){
  excluded.push({name:'主办建议',reason:'未收到一至五款可逐项核对的建议。'});
  return;
 }
 // An invalid sibling cannot erase a valid choice. Never borrow its
 // evidence, turn it into a new suggestion, or promote a backup's priority.
 const candidates=raw.candidates.map((c,i)=>readCandidate(c,refs,process,reason=>{
  excluded.push({name:'第 '+(i+1)+' 个候选',reason});
 })).filter(Boolean);
 if(!candidates.length)return;
 if(new Set(candidates.map(c=>c.id)).size!==candidates.length||candidates.filter(c=>c.priority==='优先验证').length>1){
  excluded.push({name:'候选排序',reason:'商品建议重复或同时指定多个优先方向。'});
  return;
 }
 candidates.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority));
 const first=candidates[0];
 const ids=unique(candidates.flatMap(c=>c.refs));
 return {candidates,direction:first.name,reason:first.tradeoff,check:first.test,objection:researchText(raw.objection),refs:ids};
}


// A review acts on an existing candidate. No free-text decision, ranking,
// associated product or additional recommendation can enter at this point.
export function reviewOwnerDecisions({advice,inspection,verified,refs,conflicts,relevant}){
 const replies=Array.isArray(inspection?.candidateReviews)?inspection.candidateReviews:[];
 const issues=[];
 const decisions=advice.candidates.map(c=>{
  const matches=replies.filter(r=>r?.id===c.id);
  const ruling=matches.length===1&&matches[0];
  const reason=researchText(ruling?.reason,280);
  const decision=ruling?.decision;
  const original=new Set(c.refs.map(id=>refs.get(id)));
  const conflict=conflicts.find(pair=>pair.citations.some(r=>original.has(r)));
  const valid=reason&&['support','revise','reject'].includes(decision)&&Array.isArray(ruling.refs)&&
   ruling.refs.every(id=>verified.includes(id))&&ruling.refs.some(id=>c.refs.includes(id))&&
   (decision!=='support'||c.refs.every(id=>ruling.refs.includes(id)));
  let problem;
  if(!valid)problem='缺少逐款独立裁定或裁定未覆盖该款引文。';
  else if(decision==='support'&&!c.refs.some(id=>relevant.has(id)))problem='该款缺少符合委托范围的原始观察。';
  else if(conflict&&decision==='support')problem='同款同期「'+conflict.indicator+'」有冲突，该款暂缓。';
  if(problem)issues.push(c.name+' · '+problem);
  return {id:c.id,decision:problem?'unresolved':decision,reason:problem||reason,refs:valid?unique(ruling.refs):[]};
 });
 const supported=decisions.filter(r=>r.decision==='support');
 if(!supported.length)issues.push('没有通过独立复核的主办方向。');
 const primary=advice.candidates.find(c=>supported.some(r=>r.id===c.id));
 const summary=primary?decisions.find(d=>d.id===primary.id):decisions[0];
 return {issues,decisions,adviceReview:{decision:!supported.length?'revise':'support',reason:summary.reason,refs:summary.refs}};
}

// For previously checked cases the next turn receives only the prior
// decisions. Evidence must be selected afresh, never copied from memory.
export function previousChoices(verdict){
 if(!verdict?.advice?.candidates?.length)return;
 return verdict.advice.candidates.map(({id,name,priority,test,stopWhen})=>({
  id,name,priority,test,stopWhen,review:verdict.decisions?.find(d=>d.id===id)?.reason
 }));
}

export function ownerMessage(assessment){
 const {advice,decisions}=assessment;
 if(!decisions?.length)return ['主办建议 · '+advice.direction,advice.reason,'还需核实　'+advice.check,advice.objection&&'异议　'+advice.objection].filter(Boolean).join('\n');
 const lines=advice.candidates.map(c=>{
  const d=decisions.find(v=>v.id===c.id);
  if(d?.decision!=='support')return '暂缓 · '+c.name+'　'+(d?.reason||'未取得复核意见。');
  return [c.priority+' · '+c.name,c.tradeoff,c.owner+'　'+c.test,'改选条件　'+c.stopWhen].join('\n');
 });
 return [(assessment.state==='enough'?'主办建议':'阶段判断')+' · 逐款复核',...lines].join('\n\n');
}
