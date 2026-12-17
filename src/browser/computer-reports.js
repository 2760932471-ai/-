import {createHash,randomUUID} from 'node:crypto';
import {mkdir,lstat,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createBrowserService} from './browser-sessions.js';
import {reportPreset} from './bookmarks.js';
import {reportIds} from './report-access.js';
import {reportSelectors} from './report-sites.js';

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const invalid=()=>{throw Object.assign(Error('本机报表请求无效或已过期，请重新连接。'),{status:409});};
const actions=['start','login','taobao','homepage','landing','input','frame','finish','cancel'];

async function folder(path){
 await mkdir(path,{recursive:true,mode:0o700});
 const stat=await lstat(path);
 if(!stat.isDirectory()||process.platform!=='win32'&&(stat.mode&0o077))invalid();
 return path;
}
export function computerPlan(plan){
 if(!uuid(plan?.id)||!Array.isArray(plan.sites)||plan.sites.length>reportIds.length||
    new Set(plan.sites.map(s=>s.site)).size!==plan.sites.length)invalid();
 const sites=plan.sites.map(({site,endpoint,loginUrl,epoch})=>{
  if(!reportIds.includes(site)||!uuid(epoch)&&epoch!=='first'||!loginUrl)invalid();
  const row=reportPreset(site,endpoint,loginUrl);
  return {site,endpoint:row.endpoint,loginUrl:row.loginUrl,epoch};
 });
 if(plan.key!==hash([plan.id,sites]))invalid();
 return {id:plan.id,sites,key:plan.key};
}

// A separate store per workbench origin and random workspace identity, and
// a separate grant per provider. No cloud path, shell argument, script,
// account value or arbitrary target URL is accepted as a task command.
export async function createComputerReports({root,origin,plan,openSession,headed=false,clock=Date.now,readTtl=90000}){
 plan=computerPlan(plan);
 const base=await folder(join(await folder(root),hash([origin,plan.id])));
 const identity=join(base,'device');
 let device;
 try{
  if(!(await lstat(identity)).isFile())invalid();
  device=await readFile(identity,'utf8');
  if(!uuid(device))invalid();
 }catch(error){
  if(error.code!=='ENOENT')throw error;
  device=randomUUID();
  await writeFile(identity,device,{flag:'wx',mode:0o600});
 }
 const slots=new Map();
 let closed=false,updating=false;
 const owner=randomUUID();
 function status(){
  const sites=[];
  return Promise.all([...slots.values()].map(async slot=>{
   const [row]=(await slot.ws.exchange({action:'status'},{owner})).sites;
   sites.push({site:row.site,savedAt:row.savedAt});
  })).then(()=>({sites,device,key:plan.key,headed}));
 }
 async function release(slot){
  const task=slot.read;
  if(!task)return;
  slot.read=null;
  clearTimeout(task.timer);
  // Revocation can arrive while a read is in flight. The public release
  // tool rejects concurrent calls, but close() also handles a busy reader.
  await task.api.close().catch(()=>{});
 }
 async function stop(slot){
  await release(slot);
  await slot.service.close();
 }
 async function configure(next){
  if(closed||updating||next.id!==plan.id)invalid();
  updating=true;
  try{
   const proposed=new Map(next.sites.map(item=>[item.site,item]));
   for(const site of reportIds){
    const info=proposed.get(site),old=slots.get(site);
    const key=info&&hash(info);
    if(old&&old.key===key)continue;
    if(old){
     slots.delete(site);
     await stop(old);
    }
    const parent=await folder(join(base,site));
    for(const name of await readdir(parent)){
     if(name!==key&&/^[0-9a-f]{64}$/.test(name))await rm(join(parent,name),{recursive:true,force:true});
    }
    if(!info)continue;
    const profile=reportPreset(site,info.endpoint,info.loginUrl);
    const service=createBrowserService({openSession,clock,desktopWindow:headed,fixedReports:[profile]});
    const ws=service.forWorkspace(await folder(join(parent,key)));
    slots.set(site,{profile,ws,service,key,prefix:'agent-browser-'+site+'-workbench_browser_'});
   }
   plan=next;
   return await status();
  }finally{updating=false;}
 }
 function slotFor(site){
  const slot=slots.get(site);
  if(!slot||closed||updating)invalid();
  return slot;
 }
 async function manual(input){
  const {action,site,sessionId,lease,frameId,includeFrame,previousFrameId}=input;
  if(!actions.includes(action)||!uuid(lease))invalid();
  const slot=slotFor(site);
  if(action!=='start'&&(slot.lease!==lease||slot.sessionId!==sessionId))invalid();
  const msg={action,site,sessionId,includeFrame:includeFrame===true,frameId,previousFrameId,
   entry:input.entry==='landing'?'landing':'login',input:input.input};
  const answer=await slot.ws.exchange(msg,{owner});
  if(slotFor(site)!==slot)invalid();
  if(action==='start'){
   slot.lease=lease;
   slot.sessionId=answer.sessionId;
   slot.receipt=null;
  }
  if(action==='finish'&&answer.saved){
   slot.receipt={id:randomUUID(),lease,until:clock()+60000};
   return {saved:true,receipt:slot.receipt.id};
  }
  return answer;
 }
 async function command(input){
  const {op,site,session,selector,scroll}=input;
  if(op==='configure')return configure(computerPlan(input.plan));
  const slot=slotFor(site);
  if(op==='confirm'){
   const receipt=slot.receipt;
   if(!receipt||input.receipt!==receipt.id||input.lease!==receipt.lease||clock()>=receipt.until)invalid();
   slot.receipt=null;
   const [record]=(await slot.ws.exchange({action:'status'},{owner})).sites;
   if(!record?.savedAt)invalid();
   return {savedAt:record.savedAt};
  }
  if(!uuid(session)||!['read','scroll','release'].includes(op))invalid();
  if(op==='release'){
   if(slot.read?.id===session)await release(slot);
   return {released:true};
  }
  if(!reportSelectors.includes(selector)||op==='scroll'&&!['up','down'].includes(scroll))invalid();
  if(op==='read'){
   if(slot.read)invalid();
   slot.read={id:session,api:slot.ws.reports(),selector};
  }
  const task=slot.read;
  if(!task||task.id!==session||task.active||task.selector!==selector)invalid();
  task.active=true;
  clearTimeout(task.timer);
  try{
   const args=op==='read'?{sessionId:session,entryUrl:slot.profile.endpoint}:
    {sessionId:session,snapshotId:task.snapshotId,commandId:randomUUID(),action:'scroll',value:scroll};
   const result=await task.api.invoke(slot.prefix+(op==='read'?'snapshot':'action'),args,{reportGoal:selector});
   if(slot.read!==task||slots.get(site)!==slot)invalid();
   const page=result.structuredContent;
   task.snapshotId=page.snapshotId;
   if(page.blocked){
    await release(slot);
    return {condition:/需要登录或验证/.test(page.blocked)?'login':'empty'};
   }
   const section=page.title.split(' · ').at(-1);
   return {condition:'ok',tables:page.tables,url:page.url,section};
  }catch{
   if(slot.read===task)await release(slot);
   return {condition:'unavailable'};
  }finally{
   task.active=false;
   if(task===slot.read){
    task.timer=setTimeout(()=>release(slot).catch(()=>{}),readTtl);
    task.timer.unref?.();
   }else await task.api.close().catch(()=>{});
  }
 }
 await configure(plan);
 return {status,command,manual,async close(){
  closed=true;
  await Promise.allSettled([...slots.values()].map(stop));
  slots.clear();
 }};
}
