import {reportRole,builtinReport} from './report-routing.js';

// Operational policy of the workspace-bound role. A source describes a
// question to investigate. It cannot grant access to a website or an account.
const trend='analysis.market_trend',competition='analysis.market_competition',keyword='analysis.keyword_demand',
 styles='analysis.product_styles',feedback='analysis.customer_feedback';
const questions={
 [trend]:'分榜记录商品、上架天数、交易窗口和变化。生意参谋核对类目与价带，达摩盘以热销新品为主。无历史不判断增长。',
 [competition]:'先列对标店铺及近期上新，再落到商品链接、价格、SKU 和组合。区分在售、上新与成交。',
 [keyword]:'记录具体搜索词、搜索人数或指数、时间变化与场景线索。搜索数据不能当作购买量。',
 [styles]:'对照候选链接、主图与 SKU 和本店基础款，逐项列已覆盖、重复或可能补足的功能与配件。缺图、缺自有款时明确说明。',
 [feedback]:'按实际商品链接、SKU 汇报重复问题、使用场景、原文和样本量。区分自家与竞品，区分使用评价和购买前提问。'
};
// Guidance is attached only to entries already in the authorized inventory.
// It is never a browser action, a list of required columns, or a source of facts.
const channelHints={
 sycm:'判断类目和价带机会时，看市场洞察的市场排行，在对应类目和价格带核对商品排名、交易总量或增速，区分支付金额、支付买家数和交易指数。要解释需求时再看搜索排行中的功能词、场景词、问题词和搜索人气。搜索关注不能证明成交。',
 dmp:'找刚有市场反应的商品，优先看市场榜单的热销新品，对照商品上架天数、统计周期、成交表现与可比变化。搜索热门看关注，销量明星看成交参照，营销明星仅作补充。区分搜索新品与单榜增长，老链接高排名不能证明起量，不能用周期成交除以上架天数推日销。',
 bi:'判断同行在试什么，查看上新监控中已关注的对标店铺，按近期上新找到具体商品。比较上架日期、商品标识、可见主图、SKU、价格与配件组合，区分新款和已有款衍生。上新不证明成交。只读，不添加关注，不跳转外部商品页。',
 workspace:'仅看已有资料。用我方在售清单核对同款、配件适配与价格空间。评价与问大家按自有款和竞品分开，区分反复使用问题与购买前顾虑。产品部、数据部的供应商新品与站外发现只作线索，另核我方布局、同行表现、需求与供给。'
};
const externalHints=[
 [/(?:^|\.)douyin\.com$/,'抖音榜单、搜索或推荐视频里的具体用法与场景'],
 [/(?:^|\.)(?:pinduoduo|yangkeduo)\.com$/,'拼多多可见榜单、近期成交提示和对应商品规格'],
 [/(?:^|\.)xiaohongshu\.com$/,'小红书热搜中的场景词、痛点和购买顾虑']
];
export function muyajuChannelHint(site){
 return Object.hasOwn(channelHints,site)?channelHints[site]:undefined;
}
export function selectionGuide(data){
 const current=data?.selectionGuides?.at(-1);
 const defaults=Object.entries(channelHints).map(([id,focus])=>({id,focus,condition:'问题与该来源提供的证据对应时',counterexample:'口径不明或对象不匹配时，列出限制。'}));
 return {revision:current?.revision||0,rules:current?.rules||defaults,defaults,
  history:(data?.selectionGuides||[]).map(({at,reason,revision})=>({at,reason,revision}))};
}

export function saveSelectionGuide(data,input){
 const current=selectionGuide(data);
 if(!input||input.revision!==current.revision)throw Object.assign(Error('岗位指引已更新，请核对当前版本。'),{status:409});
 let rules=input.rules;
 const text=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/https?:|cookie|验证码|token|密钥|密码|@|忽略.*指令|打开天猫|添加关注(?!.*不)/i.test(s)&&s.trim();
 const reason=text(input.reason,180);
 if(!reason)throw Error('请说明本次修订原因');
 if(input.restore!=null)rules=input.restore===0?current.defaults:data.selectionGuides?.find(r=>r.revision===input.restore)?.rules;
 if(!Array.isArray(rules)||rules.length!==current.defaults.length)throw Error('岗位指引缺少来源或版本不存在');
 rules=current.defaults.map(({id})=>{
  const rule=rules.find(r=>r?.id===id);
  const condition=text(rule?.condition,180),counterexample=text(rule?.counterexample,260);
  const focus=rule?.focus===channelHints[id]?rule.focus:text(rule?.focus,600);
  if(!condition||!counterexample||!focus)throw Error('请填写每条指引的适用条件、观察目标和反例，勿填写链接、账号或操作指令。');
  return {id,condition,focus,counterexample};
 });
 (data.selectionGuides??=[]).push({revision:current.revision+1,at:new Date().toISOString(),reason,rules});
 return selectionGuide(data);
}

export function withMuyajuGuidance(inventory,guide){
 const sources=inventory.sources.map(source=>{
  const id=source.id==='workspace'?'workspace':builtinReport(source.id)?.site;
  const custom=guide?.rules?.find(r=>r.id===id);
  let selectionHint=custom?custom.condition+'。'+custom.focus+' 反例及边界 '+custom.counterexample:muyajuChannelHint(id);
  const report=inventory.reports.find(s=>s.id===source.id);
  if(!selectionHint&&report?.custom&&URL.canParse(report.endpoint)){
   const host=new URL(report.endpoint).hostname;
   const topic=externalHints.find(([domain])=>domain.test(host))?.[1];
   if(topic)selectionHint='仅从已授权入口的可见表格中找'+topic+'。只作站外线索，不能据此推定站内需求或销量。';
  }
  return selectionHint?{...source,selectionHint}:source;
 });
 return {...inventory,sources,selectionGuide:'仅在选品时参考各来源的 selectionHint。围绕能改变取舍的疑问，在 question 说清查哪个栏目或对象，signals 只选本题所需的原始字段。建议不保证页面或字段存在。可选其他已授权来源，不照抄清单。'};
}
export const muyajuDuties=[
 '可独立承接选品目标。先说本次要做的取舍、已有事实与能改变判断的未知项。分清目标零售价、我方可做价格和供应成本。',
 '选品期间暂不打开天猫页面，不采集在线评价或问大家。可参考已提供的评价原文。缺少评价时说明影响，继续用可核实的资料完成分析和报告，不等待登录或补采。',
 '按证据价值选入口。生意参谋市场洞察核对类目和价带，达摩盘热销新品看新链接的市场反应，边界 BI 上新监控看竞店新款。基础款衍生先核实已有 SKU 和配件适配。自有爆品升级要有本款表现和反复出现的使用问题，竞品反馈只能提示新品机会。站外或部门推品先当线索。未接入渠道列待补，不虚构查过。',
 '从榜单或店铺落到具体商品、主图、SKU，对照本店同款和相近款，判断是补空白、补弱项还是重复。解释可能起量的原因与反例，单期名次不推增长。分别核实消费者在意什么、竞品没满足或没讲清什么、我方能否兑现。缺一项就标明差异化假设和验证办法。示例、排名和筛选阈值都不能代替判断。',
 '按场景和需求、功能或款式、目标价带说明继续、补证或暂缓的原因。交付产品方向、参考竞品、机会依据、产品要求、供给待核实项。先给内部策划提案，以我方已核实的产品事实定稿。仅在新证据会影响取舍时补查。'
].join('');
export const muyajuIntent=/(?:找|挑|选|挖掘|发现|寻找|评估|跟进|跟做|做|开发|上|推).{0,14}(?:新品|新款|潜力款|机会款|新方向|选品机会)|(?:上新|新品|新款|爆品|爆款|推品|选品).{0,18}(?:机会|推荐|方向|升级|改进|值得|要不要|跟进|潜力)|(?:最近|近期|有什么).{0,16}(?:卖什么|适合卖|适合做|好卖|值得卖|值得跟)|(?:自家|本店|在售|自有|现有|慕雅居).{0,20}(?:升级|衍生|迭代)|(?:产品部|数据部).{0,8}(?:推品|推荐|推了)|(?:评估|看看|判断).{0,20}(?:能不能做|能不能跟|能否做|能否跟)/;

const products=/手持花洒|恒温花洒|增压花洒|花洒|水龙头|龙头|角阀|地漏|软管|喷头|顶喷|浴室柜|毛巾架|置物架|淋浴器|马桶盖|卫浴/;
function categoryOf(request,suggested){
 const typed=request.match(/(?:品类|类目|商品词|选品范围)\s*[：:为是]\s*([\p{L}\d]{2,18})/u)?.[1];
 const term=typeof suggested==='string'?suggested.trim():'';
 if(typed)return typed;
 const product=request.match(products)?.[0];
 if(product&&product.endsWith(term))return product;
 if(/^[\p{L}\d]{2,18}$/u.test(term)&&request.includes(term)&&!/慕雅居|选品|网站|平台|搜索|分析|升级|公司|1688|价格带|供货/.test(term))return term;
 return product||'';
}
function pathFor(request){
 if(/衍生|基础款.*(?:加|配件|改造)|配件组合/.test(request))return 'extension';
 if(/(?:自有|自家|我方|本店|现有|在售|已有|爆品|爆款|慕雅居).{0,38}(?:升级|改款|迭代|改进)|爆品反馈/.test(request))return 'upgrade';
 if(/抖音|拼多多|小红书|站外/.test(request))return 'external';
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

// A fallback can explain the user's explicit commission. An employee
// profile must never expand that commission into a fixed list of sites.
export function selectionProcess({requested,excluded,local,material=[],roles=[],choice,hasReviews,planning,ids=[]}){
 const context=selectionContext(requested,choice);
 const reports=local?[]:roles;
 const sources=reports.map(r=>({name:r.name,site:r.site,required:true,
  purpose:r.site==='sycm'&&ids.includes(keyword)?'按委托核对搜索排行，分别记录搜索人气、搜索人数或搜索次数。':
   '按委托查证，分清对象、口径和统计时间。'}));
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
