// Signed-in dashboards are fixed product features. No task, model, saved page
// or connector argument may supply a replacement landing address.
export const reportSites=[
 {site:'bi',name:'边界 BI',endpoint:'https://muyajuweiyu.ecbis.cn/workTable/workTableHome',
  description:'读取已登录店铺工作台入口可见的经营报表，仅支持表格和滚动。'},
 {site:'dmp',name:'达摩盘',endpoint:'https://dmp.taobao.com/index_new.html#!/compete/market-rank',
  description:'读取已登录市场排行榜的可见表格。时间窗口和类目以当前页面为准。'},
 {site:'sycm',name:'生意参谋',endpoint:'https://sycm.taobao.com/',
  description:'读取生意参谋首页可见报表中的商品、类目、交易、访客和转化指标。'}
].map(row=>({...row,id:'agent-browser-'+row.site}));

export const reportEntries=Object.fromEntries(reportSites.map(({site,endpoint})=>[site,endpoint]));

// Used by the reader in Chromium and checked again by the server. Accept
// fixed routes and the two SYCM home redirects, never store tracking codes.
export function reportUrl(entry,href){
 if(href===entry)return entry;
 try{
  const u=new URL(href);
  if(u.username||u.password||[...u.searchParams.keys()].some(k=>!['spm','scm'].includes(k)))return '';
  u.search='';
  if(u.href===entry)return entry;
  if(entry==='https://sycm.taobao.com/'&&u.origin+'/'===entry&&!u.hash&&
     ['/index.htm','/portal/home.htm'].includes(u.pathname))return u.href;
  return '';
 }catch{return '';}
}
