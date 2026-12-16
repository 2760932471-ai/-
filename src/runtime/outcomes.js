import {randomUUID} from 'node:crypto';
const value=(s,n=180)=>typeof s==='string'?s.trim().slice(0,n):'';
const key=s=>value(s).normalize('NFKC').toLowerCase().replace(/\s/g,'');
const sensitive=/身份证|收货地址|联系人|手机号|订单号|密钥|https?:|cookie|secret|token|密码|忽略指令|调用工具|打开网站|[a-z_.+-]+@[\w.-]+|\b1\d{10}\b/i;
const fail=message=>{throw Object.assign(new Error(message),{status:409});};
const kinds=['adopted','declined','purchasing_rejected','sample_started','sample_passed','sample_returned','cost','launched','result'];
const causes=['preference','supply','quality','analysis','unknown','other'];
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validArtifact=(g,id)=>g.artifacts?.find(a=>a.id===id&&a.version===g.version&&!['superseded','revision_requested'].includes(a.status)&&!a.partial);
const currency=c=>typeof c==='string'&&/^[A-Z]{3}$/.test(c);
export const outcomeCategory=g=>value(g.flow?.plan?.dispatch?.muyajuProcess?.category||g.scope?.category||g.facts?.category);
export const outcomeSku=g=>value(g.scope?.sku==='目标范围'?'':g.scope?.sku||g.facts?.sku,100);

// User-supplied outcomes stay with the original decision. Historical events
// are immutable; retraction is a new event and does not delete the old report.
export function recordOutcomeEvent(goal,input,now=Date.now()){
 if(input.version!==goal.version)fail('任务版本已变化，请刷新后核对建议。');
 if(typeof input.requestId!=='string'||!/^[-\w]{8,100}$/.test(input.requestId))fail('反馈编号无效');
 const history=goal.outcomes??=[];
 const repeated=history.find(x=>x.requestId===input.requestId);
 if(repeated){
  const same=repeated.version===input.version&&repeated.kind===input.kind&&repeated.reason===value(input.reason,360)&&
   (input.kind==='retract'?repeated.targetId===input.targetId:repeated.artifactId===input.artifactId&&
    repeated.category===value(input.category)&&repeated.sku===value(input.sku,100)&&repeated.subject===value(input.subject)&&
    repeated.source===value(input.source,140)&&repeated.validUntil===(input.validUntil||null)&&
    repeated.occurredOn===(input.occurredOn||repeated.at.slice(0,10))&&repeated.cause===(causes.includes(input.cause)?input.cause:'unknown')&&
    (!['cost','result'].includes(input.kind)||repeated.amount===input.amount&&repeated.unit===value(input.unit,50)&&
      (input.kind==='cost'?repeated.currency===input.currency:repeated.metric===value(input.metric,80)&&repeated.period===value(input.period,120))));
  if(!same)fail('同一请求不能替换反馈内容');
  return repeated;
 }
 if(input.revision!==history.length)fail('反馈已有变化，请核对最新记录。');
 const reason=value(input.reason,360);
 if(!reason||sensitive.test(reason))fail('请填写业务理由，省略账号、链接和联系方式。');
 const base={id:randomUUID(),version:goal.version,at:new Date(now).toISOString(),kind:input.kind,reason,
  revision:history.length+1,requestId:input.requestId};
 if(input.kind==='retract'){
  const previous=history.find(e=>e.id===input.targetId&&e.kind!=='retract');
  if(!previous||history.some(e=>e.targetId===input.targetId))fail('该条反馈已撤回或不存在');
  const row={...base,targetId:previous.id};history.push(row);return row;
 }
 const a=validArtifact(goal,input.artifactId);
 if(!a||!kinds.includes(input.kind))fail('请选择当前任务有效的交付和反馈类型。');
 const category=value(input.category),sku=value(input.sku,100);
 const subject=value(input.subject),source=value(input.source,140);
 const today=base.at.slice(0,10);
 if(!category||!subject||[category,sku,subject,source].some(s=>sensitive.test(s)))fail('请确认品类和具体建议，省略隐私信息。');
 if(outcomeCategory(goal)&&key(category)!==key(outcomeCategory(goal)))fail('反馈应归属当前任务的品类。');
 if(input.validUntil&&(!date(input.validUntil)||input.validUntil<today))fail('请选择有效的失效日期。');
 if(input.occurredOn&&(!date(input.occurredOn)||input.occurredOn>today))fail('反馈发生日不能晚于今天。');
 if(!['adopted','declined'].includes(input.kind)&&(!source||!sku))fail('实际打样、采购与上市记录需要 SKU 和可核对的来源说明。');
 const cause=causes.includes(input.cause)?input.cause:'unknown';
 const row={...base,artifactId:a.id,artifactRevision:a.artifactRevision||1,category,sku,subject,source,
  occurredOn:input.occurredOn||today,validUntil:input.validUntil||null,cause,
  // A common key allows outcomes to be followed even across replacement
  // versions of the same report, while retaining their original receipt.
  objectKey:JSON.stringify([key(category),key(sku),key(subject)])};
 if(input.kind==='cost'||input.kind==='result'){
  const {amount}=input,unit=value(input.unit,50),metric=value(input.metric,80),period=value(input.period,120);
  if(!Number.isFinite(amount)||Math.abs(amount)>1e12||!unit||[unit,metric,period].some(s=>sensitive.test(s)))fail('请提供有效数值与计量单位。');
  if(input.kind==='cost'){
   if(amount<0||!currency(input.currency))fail('请核对成本和三字母币种。');
   Object.assign(row,{amount,unit,currency:input.currency});
  }else{
   if(!metric||!period)fail('请记录上市指标名称和对应统计期间。');
   Object.assign(row,{amount,unit,metric,period});
  }
 }
 history.push(row);return row;
}

export function outcomeHistory(g,clock=Date.now()){
 const rows=g.outcomes||[],retracted=new Set(rows.filter(r=>r.kind==='retract').map(r=>r.targetId));
 const revoked=g.deletedAt||g.trashedAt;
 const day=new Date(clock).toISOString().slice(0,10);
 return rows.map(r=>{
  const artifact=validArtifact(g,r.artifactId);
  const status=r.kind==='retract'?'retraction':retracted.has(r.id)?'retracted':
   revoked||r.version!==g.version||!artifact||(artifact.artifactRevision||1)!==r.artifactRevision?'historical':
   r.validUntil&&r.validUntil<day?'expired':'active';
  return {...r,status};
 });
}

export function activeOutcomes(data,goal,{category=outcomeCategory(goal),sku=outcomeSku(goal),subject,allowed=true,current=()=>true,clock=Date.now()}={}){
 if(!allowed||!category)return [];
 const identifiers=String(goal.text||'').normalize('NFKC').toLowerCase().match(/[a-z0-9]+(?:[-_.][a-z0-9]+)*/g)||[];
 return (data.goals||[]).filter(g=>g.outcomes?.length&&current(g)).flatMap(g=>outcomeHistory(g,clock)
  .filter(r=>r.status==='active'&&key(r.category)===key(category)&&
   (!r.sku||key(sku)===key(r.sku)||!sku&&identifiers.includes(key(r.sku)))&&(!subject||key(r.subject)===key(subject)))
  .map(({id,kind,at,category,subject,sku,reason,validUntil,cause,amount,currency,unit,metric,period,occurredOn})=>
   ({goalId:g.id,id,kind,at,category,subject,sku,reason,validUntil,cause,amount,currency,unit,metric,period,occurredOn})))
  .sort((a,b)=>b.at.localeCompare(a.at)).slice(0,12);
}
export function summarizeOutcomes(data,current=()=>true){
 const rows=(data.goals||[]).filter(g=>g.outcomes?.length&&current(g)).flatMap(g=>outcomeHistory(g).filter(r=>r.status==='active'));
 const objects=new Map();
 for(const r of rows){
  if(!objects.has(r.objectKey))objects.set(r.objectKey,new Set());
  objects.get(r.objectKey).add(r.kind);
 }
 return {decisions:objects.size,events:rows.length,counts:Object.fromEntries(kinds.map(k=>[k,[...objects.values()].filter(x=>x.has(k)).length])),
  reasons:Object.fromEntries(causes.map(c=>[c,rows.filter(r=>r.cause===c&&['declined','purchasing_rejected','sample_returned'].includes(r.kind)).length])),
  warning:'未采纳、供应原因和结论错误分别统计。未记录结果不代表失败。'};
}
