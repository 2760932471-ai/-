// Server and workbench share these exact identifiers. Display names and
// planner output can never select a provider, credential or URL.
const astra='gpt-6.3-astra',backup='gpt-6.2-astra',sol='gpt-6.2-sol',terra='gpt-6.1-terra',mini='gpt-4.1-mini';
export const modelRoles={
 reasoning:{label:'复杂规划与关键决策',models:[astra,backup,sol]},
 routine:{label:'常规分析与写作',models:[sol,astra,backup]},
 extract:{label:'字段提取与分类',models:[mini,sol,astra,backup]},
 page:{label:'网页内容与控件判断',models:[terra,sol,astra,backup]},
 vision:{label:'查看图片附件',models:[terra]}
};

// A workspace can reorder existing names only. It cannot add a provider,
// opt a model into a new capability or disable the remaining fallbacks.
function validOrder(key,names){
 const defaults=Object.hasOwn(modelRoles,key)&&modelRoles[key].models;
 return defaults&&defaults.length>1&&Array.isArray(names)&&names.length===defaults.length&&
  defaults.every(name=>names.includes(name));
}
export function orderedModels(key,order){
 return [...(validOrder(key,order?.[key])?order[key]:modelRoles[key].models)];
}
export function checkedModelOrder(order){
 if(!order||Array.isArray(order)||typeof order!=='object'||
    ![Object.prototype,null].includes(Object.getPrototypeOf(order))||
    !Object.entries(order).every(([key,names])=>validOrder(key,names))){
  throw Error('模型顺序无效，请按原场景排列全部候选模型，不能遗漏、重复或添加其他模型。');
 }
 return Object.fromEntries(Object.entries(order).map(([key,names])=>[key,[...names]]));
}

export function taskNeed(text='',decision={},planning=false){
 if(decision.marketStudy?.openCategory||decision.marketStudy?.verifiedOnly||decision.inquiry||/还没想好|卖什么|你来定|怎么选|是否值得|适合.*卖|权衡|取舍|矛盾|冲突|反证|根因|多来源|决策|战略|方案评估|风险评估|交叉验证|多方核实|分析原因|原因分析/.test(text))return 'reasoning';
 if(/提取|抽取|字段映射|打标签|按.*分类|格式化|转成(?:表格|JSON|CSV)/i.test(text))return planning?'routine':'extract';
 if(/润色|改写|翻译|摘要|总结|整理|撰写|写.*(?:文案|标题|邮件|介绍|脚本)|常规|日报|周报|汇总|比价|按.*排序/.test(text))return 'routine';
 return planning?'reasoning':'routine';
}

// Validate proposed roles against actual steps, including any nodes
// reconciled or replaced by the platform. Never let a proposal enable vision.
export function checkedModelNeeds(plan,items){
 if(!Array.isArray(items))return [];
 const needs=[];
 for(const node of plan.nodes){
  if(!/^(analysis\.reason|research\.compare|evidence\.collect|sourcing\.1688|copy\..+|audience\.sms_draft)$/.test(node.capability))continue;
  const need=items.find(item=>item?.nodeId===node.id)?.need;
  if(['routine','reasoning'].includes(need)||need==='extract'&&node.capability==='analysis.reason'&&
    taskNeed(plan.contract.brief,plan.contract.decision)==='extract')needs.push({nodeId:node.id,need});
 }
 return needs;
}

export function stepNeed(goal,node){
 const plan=goal.flow.plan;
 const suggested=plan?.modelNeeds?.find(item=>item.nodeId===node?.id)?.need;
 if(node?.capability==='analysis.reason'){
  const need=taskNeed(plan?.contract?.brief||goal.text,plan?.contract?.decision);
  if(need==='reasoning'||plan?.deliberation?.mode==='open')return 'reasoning';
  return suggested||need;
 }
 if(node?.capability?.startsWith('copy.')||node?.capability==='audience.sms_draft')return suggested||'routine';
 return suggested||'reasoning';
}

export const generationLabels={queued:'排队中',running:'生成中',succeeded:'出图成功',failed:'出图失败',unknown:'结果待确认'};
export function modelDirectory(state){
 return [...(state.workforce?.models||[]),...(state.images?.models||[]).map(m=>({...m,type:'image'}))];
}
export function modelStatus(m){
 if(m.type==='image'){
  if(!m.enabled)return '已停用';
  if(!m.credentialConfigured)return m.provider==='codex_local'?'待连接':'缺少密钥';
  const latest=Object.values(m.recent||{}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
  if(latest)return (latest.mode==='reference'?'参考图':'文生图')+' · '+generationLabels[latest.status];
  if(m.lastTest?.revision!==m.revision)return '已配置';
  return m.lastTest.status==='succeeded'?'已识别 · 未出图':'检查失败';
 }
 if(m.enabled===false)return '已停用';
 if(m.lastTest?.revision===m.revision&&m.lastTest.status==='failed')return '测试失败';
 if(!m.credentialConfigured)return m.provider==='codex-local'?'桥接未启用':'待配置';
 return m.lastTest?.revision===m.revision&&m.lastTest?.status==='succeeded'?'可调用':'待测试';
}
