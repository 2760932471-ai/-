import {randomUUID} from 'node:crypto';
import {validateToolArguments,validateToolOutput} from '../connectors-mcp.js';
import {browserTools} from './protocol.js';
import {reportSites as reports,reportUrl,reportView} from './report-sites.js';

const toolsFor=report=>browserTools.map(tool=>({
 id:report.id+'-'+tool.name,toolName:tool.name,name:tool.name,description:tool.name==='workbench_browser_action'?'滚动已核实的报表入口。':tool.description,
 connectorId:report.id,type:'connector',inputSchema:tool.inputSchema,outputSchema:tool.outputSchema,
 revision:1,version:1,blockers:[],readOnly:true
}));
const token=/^[a-zA-Z0-9_:-]{1,200}$/;
const fixedEntry=(entry,href)=>entry===href?entry:'';

// This projection runs both in-page and on the server. Never expose whole
// pages, form fields or unknown columns to the planner, even on a known site.
function reportTables(raw,view,allowListings,custom){
 if(!Array.isArray(raw))return [];
 const businessDimension=/^(?:指标(?:名称)?|项目(?:名称)?|渠道名称|部门|区域|地区|月份|季度|周期|统计时间|仓库(?:名称)?|货品(?:名称)?|物料(?:名称)?|产品线|广告计划|Date|Month|Period|Category|Product(?:Name)?|Brand|Channel|Region|Metric|Warehouse|Campaign)$/i;
 const businessMetric=/^(?:数量|数值|指标值|总数|合计|金额|库存(?:量|数量)?|可用库存|在途库存|出库量|入库量|销售收入|营收|成本|支出|预算|花费|消耗|利润|净利润|毛利|广告费|展现量|访问量|订单量|成交笔数|退款金额|投产比|ROI|ROAS|CTR|CPC|CPM|Revenue|Sales|Stock|Inventory|Units|Orders|Quantity|Amount|Price|Cost|Profit|Clicks|Impressions|Views|Value|Count|Total|ConversionRate)$/i;
 const dimension=/^(?:(?:天猫)?(?:产品|宝贝|商品)(?:ID|编号|名称|标题|名|款式|信息)?|类目(?:名称)?|品类|品牌(?:名称)?|店铺(?:名称|名)?|款式|规格|型号|SKU(?:名称|规格)?|渠道|关键词|搜索词|宝贝标题|价格带|价格区间|上架时间|上架日期|上新时间|上新日期|统计窗口|统计周期|时间窗口|榜单(?:名称|类型)?|来源榜单|(?:快照|统计|榜单|采集|数据)?日期|上架天数)$/i;
 const metric=/^(?:近?\d{1,3}[天日]|本月|上月|本周|上周|当前|本期|上期|昨日|今日|累计|日均)?(?:成交量|销量|交易总量|交易量|交易金额|交易额|交易指数|交易增长率|交易增速|成交增速|销量增速|增速|销售量|销售额|销售金额|成交件数|成交金额|成交额|支付金额|支付件数|支付订单数|支付买家数|支付人数|支付转化率|转化率|点击率|访客数|浏览量|曝光量|点击量|搜索量|搜索人数|搜索指数|搜索热度|加购人数|加购件数|收藏人数|客单价|单价|价格|售价|到手价|标价|成交价|零售价|订单数|退款率|退货率|毛利率|增长率|环比|同比|(?:市场|类目|行业|榜单|营销榜?|搜索榜?|销量榜?|热销新品榜?)?排名|名次|UV|PV|GMV)$/i;
 const output=[];
 let size=0;
 for(const table of raw.slice(0,20)){
  if(!Array.isArray(table)||!Array.isArray(table[0]))continue;
  const columns=[];
  for(const [i,label] of table[0].entries()){
   if(typeof label!=='string'||label.length>32)continue;
   const header=label.replace(/\s+/g,'');
   const name=header.replace(/[（(](?:元|件|天|人|次|%)[）)]$/,'');
   const numeric=metric.test(name)||custom&&businessMetric.test(name);
   if(numeric||dimension.test(name)||custom&&businessDimension.test(name))columns.push({i,header,numeric,item:/(?:ID|编号)$/i.test(name)});
   if(columns.length>=12)break;
  }
  // A new listing can be observed before any price or transaction is
  // shown. Require the shop, item and a dated listing in that same row.
  const listing=allowListings?[/^店铺/,/^(?:天猫)?(?:产品|宝贝|商品)/,/^上(?:架|新)(?:时间|日期)$/]
   .map(pattern=>columns.findIndex(c=>pattern.test(c.header))):[];
  if(columns.length<2||!columns.some(c=>c.numeric)&&(!allowListings||listing.includes(-1)))continue;
  const board=columns.findIndex(c=>/^(?:来源)?榜单(?:名称|类型)?$/.test(c.header));
  if(view?.board&&view.explicit&&board<0&&
    !columns.some(c=>view.tabs.some(name=>c.header.startsWith(name.replace(/热门|明星|榜/g,''))&&/排名$/.test(c.header))))continue;
  const rows=[columns.map(c=>c.header)];
  for(const row of table.slice(1,61)){
   if(!Array.isArray(row)||row.length!==table[0].length)continue;
   const cells=columns.map(({i,numeric,item,header})=>{
    if(typeof row[i]!=='string')return '';
    const value=row[i].replace(/\s+/g,' ').trim();
    if(!value||value.length>120||/(?:^|\D)1[3-9](?:[ -]?\d){9}(?:\D|$)/.test(value))return '';
    if(custom&&/(?:[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|[a-z0-9_-]{24,}|密钥|口令|姓名|客户编号|身份证|收货|卡号|手机号|api[_ -]?key|session|credential|passwd|access[_ -]?key|^sk-)/i.test(value))return '';
    if(item)return /^\d{1,22}$/.test(value)?value:'';
    if(/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?(?:\s*(?:至|~|-|—)\s*\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)?$/.test(value)&&/日期|窗口|周期|上架时间|上新时间/.test(header))return value;
    if(numeric)return !/\d{9,}/.test(value)&&/^[\d,.¥￥$%％+−\- 万千亿元人件次↑↓]+$/.test(value)&&/\d/.test(value)?value:'';
    return /(?:[<>@:=：]|https?|www\.|[\d -]{9,}|密码|昵称|地址|账号|电话|微信|收件|订单|令牌|验证码|cookie|password|token|bearer|secret|authoriza)/i.test(value)?'':value;
   });
   if(view?.board&&view.explicit&&board>=0&&!view.tabs.some(name=>name.replace(/热门|明星|榜/g,'')===cells[board].replace(/热门|明星|榜单|榜/g,'')))continue;
   const newListing=allowListings&&listing.every(i=>cells[i])&&/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?$/.test(cells[listing[2]]);
   if(!newListing&&!cells.some((v,i)=>v&&columns[i].numeric))continue;
   size+=JSON.stringify(cells).length;
   if(size>4800)break;
   rows.push(cells);
   if(rows.length===30)break;
  }
  if(rows.length>1)output.push(rows);
  if(output.length===3||size>4800)break;
 }
 return output;
}

// Read the linked tab panel only after its corresponding ARIA tab becomes
// selected. Never click generic text, form controls, links or an arbitrary
// reference returned by the page. A menu may only identify a preset route.
async function readReport(entry,project,canonical,view,allowListings,custom){
 const visible=node=>node&&node.getClientRects().length&&!node.closest('[hidden],[aria-hidden="true"]')&&
  (node.checkVisibility?node.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(node).visibility!=='hidden');
 const label=node=>node.innerText?.replace(/\s+/g,'');
 function text(cell){
  const tree=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
  let value='';
  while(tree.nextNode()&&value.length<121){
   const parent=tree.currentNode.parentElement;
   if(parent&&visible(parent)&&!parent.closest('script,style,button,[data-username],[data-nickname]'))value+=tree.currentNode.data;
  }
  return value.slice(0,121);
 }
 function collectItems(cell,ids){
  // A generic ID does not establish the marketplace. Only keep a Tmall ID
  // from an unambiguous visible product anchor, never its tracking data.
  for(const a of cell.querySelectorAll('a[href]')){
   if(!visible(a))continue;
   try{
    const u=new URL(a.href),id=u.searchParams.get('id');
    if(u.origin==='https://detail.tmall.com'&&!u.username&&!u.password&&u.pathname==='/item.htm'&&
       u.searchParams.getAll('id').length===1&&/^\d{1,22}$/.test(id))ids.add(id);
   }catch{}
  }
 }
 function readTable(table,tab){
  const rows=[],products=[];
  for(const row of table.querySelectorAll('tr,[role=row]')){
   if(!visible(row)||row.closest('table,[role=table],[role=grid]')!==table)continue;
   const fields=row.querySelectorAll('td,th,[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]');
   if(!fields.length||fields.length>60)continue;
   const values=[],ids=new Set();
   for(const cell of fields){
    if(cell.colSpan>1||cell.rowSpan>1||cell.closest('tr,[role=row]')!==row){values.length=0;break;}
    const safe=visible(cell)&&!cell.querySelector('input,select,textarea,form,[contenteditable],table,[role=table],[role=grid]');
    const header=rows[0]?.[values.length]?.replace(/\s+/g,'');
    if(!custom&&safe&&/^(?:天猫)?(?:产品|商品|宝贝|竞品)(?:名称|标题|信息|名|链接|详情)?$/.test(header)){
     collectItems(cell,ids);
    }
    values.push(safe?text(cell):'');
   }
   if(values.length){
    const given=rows[0]?.findIndex(h=>/^(?:天猫)?(?:商品|宝贝)(?:编号|ID)$/i.test(h.trim()));
    const [id]=ids;
    products.push(ids.size===1&&(!values[given]||values[given].trim()===id)?id:'');
    rows.push(values);
   }
   if(rows.length>=61)break;
  }
  const header=rows[0]?.map(name=>name.replace(/\s+/g,''));
  if(!header)return [];
  if(products.some(Boolean)&&!header.some(h=>/^天猫(?:商品|宝贝)(?:编号|ID)$/i.test(h)))
   rows.forEach((row,i)=>row.push(i?products[i]:'天猫商品ID'));
  if(tab&&view?.board&&!header.some(h=>/^(?:来源)?榜单(?:名称|类型)?$/.test(h)))
   rows.forEach((row,i)=>row.push(i?tab:'榜单'));
  return rows;
 }
 let clicked=false;
 const wait=()=>new Promise(resolve=>setTimeout(resolve,250));
 for(let pass=0;pass<15;pass++){
  const url=canonical(entry,location.href);
  if(!url)return {changed:true};
  let root=document,tab='';
  if(view){
   const tabs=[...document.querySelectorAll('[role="tablist"] [role="tab"][aria-controls]')].filter(visible);
   const title=view.tabs.find(name=>tabs.some(t=>label(t)===name));
   if(title){
    const matches=tabs.filter(t=>label(t)===title);
    if(matches.length!==1)return {tables:[],url};
    const target=matches[0],id=target.getAttribute('aria-controls');
    if(!/^[\w.:_-]{1,140}$/.test(id))return {tables:[],url};
    if(target.getAttribute('aria-selected')!=='true'){
     if(!clicked&&target.getAttribute('aria-selected')==='false'&&target.matches('div,li,span,button')&&
       !target.closest('a,form,[disabled],[aria-disabled=true],[onclick],[contenteditable]')&&
       !target.querySelector('a,input,textarea,select,button')&&!target.hasAttribute('form')){
      clicked=true;
      target.click();
     }
     await wait();continue;
    }
    root=document.getElementById(id);
    if(!visible(root)||root.getAttribute('role')!=='tabpanel'||root.getAttribute('aria-busy')==='true'){
     await wait();continue;
    }
    tab=title;
   }else if(clicked){
    await wait();continue;
   }else if(view.routes?.length){
    const links=[...document.querySelectorAll('a[href]')].filter(a=>visible(a)&&
     !a.closest('table,[role=grid],[role=table],form,[download],[aria-disabled=true]'));
    const next=view.routes.findIndex(route=>links.some(a=>route.labels.includes(label(a))&&canonical(route.url,a.href)===route.url));
    if(next!==-1)return {url,next};
   }
  }
  const raw=[];
  for(const table of root.querySelectorAll('table,[role=table],[role=grid]')){
   if(!visible(table)||table.closest('[aria-busy=true]'))continue;
   const rows=readTable(table,tab);
   if(rows.length)raw.push(rows);
   if(raw.length===20)break;
  }
  const tables=project(raw,view,allowListings,custom);
  // Allow delayed navigation controls to appear before using an already
  // populated landing page. Do not attribute a fallback to the desired tab.
  if(tables.length&&(tab||!view||pass>=3)||pass===14)return {tables,url,tab};
  await wait();
 }
 return {tables:[],url:canonical(entry,location.href)};
}

export function createAgentReports({openSession,enabled,revision=()=>1,loginRequired=()=>false,customSites=()=>[],preset=()=>null}){
 let session,busy=false;
 // Whitelist the public fields. Login addresses and the SSO allowlist belong
 // to the driver and must not reach the task, planner or evidence record.
 function directory(){
  const configured=reports.map(row=>{
   const selected=preset(row.site);
   if(!selected)return row;
   const {name,description,endpoint}=selected;
   return {...row,name,description,endpoint};
  });
  return configured.concat(customSites().map(({site,name,description,endpoint})=>
   ({site,id:'agent-browser-'+site,custom:true,name,description,endpoint})));
 }
 function current({site,endpoint},listed=false){
  if(!enabled(site)||!listed&&!directory().some(r=>r.site===site&&r.endpoint===endpoint))return null;
  const value=revision(site);
  return Number.isSafeInteger(value)&&value>0?value:null;
 }
 function sites(){
  return directory().flatMap(row=>{
   const {site,...r}=row,version=current(row,true);
   return version?[{...r,executorId:r.id,ready:true,loginRequired:loginRequired(site),scope:'website.read',revision:version,executorRevision:version,blockers:[]}]:[];
  });
 }
 function owner(id){
  if(session&&id===session.report.id+'-workbench_browser_release')return session.report;
  return directory().find(r=>browserTools.some(t=>id===r.id+'-'+t.name));
 }
 const owns=id=>!!owner(id);
 function definitions(){
  return structuredClone(sites().flatMap(r=>toolsFor(r).map(t=>({...t,revision:r.revision}))));
 }
 async function close(){
  const driver=session?.driver;
  session=null;
  if(driver)await driver.close();
 }
 async function invoke(toolId,input,options={}){
  const report=owner(toolId);
  const tool=report&&toolsFor(report).find(t=>t.id===toolId);
  if(!tool)throw Error('报表浏览器工具无效。');
  const args=validateToolArguments(input,tool.inputSchema);
  if(!token.test(args.sessionId)||busy)throw Error('报表浏览器任务标识无效或正在读取。');
  const snapshot=tool.toolName==='workbench_browser_snapshot',release=tool.toolName==='workbench_browser_release';
  if(snapshot){
   if(session||args.reviewMode||args.entryUrl!==report.endpoint)throw Error('仅支持指定的报表入口。');
  }else if(session?.id!==args.sessionId||session.report.id!==report.id)throw Error('报表浏览器会话不匹配。');
  else if(!release&&(session.snapshotId!==args.snapshotId||!token.test(args.commandId)||
    session.commands.has(args.commandId)||session.commands.size>=12||args.action!=='scroll'||args.ref!==undefined||
    !['up','down'].includes(args.value)))throw Error('只允许按最新报表快照滚动页面。');
  const output=value=>({status:'succeeded',structuredContent:validateToolOutput(value,tool.outputSchema)});
  busy=true;
  try{
   // Always release an existing matching session, even if access was revoked.
   if(release){await close();return output({released:true});}
   const version=current(report);
   if(!version||options.revision!==undefined&&options.revision!==version||session&&(session.version!==version||session.report.endpoint!==report.endpoint))throw Error();
   if(snapshot){
    session={id:args.sessionId,report,version,driver:await openSession(report.site),commands:new Set(),
     // A workspace-specific report is already the operator's chosen page.
     // Never leave it for a built-in menu or tab.
     view:reports.some(r=>r.site===report.site&&r.endpoint===report.endpoint)?reportView(report.site,options.reportGoal):undefined,
     entry:report.endpoint,section:'',reportGoal:options.reportGoal};
    if(current(report)!==version)throw Error();
    await session.driver.open(report.endpoint);
   }
   const {driver}=session;
   let blocked='',tables=[],url=session.entry;
   // A guest may only reach an interactive handoff. The operator must save
   // this workspace's login before a dashboard can be read or sent to a model.
   if(driver.localSnapshot&&!await driver.blocked()&&!loginRequired(report.site)){
    // No arbitrary URLs, clicks, screenshots or scripts cross the local link.
    // As for a server-side read, recheck the report, route and columns here.
    const page=await driver.localSnapshot({goal:session.reportGoal,scroll:snapshot?null:args.value});
    if(current(report)!==version)throw Error();
    if(!snapshot)session.commands.add(args.commandId);
    if(page.condition==='ok'){
     const view=session.view;
     const route=snapshot?view?.routes?.find(r=>reportUrl(r.url,page.url)):undefined;
     const entry=route?.url||session.entry;
     url=reportUrl(entry,page.url);
     if(!url||loginRequired(report.site))throw Error();
     session.entry=entry;
     session.section=view?.tabs?.includes(page.section)?page.section:route?.labels[0]||session.section;
     tables=reportTables(page.tables,view,report.site==='bi',false);
     if(!tables.length)blocked='本机没有返回可核对的报表列，请检查入口和表头。';
    }else if(page.condition!=='login'){
     blocked=page.condition==='empty'?'本机未找到可核对的可见报表，请检查当前账号与入口。':'本机报表暂时无法访问，请核对本机网络、账号与页面。';
    }
   }else if(!await driver.blocked()&&!loginRequired(report.site)){
    if(!snapshot){
     session.commands.add(args.commandId);
     await driver.scroll(args.value);
    }
    const allowListings=report.site==='bi',canonical=report.custom?fixedEntry:reportUrl;
    for(;;){
     const {entry,view}=session;
     const page=await driver.evaluate('('+readReport+')('+JSON.stringify(entry)+','+reportTables+','+canonical+','+JSON.stringify(view||null)+','+allowListings+','+!!report.custom+')');
     if(await driver.blocked())break;
     if(current(report)!==version||loginRequired(report.site))throw Error();
     url=page?.url===undefined?entry:canonical(entry,page.url);
     if(!url||page?.changed)throw Error();
     if(page?.next!==undefined){
      const index=page.next,route=view?.routes?.[index];
      if(!snapshot||!Number.isInteger(index)||!route)throw Error();
      // Only an index into the trusted list is accepted. Consume the route
      // and any less specific destinations, so menu traversal is bounded.
      view.routes=view.routes.slice(0,index);
      session.section=route.labels[0];
      session.entry=route.url;
      await driver.open(route.url);
      if(await driver.blocked())break;
      continue;
     }
     if(page?.tab){
      if(!view?.tabs.includes(page.tab))throw Error();
      session.section=page.tab;
     }
     if(page?.tables)tables=reportTables(page.tables,view,allowListings,report.custom);
     if(!tables.length)blocked='未找到可核对的可见报表。请检查当前账号、入口或补充报表。';
     break;
    }
   }
   if(current(report)!==version)throw Error();
   if(!blocked&&!tables.length){
    blocked=report.name+' 需要登录或验证，请接管浏览器后继续。';
    await driver.handoff(blocked);
   }
   const text=tables.map(rows=>rows.map(row=>row.join('\t')).join('\n')).join('\n\n');
   session.snapshotId=randomUUID();
   const result=output({sessionId:args.sessionId,snapshotId:session.snapshotId,observedAt:new Date().toISOString(),
    url,title:report.name+' · '+(session.section||'可见报表'),blocked,text,tables,controls:[]});
   if(blocked)await close();
   return result;
  }catch(error){
   // Some login redirects interrupt the initial navigation before the snapshot.
   let reason=report.name+' 入口或会话不可用，请检查当前空间的浏览器登录状态和报表页面。';
   if(error?.code==='COMPUTER_LINK')reason=report.name+' 本机浏览器连接中断，请连接后重试。';
   else if(error?.code==='BROWSER_BUSY')reason=report.name+' 浏览器正在使用中，请完成当前操作后重试。';
   else if(!release&&session&&session.version===current(report)){
    try{
     if(await session.driver.blocked()){
      reason=report.name+' 需要登录或验证，请接管浏览器后继续。';
      await session.driver.handoff(reason);
     }
    }catch{}
   }
   await close().catch(()=>{});
   throw Error(reason);
  }finally{busy=false;}
 }
 return {sites,definitions,owns,invoke,close};
}
