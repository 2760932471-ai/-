import {randomUUID,createHash} from 'node:crypto';
import {modelTransportInfo,modelFailureLabel} from '../workforce/model.js';

const schema=`
 CREATE TABLE IF NOT EXISTS invocations(
  seq INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL,call_id TEXT NOT NULL,attempt INTEGER NOT NULL,
  goal_id TEXT,version INTEGER,revision INTEGER,node_id TEXT,run_id TEXT,
  model_id TEXT NOT NULL,model_rev INTEGER,kind TEXT NOT NULL,role TEXT NOT NULL,
  started INTEGER NOT NULL,finished INTEGER,status TEXT NOT NULL,receipt TEXT,
  charge TEXT NOT NULL,amount REAL,currency TEXT,info TEXT NOT NULL,
  UNIQUE(call_id,attempt)
 );
 CREATE INDEX IF NOT EXISTS call_by_goal ON invocations(goal_id,version,seq);
 CREATE INDEX IF NOT EXISTS call_by_model ON invocations(model_id,model_rev,started);
 CREATE UNIQUE INDEX IF NOT EXISTS paid_receipt ON invocations(receipt) WHERE receipt IS NOT NULL;
 CREATE TABLE IF NOT EXISTS invocation_events(
  seq INTEGER PRIMARY KEY,id TEXT NOT NULL,at INTEGER NOT NULL,kind TEXT NOT NULL,info TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS model_health(
  model_id TEXT,model_rev INTEGER,timeouts INTEGER NOT NULL,retry_after INTEGER NOT NULL,
  PRIMARY KEY(model_id,model_rev)
 );
`;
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
 const {db,clock,guard}=store;
 db.exec(schema);
 const byId=db.prepare('SELECT * FROM invocations WHERE id=?');
 const byReceipt=db.prepare('SELECT * FROM invocations WHERE receipt=?');
 const submitted=db.prepare('SELECT 1 FROM invocations WHERE call_id=? LIMIT 1');
 const blocked=db.prepare('SELECT * FROM model_health WHERE model_id=? AND model_rev=?');
 const record=db.prepare('INSERT INTO invocation_events(id,at,kind,info) VALUES(?,?,?,?)');
 const event=(id,kind,info={})=>record.run(id,clock(),kind,stringify(info));
 const pending=db.prepare("UPDATE invocations SET status='unknown',finished=? WHERE status='sent' RETURNING id");
 const read=row=>({...row,receipt:row.receipt?.slice(0,12)||null,info:JSON.parse(row.info)});
 function atomic(fn){
  guard();db.exec('BEGIN IMMEDIATE');
  try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 atomic(()=>{for(const {id} of pending.all(clock()))event(id,'unknown',{cause:'interrupted'});});
 function begin(context,model,attempt=1){
  const {callId=randomUUID(),goalId=null,version=null,revision=null,nodeId=null,runId=null,
   kind='model',role='employee',phase,price,policy,source,actor,planned,fallback}=context;
  const id=randomUUID(),at=clock();
  const info={model:label(model.model||model.name),phase:label(phase),policy,source:label(source),
   actor:label(actor),planned:label(planned),fallback:label(fallback),price};
  return atomic(()=>{
   db.prepare(`INSERT INTO invocations(id,call_id,attempt,goal_id,version,revision,node_id,run_id,
    model_id,model_rev,kind,role,started,status,charge,info) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'sent','unknown',?)`)
    .run(id,callId,attempt,goalId,version,revision,nodeId,runId,model.id||'local',model.revision||0,kind,role,at,stringify(info));
   event(id,'sent');
   return id;
  });
 }
 function finish(id,{response,error,transport=response?.transport||error?.transport,retry=false}={}){
  return atomic(()=>{
   const row=byId.get(id);
   if(!row)throw Error('请求记录不存在');
   if(row.status!=='sent')return read(row);
   const safe=modelTransportInfo(transport),usage=response?.usage;
   const key=receiptKey(row.model_id,row.model_rev,safe?.requestId||response?.billing?.receiptId);
   const prior=key&&byReceipt.get(key);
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
   db.prepare('UPDATE invocations SET finished=?,status=?,receipt=?,charge=?,amount=?,currency=?,info=? WHERE id=?')
    .run(at,status,prior?null:key,cost.charge,cost.amount,cost.currency,stringify(info),id);
   event(id,status,{...cost,units});
   if(!retry&&!prior){
    const prev=blocked.get(row.model_id,row.model_rev);
    const timeouts=timeout?(prev?.timeouts||0)+1:0;
    const until=timeouts>=2?at+60_000:0;
    db.prepare('INSERT OR REPLACE INTO model_health VALUES(?,?,?,?)').run(row.model_id,row.model_rev,timeouts,until);
   }
   return read(byId.get(id));
  });
 }
 function reconcile(id,{receiptId,amount,currency,operator}){
  return atomic(()=>{
   const row=byId.get(id);
   if(!row||['duplicate','sent'].includes(row.status))throw Error('该请求不能核销');
   const key=receiptKey(row.model_id,row.model_rev,receiptId);
   if(!finite(amount)||!currencyCode(currency)||!key||row.receipt&&row.receipt!==key)throw Error('账单金额、币种或回执不匹配');
   if(row.charge==='actual'){
    if(row.amount===amount&&row.currency===currency&&row.receipt===key)return read(row);
    throw Error('已核销的请求不能覆盖');
   }
   if(byReceipt.get(key)?.id&&byReceipt.get(key).id!==id)throw Error('该回执已关联其他请求');
   db.prepare("UPDATE invocations SET receipt=?,amount=?,currency=?,charge='actual' WHERE id=?").run(key,amount,currency,id);
   event(id,'reconciled',{amount,currency,operator:label(operator)});
   return read(byId.get(id));
  });
 }
 function report(goalId=null,{before=Number.MAX_SAFE_INTEGER,limit=100}={}){
  if(!Number.isSafeInteger(before)||before<=0||!Number.isInteger(limit)||limit<1||limit>500)throw Error('请求明细分页参数无效');
  guard();
  const scope=goalId?'goal_id=?':'1=1';
  const args=goalId?[goalId]:[];
  const rows=db.prepare('SELECT * FROM invocations WHERE '+scope+' AND seq<? ORDER BY seq DESC LIMIT ?')
   .all(...args,before,limit+1).map(read);
  const more=rows.length>limit;
  if(more)rows.pop();
  const totals=db.prepare('SELECT kind,status,charge,currency,count(*) AS requests,sum(amount) AS amount FROM invocations WHERE '+scope+' GROUP BY kind,status,charge,currency').all(...args);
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
  const last=db.prepare('SELECT * FROM invocations WHERE call_id=? ORDER BY attempt DESC LIMIT 1').get(callId);
  if(!last)return;
  const info=JSON.parse(last.info);
  if(info.adoption===decision)return;
  atomic(()=>{
   db.prepare('UPDATE invocations SET info=? WHERE id=?').run(stringify({...info,adoption:decision}),last.id);
   event(last.id,decision);
  });
 }
 // Use a workspace-local, stable key so a replay after a process exit
 // cannot silently resubmit an already dispatched discussion message.
 function discussionCall(goalId,requestId){
  guard();
  const id='discussion-'+hash(JSON.stringify([goalId,requestId]));
  if(submitted.get(id))throw Object.assign(Error('这条讨论已请求过模型，未重复发送。请先核对原任务的请求与费用。'),{status:409});
  return id;
 }
 return {begin,finish,report,adoption,reconcile,discussionCall,
  cooling:(id,rev)=>(blocked.get(id,rev)?.retry_after||0)>clock(),
  health:()=>db.prepare('SELECT * FROM model_health WHERE retry_after>?').all(clock())};
}
