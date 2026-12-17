import {reportOrigin} from './report-tabs.js';
import {allReportSites} from './report-sites.js';
import {reportError} from './report-errors.js';
import {revokeReportGroups} from './report-groups.js';

// Chrome host permission is shared by the extension. A separate grant limits
// it to a workbench scope, a workspace instance and the approved report URLs.
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const invalid=()=>{throw reportError('report_request');};
const expired=()=>{throw Error('确认请求已失效，请返回工作台重新连接。');};
function reportSite(row){
 const {site,endpoint,epoch}=row||{};
 const origin=reportOrigin(site,endpoint);
 if(!origin||origin==='https://login.ecbis.cn'||(!uuid(epoch)&&epoch!=='first'))invalid();
 return {site,endpoint,epoch};
}
function context(cmd,sender){
 const {workspace,plan}=cmd;
 const {id:tabId,windowId,incognito}=sender.tab||{};
 if(sender.frameId!==0||incognito||!Number.isInteger(tabId)||!Number.isInteger(windowId)||!sender.documentId||
    typeof workspace!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(workspace)||
    !uuid(plan?.id)||!Array.isArray(plan.sites)||plan.sites.length>allReportSites.length)invalid();
 let page;
 try{page=new URL(sender.url);}catch{invalid();}
 const supported=page.protocol==='https:'&&(page.hostname.endsWith('.app.github.dev')||
  page.hostname==='2760932471-ai.github.io'&&page.pathname.startsWith('/-/'))||
  page.protocol==='http:'&&['localhost','127.0.0.1'].includes(page.hostname);
 if(!supported||page.username||page.password){
  if(cmd.action==='status')return;
  invalid();
 }
 const scope=page.origin+page.pathname;
 const sites=plan.sites.map(reportSite);
 if(new Set(sites.map(row=>row.site)).size!==sites.length)invalid();
 return {scope,workspace,tabId,windowId,documentId:sender.documentId,sites,planId:plan.id};
}
const key=grant=>'reportGrant:'+JSON.stringify([grant.scope,grant.workspace,grant.planId]);
const granted=(record,row)=>record?.sites?.some(r=>r.site===row.site&&r.epoch===row.epoch&&r.endpoint===row.endpoint);
const pattern=value=>{
 const url=new URL(value);
 return url.protocol+'//'+url.hostname+'/*';
};
function currentWorkbench(){
 return {scope:location.origin+location.pathname,workspace:sessionStorage.getItem('workspaceId')||'default'};
}
async function verify({tabId,documentId,scope,workspace}){
 const [current]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:currentWorkbench}).catch(()=>[]);
 if(current?.result?.scope!==scope||current.result.workspace!==workspace)
  throw reportError('report_workspace');
}
const pendingKey=grant=>'current:'+key(grant);
const requestKey=id=>'reportRequest:'+id;
const reviewUrl=id=>chrome.runtime.getURL('report-authorize.html')+'?request='+id;
async function reviewing(grant,id){
 const name=pendingKey(grant);
 if(!uuid(id)||(await chrome.storage.session.get(name))[name]!==id)return false;
 const item=(await chrome.storage.session.get(requestKey(id)))[requestKey(id)];
 if(!item||item.expires<=Date.now())return false;
 if(item.reviewTab===undefined)return true;
 try{
  const tab=await chrome.tabs.get(item.reviewTab);
  return !tab.url||tab.url===reviewUrl(id);
 }catch{return false;}
}
async function forgetRequest(grant){
 const name=pendingKey(grant);
 const id=(await chrome.storage.session.get(name))[name];
 if(id){
  await chrome.storage.session.remove(requestKey(id));
  await chrome.storage.session.remove(name);
 }
}
// Serialize review and revocation so a cancelled prompt cannot later replace
// another approval. No browser read waits in this queue.
let pending=Promise.resolve();
function update(fn){
 const next=pending.then(fn);
 pending=next.catch(()=>{});
 return next;
}
export async function reportGrant(cmd,sender){
 const grant=context(cmd,sender);
 if(!grant)return {sites:[]};
 const name=key(grant);
 if(cmd.action==='authorize'){
  if(!grant.sites.length||cmd.site&&!grant.sites.some(row=>row.site===cmd.site))invalid();
  const approval=crypto.randomUUID();
  const workspaceName=typeof cmd.workspaceName==='string'?cmd.workspaceName.trim().slice(0,60):'';
  await update(async()=>{
   await forgetRequest(grant);
   const record=(await chrome.storage.local.get(name))[name];
   const selected=grant.sites.filter(r=>cmd.site===r.site||granted(record,r)).map(r=>r.site);
   const request={...grant,approval,workspaceName,selected,expires:Date.now()+300000};
   await chrome.storage.session.set({[pendingKey(grant)]:approval,[requestKey(approval)]:request});
  });
  await chrome.tabs.create({windowId:grant.windowId,url:reviewUrl(approval),active:true});
  return {confirmationRequired:true,approval};
 }
 if(cmd.action==='revoke'){
  return update(async()=>{
   await forgetRequest(grant);
   const previous=(await chrome.storage.local.get(name))[name];
   if(previous)await chrome.storage.local.set({[name]:{device:previous.device,sites:[]}});
   await revokeReportGroups(previous?.approval);
   return {revoked:true};
  });
 }
 if(!['status','open','command'].includes(cmd.action))invalid();
 const review=cmd.action==='status'&&cmd.pending?{pending:await reviewing(grant,cmd.pending)}:{};
 const record=(await chrome.storage.local.get(name))[name];
 if(!record?.sites?.length)return {sites:[],...review};
 if(!await chrome.permissions.contains({origins:[pattern(grant.scope)]})){
  if(cmd.action!=='status')throw reportError('report_permission');
  return {sites:[],...review};
 }
 const sites=[];
 for(const row of grant.sites){
  if(!granted(record,row))continue;
  if(await chrome.permissions.contains({origins:[pattern(row.endpoint)]}))sites.push(row);
  else if(cmd.action!=='status'&&row.site===cmd.site)throw reportError('report_permission');
 }
 if(!sites.length)return {sites:[],...review};
 await verify(grant);
 return {...grant,...review,sites,device:record.device,approval:record.approval,authorizedAt:record.authorizedAt,
  ...(record.supervised===true?{supervised:true,...(record.priceRange===true?{priceRange:true}:{})}:{})};
}

export async function reportApproval(cmd,sender){
 return update(async()=>{
  const id=cmd.id;
  if(!uuid(id)||sender.url!==reviewUrl(id)||sender.frameId!==0||sender.tab?.incognito||
     !Number.isInteger(sender.tab?.id)||!sender.documentId)expired();
  const name=requestKey(id);
  const request=(await chrome.storage.session.get(name))[name];
  if(!request||request.approval!==id||request.expires<=Date.now()||sender.tab.windowId!==request.windowId||
     request.reviewTab!==undefined&&(sender.tab.id!==request.reviewTab||sender.documentId!==request.reviewDoc))expired();
  if(cmd.action==='review'){
   request.reviewTab=sender.tab.id;
   request.reviewDoc=sender.documentId;
   await chrome.storage.session.set({[name]:request});
   const sites=request.sites.map(({site,endpoint})=>({site,endpoint,origin:pattern(endpoint),
    name:allReportSites.find(row=>row.site===site).name,selected:request.selected.includes(site)}));
   return {scope:request.scope,workspace:request.workspace,workspaceName:request.workspaceName,origin:pattern(request.scope),sites};
  }
  if(!request.reviewDoc||!['approve','cancel'].includes(cmd.action))expired();
  if(cmd.action==='approve'){
   if(!Array.isArray(cmd.sites)||!cmd.sites.length||cmd.sites.length>request.sites.length)invalid();
   const sites=request.sites.filter(row=>cmd.sites.includes(row.site));
   if(sites.length!==cmd.sites.length)invalid();
   const origins=[pattern(request.scope),...sites.map(row=>pattern(row.endpoint))];
   if(!await chrome.permissions.contains({origins}))throw Error('请允许 Chrome 扩展访问工作台和所选的报表网站。');
   await verify(request);
   const grantName=key(request);
   const previous=(await chrome.storage.local.get(grantName))[grantName];
   await chrome.storage.local.set({[grantName]:{sites,device:previous?.device||crypto.randomUUID(),
    authorizedAt:new Date().toISOString(),approval:id,supervised:cmd.supervised===true,
    ...(cmd.supervised===true&&cmd.priceRange===true&&sites.some(row=>row.site==='sycm')?{priceRange:true}:{})}});
   await revokeReportGroups(previous?.approval);
  }
  await forgetRequest(request);
  try{await chrome.tabs.update(request.tabId,{active:true});}catch{}
  return {approved:cmd.action==='approve'};
 });
}
