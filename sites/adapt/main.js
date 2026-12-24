import {sofiaStudioRequest} from '../src/sofia-studio.js';
import {runtimeRequest} from '../src/runtime/api.js';
import {supervisorVersion} from '../public/deliberation.js';
import {attachmentLimits} from '../public/task-attachment-limits.js';
import {destination} from '../src/stock-push.js';
import {handleInitiativeRoute} from '../src/initiative/routes.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {recordRoute} from '../src/record-management.js';
import {createWorkspaceManager} from '../src/workspaces.js';
import {chunkText} from '../src/knowledge-retrieval.js';
import { previewGoal } from '../src/agents/builtins.js';
import { createPlatform } from '../src/platform.js';
import { createGoal, goalAction, tickGoal } from '../src/goals.js';
import { createRoom, sendMessage, tickRoom } from '../src/chat.js';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { agents, createTask, tick, decide, planGoal } from '../src/engine.js';
import {openVouchers} from '../src/vouchers.js';
export async function route(request){
const url=new URL(request.url),req={url:url.pathname+url.search,method:request.method,headers:Object.fromEntries(request.headers)};
const dataDir='/studio',operator=()=>({role:'operator',id:'site-owner',name:'空间负责人'});
await mkdir(dataDir,{recursive:true});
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

const vouchers=()=>openVouchers(path.join(dataDir,'vouchers.sqlite'));
const siteManagement=true;
const message='站点版不运行本机 Chrome 插件或服务器浏览器。请将已授权的报表或文字放入当前空间的知识库，或在原工作台取数。';
const agentBrowser={status:{status:'disabled',message}};
const siteDirectory=createBrowserService({computer:false,runtimeError:()=>message,openSession:async()=>{throw Error(message)}});
const workspaces=await createWorkspaceManager(dataDir,{factory:(dir,ctx)=>createPlatform(dir,{...ctx,getSiteDirectory:()=>siteDirectory.forWorkspace(dir)})});
const health={ok:true,mode:'platform',supervisorVersion,agentBrowser:false,agentBrowserStatus:{...agentBrowser.status,siteManagement,reportExtension:false},storeAdapter:'configured-official-adapters',goalStoreAdapter:'simulation',authenticationRequired:false,accessMode:'site',secureTransport:true,accountReady:true,authenticated:true};
let status=200,headers={},result;
const res={writeHead(code,h){status=code;headers=h},setHeader(k,v){headers[k]=v},end(data){result=new Response(data,{status,headers})}};
function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body))}
async function body(req,maxBytes){
 const limit=maxBytes??(/^\/api\/(knowledge|goals|skills|external-skills)(\/|$)/.test(req.url)?512000:64000);
 if(Number(req.headers['content-length'])>limit)throw Object.assign(Error('请求内容过长'),{status:413});
 const chunks=[];let length=0;
 if(request.body){const reader=request.body.getReader();try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>limit)throw Object.assign(Error('请求内容过长'),{status:413});chunks.push(value)}}finally{reader.releaseLock()}}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw Error('请求 JSON 无效')}
}
async function run(){
 if(url.pathname==='/api/health')return json(res,200,health);
 if(url.pathname==='/api/tmall-browser')return json(res,409,{error:message});
/* WORKSPACE_ROUTES */
 if(url.pathname==='/api/site/overview'&&req.method==='GET'){
   const items=[platform.agents(),platform.goals(),platform.runs(),platform.workforce.view(),platform.sources.view(),platform.knowledge.view(),workspaces.list(),platform.integrations.view(),platform.images.view(),platform.flows.view(),platform.connectors.view()];
   return json(res,200,{health,items});
 }
 if(url.pathname==='/api/site/pump'&&req.method==='POST'){
   if(!req.headers['x-workspace-id'])return json(res,400,{error:'请选择空间。'});
   await platform.pump();
   await platform.images.pump();
   if(workspaceId==='default'){
    const live=rooms.filter(r=>!r.paused&&r.queue.length);for(const r of live)await tickRoom(r);if(live.length)await saveRooms();
    const active=tasks.filter(t=>t.status==='running');for(const t of active)await tick(t);if(active.length)await save();
   }
   return json(res,200,{ok:true});
 }
/* APPLICATION_ROUTES */
}
await run();return result;
}
