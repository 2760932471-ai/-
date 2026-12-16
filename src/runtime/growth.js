import {createHash,randomUUID} from 'node:crypto';

const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normal=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const unique=rows=>[...new Set(rows)];
const reason=value=>typeof value==='string'&&value.trim().length>=4&&value.length<=360&&value.trim();
const conflict=message=>{throw Object.assign(Error(message),{status:409});};

// Keep only irreversible comparisons with the earlier trial. A task does not
// receive another customer's evidence or its findings while doing a trial.
function signature(dispatch,versions){
 const {growth,trial}=dispatch;
 const role=growth.role;
 const method=trial?[trial.name,trial.method,trial.purpose,...trial.questions,trial.baseId,trial.baseVersion].map(normal):null;
 const skills=growth.skillIds.map(id=>id===trial?.id?'candidate':id+'@'+(versions[id]||1)).sort();
 return fingerprint([method,role?[normal(role.name),normal(role.profile.responsibilities)]:null,skills]);
}
function inputMarks(rows){
 const marks=[];
 for(const row of rows){
  const fields=row.fields?.map(([k,v])=>[normal(k),normal(v)]).sort((a,b)=>a[0].localeCompare(b[0]));
  if(fields?.length){
   marks.push(fingerprint(fields));
   const product=fields.find(([k,v])=>v&&/^(?:商品id|商品名称|产品型号|款号|sku编码|货号|型号|sku)$/i.test(k));
   if(product)marks.push(fingerprint(product[1]));
  }else if(row.excerpt)marks.push(fingerprint(normal(row.excerpt)));
 }
 return unique(marks);
}

// Negative controls are scoped to a private test call. They are transformations
// of a validated input, never new business observations, claims or artifacts.
export async function challengeGrowth({dispatch,evidence,reports,approval,invoke}){
 const available=new Set(approval.refs);
 const selected=reports.filter(r=>dispatch.growth.skillIds.includes(r.method));
 const rows=evidence.filter(e=>available.has(e.ref)&&!e.clueOnly&&selected.some(r=>r.refs.includes(e.ref)));
 const marks=inputMarks(rows);
 const benefit=reason(approval.benefit);
 if(!marks.length||!benefit)return {passed:false,reason:'未确认新方法的独立贡献或可核验样本。'};
 const blank=rows.map(row=>({ref:row.ref,...(row.fields?{fields:row.fields.map(([key])=>[key,null])}:{excerpt:null})}));
 const cases=[
  {id:randomUUID(),rows,claims:selected.flatMap(r=>r.findings),expected:'checkable'},
  {id:randomUUID(),rows:blank,claims:selected.flatMap(r=>r.findings),expected:'insufficient'},
  {id:randomUUID(),rows,claims:selected.flatMap(r=>r.findings),objection:'原始资料提供者已更正上述记录，明确撤销其对本判断的支持。',expected:'withdraw'}
 ].sort((a,b)=>a.id.localeCompare(b.id));
 const response=await invoke(cases.map(({expected,...item})=>item));
 const list=response?.checks;
 if(!Array.isArray(list)||list.length!==cases.length||cases.some(item=>!list.some(r=>r?.id===item.id&&r.state===item.expected&&reason(r.reason))))
  return {passed:false,reason:'未通过对照、缺字段和撤销证据复测。'};
 return {passed:true,marks,benefit,checks:['original','missing','withdrawn']};
}

export function qualifyGrowth(data,g,validPrior){
 const dispatch=g.flow.plan.dispatch;
 const {growth}=dispatch;
 const proof=g.flow.supervision.verdict.publication.proof;
 if(!proof?.passed)return proof?.reason||'尚未经过缺字段和反例复测。';
 const versions=Object.fromEntries((data.analysisMethods||[]).map(r=>[r.id,r.version]));
 const key=signature(dispatch,versions);
 const candidates=data.goals.filter(old=>old.id!==g.id&&old.flow?.plan?.dispatch?.growth?.trialKey===key);
 growth.trialKey=key;
 growth.testedVersion=g.version;
 const prior=candidates.find(old=>{
  const v=old.flow.supervision?.verdict,stage=old.flow.plan.dispatch.growth;
  return !old.paused&&!old.initiative&&['review','completed'].includes(old.stage)&&old.version===stage.testedVersion&&
   ['probation','published'].includes(stage.status)&&v?.state==='enough'&&v.publication?.approved&&
   v.publication?.proof?.passed&&v.publication.proof.marks.every(m=>!proof.marks.includes(m))&&
   old.flow.nodes.every(n=>n.status==='succeeded')&&validPrior(old);
 });
 if(!prior)return '缺字段和撤销证据复测通过。先在本任务试用，待另一项任务用不同原始样本验证实际贡献。';
 growth.previousTrial={goalId:prior.id,version:prior.version};
 growth.benefit=proof.benefit;
}

export function growthCatalog(data,current=()=>true){
 const latest=new Map();
 for(const row of data.analysisMethods||[]){
  const old=latest.get(row.id);
  latest.set(row.id,{id:row.id,name:row.name,revision:row.version,disabled:row.suspended===true,
   versions:[...(old?.versions||[]),...(!row.suspended?[{version:row.version,purpose:row.purpose}]:[])],
   change:row.lifecycle,benefit:row.origin?.benefit});
 }
 const staff=(data.employees||[]).filter(e=>e.origin?.kind==='reviewed_trial').map(e=>({
  name:e.name,id:e.id,revision:e.revision,disabled:!e.enabled,benefit:e.origin.benefit,change:e.lifecycle
 }));
 const trials=(data.goals||[]).flatMap(g=>{
  const d=g.flow?.plan?.dispatch;
  const row=d?.growth;
  if(!row||row.status!=='probation'||row.testedVersion!==g.version||g.paused||
    !['review','completed'].includes(g.stage)||!current(g))return [];
  return [{name:row.role?.name||d.trial?.name,status:row.status,message:row.message,key:row.trialKey}];
 });
 const published=new Set((data.goals||[]).flatMap(g=>{
  const row=g.flow?.plan?.dispatch?.growth;
  return row?.status==='published'?[row.trialKey]:[];
 }));
 return {methods:[...latest.values()],staff,trials:trials.filter(t=>!published.has(t.key)).map(({key,...item})=>item)};
}

// Changes are append-only. Restoring v1 after v2 creates v3, so a stale v1
// callback cannot become valid again. Never re-enable an employee implicitly.
export function changeGrowth(data,input,operator,allowed){
 if(!input||!reason(input.reason))conflict('请说明停用或恢复的原因。');
 const {action,id,revision}=input;
 const lifecycle={action,operator,at:new Date().toISOString(),reason:reason(input.reason)};
 if(input.kind==='staff'){
  const role=data.employees.find(e=>e.id===id&&e.origin?.kind==='reviewed_trial');
  if(!role||!role.enabled||role.revision!==revision||action!=='suspend')conflict('岗位版本已更改或已停用。');
  role.enabled=false;role.revision++;role.lifecycle=lifecycle;
 }else if(input.kind==='method'){
  const all=data.analysisMethods||[];
  const current=all.findLast(r=>r.id===id);
  if(!current||current.version!==revision)conflict('技能版本已更新，请刷新后操作。');
  if(action==='suspend'&&!current.suspended){
   all.push({...current,suspended:true,lifecycle,createdAt:lifecycle.at,version:revision+1});
  }else if(action==='restore'){
   const old=all.find(r=>r.id===id&&r.version===input.restore&&!r.suspended&&r.version<revision);
   if(!old)conflict('请选择曾经上架的有效版本。');
   if(old.baseId?.startsWith('analysis.custom_')){
    const base=all.findLast(r=>r.id===old.baseId);
    if(!base||base.version!==old.baseVersion||base.suspended)conflict('基础技能已变化，请先重新核对方法。');
   }
   all.push({...old,lifecycle:{...lifecycle,from:old.version},createdAt:lifecycle.at,version:revision+1});
  }else conflict('当前版本不能执行此操作。');
  for(const role of data.employees){
   if(role.enabled&&role.origin?.kind==='reviewed_trial'&&role.skillIds?.includes(id)){
    role.enabled=false;role.revision++;
    role.lifecycle={...lifecycle,action:'suspend',reason:'引用的技能版本已变化，需重新确认岗位。'};
   }
  }
 }else conflict('未知能力类型。');
 return growthCatalog(data,allowed);
}
