// Fail closed on a changed private baseline. Inject the *same* modules used
// by the source checkout. No policy, domain names or decisions live here.
export function installSupervisor({once,read,backend}){
 const modules=['outcome-spaces','supervisor-core','supervisor-skills','supervisor-runtime']
  .map(name=>read(name+'.js').replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
 let b=once(backend,'F.deliverableContractVersion=1;',
  'supervisorRuntime.enroll(F,e(),outcomeSpaces);F.deliverableContractVersion=1;');
 b=once(b,'Q=await Nk(I,','Q=supervisorRuntime.enabled(I,U)&&!supervisorSkills.selection(I,Wi(I),g(I.id))?null:await Nk(I,');
 b=once(b,'s().employees,U?.id)','s().employees,U?.id,U)');
 b=once(b,'o=[],sfWorkspace){','o=[],sfWorkspace,outcomeSpace){');
 b=once(b,'l=Wi(e);if(l.decision.cdpPreview)',
  'l=Wi(e);let outcomeMode=supervisorRuntime.enabled(e,outcomeSpace);if(outcomeMode){let plan=await supervisorRuntime.plan({goal:e,settings:t,space:outcomeSpace,contract:l,model:n,call:s,catalog:a,validate:Mr});if(plan)return plan}if(l.decision.cdpPreview)');
 b=once(b,'if(sfAdvisory)q=sfOptionalPlan(q,e.text);',
  'if(outcomeMode)q=supervisorRuntime.sanitise(e,l,q);if(sfAdvisory)q=sfOptionalPlan(q,e.text);');
 b=once(b,'else Q.contract?.decision?.textOnly?',
  'else Q.outcomes?(V.flow.calls+=F,c(V,Q.outcomes.chosen.reason+(Q.outcomes.advice.length?" 可选建议不会阻塞交付。":""),"flow-activity")):Q.contract?.decision?.textOnly?');
 b=once(b,'j.flow.plan?.dispatch||de?.decision?.textOnly,',
  'j.flow.plan?.dispatch||de?.decision?.textOnly||supervisorRuntime.effectiveContract(j,e()),');
 b=once(b,'if(I.capability.startsWith("connector_tool_"))return U(I.capability,I.toolInput||{},{revision:I.connectorRevision});',
  'if(j.flow.plan.outcomes&&I.decision?.kind==="read"&&I.capability.startsWith("connector_tool_"))return supervisorRuntime.readTool({g:j,n:I,invoke:()=>U(I.capability,I.toolInput||{},{revision:I.connectorRevision}),check:J,knowledge:d,output:fi,blocked:Kt});if(I.capability.startsWith("connector_tool_"))return U(I.capability,I.toolInput||{},{revision:I.connectorRevision});');
 b=once(b,'if(j.flow.plan.contract?.decision?.textOnly){',
  'if(j.flow.plan.outcomes&&I.decision?.kind==="deliver"){if(!supervisorRuntime.enabled(j,e()))return Kt("工作空间已变化，停止本步。","authorization");return supervisorRuntime.run({g:j,n:I,observations:ze,modelCall:me,knowledge:d,web:A,check:J,record:ue,reserveCall:ne,publicAllowed:!Pe&&!tn(j.text),output:fi,blocked:Kt})}if(j.flow.plan.contract?.decision?.textOnly){');
 b=once(b,'V.flow.error=me,c(V,"任务流规划未完成："+me)','V.flow.error=me,supervisorRuntime.holdPlanning(V,me),c(V,"任务流规划未完成："+V.flow.error)');
 b=once(b,'if(I.flow.status==="planning_failed")I.flow.status="planning",I.flow.error=null,delete I.flow.modelIssue;',
  'if(I.flow.status==="planning_failed"){if(I.flow.planningHold)mt(I.flow.error);I.flow.status="planning";I.flow.error=null;delete I.flow.modelIssue;}');
 b=once(b,'(F.flow.repairAttempts||0)<1&&I(F)','(F.flow.repairAttempts||0)<1&&!F.flow.plan?.outcomes&&I(F)');
 b=once(b,'if(me==="replan"){(I.stage==="completed"||I.paused)', 'if(me==="replan"){if(supervisorRuntime.unresolved(I))mt("原请求回执尚未核实，已保留进度，暂不重新发起。");(I.stage==="completed"||I.paused)');
 b=once(b,'D.flow.error="服务重启中断规划，请重新规划")','D.flow.error="服务重启中断规划，请重新规划",supervisorRuntime.holdPlanning(D))');
 b=once(b,'U.error="服务重启中断执行，请核查后重试"','U.error="服务重启中断执行，请核查后重试",supervisorRuntime.interrupted(D,U)');
 b=once(b,'let F=Mh(I,de);','let retryIssue=supervisorRuntime.retryIssue(I,de,d);if(retryIssue)mt(retryIssue);let F=Mh(I,de);');
 b=once(b,'async function Te(j,I){let Q=b(),','async function Te(j,I){if(j.flow.plan?.outcomes&&!supervisorRuntime.current(j,e(),N,I))return Kt("步骤所需的授权或工具版本已变化，请按当前权限重新规划。","authorization");let Q=b(),');
 b=once(b,'if(w(he),he.version!==j.version||he.paused||he.flow.refreshNodes?.length','if(he.flow.plan?.outcomes&&!supervisorRuntime.current(he,e(),N,St))throw Error("本步骤所需的工具或权限已变化。");if(w(he),he.version!==j.version||he.paused||he.flow.refreshNodes?.length');
 b=once(b,'!C(ce,V)||!B(ce,ne.flow.plan)','!C(ce,V)||!B(ce,ne.flow.plan)||ne.flow.plan?.outcomes&&!supervisorRuntime.current(ne,e(),N,V)');
 b=once(b,'if(D?.trace?.length&&(ue.trace=D.trace),',
  'if(ne.flow.plan?.outcomes)outcomeSupervisor.saveReceipt(ne.flow,V,D?.outcomeReceipt||supervisorRuntime.recorded(ne,V,V.status==="succeeded"?{action:"deliver",owner:"system",note:"已核对本轮结果。"}:outcomeSupervisor.diagnose({kind:V.failureKind||"unavailable",remaining:ne.flow.policy.maxCalls-ne.flow.calls})));if(D?.trace?.length&&(ue.trace=D.trace),');
 b=once(b,'if(L0(I)){if(ce)return He(j,I,','if(I.flow.plan?.outcomes){let status=supervisorRuntime.status(I,J,d);if(!ce||!status.ready.length){c(I,status.message);return I}for(const nodeId of status.ready)await He(j,I,{kind:"retry",expectedVersion:I.version,nodeId});c(I,"只继续条件有变化的步骤，保留已有交付。");return I}if(L0(I)){if(ce)return He(j,I,');
 return modules+'\n'+b;
}
