import {modelRoles} from '../../public/model-routing.js';

const validNumber=v=>Number.isFinite(v)&&v>=0&&v<=1e9;
const reject=message=>{throw Object.assign(Error(message),{status:409});};
const key=value=>typeof value==='string'&&/^[\w.-]{1,80}$/.test(value);
function list(values,allowed){
 if(!Array.isArray(values)||new Set(values).size!==values.length||values.some(v=>!allowed.includes(v)))reject('路由能力或范围无效');
 return [...values];
}
export function saveRoutingPolicy(data,input){
 const current=data.routingPolicy||{revision:0,entries:[]};
 if(!input||typeof input!=='object')reject('路由目录无效');
 if(current.revision!==input.revision)reject('路由目录已更新，请重新打开');
 if(!['legacy','measured'].includes(input.mode)||!Array.isArray(input.entries)||input.entries.length>200)reject('路由目录无效');
 const known=new Set();
 const entries=input.entries.map(raw=>{
  if(!raw||!['image','model',undefined].includes(raw.kind))reject('连接类型无效');
  const image=raw.kind==='image',models=image?data.imageModels||[]:data.models||[];
  const model=models.find(m=>m.id===raw.id);
  if(!model||model.revision!==raw.revision||known.has(raw.id))reject('连接版本过期、重复或不在本空间');
  known.add(raw.id);
  const roles=list(raw.roles,image?['image']:[...Object.keys(modelRoles),'review']);
  const scopes=list(raw.scopes,['public','workspace','visual','image']);
  if(roles.includes('vision')&&!modelRoles.vision.models.includes(model.model))reject('当前连接未通过看图能力验证');
  const backupFor=list(raw.backupFor||[],models.filter(m=>m.id!==raw.id).map(m=>m.id));
  const backupRevisions=Object.fromEntries(backupFor.map(id=>[id,models.find(m=>m.id===id).revision]));
  const entry={id:model.id,revision:model.revision,kind:image?'image':'model',roles,scopes,backupFor,backupRevisions};
  if(raw.price){
   const p=raw.price;
   if(!key(p.version)||typeof p.currency!=='string'||!/^[A-Z]{3}$/.test(p.currency)||
    !(image?validNumber(p.image):validNumber(p.input)&&validNumber(p.output)))reject('请填写价格版本、三字母币种和非负单价');
   entry.price={version:p.version,currency:p.currency,...(image?{image:p.image}:{input:p.input,output:p.output})};
  }
  // An evaluation is pinned to an exact connection revision and benchmark.
  // The rest of the roles continue to use the original priority ordering.
  if(raw.extraction){
   const {dataset,correct,count,critical,latencyMs,cost,currency}=raw.extraction;
   if(!roles.includes('extract')||!key(dataset)||![correct,count,critical].every(v=>Number.isSafeInteger(v)&&v>=0)||
      count<1||correct+critical>count||!validNumber(latencyMs)||!validNumber(cost)||typeof currency!=='string'||!/^[A-Z]{3}$/.test(currency))
    reject('提取对照结果应包含同批次样本、通过数、严重错误、延迟与费用');
   entry.extraction={dataset,correct,count,critical,latencyMs,cost,currency};
  }
  return entry;
 });
 // A partial API update (including changing the mode) must never lift a
 // restriction. Retain even deleted connections to protect a later restore.
 for(const old of current.entries)if(!known.has(old.id))entries.push(old);
 const saved={revision:current.revision+1,mode:input.mode,entries};
 data.routingPolicy=saved;
 return saved;
}
export function policyEntry(data,model){
 return data.routingPolicy?.entries?.find(e=>e.id===model.id&&e.revision===model.revision);
}
export function allowedModel(data,model,need,scope='workspace'){
 const policy=data.routingPolicy;
 if(!policy)return true;
 const entry=policyEntry(data,model);
 // Once a connection is restricted, changing its endpoint cannot silently
 // remove that restriction until the new revision is approved.
 if(!entry)return policy.mode==='legacy'&&!policy.entries.some(e=>e.id===model.id);
 return entry.roles.includes(need)&&entry.scopes.includes(scope)&&
   (need!=='vision'||entry.scopes.includes('visual')&&modelRoles.vision.models.includes(model.model));
}
export function policyCandidates(data,candidates,need,manual=false,ready=()=>true){
 const policy=data.routingPolicy;
 if(!policy)return {items:candidates};
 const accepted=candidates.filter(m=>allowedModel(data,m,need));
 if(manual||need!=='extract'||policy.mode!=='measured')return {items:accepted};
 const items=[...new Map([...accepted,...data.models.filter(m=>m.provider==='api'&&allowedModel(data,m,need))]
  .map(item=>[item.id,item])).values()];
 const score=m=>policyEntry(data,m)?.extraction;
 const first=accepted.find(ready);
 const base=first&&score(first);
 if(!base)return {items:accepted.filter(m=>!score(m)?.critical),policyReason:'没有同一批次的基准，保持原顺序'};
 const eligible=items.filter(item=>{
  const s=score(item);
  return ready(item)&&s&&!s.critical&&s.correct>0&&s.correct>=base.correct&&s.dataset===base.dataset&&s.count===base.count&&
   s.currency===base.currency&&(s.cost<base.cost||s.cost===base.cost&&s.latencyMs<=base.latencyMs);
 });
 eligible.sort((a,b)=>score(a).cost-score(b).cost||score(a).latencyMs-score(b).latencyMs);
 return {items:[...new Set([...eligible,...accepted.filter(m=>!score(m)?.critical)])],
  policyReason:eligible.length?'同批提取任务质量达标，按费用和等待时间选择':'无合格替代，保留通过检查的原路由'};
}

export function authorizedStandby(data,route,candidate,need){
 if(!route?.id||route.source!=='auto'||need==='vision'||!data.routingPolicy)return false;
 const origin=data.models.find(m=>m.id===route.id&&m.revision===route.revision);
 const standby=data.models.find(m=>m.id===candidate.id&&m.revision===candidate.revision);
 if(!origin||!standby||!allowedModel(data,origin,need)||!allowedModel(data,standby,need))return false;
 const entry=policyEntry(data,standby);
 if(!entry?.backupFor?.includes(origin.id)||entry.backupRevisions?.[origin.id]!==origin.revision)return false;
 // A manually registered spare cannot override a failed extraction benchmark.
 if(data.routingPolicy.mode==='measured'&&need==='extract'){
  const a=policyEntry(data,origin)?.extraction,b=entry.extraction;
  if(!b||b.critical||!b.correct||!a||a.dataset!==b.dataset||a.count!==b.count||b.correct<a.correct)return false;
 }
 return true;
}
export function frozenStandbys(data,route,need,requireReady){
 if(!data.routingPolicy||route?.source!=='auto'||!route.id||need==='vision')return [];
 return data.routingPolicy.entries.flatMap(entry=>{
  if(!authorizedStandby(data,route,entry,need))return [];
  try{
   const m=requireReady(data,entry.id,entry.revision);
   return allowedModel(data,m,need)?[{id:m.id,revision:m.revision,model:m.model}]:[];
  }catch{return [];}
 });
}
