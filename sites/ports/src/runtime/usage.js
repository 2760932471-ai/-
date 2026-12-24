import {randomUUID,createHash} from 'node:crypto';
import {modelTransportInfo,modelFailureLabel} from '../workforce/model.js';

const finite=v=>Number.isFinite(v)&&v>=0&&v<=1e9;
const count=v=>Number.isSafeInteger(v)&&finite(v)?v:undefined;
const label=value=>typeof value==='string'?value.slice(0,120):undefined;
const money=v=>Math.round(v*1e9)/1e9;
const currencyCode=v=>typeof v==='string'&&/^[A-Z]{3}$/.test(v);
const stringify=JSON.stringify;
const hash=value=>createHash('sha256').update(value).digest('hex');

function receiptKey(modelId,rev,receipt){
 return typeof receipt==='string'&&/^[0-9a-zA-Z_.:-]{6,180}$/.test(receipt)
  ?hash(stringify([modelId,rev,receipt])):null;
}
// Values come from transport metadata or an explicit reconciliation, never
// model prose, generated JSON, tool arguments or image prompts.
export function chargeFor(units,price,bill){
 if(currencyCode(bill?.currency)&&finite(bill.amount))return {charge:'actual',currency:bill.currency,amount:bill.amount};
 if(currencyCode(price?.currency)){
  if(count(units.images)!==undefined&&finite(price.image))
   return {charge:'estimated',currency:price.currency,amount:money(units.images*price.image)};
  if(count(units.input)!==undefined&&count(units.output)!==undefined&&finite(price.input)&&finite(price.output))
   return {charge:'estimated',currency:price.currency,amount:money((price.input*units.input+price.output*units.output)/1e6)};
 }
 return {charge:'unknown',amount:null,currency:null};
}

export function createUsageLedger(store){
 const {clock,guard,transaction,inspect}=store;
 const event=(state,id,kind,info={})=>state.events.push({id,at:clock(),kind,info});
 const blocked=(state,id,rev)=>state.health.find(m=>m.model_id===id&&m.model_rev===rev);
 const byReceipt=(state,key)=>state.rows.find(r=>r.receipt===key);
 const read=row=>({...row,receipt:row.receipt?.slice(0,12)||null,info:JSON.parse(row.info)});
 const atomic=fn=>transaction('usage',fn);
 if(inspect('usage',state=>state.rows.some(r=>r.status==='sent')))atomic(state=>{
  for(const row of state.rows)if(row.status==='sent'){
   row.finished=clock();row.status='unknown';
   event(state,row.id,'unknown',{cause:'interrupted'});
  }
 });
 function begin(context,model,attempt=1){
  const {callId=randomUUID(),goalId=null,version=null,revision=null,nodeId=null,runId=null,
   kind='model',role='employee',phase,price,policy,source,actor,planned,fallback}=context;
  const id=randomUUID(),at=clock();
  const info={model:label(model.model||model.name),phase:label(phase),policy,source:label(source),
   actor:label(actor),planned:label(planned),fallback:label(fallback),price};
  return atomic(state=>{
   if(state.rows.some(r=>r.call_id===callId&&r.attempt===attempt))throw Error('请求已提交，请核对原任务的请求与费用。');
   state.rows.push({seq:state.rows.length+1,id,call_id:callId,attempt,goal_id:goalId,version,revision,
    node_id:nodeId,run_id:runId,model_id:model.id||'local',model_rev:model.revision||0,kind,role,
    started:at,finished:null,status:'sent',charge:'unknown',amount:null,currency:null,receipt:null,info:stringify(info)});
   event(state,id,'sent');
   return id;
  });
 }
 function finish(id,{response,error,transport=response?.transport||error?.transport,retry=false}={}){
  return atomic(state=>{
   const row=state.rows.find(r=>r.id===id);
   if(!row)throw Error('请求记录不存在');
   if(row.status!=='sent')return read(row);
   const safe=modelTransportInfo(transport),usage=response?.usage;
   const key=receiptKey(row.model_id,row.model_rev,safe?.requestId||response?.billing?.receiptId);
   const prior=key&&byReceipt(state,key);
   const timeout=safe?.failureCode==='timeout'||['TimeoutError','AbortError'].includes(error?.name);
   const uncertain=timeout||safe?.failureCode==='network'||row.kind==='image'&&error&&!['rejected','failed'].includes(error.outcome);
   const status=prior?'duplicate':retry?'parameter_retry':error?uncertain?'unknown':'failed':'returned';
   const units=row.kind==='image'?{images:response?1:undefined}:
    {input:count(usage?.prompt_tokens??usage?.input_tokens??safe?.promptTokens),
     output:count(usage?.completion_tokens??usage?.output_tokens??safe?.completionTokens),
     reasoning:count(safe?.reasoningTokens)};
   const meta=JSON.parse(row.info);
   const cost=prior?{charge:'duplicate',amount:null,currency:null}:chargeFor(units,meta.price,response?.billing);
   const info={...meta,units,transport:safe,failure:error?modelFailureLabel(error):undefined,original:prior?.id};
   const at=clock();
   Object.assign(row,{finished:at,status,receipt:prior?null:key,...cost,info:stringify(info)});
   event(state,id,status,{...cost,units});
   if(!retry&&!prior){
    const prev=blocked(state,row.model_id,row.model_rev);
    const timeouts=timeout?(prev?.timeouts||0)+1:0;
    const until=timeouts>=2?at+60_000:0;
    const health={model_id:row.model_id,model_rev:row.model_rev,timeouts,retry_after:until};
    if(prev)Object.assign(prev,health);else state.health.push(health);
   }
   return read(row);
  });
 }
 function reconcile(id,{receiptId,amount,currency,operator}){
  return atomic(state=>{
   const row=state.rows.find(r=>r.id===id);
   if(!row||['duplicate','sent'].includes(row.status))throw Error('该请求不能核销');
   const key=receiptKey(row.model_id,row.model_rev,receiptId);
   if(!finite(amount)||!currencyCode(currency)||!key||row.receipt&&row.receipt!==key)throw Error('账单金额、币种或回执不匹配');
   if(row.charge==='actual'){
    if(row.amount===amount&&row.currency===currency&&row.receipt===key)return read(row);
    throw Error('已核销的请求不能覆盖');
   }
   if(byReceipt(state,key)?.id&&byReceipt(state,key).id!==id)throw Error('该回执已关联其他请求');
   Object.assign(row,{receipt:key,amount,currency,charge:'actual'});
   event(state,id,'reconciled',{amount,currency,operator:label(operator)});
   return read(row);
  });
 }
 function report(goalId=null,{before=Number.MAX_SAFE_INTEGER,limit=100}={}){
  if(!Number.isSafeInteger(before)||before<=0||!Number.isInteger(limit)||limit<1||limit>500)throw Error('请求明细分页参数无效');
  guard();
  const all=inspect('usage',s=>s.rows.filter(r=>!goalId||r.goal_id===goalId));
  const page=all.filter(r=>r.seq<before),rows=page.slice(-limit).reverse().map(read);
  const more=page.length>limit;
  const groups=new Map();
  for(const {kind,status,charge,currency,amount} of all){
   const key=stringify([kind,status,charge,currency]);
   if(!groups.has(key))groups.set(key,{kind,status,charge,currency,requests:0,amount:null});
   const group=groups.get(key);
   group.requests++;
   if(amount!==null)group.amount=(group.amount||0)+amount;
  }
  const totals=[...groups.values()];
  const summary={attempts:0,actual:{},estimated:{},unknown:0,duplicates:0,unconfirmed:0,images:0};
  for(const t of totals){
   summary.attempts+=t.requests;
   if(t.kind==='image')summary.images+=t.requests;
   if(t.status==='unknown'||t.status==='sent')summary.unconfirmed+=t.requests;
   if(t.charge==='unknown')summary.unknown+=t.requests;
   else if(t.charge==='duplicate')summary.duplicates+=t.requests;
   else summary[t.charge][t.currency]=money((summary[t.charge][t.currency]||0)+t.amount);
  }
  return {summary,totals,rows,next:more?rows.at(-1).seq:null};
 }
 function adoption(callId,decision){
  if(!['adopted','invalid','rejected','superseded','accepted','partial','review_required'].includes(decision))return;
  const last=inspect('usage',s=>s.rows.reduce((prev,row)=>row.call_id===callId&&(!prev||row.attempt>prev.attempt)?row:prev,null));
  if(!last)return;
  const info=JSON.parse(last.info);
  if(info.adoption===decision)return;
  atomic(state=>{
   state.rows[last.seq-1].info=stringify({...info,adoption:decision});
   event(state,last.id,decision);
  });
 }
 // Use a workspace-local, stable key so a replay after a process exit
 // cannot silently resubmit an already dispatched discussion message.
 function discussionCall(goalId,requestId){
  guard();
  const id='discussion-'+hash(JSON.stringify([goalId,requestId]));
  if(inspect('usage',s=>s.rows.some(r=>r.call_id===id)))throw Object.assign(Error('这条讨论已请求过模型，未重复发送。请先核对原任务的请求与费用。'),{status:409});
  return id;
 }
 return {begin,finish,report,adoption,reconcile,discussionCall,
  cooling:(id,rev)=>inspect('usage',s=>(blocked(s,id,rev)?.retry_after||0)>clock()),
  health:()=>inspect('usage',s=>structuredClone(s.health.filter(row=>row.retry_after>clock())))};
}
