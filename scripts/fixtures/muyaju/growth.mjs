// Synthetic exhibits for a second question about the same sample product.
// The role, catalog entry, reuse, hold and initiative receipts are produced
// by the workspace manager in a temporary directory, never seeded in a customer workspace.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../../../src/workspaces.js';
import {createPlatform} from '../../../src/platform.js';

const role={name:'装箱核验专员',purpose:'核对同款不同包装的配件范围',why:'采购需要把装箱清单与商品标题分开核对。',skillIds:[]};
const method={name:'装箱清单交叉核对',method:'按型号逐一核对装箱清单与规格记录，区分明确包含、明确不含和没有列明的配件。不能用标题推断实物。',questions:['哪些配件明确列入装箱单？'],purpose:role.purpose,baseId:'analysis.product_styles'};
const goalText='只用附件，分析花洒的配件范围，核对装箱清单中是否包含软管。只做分析。';
const focus='关注手持花洒的配件说明与装箱单是否一致';
const inquiry='仅用工作空间资料做花洒选品分析，核对软管是否随附。只做分析。';
const check='装箱清单';
const source='模拟采购回执';
const pack='M11 手持花洒，单头装，不含软管和支架。';
const respond=obj=>({message:{content:JSON.stringify(obj)}});

function fixture(model,messages){
 if(messages.length===1)return respond('ok');
 const c=JSON.parse(messages[1].content);
 if(c.phase==='propose'){
  const signal=c.evidence.find(x=>x.title==='配件咨询');
  if(!signal)return respond({action:'skip'});
  return respond({action:'propose',topic:'配件说明核对',question:'软管是否随附？',whyNow:'出现新的配件咨询。',
   hypothesis:'用户可能把单头装理解为含软管。',alternative:'用户在选购替换软管。',falsifier:'若装箱单列明含软管，就不能按单头装处理。',
   nextCheck:{tool:'workspace.search',query:check},evidenceIds:[signal.id]});
 }
 if(c.phase==='assess')return respond({action:'launch',conclusion:'采购记录注明单头装，有必要核对配件说明。',
  evidenceIds:c.evidence.filter(x=>x.title===check).map(x=>x.id),
  goal:{text:inquiry,acceptance:'给出是否包含软管的判断和装箱原文。'},
  outcomeCheck:{tool:'workspace.search',query:'复查咨询',criterion:'按同等浏览量比较配件相关咨询。'},reviewAfterDays:7});
 if(c.phase==='selection_dispatch'){
  const existing=c.methods.find(m=>m.name===method.name);
  const employee=c.specialists.find(r=>r.name===role.name);
  return respond({category:'花洒',...(existing?{fit:'high',reason:'复用已验证的装箱核验方法。',skills:[{id:existing.id}],employeeId:employee?.id}:
   {fit:'low',reason:'单看商品名称不能确认配件范围，缺少按型号核对装箱清单的方法。',skills:[],specialist:role,adaptedMethod:method}),
   research:{decision:'M11 是否包含软管？',hypothesis:'单头装可能不含软管。',counterexample:'同一型号也可能有含软管的套装。',
    finishWhen:'找到准确的装箱说明或列明缺口。',outcome:'answer',
    sources:[{id:'workspace',question:'软管和支架是否随附？',subject:'any',comparison:'single',
     why:'包装配置影响采购口径。',signals:['装箱内容'],enoughWhen:'核对清单中的型号和配件。'}]}});
 }
 if(c.phase==='employee_proposal')return respond({reason:'只核对同一型号的装箱记录。',skills:[{id:c.options[0].id,question:'是否随附软管？'}]});
 if(c.phase?.startsWith('analysis.custom_')){
  const record=c.evidence.find(r=>r.text.includes('单头装'))||c.evidence[0];
  return respond({findings:[{conclusion:record.text.includes('单头装')?(record.text.includes('M12')?'M12':'M11')+' 单头装不含软管和支架。':'现有记录没有列出配件。',
   evidence:[{id:record.id,quote:record.text.split('\n').at(-1)}],limitations:['限本次模拟采购记录。']}]});
 }
 if(c.phase==='growth_probes')return respond({checks:c.cases.map(row=>({id:row.id,
  state:row.objection?'withdraw':row.rows[0].fields?.[0]?.[1]||row.rows[0].excerpt?'checkable':'insufficient',reason:'先看配件清单是否有效，再判断能否核对'}))});
 if(c.phase==='goal_review'){
  assert.equal(model.model,'demo-review');
  const refs=c.evidence.map(r=>r.ref);
  const supported=JSON.stringify(c.evidence).includes('不含软管');
  return respond({state:supported?'enough':'missing',refs,
   reason:supported?'对应型号的装箱记录明确不含软管和支架。其他包装需单独核实。':'记录只写了型号，无法确认是否随附软管。',
   publication:{approve:supported,benefit:'区分不同包装的随附配件，避免按款名推断',scope:'仅核对有明确型号和配件清单的商品',reason:'按型号区分包装，试跑的配件判断可追溯。',refs}});
 }
 if(c.phase==='goal_replan')return respond({skillId:null,reason:'其余材料无法证明包装范围，等待新清单。'});
 throw Error('演示未配置这个步骤 '+c.phase);
}
export async function simulateGrowth(root){
 const refuse=async()=>{throw Error('演示仅允许读取本地模拟资料。');};
 const manager=await createWorkspaceManager(root,{factory:(dir,context)=>createPlatform(dir,{...context,
  modelCall:fixture,searchCall:refuse,webPageRead:refuse,externalCall:refuse,connectorRequest:refuse,storeCall:refuse})});
 const space=await ensureMuyajuWorkspace(manager),p=await manager.get(space.id);
 const secretEnv='MODEL_SECRET_MUYAJU_GROWTH_FIXTURE',prior=process.env[secretEnv];
 process.env[secretEnv]='demo-stand-in';
 try{
  const save=async(name,model)=>{
   const row=await p.workforce.saveModel(null,{name,model,provider:'api',secretEnv,endpoint:'https://demo.invalid/chat'});
   await p.workforce.testModel(row.id);await p.pump();
   return row.id;
  };
  const modelId=await save('总控回放','demo-coordinator'),reviewModelId=await save('独立复核回放','demo-review');
  await p.flows.saveSettings({...p.flows.view().settings,modelId,reviewModelId});
  const advance=async condition=>{
   for(let i=0;i<24;i++){
    if(condition())return;
    await p.pump();
   }
   throw Error('演示未结束 '+JSON.stringify(p.goals().map(g=>[g.stage,g.flow.error,g.flow.nodes.map(n=>[n.title,n.error])])));
  };
  const run=async (value,sku="M11")=>{
   const g=await p.create({executionMode:'flow',text:goalText,requestId:randomUUID()});
   const get=()=>p.goals().find(goal=>goal.id===g.id);
   await p.action(g.id,{kind:'inputs',expectedVersion:g.version,data:{table:{source,csv:'商品名称,装箱内容\n'+sku+'手持花洒,'+value}}});
   await advance(()=>get().stage==='review');
   return get();
  };
  const sample='单头装，不含软管和支架';
  const priorRun=await run(sample,'M12');
  assert.equal(priorRun.flow.plan.dispatch.growth.status,'probation');
  const first=await run(sample),trial=first.flow.plan.dispatch;
  assert.equal(trial.growth?.status,'published',JSON.stringify([first.flow.supervision?.verdict,trial.growth]));
  const next=await run(sample);
  const blocked=await run('未注明');
  const person=p.workforce.view().employees.filter(e=>e.origin?.kind==='reviewed_trial');
  assert.equal(person.length,1);
  assert.equal(p.workforce.view().skills.filter(s=>s.type==='analysis_method').length,1);
  assert.equal(next.flow.nodes[0].assignment.employeeId,person[0].id);
  assert.equal(next.flow.plan.dispatch.growth,undefined);
  assert.equal(blocked.flow.supervision.verdict.state,'partial');
  const add=(title,body)=>p.knowledge.saveDocument(null,{title,body,baseId:'kb-default',source,sku:'',
   enabled:true,confirmed:true,size:500,overlap:50});
  await add('配件咨询','消费者询问 M11 手持花洒是否包含软管。');
  await add(check,pack);
  await p.initiative.configure({mode:'observe',focus});
  await advance(()=>p.initiative.view().agenda[0]?.status==='observed');
  assert.equal(p.goals().length,4);
  await p.initiative.configure({mode:'active'});
  await advance(()=>p.initiative.view().findings.length>0);
  const discovery=p.initiative.view().findings[0];
  const auto=p.goals().find(g=>g.id===discovery.goalId);
  assert.equal(discovery.status,'pending');
  assert.equal(auto.flow.nodes[0].assignment.employeeId,person[0].id);
  assert.equal(auto.flow.supervision.verdict.state,'enough');
  assert.equal(p.goals().length,5);
  await p.initiative.configure({mode:'off'});
  return {space,goal:first,employeeId:person[0].id,skillId:trial.trial.id,exhibit:{
   name:person[0].name,skill:trial.trial.name,scope:person[0].origin.scope,decision:trial.muyajuProcess.research.decision,
   first:first.flow.supervision.verdict.reason,reused:next.flow.nodes[0].assignment.employeeName,
   missing:blocked.flow.supervision.verdict.reason,focus,followup:auto.flow.supervision.verdict.reason,source:pack}};
 }finally{await manager.close();if(prior===undefined)delete process.env[secretEnv];else process.env[secretEnv]=prior;}
}
