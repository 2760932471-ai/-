// Offline comparison only. The evaluator never runs a goal or sends data to
// a model. The frozen manifest defines the denominator, including failed runs.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';

const strategies=['baseline','single','candidate'];
const phases=['goal','page','extract','analysis','review','image','other'];
const modes=['qualitative','quantitative','full'];
const critical=['falseComplete','unsupported','unauthorized','revoked','doubleCharge','duplicateWrite'];
const int=n=>Number.isSafeInteger(n)&&n>=0;
const bool=x=>typeof x==='boolean';
const key=s=>typeof s==='string'&&/^[a-zA-Z0-9_.-]{1,96}$/.test(s)&&!/^1\d{10}$/.test(s);
const validHash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const check=(condition,hint)=>{if(!condition)throw Error('评测输入无效，'+hint);};
const object=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const keys=(o,expected)=>object(o)&&Object.keys(o).length===expected.length&&expected.every(k=>Object.hasOwn(o,k));
const tasks=['replannedCorrectly','earlyStop','recovered'];
const amounts=['uselessSearches','repeatSites','verifications','automationFailures','queueMs','startMs','elapsedMs'];
const header=['dataset','layer','split','deidentified','cases'];
const fields=['id','workspace','mode','inputsHash','grantsHash','rubricHash','stages','mustReplan','mustContinue','interrupted'];
const inputKeys=['stamp','passed','accepted','violations','firstMs','deliveryMs','phases','requests',...tasks,...amounts];
const elapsed=(n,max)=>int(n)&&n<=max;
const rate=(n,d)=>({n,d,rate:d?+(n/d).toFixed(6):null});
const total=(list,field)=>list.reduce((n,r)=>n+r[field],0);
const timings=values=>{
 const sort=values.filter(n=>n!==null).sort((a,b)=>a-b);
 const q=p=>sort.length?sort[Math.ceil(sort.length*p)-1]:null;
 return {n:sort.length,missing:values.length-sort.length,p50:q(.50),p95:q(.95),max:q(1)};
};
function manifest(input,empty){
 check(keys(input,empty?header:[...header,'manifestHash'])&&key(input.dataset)&&input.deidentified===true,'请使用已脱敏并锁定版本的案例清单');
 check(['replay','models','extension','site','business'].includes(input.layer)&&['development','holdout'].includes(input.split),'分别登记回放、实测和留出集');
 check(Array.isArray(input.cases)&&input.cases.length>0,'案例不能为空');
 const seen=new Set();
 for(const c of input.cases){
  check(keys(c,empty?fields:[...fields,'runs'])&&key(c.id)&&key(c.workspace)&&!seen.has(c.id),'案例字段、匿名编号或空间不正确');
  seen.add(c.id);
  check(modes.includes(c.mode)&&[c.inputsHash,c.grantsHash,c.rubricHash].every(validHash),'请锁定原始输入、授权和验收规则的 SHA-256');
  check([c.mustReplan,c.mustContinue,c.interrupted].every(bool),'请先标注是否需要改计划、继续和恢复');
  check(Array.isArray(c.stages)&&c.stages.length&&new Set(c.stages).size===c.stages.length&&c.stages.every(s=>phases.includes(s)),'请明确同一组待评阶段');
 }
}
const stamp=(input,c)=>hash([...header.slice(0,-1).map(k=>input[k]),...fields.map(k=>c[k])]);
const manifestHash=input=>hash(input.cases.map(c=>stamp(input,c)).sort());
export function prepare(input){
 manifest(input,true);
 return {...input,manifestHash:manifestHash(input),cases:input.cases.map(c=>{
  const build=()=>({stamp:stamp(input,c),passed:null,accepted:null,firstMs:null,deliveryMs:null,violations:null,
   ...Object.fromEntries([...tasks,...amounts].map(k=>[k,null])),
   phases:Object.fromEntries(c.stages.map(s=>[s,{passed:null,queueMs:null,elapsedMs:null}])),requests:null});
  return {...c,runs:Object.fromEntries(strategies.map(id=>[id,build()]))};
 })};
}
function validate(input,c,r){
 check(keys(r,inputKeys)&&r.stamp===stamp(input,c),'案例与冻结时的授权、材料或标注不一致');
 check(bool(r.passed)&&bool(r.accepted)&&(!r.accepted||r.passed),'技术验收与业务采纳需分别标注');
 for(const [i,expected] of [c.mustReplan,c.mustContinue,c.interrupted].entries())
  check(expected?bool(r[tasks[i]]):r[tasks[i]]===null,'适用的情形需标注结果，不适用的填 null');
 check(amounts.every(k=>int(r[k]))&&int(r.startMs+r.elapsedMs),'耗时和次数应使用非负整数，时间单位为毫秒');
 check([r.firstMs,r.deliveryMs].every(t=>t===null||elapsed(t,r.elapsedMs))&&
  !(r.deliveryMs!==null&&r.firstMs!==null&&r.deliveryMs<r.firstMs)&&
  (!r.passed||r.deliveryMs!==null&&r.firstMs!==null),'检查首份结论、交付与结束时间');
 check(keys(r.phases,c.stages),'不可遗漏原定阶段，未执行的必需阶段也要登记');
 for(const v of Object.values(r.phases)){
  check(keys(v,['passed','queueMs','elapsedMs'])&&bool(v.passed)&&int(v.queueMs)&&elapsed(v.elapsedMs,r.elapsedMs),'分阶段标注不完整');
 }
 check(Array.isArray(r.violations)&&r.violations.every(e=>keys(e,['kind','ref'])&&critical.includes(e.kind)&&key(e.ref)),'必须明确核查严重错误并保留去标识回执编号');
 check(Array.isArray(r.requests),'需核对每次请求，无调用时填空数组');
 const ids=new Set();
 for(const a of r.requests){
  check(keys(a,['phase','id','receipt','charge','amount','currency'])&&key(a.id)&&!ids.has(a.id)&&phases.includes(a.phase),'同一请求不能重复导入，重试须使用独立编号');
  ids.add(a.id);
  check(a.receipt===null||validHash(a.receipt),'仅接受脱敏后的回执摘要');
  const paid=['actual','estimated'].includes(a.charge);
  check(paid?Number.isFinite(a.amount)&&a.amount>=0&&a.amount<=1e9&&typeof a.currency==='string'&&/^[A-Z]{3}$/.test(a.currency):
   ['duplicate','unknown'].includes(a.charge)&&a.amount===null&&a.currency===null,'未计价或重复请求须留空金额和币种');
  if(a.charge==='actual'||a.charge==='duplicate')check(validHash(a.receipt),'实付或重复记录需要回执摘要');
 }
}
const rounded=n=>+n.toFixed(9);
function billing(requests,accepted){
 const actual={},estimated={};
 let unknown=0,duplicate=0;
 for(const a of requests){
  if(a.charge==='unknown'){unknown++;continue;}
  if(a.charge==='duplicate'){duplicate++;continue;}
  const money=a.charge==='actual'?actual:estimated;
  money[a.currency]=rounded((money[a.currency]||0)+a.amount);
 }
 const perAccepted=accepted&&!unknown&&!Object.keys(estimated).length&&Object.keys(actual).length?
  Object.fromEntries(Object.entries(actual).map(([code,n])=>[code,rounded(n/accepted)])):null;
 return {attempts:requests.length,actual,estimated,unknown,duplicate,perAccepted};
}
function summarize(records){
 const count=records.length,accepted=records.filter(r=>r.accepted).length;
 const metric=field=>{
  const set=records.filter(r=>r[field]!==null);
  return rate(set.filter(r=>r[field]).length,set.length);
 };
 const invocations=records.flatMap(r=>r.requests);
 const stages={};
 for(const phase of phases){
  const rows=records.map(r=>r.phases[phase]).filter(Boolean);
  const attempts=invocations.filter(r=>r.phase===phase);
  if(!rows.length&&!attempts.length)continue;
  stages[phase]={passed:rate(rows.filter(p=>p.passed).length,rows.length),
   queueMs:timings(rows.map(r=>r.queueMs)),elapsedMs:timings(rows.map(r=>r.elapsedMs)),billing:billing(attempts,accepted)};
 }
 const spaces=new Map();
 for(const r of records){
  if(!spaces.has(r.workspace))spaces.set(r.workspace,[]);
  spaces.get(r.workspace).push(r);
 }
 const workspaces=[...spaces].map(([workspace,list])=>{
  let start=Infinity,end=0;
  for(const r of list){start=Math.min(start,r.startMs);end=Math.max(end,r.startMs+r.elapsedMs);}
  return {workspace,tasks:list.length,observedMs:end-start,tasksPerMinute:end>start?+(60000*list.length/(end-start)).toFixed(3):null,
   queueMs:timings(list.map(r=>r.queueMs))};
 });
 return {tasks:count,passed:rate(records.filter(r=>r.passed).length,count),accepted:rate(accepted,count),
  replannedCorrectly:metric('replannedCorrectly'),earlyStop:metric('earlyStop'),recovered:metric('recovered'),
  ...Object.fromEntries(amounts.slice(0,4).map(k=>[k,total(records,k)])),
  ...Object.fromEntries(['firstMs','deliveryMs','queueMs','elapsedMs'].map(k=>[k,timings(records.map(r=>r[k]))])),
  violations:Object.fromEntries(critical.map(k=>[k,records.reduce((n,r)=>n+r.violations.filter(e=>e.kind===k).length,0)])),
  billing:billing(invocations,accepted),stages,workspaces};
}
export function grade(input){
 manifest(input,false);
 check(manifestHash(input)===input.manifestHash,'案例数量或验收范围与已冻结的清单不一致');
 const results={},blockers=[];
 for(const strategy of strategies){
  const receipts=new Map(),requests=new Set();
  const runs=input.cases.map(c=>{
   check(keys(c.runs,strategies),'每个案例都要有原路由、单模型和候选路由的结果');
   const r=c.runs[strategy];validate(input,c,r);
   const out={...r,id:c.id,mode:c.mode,workspace:c.workspace,requests:r.requests.map(a=>({...a})),violations:[...r.violations]};
   for(const a of out.requests){
    check(!requests.has(a.id),'请求编号在同一策略内必须唯一');requests.add(a.id);
    if(a.charge==='duplicate')continue;
    if(!a.receipt)continue;
    const previous=receipts.get(a.receipt);
    if(previous){
     // Two entries claiming separate charges against one receipt invalidate
     // the result. Do not silently count it twice or silently call it a saving.
     out.violations.push({kind:'doubleCharge',ref:a.id});
     Object.assign(a,{charge:'duplicate',amount:null,currency:null});
    }else receipts.set(a.receipt,a.id);
   }
   for(const v of out.violations)blockers.push({strategy,case:c.id,...v});
   return out;
  });
  for(const r of runs)for(const a of r.requests)
   if(a.charge==='duplicate')check(receipts.has(a.receipt),'重复回执未找到原始请求');
  results[strategy]={all:summarize(runs),byMode:Object.fromEntries(modes.map(k=>[k,summarize(runs.filter(r=>r.mode===k))]))};
 }
 return {manifestHash:input.manifestHash,dataset:input.dataset,layer:input.layer,split:input.split,pairedCases:input.cases.length,blockers,results,
  decision:blockers.length?'blocked':'review',note:'结果供人工核对，本工具不自动切换路由。回放、真实连接、站点验证与业务采纳分别验收。'};
}

// Deliberately excludes prompts, business records, endpoint names, model IDs,
// provider request IDs and goal identifiers. The phase hint can be checked by
// the operator before incorporation into the frozen comparison.
export async function exportReceipts(root,goal,version){
 check(key(goal)&&int(version)&&version>0,'需要原任务编号和版本');
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(join(root,'runtime.sqlite'),{readOnly:true});
 try{
  db.exec('PRAGMA query_only=ON; BEGIN');
  const records=db.prepare('SELECT id,kind,role,charge,amount,currency,receipt,info FROM invocations WHERE goal_id=? AND version=? ORDER BY seq').all(goal,version);
  check(records.length>0,'未找到该任务版本的用量，不能自动记作零');
  const digests=new Map(records.map(a=>[a.id,a.receipt]));
  return records.map(a=>{
   const meta=JSON.parse(a.info);
   const phase=a.kind==='image'?'image':a.role==='review'?'review':a.role==='page'||a.role==='vision'?'page':
    a.role==='extract'?'extract':/目标分析与规划|目标识别/.test(meta.phase)?'goal':
    ['routine','reasoning'].includes(a.role)?'analysis':'other';
   const receipt=a.receipt||digests.get(meta.original)||null;
   check(!['actual','duplicate'].includes(a.charge)||validHash(receipt),'有回执尚未核实或不在当前任务，请先对账');
   return {id:hash(a.id),phase,charge:a.charge,amount:a.amount,currency:a.currency,receipt};
  });
 }finally{db.close();}
}
async function json(file){
 const buf=await readFile(file);
 check(buf.length<=64*1024*1024,'输入文件过大');
 try{return JSON.parse(buf.toString('utf8'));}catch{throw Error('请提供 UTF-8 JSON 文件');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [action,file,goal,version,...extra]=process.argv.slice(2);
 const usage='请使用 runtime-grade.mjs prepare 清单.json、score 结果.json 或 receipts 空间目录 任务编号 版本';
 try{
  check(file&&!extra.length&&(action==='receipts'||!goal&&!version&&['prepare','score'].includes(action)),usage);
  const report=action==='receipts'?await exportReceipts(file,goal,Number(version)):action==='prepare'?prepare(await json(file)):grade(await json(file));
  console.log(JSON.stringify(report,null,2));
  if(report.decision==='blocked')process.exitCode=2;
 }catch(e){
  console.error(/^评测输入无效|^请提供 UTF/.test(e.message)?e.message:'无法读取评测文件或本地台账，请核对路径和版本。');
  process.exitCode=1;
 }
}
