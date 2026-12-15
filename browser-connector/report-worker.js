import {reportGrant} from './report-grant.js';
import {openReportTab,reportTabCommand} from './report-tabs.js';

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const denied=()=>{throw Error('请在当前工作空间连接 Chrome 插件，并勾选该报表网站。');};
const valid=(grant,site)=>grant.sites.some(row=>row.site===site);
const confirming=new Set();

// The workbench sees only grants and the projected report, never tab IDs,
// login pages, account information, or provider session material.
export async function reportMessage(cmd,sender){
 const grant=await reportGrant(cmd,sender);
 if(['authorize','revoke'].includes(cmd.action))return grant;
 if(cmd.action==='status')return {
  pending:grant.pending,device:grant.device,approval:grant.approval,
  sites:grant.sites.map(({site})=>({site,savedAt:grant.authorizedAt}))
 };
 const {site,command}=cmd;
 if(!valid(grant,site)||cmd.approval!==grant.approval)denied();
 if(cmd.action==='open')return openReportTab(grant,site);
 if(cmd.action!=='command'||!command||command.site!==site)denied();
 const receiptKey='reportReceipt:'+JSON.stringify([grant.scope,grant.workspace,grant.tabId,site]);
 const {op,lease}=command;
 if(op==='confirm'){
  if(!uuid(lease)||!uuid(command.receipt)||confirming.has(receiptKey))denied();
  confirming.add(receiptKey);
  try{
   const record=(await chrome.storage.session.get(receiptKey))[receiptKey];
   if(!record||record.approval!==grant.approval||record.doc!==grant.documentId||
      record.lease!==lease||record.receipt!==command.receipt||record.until<=Date.now())denied();
   await chrome.storage.session.remove(receiptKey);
   return {savedAt:record.savedAt};
  }finally{confirming.delete(receiptKey);}
 }
 if(op==='check'&&!uuid(lease))denied();
 const result=await reportTabCommand(grant,command);
 // A tab may have changed workspaces while waiting for a dashboard to load.
 const current=await reportGrant(cmd,sender);
 if(!valid(current,site)||current.approval!==grant.approval)denied();
 if(op!=='check'||result.condition!=='ok')return result;
 const receipt=crypto.randomUUID();
 await chrome.storage.session.set({[receiptKey]:{doc:grant.documentId,approval:grant.approval,
  receipt,lease,until:Date.now()+60000,savedAt:new Date().toISOString()}});
 return {condition:'ok',receipt};
}
