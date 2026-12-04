import {randomUUID} from 'node:crypto';
import {activeBrowserConnection} from '../browser-connection.js';
import {buildExpectedAppliedRows} from '../../public/cdp-preview-rules.js';
import {registerArtifact} from '../artifact-reviews.js';

const leaseMs=5*60*1000;
function conflict(message){throw Object.assign(new Error(message),{status:409});}
function sameList(left,right){
 return Array.isArray(left)&&left.length===right.length&&
  JSON.stringify([...left].sort())===JSON.stringify([...right].sort());
}
function conditionKeys(conditions){
 return conditions.map(({field,operator,value})=>JSON.stringify([field,operator,value]));
}

function checkedReceipt(raw,request){
 if(!raw||!Array.isArray(raw.conditions)||raw.conditions.some(c=>!c||typeof c!=='object')||
  !sameList(conditionKeys(raw.conditions),conditionKeys(request.conditions)))conflict('浏览器回读的筛选条件与任务不一致，请重新核对。');
 const rows=buildExpectedAppliedRows(request.mapping,request.conditions);
 if(!sameList(raw.appliedRows,rows))conflict('页面生效条件与预期不一致，请检查连接器的条件映射。');
 if(!Number.isSafeInteger(raw.count)||raw.count<0)conflict('页面没有返回可核实的预览人数。');
 if(raw.dataUpdatedAt!==null&&(typeof raw.dataUpdatedAt!=='string'||!raw.dataUpdatedAt.trim()||raw.dataUpdatedAt.length>160))conflict('数据更新时间格式无效。');
 const observed=typeof raw.observedAt==='string'?Date.parse(raw.observedAt):NaN;
 if(!Number.isFinite(observed))conflict('浏览器未提供有效的预览时间。');
 return {conditions:request.conditions,appliedRows:[...raw.appliedRows],count:raw.count,dataUpdatedAt:raw.dataUpdatedAt,observedAt:new Date(observed).toISOString(),receivedAt:new Date().toISOString(),
  connectionName:request.connectionName,connectionId:request.connectionId,connectionRevision:request.connectionRevision,requestId:request.id};
}

function reportBody(receipt){
 return ['预览人数：'+receipt.count+' 人','生效条件（全部满足）：',...receipt.appliedRows.map(row=>'• '+row),
  '数据更新时间：'+(receipt.dataUpdatedAt||'页面未提供'),'预览时间：'+receipt.observedAt,
  '证据来自浏览器读回的筛选条件和汇总人数；成员名单尚未逐人核对。'].join('\n');
}

export function assertCdpDelivery(goal,node,contract){
 const receipt=node.cdpReceipt,conditions=contract?.decision?.cdpPreview?.conditions;
 const file=goal.artifacts.find(a=>a.version===goal.version&&a.status!=='superseded'&&node.artifactIds?.includes(a.id)&&a.taskId===node.id);
 if(!receipt||!Array.isArray(conditions)||!sameList(conditionKeys(receipt.conditions),conditionKeys(conditions))||
  file?.browserRequestId!==receipt.requestId||file.body!==reportBody(receipt))conflict('CDP 预览交付与本次条件或浏览器回执不一致。');
}

export function handleCdpBrowserAction(data,goal,input){
 const node=goal.flow.nodes.find(n=>n.id===input.nodeId&&n.capability==='cdp.preview');
 if(!node||typeof input.requestId!=='string'||!/^[-\w]{8,100}$/.test(input.requestId))conflict('无效的 CDP 预览步骤或请求编号。');
 if(input.kind==='finishCdpPreview'&&node.status==='succeeded'&&node.cdpReceipt?.requestId===input.requestId)return false;
 if(node.status!=='needs_input'||!node.runId||goal.stage==='completed'||goal.flow.refreshNodes?.length)conflict('任务状态已变化，请刷新后再执行预览。');
 const run=data.runs.find(r=>r.id===node.runId&&r.goalId===goal.id&&r.goalVersion===goal.version);
 if(!run)conflict('预览步骤需要重新运行。');
 const contract=goal.flow.plan?.contract?.decision?.cdpPreview;
 if(!contract?.conditions?.length||contract.question)conflict('请先明确本次预览的筛选条件。');
 const current=activeBrowserConnection(data);
 const request=node.browserRequest,live=request?.runId===node.runId&&request.planVersion===goal.flow.version&&Date.parse(request.expiresAt)>Date.now();
 const sameConnection=current&&current.id===request?.connectionId&&current.revision===request?.connectionRevision;
 const attempts=(run.trace??=[]);
 if(input.kind==='startCdpPreview'){
  if(!current)conflict('请先在连接器中启用本工作空间的 CDP 预览连接。');
  if(live&&sameConnection){
   if(request.id===input.requestId)return false;
   conflict('已有浏览器正在执行此次预览，请等待回执或在请求到期后重试。');
  }
  if(attempts.some(a=>a.requestId===input.requestId))conflict('此请求已结束，请重新发起预览。');
  buildExpectedAppliedRows(current.mapping,contract.conditions);
  if(attempts.some(a=>a.phase==='browser_start')){
   if(goal.flow.calls>=goal.flow.policy.maxCalls)conflict('本轮调用次数已用完，请重新规划。');
   goal.flow.calls++;
  }
  const startedAt=new Date().toISOString();
  node.browserRequest={id:input.requestId,runId:node.runId,planVersion:goal.flow.version,connectionId:current.id,connectionName:current.name,connectionRevision:current.revision,
   endpoint:current.endpoint,mapping:current.mapping,conditions:contract.conditions,startedAt,expiresAt:new Date(Date.now()+leaseMs).toISOString()};
  attempts.push({phase:'browser_start',requestId:input.requestId,connectionId:current.id,revision:current.revision,at:startedAt});
  return;
 }
 if(input.kind==='failCdpPreview'&&!request&&attempts.some(a=>a.phase==='browser_failed'&&a.requestId===input.requestId))return false;
 if(!live||request.id!==input.requestId||!sameConnection)conflict('预览请求或连接配置已变化，请重新发起预览。');
 const at=new Date().toISOString();
 if(input.kind==='failCdpPreview'){
  const message=typeof input.error==='string'&&input.error.trim()?input.error.trim().slice(0,300):'浏览器没有返回有效预览。';
  node.error=message;node.missing=[message];run.error=message;
  attempts.push({phase:'browser_failed',requestId:request.id,at,error:message});delete node.browserRequest;
  return message;
 }
 const receipt=checkedReceipt(input.receipt,request);
 const file={id:randomUUID(),version:goal.version,goalId:goal.id,taskId:node.id,runId:node.runId,status:'draft',
  agent:'taskflow',agentName:node.title,browserRequestId:request.id,title:'CDP 人群预览结果',body:reportBody(receipt),evidence:current.name+' · 浏览器预览回执'};
 Object.assign(node,{cdpReceipt:receipt,status:'succeeded',finishedAt:at,error:null,missing:[]});delete node.browserRequest;delete node.failureKind;
 registerArtifact(goal,file,{producerId:node.id});
 node.artifactIds.push(file.id);
 const summary='CDP 已预览，符合条件的共 '+receipt.count+' 人。';
 Object.assign(run,{status:'succeeded',error:null,finishedAt:at,result:{status:'succeeded',summary,missing:[],artifacts:[file]}});
 delete run.failureKind;
 attempts.push({phase:'browser_receipt',requestId:request.id,at,count:receipt.count});
 return summary;
}
