import {randomUUID} from 'node:crypto';

// One pool per process, one queue per resource and workspace. Priority is
// bounded so a steady foreground workload cannot starve observed anomalies.
export function createResourcePool(limits={model:4,browser:3,image:2}){
 const queues=new Map();
 for(const [key,capacity] of Object.entries(limits)){
  if(!Number.isInteger(capacity)||capacity<1)throw Error('资源并发设置无效');
  queues.set(key,{capacity,running:0,lanes:new Map(),streak:0});
 }
 function dispatch(q){
  while(q.running<q.capacity&&q.lanes.size){
   const lanes=[...q.lanes];
   const background=q.streak>=4&&lanes.some(([,a])=>a.some(j=>j.background));
   const [workspaceId,jobs]=lanes.find(([,a])=>a.some(j=>j.background===background))||lanes[0];
   const i=jobs.findIndex(j=>j.background===background);
   const [job]=jobs.splice(i<0?0:i,1);
   q.lanes.delete(workspaceId);
   if(jobs.length)q.lanes.set(workspaceId,jobs);
   q.running++;q.streak=job.background?0:q.streak+1;
   const wait=performance.now()-job.queued;
   Promise.resolve().then(()=>job.work(wait)).then(job.resolve,job.reject)
    .finally(()=>{q.running--;dispatch(q);});
  }
 }
 return {
  run(kind,id,background,work){
   const q=queues.get(kind);
   if(!q)throw Error('未知的执行资源');
   return new Promise((resolve,reject)=>{
    if(!q.lanes.has(id))q.lanes.set(id,[]);
    q.lanes.get(id).push({work,resolve,reject,queued:performance.now(),background:!!background});
    dispatch(q);
   });
  },
  stats:()=>Object.fromEntries([...queues].map(([k,q])=>[k,{capacity:q.capacity,running:q.running,
   waiting:[...q.lanes.values()].reduce((n,a)=>n+a.length,0)}]))
 };
}

// The work receipt and the lease have different purposes. Expiry permits a
// read-only retry. A dispatched paid or external action needs reconciliation.
export function createLeases(store,{ttl=60_000}={}){
 const {clock,owner,guard,inspect,transaction}=store;
 const lookup=id=>inspect('leases',rows=>structuredClone(rows.find(row=>row.id===id)));
 if(inspect('leases',rows=>rows.some(r=>r.owner!==owner&&r.kind!=='read'&&r.status==='claimed')))
  transaction('leases',rows=>{
   for(const r of rows)if(r.owner!==owner&&r.kind!=='read'&&r.status==='claimed')r.status='unknown';
  });
 function claim(id,kind='read'){
  guard();
  if(!['read','billable','external'].includes(kind))throw Error('领取类型无效');
  const now=clock(),token=randomUUID();
  const attempt=transaction('leases',rows=>{
   const previous=rows.find(r=>r.id===id);
   if(previous&&(previous.kind!==kind||!(previous.status==='retry'||
    (kind==='read'&&previous.status==='claimed'&&(previous.expires<=now||previous.owner!==owner)))))return 0;
   const next={id,owner,claim:token,expires:now+ttl,attempt:(previous?.attempt||0)+1,kind,status:'claimed'};
   if(previous)Object.assign(previous,next);else rows.push(next);
   return next.attempt;
  });
  if(!attempt)return null;
  const check=()=>{
   guard();
   const lease=lookup(id);
   if(!lease||lease.owner!==owner||lease.claim!==token||lease.status!=='claimed'||lease.expires<=clock())
    throw Object.assign(Error('任务领取期限已过，结果仅保留在历史记录'),{status:409,code:'LEASE_EXPIRED'});
  };
  return {id,token,attempt,check,
   heartbeat(){
    check();
    transaction('leases',rows=>{rows.find(r=>r.id===id).expires=clock()+ttl;});
   },
   finish(status='done'){
    if(!['done','retry','unknown'].includes(status)||status==='retry'&&kind!=='read')throw Error('待确认请求不得自动重试');
    check();
    transaction('leases',rows=>{rows.find(r=>r.id===id).status=status;});
    return true;
   }};
 }
 async function run(id,kind,work){
  const job=claim(id,kind);
  if(!job)throw Object.assign(Error('此操作已领取或待核对回执，未重复提交'),{code:'ALREADY_CLAIMED'});
  const timer=setInterval(()=>{try{job.heartbeat();}catch{clearInterval(timer);}},Math.max(5,Math.floor(ttl/3)));
  timer.unref?.();
  try{
   const result=await work(job);
   job.finish();
   return result;
  }catch(error){
   try{job.finish(kind==='read'?'retry':'unknown');}catch{/* Lost ownership. */}
   throw error;
  }finally{clearInterval(timer);}
 }
 return {claim,run,lookup};
}
