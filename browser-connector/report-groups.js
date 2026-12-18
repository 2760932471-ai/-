// A marker belongs to one approved workbench tab. Never infer ownership
// from a group's name, a domain or the currently focused Chrome window.
const key='reportTabGroups';
const markers={
 running:{color:'purple',title:'AI 正在采集 · 请勿关闭'},
 handoff:{color:'orange',title:'AI 等待你处理 · 请勿关闭'},
 login:{color:'orange',title:'AI 等待登录 · 请勿关闭'},
 popup:{color:'orange',title:'AI 待核对遮挡或弹窗 · 请勿关闭'},
 checked:{color:'orange',title:'AI 等待确认 · 请勿关闭'},
 closed:{color:'orange',title:'AI · 采集页面已关闭'},
 stopped:{color:'grey',title:'AI · 已停止浏览'},
 idle:{color:'grey',title:'AI · 本站浏览结束'}
};
const get=id=>chrome.tabs.get(id).catch(()=>null);
const local=(tab,windowId)=>tab&&!tab.incognito&&tab.windowId===windowId;
let queue=Promise.resolve();
// Multiple sites can share a workbench. Serialize only the short group
// mutations. A missing API, closed window or tab being dragged is harmless.
function change(apply){
 if(!chrome.tabGroups?.update||!chrome.tabs?.group)return;
 queue=queue.then(async()=>{
  const records=(await chrome.storage.session.get(key))[key]||{};
  if(await apply(records))await chrome.storage.session.set({[key]:records});
 }).catch(()=>{});
 return queue;
}
async function owned(record){
 const group=await chrome.tabGroups.get(record.id).catch(()=>null);
 const marker=markers[record.mode];
 return group&&group.windowId===record.windowId&&marker&&
  group.title===marker.title&&group.color===marker.color;
}
async function paint(record,mode){
 if(mode===record.mode)return;
 await chrome.tabGroups.update(record.id,markers[mode]);
 record.mode=mode;
}
async function stop(record){
 if(!await owned(record))return;
 await paint(record,'stopped');
 // A refreshed grant starts a new group. Detach only our workbench tab
 // so the previous workspace's report tabs stay in their own group.
 const tab=await get(record.workbench);
 if(local(tab,record.windowId)&&tab.groupId===record.id)await chrome.tabs.ungroup(tab.id);
}
function status(record){
 const active=Object.values(record.sites);
 return active.find(row=>row.mode!=='running')?.mode||active[0]?.mode||'idle';
}
const manual=op=>['signIn','signInCheck','check'].includes(op);
const token=command=>['check','cancelCheck','confirm'].includes(command.op)?command.lease:command.session;

// tabId is chosen inside the extension, after checking the live grant
// and matching the actual business page or a newly created report tab.
export function markReportTab(grant,command,tabId){
 const {tabId:workbench,windowId,approval,documentId}=grant;
 if(!approval||!Number.isInteger(tabId)||tabId===workbench)return;
 return change(async records=>{
  const [source,target]=await Promise.all([workbench,tabId].map(get));
  if(!local(source,windowId)||source.pendingUrl||!local(target,windowId))return;
  if(source.url){
   const from=new URL(source.url);
   if(from.origin+from.pathname!==grant.scope)return;
  }
  const origin=new URL(grant.sites.find(row=>row.site===command.site).endpoint).origin;
  const url=target.pendingUrl||target.url;
  if(url&&url!=='about:blank'&&new URL(url).origin!==origin)return;
  let record=records[workbench];
  if(record&&(record.approval!==approval||record.windowId!==windowId)){
   await stop(record);
   source.groupId=(await get(workbench))?.groupId;
   delete records[workbench];
   record=null;
  }
  if(record&&!await owned(record)){
   // Chrome may have discarded the group, or the user renamed it.
   delete records[workbench];
   record=null;
  }
  const ids=[source,target].filter(tab=>!tab.pinned&&tab.groupId===-1).map(tab=>tab.id);
  if(!record){
   if(!ids.length)return true;
   const id=await chrome.tabs.group({tabIds:ids,createProperties:{windowId}});
   record=records[workbench]={id,workbench,windowId,approval,documentId,sites:{}};
  }else if(ids.length)await chrome.tabs.group({groupId:record.id,tabIds:ids});
  if(record.documentId!==documentId){
   record.documentId=documentId;
   record.sites={};
  }
  // Released handoffs stay orange until the operator starts a new read.
  for(const [site,row] of Object.entries(record.sites))if(row.released)delete record.sites[site];
  record.sites[command.site]={token:token(command),tabId,mode:manual(command.op)?'handoff':'running'};
  await paint(record,status(record));
  return true;
 });
}

export function reportGroupResult(grant,command,condition){
 const {site,op}=command;
 if(condition==='ok'&&!manual(op))return;
 return change(async records=>{
  const record=records[grant.tabId],row=record?.sites[site];
  if(!row||record.approval!==grant.approval||record.documentId!==grant.documentId||
    row.token!==token(command)||!await owned(record))return;
  if(op==='release'){
   // The engine releases a site on a handoff too. Keep its orange cue.
   if(row.mode==='running')delete record.sites[site];
   else row.released=true;
  }else if(op==='cancelCheck'||op==='confirm'){
   delete record.sites[site];
  }else if(condition==='ok')row.mode='checked';
  else if(condition==='login'||condition==='popup')row.mode=condition;
  else if(row.mode!=='closed')row.mode='handoff';
  await paint(record,status(record));
  return true;
 });
}

export function revokeReportGroups(approval){
 if(!approval)return;
 return change(async records=>{
  for(const [id,record] of Object.entries(records)){
   if(record.approval!==approval)continue;
   await stop(record);
   delete records[id];
  }
  return true;
 });
}
export function reportTabRemoved(tabId){
 return change(async records=>{
  let changed=false;
  for(const [id,record] of Object.entries(records)){
   if(record.workbench===tabId){
    if(await owned(record))await paint(record,'stopped');
    delete records[id];
    changed=true;
   }else for(const row of Object.values(record.sites)){
    if(row.tabId!==tabId||!await owned(record))continue;
    row.mode='closed';
    await paint(record,status(record));
    changed=true;
   }
  }
  return changed;
 });
}
