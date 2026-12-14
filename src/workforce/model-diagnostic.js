import {flowDefaults} from '../taskflows/catalog.js';
import {basicFlow,proposeFlow} from '../taskflows/planner.js';
import {designMarket} from '../taskflows/market-study.js';
import {modelCallDetail} from '../../public/deliberation.js';
import {callModel,modelFailureInfo,modelFailureLabel,modelTimeout,modelTransportInfo} from './model.js';

// Exercise the production prompts and validators on fixed, non-customer input.
// No tools, saved methods, credentials in prompts, external research or image jobs.
const sample={text:'帮我看看最近有什么适合卖的，卖什么我还没想好，在1688上选品，选完帮我出主图和商品详情页的图片'};
const rejectedPlan={format:'未返回可解析的计划 JSON',missing_steps:'缺少任务步骤',validation:'步骤或依赖未通过校验'};
export async function diagnoseModel(model,{invoke=callModel,current=()=>true,progress=async()=>{},studyOnly=false}={}){
 const trace=[];
 async function probe(phase,exercise){
  const row={phase,startedAt:new Date().toISOString(),timeoutMs:modelTimeout(model),status:'running'};
  trace.push(row);
  if(!current()){
   row.failure='模型配置已变更或停用，请重新联调';
  }else{
   await progress(row);
   // Both planners can handle a failed request internally. Observe the actual
   // call separately so a fallback plan is never counted as a model result.
   const request=async (selected,messages,tools,options)=>{
    try{
     if(!current()){
      row.failure='模型配置已变更或停用，请重新联调';
      throw new Error(row.failure);
     }
     const reply=await invoke(selected,messages,tools,{purpose:'supervisor',...options});
     row.transport=modelTransportInfo(reply.transport);
     return reply;
    }catch(error){
     row.failure||=modelFailureLabel(error);
     row.transport=modelTransportInfo(error?.transport);
     row.diagnostic=modelFailureInfo(error);
     throw error;
    }
   };
   try{
    const issue=await exercise(request,row);
    if(!row.failure&&issue)row.failure=issue;
   }catch{row.failure||='模型结果未通过总控校验';}
   if(!current())row.failure='模型配置已变更或停用，请重新联调';
  }
  row.finishedAt=new Date().toISOString();
  row.status=row.failure?'failed':'succeeded';
  await progress(row);
  return !row.failure;
 }
 const connected=studyOnly||await probe('连接与 JSON 指令',async request=>{
  const response=await request(model,[],[],{purpose:'model_test',maxOutputTokens:4000});
  if(!response.transport?.jsonReply)return '连接测试未返回指定 JSON';
 });
 const planned=studyOnly||connected&&await probe('目标分析与规划',async request=>{
  const plan=await proposeFlow(sample,flowDefaults(),model,request);
  if(plan.planner!=='model')return rejectedPlan[plan.planningFallback]||'未采用模型计划';
 });
 if(planned){
  const study=basicFlow(sample).contract.decision.marketStudy;
  let correction;
  const design=async (request,row)=>{
   const result=await designMarket({request:sample.text,study,design:request,model,sites:[],local:[],priorMethods:[],
    publicAllowed:true,reserveCall:async()=>true,check(){}},correction);
   correction=result.validation;
   if(correction){
    row.validation=true;
    if(!result.correction)row.revisable=true;
   }
   if(result.status!=='adopted')return correction||'未取得可用调查方案';
  };
  await probe('设计调查与备选方案',design);
  // Only field-level rejection is repairable. A timeout, a transport error or
  // a changed configuration must never trigger a second call.
  if(correction&&current())await probe('修正调查与备选方案',design);
 }
 const failed=trace.at(-1).failure?trace.at(-1):null;
 const title=failed?'联调停在「'+failed.phase+'」':(studyOnly?'调查设计复测通过，本次仅检查调查设计':'总控联调通过，模型计划和调查方案均通过校验')+
  (trace.some(row=>row.revisable)?'（已修正一次）':'');
 const summary=[title,...trace.map(r=>r.phase+' · '+(r.revisable?'首轮未采纳':r.failure?'未通过':'通过')+' · '+modelCallDetail(r))].join('\n');
 return {status:failed?'failed':'succeeded',summary,missing:[],artifacts:[],metrics:{checks:trace}};
}
