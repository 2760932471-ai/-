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
export const fixedReport=site=>!!site&&(site.custom===true||!!builtinReport(site.id));
export const namedReports=(requested,excluded='')=>reportRoles.filter(r=>r.named.test(requested)&&!r.named.test(excluded));
export function reportRole(site){
 // A bookmark is a distinct business report. Its name does not grant it a
 // built-in role, even if two workspaces use the same reporting provider.
 if(site.custom)return;
 let host;
 try{host=new URL(site.endpoint).hostname;}catch{return;}
 return reportRoles.find(r=>host===r.domain||host.endsWith('.'+r.domain))||reportRoles.find(r=>r.named.test(site.name));
}

// Resolve against the current workspace. The URL can identify a bookmark but
// can never replace its authorized path. A quoted name disambiguates siblings.
export function matchCustomReport(sites,requested,urls=[]){
 const available=sites.filter(s=>s.ready&&s.name);
 const text=requested.replace(/https?:\/\/[^\s，]+/gi,'');
 const direct=text.match(/^(?:请)?读取「([^」]+)」的可见报表$/)?.[1];
 // An old UI seed must not become permission to use a partial name or
 // another account if this bookmark has been removed in the meantime.
 if(direct&&!available.some(s=>s.name===direct)&&!reportRoles.some(r=>r.name===direct))
  return {issue:'本空间未找到该常用网站，请检查网站名称和工作台浏览器状态。'};
 const named=available.filter(s=>text.includes(s.name));
 const quoted=named.filter(s=>['「'+s.name+'」','“'+s.name+'”','"'+s.name+'"'].some(q=>text.includes(q)));
 const byName=quoted.length?quoted:named.filter(s=>!named.some(x=>x.name!==s.name&&x.name.includes(s.name)));
 const hrefs=urls.map(url=>{try{return new URL(url);}catch{return null;}});
 const byUrl=hrefs.length?available.filter(s=>hrefs.some(url=>url?.href===s.endpoint)):[];
 const sameSite=hrefs.some(url=>url&&available.some(s=>s.custom&&new URL(s.endpoint).origin===url.origin));
 if(!sameSite&&!byName.some(s=>s.custom))return {};
 const matches=hrefs.length?byUrl.filter(s=>!byName.length||byName.includes(s)):byName;
 if(hrefs.length>1||matches.length!==1||byName.length>1)
  return {issue:matches.length>1||byName.length>1?'对应多个网站或账号，请指定一个完整的网站名称。':'请核对常用网站名称和已保存的报表入口，仅支持读取该入口的可见表格。'};
 return matches[0].custom?{site:matches[0]}:{};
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
