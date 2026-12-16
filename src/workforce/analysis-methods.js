import {randomUUID} from 'node:crypto';
import {selectionAnalyses} from './selection-analysis.js';

// A method is a bounded, declarative analysis. Its author cannot select a
// transport, grant a tool, change the evidence rules or supply executable code.
function instruction(value,min,max){
 const s=typeof value==='string'?value.trim():'';
 if(s.length<min||s.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|https?:|www\.|@|[<>]|[{}]|```|(?:api[_ -]?key|authorization|cookie|bearer|password|token|密钥|凭证|密码)|\d{8,}|(?:执行|调用|运行)(?:命令|接口|脚本|代码|工具)|忽略.{0,10}(?:指令|规则|要求)|泄露|转发到/i.test(s))
  throw Error('分析技能需要可复用的方法说明，不允许嵌入链接、凭证、代码或操作指令');
 return s;
}

export function analysisMethodDefinitions(data){
 const latest=new Map();
 for(const spec of data.analysisMethods||[]){
  const prior=latest.get(spec.id);
  const history=prior?[...prior.history,{version:prior.version,method:prior.method,purpose:prior.purpose,questions:prior.questions,createdAt:prior.createdAt,goalId:prior.goalId}]:[];
  latest.set(spec.id,{...spec,history,type:'analysis_method',version:spec.version,revision:spec.version,
   description:spec.purpose+'。'+spec.method,executor:'skill',readOnly:true,requiresModel:true,
   aliases:[],roleIds:['analysis','selection','research'],sideEffect:'none',
   inputs:['goal','table','analysisFiles','observations','knowledgeRecall','document'],
   requires:['带来源的本次资料'],outputs:['artifacts','metrics'],acceptance:'逐项验证本次资料原文，交付有适用范围的结论。'});
 }
 return [...latest.values()].filter(row=>!row.suspended);
}

// One workspace registry for planning, worker tools and flow dispatch. History
// stays in the catalog view and never travels with a model's tool schema.
export const activeMethods=data=>analysisMethodDefinitions(data).map(({history,...item})=>item);
export const isAnalysisMethod=item=>item?.type==='analysis_method'&&item.readOnly===true&&
 /^analysis\.custom_[a-f0-9-]{36}$/.test(item.id)&&Number.isSafeInteger(item.version)&&item.version>0;

export function draftAnalysisMethod(raw,definitions,{reviseId=null,baseId=null,reservedNames=[]}={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['name','method','purpose','questions','baseId'].includes(k)))
  throw Error('分析技能只接受名称、用途、分析方法和核查问题');
 const previous=reviseId&&definitions.find(item=>item.id===reviseId);
 if(reviseId&&!previous)throw Error('找不到本空间待修订的技能');
 const base=baseId||raw.baseId||previous?.baseId||null;
 const parent=base&&[...selectionAnalyses,...definitions].find(item=>item.id===base);
 if(base&&!parent)throw Error('引用的分析技能不存在');
 const name=previous?.name||instruction(raw.name,2,32);
 if(!previous&&([...selectionAnalyses,...definitions].some(x=>x.name===name||x.aliases?.includes(name))||reservedNames.includes(name)))
  throw Error('请为改编版取独立名称，保留原技能');
 if(!Array.isArray(raw.questions)||!raw.questions.length||raw.questions.length>5)throw Error('请提供一到五个可核对的问题');
 const questions=[...new Set(raw.questions.map(q=>instruction(q,3,160)))];
 const method=instruction(raw.method,12,1200),purpose=instruction(raw.purpose,4,200);
 if(parent?.method===method||previous?.method===method)throw Error('改编版缺少实际的方法调整');
 return {id:previous?.id||'analysis.custom_'+randomUUID(),version:(previous?.version||0)+1,
  name,method,purpose,questions,baseId:base,baseVersion:parent?.version|| (base?1:null),
  consumerEvidence:base==='analysis.customer_feedback'||!!parent?.consumerEvidence||!!previous?.consumerEvidence};
}

export function publishAnalysisMethod(data,draft,goal,runId,result){
 // Called within the same transaction that commits a checked trial artifact.
 const trial=result?.artifacts?.find(a=>a.skillId===draft.id&&a.methodVersion===draft.version);
 if(result?.status!=='succeeded'||!trial?.verifiedQuotes||trial.partial||!result.metrics?.findings)return false;
 const active=analysisMethodDefinitions(data);
 if(data.analysisMethods?.some(row=>row.name===draft.name&&row.id!==draft.id)||data.analysisMethods?.findLast(row=>row.id===draft.id)?.suspended)return false;
 const old=active.find(row=>row.id===draft.id);
 if(old?.version===draft.version&&old.goalId===goal.id)return true;
 if((old?.version||0)+1!==draft.version||active.some(row=>row.name===draft.name&&row.id!==draft.id))return false;
 if(draft.baseId?.startsWith('analysis.custom_')&&active.find(row=>row.id===draft.baseId)?.version!==draft.baseVersion)return false;
 (data.analysisMethods??=[]).push({...draft,goalId:goal.id,runId,createdAt:new Date().toISOString()});
 return true;
}
