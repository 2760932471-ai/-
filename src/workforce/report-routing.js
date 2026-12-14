// The IDs below are analysis roles. Only the workspace browser directory can
// supply an executable site, its authorization revision and its URL.
export const reportRoles=[
 {id:'demand',site:'dmp',name:'达摩盘',named:/达摩盘/i,alias:/达摩盘|市场排行|行业排行|热销榜|市场大盘/,domain:'dmp.taobao.com',
  question:'查市场排行中不同细分款的成交量、销量或排名',terms:'电商 零售销量 热销榜'},
 {id:'traffic',site:'sycm',name:'生意参谋',named:/生意参谋/i,alias:/生意参谋/,domain:'sycm.taobao.com',
  question:'核对搜索词、访客、支付和转化口径',terms:'搜索词 搜索人数 支付 转化率'},
 {id:'competition',site:'bi',name:'边界 BI',named:/边界\s*BI|BI\s*竞店/i,alias:/边界\s*BI|BI\s*竞店|竞店|竞品|竞争店铺/i,domain:'ecbis.cn',
  question:'查竞店在售款、成交量和实际售价，核对相近规格的价格带',terms:'竞品 主销款 零售价 成交'}
];
export const builtinReport=id=>reportRoles.find(role=>id==='agent-browser-'+role.site);
export const namedReports=(requested,excluded='')=>reportRoles.filter(r=>r.named.test(requested)&&!r.named.test(excluded));
export function reportRole(site){
 let host;
 try{host=new URL(site.endpoint).hostname;}catch{return;}
 return reportRoles.find(r=>host===r.domain||host.endsWith('.'+r.domain))||reportRoles.find(r=>r.named.test(site.name));
}
export function eligibleReport(site,excluded=''){
 return !/(?:^|，)(?:使用|调用|用|打开|查|看|访问|读取)?(?:工作台)?(?:浏览器|网站|业务报表)(?:了|$|，)/.test(excluded)&&
  !(site.name&&excluded.includes(site.name))&&!reportRole(site)?.named.test(excluded);
}

// Never choose between multiple accounts by directory order. Prefer an
// explicitly named connection over the family name (e.g. 达摩盘 A).
export function selectReports(sites,roles,requested){
 const selected=[];
 for(const role of roles){
  let matches=sites.filter(s=>s.ready&&reportRole(s)===role);
  const exact=matches.filter(s=>s.name&&s.name!==role.name&&requested.includes(s.name));
  if(exact.length)matches=exact;
  if(matches.length>1)return {issue:role.name+' 对应多个账号，请指定具体网站名称。'};
  if(!matches.length)return {issue:'当前没有可用的'+role.name+'入口。请在「浏览器执行智能体」启动工作台浏览器并登录。'};
  selected.push(matches[0]);
 }
 return {sites:selected};
}

const sources={
 'analysis.market_trend':['dmp','sycm'],
 'analysis.market_competition':['bi','dmp'],
 'analysis.keyword_demand':['sycm'],
 'analysis.product_styles':['bi','dmp']
};
export function defaultReports(sites,skills){
 const relevant=new Set(skills.flatMap(skill=>sources[skill.baseId||skill.id]||[]));
 const matches=sites.filter(s=>relevant.has(builtinReport(s.id)?.site));
 const authorized=matches.filter(s=>!s.loginRequired);
 // If no data is available, open one relevant login page. The sites have
 // separate sessions. Do not start a second login without a task asking for it.
 return authorized.length?authorized:matches.slice(0,1);
}
