import {createHash,randomUUID} from 'node:crypto';
import {tmallProductUrl,tmallSearchUrl,cleanReview} from '../workforce/consumer-evidence.js';
import {browserTools} from './protocol.js';
import {validateToolArguments,validateToolOutput} from '../connectors-mcp.js';

// The operator authorizes query controls, not a fixed sequence of page actions.
// One browser worker belongs to one workspace/account and runs one task at a time.
export function createBrowserWorker({context,policy,clock=Date.now,ttlMs=15*60*1000}){
 if(!policy?.entryUrl||!Array.isArray(policy.allowedOrigins)||!policy.allowedOrigins.length)throw Error('需要浏览器入口与允许访问的 origins');
 const origins=new Set(policy.allowedOrigins.map(raw=>{
  const url=new URL(raw);
  if(url.origin!==raw||url.username||url.password||!['https:','http:'].includes(url.protocol))throw Error('浏览器 origin 配置无效');
  return raw;
 }));
 const resources=new Set((policy.resourceOrigins||[]).map(raw=>{
  const url=new URL(raw);
  if(url.origin!==raw||url.protocol!=='https:')throw Error('浏览器资源 origin 配置无效');
  return raw;
 }));
 const controls=policy.controls||[];
 if(!Array.isArray(controls)||controls.length>60||controls.some(row=>typeof row.selector!=='string'||!row.selector.trim()||row.selector.length>500||
  !Array.isArray(row.actions)||!row.actions.length||row.actions.some(a=>!['click','fill','select'].includes(a))))throw Error('浏览器查询控件配置无效');
 const reviewSelectors={
  row:'[data-review-item], .rate-grid tr, .rate-list .rate-item, [class*="Comment--"], [class*="commentItem--"], [class*="reviewItem--"]',
  content:'[data-review-content], .tm-rate-fulltxt, .rate-content, [class*="content--"], [class*="commentContent--"], [class*="reviewContent--"]',
  sku:'[data-review-sku], .rate-sku, [class*="sku--"], [class*="skuInfo--"]',
  date:'[data-review-date], .tm-rate-date, time, [class*="date--"]',
  ...policy.reviewSelectors};
 if(Object.values(reviewSelectors).some(s=>typeof s!=='string'||!s.trim()||s.length>500))throw Error('评论选择器配置无效');
 const allowed=value=>{const url=new URL(value);return !url.username&&!url.password&&origins.has(url.origin);};
 if(!allowed(policy.entryUrl))throw Error('浏览器入口不在允许访问的 origins 内');
 let session=null,tail=Promise.resolve();
 const init=context.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  const resource=!url.username&&!url.password&&!request.isNavigationRequest()&&
    ['script','stylesheet','font','image','fetch','xhr'].includes(request.resourceType())&&
    ['GET','HEAD'].includes(request.method())&&resources.has(url.origin);
  return allowed(url.href)||resource?route.continue():route.abort();
 });
 function checkReviewPage(page){
  const url=new URL(page.url());
  if(session.search&&(url.origin!=='https://list.tmall.com'||url.pathname!=='/search_product.htm'||
      url.searchParams.getAll('q').length!==1||tmallSearchUrl(url.searchParams.get('q'))!==session.search))
   throw Error('搜索页与指定天猫关键词不一致，请在执行浏览器检查登录或提供商品链接');
  if(session.product&&tmallProductUrl(page.url())!==session.product)throw Error('天猫已离开指定商品，请在执行浏览器检查登录和商品链接');
 }
 async function expire(){
  if(session&&clock()-session.touched>ttlMs){await session.page.close();session=null;}
 }
 async function snapshot(){
  const page=session.page;
  if(!allowed(page.url()))throw Error('浏览器已离开授权站点，请重新打开入口');
  checkReviewPage(page);
  // Fresh refs point at the same DOM nodes. A re-render detaches the old handles.
  for(const row of session.refs.values())await row.handle.dispose().catch(()=>{});
  session.refs=new Map();
  const available=[];
  for(const item of session.search?[]:controls){
   for(const handle of await page.locator(item.selector).elementHandles()){
    if(available.length>=60){await handle.dispose();continue;}
    const info=await handle.evaluate(el=>{
     const visible=!!(el.getClientRects().length)&&getComputedStyle(el).visibility!=='hidden';
     const type=(el.getAttribute('type')||'').toLowerCase();
     const sensitive=/password|credit-card|cc-number|one-time-code/.test(type+' '+(el.getAttribute('autocomplete')||''));
     return {visible,sensitive,disabled:el.matches(':disabled,[aria-disabled="true"]'),
      label:(el.getAttribute('aria-label')||el.getAttribute('placeholder')||el.innerText||el.getAttribute('name')||el.tagName).trim().slice(0,120)};
    });
    if(!info.visible||info.disabled||info.sensitive){await handle.dispose();continue;}
    if(session.product&&(!item.actions.includes('click')||!/评论|评价|追评|下一页|查看更多|展开更多/.test(info.label)||/发表|发布|写评价|删除|提交|回复|修改|去评价|有用|点赞/.test(info.label))){
     await handle.dispose();continue;
    }
    const ref='r'+available.length;
    const actions=session.product?['click']:item.actions;
    session.refs.set(ref,{handle,actions});
    available.push({ref,label:session.product?cleanReview(info.label,60):info.label,actions});
   }
  }
  const content=await page.evaluate(selectors=>{
   const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
   const text=(document.body?.innerText||'').slice(0,7000);
   const tables=selectors?[]:[...document.querySelectorAll('table')].filter(visible).slice(0,3).map(table=>[...table.rows].slice(0,30).map(row=>[...row.cells].slice(0,12).map(cell=>cell.innerText.trim().slice(0,120))));
   const login=[...document.querySelectorAll('input[type=password]')].some(visible);
   if(selectors?.search){
    const results=[];
    for(const el of document.querySelectorAll('a[href*="detail.tmall.com/item.htm"]')){
     if(!visible(el))continue;
     const title=(el.innerText.trim()||el.getAttribute('title')||el.querySelector('img')?.getAttribute('alt')||'').trim();
     if(!title)continue;
     results.push([title.slice(0,140),el.href]);
     if(results.length===80)break;
    }
    tables.push(results);
   }else if(selectors){
    const cell=(row,selector)=>[...row.querySelectorAll(selector)].filter(visible).map(node=>node.innerText.trim()).find(Boolean)||'';
    const rows=[...document.querySelectorAll(selectors.row)].filter(visible)
      .map(row=>[cell(row,selectors.content),cell(row,selectors.sku),cell(row,selectors.date)])
      .filter(cells=>cells[0]).slice(0,29);
    if(rows.length)tables.push([['评价内容','SKU','日期'],...rows]);
   }
   const verify=/请完成.{0,8}验证|访问.{0,6}(?:受限|限制)|仅限中国大陆|Access denied|403 Forbidden/i.test(text);
   if(selectors)return {text:'',tables,blocked:login||/请先登录|登录后.{0,8}(?:评论|评价)|扫码登录/.test(text)?'请在执行节点浏览器中完成登录':verify?'页面存在验证或访问限制，请在执行节点处理':''};
   return {text,tables,blocked:login?'请在执行节点浏览器中完成登录':/请完成.{0,8}验证|访问.{0,6}(?:受限|限制)|仅限中国大陆|Access denied|403 Forbidden/i.test(text)?'页面存在验证或访问限制，请在执行节点处理':''};
  },session.product?reviewSelectors:session.search?{search:true}:null);
  checkReviewPage(page);
  if(session.search){
   const seen=new Set(),rows=[];
   for(const [title,link] of content.tables[0]||[]){
    const url=tmallProductUrl(link);
    if(!url||seen.has(url))continue;
    seen.add(url);rows.push([cleanReview(title,96),url]);
    if(rows.length===20)break;
   }
   content.tables=!content.blocked&&rows.length?[[['商品标题','天猫链接'],...rows]]:[];
   content.text=content.tables.length?'天猫搜索结果中的可见商品链接。':'当前没有可核对的商品链接。';
  }
  if(session.product){
   if(tmallProductUrl(page.url())!==session.product)throw Error('读取时商品发生变化，请重试');
   if(content.blocked)content.tables=[];
   const table=content.tables[0]||[];
   for(const cells of table)for(const [i,cell] of cells.entries())cells[i]=cleanReview(cell,[120,72,36][i]);
   while(JSON.stringify(table).length>4900)table.pop();
   content.text=table.length?'商品评价区可见 '+(table.length-1)+' 条记录。':'尚未读到可见评论，请查找评价入口或向下滚动。';
  }
  // The connector has a 30k reviewable-result limit; visible text remains the canonical evidence.
  while(JSON.stringify(content.tables).length>5000)content.tables.pop();
  const url=new URL(page.url());url.search='';url.hash='';
  session.snapshot={sessionId:session.id,snapshotId:randomUUID(),url:session.product||session.search||url.href,title:session.product?'天猫商品评价':session.search?'天猫商品搜索':(await page.title()).slice(0,160),
   ...content,controls:available,observedAt:new Date(clock()).toISOString()};
  session.touched=clock();
  return session.snapshot;
 }
 async function call(name,args){
  await init;await expire();
  const tool=browserTools.find(row=>row.name===name);
  if(!tool)throw Error('未知浏览器工具');
  validateToolArguments(args,tool.inputSchema);
  if(name==='workbench_browser_release'){
   if(session?.id===args.sessionId){await session.page.close();session=null;return {released:true};}
   return {released:false};
  }
  if(session&&session.id!==args.sessionId)throw Error('浏览器正在执行其他任务，请稍后重试');
  if(name==='workbench_browser_snapshot'){
   const entry=args.entryUrl||policy.entryUrl;
   if(!allowed(entry))throw Error('任务入口不在浏览器授权站点内');
   const product=args.reviewMode==='tmall'?tmallProductUrl(entry):null;
   const search=args.reviewMode==='tmall_search'?tmallSearchUrl(new URL(entry).searchParams.get('q')):null;
   if(args.reviewMode==='tmall_search'&&(!search||entry!==search))throw Error('搜索仅允许指定天猫入口和商品关键词');
   if(args.reviewMode==='tmall'&&!product)throw Error('评论采集需要天猫商品详情链接和商品编号');
   if(session&&(session.product!==product||session.search!==search))throw Error('不可在同一会话切换商品或采集范围');
   if(!session){
    const page=await context.newPage();page.setDefaultTimeout(7000);
    session={id:args.sessionId,product,search,page,refs:new Map(),commands:new Map(),touched:clock()};
    try{await page.goto(product||entry,{waitUntil:'domcontentloaded',timeout:15000});
     if(product||search)await page.waitForLoadState('networkidle',{timeout:2400}).catch(()=>{});}
    catch(error){await page.close();session=null;throw error;}
   }
   return snapshot();
  }
  if(!session)throw Error('浏览器会话已过期，请重新读取页面');
  const key=createHash('sha256').update(JSON.stringify(args)).digest('hex');
  const cached=session.commands.get(args.commandId);
  if(cached){if(cached.key!==key)throw Error('同一命令编号不能用于不同动作');if(cached.error)throw Error(cached.error);return cached.result;}
  if(session.snapshot?.snapshotId!==args.snapshotId)throw Error('页面快照已过期，请重新观察');
  if(session.commands.size>=100)throw Error('浏览器会话达到命令上限');
  if(session.snapshot.blocked)throw Error(session.snapshot.blocked);
  if(!allowed(session.page.url()))throw Error('浏览器已离开授权站点');
  checkReviewPage(session.page);
  const control=session.refs.get(args.ref);
  if(args.action!=='scroll'&&(!control||!control.actions.includes(args.action)))throw Error('动作不属于授权的查询控件');
  if(args.action==='scroll'&&!['up','down'].includes(args.value))throw Error('翻页方向无效');
  if(['fill','select'].includes(args.action)&&typeof args.value!=='string')throw Error('查询值无效');
  const record={key,error:'上次动作结果未知，请重新观察页面'};
  session.commands.set(args.commandId,record);
  try{
   if(args.action==='scroll')await session.page.mouse.wheel(0,args.value==='down'?600:-600);
   else if(args.action==='click')await control.handle.click();
   else if(args.action==='fill')await control.handle.fill(args.value);
   else await control.handle.selectOption(args.value);
   // UI network settle is bounded. Loading pages remain visible and may be observed again.
   await session.page.waitForLoadState('networkidle',{timeout:2500}).catch(()=>{});
   const result=await snapshot();
   validateToolOutput(result,tool.outputSchema);
   record.result=result;delete record.error;
   return result;
  }catch(error){record.error=String(error.message).slice(0,200);throw error;}
 }
 return {async call(name,args){const next=tail.then(()=>call(name,args));tail=next.catch(()=>{});return next;},
  async release(id){await tail;if(session?.id===id){await session.page.close();session=null;}},
  async close(){await tail;if(session)await session.page.close();session=null;await context.unrouteAll().catch(()=>{});}};
}
