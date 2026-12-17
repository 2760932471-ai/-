import {randomUUID} from 'node:crypto';
import {callModel,requireChatModel} from '../workforce/model.js';
import {allowedModel,policyEntry} from '../workforce/routing-catalog.js';
import {createUsageLedger} from './usage.js';

export function createProviderRuntime({getData,storage,leases,scheduleResource,invoke=callModel}){
 const ledger=createUsageLedger(storage);
 function validate(meta,model,returned=false){
  const data=getData(),g=meta.goalId&&data.goals.find(g=>g.id===meta.goalId);
  if(meta.goalId&&(!g||g.version!==meta.version||g.paused&&!meta.chat))throw Error(returned?'目标或任务版本已更新，旧回复仅保留为回执':'目标或任务版本已更新，本次未提交');
  if(meta.runId&&!data.runs.some(r=>r.id===meta.runId&&r.status==='running'))throw Error('任务步骤已撤销');
  if(meta.nodeId&&meta.runId&&!g.flow?.nodes.some(n=>n.runId===meta.runId&&n.id===meta.nodeId&&n.status==='running'))throw Error('本步计划已经调整');
  if(!meta.probe){
   if(meta.kind!=='image'&&model.id&&(meta.registered||data.models.some(m=>m.id===model.id)))requireChatModel(data,model.id,model.revision);
   const need=meta.need||'reasoning',scope=meta.kind==='image'?'image':'workspace';
   if(!allowedModel(data,model,need,scope))throw Error('模型权限、范围或连接版本已变化，未发送资料');
   if(meta.visual&&data.routingPolicy&&!allowedModel(data,model,'vision'))throw Error('当前连接未获准处理图片资料');
   if(!returned&&meta.automatic&&ledger.cooling(model.id,model.revision))throw Error('自动连接连续超时，短暂暂停，请稍后再试');
  }
  meta.check?.();
 }
 function context(meta,model){
  const data=getData(),g=meta.goalId&&data.goals.find(g=>g.id===meta.goalId);
  return {...meta,revision:meta.revision||g?.execution?.revision||1,policy:data.routingPolicy?.revision,
   price:policyEntry(data,model)?.price,callId:meta.callId||randomUUID()};
 }
 async function modelCall(model,messages,tools=[],options={}){
  const {runtimeRequest,...rest}=options;
  const meta=context(runtimeRequest||{role:options.purpose||'employee',probe:options.purpose==='model_test'},model);
  meta.registered=!!model.id&&getData().models.some(m=>m.id===model.id);
  meta.visual=messages.some(m=>Array.isArray(m.content)&&m.content.some(c=>c?.type==='image_url'||c?.type==='input_image'));
  return scheduleResource('model',meta.goalId,async()=>{
   validate(meta,model);
   let live;
   const open=attempt=>{validate(meta,model);live=ledger.begin(meta,model,attempt);};
   const close=result=>{
    if(!live)return;
    ledger.finish(live,result);live=null;
   };
   // Chat Completions may negotiate field names. Every actual network
   // attempt has a distinct row, even if the provider rejects a parameter.
   if(invoke===callModel&&model.provider!=='codex-local'){
    rest.onTransportAttempt=open;
    rest.onParameterRetry=transport=>close({transport,retry:true});
   }else open(1);
   let response;
   try{response=await invoke(model,messages,tools,rest);}
   catch(error){close({error});throw error;}
   close({response});
   try{validate(meta,model,true);}catch(error){ledger.adoption(meta.callId,'superseded');throw error;}
   return response;
  },meta.background);
 }
 const bind=info=>(model,messages,tools,options)=>modelCall(model,messages,tools,{...options,runtimeRequest:info});
 const forRun=run=>bind({goalId:run.goalId,version:run.goalVersion,runId:run.id,chat:run.purpose==='chat',
  role:'employee',actor:run.agentId,phase:run.purpose,probe:!!(run.config?.modelTest||run.config?.modelDiagnostic),
  check:()=>{
   const staff=run.config?.employee;
   if(!staff)return;
   const active=getData().employees.find(e=>e.id===staff.id);
   if(!active?.enabled||active.revision!==staff.revision)throw Error('员工已更新或停用');
  }});
 async function submitImage(job,work,check,deferred=false){
  return scheduleResource('image',job.goalId,async()=>{
   const data=getData(),goal=data.goals.find(g=>g.id===job.goalId);
   const row=data.imageJobs?.find(j=>j.id===job.id);
   if(row?.status!=='running')throw Error('图像任务已撤回');
   const meta=context({kind:'image',goalId:job.goalId,version:job.goalVersion??goal?.version,
    nodeId:goal?.flow?.nodes.find(n=>n.imageJobId===job.id)?.id,role:'image',need:'image',callId:job.id,
    phase:job.selectionExample?.kind==='detail'?'选品详情页图':job.selectionExample?.kind==='main'?'选品主图':
     job.selectionExample?'内容方案示例图':job.trial?'试生成':'生成图片',check},job.config);
   validate(meta,job.config);
   return leases.run('image/'+job.id,'billable',async lease=>{
    let id,response;
    const start=()=>{
     lease.check();validate(meta,job.config);
     if(id)throw Error('图片请求已提交，不再重复发送');
     id=ledger.begin(meta,job.config);
    };
    if(!deferred)start();
    try{response=await work(start);}
    catch(error){
     if(id){
      const record=ledger.finish(id,{error});
      if(record.status==='unknown'&&!error?.outcome)throw Object.assign(Error('图片服务结果未确认，请先核对回执。'),{outcome:'unknown',imageSafe:true});
     }
     throw error;
    }
    if(!id)throw Error('缺少图片提交凭证');
    ledger.finish(id,{response});
    lease.check();
    return response;
   });
  });
 }
 return {modelCall,bind,forRun,submitImage,ledger};
}
