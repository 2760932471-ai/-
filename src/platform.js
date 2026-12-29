import {supervisorRuntime} from './taskflows/supervisor-runtime.js';
import {retainBusinessMemory} from './taskflows/business-memory.js';
import {growthCatalog,changeGrowth} from './runtime/growth.js';
import {activeOutcomes,recordOutcomeEvent,outcomeHistory,outcomeCategory,outcomeSku,summarizeOutcomes} from './runtime/outcomes.js';
import {selectionGuide,saveSelectionGuide} from './workforce/muyaju-process.js';
import {decisionTarget} from './runtime/revisions.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {trackMission,missionView,evidenceIndex,missionBlock,recordDecision,stopState} from './runtime/mission.js';
import {createProviderRuntime} from './runtime/providers.js';
import {saveRoutingPolicy} from './workforce/routing-catalog.js';
import {modelProfiles,addModelProfiles} from './workspace-models.js';
import {reviewedSpecialist} from './taskflows/capability-growth.js';
import {analysisMethodDefinitions,activeMethods} from './workforce/analysis-methods.js';
import {createConnectorManager} from './connectors.js';
import {createInitiativeManager} from './initiative/manager.js';
import {createInitiativeConnectorReader} from './initiative/connector-evidence.js';
import {createEvidenceValidator} from './initiative/evidence.js';
import {proposeInvestigation,assessInvestigation,reviewOutcome} from './initiative/reasoning.js';
import {createFlowTemplateManager} from './taskflow-templates.js';
import {ensureArtifactReviews,requiredArtifacts,registerArtifact,reviewArtifact,assertArtifactsAccepted,checkArtifactCompletion,supersedeArtifact} from './artifact-reviews.js';
import {prepareEmployeeSkill,employeeStrategyResolver,recordEmployeeStrategyDelivery} from './workforce/experience-use.js';
import {attachmentEvidence,withAttachmentMaterial} from '../public/task-attachment-context.js';
import {attachmentLimits} from '../public/task-attachment-limits.js';
import {inspectTaskAttachment} from '../public/task-attachment-content.js';
import {readPdfAttachment} from './task-attachment-pdf.js';
import {requestParts,webSkillInput,workspaceSourcesOnly} from '../public/goal-language.js';
import {runWebSkill} from './workforce/web-skills.js';
import {createMethodSearch} from './taskflows/method-search.js';
import {createMethodLibrary} from './workforce/method-library.js';
import {applyCandidateSourcingMethod} from './workforce/sourcing-skill-routing.js';
import {searchGithubSkillManifests} from './workforce/github-skill-search.js';
import {fetchPublicPage,readGithubSkillIndex} from './public-web-transport.js';
import {createReportStore} from './workforce/report-store.js';
import {checkBrowserStep} from './browser/browser-sessions.js';
import {safeSearchEntry,sourcingSearch} from '../public/sourcing.js';
import {createTaskflowManager} from './taskflows/manager.js';
import {prepareContent,imageOutputs,assertContentEvidence} from './workforce/content-preparation.js';
import {createProductionManager} from './workforce/production.js';
import {createImages} from './images.js';
import {imageFiles} from './image-transport.js';
import {createStoreOperations} from './store-operations.js';
import {createIntegrations} from './integrations.js';
import {createResearchManager,researchInputs,assertResearch,collectResearch,isResearchGoal} from './workforce/research.js';
import {contentPacks,validateCopyBrief} from './workforce/content.js';
import {discussionMembers,contextSettings,selectConversation} from './workforce/conversation.js';
import {createPlanningManager,assertPlanCurrent} from './workforce/planning.js';
import {invokeExternal} from './workforce/external-transport.js';
import {externalDefinitions,externalBlockers,publicExternal} from './workforce/external.js';
import {skillDefinitions} from './workforce/skills.js';
import {knowledgeMediaFiles} from './knowledge-media.js';
import {initialKnowledge,createKnowledgeManager} from './knowledge.js';
import {initialSources,createSourceManager} from './sources.js';
import {defaultEmployees,codeDraftBlocker} from './workforce/employees.js';
import {createExperienceManagement,migrateEmployeeExperiences} from './workforce/experience-management.js';
import {createExperienceDistiller} from './workforce/experience-distill.js';
import {createExperienceAnalytics} from './workforce/experience-analytics.js';
import {interruptEmployeeLearning} from './workforce/experience-queue.js';
import {createTeamManager} from './workforce/team.js';
import {createRecordManagement} from './record-management.js';
import {runEmployee} from './workforce/runtime.js';
import {diagnoseModel} from './workforce/model-diagnostic.js';
import {callModel,requireChatModel,analysisRoute,modelTimeout} from './workforce/model.js';
import {executeSkill} from './workforce/skills.js';
import {randomUUID} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {createResourcePool,createLeases} from './runtime/resources.js';
import {openRuntimeStorage} from './runtime/storage.js';
import path from 'node:path';
import {createGoal,goalAction,tickGoal} from './goals.js';
import {defaultConfigs,publicConfig,validateConfig,invokeAgent} from './agents/registry.js';
import {financeFields,testSample} from './agents/builtins.js';
const now=()=>new Date().toISOString();
const event=(g,text,card)=>g.messages.push({id:randomUUID(),role:'coordinator',author:g.mode==='flow'?'目标总控':'数字员工',text,card,at:now()});
const conflict=message=>Object.assign(new Error(message),{status:409});
// Decode and fingerprint before entering the workspace transaction. Only metadata
// and extracted task material belong in platform.json; the original bytes are
// stored separately and retrieved using the task and attachment IDs together.
async function prepareGoalUploads(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>attachmentLimits.count)throw Error('每个任务最多可添加 '+attachmentLimits.count+' 个附件');
 const uploads=[];
 let total=0;
 for(const item of value){
  const name=typeof item?.name==='string'?item.name.trim():'';
  if(!name||name.length>240||/[\u0000-\u001f\u007f/\\]/.test(name)||name==='.'||name==='..')throw Error('附件文件名无效');
  const encoded=item.base64;
  if(typeof encoded!=='string'||!encoded.length)throw Error('附件“'+name+'”没有文件内容');
  if(encoded.length>4*Math.ceil(attachmentLimits.fileBytes/3))throw Error('附件“'+name+'”超过单个文件 8 MiB 的限制');
  if(encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('附件“'+name+'”编码无效');
  const size=encoded.length/4*3-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0);
  total+=size;
  if(size>attachmentLimits.fileBytes||total>attachmentLimits.totalBytes)throw Error('单个附件最多 8 MiB，每个任务附件合计最多 16 MiB');
  const binary=atob(encoded),bytes=new Uint8Array(size);
  for(let i=0;i<size;i++)bytes[i]=binary.charCodeAt(i);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const sha256=Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
  uploads.push({name,mime:typeof item.mime==='string'?item.mime:'',size,sha256,bytes,encoded});
 }
 return uploads;
}
export async function createPlatform(dataDir,{workspace=()=>null,resources=createResourcePool(),chromeForGoal,agentBrowser,getBrowser=()=>agentBrowser,getSiteDirectory=getBrowser,invoke=invokeAgent,modelCall:invokeModel=callModel,sourceTransport,embed,embeddingConfig,externalCall=invokeExternal,searchCall,webPageRead,skillIndexRead=readGithubSkillIndex,selectImageSkill,storeCall,nativeStoreCall,imageCall,imageReady,imageTest,connectorRequest,flowSkillCall,offerSearch,offerDetail,photoDownload,initiativeClock=Date.now}={}){
 await mkdir(dataDir,{recursive:true});
 const storage=openRuntimeStorage(dataDir);
 const leases=createLeases(storage);
 function scheduleResource(kind,goalId,work,background=false){
  const task=data.goals.find(g=>g.id===goalId);
  const version=task?.version;
  return resources.run(kind,workspace()?.id||'default',task?.initiative&&!task.initiativeControl?.adopted||background,async wait=>{
   requireActive();storage.guard();
   const current=goalId&&data.goals.find(g=>g.id===goalId);
   if(task&&(!current||current.version!==version||current.paused&&!task.paused||current.initiativeControl?.epoch!==task.initiativeControl?.epoch))throw conflict('等待执行期间目标已更新');
   storage.metric(kind+'_wait_ms',wait,goalId);
   const start=performance.now();
   try{return await work();}
   finally{storage.metric(kind+'_ms',performance.now()-start,goalId);}
  });
 }
 let data;
 try{
  data=await storage.load();
  if(!data){
   let goals=[];
   try{goals=JSON.parse(await readFile(path.join(dataDir,'goals.json'),'utf8'));}
   catch(e){if(e.code!=='ENOENT')throw e;}
   data={schemaVersion:1,agents:defaultConfigs(),goals,runs:[],requests:{}};
  }
  if(data.schemaVersion!==1||!Array.isArray(data.goals)||!Array.isArray(data.agents)||!Array.isArray(data.runs))
   throw Error('平台存储格式错误');
 }catch(e){storage.close();throw e;}
 data.externalSkills??=[];data.employees??=defaultEmployees();data.models??=[];data.sources??=initialSources();data.materials??=[];data.knowledge??=initialKnowledge();
 for(const model of data.models)if(model.provider==='api'&&!model.timeoutPolicy){
  model.timeoutMs=modelTimeout(model);
  model.timeoutPolicy=2;
 }
 for(const e of defaultEmployees())if(!data.recordBin?.some(r=>r.kind==='employees'&&r.id===e.id)&&
  !data.employees.some(x=>x.id===e.id||(!e.specialty&&x.mode!=='code'&&x.roleId===e.roleId&&!x.specialty)))data.employees.push(e);
 for(const doc of data.knowledge.documents)if(doc.index.status==='indexing')doc.index={status:'failed',error:'服务重启中断索引，请重试'};
 for(const s of data.sources)if(s.syncing){s.syncing=false;s.lastSync={status:"failed",at:now(),error:"服务重启中断同步，请重试"};}
 // Resolve the current grant for staff and experience lookups. It never
 // becomes part of the saved platform file or a user-supplied task.
 const providers=createProviderRuntime({getData:()=>data,storage,leases,scheduleResource,invoke:invokeModel});
 const {modelCall,ledger}=providers;
 const scoped=d=>Object.defineProperty(d,'workspaceScope',{get:workspace,enumerable:false,configurable:true});
 scoped(data);
 for(const goal of data.goals)if(goal.execution?.schema!==1)trackMission(goal,workspace());
 migrateEmployeeExperiences(data);
 let chain=Promise.resolve(),pumping=false,archived=false;
 let memoryCurrent=()=>true;
 function requireActive(){
  if(archived)throw Object.assign(Error('工作空间已删除'),{status:404});
 }
 async function transaction(fn){
  const queued=performance.now();
  const op=chain.then(async()=>{
   requireActive();
   const waited=performance.now()-queued;
   const next=scoped(structuredClone(data));
   const result=await fn(next);
   storage.guard();
   const priorGoals=new Map(data.goals.map(g=>[g.id,g]));
   for(const goal of next.goals){
    trackMission(goal,workspace(),priorGoals.get(goal.id));
    const stored=goal.flow?.supervision?.memory;
    if(stored)retainBusinessMemory(next,goal,stored,memoryCurrent);
   }
   await storage.save(next,{asyncFile:true,waited});
   data=next;
   // Model adoption is assigned by the orchestrator after validation. Keep
   // it separate from the provider response and human acceptance.
   for(const goal of data.goals){
    if(!goal.flow?.modelCalls?.length)continue;
    const old=new Map(priorGoals.get(goal.id)?.flow?.modelCalls?.map(c=>[c.id,c.adoption]));
    for(const call of goal.flow.modelCalls)if(call.adoption&&call.adoption!==old.get(call.id))
     ledger.adoption(call.id,call.adoption);
   }
   return structuredClone(result);
  });
  chain=op.catch(()=>{});return op;
 }
 await transaction(d=>{
  for(const listing of d.channelListings||[])if(listing.status==='submitting')listing.status='unknown';
  for(const j of d.imageJobs||[])if(j.status==='running'){
   j.status='unknown';
   j.error='服务重启中断出图，结果未确认。不会自动重新提交或扣费';
   if(j.selectionExample){
    const flow=d.goals.find(g=>g.id===j.goalId)?.flow;
    const state=j.selectionExample.kind==='detail'?flow?.selectionDetail:flow?.selectionExample;
    if(state?.jobId===j.id)Object.assign(state,{status:j.status,message:j.error});
   }
  }
  for(const o of d.storeOperations||[])if(o.status==='submitting'){
   o.status='unknown';
   o.message='服务重启中断结果确认。请回查平台状态，不会重复提交';
  }
  for(const r of d.runs)if(r.status==='running'){
   r.status='interrupted';
   r.error='服务重启中断了本次调用，请确认后重试';
   r.finishedAt=now();
   const g=d.goals.find(g=>g.id===r.goalId);
   if(g?.runtime?.runId===r.id)g.runtime={...g.runtime,status:'failed',error:r.error};
  }
 });
 const findGoal=(d,id)=>{const g=d.goals.find(g=>g.id===id);if(!g)throw Object.assign(new Error('目标不存在'),{status:404});return g;};
 const findAgent=(d,id)=>{const a=d.agents.find(a=>a.id===id);if(!a)throw Object.assign(new Error('Agent不存在'),{status:404});return a;};
 const sources=createSourceManager({getData:()=>data,transaction,transport:sourceTransport});
 const taskFiles=knowledgeMediaFiles(path.join(dataDir,'task-files'));
 const knowledge=createKnowledgeManager({getData:()=>data,transaction,mediaFiles:knowledgeMediaFiles(dataDir),embed,configuration:embeddingConfig});
 const experiences=createExperienceManagement({getData:()=>data,transaction});
 const employeeLearning=createExperienceDistiller({getData:()=>data,transaction,modelCall});
 const strategyAnalytics=createExperienceAnalytics({getData:()=>data,transaction});
 if(data.employeeLearningJobs?.some(job=>job.status==='running'))await transaction(interruptEmployeeLearning);
 const integrations=createIntegrations({getData:()=>data,transaction,searchCall,storeCall,nativeStoreCall});
 const methodLibrary=createMethodLibrary({getData:()=>data,transaction});
 const webOptions={integrations,readPage:webPageRead};
 const skillReadOptions=signal=>({integrations,readPage:url=>(webPageRead||fetchPublicPage)(url,{signal})});
 const skillWeb={
  managesProbeBudget:true,
  resolveMethod:request=>methodLibrary.resolve(request,skillWeb),
  searchRegistry:(query,{signal,reserveCall}={})=>searchGithubSkillManifests(query,{readJSON:async url=>{
   if(reserveCall && !await reserveCall('search_registry'))throw new Error('本轮方法检索已达到调用预算');
   return skillIndexRead(url,{signal});
  }}),
  async search(query,{signal,reserveCall,onResult}={}){
   const result=await runWebSkill('web.search',{query},{...skillReadOptions(signal),reserveCall});
   if(onResult){
    const issue=result.failureKind==='budget'?'调查预算已用完':/超时/.test(result.summary)?'搜索请求超时':
     /代理|网络/.test(result.summary)?'网络或代理连接失败':/HTTP (?:401|403)|授权/.test(result.summary)?'来源拒绝访问':'未获取搜索结果';
    onResult({provider:result.metrics?.provider,issue:result.status==='succeeded'?'':issue});
   }
   return result.metrics?.sources||[];
  },
  async read(url,{signal,reserveCall}={}){
   const result=await runWebSkill('web.read',{url},{...skillReadOptions(signal),reserveCall});
   const page=result.artifacts?.[0];
   return result.status==='succeeded'&&page?{body:page.body,url:page.evidence}:null;
  }
 };
 const images=createImages({getData:()=>data,submitImage:providers.submitImage,selectionEvidence:(g,d,options)=>flows.selectionEvidence(g,d,options),reviewExample:(...args)=>flows.reviewExample(...args),transaction,knowledge,files:imageFiles(dataDir),readGoalAttachment,photoDownload,imageCall,imageReady,imageTest,skillWeb,selectImageSkill});
 const employeeTools=()=>[...connectors.definitions({includeUnavailable:true}),...activeMethods(data)];
 const planning=createPlanningManager({getData:()=>data,transaction,inputs,modelCall,event,connectorDefinitions:employeeTools});
 const connectors=createConnectorManager({getData:()=>data,transaction,integrations,externalCall,request:connectorRequest});
 const capabilityDefinitions=()=>[...connectors.definitions(),...activeMethods(data)];
 const flowTemplatesManager=createFlowTemplateManager({getData:()=>data,transaction,capabilityDefinitions});
 const storeOperations=createStoreOperations({getData:()=>data,transaction,nativeStoreCall});
 const research=createResearchManager({getData:()=>data,transaction,sources,event,integrations});
 const production=createProductionManager({getData:()=>data,transaction,images,event});
 // A dedicated connector owns its account. Opting in to the local Chrome
 // is specific to a goal and must never silently use the server's account.
 const dedicatedTmall=()=>connectors.browserSites().some(s=>s.ready&&new URL(s.endpoint).origin==='https://detail.tmall.com');
 function reviewBrowser(goalId){
  if(!goalId||dedicatedTmall()||getSiteDirectory()?.tmallEnabled?.()===false)return null;
  if(data.goals.find(g=>g.id===goalId)?.tmallBrowser==='chrome')
   return chromeForGoal?.(goalId,{preferChrome:true})||null;
  const runtime=getBrowser();
  if(runtime?.tmall)return runtime.tmall();
  const chrome=chromeForGoal?.(goalId);
  return chrome?.sites().length?chrome:null;
 }
 function reviewSites(browser,reports=getBrowser()?.reports?.()){
  const sites=connectors.browserSites();
  for(const site of reports?.sites()||[]){
   // Separate bookmarks can share a host without sharing an account.
   if(site.custom||!sites.some(s=>s.ready&&!s.custom&&new URL(s.endpoint).origin===new URL(site.endpoint).origin))sites.push(site);
  }
  return browser?[...sites.filter(s=>s.custom||!['https://detail.tmall.com','https://list.tmall.com'].includes(new URL(s.endpoint).origin)),...browser.sites()]:sites;
 }
 const reportStore=createReportStore(path.join(dataDir,'reports.sqlite'));
 function workspaceSkill(id,input,options={}){
  if(id==='browser.investigate'||id.startsWith('analysis.')||id.startsWith('planning.')){
   if(id.startsWith('analysis.custom_')&&!options.analysisMethod){
    const method=analysisMethodDefinitions(data).find(row=>row.id===id);
    if(!method||options.methodVersion&&method.version!==options.methodVersion)throw Error('本空间没有此版本的技能，请刷新页面再试');
    options={...options,methodVersion:method.version,analysisMethod:method};
   }
   const modelId=Object.hasOwn(options,'model')?options.model?.id:analysisRoute(data).id;
   let model;
   try{model=requireChatModel(data,modelId,options.model?.revision);}catch{}
   const check=()=>{
    options.check?.();
    if(model)requireChatModel(data,model.id,model.revision);
    if(options.methodVersion&&id.startsWith('analysis.custom_')&&activeMethods(data).find(s=>s.id===id)?.version!==options.methodVersion)
     throw Error('分析技能版本已变化，停止本次调用');
   };
   const browser=id==='browser.investigate'&&options.reviewMode==='tmall'?reviewBrowser(options.goalId):null;
   const reports=!browser&&id==='browser.investigate'?getBrowser()?.reports?.():null;
   return executeSkill(id,input,{...options,model,modelCall:options.modelCall||modelCall,check,reportStore,
    definitions:()=>browser?browser.definitions():[...connectors.definitions(),...(reports?.definitions()||[])],
    invoke:browser?browser.invoke:reports?(tool,...args)=>reports.owns(tool)?reports.invoke(tool,...args):connectors.invoke(tool,...args):connectors.invoke,
    sites:()=>reviewSites(browser,reports)});
  }
  if(id.startsWith('connector_tool_')||id.startsWith('external_'))return connectors.invoke(id,input,options);
  if(id==='web.search'||id==='web.read'){
   const {requested,excluded}=requestParts(input.goal);
   if(workspaceSourcesOnly(requested,excluded))return {status:'needs_input',summary:'任务限制了外部资料来源。',missing:['请提供内部资料。'],artifacts:[],metrics:{}};
   const material=webSkillInput(id,input.question||input.goal,input);
   return runWebSkill(id,id==='web.read'?{url:material.url}:{query:material.query},webOptions);
  }
  if(id==='product.compare'||id==='selection.score'){
   return executeSkill(id,input).then(result=>applyCandidateSourcingMethod(result,input,skillWeb));
  }
  return executeSkill(id,input);
 }
 const connectorReader=createInitiativeConnectorReader(connectors);
 function currentInitiativeModel(){
  try{return requireChatModel(data,analysisRoute(data).id);}catch{return null;}
 }
 function withInitiativeModel(decide){
  return async context=>{
   const model=requireChatModel(data,analysisRoute(data).id);
   const revision=model.revision,epoch=data.initiative?.generation;
   const check=()=>{
    if(data.initiative?.mode==='off'||epoch!==data.initiative?.generation)throw conflict('主动经营授权已变更，本轮不再推进');
    requireChatModel(data,model.id,revision);
   };
   const decision=await decide({...context,model,modelCall:providers.bind({role:'initiative',background:true,phase:decide.name,
    goalId:context.goal?.id,version:context.goal?.version,check})});
   if(analysisRoute(data).id!==model.id)throw conflict('总控模型已经切换，调查将在下次调度时重试');
   requireChatModel(data,model.id,revision);
   return decision;
  };
 }
 function initiativeEvidenceValidator(){
  const currentLocal=createEvidenceValidator(data,{now:initiativeClock()});
  return row=>row.connectorId?connectorReader.current(row):currentLocal(row);
 }
 const initiativeEvidenceCurrent=records=>records.every(initiativeEvidenceValidator());
 const initiative=createInitiativeManager({
  getData:()=>data,transaction,clock:initiativeClock,modelReady:()=>!!currentInitiativeModel(),connectorReader,
  propose:withInitiativeModel(proposeInvestigation),assess:withInitiativeModel(assessInvestigation),
  review:withInitiativeModel(reviewOutcome),
  createGoal:spec=>create({text:spec.text,requestId:spec.requestId,executionMode:'flow'},spec)
 });
 const methodSearch=createMethodSearch({getData:()=>data,transaction,skillWeb,embed,embeddingConfig});
 const flows=createTaskflowManager({workspace,ledger,leases,getData:()=>data,transaction,readGoalAttachment,inputs,enqueue,event,initiativeEvidenceCurrent,
  knowledge,sources,integrations,images,modelCall,skillWeb,methodSearch,browserSites:goalId=>reviewSites(reviewBrowser(goalId)),getSupply:()=>getBrowser()?.supply,
  browserRun:(goal,step,perform)=>{
   const execute=()=>{const browser=getBrowser();return browser?.run?browser.run(goal,step,perform):perform();};
   if(!['browser.investigate','sourcing.1688','cdp.preview'].includes(step.capability))return execute();
   return scheduleResource('browser',goal.id,()=>{
    const live=data.goals.find(g=>g.id===goal.id)?.flow?.nodes?.find(n=>n.id===step.id);
    if(live?.runId!==step.runId||live.status!=='running')throw conflict('浏览器任务已变化');
    return execute();
   });
  },skillCall:flowSkillCall||workspaceSkill,
  capabilityDefinitions,offerSearch,offerDetail});
 memoryCurrent=flows.validForReview;
 await transaction(d=>{
  for(const g of d.goals.filter(g=>g.mode==='flow')){
   flows.restoreImageEdit(g);
   for(const run of d.runs.filter(r=>r.goalId===g.id&&r.purpose==='flow_skill'&&r.status==='interrupted')){
    if(!g.messages.some(m=>m.runId===run.id))flows.applyDiscussionSkill(d,g,run);
   }
   for(const call of g.flow.modelCalls||[])if(call.status==='running')Object.assign(call,{status:'interrupted',finishedAt:now()});
   for(const issue of g.execution.issues)if(issue.phase==='pending'&&issue.inflight){
    issue.phase='held';
    issue.reason='复核期间服务重启。请先核对请求回执，再决定是否重新复核。';
    recordDecision(g,'review_interrupted',issue.reason,{issueId:issue.id,callId:issue.inflight.callId});
    delete issue.inflight;
   }
   if(flows.recoverExploration(d,g))continue;
   for(const n of g.flow.nodes.filter(n=>n.status==='needs_input'&&!n.missing)){
    n.missing=d.runs.find(r=>r.id===n.runId)?.result?.missing||[];
   }
   if(g.flow.status==='planning_running'){
    g.flow.status='planning_failed';g.flow.error='服务重启中断规划，请重新规划';supervisorRuntime.holdPlanning(g);
   }
   for(const n of g.flow.nodes.filter(n=>n.status==='running')){
    n.status='failed';n.error='服务重启中断执行，请核查后重试';supervisorRuntime.interrupted(g,n);
   }
  }
 });
 const team=createTeamManager({getData:()=>data,transaction,enqueue,inputs,event,sources,knowledge,images,methodLibrary,connectorDefinitions:employeeTools,validateDelivery:validateDelivery});
 await transaction(async d=>{await team.syncPending(d);for(const g of d.goals)if(g.mode==='team'&&isResearchGoal(g)&&!g.research){g.research=collectResearch(d,g);if(['plan','draft'].includes(g.stage))g.researchRequest={id:randomUUID(),version:g.version,question:g.text};}});
 function enqueue(d,agentId,input,meta={},override){
  if(d.runs.filter(r=>['queued','running'].includes(r.status)).length>=100)throw new Error('运行队列已满，请稍后再试');
  const config=structuredClone(override||findAgent(d,agentId));if(!config.enabled)throw new Error(config.name+'已停用');
  const run={id:randomUUID(),agentId,agentName:config.name,configVersion:config.revision,config,status:'queued',input,createdAt:now(),...meta};d.runs.unshift(run);return run;
 }
 function needsAutoContent(g){try{validateCopyBrief(g.skillData?.copyBrief);return false;}catch{return true;}}
 function inputs(g){
  // CRM rows are evaluated locally by audience.select. Other workers receive the aggregate result.
  const {crmAudience,...shareableData}=g.skillData||{};
  return {...shareableData,...(needsAutoContent(g)?{autoContent:prepareContent(data,g)}:{}),...researchInputs(data,g),knowledge:g.knowledge,references:sources.resolve(g),webResearch:g.webResearch?.goalVersion===g.version&&g.webResearch.revision===data.searchConfig?.revision?g.webResearch:undefined,goal:g.text,revisionRequest:g.revisionRequest,kind:g.kind,scope:g.scope,facts:g.facts,proposal:g.proposal,financials:g.financials||undefined,...(g.mode==='team'||g.discussionMode==='employees'?selectConversation(g,{text:g.text}):{conversation:g.messages.slice(-12).map(m=>({author:m.author,text:m.text}))}),observations:g.artifacts.filter(a=>a.version===g.version&&!['superseded','revision_requested'].includes(a.status)).map(a=>({id:a.id,agent:a.agent,agentName:a.agentName,runId:a.runId,version:a.version,title:a.title,body:a.summaryBody??a.body,evidence:a.evidence}))};}
 function schedule(d,g){
  if(g.mode==='team')return team.schedule(d,g);
  if(g.mode!=='platform'||g.paused||g.stage!=='draft'||['queued','running','failed','needs_input','waiting_resume'].includes(g.runtime?.status))return;
  const list=g.kind==='listing'?['product',...(g.members.includes('insight')?['insight']:[])]:['insight'];
  const completed=g.runtime?.completed||[];const id=list.find(id=>!completed.includes(id));
  if(!id){goalAction(g,{kind:'draft'});g.artifacts.pop();g.runtime={status:'completed',completed};return;}
  if(!g.members.includes(id)){g.runtime={status:'failed',error:`计划缺少必要能力：${id}`,completed};return;}
  try{const run=enqueue(d,id,inputs(g),{goalId:g.id,goalVersion:g.version,purpose:'draft'});g.runtime={status:'queued',runId:run.id,completed};event(g,`已调度${run.agentName}，使用配置v${run.configVersion}。`);}
  catch(e){g.runtime={status:'failed',completed,error:e.message};}
 }
 function applyRun(d,r){
  if(r.purpose==='external_test'){const s=d.externalSkills.find(s=>s.id===r.agentId);if(s&&s.revision===r.configVersion)s.lastTest={revision:s.revision,status:r.error?'failed':'succeeded',businessStatus:r.result?.status,at:now(),error:r.error};}
  if(r.purpose==='model_test'){const model=d.models.find(m=>m.id===r.agentId);if(model&&model.revision===r.configVersion)model.lastTest={revision:model.revision,status:r.status,at:now(),error:r.error};}
  if(!r.goalId)return;
  const g=d.goals.find(g=>g.id===r.goalId);if(!g)return;
  if(r.purpose==='flow_skill'){flows.applyDiscussionSkill(d,g,r);return;}
  if(r.purpose==='chat'){
   const source=g.messages.find(m=>m.id===r.messageId);if(!source)return;
   const selection=r.chatModelId?{chatModelId:r.chatModelId,chatModelName:r.chatModelName,chatModelRevision:r.chatModelRevision}:{};
   if(r.contextRevision&&r.contextRevision!==contextSettings(g).revision){r.status='discarded';r.result=null;r.error='上下文已变化，本次旧回复未采用';g.messages.push({id:randomUUID(),role:'agent',employeeId:r.agentId,author:r.agentName,...selection,text:r.error+'，请在当前话题重新提问。',replyTo:source.id,runId:r.id,goalVersion:r.goalVersion,status:'discarded',at:now()});return;}
   const artifact=r.chatModelId?null:r.result?.executionType==='model'?r.result.artifacts.at(-1):r.result?.artifacts[0];
   const text=g.version!==r.goalVersion?'目标资料已更新，本次回复基于旧版本，请按当前资料重新提问。':r.status==='failed'?`调用失败：${r.error}。请检查配置后重新提问。`:r.result.summary+(r.result.missing.length?'\n待补充：'+r.result.missing.join('、'):'')+(artifact?'\n\n'+artifact.body:'');
   g.messages.push({id:randomUUID(),role:'agent',employeeId:r.agentId,author:r.agentName,...selection,text,replyTo:source.id,runId:r.id,goalVersion:r.goalVersion,status:r.status,at:now()});return;
  }
  if(g.mode==='team')return team.apply(d,g,r);
  if(g.version!==r.goalVersion||g.stage!=='draft'||g.runtime?.runId!==r.id){r.status='discarded';r.error='目标版本或阶段已改变，此结果未写入目标';return;}
  if(g.paused){r.status='waiting_resume';g.runtime.status='waiting_resume';return;}
  if(r.error){g.runtime={...g.runtime,status:'failed',error:r.error};const t=g.tasks.find(t=>t.status==='active');if(t)t.status='waiting';event(g,`${r.agentName}执行失败：${r.error}`,'draft');return;}
  if(r.result.status==='needs_input'){r.status='needs_input';g.runtime={...g.runtime,status:'needs_input',missing:r.result.missing,error:r.result.summary};const t=g.tasks.find(t=>t.status==='active');if(t)t.status='waiting';event(g,`${r.result.summary}\n需要补充：${r.result.missing.join('、')}`,'facts');return;}
  const revision=g.revisionRequest,previousFile=revision?.agentId===r.agentId?g.artifacts.find(a=>a.id===revision.artifactId):null;
  if(previousFile&&r.result.artifacts.some(a=>a.body?.trim()===previousFile.body?.trim())){
   r.status='needs_input';r.error='当前代码 Agent 返回了原稿，尚未落实修改意见。请补充相关资料或调整该 Agent 的实现后重试。';
   g.runtime={...g.runtime,status:'needs_input',missing:[revision.reason],error:r.error};
   event(g,r.error+' 修改要求：'+revision.reason,'draft');return;
  }
  r.status='succeeded';
  if(r.agentId==='insight'&&g.kind==='analysis')g.analysis=r.result.metrics;
  for(const [slot,a] of r.result.artifacts.entries())registerArtifact(g,{...a,id:randomUUID(),goalId:g.id,taskId:g.tasks[g.kind==='listing'?2:1].id,version:g.version,status:'draft',agent:r.agentId,runId:r.id,configVersion:r.configVersion},{producerId:r.agentId,slot});
  if(previousFile)delete g.revisionRequest;
  g.runtime={status:'idle',completed:[...(g.runtime.completed||[]),r.agentId]};
  event(g,`${r.agentName}：${r.result.summary}`,'draft');schedule(d,g);
 }
 async function readGoalAttachment(goalId,attachmentId){
  const attachment=findGoal(data,goalId).attachments?.find(file=>file.id===attachmentId);
  if(!attachment)throw Object.assign(new Error('当前任务中没有这个附件'),{status:404});
  const base64=await taskFiles.get(attachment.id);
  if(typeof base64!=='string')throw new Error('附件原件读取失败');
  return {name:attachment.name,mime:attachment.mime,base64};
 }
 async function create(input,initiativeSpec=null){
  if(!/^[a-zA-Z0-9_-]{8,100}$/.test(input?.requestId||''))throw new Error('缺少有效创建请求编号');
  const uploads=await prepareGoalUploads(input.attachments);
  const request={...input,requestId:undefined,attachments:uploads.length?uploads.map(({name,sha256})=>({name,sha256})):undefined};
  const signature=JSON.stringify(initiativeSpec?[request,initiativeSpec.id]:request);
  if(new TextEncoder().encode(signature).length>512000)throw Error('任务创建参数过长');
  const requestId=input.requestId;
  const previous=d=>{
   if(!Object.hasOwn(d.requests,requestId))return null;
   const old=d.requests[requestId];
   if(old.signature!==signature)throw conflict('同一创建请求不能更换内容');
   return findGoal(d,old.goalId);
  };
  const existing=previous(data);
  if(existing)return structuredClone(existing);
  const attachments=[];
  for(const {name,mime,bytes,size} of uploads){
   const content=await inspectTaskAttachment({name,mime,bytes},{readPdf:readPdfAttachment});
   attachments.push({...content,id:randomUUID(),name,size});
  }
  input={...input,attachments};
  const written=[];
  try{return await transaction(async d=>{
  // A concurrent retry may have finished while the documents were parsed.
  const duplicate=previous(d);
  if(duplicate)return duplicate;
  if(initiativeSpec&&!initiative.canLaunch(d,initiativeSpec))throw conflict('调查、资料或工作空间的自动立项设置已变化');
  let employee;
  if(input.assignedEmployeeId!==undefined){
   if(flows.view().employees.some(e=>e.id===input.assignedEmployeeId)||reviewedSpecialist(d,input.assignedEmployeeId)){
    input={...input,executionMode:'flow'};
   }else{
    employee=d.employees.find(e=>e.id===input.assignedEmployeeId);
    if(!employee)throw new Error('当前空间找不到这位数字员工');
    if(employee.mode==='code')throw new Error(codeDraftBlocker);
    if(!employee.enabled)throw new Error('该数字员工已停用');
    if(!employee.skillIds.some(id=>id.startsWith('external_')) && imageOutputs(input.text).length && /(?:生图|出图|作图|做图|(?:生成|制作|做|输出).{0,10}(?:主图|详情图|图片|海报))/.test(input.text) && !/(?:方案|策划|文案|排版建议|构图方向)/.test(input.text)){
     throw new Error('本岗位按已配置的技能交付。需要图片文件时，请在数字员工中交给商品视觉设计师，或从「任务」交给总控。');
    }
    const listing=['merchandise','creative','risk'].includes(employee.roleId);
    input={...input,executionMode:'team',teamSelection:'manual',employeeIds:[employee.id],startCollaboration:true,kind:listing?'listing':'analysis',permission:'draft'};
   }
  }
  const isTeam=input.executionMode!=='flow'&&(Array.isArray(input.employeeIds)||input.teamSelection==='auto');if(input.teamSelection!==undefined&&!['auto','manual'].includes(input.teamSelection))throw new Error('成员安排方式无效');
  const creationInput=input.teamSelection==='auto'?{...input,employeeIds:[]}:input;
  const isFlow=input.executionMode==='flow';
  const required=input.kind==='listing'?'product':'insight';
  if(!isFlow&&!isTeam&&!input.members?.includes(required))throw new Error(`请邀请${required==='product'?'商品运营':'经营分析'} Agent 参与此目标`);
  for(const id of isFlow||isTeam?[]:input.members){if(!findAgent(d,id).enabled)throw new Error('所选Agent已停用');}
  const g=isFlow?flows.create(d,input,initiativeSpec):isTeam?team.create(d,creationInput):createGoal(input);if(!isTeam&&!isFlow){g.mode='platform';g.runtime={status:'idle',completed:[]};}
  if(isFlow&&input.tmallBrowser==='chrome'&&!dedicatedTmall())g.tmallBrowser='chrome';
  if(isFlow&&input.supplyBrowser==='chrome'&&getSiteDirectory()?.supplyEnabled?.())g.supplyBrowser='chrome';
  if(input.modelId){if(!isFlow)throw new Error('此任务由员工自身模型配置执行');const model=requireChatModel(d,input.modelId);g.planningModelId=model.id;}
  if(input.templateId){
   if(!isFlow)throw new Error('请选择总控任务来使用任务流');
   const template=flows.view().templates.find(t=>t.id===input.templateId);
   if(!template)throw new Error('所选任务流不存在');
   if(input.templateRevision!==(template.revision||1))throw conflict('任务流已更新，请重新选择');
   g.requestedTemplate=structuredClone(template);
  }
  if(attachments.length)g.attachments=attachments;
  if(employee){
   g.assignedEmployeeId=employee.id;g.assignedEmployeeName=employee.name;
   g.scope={store:'未关联店铺',sku:input.kind==='listing'?'':'目标范围',product:'',platform:'按任务提供资料',window:7};
   g.proposal=g.kind==='listing'?{title:'',price:null}:null;
   g.messages[1].text='已交给'+employee.name+'，将检查本次任务所需的资料并执行已配置的能力。';
  }
  if(input.scope){for(const k of ['store','sku','product']){if(typeof input.scope[k]!=='string'||!input.scope[k].trim()||input.scope[k].length>120)throw new Error('请填写有效的店铺、SKU / 数据范围和商品名称');g.scope[k]=input.scope[k].trim();}g.scope.platform='用户指定范围（未连接平台）';}
  if(input.storeConnectionId){const shop=d.stores?.find(s=>s.id===input.storeConnectionId&&s.enabled);if(!shop)throw new Error('所选店铺不属于本空间或已停用');g.storeConnectionId=shop.id;g.scope.store=shop.name;g.scope.platform=({taobao:'淘宝 / 天猫',douyin:'抖店','1688':'1688',shopify:'Shopify',other:'其他平台'}[shop.platform])+'（已关联，仅草案）';g.permission='draft';}
  if(input.proposal){const price=Number(input.proposal.price);if(!Number.isFinite(price)||price<=0||price>100000||Math.abs(price*100-Math.round(price*100))>1e-6)throw new Error('售价必须是有效正数，最多2位小数');g.proposal={title:String(input.proposal.title||g.scope.product).slice(0,120),price};}
  if(!isTeam&&!isFlow)g.messages[1].text='目标、任务与协作空间已保存到服务端。请确认资料和计划；代码型 Agent 将处理录入数据。店铺发布仍使用模拟连接器。';
  if(input.contentDraft){const pack=contentPacks.find(p=>p.id===input.contentDraft);if(!isTeam||!pack||g.members.length!==1||g.members[0]!==pack.employeeId)throw new Error('请选择对应的内容员工');const e=d.employees.find(e=>e.id===pack.employeeId);if(e.mode!=='skills'||e.skillIds.length!==1||e.skillIds[0]!==pack.skillId)throw new Error('内容快捷入口只运行对应代码能力；员工配置已改变，请使用新建目标');if(input.automaticContent){const b=input.copyBrief||{};if(typeof b.productName!=='string'||!b.productName.trim()||b.productName.length>80)throw new Error('请说明商品名称');for(const k of ['channel','audience'])if(b[k]!==undefined&&(typeof b[k]!=='string'||b[k].length>(k==='channel'?40:120)))throw new Error('制作偏好格式无效');g.skillData={copyBrief:{productName:b.productName,channel:b.channel||'全渠道',audience:b.audience||'',confirmed:false}};}else g.skillData={copyBrief:validateCopyBrief(input.copyBrief)};g.contentDraft=pack.id;g.proposal=null;team.action(d,g,{kind:'plan',expectedVersion:g.version});}
  if(isTeam&&g.teamSelection==='auto'&&!input.contentDraft)team.autoAssign(d,g,{initial:true});
  if(isTeam&&(input.startCollaboration||g.teamSelection==='auto')&&!input.contentDraft)await team.kickoff(d,g);
  for(const [index,attachment] of attachments.entries()){
   written.push(attachment.id);
   await taskFiles.put(attachment.id,uploads[index].encoded);
  }
  d.goals.unshift(g);d.requests[requestId]={goalId:g.id,signature};return g;
  });}catch(error){
   await Promise.allSettled(written.map(id=>taskFiles.remove(id)));
   throw error;
  }
 }
 function validateDelivery(d,g){
  sources.resolve(g,d);
  const activeRuns=new Set((g.artifacts||[]).filter(a=>a.version===g.version&&!['superseded','revision_requested'].includes(a.status)).map(a=>a.runId).filter(Boolean));
  for(const run of d.runs.filter(r=>activeRuns.has(r.id)&&r.goalId===g.id&&r.goalVersion===g.version&&r.purpose==='draft'&&r.status==='succeeded')){
   knowledge.assertRecall(run.input.knowledgeRecall,d);assertResearch(d,run.input.candidateDiscovery);assertContentEvidence(d,run.input.autoContent);
  }
 }
 // Message routing may itself invoke a paid model. Deduplicate before
 // routing, with a second check in the transaction that saves the reply.
 const sendingMessages=new Map();
 async function action(id,input){
  const goal=findGoal(data,id);
  if(goal.mode!=='flow'||input.kind!=='message')return applyAction(id,input);
  requireActive();storage.guard();
  if(typeof input.text!=='string'||!input.text.trim()||input.text.length>2000)throw Error('请输入 1–2000 字消息');
  const {requestId}=input,text=input.text.trim();
  if(!requestId)return applyAction(id,await flows.routeMessage(goal,input));
  if(typeof requestId!=='string'||!/^[-\w]{8,100}$/.test(requestId))throw Error('消息请求编号无效');
  const prior=goal.messages.find(m=>m.role==='human'&&m.requestId===requestId);
  if(prior){
   if(prior.text!==text)throw conflict('消息请求不能更换内容');
   return structuredClone(goal);
  }
  const key=JSON.stringify([id,requestId]);
  const signature=JSON.stringify([text,input.intent,input.target,input.replyTo,input.chatModelId]);
  const active=sendingMessages.get(key);
  if(active){
   if(active.signature!==signature)throw conflict('消息请求不能更换内容');
   return structuredClone(await active.result);
  }
  const result=flows.routeMessage(goal,input).then(next=>applyAction(id,next));
  sendingMessages.set(key,{signature,result});
  try{return await result;}finally{sendingMessages.delete(key);}
 }
 async function applyAction(id,input){
  return transaction(async d=>{
  const g=findGoal(d,id),kind=input.kind;
  if(kind==='retryEmptyStation'){
   const target=checkBrowserStep(g,'sycm',{goalId:id,nodeId:input.nodeId,version:input.expectedVersion,runId:input.runId});
   if(!getSiteDirectory()?.canRetryPopup?.('sycm',target))
    throw conflict('请确认生意参谋的 Chrome 授权仍有效。如正在接管，请先在原页交还浏览器。');
  }
  if(kind==='supplyChrome'){
   const target=checkBrowserStep(g,'1688',{goalId:id,nodeId:input.nodeId,version:input.expectedVersion,runId:input.runId});
   const search=sourcingSearch(g),node=g.flow.nodes.find(n=>n.id===target.nodeId),directory=getSiteDirectory();
   if(!input.runId||node.capability!=='sourcing.1688'||!search||input.query!==search.query||
      (input.directionId||'')!==(search.directionId||'')||!safeSearchEntry(search.query)||!directory?.supplyEnabled?.())
    throw conflict('本步当前不能改用 Chrome，请核对 1688 检索词和任务进度。');
   await directory.releaseSupply(target);
   g.supplyBrowser='chrome';
   delete node.browserHandoff;
   delete node.browserHandoffIssue;
   node.error='正在等待本机 Chrome 返回 1688 报价。如网站要求验证，请在 1688 原页操作。';
   node.missing=[node.error];
   event(g,node.error);
   return g;
  }
  if(kind==='tmallChrome'){
   const target=checkBrowserStep(g,'tmall',{goalId:id,nodeId:input.nodeId,version:input.expectedVersion,runId:input.runId});
   const dispatch=g.flow.plan?.dispatch;
   if(!input.runId||!dispatch?.requiresTmall||dispatch.siteId||dispatch.reportIssue||!g.flow.model||
      g.flow.nodes.find(n=>n.id===target.nodeId)?.capability!=='browser.investigate'||
      dedicatedTmall()||!chromeForGoal)throw conflict('本步当前不能改用 Chrome，请核对天猫任务和浏览器连接。');
   const tab=chromeForGoal(g.id);
   tab.choose(input.clientId);
   await getSiteDirectory()?.releaseTmall?.(target);
   tab.choose(input.clientId);
   const returning=g.tmallBrowser==='chrome';
   g.tmallBrowser='chrome';
   await flows.action(d,g,{kind:'retry',nodeId:target.nodeId,expectedVersion:target.version});
   const node=g.flow.nodes.find(n=>n.id===target.nodeId);
   if(returning&&node?.status==='pending'&&node.runId===target.runId&&g.version===target.version)
    node.tmallResumeRunId=target.runId;
   event(g,'正在用本机 Chrome 继续读取天猫评价。如网站要求验证，请直接在天猫标签页完成。');
   return g;
  }
  let storageError;
  if(g.stage!=='completed'&&input.expectedVersion===g.version){
   if(kind==='artifact_review'&&input.decision==='accept'){
    const required=requiredArtifacts(g),file=g.artifacts.find(a=>a.id===input.artifactId);
    if(file?.status==='draft'&&file.version===g.version&&file.artifactRevision===input.artifactRevision){
     await images.verifyArtifacts(g,[file]);
     if(g.mode!=='flow'&&required.every(a=>a.id===file.id||a.status==='accepted')){
      try{await images.verifyArtifacts(g,required.filter(a=>a.id!==file.id));}catch(error){storageError=error;}
     }
    }
   }else if(kind==='complete'&&g.mode!=='flow')await images.verifyArtifacts(g);
  }
  if(kind==='complete'&&missionBlock(g))throw conflict(missionBlock(g));
  if(g.mode==='flow')return flows.action(d,g,input);
  const employeeMessage=kind==='message'&&(input.workforceChat===true||g.discussionMode==='employees'||(input.chatModelId!=null&&input.chatModelId!==''));
  if(g.mode!=='team'&&(employeeMessage||['inviteDiscussion','chatContext'].includes(kind)||(kind==='pauseReplies'&&g.discussionMode==='employees'))){
   if(g.discussionMode!=='employees'&&g.queue.length)throw new Error('旧会话仍有待回复消息，请等回复完成后重试');g.discussionMode='employees';g.participants=discussionMembers(g);return team.action(d,g,input);
  }
  if(g.mode==='team'){if(kind==='plan')sources.resolve(g,d);team.action(d,g,input,storageError);if(g.stage==='plan'&&g.teamSelection==='auto'&&['inputs','facts','ledger','references','knowledge','revise','replan','kickoff'].includes(kind))team.autoAssign(d,g);if(g.stage==='plan'&&!g.paused&&(['kickoff','regroupSelection','setTeam'].includes(kind)||(g.collaboration&&['inputs','facts','ledger','references','knowledge','revise','adoptPlan','replan'].includes(kind))))await team.kickoff(d,g);return g;}
  if(kind==='artifact_review'){
   const {artifact,allAccepted}=reviewArtifact(g,input,{reviewedBy:input.reviewedBy||'工作空间负责人'});
   if(input.decision==='revise'){
    const order=g.kind==='listing'?['product',...(g.members.includes('insight')?['insight']:[])]:['insight'];
    const index=order.indexOf(artifact.agent);
    const affected=index>=0?order.slice(index):order;
    for(const file of g.artifacts)if(file.version===g.version&&file.status!=='superseded'&&(index<0||affected.includes(file.agent)))supersedeArtifact(g,file,input.reason);
    g.stage='plan';g.runtime={status:'idle',completed:order.slice(0,Math.max(0,index))};
    g.revisionRequest={artifactId:artifact.id,agentId:artifact.agent,reason:input.reason,at:now()};
    event(g,'已记录「'+artifact.title+'」的修改意见：'+input.reason+'。请核对相关资料后确认计划，重新执行受影响的步骤。','plan');
   }else{
    event(g,'「'+artifact.title+'」已通过文件验收。','review');
    if(allAccepted&&checkArtifactCompletion(g,()=>{if(storageError)throw storageError;if(g.stage!=='review')throw new Error('尚未完成全部执行步骤');validateDelivery(d,g);}))goalAction(g,{kind:'complete'});
   }
   g.updatedAt=now();return g;
  }
  if(kind==='complete'){assertArtifactsAccepted(g);validateDelivery(d,g);}
  if(kind==='message'&&g.mode==='platform'){const mentioned=d.agents.filter(a=>g.members.includes(a.id)&&typeof input.text==='string'&&input.text.includes('@'+a.name.replace(' Agent','')));if(mentioned.length>1)throw new Error('本轮请选择一位接收者，或删除多个@交给数字员工协调');if(mentioned.length===1){if(input.target&&input.target!=='coordinator'&&input.target!==mentioned[0].id)throw new Error('@成员与接收者不一致，请确认发送给谁');input={...input,target:mentioned[0].id};}}
  if(g.mode!=='platform'){goalAction(g,input);return g;}
  if(['facts','ledger','plan','revise','reject','approve','retry','complete'].includes(kind)&&input.expectedVersion!==g.version)throw conflict('目标版本已改变，请重新检查当前内容');
  if(kind==='ledger'){
   if(g.paused)throw new Error('请先恢复目标');if(!['plan','draft'].includes(g.stage))throw new Error('只能在分析准备阶段更新账单');
   if(g.kind!=='analysis')throw new Error('上新观察暂使用模拟账单，此处只接受分析目标');
   const f=input.financials||{};for(const k of financeFields){if(f[k]!==''&&f[k]!==null&&f[k]!==undefined&&(!Number.isFinite(Number(f[k]))||Number(f[k])<0||Number(f[k])>1e12))throw new Error('账单金额需为非负数或留空');}
   if(typeof f.source!=='string'||!f.source.trim()||f.source.length>500||typeof f.window!=='string'||!f.window.trim()||f.window.length>120)throw new Error('请填写账单来源和统计期间');
   g.financials={...Object.fromEntries(financeFields.map(k=>[k,f[k]===''||f[k]===undefined||f[k]===null?null:Number(f[k])])),source:f.source.trim(),window:f.window.trim()};g.version++;g.stage='plan';g.artifacts.forEach(a=>{if(a.status==='draft')a.status='superseded';});g.runtime={status:'idle',completed:[]};event(g,'账单已保存；确认当前计划后开始计算。','plan');
  }else if(kind==='facts'){
   if(g.paused)throw new Error('请先恢复目标');if(!['facts','plan','draft'].includes(g.stage))throw new Error('此阶段请通过内容变更流程修改资料');
   const f=input.facts;if(!f)throw new Error('请提交商品资料');
   for(const k of ['material','connector','source'])if(typeof f[k]!=='string'||!f[k].trim()||f[k].length>500)throw new Error('请填写材质、接口 / 适用规格和来源');
   if(f.cost===''||f.stock===''||f.cost===null||f.stock===null||!Number.isFinite(Number(f.cost))||Number(f.cost)<0||Number(f.cost)>1e9||!Number.isInteger(Number(f.stock))||Number(f.stock)<0||Number(f.stock)>1e9)throw new Error('请填写有效的成本和非负整数库存');
   if(input.confirmed!==true)throw new Error('请确认所填资料来源');
   g.facts={material:f.material.trim(),connector:f.connector.trim(),source:f.source.trim(),cost:Number(f.cost),stock:Number(f.stock),confirmed:true,confirmedBy:'工作空间用户',confirmedAt:now()};g.version++;g.stage='plan';g.runtime={status:'idle',completed:[]};g.artifacts.forEach(a=>{if(a.status==='draft')a.status='superseded';});event(g,'商品资料已保存并确认。请确认计划后开始自动处理。','plan');
  }else if(kind==='retry'){
   if(g.paused)throw new Error('请先恢复目标');if(g.stage!=='draft'||!['failed','needs_input'].includes(g.runtime?.status))throw new Error('当前没有可重试的Agent步骤');g.runtime={status:'idle',completed:g.runtime.completed||[]};schedule(d,g);
  }else{
   if(kind==='draft')throw new Error('确认计划后由后端自动调用Agent生成草案');
   if(['revise','reject'].includes(kind)){
    if(kind==='reject'&&input.approvalId!==g.approval?.id)throw conflict('审批已变化，请重新打开');
    if(kind==='revise'&&Math.abs(Number(input.price)*100-Math.round(Number(input.price)*100))>1e-6)throw new Error('售价最多2位小数');
   }
   goalAction(g,input);
   if(['revise','reject'].includes(kind))g.runtime={status:'idle',completed:[]};
   if(kind==='approve'){goalAction(g,{kind:'execute'});event(g,'批准后已自动提交到模拟店铺连接器，等待核验。','verify');}
   if(kind==='pause'&&!g.paused&&g.runtime?.status==='waiting_resume'){const r=d.runs.find(r=>r.id===g.runtime.runId);applyRun(d,r);}
   if(kind==='plan'||kind==='pause')schedule(d,g);
  }
  // Recompute task projections without triggering additional actions.
  const currentIndex=g.kind==='analysis'?({plan:0,draft:1,review:2,completed:3}[g.stage]):null;
  if(currentIndex!==null&&currentIndex!==undefined)g.tasks.forEach((t,i)=>t.status=i<currentIndex?'completed':i===currentIndex?(g.paused?'paused':g.stage==='plan'?'confirmation':g.stage==='review'?'acceptance':['failed','needs_input'].includes(g.runtime?.status)?'waiting':'active'):'pending');
  if(g.kind==='listing'&&g.stage==='plan'){g.tasks[0].status='completed';g.tasks[1].status=g.paused?'paused':'confirmation';for(const t of g.tasks.slice(2))t.status='pending';}
  g.updatedAt=now();return g;
 });}
 function canClaim(run,d){
  if(run.status!=='queued')return false;
  if(!run.goalId||run.purpose==='chat')return true;
  const goal=findGoal(d,run.goalId);
  if(run.purpose==='flow_skill'&&(goal.version!==run.goalVersion||goal.stage==='completed'))return true;
  return !goal.paused&&!(run.purpose==='flow_skill'&&goal.repliesPaused);
 }
 async function pumpJobs(){
  if(pumping)return;
  await flows.pump();
  const hasQueue=data.runs.some(r=>canClaim(r,data));
  const hasGoal=data.goals.some(g=>(g.researchRequest&&(!g.repliesPaused||!g.researchRequest.source))||team.needsMatching(data,g)||(!g.repliesPaused&&g.queue.length)||(['platform','team'].includes(g.mode)&&!g.paused&&g.stage==='draft'&&!['queued','running','failed','needs_input','waiting_resume'].includes(g.runtime?.status)));
  if(!hasQueue&&!hasGoal&&!production.pending())return employeeLearning.pump();
  pumping=true;
  try{
   if(data.goals.some(g=>team.needsMatching(data,g)))await transaction(async d=>{await team.syncPending(d);for(const g of d.goals)if(g.mode==='team'&&isResearchGoal(g)&&!g.research){g.research=collectResearch(d,g);if(['plan','draft'].includes(g.stage))g.researchRequest={id:randomUUID(),version:g.version,question:g.text};}});
   await transaction(d=>{for(const g of d.goals){if(g.mode==='flow')continue;if(g.mode==='team'){schedule(d,g);team.pumpMessages(d,g);continue;}if(g.discussionMode==='employees'){schedule(d,g);team.pumpMessages(d,g);continue;}if(g.mode!=='platform'){tickGoal(g);continue;}schedule(d,g);
    if(!g.repliesPaused&&g.queue.length){const job=g.queue.shift();const source=g.messages.find(m=>m.id===job.source);let id=job.target;
     if(id==='coordinator')id=/利润|成本|费用|亏损/.test(source.text)?'insight':g.kind==='listing'?'product':'insight';
     if(job.intent!=='discuss'||!g.members.includes(id)||g.stage==='completed'){
      g.queue.unshift(job);tickGoal(g);const last=g.messages.at(-1);last.text=last.text.replace('（演示回复）','');
     }else try{enqueue(d,id,{...inputs(g),question:source.text},{goalId:g.id,goalVersion:g.version,purpose:'chat',messageId:source.id});}catch(e){event(g,e.message);}
    }
   }});
   const discoveryGoal=data.goals.find(g=>g.researchRequest&&(!g.repliesPaused||!g.researchRequest.source));if(discoveryGoal)await research.run(discoveryGoal.id);
   await production.run();
   // Claim only one call per pump. Goal pipelines remain sequential and nonblocking for HTTP routes.
   const run=await transaction(d=>{for(const old of d.runs){
    if(old.status==='queued'&&old.purpose==='flow_skill'){
     const goal=findGoal(d,old.goalId);
     if(goal.version!==old.goalVersion||goal.stage==='completed'){old.finishedAt=now();flows.applyDiscussionSkill(d,goal,old);}
    }
    if(old.status==='queued'&&old.purpose==='draft'){const g=findGoal(d,old.goalId);if(g.version!==old.goalVersion||g.stage!=='draft'){old.status='discarded';old.finishedAt=now();old.error='目标已变更，未调用旧版本任务';}}}const r=d.runs.slice().reverse().find(r=>canClaim(r,d));if(!r)return null;r.status='running';r.startedAt=now();const g=d.goals.find(g=>g.runtime?.runId===r.id);if(g)g.runtime.status='running';return r;});
   if(run){let result,error;try{if(run.chatModelId)requireChatModel(data,run.chatModelId,run.chatModelRevision);if(run.contextRevision&&contextSettings(findGoal(data,run.goalId)).revision!==run.contextRevision)throw new Error('上下文已变化，未发起旧请求');if(run.goalId)sources.resolve(findGoal(data,run.goalId));assertContentEvidence(data,run.input.autoContent);assertResearch(data,run.input.candidateDiscovery);if(run.config.employee){
     if(run.goalId&&run.purpose==='draft')assertPlanCurrent(data,findGoal(data,run.goalId));
     const e=data.employees.find(e=>e.id===run.agentId);if(!e?.enabled)throw new Error('员工已停用');
     if(run.input.knowledge?.baseIds?.length){
      const recall=await knowledge.search({...run.input.knowledge,query:run.input.question||run.input.serviceQuestion||run.input.goal,sku:run.input.scope?.sku||''});
      run.input.knowledgeRecall=recall;await transaction(d=>{const r=d.runs.find(r=>r.id===run.id);r.input.knowledgeRecall=recall;(r.trace??=[]).push({phase:'retrieval',status:'succeeded',algorithm:recall.algorithm,hits:recall.hits.length,at:now()});});
     }

     const attachments=data.goals.find(goal=>goal.id===run.goalId)?.attachments;
     const employeeInput=attachments?.length&&run.config.employee.mode==='model'?{...run.input,attachmentEvidence:attachmentEvidence(attachments)}:run.input;
     const checkSkillRun=()=>{
      const current=data.goals.find(g=>g.id===run.goalId);
      if(current&&(current.version!==run.goalVersion||current.paused))throw new Error('任务暂停或版本已变化，停止本轮执行');
      if(!data.employees.find(e=>e.id===run.agentId)?.enabled)throw new Error('数字员工已停用');
     };
     result=await runEmployee(run.config.employee,run.config.model,employeeInput,{discussion:!!run.chatModelId,experiences:data.employeeExperiences,resolveExperience:employeeStrategyResolver(()=>data,transaction,run),modelCall:providers.forRun(run),definitions:[...skillDefinitions,...externalDefinitions((run.config.externalSkills||[]).map(publicExternal)),...(run.config.connectorTools||[]).filter(def=>!skillDefinitions.some(s=>s.id===def.id)&&!def.id.startsWith('external_'))],skillCall:async(id,input,options={})=>{if(id.startsWith('connector_tool_'))return connectors.invoke(id,input,options);if(!id.startsWith('external_'))return workspaceSkill(id,withAttachmentMaterial(id,input,attachments),{...options,...(run.config.model?{model:run.config.model}:{}),check:checkSkillRun});const s=(run.config.externalSkills||[]).find(s=>s.id===id),current=data.externalSkills.find(s=>s.id===id);if(!s||current?.revision!==s.revision||externalBlockers(current&&publicExternal(current)).length)throw new Error('外部能力配置已变化或尚未就绪，请检查后重试');const result=await externalCall(s,input);const latest=data.externalSkills.find(x=>x.id===id);if(latest?.revision!==s.revision||!latest.enabled)throw new Error('外部能力在调用期间变更或停用，结果未应用');return result;},onStep:step=>transaction(d=>{const r=d.runs.find(r=>r.id===run.id);(r.trace??=[]).push(step);if(step.phase==='experience')recordEmployeeStrategyDelivery(d,r);}),shouldContinue:()=>{if(run.chatModelId)requireChatModel(data,run.chatModelId,run.chatModelRevision);const g=data.goals.find(g=>g.id===run.goalId);if(g){sources.resolve(g);if(run.purpose==='draft')assertPlanCurrent(data,g);}knowledge.assertRecall(run.input.knowledgeRecall);assertResearch(data,run.input.candidateDiscovery);assertContentEvidence(data,run.input.autoContent);return (!run.contextRevision||contextSettings(g).revision===run.contextRevision)&&data.employees.find(e=>e.id===run.agentId)?.enabled&&(!g||g.version===run.goalVersion&&(!g.paused||run.purpose==='chat'));}});
    }else if(run.config.externalTest){const current=data.externalSkills.find(s=>s.id===run.agentId);if(!current?.enabled||current.revision!==run.configVersion)throw new Error('外部配置已变化，请重新测试');result=await externalCall(run.config.external,run.input);}
    else if(run.config.modelDiagnostic){
     const selected=()=>data.models.find(m=>m.id===run.agentId&&m.revision===run.configVersion&&m.enabled!==false&&m.provider==='api');
     if(!selected())throw new Error('模型配置已变更，请重新联调');
     result=await diagnoseModel(selected(),{invoke:providers.forRun(run),current:selected,progress:step=>transaction(d=>{
      const row=d.runs.find(r=>r.id===run.id);
      const trace=row.trace??=[];
      const index=trace.findIndex(t=>t.phase===step.phase);
      trace[index===-1?trace.length:index]=structuredClone(step);
     })});
    }
    else if(run.config.modelTest){const answer=await providers.forRun(run)(run.config.model,[{role:'user',content:'请回复：模型连接正常。'}],[],{purpose:'model_test',maxOutputTokens:4000});result={status:'succeeded',summary:'模型连接测试通过',missing:[],artifacts:[{title:'连接测试',body:answer.transport?.jsonReply?'系统指令与 JSON 回复测试通过。实际任务仍需核对返回内容与执行结果。':answer.message.content||'收到有效响应',evidence:'所配置模型接口实际响应'}],metrics:answer.transport?{modelTransport:answer.transport}:{}};}
    else if(run.config.skillId){
     if(run.purpose==='flow_skill'&&run.config.skillId==='service.evidence'&&run.input.question){
      const g=findGoal(data,run.goalId);
      run.input.knowledgeRecall=await knowledge.search({...g.knowledge,mode:'bm25',query:run.input.question,sku:''});
      await transaction(d=>{d.runs.find(r=>r.id===run.id).input.knowledgeRecall=run.input.knowledgeRecall;});
     }
     const material=withAttachmentMaterial(run.config.skillId,run.input,data.goals.find(g=>g.id===run.goalId)?.attachments);
     const skillInput=run.purpose==='flow_skill'?await prepareEmployeeSkill(run.config.skillId,material,data.employeeExperiences,run.agentId,employeeStrategyResolver(()=>data,transaction,run)):material;
     result=await workspaceSkill(run.config.skillId,skillInput,{modelCall:providers.forRun(run),methodVersion:run.config.revision});
    }
    else{const currentConfig=data.agents.find(a=>a.id===run.agentId);if(!currentConfig?.enabled)throw new Error('Agent在运行前已停用');result=await invoke(run.config,run.input);}}catch(e){error=e.name==='TimeoutError'||e.name==='AbortError'?'Agent调用超时，可检查配置后重试':run.config.adapter==='http'?(String(e.message).startsWith('Agent')||String(e.message).startsWith('该Agent')||String(e.message).startsWith('服务端')?e.message:'外部Agent请求失败，请检查连接和服务端配置'):e.message;}
    await transaction(d=>{const r=d.runs.find(r=>r.id===run.id);r.finishedAt=now();r.durationMs=Date.parse(r.finishedAt)-Date.parse(r.startedAt);r.status=error?'failed':result.status;r.error=error||null;r.result=result||null;if(!error&&r.goalId){try{if(r.chatModelId)requireChatModel(d,r.chatModelId,r.chatModelRevision);if(r.purpose==='draft')assertPlanCurrent(d,findGoal(d,r.goalId));sources.resolve(findGoal(d,r.goalId),d);knowledge.assertRecall(r.input.knowledgeRecall,d);assertResearch(d,r.input.candidateDiscovery);assertContentEvidence(d,r.input.autoContent);}catch(e){r.error=e.message;r.status='failed';r.result=null;}}applyRun(d,r);recordEmployeeStrategyDelivery(d,r);});
   }
  }finally{pumping=false;}
 }
 const records=createRecordManagement({transaction,getData:()=>data,getBrowser});
 return {
  records,
  // Serialize the last activity check with writes. A restored space uses a
  // fresh platform, so a delayed request cannot overwrite the restored file.
  suspendForRemoval(){
   const op=chain.then(()=>{
    requireActive();
    records.checkWorkspace();
    archived=true;
    return ()=>{archived=false;};
   });
   chain=op.catch(()=>{});
   return op;
  },
  closeBrowser:()=>getBrowser()?.close?.(),
  reportSyncSources:()=>getBrowser()?.reports?.().sites()||[],
  browserSession:(request,owner)=>(requireActive(),getSiteDirectory()).exchange(request,{
   owner,getGoal:id=>data.goals.find(g=>g.id===id),
   resume:(site,target,transition)=>transaction(async d=>{
    const g=findGoal(d,target.goalId);
    getBrowser().checkBrowserStep(g,site,target);
    if(site==='tmall')delete g.tmallBrowser;
    if(site==='1688')delete g.supplyBrowser;
    // An explicit handback can renew this run's report authorization.
    // Previously collected evidence in other tasks stays bound to its version.
    const dispatch=g.flow.plan?.dispatch;
    if(dispatch&&(['bi','dmp','sycm','chanmama'].includes(site)||site.startsWith('custom-'))){
     const sites=reviewSites(null);
     const current=sites.find(s=>s.id==='agent-browser-'+site);
     if(!current)throw Error('报表授权已变更。');
     if(dispatch.siteId===current.id)dispatch.siteRevision=current.revision;
     const report=dispatch.reportSites?.find(ref=>ref.id===current.id)||dispatch.reportSite;
     if(report?.id===current.id)Object.assign(report,{
      revision:current.revision,executorRevision:current.executorRevision
     });
     // Unchanged siblings keep their independent receipts. Only renew a
     // sibling binding if its sole change was the move to the new browser.
     const step=g.flow.nodes.find(n=>n.id===target.nodeId);
     if(transition&&step?.capability==='browser.investigate'&&step.browserHandoff===site&&
        dispatch.reportSites?.includes(report)&&!step.artifactIds?.length&&
        !g.artifacts.some(a=>a.version===g.version&&a.status!=='superseded'&&a.browserObservation)){
      for(const [id,prior] of Object.entries(transition.previous)){
       if(id===site)continue;
       const ref=dispatch.reportSites.find(r=>r.id==='agent-browser-'+id);
       if(!ref||ref.executorId!==ref.id||ref.revision!==prior||ref.executorRevision!==prior)continue;
       const next=sites.find(s=>s.id===ref.id&&s.ready&&s.executorId===ref.executorId);
       if(next?.revision===transition.revision&&next.executorRevision===transition.revision)
        Object.assign(ref,{revision:next.revision,executorRevision:next.executorRevision});
      }
     }
    }
    await flows.action(d,g,{kind:'retry',nodeId:target.nodeId,expectedVersion:target.version});
    event(g,'已交还浏览器，将继续「'+g.flow.nodes.find(n=>n.id===target.nodeId).title+'」。');
   })
  }),
  hasFlowGoal:id=>data.goals.some(g=>g.id===id&&g.mode==='flow'),
  goals:()=>{
   let currentEvidence;
   return data.goals.map(goal=>{
    const summary=ensureArtifactReviews(structuredClone({...goal,autoContent:prepareContent(data,goal)}));
    if(goal.initiative){
     currentEvidence??=initiativeEvidenceValidator();
     summary.initiative.evidence=summary.initiative.evidence.filter(currentEvidence);
    }
    if(summary.flow){
     const chain=flows.buildEvidenceChain(summary);
     if(chain)summary.flow.evidenceChain=chain;
    }
    // The inbox never needs the full investigation history. Resolve raw
    // references and detailed permissions only on the scoped mission route.
    if(summary.execution){
     const {schema,id,version,revision,origin,engine}=summary.execution;
     const pending=missionBlock(goal);
     const {receipt,status,error,submittedAt,verifiedAt}=summary.execution;
     summary.execution={schema,id,version,revision,origin,engine,
      ...(receipt&&{receipt,status,error,submittedAt,verifiedAt})};
     if(pending)summary.runtimeAttention={...stopState(goal),reason:flows.validForReview(goal)?pending:'授权已变化，相关结论需要重新核对。'};
    }
    if(summary.attachments)summary.attachments=summary.attachments.map(({text,sheets,...file})=>file);
    return summary;
   });
  },agents:()=>data.agents.map(publicConfig),runs:()=>data.runs.map(({config,input,result,reportCheckpoints,reportReadings,...r})=>r),
  run:id=>{const r=data.runs.find(r=>r.id===id);if(!r)throw Object.assign(new Error('运行记录不存在'),{status:404});const {config,reportCheckpoints,reportReadings,...safe}=r;return structuredClone(safe);},
  create:input=>create(input),readGoalAttachment,action,
  async pump({jobsOnly=false}={}){
   if(jobsOnly)return pumpJobs();
   const [jobs]=await Promise.all([pumpJobs(),initiative.pump()]);
   return jobs;
  },
  initiative,flows,flowTemplatesManager,connectors,workforce:team,sources,knowledge,experiences,distillEmployeeExperience:employeeLearning.distill,strategyAnalytics,planning,integrations,storeOperations,images,
  saveAgent:(id,input)=>transaction(d=>{const prev=findAgent(d,id);const next=validateConfig(input,prev);d.agents[d.agents.indexOf(prev)]=next;return publicConfig(next);}),
  testAgent:(id,input)=>transaction(d=>{if(input!==undefined&&(!input||typeof input!=='object'||Array.isArray(input)))throw new Error('测试输入必须为JSON对象');const run=enqueue(d,id,input??testSample(id),{purpose:'test'});return {id:run.id,status:run.status};}),
  sample:id=>{findAgent(data,id);return testSample(id);},
  // Only the workspace manager calls these during explicit startup provisioning.
  modelProfiles:()=>modelProfiles(data),
  addModelProfiles:source=>transaction(d=>addModelProfiles(d,source)),
  mission:id=>{
   const goal=findGoal(data,id),scope=workspace();
   const trusted=flows.validForReview(goal);
   const index=trusted?evidenceIndex(goal):[];
   const view=missionView(goal),target=trusted?decisionTarget(goal):undefined;
   if(!trusted&&view)Object.assign(view,{state:'authorization',reason:'岗位或来源授权已变化，保留历史记录，暂停使用原引文。',
    events:[],decisions:[],issues:[],sites:[],constraintsByObject:[],gaps:['请先重新核对当前授权和任务范围。']});
   const category=outcomeCategory(goal),sku=outcomeSku(goal);
   const allowed=!goal.execution?.grants.localOnly&&trusted;
   const report=ledger.report(id,{limit:10});
   return structuredClone({...view,workspace:scope?.name,evidence:index,accessChanged:!trusted,
    target,category,sku,canRevise:goal.mode==='flow'&&!!goal.flow?.plan&&goal.stage!=='completed'&&!goal.paused&&trusted,
    editable:(goal.flow?.nodes||[]).filter(n=>!n.collaboration).map(n=>({id:n.id,title:n.title,status:n.status,
     capability:n.capability,assignee:n.assignment?.employeeId,required:goal.execution.required.includes(n.id)})),
    history:trusted?outcomeHistory(goal):[],reminders:activeOutcomes(data,goal,{allowed,category,sku,current:memoryCurrent}),usage:report});
  },
  runtimeSettings:()=>{
   const employees=flows.directory().map(({profile,...safe})=>safe);
   const published=[...(data.models||[]).map(m=>({...m,kind:'model'})),...(data.imageModels||[]).map(m=>({...m,kind:'image'}))];
   return structuredClone({mode:storage.mode?.()||'preview',resources:resources.stats(),timings:storage.stats?.(),employees,
    models:published.map(({id,name,model,revision,kind})=>({id,name,model,revision,kind})),outcomes:summarizeOutcomes(data,memoryCurrent),growth:growthCatalog(data,memoryCurrent),
    guide:workspace()?.employeeBindings?.includes(selectionOwnerId)?selectionGuide(data):undefined});
  },
  changeGrowth:(input,id)=>transaction(d=>changeGrowth(d,input,id,memoryCurrent)),
  saveGuide:input=>transaction(d=>{
   if(!workspace()?.employeeBindings?.includes(selectionOwnerId))throw conflict('当前空间未绑定选品负责人。');
   return saveSelectionGuide(d,input);
  }),
  saveOutcome:(id,input)=>transaction(d=>{
   const g=findGoal(d,id);
   if(input.kind!=='retract'&&!flows.validForReview(g))throw conflict('来源或岗位权限已变化，请先核实原建议。');
   return recordOutcomeEvent(g,input);
  }),
  reconcile:(id,options)=>ledger.reconcile(id,options),
  verifyStorage:()=>storage.verify(),
  usage:(id,options)=>{if(id)findGoal(data,id);return ledger.report(id,options);},
  routing:()=>structuredClone({...(data.routingPolicy||{mode:'legacy',revision:0,entries:[]}),cooling:ledger.health()}),
  saveRouting:input=>transaction(d=>saveRoutingPolicy(d,input)),
  close:()=>chain.then(()=>storage.close())
 };
}
