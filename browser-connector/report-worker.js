import {reportEntries,reportSelectors} from './report-sites.js';
import {reportGrant} from './report-grant.js';
import {openReportTab,reportTabCommand} from './report-tabs.js';
import {reportError} from './report-errors.js';
import {reportGroupResult} from './report-groups.js';

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const denied=()=>{throw reportError('report_grant');};
const valid=(grant,site)=>grant.sites.some(row=>row.site===site);
const confirming=new Set();
const opening=new Map();

// Opening a DMP tab starts work immediately, including for older workbenches.
// A concurrent check joins that same operation. Nothing from the landing
// page is returned, and a receipt still requires a current manual lease.
function begin(grant,command,key,verify){
 const job={phase:'opening',lease:command.lease,controller:new AbortController()};
 const authorize=async()=>{
  await verify();
  if(opening.get(key)!==job)denied();
 };
 opening.set(key,job);
 job.done=reportTabCommand(grant,command,{authorize,signal:job.controller.signal,report:phase=>{job.phase=phase;}})
  .catch(()=>({condition:'unavailable'})).finally(()=>{
   if(opening.get(key)===job)opening.delete(key);
  });
 return job;
}

// The workbench sees only grants and the projected report, never tab IDs,
// login pages, account information, or provider session material.
export async function reportMessage(cmd,sender){
 const grant=await reportGrant(cmd,sender);
 if(['authorize','revoke'].includes(cmd.action))return grant;
 if(cmd.action==='status')return {
  pluginVersion:chrome.runtime.getManifest?.().version,
  dmpNavigation:true,pending:grant.pending,device:grant.device,approval:grant.approval,
  sites:grant.sites.map(({site})=>({site,savedAt:grant.authorizedAt,...(grant.supervised?{supervised:true,monitored:true}:{})}))
 };
 const {site,command}=cmd;
 if(!valid(grant,site)||cmd.approval!==grant.approval)denied();
 const dmp=site==='dmp'&&grant.sites.some(row=>row.site===site&&row.endpoint===reportEntries.dmp);
 const key=JSON.stringify([grant.scope,grant.workspace,grant.tabId,grant.documentId,grant.approval,site]);
 const verify=async()=>{
  const current=await reportGrant(cmd,sender);
  if(!valid(current,site)||current.approval!==grant.approval)denied();
 };
 if(cmd.action==='open'){
  if(grant.supervised&&cmd.supervised===true&&uuid(cmd.lease)){
   return reportTabCommand(grant,{op:'signIn',site,session:cmd.lease},{authorize:verify});
  }
  const answer=await openReportTab(grant,site,cmd.lease);
  if(!dmp)return answer;
  await verify();
  const selector=reportSelectors.includes(cmd.selector)?cmd.selector:'默认报表';
  begin(grant,{site,op:'check',lease:uuid(cmd.lease)?cmd.lease:undefined,selector},key,verify);
  return {...answer,automatic:true};
 }
 if(cmd.action!=='command'||!command||command.site!==site)throw reportError('report_request');
 const receiptKey='reportReceipt:'+JSON.stringify([grant.scope,grant.workspace,grant.tabId,site]);
 const {op,lease}=command;
 if(op==='cancelCheck'||dmp&&op==='progress'){
  if(!uuid(lease))throw reportError('report_lease');
  if(op==='cancelCheck')await reportGroupResult(grant,command);
  const job=opening.get(key);
  if(!job||job.lease!==lease)return {phase:'idle'};
  if(op==='cancelCheck'){job.controller.abort();opening.delete(key);}
  return {phase:job.phase};
 }
 if(op==='confirm'){
  if(!uuid(lease)||!uuid(command.receipt)||confirming.has(receiptKey))throw reportError('report_lease');
  confirming.add(receiptKey);
  try{
   const record=(await chrome.storage.session.get(receiptKey))[receiptKey];
   if(!record||record.approval!==grant.approval||record.doc!==grant.documentId||
      record.lease!==lease||record.receipt!==command.receipt||record.until<=Date.now())throw reportError('report_lease');
   await chrome.storage.session.remove(receiptKey);
   await reportGroupResult(grant,command);
   return {savedAt:record.savedAt,...(record.samePopup?{samePopup:true}:{})};
  }finally{confirming.delete(receiptKey);}
 }
 if(op==='check'&&!uuid(lease))throw reportError('report_lease');
 let result;
 if(op==='check'&&command.supervised===true&&grant.supervised){
  result=await reportTabCommand(grant,{op:'signInCheck',site,session:lease},{authorize:verify});
 }else if(dmp&&op==='check'){
  const job=opening.get(key)||begin(grant,command,key,verify);
  if(job.lease&&job.lease!==lease)throw reportError('report_lease');
  result=await job.done;
  if(job.controller.signal.aborted)throw reportError('report_lease');
 }else{
  result=await reportTabCommand(grant,command,{authorize:verify});
 }
 // A tab may have changed workspaces while waiting for a dashboard to load.
 await verify();
 if(op!=='check'||result.condition!=='ok')return result;
 const receipt=crypto.randomUUID();
 await chrome.storage.session.set({[receiptKey]:{doc:grant.documentId,approval:grant.approval,
  ...(result.samePopup===true?{samePopup:true}:{}),
  receipt,lease,until:Date.now()+60000,savedAt:new Date().toISOString()}});
 return {condition:'ok',receipt,...(result.section?{section:result.section}:{})};
}
