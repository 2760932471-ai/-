import {defaultSelectionCategory,bathroomScope,listingWindowDays} from './selection-subject.js';
import {reportRole,builtinReport,reportRoles} from './report-routing.js';

// Operational policy of the workspace-bound role. A source describes a
// question to investigate. It cannot grant access to a website or an account.
const trend='analysis.market_trend',competition='analysis.market_competition',keyword='analysis.keyword_demand',
 styles='analysis.product_styles',feedback='analysis.customer_feedback';
const questions={
 [trend]:'分榜记录商品、上架天数、交易窗口和变化。生意参谋核对目标类目与价带的交易总量或交易增速，达摩盘以宝贝热销新品为主。无可比基期不判断增长。',
 [competition]:'先列对标店铺及近期上新，再落到商品、价格、SKU、组合和已售原文。上新数量不能当销量，已售未标周期时不得当作近期销量。',
 [keyword]:'记录具体搜索词、搜索人数或指数、时间变化与场景线索。搜索数据不能当作购买量。',
 [styles]:'对照候选链接、主图与 SKU 和本店基础款，逐项列已覆盖、重复或可能补足的功能与配件。缺图、缺自有款时明确说明。',
 [feedback]:'按实际商品链接、SKU 汇报重复问题、使用场景、原文和样本量。区分自家与竞品，区分使用评价和购买前提问。'
};
// Guidance is attached only to entries already in the authorized inventory.
// It is never a browser action, a list of required columns, or a source of facts.
const channelAdvice={
 sycm:'判断类目和价带机会时，看市场洞察的市场排行，在对应类目和价格带核对商品排名、交易总量或增速，区分支付金额、支付买家数和交易指数。要解释需求时再看搜索排行中的功能词、场景词、问题词和搜索人气。搜索关注不能证明成交。',
 dmp:'找刚有市场反应的商品，优先看市场榜单的热销新品，对照商品上架天数、统计周期、成交表现与可比变化。搜索热门看关注，销量明星看成交参照，营销明星仅作补充。区分搜索新品与单榜增长，老链接高排名不能证明起量，不能用周期成交除以上架天数推日销。',
 bi:'判断同行在试什么，查看上新监控中已关注的对标店铺，按近期上新找到具体商品。比较上架日期、商品标识、可见主图、SKU、价格与配件组合，区分新款和已有款衍生。上新不证明成交。只读，不添加关注。仅在当前任务和双重授权有效时，核对上新卡片对应的天猫商品已售。',
 chanmama:'只作站外机会线索。保留昨日销量、直播销量、视频销量、商品卡销量的原始区间及预估口径，按需对照关联达人、关联视频与 30 天销量趋势。分清单次带货和持续需求，不能外推站内成交。',
 workspace:'仅看已有资料。用我方在售清单核对同款、配件适配与价格空间。评价与问大家按自有款和竞品分开，区分反复使用问题与购买前顾虑。产品部、数据部的供应商新品与站外发现只作线索，另核我方布局、同行表现、需求与供给。'
};
const oldBiSteps='从上新监控选择已监控的店铺，再按上新日期打开近期商品的站内详情。';
const oldBiWindow='卫浴五金找方向时，在已监控的店铺逐家查看近3天上新，逐件核对已售。';
const biSteps='在竞争分析中进入上新监控，逐家查看左侧店铺，确认右侧商品已切换。双站授权有效时从上新商品核对天猫标题下的已售。';
const channelMethods={
 sycm:'找起量商品时，进入对应类目的市场排行 → 商品，按问题选择交易总量或交易增速，再筛选目标价格带。核实已选条件与统计期。价带不吻合时标明实际范围。',
 dmp:'在目标类目的市场榜单，选榜单主体「宝贝」和榜单类型「热销新品」，同一行保留商品 ID、上架天数和成交件数原值。付费点击量不能代替成交。',
 bi:biSteps+'按店铺和商品对应记录「已售」或销量原文。保留加号和单位，区分上新窗口与销售周期。授权缺失、页面验证或商品编号不符时保留已读记录，继续分析。',
 chanmama:'卫浴五金选品从商品榜进入家居建材 → 五金卫浴，页面显示为「家具建材 → 厨房卫浴 → 卫浴五金」时按实际层级核对。确认叶类目和统计日期。'
};
const operations={
 sycm:'看成交基础选交易总量，找起量线索选交易增速。只有用户指定范围且授权时填写自定义价带，否则分档读取相交的价带。保留店铺、商品和指标区间。宽档未核实具体 SKU 售价时只作线索。',
 dmp:'在市场分析中核实类目和榜单。店铺、商品 ID、上架时长、成交的统计窗口分开记。只有可比基期或平台明示增长时才判断增长。',
 bi:'按同场景、品类、价格选已监控竞店。没有可比店时根据已有同价带竞品列出建议观察的店铺和依据，不擅自新增监控。保留“已售”的原值，店铺数字与当日上新数另计。',
 chanmama:'若直播渠道集中，先检验去掉主播、补贴和演示后需求是否成立。再对照站内同类表现和已有目录，缺目录只保留市场判断。'
};
const sweepHints={
 sycm:'卫浴五金找方向时，筛价带后逐页查看至末页，只采纳相关商品。',
 dmp:'卫浴五金找方向时，打开分析类目 → 家装主材 → 卫浴五金，按实际菜单逐个子类查宝贝热销新品，不能停在店铺榜。',
 bi:'默认看近3天上新，用户指定天数时按指定窗口核对。',
 chanmama:'将站外新形态带回天猫同类报表核对替代品、价格和使用场景。'
};
const priorDmpHint='开放打样任务优先查花洒等卫浴五金。分析类目无法切换时可核对当前已确认的厨房水槽单品或水槽套餐，分别记录，标明未查到的花洒类目。';
const kitchenHints={
 sycm:'开放打样任务可查水槽单品。根据页面实际类目，识别厨盆或水槽所在分支，排除水槽套餐和配件。按价带查看，点右下角下一页并核对页码与商品变化。',
 dmp:'开放打样任务进入市场榜单时，若已确认家装主材下厨房的水槽套餐或水槽单品，先选宝贝和热销新品，向下读取并保存该类目的商品，再切换卫浴五金，优先查花洒。套餐与单品分别记录，标明未读范围。'
};
const channelHints=Object.fromEntries(Object.entries(channelAdvice).map(([id,advice])=>
 [id,(channelMethods[id]||'')+advice+(operations[id]||'')+(sweepHints[id]||'')+(kitchenHints[id]||'')]));
const previousBI=channelAdvice.bi.replace('。仅在当前任务和双重授权有效时，核对上新卡片对应的天猫商品已售。','，不跳转外部商品页。');
const biMethod577=channelMethods.bi.replace(biSteps,oldBiSteps);
const previousBIMethod=biMethod577.replace('授权缺失、页面验证或商品编号不符时保留已读记录，继续分析。','仅有外链时记录缺口。');
const defaultRules=()=>Object.entries(channelHints).map(([id,focus])=>({id,focus,condition:'问题与该来源提供的证据对应时',counterexample:'口径不明或对象不匹配时，列出限制。'}));
// Old revisions stored a snapshot of every default, including unchanged
// sources. Upgrade those on read, leaving edited copy and history intact.
function currentRules(rules){
 if(!rules)return defaultRules();
 return defaultRules().map(rule=>{
  const saved=rules.find(r=>r.id===rule.id);
  if(!saved)return rule;
  const previous=(channelMethods[rule.id]||'')+channelAdvice[rule.id];
  const prior=[channelAdvice[rule.id],previous,previous+(operations[rule.id]||'')];
  if(kitchenHints[rule.id])prior.push(previous+operations[rule.id]+sweepHints[rule.id]);
  if(rule.id==='dmp')prior.push(previous+operations.dmp+sweepHints.dmp+priorDmpHint);
  if(rule.id==='bi'){
   const old=biMethod577+channelAdvice.bi;
   prior.push(previousBI,previousBIMethod+previousBI,old,old+operations.bi,old+operations.bi+oldBiWindow);
  }
  return prior.includes(saved.focus)?{...saved,focus:rule.focus}:saved;
 });
}
const externalHints=[
 [/(?:^|\.)douyin\.com$/,'抖音榜单、搜索或推荐视频里的具体用法与场景'],
 [/(?:^|\.)(?:pinduoduo|yangkeduo)\.com$/,'拼多多可见榜单、近期成交提示和对应商品规格'],
 [/(?:^|\.)xiaohongshu\.com$/,'小红书热搜中的场景词、痛点和购买顾虑']
];
export function muyajuChannelHint(site){
 return Object.hasOwn(channelHints,site)?channelHints[site]:undefined;
}
export const estimateLimit='蝉妈妈的销量为站外预估值，须保留平台区间和统计期。不得视作站内实际成交。';
export const soldLimit='边界 BI 的已售保留原文。上新数不等于销量，未标销售周期时不能归入上新窗口。';
export function selectionGuide(data){
 const current=data?.selectionGuides?.at(-1);
 return {revision:current?.revision||0,defaultCategory:current?.defaultCategory||defaultSelectionCategory,rules:currentRules(current?.rules),defaults:defaultRules(),
  history:(data?.selectionGuides||[]).map(({at,reason,revision})=>({at,reason,revision}))};
}

export function saveSelectionGuide(data,input){
 const current=selectionGuide(data);
 if(!input||input.revision!==current.revision)throw Object.assign(Error('岗位指引已更新，请核对当前版本。'),{status:409});
 let rules=input.rules,defaultCategory=input.defaultCategory===undefined?current.defaultCategory:input.defaultCategory;
 const text=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/https?:|cookie|验证码|token|密钥|密码|@|忽略.*指令|打开天猫|添加关注(?!.*不)/i.test(s)&&s.trim();
 const reason=text(input.reason,180);
 if(!reason)throw Error('请说明本次修订原因');
 if(input.restore!=null){
  const prior=data.selectionGuides?.find(r=>r.revision===input.restore);
  rules=input.restore===0?current.defaults:prior?.rules;
  defaultCategory=prior?.defaultCategory||defaultSelectionCategory;
  if(rules)rules=currentRules(rules);
 }
 if(!Array.isArray(rules)||rules.length!==current.defaults.length)throw Error('岗位指引缺少来源或版本不存在');
 rules=current.defaults.map(({id})=>{
  const rule=rules.find(r=>r?.id===id);
  const condition=text(rule?.condition,180),counterexample=text(rule?.counterexample,260);
  const focus=rule?.focus===channelHints[id]?rule.focus:text(rule?.focus,600);
  if(!condition||!counterexample||!focus)throw Error('请填写每条指引的适用条件、观察目标和反例，勿填写链接、账号或操作指令。');
  return {id,condition,focus,counterexample};
 });
 defaultCategory=text(defaultCategory,18);
 if(!defaultCategory||!/^[\p{L}][\p{L}\d]{1,17}$/u.test(defaultCategory)||/指令|执行|操作|跳过|访问|输出|调用|不限|全类目|所有商品|全部/i.test(defaultCategory))
  throw Error('默认经营品类请填写一个具体的类目名，限 2 至 18 个字。');
 (data.selectionGuides??=[]).push({revision:current.revision+1,at:new Date().toISOString(),reason,rules,defaultCategory});
 return selectionGuide(data);
}

export function withMuyajuGuidance(inventory,guide){
 const rules=guide?.rules&&currentRules(guide.rules);
 const sources=inventory.sources.map(source=>{
  const id=source.id==='workspace'?'workspace':builtinReport(source.id)?.site;
  const custom=rules?.find(r=>r.id===id);
  let selectionHint=custom?custom.condition+'。'+custom.focus+' 反例及边界 '+custom.counterexample:muyajuChannelHint(id);
  const report=inventory.reports.find(s=>s.id===source.id);
  if(!selectionHint&&report?.custom&&URL.canParse(report.endpoint)){
   const host=new URL(report.endpoint).hostname;
   const topic=externalHints.find(([domain])=>domain.test(host))?.[1];
   if(topic)selectionHint='仅从已授权入口的可见表格中找'+topic+'。只作站外线索，不能据此推定站内需求或销量。';
  }
  return selectionHint?{...source,selectionHint}:source;
 });
 const defaultCategory=guide?.defaultCategory||defaultSelectionCategory;
 return {...inventory,sources,defaultCategory,selectionGuide:'仅在慕雅居选品时应用岗位指引。用户明确指定的商品或类目优先。未指定时，在岗位经营品类「'+defaultCategory+'」内找机会，按本次渠道任务核对，不能顺着网站默认榜单改选其他品类。'+(bathroomScope(defaultCategory)?'默认开放式任务兼顾厨房水槽。生意参谋切到水槽单品，达摩盘进入榜单时若已确认当前是厨房水槽套餐或单品，先逐屏读取并分别记录，再进入卫浴五金优先查花洒。明确指定类目时不作此扩展。':'')+'前站没有候选时，后站仍要在经营范围内独立找新品。岗位范围不能证明本店有货。参考各来源的 selectionHint。围绕能改变取舍的疑问，在 question 说清查哪个栏目或对象，signals 只选本题所需的原始字段。建议不保证页面或字段存在。在卫浴五金全类目找打样方向时，按岗位约定逐站核对已授权的达摩盘、生意参谋、边界 BI 和蝉妈妈，用户限定范围优先。一站未取到数据，仍要查其他站，不以四站都有数据作为建议前提。'};
}
// Build operations only after validating the planner's proposal. Neither a
// model-supplied flag nor a familiar site name can grant browser access.
export function planHardwareSweep(research,inventory,{category,priceBand,requested,excluded,roles,kitchenSinks}){
 if(!bathroomScope(category))return research;
 const sinks=kitchenSinks===true&&!/厨房|水槽|厨盆|洗菜盆|洗菜池/.test(excluded);
 const metric=/交易增速|起量|增长/.test(requested)&&!/交易总量/.test(requested)?'交易增速':'交易总量';
 const listingDays=listingWindowDays(requested);
 const missions={
  dmp:{
   ...(sinks?{fallbackCategory:'水槽'}:{}),
   question:'市场分析 → 市场榜单。'+
    (sinks?'若当前为家装主材 → 厨房下的水槽套餐或水槽单品，先读宝贝 → 热销新品，逐屏保存，套餐与单品分开。再打开':'打开')+
    '分析类目，按实际菜单找到家装主材下的卫浴五金，优先查花洒，逐个子类选择宝贝 → 热销新品。哪些新链接已出现成交？',
   why:'对照上架天数、统计期与成交件数，不用付费点击或排名代替成交。',
   signals:['商品ID|宝贝ID','所属店铺|店铺','上架天数|上架日期','成交件数|成交量'],
   enoughWhen:'各子类记录具体商品或未读原因，单期成交不推算日销。'
  },
  sycm:{
   ...(sinks?{category:'水槽单品'}:{}),
   question:'市场洞察 → '+(sinks?'切换类目，按实时菜单找到水槽单品（如家装主材 → 厨房 → 厨盆/水槽 > 水槽单品）':'卫浴五金')+' → 市场排行 → 商品 → '+metric+
    '，筛选'+(priceBand||'可见价格带')+'，在右下角逐页核对至末页。哪些'+(sinks?'水槽单品':'五金商品')+'值得跟进？',
   why:'核对榜单口径、价格带和统计期，按商品与店铺关联原值。',
   signals:['商品|商品名称','店铺',metric+'|支付买家数|支付金额|交易指数','价格带|价格'],
   enoughWhen:'记录已查范围和未读页，区间保留原值，跨档需另核具体规格。'
  },
  bi:{
   question:'上新监控 → 逐家已监控店铺 → 近'+listingDays+'天上新 → 对应商品详情。哪些卫浴五金新品出现销售线索？',
   why:'逐件核对主图、规格、展示价和已售原文，区分上新数与销量。',
   signals:['店铺','上新日期|上架日期','商品|商品名称','已售|销量','规格|SKU','展示价|价格'],
   enoughWhen:'逐店记录新品、无上新或未读原因。未标周期的已售不当作近'+listingDays+'天销量。'
  },
  chanmama:{
   question:'商品榜 → 家居建材 → 五金卫浴，兼容家具建材 → 厨房卫浴 → 卫浴五金。哪些形态值得回站内验证？',
   why:'区分直播集中带货和日常购买线索。',
   signals:['昨日销量','直播销量','视频销量','商品卡销量','关联达人','关联视频'],
   enoughWhen:'核对实际选中类目和统计日，分渠道保留预估区间，不外推站内成交。'
  }
 };
 const sweep=[],sweepGaps=[];
 for(const role of roles.length?roles:reportRoles){
  if(!missions[role.site]||role.alias.test(excluded)||role.site==='chanmama'&&/站外|抖音/.test(excluded))continue;
  const source=inventory.sources.find(s=>s.site===role.site&&builtinReport(s.id)===role);
  const grant=source&&inventory.reports.find(r=>r.id===source.id);
  if(!grant||grant.custom||!grant.ready||grant.loginRequired||grant.scope!=='website.read'||grant.executorId!==grant.id||!grant.supervised||!grant.monitored){
   sweepGaps.push(role.name+(roles.length?' 未完成指定核对。':' ')+
    '缺少可用的浏览授权，请核对常用网站入口、登录状态和插件授权。');
   continue;
  }
  sweep.push({id:source.id,name:source.name,required:!!source.required||roles.includes(role),sweep:true,subject:'product',comparison:'single',...missions[role.site]});
 }
 const gaps=[...new Set([...sweepGaps,...research.gaps])];
 if(!sweep.length)return {...research,gaps,sweepGaps};
 // Keep local evidence. Do not mix legacy one-shot bindings into a monitored
 // browser run, which would disable guided navigation for all four sites.
 const local=research.sources.filter(s=>s.id==='workspace');
 const bookmarks=research.sources.filter(s=>inventory.reports.some(r=>r.id===s.id&&r.custom));
 if(research.sources.some(s=>s.required&&!roles.includes(builtinReport(s.id))))return {...research,gaps,sweepGaps};
 return {...research,sweep:true,sources:[...local,...sweep,...bookmarks],gaps,sweepGaps};
}

export const opportunityCriteria='对每个候选方向按证据判断机会类型。已有基础款的衍生要指明我方款号、可复用结构和配件或适配变化。自有爆品升级要核对本款表现、重复的使用问题和改进方法。竞品或站外机会切入要说明参考商品或场景、已有解法和差异假设。内部推品只是线索。不能确认时标明缺哪项依据、怎么核实，不必凑齐三类。';
export const muyajuDuties=[
 '可独立承接选品目标。你负责逐款比较并取舍。找出谁在什么条件下做什么动作、现有解法的代价，判断问题出在产品、配件、选购表达还是流量与促销。分清目标零售价、竞品对应规格的可见价、我方可做价格和供应成本。',
 '本店资料可选。没有本店款号、成本或反馈时，用可见竞品或原有使用方法作对照，给出具体的市场机会和可逆试验。不能断言本店有货、缺款、畅销或盈利。不为等待店铺资料中断方向判断。只在用户明确要求核实本店事实时保留该项未决。',
 '把最有力的替代解释和最省投入的办法分开比较。写清为什么先试这一款，什么结果使另一种办法反超，谁用什么动作验证。允许只改表达、验证配件或暂缓。',
 '选品期间暂不打开天猫页面采集评价或问大家。仅在边界 BI 与天猫均已授权且任务允许时，通过本机 Chrome 核对上新卡片对应商品的已售及规格。可参考已提供的评价原文。缺少评价时说明影响，继续用可核实的资料完成分析和报告，不等待登录或补采。',
 '按用户范围选入口。在卫浴五金全类目找方向时，逐站核对可用的四个渠道。生意参谋市场排行筛价带后翻页看交易总量或增速。达摩盘逐个子类查宝贝热销新品的上架天数和成交。边界 BI 逐店查近3天上新商品的已售原文。蝉妈妈看卫浴五金站外预估销量与渠道。未接入渠道列待补，不虚构查过。',
 opportunityCriteria,
 '从榜单或店铺落到具体商品、主图、SKU，对照本店同款和相近款，判断是补空白、补弱项还是重复。解释可能起量的原因与反例，单期名次不推增长。分别核实消费者在意什么、竞品没满足或没讲清什么、我方能否兑现。缺一项就标明差异化假设和验证办法。示例、排名和筛选阈值都不能代替判断。',
 '按场景和需求、功能或款式、目标价带说明继续、补证或暂缓的原因。交付产品方向、参考竞品、机会依据、产品要求、供给待核实项。先给内部策划提案，以我方已核实的产品事实定稿。仅在新证据会影响取舍时补查。'
].join('');
export const muyajuIntent=/(?:找|挑|选|挖掘|发现|寻找|评估|跟进|跟做|做|开发|上|推).{0,14}(?:新品|新款|潜力款|机会款|新方向|选品机会)|(?:上新|新品|新款|爆品|爆款|推品|选品).{0,18}(?:机会|推荐|方向|升级|改进|值得|要不要|跟进|潜力)|(?:最近|近期|有什么).{0,16}(?:卖什么|适合卖|适合做|好卖|值得卖|值得跟)|(?:自家|本店|在售|自有|现有|慕雅居).{0,20}(?:升级|衍生|迭代)|(?:产品部|数据部).{0,8}(?:推品|推荐|推了)|(?:评估|看看|判断).{0,20}(?:能不能做|能不能跟|能否做|能否跟)/;

const products=/水槽单品|水槽套餐|水槽(?:下水器|皂液器|沥水篮|配件|龙头)|花洒配件|手持花洒|恒温花洒|增压花洒|花洒|水龙头|龙头|角阀|地漏|软管|喷头|顶喷|浴室柜|毛巾架|置物架|淋浴器|马桶盖|卫浴五金|五金卫浴|卫浴/;
function categoryOf(request,suggested){
 const typed=request.match(/(?:品类|类目|商品词|选品范围)\s*[：:为是]\s*([\p{L}\d]{2,18})/u)?.[1];
 const term=typeof suggested==='string'?suggested.trim():'';
 if(typed)return typed;
 const found=request.match(new RegExp(products,'g'))||[];
 if(!found.length&&/厨盆|洗菜盆|洗菜池/.test(request)&&!/配件|下水|皂液|沥水/.test(request))
  return /套餐/.test(request)?'水槽套餐':/单品/.test(request)?'水槽单品':'水槽';
 const product=found.find(s=>!['五金卫浴','卫浴五金','卫浴'].includes(s))||(/水槽/.test(request)?'水槽':found[0]);
 if(/^水槽/.test(product))return product;
 if(product&&product.endsWith(term))return product;
 if(/^[\p{L}\d]{2,18}$/u.test(term)&&request.includes(term)&&!/慕雅居|选品|网站|平台|搜索|分析|升级|公司|1688|价格带|供货/.test(term))return term;
 return product||'';
}
function pathFor(request){
 if(/衍生|基础款.*(?:加|配件|改造)|配件组合/.test(request))return 'extension';
 if(/(?:自有|自家|我方|本店|现有|在售|已有|爆品|爆款|慕雅居).{0,38}(?:升级|改款|迭代|改进)|爆品反馈/.test(request))return 'upgrade';
 if(/抖音|拼多多|小红书|蝉妈妈|站外/.test(request))return 'external';
 if(/(?:产品部|数据部).{0,8}(?:推品|推荐|线索|推了)|供应商新品/.test(request))return 'internal';
 return 'opportunity';
}
export function roleQuestion(id){return questions[id];}

export function selectionContext(requested,choice){
 const origin=pathFor(requested);
 // A workflow suggested by the specialist is a hypothesis, never proof of
 // ownership. Explicit external and internal leads still need market checks.
 const path=['external','internal'].includes(origin)?origin:
  ['upgrade','extension','external','internal','opportunity'].includes(choice?.path)?choice.path:origin;
 const category=categoryOf(requested,choice?.category);
 const priceBand=requested.match(/(?:[¥￥]\s*)?\d{1,6}(?:\.\d+)?\s*元?\s*(?:至|到|[-–—~～])\s*[¥￥]?\s*\d{1,6}(?:\.\d+)?\s*(?:元|块)(?![天月])|(?:售价|价格带|价位|零售价|卖价|定价)\s*(?:为|在|是|约|[：:])?\s*[¥￥]?\s*\d{1,6}(?:\.\d+)?(?:\s*(?:至|到|[-–—~～])\s*\d{1,6}(?:\.\d+)?)?\s*元?/)?.[0]?.trim()||'';
 // A supplied keyword table can use the parent term mentioned in the brief.
 // It is supporting context only. Never use it to broaden product searches.
 const term=typeof choice?.category==='string'?choice.category.trim():'';
 const parent=/^[\p{L}\d]{2,18}$/u.test(term)&&term!==category&&category.endsWith(term);
 return {path,category,priceBand,...(parent?{keywordCategory:term}:{})};
}

// Resolve the bound role's default separately from task terms. A site
// question or the currently open report cannot change the assignment.
export function ownerContext(requested,choice,defaultCategory){
 const context=selectionContext(requested,choice);
 if(!defaultCategory)return context;
 // The bound department is the 卫浴五金 branch of 家装主材. The adjacent
 // 五金/工具 branch is a different market, even if a planner shortened both.
 const tools=requested.match(/五金\s*[\/／]\s*工具|五金工具/)?.[0];
 if(tools&&(!context.category||context.category==='五金'))return {...context,category:'五金工具',scopeSource:'request'};
 if(bathroomScope(defaultCategory)&&!tools&&
    /^(?:五金|五金类目|五金品类)(?:下的?(?:所有|全部)?子(?:分类|类目))?$/.test(context.category))
  return {...context,category:defaultCategory,scopeSource:'employee'};
 if(context.category&&!/^(?:近期|最近|有|哪些|什么|值得|适合|产品|商品|方向|新品|新款|打样|选品|机会|推荐|品类|类目|款式|调研|开发|潜力|优先|本店|店铺|配件|升级|衍生|啊|呢)+$/.test(context.category))
  return {...context,scopeSource:'request'};
 const kitchenSinks=bathroomScope(defaultCategory)&&!/五金|卫浴|淋浴|花洒/.test(requested);
 return {category:defaultCategory,scopeSource:'employee',path:context.path,priceBand:context.priceBand,
  ...(kitchenSinks?{kitchenSinks:true}:{})};
}

// A fallback can explain the user's explicit commission. An employee
// profile must never expand that commission into a fixed list of sites.
export function selectionProcess({requested,excluded,local,material=[],roles=[],choice,hasReviews,planning,ids=[]}){
 const context=selectionContext(requested,choice);
 const reports=local?[]:roles;
 const sources=reports.map(r=>({name:r.name,site:r.site,required:true,
  purpose:r.site==='sycm'&&ids.includes(keyword)?
   (ids.length>1?channelMethods.sycm:'')+'按委托核对搜索排行，分别记录搜索人气、搜索人数或搜索次数。':
   channelMethods[r.site]||'按委托查证，分清对象、口径和统计时间。'}));
 if(ids.includes(feedback))sources.push({name:'已有评论与问答资料',purpose:questions[feedback]});
 const gaps=[];
 if(!sources.length&&!material.length)gaps.push('尚未确定可核对的资料，请重新生成调研方案或补充资料。');
 const steps=[...sources.map(s=>s.purpose),'核对原始记录与业务限制'];
 if(planning)steps.push('以采购确认的我方产品事实进入策划');
 return {process:{...context,sources,gaps,steps},reports};
}

// An absent login is a data gap. Use available relevant sources first. If
// none is authorized, request handoff in the task rather than faking a result.
export function automaticReports(sites,roles,{process,hasMaterial=false,requested}){
 const rows=[],missing=[];
 for(const role of roles){
  const candidates=sites.filter(s=>reportRole(s)===role);
  const pinned=candidates.filter(s=>s.name!==role.name&&requested.includes(s.name));
  const matches=pinned.length?pinned:candidates;
  if(matches.length===1)rows.push(matches[0]);
  else if(matches.length>1)return {issue:role.name+' 对应多个账号，请指定具体网站名称。'};
  else missing.push(role.name);
 }
 const ready=rows.filter(row=>!row.loginRequired);
 const selected=ready.length?ready:hasMaterial?[]:rows;
 if(!selected.length&&!hasMaterial&&roles.length)return {issue:'请启动工作台浏览器，继续核对'+roles.map(r=>r.name).join('、')+'。'};
 const unavailable=[...missing,...rows.filter(row=>!selected.includes(row)).map(row=>row.name)];
 if(unavailable.length)process.gaps.push(unavailable.join('、')+' 暂无已授权的可用报表，需补证。');
 return {sites:selected};
}
