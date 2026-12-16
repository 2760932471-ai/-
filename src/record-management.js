// Reversible, workspace-scoped removal. Objects leave the active collections
// entirely, so executors, model routing and new plans cannot discover them.
// Only summary fields are returned to a client. History and task files keep
// their original IDs and provenance.
import {randomUUID} from 'node:crypto';

const kinds={
 goals:'任务',employees:'数字员工',models:'对话模型','images/models':'图片模型',
 'flows/templates':'任务流',connectors:'连接器',sources:'资料来源',materials:'商品素材',
 'integrations/stores':'店铺',methods:'分析技能',library:'收录方法'
};
const collections={'flows/templates':'flowTemplates','images/models':'imageModels',
 'integrations/stores':'stores',methods:'analysisMethods',library:'discoveredSkills'};
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const moment=()=>new Date().toISOString();
const live=status=>['queued','pending','running','submitting','processing','testing'].includes(status);
const activeGoal=g=>g.stage!=='completed';
const running=g=>g.flow?.status==='planning_running'||g.flow?.nodes?.some(n=>n.status==='running')||
 g.runtime?.status==='running'||g.flow?.modelCalls?.some(c=>c.status==='running');
const jobs=(d,match)=>[...(d.runs||[]),...(d.imageJobs||[]),...(d.storeOperations||[]),...(d.channelListings||[])]
 .some(job=>live(job.status)&&match(job));
const label=row=>String(row.name||row.displayTitle||row.title||row.text||row.model||row.shopName||'未命名').slice(0,160);
const snapshot=({token,kind,id,name,deletedAt})=>({token,kind,id,name,deletedAt,type:kinds[kind]});
const revision=(kind,row)=>(kind==='goals'||kind==='methods'?row.version:row.revision)??1;
function locate(d,kind,id){
 if(!Object.hasOwn(kinds,kind)||!id)fail('此项不支持删除。',404);
 let field=collections[kind]||kind;
 if(kind==='connectors'){
  if(id==='search')return {field:'searchConfig',rows:d.searchConfig?[d.searchConfig]:[]};
  if(d.externalSkills?.some(row=>row.id===id))field='externalSkills';
 }
 if(kind==='images/models'&&!d.imageModels&&d.imageConfig){
  d.imageModels=[{...d.imageConfig,id:'image-default'}];
  d.defaultImageModelId??='image-default';
  delete d.imageConfig;
 }
 return {field,rows:(d[field]||[]).filter(row=>row.id===id)};
}
function assertRemovable(d,kind,id,row){
 const ref=(found,what='使用')=>{if(found)fail('「'+label(found)+'」正在'+what+'此项，请先调整关联或结束任务。');};
 const assigned=fn=>ref(d.goals.find(g=>activeGoal(g)&&fn(g)));
 if(kind==='goals'){
  if(running(row)||jobs(d,j=>j.goalId===id))fail('任务仍有步骤在执行，请先暂停并等待本轮调用结束。');
  return;
 }
 if(row.syncing||jobs(d,j=>j.agentId===id||j.config?.id===id||j.config?.model?.id===id||j.storeId===id))
  fail('此项正在同步、测试或执行，请等待本轮调用结束。');
 if(kind==='employees'){
  assigned(g=>g.assignedEmployeeId===id||g.members?.includes(id)||g.flow?.nodes?.some(n=>n.assignment?.employeeId===id));
  ref(d.flowTemplates?.find(t=>t.nodes.some(n=>n.assignment?.employeeId===id||n.employeeId===id)));
 }
 if(kind==='models'){
  ref(d.employees.find(e=>e.modelId===id),'使用');
  if(d.flowSettings?.reviewModelId===id)fail('这是独立复核模型。请在总控执行设置中先更换复核模型。');
  if(d.flowSettings?.modelId===id)fail('这是指定的分析模型。请先切换到自动分工或选择其他默认模型。');
  assigned(g=>g.flow?.reviewRoute?.id===id||g.planningModelId===id||g.chatModelId===id||g.flow?.model?.modelId===id||
   g.flow?.model?.id===id||g.flow?.nodes?.some(n=>n.model?.modelId===id&&n.status!=='succeeded'));
 }
 if(kind==='images/models'){
  assigned(g=>g.flow?.nodes?.some(n=>n.imageModel?.id===id&&n.status!=='succeeded'));
 }
 if(kind==='connectors'||kind==='methods'){
  const keys=new Set([id,...(row.tools||[]).map(t=>t.id).filter(Boolean)]);
  ref(d.connectors?.find(c=>c.executorId===id),'关联');
  ref(d.employees.find(e=>e.skillIds?.some(key=>keys.has(key))));
  ref(d.flowTemplates?.find(t=>t.nodes.some(n=>keys.has(n.capability))));
  if(kind==='methods')ref(d.analysisMethods?.find(m=>m.id!==id&&m.baseId===id),'引用');
  assigned(g=>g.flow?.plan?.dispatch?.siteId===id||g.flow?.nodes?.some(n=>keys.has(n.capability))||
   g.flow?.plan?.dispatch?.reportSites?.some(site=>site.id===id));
 }
 if(kind==='sources')ref(d.materials.find(m=>m.sourceId===id),'引用');
 if(kind==='materials')assigned(g=>g.references?.some(r=>r.id===id));
 if(kind==='integrations/stores'){
  assigned(g=>g.storeConnectionId===id);
  if(d.storeOperations?.some(o=>o.storeId===id&&['unknown','awaiting_confirmation'].includes(o.status)))fail('该店铺还有未核实的操作，请先回查结果。');
 }
}

function assertRestore(d,entry){
 const {field,id,kind,rows}=entry;
 const row=rows.at(-1);
 if(locate(d,kind,id).rows.length)fail('相同标识的配置已经存在，请先核对当前配置。');
 if(kind==='materials'){
  if(!d.sources.some(s=>s.id===row.sourceId))fail('请先恢复这条素材的来源。');
  if(row.externalId&&d.materials.some(m=>m.sourceId===row.sourceId&&m.externalId===row.externalId))
   fail('该资料已经重新同步，请使用最新版本。');
 }
 if(kind==='employees'){
  if(row.modelId&&!d.models.some(m=>m.id===row.modelId))fail('请先恢复该岗位绑定的模型。');
  if(row.recipeId&&d.employees.some(e=>e.recipeId===row.recipeId))fail('该工作包已重新安装，请检查岗位目录。');
 }
 if(kind==='methods'&&row.baseId?.startsWith('analysis.custom_')&&
    !d.analysisMethods?.some(m=>m.id===row.baseId&&m.version===row.baseVersion))
  fail('请先恢复该分析技能引用的基础版本。');
 if(kind==='methods'&&d.analysisMethods?.some(m=>m.name===row.name))fail('当前空间已有同名分析技能。');
 if(kind==='library'&&d.discoveredSkills?.some(m=>m.source===row.source))fail('该方法已经重新收录。');
 if(kind==='connectors'&&row.executorId&&!d.connectors?.some(c=>c.id===row.executorId))fail('请先恢复该网站关联的执行浏览器。');
 if(['models','imageModels','stores'].includes(field)&&(d[field]||[]).some(r=>row.name&&r.name===row.name))
  fail('已有同名配置，请先修改名称。');
 if(kind==='integrations/stores'&&d.stores?.some(s=>s.platform===row.platform&&s.shopId===row.shopId))fail('这家店铺已有连接。');
}

export function createRecordManagement({transaction,getData,getBrowser}){
 const list=()=>structuredClone((getData().recordBin||[]).map(snapshot));
 async function remove(kind,id,input={}){
  const result=await transaction(d=>{
   const {field,rows}=locate(d,kind,id),row=rows.at(-1);
   if(!row)fail('当前工作空间中已没有此项，请刷新列表。',404);
   if(input.revision!==revision(kind,row)||kind==='goals'&&((input.titleRevision||0)!==(row.titleRevision||0)||
     input.updatedAt!==undefined&&input.updatedAt!==row.updatedAt))fail('记录已变化，请刷新并重新确认。');
   assertRemovable(d,kind,id,row);
   const entry={token:randomUUID(),id,kind,field,name:id==='search'?'网页搜索':label(row),deletedAt:moment(),rows};
   if(field==='searchConfig')delete d.searchConfig;
   else d[field]=d[field].filter(r=>r.id!==id);
   if(field==='employees'&&Object.hasOwn(d.employeeCodeSources||{},id)){
    entry.code=d.employeeCodeSources[id];
    delete d.employeeCodeSources[id];
   }
   if(field==='imageModels'){
    d.imageRevision=Math.max(d.imageRevision||0,row.revision);
    if(d.defaultImageModelId===id)delete d.defaultImageModelId;
   }
   (d.recordBin??=[]).unshift(entry);
   return snapshot(entry);
  });
  if(kind==='goals')await getBrowser?.()?.abandon?.(id);
  return result;
 }
 function restore(token){
  return transaction(d=>{
   const entry=d.recordBin?.find(item=>item.token===token);
   if(!entry)fail('回收站中找不到此项。',404);
   assertRestore(d,entry);
   const {field,rows,kind,id}=entry,row=rows.at(-1);
   // A configuration may have been replaced or its credentials rotated.
   // Restoring does not revive a previous connection test or a paid job.
   if(['models','images/models','connectors','integrations/stores'].includes(kind)){
    delete row.lastTest;
    delete row.lastTrial;
    if(field==='stores')delete row.connection;
    row.revision=field==='imageModels'
     ?(d.imageModels||[]).reduce((n,m)=>Math.max(n,m.revision),Math.max(d.imageRevision||0,row.revision))+1
     :(row.revision||1)+1;
   }
   // A form opened before deletion can't replace a restored configuration.
   // Keep document versions and method history stable for past citations.
   if(['employees','sources','flows/templates'].includes(kind)){
    row.revision=(row.revision||1)+1;
    row.updatedAt=moment();
   }
   if(kind==='goals'){
    if(activeGoal(row)&&row.stage!=='review')row.paused=true;
    row.updatedAt=moment();
    row.titleRevision=(row.titleRevision||0)+1;
   }
   if(field==='searchConfig')d.searchConfig=row;
   else if(kind==='goals')(d[field]??=[]).unshift(row);
   else (d[field]??=[]).push(...rows);
   if(entry.code!==undefined)(d.employeeCodeSources??={})[id]=entry.code;
   d.recordBin=d.recordBin.filter(item=>item.token!==token);
   return {...snapshot(entry),paused:kind==='goals'&&!!row.paused};
  });
 }
 function renameGoal(id,input){
  return transaction(d=>{
   const row=d.goals.find(g=>g.id===id);
   if(!row)fail('找不到该任务。',404);
   if(input.revision!==row.version||(input.titleRevision||0)!==(row.titleRevision||0))fail('任务已更改，请重新打开。');
   const title=typeof input.name==='string'?input.name.trim():'';
   if(!title||title.length>160||/[\p{Cc}\p{Cf}]/u.test(title))fail('任务名称应为 1 至 160 个字的单行文字。',400);
   if(title===row.text)delete row.displayTitle;else row.displayTitle=title;
   row.titleRevision=(row.titleRevision||0)+1;
   row.updatedAt=moment();
   return {id,name:title,titleRevision:row.titleRevision};
  });
 }
 function checkWorkspace(){
  const d=getData();
  if(d.goals.some(running)||jobs(d,()=>true)||d.sources.some(s=>s.syncing))fail('工作空间还有任务在执行，请在运行结束后再删除。');
 }
 return {list,remove,restore,renameGoal,checkWorkspace};
}

// Shared by the HTTP server and the standalone preview. Other routes,
// notably knowledge deletion and manual browser ownership, keep their policies.
export function recordRoute(route,method,workspaces,platform){
 if(route==='workspaces/recycle'&&method==='GET')return ()=>workspaces.deleted();
 const space=route.match(/^workspaces\/([\w-]+)(\/restore)?$/);
 if(space&&method===(space[2]?'POST':'DELETE'))return input=>workspaces[space[2]?'restore':'remove'](space[1],input);
 if(!platform)return;
 if(route==='recycle'&&method==='GET')return ()=>platform.records.list();
 const restore=route.match(/^recycle\/([\w-]+)\/restore$/);
 if(restore&&method==='POST')return ()=>platform.records.restore(restore[1]);
 const title=route.match(/^goals\/([\w-]+)\/title$/);
 if(title&&method==='PUT')return input=>platform.records.renameGoal(title[1],input);
 if(method!=='DELETE')return;
 const slash=route.lastIndexOf('/'),kind=route.slice(0,slash),id=route.slice(slash+1);
 if(Object.hasOwn(kinds,kind)&&/^[\w.-]{1,200}$/.test(id))return input=>platform.records.remove(kind,id,input);
}
