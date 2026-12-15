import {reportRoles,reportRole} from './report-routing.js';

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
export const muyajuDuties='按天猫选品流程主动查证。先明确类目与我方能承接的价格带，找新品时以达摩盘热销新品、生意参谋市场洞察、边界 BI 竞店上新为互补线索。自有爆品升级先读本款反馈，基础款衍生看已有 SKU 和配件。站外或部门推品回到天猫核对。分渠道汇报原始记录、时间、口径和缺口。总控交叉复核，判断交采购、补证或暂缓。';
export const muyajuIntent=/(?:找|挑|选|挖掘|发现|寻找|评估|跟进|跟做|做|开发|上|推).{0,14}(?:新品|新款|潜力款|机会款|新方向|选品机会)|(?:上新|新品|新款|爆品|爆款|推品|选品).{0,18}(?:机会|推荐|方向|升级|改进|值得|要不要|跟进|潜力)|(?:最近|近期|有什么).{0,16}(?:卖什么|适合卖|适合做|好卖|值得卖|值得跟)|(?:自家|本店|在售|自有|现有|慕雅居).{0,20}(?:升级|衍生|迭代)|(?:产品部|数据部).{0,8}(?:推品|推荐|推了)|(?:评估|看看|判断).{0,20}(?:能不能做|能不能跟|能否做|能否跟)/;

const products=/恒温花洒|增压花洒|花洒|水龙头|龙头|角阀|地漏|软管|喷头|顶喷|浴室柜|毛巾架|置物架|淋浴器|马桶盖|卫浴/;
function categoryOf(request,suggested){
 const typed=request.match(/(?:品类|类目|商品词|选品范围)\s*[：:为是]\s*([\p{L}\d]{2,18})/u)?.[1];
 const term=typeof suggested==='string'?suggested.trim():'';
 if(typed)return typed;
 if(/^[\p{L}\d]{2,18}$/u.test(term)&&request.includes(term)&&!/慕雅居|选品|网站|平台|搜索|分析|升级|公司|1688|价格带|供货/.test(term))return term;
 return request.match(products)?.[0]||'';
}
function pathFor(request){
 if(/衍生|基础款.*(?:加|配件|改造)|配件组合/.test(request))return 'extension';
 if(/(?:自有|自家|我方|本店|现有|在售|已有|爆品|爆款|慕雅居).{0,38}(?:升级|改款|迭代|改进)|爆品反馈/.test(request))return 'upgrade';
 if(/抖音|拼多多|小红书|站外/.test(request))return 'external';
 if(/(?:产品部|数据部).{0,8}(?:推品|推荐|线索|推了)|供应商新品/.test(request))return 'internal';
 return 'opportunity';
}
const section={
 dmp:'热销新品优先，区分上架天数、成交窗口与历史排名。搜索热门、销量明星用于补证。',
 sycm:'市场洞察核对同类目、同价格带的交易总量、增速与买家规模。',
 bi:'查看对标店铺近期上新，追到具体商品、SKU、价格及配件组合。'
};
export function roleQuestion(id){return questions[id];}

export function selectionContext(requested,choice){
 const path=pathFor(requested),category=categoryOf(requested,choice?.category);
 const priceBand=requested.match(/(?:[¥￥]\s*)?\d{1,6}(?:\.\d+)?\s*元?\s*(?:至|到|[-–—~～])\s*[¥￥]?\s*\d{1,6}(?:\.\d+)?\s*(?:元|块)(?![天月])|(?:售价|价格带|价位|零售价|卖价|定价)\s*(?:为|在|是|约|[：:])?\s*[¥￥]?\s*\d{1,6}(?:\.\d+)?(?:\s*(?:至|到|[-–—~～])\s*\d{1,6}(?:\.\d+)?)?\s*元?/)?.[0]?.trim()||'';
 return {path,category,priceBand};
}

export function selectionProcess({requested,excluded,local,material=[],roles=[],limit,choice,onlySkill,hasReviews,planning,selected=true,ids=[]}){
 const {path,category,priceBand}=selectionContext(requested,choice);
 const noRivals=/竞店|竞品|同行|对标|竞争|对手|竞对/.test(excluded);
 const market=!limit||roles.some(r=>r.site==='sycm'||r.site==='dmp');
 const rivals=!noRivals&&(!limit||roles.some(r=>r.site==='bi')||/竞店|竞品|对标|竞争/.test(requested));
 const feedbackOnly=onlySkill&&ids.length===1&&ids.includes(feedback)||(path==='upgrade'||hasReviews&&/评价|评论|反馈/.test(requested))&&!roles.length&&!/市场|榜单|竞品|竞店|对标|搜索|竞对|同类/.test(requested);
 const campaign=selected&&!onlySkill&&!feedbackOnly;
 const targetSkills=[];
 if(campaign){
  if(market&&(path!=='extension'||/市场|榜单|新品|起量/.test(requested)))targetSkills.push(trend);
  if(rivals)targetSkills.push(competition);
  if(path!=='opportunity'||/自有|我方|已有|本店|现有|款式|配件|SKU/i.test(requested)||material.length)targetSkills.push(styles);
 }
 if((path==='upgrade'||feedbackOnly)&&!onlySkill)targetSkills.push(feedback);
 if(/搜索词|搜索需求|关键词|搜索排行|搜索排名|热搜词|搜索热词|搜索关键字/.test(requested)&&!onlySkill)targetSkills.push(keyword);
 const skills=new Set([...ids,...targetSkills]);
 let needed=[];
 if(!local&&!limit&&!roles.length&&!feedbackOnly){
  if(skills.has(trend))needed.push('dmp','sycm');
  if(skills.has(keyword))needed.push('sycm');
  if(skills.has(competition)||skills.has(styles)&&path==='extension')needed.push('bi');
  if(skills.has(styles)&&!needed.length)needed.push('dmp');
  if(/搜索新品|单榜增长/.test(requested)&&!campaign)needed=['dmp'];
 }
 const purposes={...section};
 if(/搜索新品|搜索热门|搜索榜/.test(requested))purposes.dmp='从搜索热门发现新品，按同日商品编号核对销量和营销榜。默认阈值仅作候选筛查。';
 if(skills.has(keyword))purposes.sycm='核对搜索排行中的原词、统计期和指标口径，区分搜索人气、搜索人数、搜索次数和支付表现。'+(skills.has(trend)?section.sycm:'');
 const reports=local?[]:roles.length?roles:reportRoles.filter(r=>needed.includes(r.site)&&!r.named.test(excluded)&&
  !(r.site==='bi'&&noRivals)&&!(r.site==='dmp'&&/榜单/.test(excluded))&&!(r.site==='sycm'&&/市场洞察/.test(excluded)));
 const gaps=[];
 const sources=reports.map(r=>({name:r.name,purpose:purposes[r.site],site:r.site}));
 if(material.length)sources.push({name:'本次提供的资料',purpose:'核对来源、统计期和已有商品资料，区分我方事实与参考款。'});
 if(skills.has(feedback)&&!/评价|评论|消费者洞察/.test(excluded))sources.push({
  name:hasReviews||local||limit&&!/天猫/.test(limit)||/天猫/.test(excluded)?'评论与问答资料':'天猫商品评价',purpose:questions[feedback]});
 if(path==='external'||path==='internal'){
  const leads=path==='internal'?['产品部或数据部推品']:['抖音','拼多多','小红书'].filter(name=>requested.includes(name));
  for(const name of leads)sources.push({name,purpose:'仅作为发现线索，回到天猫核对同款、价格和需求。',lead:true});
 }
 if(!category)gaps.push('类目未明确，先从有来源的商品记录圈定候选。');
 if(!priceBand)gaps.push('未给出可做价格带，零售价与我方成本空间需另核。');
 if(selected&&!material.length)gaps.push('需核对本店在售 SKU、已有配件和供应条件。');
 const steps=['明确类目与可做价格带',path==='upgrade'?'核对自有款使用反馈':path==='extension'?'对照基础款与配件组合':'多渠道查找候选','员工逐项汇报原始依据与缺口'];
 if(selected)steps.push('总控交叉核对需求、竞品和我方供给','给出继续、补证或暂缓建议及采购核实项');
 if(planning)steps.push('以采购确认的我方产品事实进入策划');
 return {process:{path,category,priceBand,sources,gaps,steps},targetSkills,reports};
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
