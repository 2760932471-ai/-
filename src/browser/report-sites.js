// Factory defaults for analysis roles. Only an operator may override them in a workspace.
export const reportSites=[
 {site:'bi',name:'边界 BI',endpoint:'https://muyajuweiyu.ecbis.cn/workTable/newMonitoring',
  description:'从上新监控选已监控店铺，核对近期上新商品、规格、价格与站内可见的已售量。上新数不等于销量。'},
 {site:'dmp',name:'达摩盘',endpoint:'https://dmp.taobao.com/index_new.html#!/compete/market-rank',
  description:'市场榜单选择宝贝，优先看热销新品。对照上架天数和统计期内成交表现，按需参考搜索热门、销量明星。'},
 {site:'sycm',name:'生意参谋',endpoint:'https://sycm.taobao.com/',
  description:'核对目标类目的商品市场排行，按交易总量或交易增速筛选价格带，寻找起量商品。按需另查搜索需求。'}
].map(row=>({...row,id:'agent-browser-'+row.site}));

// Adding an optional provider must not alter the three-site sync, existing
// workspace profiles, paired devices or their pending Chrome approvals.
export const optionalReportSites=[
 {site:'chanmama',id:'agent-browser-chanmama',name:'蝉妈妈',endpoint:'https://www.chanmama.com/',
  description:'商品榜按家居建材、厨房卫浴、卫浴五金筛选，比较昨日销量、直播、视频与商品卡销量。平台预估仅作站外线索。'}
];
export const allReportSites=[...reportSites,...optionalReportSites];
export const reportEntries=Object.fromEntries(allReportSites.map(({site,endpoint})=>[site,endpoint]));

// Used by the reader in Chromium and checked again by the server. Accept
// fixed routes and the two SYCM home redirects, never store tracking codes.
export function reportUrl(entry,href){
 if(href===entry)return entry;
 try{
  const u=new URL(href);
  if(u.username||u.password||[...u.searchParams.keys()].some(k=>!['spm','scm'].includes(k)))return '';
  u.search='';
  if(u.href===entry)return entry;
  // DMP sometimes rewrites the hash prefix or adds a trailing slash.
  if(entry==='https://dmp.taobao.com/index_new.html#!/compete/market-rank'&&u.origin==='https://dmp.taobao.com'&&u.pathname==='/index_new.html'&&
     /^#!?\/compete\/market-rank\/?$/.test(u.hash))return entry;
  if(entry==='https://sycm.taobao.com/'&&u.origin+'/'===entry&&!u.hash&&
     ['/index.htm','/portal/home.htm'].includes(u.pathname))return u.href;
  return '';
 }catch{return '';}
}

// Sign-in and verification are human actions. Chrome can hide a URL on
// a redirect to an origin outside the grant; never request access to it.
export function reportLoginUrl(href){
 if(!href)return true;
 try{
  const url=new URL(href);
  return /^(?:login|havanalogin|passport|qrlogin|captcha|nocaptcha|punish)\./.test(url.hostname)||
   /(?:^|\/)(?:login|signin|captcha|verify)(?:[./?#]|$)/i.test(url.pathname+url.hash);
 }catch{return false;}
}

// Transitional pages may expose navigation controls only. Their contents
// never count as the approved report, even when a dashboard contains a table.
export function dmpLocation(entry,href){
 if(entry!==reportEntries.dmp)return '';
 if(reportUrl(entry,href))return 'report';
 try{
  const u=new URL(href);
  if(u.origin!==new URL(entry).origin||u.username||u.password||
     [...u.searchParams.keys()].some(k=>!['spm','scm'].includes(k)))return '';
  if(!/^\/(?:index(?:_new)?\.html?|home(?:\.html)?|welcome(?:\.html)?)?$/.test(u.pathname))return '';
  if(u.hash&&!/^#!?\/(?:(?:home|index|welcome|dashboard|overview|compete|main)(?:\/(?:index|home|overview))?)?\/?$/.test(u.hash))return '';
  return u.pathname==='/index_new.html'||/^#!?\/(?:compete|dashboard|main)/.test(u.hash)?'backend':'portal';
 }catch{return '';}
}

// Only follow a visible menu with the matching label and this exact target.
// These are candidate read-only routes, not a list of URLs to probe.
const marketHome={labels:['市场洞察'],url:reportEntries.sycm+'mc/index.htm'};
const marketRank={labels:['市场排行','市场排名','商品排行'],url:reportEntries.sycm+'mc/mq/market_rank.htm'};
const searchAnalysis={labels:['搜索分析','搜索词分析'],url:reportEntries.sycm+'mc/mq/search_analyze.htm'};
export function reportRoute(site,url){
 return reportEntries[site]===url||site==='sycm'&&[marketHome,marketRank,searchAnalysis].some(link=>link.url===url);
}

const dmpBoards=[
 [/热销新品/,['热销新品','热销新品榜']],
 [/搜索新品|搜索热门|搜索榜/,['搜索热门','搜索榜','搜索热门榜']],
 [/销量明星|销量榜/,['销量明星','销量榜','销量明星榜']],
 [/营销明星|营销榜/,['营销明星','营销榜','营销明星榜']]
];

// A fixed reader navigates to one preset. Guided browsing uses the same
// aliases only to filter rows as the controller moves between boards.
export function reportView(site,goal,supervised=false){
 if(typeof goal!=='string'||!goal)return;
 const homepage=/首页|入口页/.test(goal);
 if(site==='dmp'){
  const matches=dmpBoards.filter(([pattern])=>pattern.test(goal));
  if(supervised===true&&matches.length)return {tabs:matches.flatMap(([,tabs])=>tabs),board:true,explicit:true};
  if(homepage)return;
  return {tabs:[...(matches[0]||dmpBoards[0])[1]],board:true,explicit:!!matches.length};
 }
 if(homepage)return;
 if(site==='bi')return {tabs:/竞品分析|商品监控/.test(goal)&&!/上新/.test(goal)?
  ['竞品分析','商品监控']:['竞店上新监控','竞店上新','店铺上新','上新监控','近期上新']};
 if(site==='sycm'){
  const search=/搜索分析|搜索词分析|搜索排行|搜索排名|搜索热词|搜索关键字|搜索关键词|搜索需求|热搜词/.test(goal)||!/市场洞察|市场排行|市场排名/.test(goal)&&/搜索词|关键词需求|需求词/.test(goal);
  const section=search?searchAnalysis:marketRank;
  return {tabs:[...section.labels,...(search?['搜索词','搜索排行']:[]),'市场洞察'],routes:[section,marketHome]};
 }
}

// Only these short lookup intents may leave a report task for the paired
// computer. The operator's goal and model instructions stay at the workbench.
export const reportSelectors=['首页','默认报表','热销新品','搜索热门','销量明星','营销明星','搜索词','市场排行','竞品分析'];
// Generate the eleven multi-board keys in canonical order from preset
// labels alone. Fixed grants retain their original selector allowlist.
const boardSets=[''];
for(const [,tabs] of dmpBoards){
 boardSets.push(...boardSets.map(key=>key?key+'+'+tabs[0]:tabs[0]));
}
export const supervisedReportSelectors=[...reportSelectors,...boardSets.filter(key=>key.includes('+'))];
export function reportSelector(site,goal,supervised=false){
 const selectors=site==='dmp'&&supervised===true?supervisedReportSelectors:reportSelectors;
 const expected=JSON.stringify(reportView(site,goal,supervised));
 return selectors.find(key=>JSON.stringify(reportView(site,key,supervised))===expected)||'首页';
}
