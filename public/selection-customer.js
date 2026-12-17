import {safeEvidenceText} from './deliberation.js';

const clean=value=>safeEvidenceText(value).replace(/\s+/g,' ').trim();
const list=value=>Array.isArray(value)?value:[value];
const pick=(...values)=>values.flatMap(list).map(clean).find(Boolean)||'';
const paths={extend:'已有基础款衍生',upgrade:'自有爆品升级',new:'从竞品或站外切入',unknown:'产品机会待核实'};

function sourceIndex(sources){
 const seen=new Set(),records=[];
 for(const s of sources){
  const title=clean(s.title),quote=clean(s.quote);
  if(!title||!quote||quote==='（已省略）')continue;
  const channel=title.match(/生意参谋|达摩盘|边界\s*BI|蝉妈妈|问大家|用户评价|自有商品库|供应商报价|售后记录/i)?.[0]||title.split(' · ')[0];
  const date=clean(s.time).match(/\d{4}[-/年]\d{1,2}[-/月]\d{1,2}/)?.[0]||'';
  const pos=(clean(s.location).match(/第\s*\d+\s*[页行]|表\s*\d+/g)||[]).join(' ');
  const key=JSON.stringify([channel,date,pos,quote]);
  if(seen.has(key))continue;
  seen.add(key);
  records.push({channel,where:[date&&'采集 '+date,pos].filter(Boolean).join(' '),quote});
 }
 return records;
}

// The first direction is ordered by the independent review. Never borrow
// a sibling's product, evidence, store SKU, image or claims to fill gaps.
export function customerBrief({o,scope,items,cardId,partial,reviewed}){
 const d=o.qualitative?o.directions?.[0]:null;
 if(o.qualitative&&(!d||d.name!==o.direction&&o.direction))throw Error('首选方向尚未核实，请先核对本轮选品结论。');
 const evidence=d?[items.get(cardId+'-1')]:(o.reasons||[]).map((_,i)=>items.get(cardId+'-'+((o.crossChecks?.length||0)+1+i)));
 const sources=sourceIndex(evidence.flatMap(f=>f?.sources||[]));
 if(!sources.length)throw Error('本轮首选方向缺少可核对的引文，暂不生成客户版。');
 const category=pick(scope.category,d?.subject,o.subject,'商品');
 const subject=pick(d?.subject,o.subject,category);
 const name=pick(d?.name,o.proposedDirection,o.direction);
 if(!name)throw Error('未确认本轮产品方向。');
 const own=pick(d?d.ownSkus:o.ownSkus);
 const proposed=d?.path||o.path;
 const path=Object.hasOwn(paths,proposed)&&(!['extend','upgrade'].includes(proposed)||own)?proposed:'unknown';
 const held=o.decision==='hold'||d?.priority==='暂缓'||o.crossChecks?.some(c=>c.verdict==='conflict');
 const cautious=partial||path==='unknown'||d?.priority==='备选'||(!d&&o.decision==='verify');
 const status=held?'暂缓推进':cautious?'先核实':'优先验证';
 const strategy=reviewed?.strategy||o.concept||{};
 const content=reviewed?.content||o.concept?.content||{};
 const competitor=pick(d?d.competitors:o.competitors);
 const benchmark=competitor.split(' · ')[0];
 const feature=competitor.match(/对照「([^」]+)」/)?.[1];
 const base=own?'自有款 '+own:'本店同类款待核';
 const pickBand=clean(scope.priceBand);
 const actual=pick(d?d.observation:o.reasons?.[0]?.text,sources[0].quote);
 const scene=pick(d?.scenario,o.scenario);
 const ownBasis=own?pick(d?.pathBasis,o.pathBasis,o.ownFit):'尚未核实本店在售款。先查同用途 SKU、现有配置和可复用部件，避免重复开发。';
 const request=pick(d?.requirement,o.requirements,'先对照现有同类商品，确认需要改动的部位与规格。');
 const test=pick(d?.test,o.supplyChecks,'对照同规格样品，记录关键使用动作和差异。');
 const stop=pick(d?.stopWhen,o.crossChecks?.find(c=>c.verdict==='conflict')?.followUp,'若无法验证改善、适用范围或成本，则不推进。');
 const start=pick(d?.goWhen,'确认样品满足要求且成本可承受后，再讨论下一步。');
 const refIds=sources.slice(0,4).map((_,i)=>'E'+(i+1)).join('、');
 const premise=pick(d?.hypothesis,strategy.consumer,d?.pathBasis,o.pathBasis);
 const tradeoff=pick(d?.tradeoff,strategy.competition,d?.simpler);
 const check=pick(d?.supplyQuestion,o.supplyChecks,'按相同规格核实报价、最小起订量、交期及补货条件。');
 const claim=pick(strategy.position,strategy.value,premise);
 const position=pick(held?'先解决暂停原因，复核通过后再确定定位。':claim,'用同规格样品的实际差异确定核心购买理由。');
 const index=sources.slice(0,4).map((s,i)=>['E'+(i+1),s.channel,[s.where,s.quote].filter(Boolean).join('　')]);
 const gaps=[
  !own&&['待核','本店商品资料','核实在售 SKU、版本和可复用条件，确认有无同用途商品。'],
  !benchmark&&['待核','同场景竞品','取得商品链接、实际 SKU、可比售价与使用范围。'],
  ['待核','供给与样品','回传同款报价、实物规格、测试条件及验收结果。']
 ].filter(Boolean);
 while(index.length<4&&gaps.length)index.push(gaps.shift());
 const subjectMatter=path==='extend'?'从哪款改':path==='upgrade'?'现有商品改哪里':'先看哪种需求';
 return {
  category,subject,name,path,route:paths[path],status,held,cautious,scene,
  decision:held?'本轮建议暂缓，什么条件下再评估？':cautious?'是否先补齐关键对照，再决定要不要找样？':'本轮请确认是否让采购找样比价',
  advice:held?start:cautious?'先对照同用途商品和真实规格，核实适配与成本后再判断是否找样。':'建议先找样验证，不锁定供应商、不下单。验证通过后再进入策划。',
  intro:held?pick(d?.reviewReason,d?.alternative,stop):pick(premise,scene),
  reasons:[[subjectMatter,own?ownBasis:pick(scene,request)],[held?'为什么暂缓':'为什么值得验证',pick(held&&d?.reviewReason,actual,premise)],['哪条证据能改变决定',held?start:stop]],
  focus:pick(d?.requirement,strategy.position,name),
  cards:[
   ['需求证据  ['+refIds+']','样本里看到了什么',actual],
   ['自有基础',own?'对照现有款 '+own:'先核对在售商品',ownBasis],
   ['竞争差异',benchmark?'对照 '+benchmark:'同场景对照待核',pick(tradeoff,request)],
   ['不确定性','先排除其他解释',pick(d?.alternative,stop)]
  ],
  price:pickBand?(/^[\d.]+\s*[-~—–至]\s*[\d.]+\s*元?$/.test(pickBand)?'¥'+pickBand.replace(/\s*元$/,''):pickBand):'待核价',
  priceNote:pickBand?'目标零售价带，待同规格样品核价':'未指定可做价带，先取得同规格报价',
  priceBasis:'先对照到手价、配件和包装，再核实到货成本、平台费用与退换损耗，评估毛利。',
  compare:[['比较维度',base,benchmark||'参考竞品待核','拟议方向'],
   ['产品配置',own?'核对原款配置':'待查现有配置',feature||'规格待核',request],
   ['使用价值',own?'核实原款体验':'待查使用反馈',pick(d?.simpler,benchmark?'核实竞品用法':'待补同场景对照'),pick(strategy.value,premise,request)],
   ['进一步核实','同款规格与版本','到手价和适用条件',test]],
  returnTitle:held?'先复核分歧，\n暂不打样或发布':cautious?'先把对照核实，\n再决定是否找样':'采购先回样，\n策划再写产品承诺',
  action:held?start:pick(d?.owner&&d.owner+' · '+test,test),
  procurement:[['货物与规格',request],['商务条件',check],['验证记录',test]],
  plan:[['定位与购买理由',position],['给设计执行的物料方案',held?'暂停制作，复核证据后再安排。':pick(content.main,'根据实物核对主图、详情页、SKU 区分与视频分镜。')]],
  index,sourceCount:sources.length,pass:start,stop,
  footer:held?'暂缓推进。未发起采购或发布。':'仅对所引样本做判断，不外推市场规模。规格、成本和效果以回样验证为准。',
  headline:name,boundary:'适用范围待实物核验'
 };
}
