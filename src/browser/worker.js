import {createHash,randomUUID} from 'node:crypto';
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
 const controls=policy.controls||[];
 if(!Array.isArray(controls)||controls.length>60||controls.some(row=>typeof row.selector!=='string'||!row.selector.trim()||row.selector.length>500||
  !Array.isArray(row.actions)||!row.actions.length||row.actions.some(a=>!['click','fill','select'].includes(a))))throw Error('浏览器查询控件配置无效');
 const allowed=value=>{const url=new URL(value);return !url.username&&!url.password&&origins.has(url.origin);};
 if(!allowed(policy.entryUrl))throw Error('浏览器入口不在允许访问的 origins 内');
 let session=null,tail=Promise.resolve();
 const init=context.route('**/*',route=>allowed(route.request().url())?route.continue():route.abort());
 async function expire(){
  if(session&&clock()-session.touched>ttlMs){await session.page.close();session=null;}
 }
 async function snapshot(){
  const page=session.page;
  if(!allowed(page.url()))throw Error('浏览器已离开授权站点，请重新打开入口');
  // Fresh refs point at the same DOM nodes. A re-render detaches the old handles.
  for(const row of session.refs.values())await row.handle.dispose().catch(()=>{});
  session.refs=new Map();
  const available=[];
  for(const item of controls){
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
    const ref='r'+available.length;
    session.refs.set(ref,{handle,actions:item.actions});
    available.push({ref,label:info.label,actions:item.actions});
   }
  }
  const content=await page.evaluate(()=>{
   const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
   const text=(document.body?.innerText||'').slice(0,7000);
   const tables=[...document.querySelectorAll('table')].filter(visible).slice(0,3).map(table=>[...table.rows].slice(0,30).map(row=>[...row.cells].slice(0,12).map(cell=>cell.innerText.trim().slice(0,120))));
   const login=[...document.querySelectorAll('input[type=password]')].some(visible);
   return {text,tables,blocked:login?'请在执行节点浏览器中完成登录':/请完成.{0,8}验证|访问.{0,6}(?:受限|限制)|仅限中国大陆|Access denied|403 Forbidden/i.test(text)?'页面存在验证或访问限制，请在执行节点处理':''};
  });
  // The connector has a 30k reviewable-result limit; visible text remains the canonical evidence.
  while(JSON.stringify(content.tables).length>5000)content.tables.pop();
  const url=new URL(page.url());url.search='';url.hash='';
  session.snapshot={sessionId:session.id,snapshotId:randomUUID(),url:url.href,title:(await page.title()).slice(0,160),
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
   if(!session){
    const page=await context.newPage();page.setDefaultTimeout(7000);
    session={id:args.sessionId,page,refs:new Map(),commands:new Map(),touched:clock()};
    try{await page.goto(entry,{waitUntil:'domcontentloaded',timeout:15000});}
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
