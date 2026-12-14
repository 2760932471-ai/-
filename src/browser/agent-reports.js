import {randomUUID} from 'node:crypto';
import {validateToolArguments,validateToolOutput} from '../connectors-mcp.js';
import {browserTools} from './protocol.js';
import {reportSites as reports,reportUrl} from './report-sites.js';

const tools=reports.flatMap(report=>browserTools.map(tool=>({
 id:report.id+'-'+tool.name,toolName:tool.name,name:tool.name,description:tool.name==='workbench_browser_action'?'滚动已核实的报表入口。':tool.description,
 connectorId:report.id,type:'connector',inputSchema:tool.inputSchema,outputSchema:tool.outputSchema,
 revision:1,version:1,blockers:[],readOnly:true
})));
const token=/^[a-zA-Z0-9_:-]{1,200}$/;

// This projection runs both in-page and on the server. Never expose whole
// pages, form fields or unknown columns to the planner, even on a known site.
function reportTables(raw){
 const dimension=/^(?:(?:天猫)?(?:产品|宝贝|商品)(?:ID|编号|名称|标题|名|款式)?|类目(?:名称)?|品类|品牌(?:名称)?|店铺(?:名称|名)?|款式|规格|型号|渠道|关键词|搜索词|宝贝标题|价格带|价格区间|上架时间|统计窗口|统计周期|时间窗口|榜单(?:名称|类型)?|来源榜单|(?:快照|统计|榜单|采集|数据)?日期|上架天数)$/i;
 const metric=/^(?:近?\d{1,3}[天日]|本月|上月|本周|上周|当前|本期|上期|昨日|今日|累计|日均)?(?:成交量|销量|交易总量|交易量|交易金额|交易额|交易指数|交易增长率|交易增速|成交增速|销量增速|增速|销售量|销售额|销售金额|成交件数|成交金额|成交额|支付金额|支付件数|支付订单数|支付买家数|支付人数|支付转化率|转化率|点击率|访客数|浏览量|曝光量|点击量|搜索量|搜索人数|搜索指数|搜索热度|加购人数|加购件数|收藏人数|客单价|单价|价格|售价|成交价|零售价|订单数|退款率|退货率|毛利率|增长率|环比|同比|(?:市场|类目|行业|榜单|营销榜?|搜索榜?|销量榜?|热销新品榜?)?排名|名次|UV|PV|GMV)$/i;
 const output=[];
 let size=0;
 for(const table of raw.slice(0,20)){
  if(!Array.isArray(table)||!Array.isArray(table[0]))continue;
  const columns=[];
  for(const [i,label] of table[0].entries()){
   if(typeof label!=='string'||label.length>32)continue;
   const header=label.replace(/\s+/g,'');
   const name=header.replace(/[（(](?:元|件|天|人|次|%)[）)]$/,'');
   if(dimension.test(name)||metric.test(name))columns.push({i,header,numeric:metric.test(name),item:/(?:ID|编号)$/i.test(name)});
   if(columns.length>=12)break;
  }
  if(columns.length<2||!columns.some(c=>c.numeric))continue;
  const rows=[columns.map(c=>c.header)];
  for(const row of table.slice(1,61)){
   if(!Array.isArray(row)||row.length!==table[0].length)continue;
   const cells=columns.map(({i,numeric,item,header})=>{
    if(typeof row[i]!=='string')return '';
    const value=row[i].replace(/\s+/g,' ').trim();
    if(!value||value.length>120||/(?:^|\D)1[3-9](?:[ -]?\d){9}(?:\D|$)/.test(value))return '';
    if(item)return /^\d{1,22}$/.test(value)?value:'';
    if(/^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?(?:\s*(?:至|~|-|—)\s*\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)?$/.test(value)&&/日期|窗口|周期|上架时间/.test(header))return value;
    if(numeric)return !/\d{9,}/.test(value)&&/^[\d,.¥￥$%％+−\- 万千亿元人件次↑↓]+$/.test(value)&&/\d/.test(value)?value:'';
    return /(?:[<>@:=：]|https?|www\.|[\d -]{9,}|密码|昵称|地址|账号|电话|微信|收件|订单|令牌|验证码|cookie|password|token|bearer|secret|authoriza)/i.test(value)?'':value;
   });
   if(!cells.some((v,i)=>v&&columns[i].numeric))continue;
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

// Only compiled-in landing routes may be read. No user, model,
// session or observed page values are interpolated into this script.
async function readReport(entry,project,canonical){
 const visible=node=>node.getClientRects().length&&!node.closest('[hidden],[aria-hidden="true"]')&&
  (node.checkVisibility?node.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(node).visibility!=='hidden');
 function text(cell){
  const tree=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
  let value='';
  while(tree.nextNode()&&value.length<121){
   const parent=tree.currentNode.parentElement;
   if(parent&&visible(parent)&&!parent.closest('script,style,button,[data-username],[data-nickname]'))value+=tree.currentNode.data;
  }
  return value.slice(0,121);
 }
 for(let pass=0;pass<10;pass++){
  const url=canonical(entry,location.href);
  if(!url)return {changed:true};
  const raw=[];
  for(const table of document.querySelectorAll('table,[role=table],[role=grid]')){
   if(!visible(table))continue;
   const rows=[];
   for(const row of table.querySelectorAll('tr,[role=row]')){
    if(!visible(row)||row.closest('table,[role=table],[role=grid]')!==table)continue;
    const fields=row.querySelectorAll('td,th,[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]');
    if(!fields.length||fields.length>60)continue;
    const values=[];
    for(const cell of fields){
     if(cell.colSpan>1||cell.rowSpan>1||cell.closest('tr,[role=row]')!==row){values.length=0;break;}
     const safe=visible(cell)&&!cell.querySelector('input,select,textarea,form,[contenteditable],table,[role=table],[role=grid]');
     values.push(safe?text(cell):'');
    }
    if(values.length)rows.push(values);
    if(rows.length>=61)break;
   }
   if(rows.length)raw.push(rows);
   if(raw.length===20)break;
  }
  const tables=project(raw);
  if(tables.length||pass===9)return {tables,url};
  await new Promise(resolve=>setTimeout(resolve,350));
 }
}

export function createAgentReports({openSession,enabled,revision=()=>1,loginRequired=()=>false}){
 let session,busy=false;
 function current(site){
  if(!enabled(site))return null;
  const value=revision(site);
  return Number.isSafeInteger(value)&&value>0?value:null;
 }
 function sites(){
  return reports.flatMap(({site,...r})=>{
   const version=current(site);
   return version?[{...r,executorId:r.id,ready:true,loginRequired:loginRequired(site),scope:'website.read',revision:version,executorRevision:version,blockers:[]}]:[];
  });
 }
 const owns=id=>tools.some(t=>t.id===id);
 function definitions(){
  const allowed=new Map(sites().map(r=>[r.id,r.revision]));
  return structuredClone(tools.filter(t=>allowed.has(t.connectorId)).map(t=>({...t,revision:allowed.get(t.connectorId)})));
 }
 async function close(){
  const driver=session?.driver;
  session=null;
  if(driver)await driver.close();
 }
 async function invoke(toolId,input,options={}){
  const tool=tools.find(t=>t.id===toolId);
  if(!tool)throw Error('报表浏览器工具无效。');
  const report=reports.find(r=>r.id===tool.connectorId);
  const args=validateToolArguments(input,tool.inputSchema);
  if(!token.test(args.sessionId)||busy)throw Error('报表浏览器任务标识无效或正在读取。');
  const snapshot=tool.toolName==='workbench_browser_snapshot',release=tool.toolName==='workbench_browser_release';
  if(snapshot){
   if(session||args.reviewMode||args.entryUrl!==report.endpoint)throw Error('仅支持指定的报表入口。');
  }else if(session?.id!==args.sessionId||session.report!==report)throw Error('报表浏览器会话不匹配。');
  else if(!release&&(session.snapshotId!==args.snapshotId||!token.test(args.commandId)||
    session.commands.has(args.commandId)||session.commands.size>=12||args.action!=='scroll'||args.ref!==undefined||
    !['up','down'].includes(args.value)))throw Error('只允许按最新报表快照滚动页面。');
  const output=value=>({status:'succeeded',structuredContent:validateToolOutput(value,tool.outputSchema)});
  busy=true;
  try{
   // Always release an existing matching session, even if access was revoked.
   if(release){await close();return output({released:true});}
   const version=current(report.site);
   if(!version||options.revision!==undefined&&options.revision!==version||session&&session.version!==version)throw Error();
   if(snapshot){
    session={id:args.sessionId,report,version,driver:await openSession(report.site),commands:new Set()};
    if(current(report.site)!==version)throw Error();
    await session.driver.open(report.endpoint);
   }
   const {driver}=session;
   let blocked='',tables=[],url=report.endpoint;
   // A guest may only reach an interactive handoff. The operator must save
   // this workspace's login before a dashboard can be read or sent to a model.
   if(!await driver.blocked()&&!loginRequired(report.site)){
    if(!snapshot){
     session.commands.add(args.commandId);
     await driver.scroll(args.value);
    }
    const page=await driver.evaluate('('+readReport+')('+JSON.stringify(report.endpoint)+','+reportTables+','+reportUrl+')');
    if(!await driver.blocked()){
     if(page?.url!==undefined)url=reportUrl(report.endpoint,page.url);
     if(!url||page?.changed||loginRequired(report.site))throw Error();
     if(page?.tables)tables=reportTables(page.tables);
     if(!tables.length)blocked='未找到可核对的可见报表。请检查当前账号、入口或补充报表。';
    }
   }
   if(current(report.site)!==version)throw Error();
   if(!blocked&&!tables.length){
    blocked=report.name+' 需要登录或验证，请接管浏览器后继续。';
    await driver.handoff(blocked);
   }
   const text=tables.map(rows=>rows.map(row=>row.join('\t')).join('\n')).join('\n\n');
   session.snapshotId=randomUUID();
   const result=output({sessionId:args.sessionId,snapshotId:session.snapshotId,observedAt:new Date().toISOString(),
    url,title:report.name+' · 可见报表',blocked,text,tables,controls:[]});
   if(blocked)await close();
   return result;
  }catch(error){
   // Some login redirects interrupt the initial navigation before the snapshot.
   let reason=report.name+' 入口或会话不可用，请检查当前空间的浏览器登录状态和报表页面。';
   if(error?.code==='BROWSER_BUSY')reason=report.name+' 浏览器正在使用中，请完成当前操作后重试。';
   else if(!release&&session&&session.version===current(report.site)){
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
