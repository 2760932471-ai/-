import {sofiaStudioRequest} from './sofia-studio.js';
import {runtimeRequest} from './runtime/api.js';
import {createMuyajuSync} from './muyaju-sync.js';
import {supervisorVersion} from '../public/deliberation.js';
import {attachmentLimits} from '../public/task-attachment-limits.js';
import './environment.js';
import {pushOne,destination} from './stock-push.js';
import {handleInitiativeRoute} from './initiative/routes.js';
import {provisionBrowser,supportsPortable} from './browser/provision.js';
import {browserStartup} from './browser/startup.js';
import {createBrowserService} from './browser/browser-sessions.js';
import {accessPolicy} from './access-policy.js';
import {createTmallRelay} from './browser/tmall-relay.js';
import {recordRoute} from './record-management.js';
import {createWorkspaceManager,ensureMuyajuWorkspace} from './workspaces.js';
import {chunkText} from './knowledge-retrieval.js';
import { previewGoal } from './agents/builtins.js';
import { createPlatform } from './platform.js';
import { createGoal, goalAction, tickGoal } from './goals.js';
import http from 'node:http';
import {existsSync} from 'node:fs';
import { createRoom, sendMessage, tickRoom } from './chat.js';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { agents, createTask, tick, decide, planGoal } from './engine.js';

const access = accessPolicy();
const root = fileURLToPath(new URL('../', import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(root, '.data');
await mkdir(dataDir, { recursive: true });
const auth=access.authenticationRequired?await (await import('./accounts.js')).accounts(dataDir):null;
// The existing local and private Codespaces modes each have a single operator.
function operator(req){
 if(auth)return auth.operator(req.headers.cookie);
 return {role:'operator',id:access.mode==='local'?'local-owner':'codespace-owner',name:access.mode==='local'?'本机运营负责人':'Codespace 运营负责人'};
}
const storeFile = path.join(dataDir, 'tasks.json');
let tasks = [];
try { tasks = JSON.parse(await readFile(storeFile, 'utf8')); if (!Array.isArray(tasks)) throw new Error('任务存储格式错误'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
let saving = Promise.resolve();
function save() {
  const snapshot = JSON.stringify(tasks, null, 2);
  saving = saving.then(async () => { await writeFile(storeFile + '.tmp', snapshot); await rename(storeFile + '.tmp', storeFile); });
  return saving;
}
const roomsFile=path.join(dataDir,'rooms.json');
let rooms=[];
try { rooms=JSON.parse(await readFile(roomsFile,'utf8')); if(!Array.isArray(rooms))throw new Error('群存储格式错误'); } catch(error){if(error.code!=='ENOENT')throw error;}
let roomSaving=Promise.resolve();
function saveRooms(){const snapshot=JSON.stringify(rooms,null,2);roomSaving=roomSaving.then(async()=>{await writeFile(roomsFile+'.tmp',snapshot);await rename(roomsFile+'.tmp',roomsFile);});return roomSaving;}
let voucherDB;
const vouchers=()=>(voucherDB??=import('./vouchers.js').then(m=>m.openVouchers(path.join(dataDir,'vouchers.sqlite'))));
const relay=createTmallRelay();
const flags=new Set(process.argv.slice(2));
const browserFlag=path.join(dataDir,'.agent-browser-enabled');
const portableFallback=supportsPortable();
const preferPortable=portableFallback&&existsSync(browserFlag)&&await readFile(browserFlag,'utf8').then(s=>s.trim()==='portable',()=>false);
// Site settings live in the workspace even while Chromium is being installed.
// Keep one registry across a boot or retry, including any changes made meanwhile.
const siteManagement=!flags.has('--no-agent-browser');
let openWebSession;
const siteDirectory=createBrowserService({computer:siteManagement&&{hosted:access.mode!=='local'},
 runtimeError:()=>agentBrowser.ready?null:agentBrowser.status.message,openSession:(...args)=>{
 if(!openWebSession)throw Error('浏览器尚未启动。');
 return openWebSession(...args);
}});
const agentBrowser=browserStartup({
 portableFallback,
 disabled:!siteManagement,
 provision:provisionBrowser,
 probe:async options=>(await import('./browser/agent-browser.js')).startAgentBrowser(options),
 createService:runtime=>{openWebSession=runtime.openSession;return siteDirectory;},
 remember:async portable=>{
  if(process.env.AGENT_BROWSER_EXECUTABLE_PATH&&existsSync(browserFlag))return;
  await writeFile(browserFlag+'.tmp',portable?'portable\n':'enabled\n',{mode:0o600});
  await rename(browserFlag+'.tmp',browserFlag);
 }
});
if(flags.has('--agent-browser')||existsSync(browserFlag))
 await agentBrowser.start({install:flags.has('--agent-browser'),preferPortable});
const workspaces=await createWorkspaceManager(dataDir,{factory:(dir,ctx)=>createPlatform(dir,{
 ...ctx,getBrowser:()=>agentBrowser.forWorkspace(dir)??(siteManagement?siteDirectory.forWorkspace(dir).extensionBrowser:undefined),
 getSiteDirectory:()=>siteDirectory.forWorkspace(dir),
 chromeForGoal:(goalId,options)=>relay.forWorkspace(ctx.workspace().id,goalId,options)
})});
let requestInitialSync;
if(process.argv.slice(2).includes('--init-muyaju')){
 try{
  const initialized=await ensureMuyajuWorkspace(workspaces);
  if(initialized&&flags.has('--sync-five-days')){
   if(auth)console.log('多用户部署请在慕雅居空间内发起同步。');
   else{
    requestInitialSync=createMuyajuSync(initialized.id);
    console.log('已安排一次花洒近 5 天同步。请打开慕雅居工作台并连接已授权三站的 Chrome 插件，任务将按实际模型用量计费。');
   }
  }
  console.log(initialized?'慕雅居工作空间已就绪，已绑定慕雅居选品负责人。请在左下角切换空间。':'慕雅居工作空间已在回收站，可在空间列表中恢复。');
 }catch(error){
  console.error('慕雅居空间初始化未完成，工作台将继续启动。',error.code||error.message);
 }
}
// Keep explicit 慕雅居 initialization first when only one workspace slot remains.
try{
 const sofia=await workspaces.ensureSofia();
 if(sofia)await workspaces.get(sofia.id);
}catch(error){console.error('索菲亚空间初始化未完成，工作台将继续启动。',error.code||'');}
if(flags.has('--import-muyaju-models')){
 try{
  const {status,chat,image,skipped}=await workspaces.importMuyajuModels();
  console.log(status==='unbound'?'未找到已绑定选品负责人的独立慕雅居空间，未导入模型。':
   status==='empty'?'默认工作空间没有已保存的模型，请核对原来的 DATA_DIR。':
   '慕雅居模型导入完成。新增对话模型 '+chat+' 个，图片模型 '+image+' 个，已有或无效配置跳过 '+skipped+' 个。');
 }catch(error){console.error('模型导入未完成，请核对数据目录与配置。',error.code||'');}
}
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
async function body(req, maxBytes) {
  const limit=maxBytes ?? (/^\/api\/(knowledge|goals|skills|external-skills)(\/|$)/.test(req.url)?512000:64000);
  const chunks=[]; let length=0; for await(const chunk of req){length+=chunk.length;if(length>limit)throw Object.assign(new Error('请求内容过长'),{status:413});chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString('utf8');
  try { return JSON.parse(raw); } catch { throw new Error('请求 JSON 无效'); }
}
const server = http.createServer(async (req, res) => {
  // An open workbench can otherwise keep issuing plugin polls on the
  // same socket after Ctrl+C, so the port never becomes available again.
  if(!server.listening){
    res.setHeader('Connection','close');
    return json(res,503,{error:'工作台正在停止，请稍后刷新。'});
  }
  try {
    const url = new URL(req.url, 'http://localhost');
    if(url.pathname.startsWith('/api/')||url.pathname==='/demo/muyaju'){
      if(access.mode==='local'&&(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host||'')||req.headers['x-forwarded-host']||req.headers['x-forwarded-proto']))return json(res,403,{error:'本机模式仅供本机使用；远程部署请启用账号登录'});
      if(req.method!=='GET'&&req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return json(res,403,{error:'不允许跨站修改工作空间'});
      const secure=!!req.socket.encrypted||(access.trustHttpsProxy&&req.headers['x-forwarded-proto']==='https');
      if(url.pathname==='/api/health')return json(res,200,{ok:true,mode:'platform',supervisorVersion,agentBrowser:agentBrowser.ready,agentBrowserStatus:!auth||secure&&auth.accepts(req.headers.cookie)?{...agentBrowser.status,siteManagement,reportExtension:siteManagement}:undefined,storeAdapter:'configured-official-adapters',goalStoreAdapter:'simulation',authenticationRequired:!!auth,accessMode:access.mode,secureTransport:secure,accountReady:auth?.ready()??false,authenticated:auth?secure&&auth.accepts(req.headers.cookie):true});
      if(auth&&!secure)return json(res,403,{error:'请通过 HTTPS 打开工作台，并检查 HTTPS 反向代理配置'});
      if(auth&&url.pathname==='/api/auth/login'&&req.method==='POST'){
        if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'请使用 JSON 登录'});
        const session=await auth.login(await body(req,8192));res.setHeader('Set-Cookie',session);return json(res,200,{ok:true});
      }
      if(auth&&!auth.accepts(req.headers.cookie))return json(res,401,{error:'请登录工作台'});
      if(auth&&url.pathname==='/api/auth/logout'&&req.method==='POST'){
        res.setHeader('Set-Cookie',auth.logout(req.headers.cookie));return json(res,200,{ok:true});
      }
    }
    if(url.pathname==='/demo/muyaju'&&req.method==='GET'){
      const html=await readFile(path.join(root,'deliverables','muyaju-selection-demo.html'));
      // Offline HTML carries the hash of its only inline script. It uses no API.
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"frame-ancestors 'none'; connect-src 'none'; object-src 'none'"});
      return res.end(html);
    }
    if(url.pathname==='/api/workspaces'&&req.method==='GET')return json(res,200,workspaces.list());
    if(url.pathname==='/api/workspaces'&&req.method==='POST')return json(res,201,await workspaces.save(null,await body(req)));
    const workspaceMatch=url.pathname.match(/^\/api\/workspaces\/([^/]+)$/);if(workspaceMatch&&req.method==='PUT')return json(res,200,await workspaces.save(workspaceMatch[1],await body(req)));
    if(url.pathname==='/api/sofia/studio')return json(res,200,await sofiaStudioRequest(dataDir,workspaces,req,body));
    const workspaceId=req.headers['x-workspace-id']||'default';
    const platform=url.pathname.startsWith('/api/')?await workspaces.get(workspaceId):null;
    const recordChange=platform&&recordRoute(url.pathname.slice(5),req.method,workspaces,platform);
    if(recordChange)return json(res,200,await recordChange(req.method==='GET'?null:await body(req,4096)));
    if(url.pathname.startsWith('/api/runtime/')){
     if(req.method!=='GET'&&(!req.headers['content-type']?.startsWith('application/json')||
        !req.headers['x-workspace-id']||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))
      return json(res,403,{error:'请从工作台的当前空间执行此操作。'});
     const result=await runtimeRequest(platform,url.pathname.slice(4)+url.search,req.method,
       req.method==='GET'?null:await body(req,512000),operator(req));
     return json(res,200,result);
    }
    if(url.pathname==='/api/browser-sessions'){
     if(req.method!=='POST'||!req.headers['x-workspace-id']||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||
        req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')
      return json(res,403,{error:'请在当前工作台打开浏览器。'});
     const request=await body(req,64000);
     if(request?.action!=='computerReply'&&Buffer.byteLength(JSON.stringify(request))>4096)
      return json(res,413,{error:'请求内容过长'});
     if(request?.action==='boot'){
      if(!request||Object.keys(request).length!==1)return json(res,400,{error:'启动浏览器无需额外参数。'});
      if(agentBrowser.status.status==='disabled')return json(res,409,{error:agentBrowser.status.message});
      void agentBrowser.start({preferPortable});
      return json(res,agentBrowser.ready?200:202,agentBrowser.status);
     }
     // The workspace checks the connected report channel before allowing
     // plugin-only requests when the server Chromium runtime is offline.
     if(!siteManagement)return json(res,409,{error:agentBrowser.status.message});
     // Bind the interactive lease to this authenticated login, not just the
     // account name. Local and private Codespaces each have a single operator.
     const owner=auth?auth.sessionKey(req.headers.cookie):operator(req).id;
     try{
      const response=await platform.browserSession(request,owner);
      if(requestInitialSync&&request.action==='computerJoin'&&response?.connected&&response.extension){
       // Dispatch through the same task path only after an authenticated join.
       void requestInitialSync(workspaces.list().find(w=>w.id===workspaceId),platform);
      }
      return json(res,200,response);
     }catch(error){
      if(error.browserHandoffIssue||error.code==='BROWSER_BUSY'){
       return json(res,error.status||409,{error:error.message,browserHandoffIssue:error.browserHandoffIssue||'busy'});
      }
      throw error;
     }
    }
    if(url.pathname==='/api/tmall-browser'&&req.method==='POST'){
     if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'请使用 JSON 提交浏览器回执'});
     if(!req.headers['x-workspace-id']||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')
      return json(res,403,{error:'请从当前工作空间连接天猫。'});
     const msg=await body(req);
     if(!platform.hasFlowGoal(msg?.goalId))return json(res,404,{error:'当前空间没有此任务'});
     return json(res,200,relay.exchange(workspaceId,msg));
    }
    if(url.pathname.startsWith('/api/operations/initiative')&&await handleInitiativeRoute({url,req,res,platform,operator,body,json}))return;
    if(workspaceId!=='default'&&/^\/api\/(rooms|tasks|plan)(\/|$)/.test(url.pathname))return json(res,404,{error:'旧版演示接口仅属于默认工作空间'});
    const voucherRoute=url.pathname.match(/^\/api\/vouchers(?:\/(add|manual|original|confirm|deliver|reconcile|returns|refund))?$/);
    if(voucherRoute){
      const db=await vouchers();
      const op=voucherRoute[1];
      if(req.method==='GET'&&!op)return json(res,200,db.view(workspaceId));
      if(req.method==='POST'&&op){
        const input=await body(req,['add','refund'].includes(op)?2850000:64000);
        return json(res,200,await db[op](workspaceId,input,()=>platform.integrations.view().stores.find(s=>s.id===input.storeId)));
      }
      return json(res,405,{error:'请求方法无效'});
    }
    if(url.pathname==='/api/stock-notices'&&req.method==='GET'){
     let channel;try{channel=destination(workspaceId)?.channel||'';}catch{channel='配置无效';}
     const notices=platform.integrations.market.listNotices();
     const db=notices.length?await vouchers():null;
     return json(res,200,{channel,items:notices.map(n=>({...n,available:db.available(workspaceId,n.shopId,n.listingId)}))});
    }
    const marketOp=url.pathname.match(/^\/api\/integrations\/market\/(search|prepare|publish|confirmBrowser|readNotice)$/);
    if(marketOp&&req.method==='POST')return json(res,200,await platform.integrations.market[marketOp[1]](await body(req)));
    if(url.pathname==='/api/connectors'&&req.method==='GET')return json(res,200,platform.connectors.view());
    const connectorMatch=url.pathname.match(/^\/api\/connectors(?:\/([^/]+))?(?:\/(test|tools))?$/);
    if(connectorMatch){const [,id,op]=connectorMatch;
      if(op==='test'&&req.method==='POST')return json(res,200,await platform.connectors.test(id,await body(req,512000)));
      if(op==='tools'&&req.method==='PUT')return json(res,200,await platform.connectors.updateTools(id,await body(req,512000)));
      if(!op&&(id&&req.method==='PUT'||!id&&req.method==='POST'))return json(res,id?200:201,await platform.connectors.save(id||null,await body(req,512000)));
      return json(res,405,{error:'请求方法无效'});
    }
    const flowEdit=url.pathname.match(/^\/api\/flows\/templates(?:\/([^/]+))?$/);
    if(flowEdit&&(flowEdit[1]?req.method==='PUT':req.method==='POST'))return json(res,flowEdit[1]?200:201,await platform.flowTemplatesManager.save(flowEdit[1]||null,await body(req,512000)));
    if(url.pathname==='/api/flows'&&req.method==='GET')return json(res,200,platform.flows.view());
    if(url.pathname==='/api/flows/settings'&&req.method==='PUT')return json(res,200,await platform.flows.saveSettings(await body(req)));
    const flowTemplateMatch=url.pathname.match(/^\/api\/flows\/goals\/([^/]+)\/template$/);if(flowTemplateMatch&&req.method==='POST')return json(res,200,await platform.flows.saveTemplate(flowTemplateMatch[1],await body(req)));
    if(url.pathname==='/api/images'&&req.method==='GET')return json(res,200,platform.images.view());
    if(url.pathname==='/api/images/config'&&req.method==='PUT')return json(res,200,await platform.images.save(await body(req)));
    if(url.pathname==='/api/images/test'&&req.method==='POST')return json(res,200,await platform.images.test());
    if(url.pathname==='/api/images/models'&&req.method==='POST')return json(res,201,await platform.images.saveModel(null,await body(req)));
    const imageModel=url.pathname.match(/^\/api\/images\/models\/([a-zA-Z0-9_-]+)(?:\/(test|default|trial))?$/);
    if(imageModel){
      const [,id,op]=imageModel;
      if(!op&&req.method==='PUT')return json(res,200,await platform.images.saveModel(id,await body(req)));
      if(op==='test'&&req.method==='POST')return json(res,200,await platform.images.test(id,(await body(req)).revision));
      if(op==='trial'&&req.method==='POST')return json(res,202,await platform.images.trial(id,await body(req)));
      if(op==='default'&&req.method==='POST')return json(res,200,await platform.images.setDefault(id,await body(req)));
      return json(res,405,{error:'请求方法无效'});
    }
    if(url.pathname==='/api/images/selection-example'&&req.method==='POST')return json(res,202,await platform.images.requestSelectionExample(await body(req)));
    if(url.pathname==='/api/images/upload'&&req.method==='POST')return json(res,202,await platform.images.fromUpload(await body(req,7020000)));
    if(url.pathname==='/api/images/jobs'&&req.method==='POST')return json(res,202,await platform.images.create(await body(req)));
    const imageMatch=url.pathname.match(/^\/api\/images\/jobs\/([a-zA-Z0-9_-]+)\/image$/);
    if(imageMatch&&req.method==='GET'){
      const image=await platform.images.image(imageMatch[1]);
      if(req.headers.accept?.split(',').some(type=>type.trim()==='image/png')){
        const bytes=Buffer.from(image.base64,'base64');
        res.writeHead(200,{'Content-Type':'image/png','Content-Length':bytes.length,'Cache-Control':'private, no-store','Vary':'Accept, X-Workspace-ID','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="'+imageMatch[1]+'.png"'});
        return res.end(bytes);
      }
      return json(res,200,image);
    }
    if(url.pathname==='/api/integrations'&&req.method==='GET')return json(res,200,platform.integrations.view());
    if(url.pathname==='/api/integrations/search'&&req.method==='PUT')return json(res,200,await platform.integrations.saveSearch(await body(req)));
    const searchMatch=url.pathname.match(/^\/api\/integrations\/search\/(test|query)$/);if(searchMatch&&req.method==='POST')return json(res,200,await platform.integrations[searchMatch[1]==='test'?'testSearch':'query'](await body(req)));
    const productMatch=url.pathname.match(/^\/api\/integrations\/stores\/([^/]+)\/(products|operations)(?:\/([^/]+)\/(confirm|verify|resolve))?$/);
    if(productMatch){const [,shop,type,id,op]=productMatch;
      if(type==='operations'&&!id&&req.method==='GET')return json(res,200,platform.storeOperations.history(shop));
      if(req.method==='POST')return json(res,200,await (type==='products'?platform.storeOperations.list(shop,await body(req)):id?platform.storeOperations[op](shop,id,await body(req)):platform.storeOperations.prepare(shop,await body(req))));
    }
    const shopMatch=url.pathname.match(/^\/api\/integrations\/stores(?:\/([^/]+))?(?:\/(test))?$/);if(shopMatch){const [,id,op]=shopMatch;if(op==='test'&&req.method==='POST')return json(res,200,await platform.integrations.testStore(id));if(!op&&((id&&req.method==='PUT')||(!id&&req.method==='POST')))return json(res,200,await platform.integrations.saveStore(id,await body(req)));}
    if(url.pathname==='/api/knowledge'&&req.method==='GET')return json(res,200,platform.knowledge.view());
    if(url.pathname==='/api/knowledge/search'&&req.method==='POST')return json(res,200,await platform.knowledge.search(await body(req)));
    if(url.pathname==='/api/knowledge/preview'&&req.method==='POST'){const input=await body(req);return json(res,200,chunkText(input.body,{size:Number(input.size),overlap:Number(input.overlap)}));}
    const kbMatch=url.pathname.match(/^\/api\/knowledge\/(bases|documents)(?:\/([^/]+))?(?:\/(index|toggle|media))?$/);
    if(kbMatch){const [,type,id,op]=kbMatch;
      if(id&&!op&&req.method==='DELETE')return json(res,200,await platform.knowledge[type==='bases'?'deleteBase':'deleteDocument'](id,await body(req)));
      if(type==='documents'&&id&&!op&&req.method==='GET')return json(res,200,platform.knowledge.document(id));
      if(type==='documents'&&id&&op==='media'&&req.method==='GET')return json(res,200,await platform.knowledge.media(id));
      if(type==='documents'&&['index','toggle'].includes(op)&&req.method==='POST')return json(res,200,await platform.knowledge[op](id,await body(req)));
      if(!op&&(req.method==='PUT'&&id||req.method==='POST'&&!id))return json(res,200,await platform.knowledge[type==='bases'?'saveBase':'saveDocument'](id,await body(req,type==='documents'?45000000:undefined)));
    }
    if(url.pathname==='/api/sources'&&req.method==='GET')return json(res,200,platform.sources.view());
    const sourceMatch=url.pathname.match(/^\/api\/(sources|materials)(?:\/([^/]+))?(?:\/(sync|review))?$/);
    if(sourceMatch){const [,type,id,op]=sourceMatch;
      if(type==='sources'&&op==='sync'&&req.method==='POST')return json(res,200,await platform.sources.sync(id));
      if(type==='materials'&&op==='review'&&req.method==='POST')return json(res,200,await platform.sources.review(id,await body(req)));
      if(!op&&(req.method==='PUT'&&id||req.method==='POST'&&!id))return json(res,200,await platform.sources[type==='sources'?'saveSource':'saveMaterial'](id,await body(req)));
    }
    if(url.pathname==='/api/workforce/install'&&req.method==='POST')return json(res,200,await platform.workforce.install((await body(req)).recipeId));
    if(url.pathname==='/api/workforce/role-design'&&req.method==='POST')return json(res,200,platform.workforce.designRole(await body(req)));
    if(url.pathname==='/api/workforce/recommend'&&req.method==='POST')return json(res,200,platform.workforce.recommend((await body(req)).text));
    const extMatch=url.pathname.match(/^\/api\/external-skills(?:\/([^/]+))?(?:\/(test))?$/);
    if(extMatch){const [,id,op]=extMatch;
      if(op==='test'&&req.method==='POST')return json(res,202,await platform.workforce.testExternal(id,(await body(req)).input));
      if(!op&&(req.method==='PUT'&&id||req.method==='POST'&&!id))return json(res,200,await platform.workforce.saveExternal(id,await body(req)));
    }
    const statsRoute=url.pathname.match(/^\/api\/operations\/experiences\/([^/]+)\/(stats|trials\/(start|close|outcome))$/);
    if(statsRoute){
      const [,id,resource,action]=statsRoute;
      const actor=operator(req);
      if(resource==='stats'&&req.method==='GET')return json(res,200,platform.strategyAnalytics.stats(id,actor));
      if(action&&req.method==='POST')return json(res,200,await platform.strategyAnalytics[action](id,await body(req),actor));
      return json(res,405,{error:'请求方法无效'});
    }
    if(url.pathname==='/api/workforce'&&req.method==='GET')return json(res,200,platform.workforce.view());
    const operationsExperiences=url.pathname.match(/^\/api\/operations\/experiences(?:\/([^/]+)\/(decision|publish))?$/);
    if(operationsExperiences){
      const [,id,op]=operationsExperiences,actor=operator(req);
      if(req.method==='GET'&&!id)return json(res,200,platform.experiences.queue(actor));
      if(req.method==='POST'&&op)return json(res,200,await platform.experiences[op==='decision'?'decide':'publishReviewed'](id,await body(req),actor));
      return json(res,405,{error:'请求方法无效'});
    }
    const experiencesRoute=url.pathname.match(/^\/api\/employees\/([^/]+)\/experiences(?:\/(distill)|\/([^/]+)\/(review|publish))?$/);
    if(experiencesRoute){
      const [,employeeId,distill,id,op]=experiencesRoute;
      if(req.method==='GET'&&!id&&!distill)return json(res,200,platform.experiences.list(employeeId));
      if(req.method==='POST'&&distill)return json(res,200,await platform.distillEmployeeExperience(employeeId));
      if(req.method==='POST'&&op)return json(res,403,{error:'请在运营工作台审核或发布这条策略'});
      return json(res,405,{error:'请求方法无效'});
    }
    const workforceMatch=url.pathname.match(/^\/api\/(employees|models|skills)(?:\/([^/]+))?(?:\/(test|diagnose|run|code))?$/);
    if(workforceMatch){const [,type,id,op]=workforceMatch;
      if(type==='employees'&&op==='code'&&req.method==='GET')return json(res,200,platform.workforce.employeeCode(id));
      if(type==='employees'&&op==='test'&&req.method==='POST')return json(res,202,await platform.workforce.testEmployee(id));
      if(type==='models'&&op==='diagnose'&&req.method==='POST')return json(res,202,await platform.workforce.diagnoseModel(id,(await body(req)).revision));
      if(type==='models'&&op==='test'&&req.method==='POST')return json(res,202,await platform.workforce.testModel(id));
      if(type==='skills'&&op==='run'&&req.method==='POST')return json(res,202,await platform.workforce.runSkill(id,(await body(req)).input));
      if(type==='skills'&&op==='test'&&req.method==='POST')return json(res,202,await platform.workforce[id.startsWith('external_')?'testExternal':'testSkill'](id,(await body(req)).input));
      if(!op&&(req.method==='PUT'&&id||req.method==='POST'&&!id)&&['employees','models'].includes(type))return json(res,200,await platform.workforce[type==='employees'?'saveEmployee':'saveModel'](id,await body(req,type==='employees'?512000:undefined)));
    }
    if(url.pathname==='/api/goal-preview'&&req.method==='POST')return json(res,200,previewGoal((await body(req)).text));
    if(url.pathname==='/api/goals'&&req.method==='GET')return json(res,200,platform.goals());
    if(url.pathname==='/api/goals'&&req.method==='POST'){
      const limit=4*Math.ceil(attachmentLimits.totalBytes/3)+4*attachmentLimits.count+512000;
      const input=await body(req,limit);
      if(Buffer.byteLength(JSON.stringify({...input,attachments:undefined}))>512000)return json(res,413,{error:'任务描述与参数超过大小限制'});
      return json(res,201,await platform.create(input));
    }
    const attachmentMatch=url.pathname.match(/^\/api\/goals\/([^/]+)\/attachments\/([^/]+)$/);
    if(attachmentMatch&&req.method==='GET')return json(res,200,await platform.readGoalAttachment(attachmentMatch[1],attachmentMatch[2]));
    const contextMatch=url.pathname.match(/^\/api\/goals\/([^/]+)\/context$/);
    if(contextMatch&&req.method==='GET')return json(res,200,platform.workforce.context(contextMatch[1],url.searchParams.get('question')));
    const planningMatch=url.pathname.match(/^\/api\/goals\/([^/]+)\/planning$/);
    if(planningMatch&&req.method==='POST')return json(res,200,await platform.planning.propose(planningMatch[1],await body(req)));
    const photoMatch=url.pathname.match(/^\/api\/goals\/([^/]+)\/offer-photo$/);
    if(photoMatch&&req.method==='POST'){
      const input=await body(req,7020000);
      return json(res,200,await platform.action(photoMatch[1],{kind:'offerDetail',expectedVersion:input.expectedVersion,detail:input.detail}));
    }
    const goalMatch=url.pathname.match(/^\/api\/goals\/([^/]+)\/actions$/);
    if(goalMatch&&req.method==='POST'){const input=await body(req);if(input.kind==='artifact_review')input.reviewedBy=operator(req).name;return json(res,200,await platform.action(goalMatch[1],input));}
    if(url.pathname==='/api/agents'&&req.method==='GET')return json(res,200,platform.agents());
    const agentMatch=url.pathname.match(/^\/api\/agents\/([^/]+)(?:\/(test|sample))?$/);
    if(agentMatch&&req.method==='PUT'&&!agentMatch[2])return json(res,200,await platform.saveAgent(agentMatch[1],await body(req)));
    if(agentMatch&&req.method==='POST'&&agentMatch[2]==='test')return json(res,202,await platform.testAgent(agentMatch[1],(await body(req)).input));
    if(agentMatch&&req.method==='GET'&&agentMatch[2]==='sample')return json(res,200,platform.sample(agentMatch[1]));
    if(url.pathname==='/api/runs'&&req.method==='GET')return json(res,200,platform.runs());
    if(url.pathname.startsWith('/api/runs/')&&req.method==='GET')return json(res,200,platform.run(url.pathname.slice('/api/runs/'.length)));
    if(url.pathname==='/api/rooms'&&req.method==='GET')return json(res,200,rooms);
    if(url.pathname==='/api/rooms'&&req.method==='POST'){const input=await body(req);const room=createRoom(input.goal,input.agents);rooms.unshift(room);await saveRooms();return json(res,201,room);}
    const roomMatch=url.pathname.match(/^\/api\/rooms\/([^/]+)\/(messages|pause)$/);
    if(roomMatch&&req.method==='POST'){const room=rooms.find(r=>r.id===roomMatch[1]);if(!room)return json(res,404,{error:'协作群不存在'});const input=await body(req);if(roomMatch[2]==='messages')sendMessage(room,input.text,input.target);else{if(typeof input.paused!=='boolean')throw new Error('无效暂停状态');room.paused=input.paused;}await saveRooms();return json(res,200,room);}
    if (url.pathname === '/api/plan' && req.method === 'POST') return json(res, 200, planGoal((await body(req)).goal));
    if (url.pathname === '/api/tasks' && req.method === 'GET') return json(res, 200, tasks);
    if (url.pathname === '/api/tasks' && req.method === 'POST') {
      const input = await body(req); const task = createTask(input.goal, input.agents); tasks.unshift(task); await save(); return json(res, 201, task);
    }
    const match = url.pathname.match(/^\/api\/tasks\/([^/]+)\/(decision|cancel)$/);
    if (match && req.method === 'POST') {
      const task = tasks.find(t => t.id === match[1]); if (!task) return json(res, 404, { error: '任务不存在' });
      if (match[2] === 'decision') decide(task, (await body(req)).decision);
      else { if (task.status !== 'running') throw new Error('只能暂停正在执行的任务'); task.status = 'cancelled'; task.events.push({ type: 'cancel', title: '任务已停止', detail: '已保留当前执行记录与交付物。', at: new Date().toISOString() }); }
      await save(); return json(res, 200, task);
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: '接口不存在' });
    const files = {
      '/sofia.html':['sofia.html','text/html'], '/sofia.css':['sofia.css','text/css'],
      '/sofia.js':['sofia.js','text/javascript'], '/sofia-assets.js':['sofia-assets.js','text/javascript'],
      '/sofia-offline.zip':['sofia-offline.zip','application/zip'],
      '/runtime-panel.js':['runtime-panel.js','text/javascript'], '/runtime-panel.css':['runtime-panel.css','text/css'], '/research-progress.js':['research-progress.js','text/javascript'], '/selection-design.js':['selection-design.js','text/javascript'], '/selection-example.js':['selection-example.js','text/javascript'], '/selection-brief.js':['selection-brief.js','text/javascript'], '/selection-mode.js':['selection-mode.js','text/javascript'], '/selection-customer.js':['selection-customer.js','text/javascript'], '/selection-layout.js':['selection-layout.js','text/javascript'], '/selection-pdf.js':['selection-pdf.js','text/javascript'], '/selection-visuals.js':['selection-visuals.js','text/javascript'], '/selection-report.js':['selection-report.js','text/javascript'], '/selection-reader.js':['selection-reader.js','text/javascript'], '/record-management.js':['record-management.js','text/javascript'], '/record-management.css':['record-management.css','text/css'], '/evidence-chain.js':['evidence-chain.js','text/javascript'], '/task-browser.js':['task-browser.js','text/javascript'], '/browser-bookmarks.js':['browser-bookmarks.js','text/javascript'], '/browser-bookmarks.css':['browser-bookmarks.css','text/css'], '/report-extension.js':['report-extension.js','text/javascript'], '/report-computer.js':['report-computer.js','text/javascript'], '/report-computer.zip':['report-computer.zip','application/zip'], '/browser-sessions.js':['browser-sessions.js','text/javascript'], '/browser-sessions.css':['browser-sessions.css','text/css'], '/tmall-browser.js':['tmall-browser.js','text/javascript'], '/api-response.js':['api-response.js','text/javascript'], '/deliberation.js':['deliberation.js','text/javascript'], '/initiative.js':['initiative.js','text/javascript'], '/cdp-conditions.js':['cdp-conditions.js','text/javascript'], '/employee-code.js':['employee-code.js','text/javascript'], '/employee-categories.js':['employee-categories.js','text/javascript'], '/favicon.svg':['favicon.svg','image/svg+xml'], '/knowledge-library.js':['knowledge-library.js','text/javascript'], '/connectors.js':['connectors.js','text/javascript'], '/connectors.css':['connectors.css','text/css'], '/artifact-reviews.js':['artifact-reviews.js','text/javascript'], '/task-attachment-ui.js':['task-attachment-ui.js','text/javascript'], '/task-attachment-content.js':['task-attachment-content.js','text/javascript'], '/task-attachment-limits.js':['task-attachment-limits.js','text/javascript'], '/office-export.js':['office-export.js','text/javascript'], '/skill-library.js':['skill-library.js','text/javascript'], '/business-csv.js':['business-csv.js','text/javascript'], '/employees.css':['employees.css','text/css'], '/shell.css':['shell.css','text/css'], '/offer-photos.js':['offer-photos.js','text/javascript'], '/offer-cards.js':['offer-cards.js','text/javascript'], '/model-routing.js':['model-routing.js','text/javascript'], '/image-routing.js':['image-routing.js','text/javascript'], '/goal-language.js':['goal-language.js','text/javascript'], '/sourcing.js':['sourcing.js','text/javascript'], '/market-comparison.js':['market-comparison.js','text/javascript'], '/supply-browser.js':['supply-browser.js','text/javascript'], '/pick-browser.js':['pick-browser.js','text/javascript'], '/stock-notices.js':['stock-notices.js','text/javascript'], '/vouchers.js':['vouchers.js','text/javascript'], '/cloud-browser.zip':['cloud-browser.zip','application/zip'], '/cloud-browser.js':['cloud-browser.js','text/javascript'], '/product-demo.png':['product-demo.png','image/png'], '/flows.js': ['flows.js','text/javascript'], '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/workforce.js': ['workforce.js', 'text/javascript'], '/employee-experiences.js': ['employee-experiences.js','text/javascript'], '/operations.js': ['operations.js','text/javascript'], '/operation-effects.js': ['operation-effects.js','text/javascript'], '/sources.js': ['sources.js', 'text/javascript'], '/knowledge.js': ['knowledge.js', 'text/javascript'], '/business.js': ['business.js', 'text/javascript'], '/content.js': ['content.js', 'text/javascript'], '/planning.js': ['planning.js', 'text/javascript'], '/discussion.js': ['discussion.js', 'text/javascript'], '/setup.js': ['setup.js', 'text/javascript'], '/store-operations.js': ['store-operations.js', 'text/javascript'], '/images.js': ['images.js','text/javascript'], '/selects.js': ['selects.js','text/javascript'], '/style.css': ['style.css', 'text/css'] };
    const file = files[url.pathname]; if (!file) return json(res, 404, { error: '页面不存在' });
    const bytes=await readFile(path.join(root,'public',file[0]));
    const mime=file[1]==='application/zip'?file[1]:file[1]+'; charset=utf-8';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control':'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' http://127.0.0.1:17361; base-uri 'none'; frame-ancestors 'none'" }); res.end(bytes);
  } catch (error) { json(res, error.status || 400, { error: error.message }); }
});
let pushing=false;
const pushTimer=setInterval(async()=>{
 if(pushing)return;pushing=true;
 try{await Promise.allSettled(workspaces.list().map(async w=>{
  const platform=await workspaces.get(w.id);
  await pushOne({market:platform.integrations.market,workspace:w.id,name:w.name,stock:async(ws,shop,id)=>(await vouchers()).available(ws,shop,id)});
 }));}finally{pushing=false;}
},10000);
let ticking = false;
const timer = setInterval(async () => {
  void workspaces.pumpInitiatives().catch(()=>console.error('总控调查调度失败'));
  void workspaces.pumpImages().catch(()=>console.error('图片任务状态保存失败'));
  void workspaces.pump({jobsOnly:true}).catch(()=>console.error('工作空间任务调度失败'));
  if (ticking) return; ticking = true;
  try { const activeRooms=rooms.filter(r=>!r.paused&&r.queue.length);for(const room of activeRooms)await tickRoom(room);if(activeRooms.length)await saveRooms(); const active = tasks.filter(t => t.status === 'running'); for (const task of active) await tick(task); if (active.length) await save(); }
  catch (error) { console.error('任务保存失败:', error.message); }
  finally { ticking = false; }
}, 600);
server.listen(Number(process.env.PORT || 3000), access.host, () => console.log('AI数字员工协作工作台 · port ' + server.address().port + ' · access: ' + access.mode + ' · 总控 v' + supervisorVersion + (access.mode==='codespaces'?' · Codespaces 端口请保持 Private（私有）':'')));
function shutdown() {
  if(!server.listening)return;
  clearInterval(pushTimer);
  clearInterval(timer);
  const closed=new Promise(resolve=>server.close(resolve));
  // Closing the relay resolves outstanding long polls. Allow all other
  // in-flight HTTP requests to finish before exiting.
  // Let jobs release their receipts before unlocking workspace ownership.
  // Long network calls may need recovery. Leave their durable status intact.
  void Promise.all([closed,siteDirectory.close()]).then(async()=>{
   const forced=setTimeout(()=>process.exit(0),5000);
   try{await workspaces.close();clearTimeout(forced);process.exit(0);}
   catch{console.error('工作空间关闭未完成，下次启动将核对未决回执');process.exit(1);}
  });
}
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
