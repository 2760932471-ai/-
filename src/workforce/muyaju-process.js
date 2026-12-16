import {reportRole} from './report-routing.js';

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
export const muyajuDuties=[
 '可独立承接选品目标。先说本次要做的取舍、已有事实与能改变判断的未知项。分清目标零售价、我方可做价格和供应成本。',
 '选品期间暂不打开天猫页面，不采集在线评价或问大家。可参考已提供的评价原文。缺少评价时说明影响，继续用可核实的资料完成分析和报告，不等待登录或补采。',
 '按证据价值选入口。新款可以看达摩盘热销新品、生意参谋市场与价带、边界 BI 竞店上新。基础款衍生核对已有 SKU 和配件适配。自有爆品升级核对本款反复出现的使用问题，问大家只代表购买顾虑。竞品反馈不能证明自家有爆品。站外或部门推荐先当线索，从授权报表核实我方布局、同行和需求。未接入渠道列待补，不虚构查过。',
 '从榜单或店铺落到具体商品、主图、SKU，比较已有商品、起量解释与反例。上架天数与成交窗口分开。搜索新品和单榜增长分别判断，单期名次不推增长。示例、排名和筛选阈值都不能代替判断。',
 '给出场景和需求、功能或款式、目标价带、对标商品、依据与局限、保留或改进的要求、采购待核事项。说明继续、补证或暂缓的原因。仅在新证据会影响取舍时补查。'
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
