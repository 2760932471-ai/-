// The model chooses from a finite list. Chrome's single-use handles, the
// browser session, and the original evidence IDs stay in the workbench.
const invalid=issue=>({action:'invalid',issue});
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const parse=value=>{
 if(typeof value!=='string'||value.length>24000)return;
 try{return JSON.parse(value.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}catch{return;}
};

export const recoveryMessages=Object.freeze({
 control:'选择的入口不在当前页面，未执行点击',
 untried:'页面仍有可检查的只读入口或滚动区域',
 scroll:'滚动方向无效或已经到达边界，未执行滚动',
 format:'未收到有效的单个只读动作，未操作网页',
 evidence:'引用无法对应到已读取的报表行，未采纳该引用',
 verify:'已结束网页操作，需要核对已有数据',
 changed:'页面发生变化，已请求重新读取，未重放上一步',
 loading:'报表加载较慢，已请求重新读取，未重放上一步'
});

// Resolve and validate the WHOLE citation set before pagination, persistence
// or final delivery. Never substitute the current page for an unknown one.
function citations(evidence,observations){
 if(!Array.isArray(evidence)||!evidence.length||evidence.length>12)return invalid('evidence');
 const used=new Map();
 for(const ref of evidence){
  if(!object(ref))return invalid('evidence');
  const row=observations.get(ref.snapshotId);
  if(!row||row.blocked||ref.quote!=null&&typeof ref.quote!=='string')return invalid('evidence');
  const quote=ref.quote?.trim()||'',matches=[];
  for(const [i,t] of row.tables.entries()){
   for(let j=1;j<t.length;j++){
    const content=t[j].join('\t');
    if(ref.table!==undefined||ref.row!==undefined){
     if(ref.table!==i+1||ref.row!==j||quote&&!content.includes(quote))continue;
    }else if(!quote||quote.length>400||!content.includes(quote)||!t[j].some(c=>/\d/.test(c)&&quote.includes(c)))continue;
    matches.push({table:i+1,row:j,quote:content});
   }
  }
  if(matches.length!==1)return invalid('evidence');
  if(!used.has(row))used.set(row,[]);
  const found=used.get(row);
  if(!found.some(r=>r.table===matches[0].table&&r.row===matches[0].row))found.push(matches[0]);
 }
 return {action:'finish',used};
}

// Aliases belong to one site and observation. A prior menu may have exactly
// the same labels in a different order. Never use a naked index, a guessed
// selector or an old alias as the identity of a current element.
export function reportDecisionView(site,page,pages,prior,moves){
 const prefix={dmp:'D',sycm:'S',bi:'B',chanmama:'C'}[site];
 const ids=new Map(pages.map((p,i)=>[p.snapshotId,prefix+(i+1)]));
 const id=ids.get(page.snapshotId);
 const observations=new Map([...prior,page].map(p=>[ids.get(p.snapshotId),p]));
 const targets=new Map();
 const controls=page.controls.filter(c=>c.actions.includes('click')).map((c,i)=>{
  const ref=id+'-'+(i+1);
  targets.set(ref,c);
  return {ref,label:c.label,actions:['click']};
 });
 const history=prior.map(p=>({snapshotId:ids.get(p.snapshotId),url:p.url,text:p.text.slice(0,1600),
  title:p.title,position:p.scroll?.position,headers:p.tables.map(t=>t[0]),rowCounts:p.tables.map(t=>t.length-1)}));
 const view={snapshotId:id,url:page.url,title:page.title,observedAt:page.observedAt,text:page.text,
  tables:page.tables,controls,section:page.section,monitor:page.monitor,scroll:page.scroll&&{...page.scroll,contentHash:undefined}};
 const steps=moves.map(m=>({...m,snapshotId:ids.get(m.snapshotId)}));
 function decode(response,verify){
  const message=response?.message;
  const choice=parse(message?.content);
  if(message?.tool_calls?.length||!object(choice))return invalid('format');
  if(choice.action==='blocked')return typeof choice.reason==='string'&&choice.reason.trim()?
   {action:'blocked',reason:choice.reason.trim().slice(0,400)}:invalid('format');
  if(choice.action==='no_data')return {action:'no_data'};
  if(choice.action==='finish')return citations(choice.evidence,observations);
  if(verify)return invalid('verify');
  if(choice.snapshotId!=null&&choice.snapshotId!==id)return invalid('control');
  if(Object.keys(choice).some(k=>!['action','ref','value','reason','label','snapshotId'].includes(k)))return invalid('format');
  if(choice.action==='click'&&choice.value==null){
   const current=targets.get(choice.ref);
   if(!current||choice.label!=null&&choice.label!==current.label)return invalid('control');
   return {action:'click',ref:current.ref,label:current.label};
  }
  if(choice.action==='scroll'&&choice.ref==null){
   const direction=choice.value;
   if(!['up','down'].includes(direction)||page.scroll?.[direction]!==true)return invalid('scroll');
   return {action:'scroll',value:direction};
  }
  return invalid('format');
 }
 return {page:view,history,moves:steps,decode};
}
