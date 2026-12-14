import {randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import {validateExternal,externalInputFields,externalDefinitions,publicExternal} from './workforce/external.js';
import {invokeExternal} from './workforce/external-transport.js';
import {validateOutput} from './agents/registry.js';
import {connectMcp,normalizeMcpTool,validateToolArguments,validateToolOutput} from './connectors-mcp.js';
import {tmallProductUrl,tmallSearchUrl} from './workforce/consumer-evidence.js';
import {saveBrowserConnection} from './browser-connection.js';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const now=()=>new Date().toISOString();
const text=(value,label,max)=>{if(typeof value!=='string'||!value.trim()||value.length>max)fail(label+'格式无效');return value.trim();};
const inputSchema=fields=>({type:'object',properties:Object.fromEntries(fields.map(field=>[field,{description:'仅发送任务中已有的 '+field+' 资料'}])),additionalProperties:false});
const currentTest=c=>!c.connectorTestAttempt&&c.lastTest?.status==='succeeded'&&c.lastTest.revision===c.revision;
const browserToolNames=['workbench_browser_snapshot','workbench_browser_action','workbench_browser_release'];
function endpoint(value){let url;try{url=new URL(value);}catch{fail('请填写完整的 HTTPS 接口地址');}if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||isIP(url.hostname)||!url.hostname.includes('.')||url.href.length>2048)fail('接口须为 HTTPS 域名，不允许凭证、查询参数、片段或 IP 地址');return url.href;}
function secret(value,prefix){const env=String(value||'');if(env&&!new RegExp('^'+prefix+'[A-Z0-9_]{1,60}$').test(env))fail('请填写 '+prefix+' 开头的服务器变量名，不要填写密钥值');return env;}
function validateBase(input){
 const timeoutMs=Number(input.timeoutMs??20000);
 if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000)fail('超时范围为 1000–120000 毫秒');
 if(typeof input.enabled!=='boolean')fail('请选择是否启用连接器');
 return {name:text(input.name,'连接器名称',80),description:String(input.description||'').trim().slice(0,1000),endpoint:endpoint(input.endpoint),timeoutMs,enabled:input.enabled};
}

/** Legacy adapters retain their original data as the single source of truth. */
export function createConnectorManager({getData,transaction,integrations,externalCall=invokeExternal,request}={}){
 const locate=(data,id)=>id==='search'&&data.searchConfig?{config:data.searchConfig,origin:'search'}:(data.externalSkills||[]).find(c=>c.id===id)?{config:data.externalSkills.find(c=>c.id===id),origin:'external'}:(data.connectors||[]).find(c=>c.id===id)?{config:data.connectors.find(c=>c.id===id),origin:'connector'}:null;
 const requireConfig=(data,id)=>locate(data,id)||fail('当前工作空间内没有此连接器',404);
 const checked=(data,id,revision)=>{const found=requireConfig(data,id);if(found.config.revision!==revision)fail('连接器配置已变化，请重新打开后操作',409);return found;};
 const credentials=c=>!c.secretEnv||!!process.env[c.secretEnv];
 function row(config,origin){
  if(config.provider==='browser'){
   if(config.scope==='website.read'){
    const executor=(getData().connectors||[]).find(c=>c.id===config.executorId&&c.provider==='mcp');
    const node=executor?row(executor,'connector'):null,issues=[];
    if(!config.enabled)issues.push('网站连接已停用');
    if(!node)issues.push('请关联执行浏览器');
    else if(!node.ready||!browserToolNames.every(name=>node.tools.some(t=>t.name===name&&t.enabled&&t.readOnly&&!t.blockedReason)))issues.push('执行浏览器尚未就绪，请启用并测试页面观察、操作和释放工具');
    if(!currentTest(config)||config.lastTest?.executorRevision!==node?.revision)issues.push('请打开并检测当前网站，确认登录与访问状态');
    return {...structuredClone(config),origin:'browser',transport:'browser',readOnly:true,tools:[],
     executorName:node?.name||'',executorRevision:node?.revision,ready:issues.length===0,blockers:issues,
     status:!config.enabled?'disabled':!node?'needs_browser':issues.length?'needs_test':'ready'};
   }
   return {...structuredClone(config),origin:'browser',transport:'browser',ready:false,readOnly:true,tools:[],blockers:[],
    status:config.enabled?'configured':'disabled',description:'在已配对的浏览器中预览 CDP 人群'};
  }
  const c=structuredClone(config),id=origin==='search'?'search':c.id,transport=c.provider==='mcp'?'mcp':'http';
  const issues=[];
  if(!c.enabled)issues.push('连接器已停用');
  if(!credentials(c))issues.push('服务器尚未配置所选密钥环境变量');
  if(!currentTest(c))issues.push(c.lastTest?.status==='failed'?'最近一次测试未通过':'当前配置需要测试');
  let tools;
  if(origin==='search')tools=[{id:'web.search',name:c.provider==='mcp'?c.toolName:'web_search',description:'搜索公开网页，返回来源链接与摘要。',inputSchema:{type:'object',properties:{query:{type:'string',maxLength:600},site:{type:'string',enum:['','1688.com']}},required:['query'],additionalProperties:false},enabled:c.enabled,readOnly:c.provider!=='mcp'||c.connectorTool?.readOnly===true,blockedReason:c.provider==='mcp'&&c.connectorTool?.readOnly!==true?'需要通过工具发现确认只读声明':''}];
  else if(origin==='external')tools=[{id:c.id,name:'invoke',description:c.description,inputSchema:inputSchema(c.inputFields),enabled:c.enabled,readOnly:c.readOnly===true,blockedReason:c.readOnly===true?'':'尚未确认接口只读'}];
  else tools=c.tools||[];
  if(!tools.some(t=>t.enabled&&t.readOnly&&!t.blockedReason))issues.push('尚未启用可安全调度的只读工具');
  return {...c,id,origin,transport,name:c.name||(origin==='search'?'网页搜索':'连接器'),description:c.description||'搜索公开网页并返回可核验的来源',timeoutMs:c.timeoutMs||20000,readOnly:origin==='external'?c.readOnly:true,tools,credentialConfigured:credentials(c),ready:issues.length===0,blockers:issues,status:!c.enabled?'disabled':!credentials(c)?'needs_secret':c.lastTest?.status==='failed'?'failed':!currentTest(c)?'needs_test':issues.length?'needs_tools':'ready'};
 }
 const view=()=>{
  const data=getData(),connectors=[];
  if(data.searchConfig)connectors.push(row(data.searchConfig,'search'));
  connectors.push(...(data.externalSkills||[]).map(c=>row(c,'external')),...(data.connectors||[]).map(c=>row(c,'connector')));
  return {connectors,inputFields:[...externalInputFields]};
 };
 const get=id=>{const found=requireConfig(getData(),id);return row(found.config,found.origin);};
 async function save(id,input){
  return transaction(data=>{
   const old=id?requireConfig(data,id):null;
   if(old&&old.config.revision!==input.revision)fail('连接器配置已变化，请重新打开后操作',409);
   if(old?.origin==='search'){
    if(!['tavily','mcp'].includes(input.provider))fail('原网页搜索连接仅支持 Tavily 或 MCP 搜索');
    if(input.readOnly!==true&&input.readOnlyConfirmed!==true)fail('请确认搜索接口只读');
    const base=validateBase({...input,endpoint:input.provider==='tavily'?'https://api.tavily.com/search':input.endpoint});
    data.searchConfig={...base,provider:input.provider,secretEnv:secret(input.secretEnv,'SEARCH_SECRET_'),toolName:input.provider==='mcp'?text(input.toolName,'搜索工具名称',100):'',queryField:input.queryField==='q'?'q':'query',readOnlyConfirmed:true,revision:old.config.revision+1,lastTest:null};
    return row(data.searchConfig,'search');
   }
   const provider=input.provider||input.transport;
   if(provider==='browser'||old?.config.provider==='browser'){
    if(old&&(old.config.provider!=='browser'||provider!=='browser'))fail('已有连接器不能改变接入方式，请新建连接器');
    return row(saveBrowserConnection(data,input,old?.config),'browser');
   }
   if(old?.origin==='external'&&provider==='mcp'||old?.origin==='connector'&&provider!=='mcp')fail('已有连接器不能改变接入协议，请新建连接器');
   if(['http','dify'].includes(provider)){
    const next=validateExternal({...input,provider,description:input.description||input.name},old?.config);
    endpoint(next.endpoint);
    next.id=old?.config.id||'external_'+randomUUID().replaceAll('-','');
    data.externalSkills??=[];
    if(!old&&data.externalSkills.length>=100)fail('当前工作空间最多创建 100 个 HTTP 连接器');
    if(old)data.externalSkills[data.externalSkills.findIndex(c=>c.id===id)]=next;else data.externalSkills.push(next);
    return row(next,'external');
   }
   if(provider!=='mcp')fail('请选择 MCP 或 HTTP API 接入');
   const base=validateBase(input),next={...base,id:old?.config.id||'connector_'+randomUUID().replaceAll('-',''),provider:'mcp',secretEnv:secret(input.secretEnv,'CONNECTOR_SECRET_'),revision:(old?.config.revision||0)+1,lastTest:null,tools:structuredClone(old?.config.tools||[])};
   data.connectors??=[];
   if(!old&&data.connectors.length>=100)fail('当前工作空间最多创建 100 个 MCP 连接器');
   if(old)data.connectors[data.connectors.findIndex(c=>c.id===id)]=next;else data.connectors.push(next);
   return row(next,'connector');
  });
 }
 async function updateTools(id,{revision,tools}){
  return transaction(data=>{
   const {config:c,origin}=checked(data,id,revision);
   if(c.provider==='browser')fail(c.scope==='website.read'?'浏览器连接通过浏览器执行智能体调用，无需逐项配置工具':'浏览器连接通过内置的人群预览技能调用');
   if(origin!=='connector')fail('内置兼容连接只有一个工具，请在配置中启用或停用');
   if(!Array.isArray(tools)||tools.some(t=>typeof t?.name!=='string'||typeof t.enabled!=='boolean')||new Set(tools.map(t=>t.name)).size!==tools.length)fail('工具选择格式无效');
   if(tools.some(t=>!c.tools.some(x=>x.name===t.name)))fail('工具列表已变化，请重新测试连接');
   for(const change of tools){const tool=c.tools.find(t=>t.name===change.name);if(change.enabled&&(!tool.readOnly||tool.blockedReason))fail('不能启用未明确声明只读或有写入行为的工具');}
   for(const tool of c.tools){const change=tools.find(t=>t.name===tool.name);if(change)tool.enabled=change.enabled;}
   c.revision++;c.lastTest=null;return row(c,origin);
  });
 }
 async function discovered(config,id){const client=await connectMcp(config,{request});const list=await client.listTools();return {client,tools:list.map(tool=>normalizeMcpTool(tool,id,config.tools?.find(t=>t.name===tool.name)))};}
 function noCredentials(config,value){const key=config.secretEnv&&process.env[config.secretEnv];if(key&&JSON.stringify(value).includes(key))fail('返回内容包含敏感凭证，已拒绝使用');}
 async function test(id,{revision,input,query}={}){
  const start=checked(getData(),id,revision),config=structuredClone(start.config),origin=start.origin;
  if(config.provider==='browser'&&config.scope==='website.read')return testWebsite(config,query);
  if(config.provider==='browser')fail('请在圈选任务中使用已配对的浏览器验证实际页面');
  const attempt=randomUUID();
  await transaction(data=>{const {config:c}=checked(data,id,revision);c.connectorTestAttempt=attempt;c.lastTest={status:'running',revision,at:now(),attempt};});
  try{
   let tools,connectorTool;
   if(origin==='connector'){
    ({tools}=await discovered(config,id));noCredentials(config,tools);
   }else if(origin==='external'){
    if(input!==undefined&&(!input||typeof input!=='object'||Array.isArray(input)||JSON.stringify(input).length>64000))fail('测试输入需为不超过 64KB 的 JSON 对象');
    const result=validateOutput(await externalCall({...config,enabled:true},input||{goal:'验证连接器结构化输出协议，不执行任何业务操作'}));
    noCredentials(config,result);
    if(!result||!['succeeded','needs_input'].includes(result.status)||typeof result.summary!=='string')fail('HTTP 接口未返回有效的结构化结果');
    if(result.status!=='succeeded')fail('HTTP 协议返回需要补充输入，请填写完整测试资料后重试');
   }else{
    if(!integrations)fail('搜索适配器未连接');
    if(config.provider==='mcp'){
     const found=await discovered(config,id);connectorTool=found.tools.find(t=>t.name===config.toolName);
     if(!connectorTool?.readOnly)fail('搜索工具未明确声明只读，不能自动调度');
    }
    await integrations.testSearch({query:query||'连接测试',site:''},{attempt});
   }
   return await transaction(data=>{
    const {config:c}=checked(data,id,revision);
    // Search has its own legacy test record, so keep the attempt token separate.
    if(c.connectorTestAttempt!==attempt)fail('已有更新的测试，请查看最新结果',409);
    if(tools)c.tools=tools;if(connectorTool)c.connectorTool=connectorTool;
    delete c.connectorTestAttempt;
    c.lastTest={status:'succeeded',revision,at:now(),message:origin==='connector'?'连接成功，已读取工具定义；仅启用明确只读的工具':origin==='external'?'只读输出协议测试通过':'搜索连接测试通过'};
    return row(c,origin);
   });
  }catch(error){
   const message=error.code==='PREVIEW_ONLY'?'免安装预览不能测试外部连接，请运行完整后端后重试':error.status?error.message:origin==='connector'?'MCP 测试失败，请检查授权域名、密钥、协议与工具定义':origin==='external'?'HTTP 测试失败，请检查授权域名、密钥、输入资料和输出协议':'搜索测试失败，请检查授权域名、密钥和工具声明';
   await transaction(data=>{const found=locate(data,id);if(found?.config.revision===revision&&found.config.connectorTestAttempt===attempt){delete found.config.connectorTestAttempt;found.config.lastTest={status:'failed',revision,at:now(),message};}});
   fail(message,error.status||400);
  }
 }
 async function testWebsite(config,probe){
  const {id,revision}=config,node=view().connectors.find(c=>c.id===config.executorId&&c.transport==='mcp');
  if(!config.enabled)fail('请先启用网站连接');
  if(!node?.ready||!browserToolNames.every(name=>node.tools.some(t=>t.name===name&&t.enabled&&t.readOnly&&!t.blockedReason)))fail('请关联已启用并通过测试的执行浏览器');
  const snapshot=node.tools.find(t=>t.name===browserToolNames[0]),release=node.tools.find(t=>t.name===browserToolNames[2]);
  const attempt=randomUUID(),sessionId='website-test-'+attempt;
  await transaction(data=>{const {config:c}=checked(data,id,revision);c.connectorTestAttempt=attempt;c.lastTest={status:'running',revision,at:now(),attempt};});
  try{
   const origin=new URL(config.endpoint).origin;
   const mode=origin==='https://detail.tmall.com'?'tmall':origin==='https://list.tmall.com'?'tmall_search':null;
   if(mode&&!snapshot.inputSchema?.properties?.reviewMode?.enum?.includes(mode))fail('当前节点未提供天猫专项读取。请更新浏览器节点并重新测试 MCP 连接。');
   const term=typeof probe==='string'?probe.trim():'';
   const entryUrl=!mode||!term?config.endpoint:mode==='tmall'?tmallProductUrl(term):tmallSearchUrl(term);
   if(!entryUrl)fail(mode==='tmall'?'请输入含商品编号的天猫商品详情链接。':'请输入可公开搜索的商品关键词。');
   const reviewMode=mode&&term?mode:null;
   const result=await invoke(snapshot.id,{sessionId,entryUrl,...(reviewMode?{reviewMode}:{})},{revision:node.revision}),page=result?.structuredContent;
   if(result.status!=='succeeded'||page?.sessionId!==sessionId||typeof page.text!=='string'||typeof page.snapshotId!=='string')fail('执行浏览器未返回有效页面');
   if(page.blocked)fail('网站暂不可读取：'+String(page.blocked).slice(0,300));
   let observed;try{observed=new URL(page.url);}catch{fail('执行浏览器未返回有效页面地址');}
   if(observed.origin!==origin)fail('页面已跳转到其他网站，请先在执行浏览器中完成登录');
   if(reviewMode&&observed.href!==entryUrl)fail('检测页与本次指定的商品或关键词不一致。');
   let message='网站已打开并返回页面。查询范围以实际页面和已授权控件为准。';
   if(mode){
    const count=reviewMode?(page.tables||[]).filter(t=>t[0]?.[0]===(mode==='tmall'?'评价内容':'商品标题')).reduce((n,t)=>n+t.length-1,0):0;
    message=!reviewMode?'已连接天猫入口。尚未验证具体商品或搜索结果。':
     count?'已连接，检测页读到 '+count+(mode==='tmall'?' 条可见评价。':' 条商品链接。'):
      mode==='tmall'?'已打开指定商品，首屏尚未读到评论。执行时会尝试打开评价区。':'已打开天猫搜索页，尚未读到商品链接，请检查登录状态和页面。';
   }
   return await transaction(data=>{
    const {config:c}=checked(data,id,revision);
    const latest=checked(data,node.id,node.revision);
    if(c.connectorTestAttempt!==attempt||!row(latest.config,latest.origin).ready)fail('检测期间配置已变化，请重新检测',409);
    delete c.connectorTestAttempt;
    c.lastTest={status:'succeeded',revision,executorRevision:node.revision,at:now(),message};
    return row(c,'browser');
   });
  }catch(error){
   const message=error.status?error.message:'网站检测失败，请检查执行浏览器、网站访问权限和登录状态';
   await transaction(data=>{const found=locate(data,id);if(found?.config.revision===revision&&found.config.connectorTestAttempt===attempt){delete found.config.connectorTestAttempt;found.config.lastTest={status:'failed',revision,at:now(),message};}});
   fail(message,error.status||400);
  }finally{await invoke(release.id,{sessionId},{revision:node.revision}).catch(()=>{});}
 }
 const browserSites=()=>view().connectors.filter(c=>c.scope==='website.read');
 function definitions({includeUnavailable=false}={}){
  const sites=browserSites().filter(site=>site.ready);
  return view().connectors.flatMap(c=>c.tools.filter(t=>includeUnavailable||c.ready&&t.enabled&&t.readOnly&&!t.blockedReason).map(t=>({...(c.origin==='external'?externalDefinitions([publicExternal(c)])[0]:{}),id:t.id,name:t.name,description:t.description+(t.name==='workbench_browser_snapshot'?sites.filter(s=>s.executorId===c.id).map(s=>'\n已登记网站：'+s.name+'；用途：'+s.description+'；入口：'+s.endpoint+'。请使用 browser.investigate 调查。').join(''):''),type:'connector',connectorId:c.id,toolName:t.name,revision:c.revision,version:c.revision,inputSchema:t.inputSchema,outputSchema:t.outputSchema||'{status,summary,missing,artifacts,metrics}',requires:c.origin==='external'?c.inputFields:[],roleIds:[],readOnly:t.readOnly,sideEffect:'remote-declared-read-only',inputPolicy:'仅发送工具输入结构允许的任务资料；不会自动写入外部系统',sample:c.origin==='search'?{query:'公开资料检索'}:{},blockers:[...c.blockers,...(t.blockedReason?[t.blockedReason]:[]),...(!t.enabled?['工具已停用']:[])]})));
 }
 async function invoke(toolId,input,{revision}={}){
  const def=definitions({includeUnavailable:true}).find(d=>d.id===toolId);
  if(!def)fail('当前工作空间内没有此工具',404);
  if(def.blockers.length)fail(def.blockers.join('；'));
  if(revision!==undefined&&revision!==def.revision)fail('调用计划使用的连接器版本已变化',409);
  const {config,origin}=checked(getData(),def.connectorId,def.revision),snapshot=structuredClone(config);
  let result;
  if(origin==='external')result=validateOutput(await externalCall(snapshot,input));
  else if(origin==='search'){
   const args=validateToolArguments(input,def.inputSchema);
   if(snapshot.provider==='mcp'){
    const found=await discovered(snapshot,'search'),tool=found.tools.find(t=>t.name===snapshot.toolName);
    if(!tool?.readOnly||tool.fingerprint!==snapshot.connectorTool?.fingerprint)fail('搜索工具定义或只读声明已变化，请重新测试',409);
   }
   const value=await integrations.query(args);
   result={status:'succeeded',summary:'已检索 '+value.results.length+' 条公开网页资料',missing:[],artifacts:[{title:'网页搜索结果',body:JSON.stringify(value.results,null,2),evidence:value.results.map(r=>r.url).join('\n')}],metrics:{count:value.results.length}};
  }else{
   const tool=snapshot.tools.find(t=>t.id===toolId),args=validateToolArguments(input,tool.inputSchema);
   const {client,tools}=await discovered(snapshot,def.connectorId),latest=tools.find(t=>t.name===tool.name);
   if(!latest?.readOnly||latest.fingerprint!==tool.fingerprint)fail('远程工具定义或只读声明已变化，请重新测试后再调用',409);
   const before=checked(getData(),def.connectorId,snapshot.revision);
   if(!row(before.config,before.origin).ready)fail('调用前连接器已停用或测试已失效',409);
   const output=await client.callTool(tool.name,args);noCredentials(snapshot,output);
   if(tool.outputSchema)validateToolOutput(output.structuredContent,tool.outputSchema);
   const parts=(output.content||[]).filter(c=>c.type==='text'&&typeof c.text==='string').map(c=>c.text);
   if(output.structuredContent!==undefined)parts.push(JSON.stringify(output.structuredContent,null,2));
   const body=parts.join('\n\n');
   if(!body.trim())fail('MCP 工具未返回可审阅的文本或结构化结果');
   if(body.length>30000)fail('MCP 工具结果超过可审阅大小，请缩小查询范围');
   result={status:'succeeded',summary:tool.name+' 已返回结果',missing:[],artifacts:[{title:tool.description.slice(0,160)||tool.name,body,evidence:'MCP 工具 '+tool.name+' · 配置版本 '+snapshot.revision}],metrics:{},remote:{provider:'mcp',connectorId:def.connectorId,toolName:tool.name,configVersion:snapshot.revision}};
   if(tool.outputSchema && output.structuredContent!==undefined)result.structuredContent=output.structuredContent;
  }
  noCredentials(snapshot,result);
  const latest=checked(getData(),def.connectorId,snapshot.revision);
  if(!row(latest.config,latest.origin).ready)fail('调用期间连接器停用或测试失效，结果未采用',409);
  return result;
 }
 return {view,get,save,test,updateTools,definitions,invoke,browserSites};
}
