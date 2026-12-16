import {currentMainPlan,imagePlanReference} from '../../../public/selection-design.js';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../../../src/workspaces.js';
import {createPlatform} from '../../../src/platform.js';
import {caseFiles,sampleBrief,asUploads} from './data.mjs';
import {fixtureModel,sampleReply} from './replay.mjs';

const noExternal=async()=>{throw Error('案例仅允许读取本轮附件。');};
export async function simulateSelection(root,options={}){
 const files=caseFiles(options),calls=[],modelCall=fixtureModel(calls);
 const white=options.images&&await readFile(new URL('white.png',import.meta.url));
 const visual={calls:0};
 const imageCall=async(_,request)=>{
  if(!white||!request.upload?.buffer.equals(white)||!request.requireDesignedMain)throw Error('商品图来源不一致。');
  visual.calls++;
  visual.prompt=request.prompt;
  return {base64:await readFile(new URL('hero.png',import.meta.url),'base64')};
 };
 const factory=(dir,context)=>createPlatform(dir,{...context,modelCall,offerSearch:noExternal,imageReady:()=>!!white,imageCall,
  searchCall:noExternal,webPageRead:noExternal,externalCall:noExternal,connectorRequest:noExternal,storeCall:noExternal});
 const manager=await createWorkspaceManager(root,{factory});
 const space=await ensureMuyajuWorkspace(manager),p=await manager.get(space.id);
 const secretEnv='MODEL_SECRET_MUYAJU_FIXTURE';
 const saved=process.env[secretEnv];
 process.env[secretEnv]='in-process-demo-only';
 try{
  const model=await p.workforce.saveModel(null,{name:'演示专用 · 本地规则回放',model:'demo-local',provider:'api',secretEnv,
   endpoint:'https://demo.invalid/v1/chat/completions'});
  await p.workforce.testModel(model.id);await p.pump();
  await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id});
  const attachments=asUploads(files);
  const text=options.decisionOnly?sampleBrief.replace('，产品资料确认后再做产品策划。','。'):sampleBrief;
  const {id}=await p.create({text,executionMode:'flow',requestId:randomUUID(),attachments});
  async function run(){
   for(let i=0;i<24;i++){
    await p.pump();
    const goal=p.goals().find(g=>g.id===id);
    if(['review','completed'].includes(goal.stage)||['blocked','failed'].includes(goal.flow?.status))return goal;
   }
   throw Error('本地案例超过预计执行步数。');
  }
  const intake=await run();
  const opportunity=intake.artifacts.find(a=>a.opportunity);
  const reply=!options.decisionOnly&&opportunity?.opportunity.decision==='advance'&&!options.skipSupply&&sampleReply(opportunity.id,options.budget);
  let goal=intake;
  if(reply){
   await p.action(id,{kind:'inputs',expectedVersion:intake.version,data:{copyBrief:reply}});
   goal=await run();
   if(white&&goal.stage==='review'){
    const plan=currentMainPlan(goal);
    if(!plan)throw Error('未完成本轮主图策划和复核。');
    const config=await p.images.save({revision:0,enabled:true,name:'演示预制样稿',model:'demo-prepared-visual',provider:'openai',secretEnv:'IMAGE_SECRET_EXAMPLE',endpoint:'https://demo.invalid/v1'});
    const description='天猫手机信息流主图。浅色石台斜放花洒，水面投影和自然侧光。仅供概念演示。';
    const [job]=await p.images.fromUpload({goalId:id,requestId:randomUUID(),kinds:['main'],description,base64:white.toString('base64'),
     confirmed:true,selectionPlan:imagePlanReference(plan),expectedModels:{main:{id:config.id,revision:config.revision}}});
    await p.images.pump();
    const completed=p.images.view().jobs.find(j=>j.id===job.id);
    if(completed?.status!=='succeeded')throw Error('演示主图未交付 '+completed?.error);
    const image=await p.images.image(job.id);
    if(image.base64!==await readFile(new URL('hero.png',import.meta.url),'base64'))throw Error('主图存取校验失败');
    goal=p.goals().find(g=>g.id===id);
    visual.job=completed;
   }
  }
  return {goal,intake,files,calls,space,reply,visual};
 }finally{
  if(saved===undefined)delete process.env[secretEnv];else process.env[secretEnv]=saved;
  await manager.close();
 }
}
