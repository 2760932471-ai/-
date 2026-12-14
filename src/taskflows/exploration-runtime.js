import {isMethodCurrent} from './method-search.js';
import {prepareDerived, registerDerived, derivedDefinitions} from './derived-method.js';
import {delegatesDecision} from './deliberation.js';
import {privateWebSubject} from '../../public/goal-language.js';
import {createExploration, claimCommand, commitCommand, reserveCall, recoverCommand, applyRevision} from './method-state.js';
import {nextCommand, probeKey} from './pilot-scheduler.js';
import {proposeMethod, compileMethod, fallbackMethod, reviseLookup} from './method-planner.js';
import {bindInputs, describeCapabilities, normalizeReceipt} from './capability-contracts.js';
import {executeProbe} from './method-executor.js';
import {reviewTrial, proposeRevision, validateRevision} from './method-review.js';
import {findComparable, rememberMethod, recordOutcome} from './method-memory.js';

const stages = new Set(['retrieving','composing','piloting','reviewing','revising']);
const generic = new Set(['analysis.reason','evidence.collect','result.compile','research.compare']);
export const explorationPending = g => stages.has(g.flow?.exploration?.phase);
export function beginExploration(goal, plan, planningCalls = 0, emptyCollection = false) {
  if (goal.flow.exploration) return;
  if (goal.requestedTemplate || plan.contract?.decision?.procurementOnly || plan.contract?.decision?.cdpPreview || plan.contract?.criteria?.literalQuery ||
      plan.contract?.synthesizeReadings || plan.contract?.requiredReadUrls?.length || plan.deliberation?.mode !== 'open') return;
  // Preserve fixed inputs and existing specialist paths. For open decisions,
  // the analyst's framework policy can start the method cycle even if its
  // generated plan omitted exploreMethods or only proposed a direct action.
  const openInputs = !goal.initiative && !goal.attachments?.length && !goal.references?.length &&
    !Object.keys(goal.skillData||{}).length && !plan.contract.unresolvedRequests?.length &&
    !plan.contract.analysisMethodRequest && plan.contract.skillEvidenceQuery === undefined;
  const investigateGap = emptyCollection && goal.flow.model && !plan.deliberation.adaptive && openInputs &&
    plan.nodes.some(node=>node.capability==='analysis.reason') && plan.nodes.every(node=>
      ['evidence.collect','analysis.reason','result.compile'].includes(node.capability));
  const needsFramework = goal.flow.analysisRoute?.framework && openInputs &&
    plan.nodes.some(n=>n.capability==='sourcing.1688'||n.capability==='analysis.reason');
  const openQuestion = (plan.decisionFrame?.explore || !goal.flow.model && plan.decisionFrame?.direction==='改进') &&
    openInputs && !plan.deliberation.adaptive &&
    plan.nodes.some(n=>n.capability==='analysis.reason') &&
    plan.nodes.every(n=>generic.has(n.capability)&&n.capability!=='research.compare');
  if (!plan.exploreMethods && !openQuestion && !needsFramework && !delegatesDecision(goal.text) && !investigateGap) return;
  const outstanding = goal.flow.nodes.filter(node=>node.status!=='succeeded').length;
  const available = Math.max(0,goal.flow.policy.maxCalls - goal.flow.calls - planningCalls - outstanding);
  if (available < 1) return;
  goal.flow.calls += planningCalls;
  goal.flow.exploration = createExploration(goal.version,{maxCalls:available});
}
export function explorationForAnalysis(goal) {
  return goal.flow?.exploration?.phase === 'executing' && !goal.flow.plan.contract.synthesizeReadings &&
    !goal.flow.plan.contract.requiredReadUrls?.length && !goal.flow.plan.contract.unresolvedRequests?.length &&
    goal.flow.plan.nodes.every(node => generic.has(node.capability));
}
export function recoverExploration(data, goal) {
  if (!explorationPending(goal)) return false;
  const session = goal.flow.exploration;
  const {command} = recoverCommand(session);
  if (command) {
    const run = data.runs.find(row => row.id === command.id);
    if (run) Object.assign(run,{status:'interrupted',finishedAt:new Date().toISOString()});
  }
  return true;
}

function compileProposal(proposed, context) {
  const candidates = prepareDerived(proposed.recipes);
  const aliases = new Map(candidates.map(entry => [entry.alias,entry.definition.id]));
  const method = {...proposed, operations:proposed.operations.map(op => ({
    ...op, capability:aliases.get(op.capability) || op.capability
  }))};
  delete method.recipes;
  const compiled = compileMethod(method,{
    ...context, capabilities:[...context.capabilities,...candidates.map(entry=>entry.definition)]
  });
  const derived = candidates.filter(entry=>compiled.operations.some(node=>node.capability === entry.definition.id));
  return {method,compiled,derived};
}
function readyProbes(session) {
  const disabled = new Set((session.trials || []).filter(trial=>!trial.invalidated).flatMap(trial => trial.feedback?.closedOperationIds || []));
  const successful = new Set(session.observations.map(row => row.nodeId));
  return (session.compiled?.operations || []).filter(node =>
    !disabled.has(node.id) && (node.dependsOn || []).every(id => successful.has(id)));
}
function factsStillCurrent(goal, knowledge, capabilities, data) {
  const session = goal.flow.exploration;
  const catalog = [...capabilities,...derivedDefinitions(data)];
  for (const id of session.method?.sourceIds || []) {
    const source = session.candidates?.find(candidate => candidate.id===id);
    if (!isMethodCurrent(data,goal,source)) throw Error('作为方法依据的资料已经更新');
  }
  for (const trial of session.trials) {
    if (!session.observations.some(row => row.runId === trial.runId)) continue;
    if (trial.recall) knowledge.assertRecall(trial.recall,data);
    if (trial.connectorRevision && !catalog.some(def =>
      def.id === trial.capability && def.revision === trial.connectorRevision && !def.blockers?.length)) {
      throw Error('调查连接器的配置或授权已变化');
    }
  }
}
export function assertExplorationEvidence(goal, knowledge, capabilities, data) {
  if (goal.flow?.exploration) factsStillCurrent(goal, knowledge, capabilities, data);
}

export function createExplorationRuntime(services) {
  const {getData,transaction,methodSearch,knowledge,capabilities,event} = services;
  const findGoal = (data,id) => data.goals.find(goal => goal.id === id && goal.mode === 'flow');
  async function step(goalId) {
    const snapshot = await transaction(data => {
      const goal = findGoal(data, goalId);
      if (!goal || goal.paused || !explorationPending(goal)) return null;
      const session = goal.flow.exploration;
      if (session.pendingCommand) return null;
      // Drop observations whose source was withdrawn. A new probe can acquire a current version.
      try { factsStillCurrent(goal,knowledge,capabilities(),data); }
      catch {
        session.observations = [];
        session.candidates = (session.candidates||[]).filter(candidate=>isMethodCurrent(data,goal,candidate));
        delete session.method;
        delete session.compiled;
        session.gaps = [...new Set([...(session.gaps || []),'已使用的资料或连接权限发生变化，需重新核验。'])];
        session.phase = 'executing';
        return null;
      }
      const next = nextCommand(session,readyProbes(session));
      if (!next || (session.usedCalls >= session.limits.maxCalls && ['retrieve','compose','revise','probe'].includes(next.kind))) {
        session.phase = 'executing';
        event(goal,'本轮调查结束，将根据已取得的资料继续交付。','flow-activity');
        return null;
      }
      const command = claimCommand(session,next);
      if (!command) return null;
      data.runs.unshift({id:command.id,goalId,goalVersion:goal.version,agentId:'taskflow',agentName:'目标总控',
        purpose:'method_'+command.kind,status:'running',startedAt:new Date().toISOString(),createdAt:new Date().toISOString(),
        input:{kind:command.kind,nodeId:command.nodeId,methodRevision:session.methodRevision}});
      return {goal,command};
    });
    if (!snapshot) return;
    const {goal,command} = snapshot;
    const phase={retrieve:'检索与筛选方法',compose:'构建分析框架',probe:'小样本验证',review:'评估试验结果',revise:'修订分析框架'}[command.kind];
    const modelCall=services.trackedCall?.(goal,phase,command.id,command.kind==='retrieve'?'routine':'reasoning') || services.modelCall;
    const session = goal.flow.exploration;
    const plan = goal.flow.plan;
    const policy = plan.contract.decision.sources === 'workspace' || privateWebSubject(goal.text) ||
      /内部|未公开|商业机密|保密|客户信息|私有|订单编号|\b(?:confidential|private|credential)\b/i.test(goal.text) ? 'workspace':'available';
    const catalog = [...capabilities(),...derivedDefinitions(getData())];
    const context = {goal,plan,capabilities:catalog,observations:session.observations,sourcePolicy:policy,maxNodes:goal.flow.policy.maxNodes};
    const charge = async () => transaction(data => {
      const live = findGoal(data,goalId);
      if (!live?.flow.exploration || live.version !== goal.version || live.paused || live.flow.calls >= live.flow.policy.maxCalls) return false;
      if (live.initiative && !services.initiativeEvidenceCurrent(live.initiative.evidence)) return false;
      if (!reserveCall(live.flow.exploration,command,{trial:command.kind==='probe'})) return false;
      live.flow.calls++;
      return true;
    });
    const liveModel = goal.flow.model && getData().models.find(m => m.id===goal.flow.model.id &&
      m.enabled!==false && m.lastTest?.status==='succeeded' && m.revision===goal.flow.model.revision);
    const checkedModel = async (...args) => {
      if (!await charge()) throw Error('方法调查调用预算已用完');
      return modelCall(...args);
    };
    let payload, failure;
    try {
      switch(command.kind) {
        case 'retrieve': {
          const history = findComparable(getData(),goal,{sourcePolicy:policy,capabilities:catalog});
          payload = await methodSearch.retrieve({goalId,goalVersion:goal.version,decision:plan.deliberation?.objective || goal.text,
            desiredOutcome:plan.deliberation?.completion,constraints:plan.deliberation?.constraints || [],
            availableInputs:(goal.attachments || []).map(file=>file.kind),sourcePolicy:policy,baseIds:goal.knowledge?.baseIds || [],
            history,budget:Math.min(4,session.limits.maxCalls),reserveCall:charge,model:liveModel,modelCall});
          break;
        }
        case 'compose': {
          const candidates=(session.candidates||[]).filter(candidate=>isMethodCurrent(getData(),goal,candidate));
          const method = await proposeMethod({...context,candidates,model:liveModel,modelCall:checkedModel});
          payload = compileProposal(method,context);
          if (method.origin==='model' && !payload.compiled.operations.length) {
            const gaps=payload.compiled.gaps;
            payload=compileProposal(fallbackMethod({...context,candidates}),context);
            payload.compiled.gaps.push('模型方案没有可执行的检查，改用基础方法。',...gaps);
          }
          break;
        }
        case 'probe': {
          const node = session.compiled.operations.find(row=>row.id===command.nodeId);
          const definition = describeCapabilities(catalog).find(row=>row.id===node.capability);
          const inputs = bindInputs(node,session.observations,{goalId,goalVersion:goal.version,definition});
          const result = await executeProbe({...services,goal,node,inputs,definition,observations:session.observations,
            reserveCall:charge,capabilities:catalog});
          const observations = result.status==='succeeded' ? normalizeReceipt({goalId,goalVersion:goal.version,node,runId:command.id,result}) : [];
          payload = {result,observations,node};
          break;
        }
        case 'review': {
          const trial = session.trials.at(-1);
          const node = session.compiled.operations.find(row=>row.id===trial.nodeId);
          const result = getData().runs.find(row=>row.id===trial.runId)?.result || {};
          payload = await reviewTrial({goal,node,result,model:liveModel,modelCall:checkedModel,observations:session.observations.filter(row=>row.runId===trial.runId),
            previousObservations:session.observations.filter(row=>row.runId!==trial.runId),method:session.method,runId:trial.runId});
          break;
        }
        case 'revise': {
          const feedback = session.trials.at(-1).feedback;
          const proposal = await proposeRevision({...context,method:session.method,feedback,model:liveModel,modelCall:checkedModel});
          for(const candidate of [proposal,reviseLookup(session,feedback,plan.decisionFrame)]){
            if(!candidate)continue;
            const {method,compiled,derived} = compileProposal(candidate.method,context);
            const revision = validateRevision({session,proposal:{...candidate,method},compiled,feedback});
            if (revision) {payload = {...revision,derived};break;}
          }
          break;
        }
      }
    } catch (error) {
      failure = String(error.message || error).slice(0,480);
    }
    await transaction(data => {
      const live = findGoal(data,goalId);
      const state = live?.flow.exploration;
      const run = data.runs.find(row=>row.id===command.id);
      if (!run) return;
      run.finishedAt = new Date().toISOString();
      if (!state || live.paused || live.version!==goal.version || state.pendingCommand?.id!==command.id) {
        if (state?.pendingCommand?.id===command.id) recoverCommand(state);
        run.status = 'discarded';
        return;
      }
      if (live.initiative && !services.initiativeEvidenceCurrent(live.initiative.evidence)) {
        run.status='discarded';
        state.observations=[];
        state.gaps=['立项依据已变化，需重新核查。'];
        commitCommand(state,command,'executing');
        return;
      }
      // A source can be withdrawn while a model or connector is in flight.
      try {
        factsStillCurrent(live,knowledge,capabilities(),data);
        if (payload?.result?.recall) knowledge.assertRecall(payload.result.recall,data);
        for (const id of payload?.method?.sourceIds || []) {
          if (!isMethodCurrent(data,live,state.candidates?.find(candidate=>candidate.id===id))) throw Error('方法来源已撤回');
        }
      } catch {
        run.status='discarded';
        state.observations=[];
        state.gaps=['调用期间资料或授权发生变化，原调查结果已作废。'];
        delete state.method;
        delete state.compiled;
        commitCommand(state,command,'executing');
        return;
      }
      run.status = failure ? 'failed' : 'succeeded';
      if (failure) run.error = failure;
      if (command.kind==='retrieve') {
        state.candidates = payload?.candidates || [];
        state.searchTrace = payload?.searchTrace || [];
        run.result = {methods:state.candidates.map(x=>x.id),searchTrace:state.searchTrace};
        commitCommand(state,command,'composing');
      } else if (command.kind==='compose' && payload) {
        registerDerived(data,payload.derived);
        Object.assign(state,{method:payload.method,compiled:payload.compiled,methodRevision:1,planRevision:1,gaps:payload.compiled.gaps});
        rememberMethod(data,live,state.method,1,{sourcePolicy:policy});
        run.result = {name:state.method.name,operations:state.compiled.operations.map(row=>row.id),gaps:state.gaps};
        commitCommand(state,command,'piloting');
        event(live,'调查方法已确定：'+state.method.name,'flow-activity');
      } else if (command.kind==='probe') {
        const node = state.compiled.operations.find(row=>row.id===command.nodeId);
        const result = payload?.result || {status:'needs_input',summary:failure,missing:[failure],artifacts:[]};
        run.result = result;
        run.status = result.status;
        const trial = {nodeId:node.id,capability:node.capability,satisfies:node.satisfies || [],runId:run.id,query:node.query,
          calls:state.usedCalls-session.usedCalls,revision:state.methodRevision,probeKey:probeKey(node,state.observations),status:result.status,
          ...(result.recall?{recall:result.recall}:{}),connectorRevision:node.connectorRevision};
        state.observations.push(...(payload?.observations || []));
        state.trials.push(trial);
        commitCommand(state,command,'reviewing');
      } else if (command.kind==='review' && payload) {
        const trial = state.trials.at(-1);
        trial.feedback = payload;
        run.result = payload;
        const evidenceIds = state.observations.filter(obs=>obs.runId===trial.runId).map(obs=>obs.id);
        const status = trial.status!=='succeeded' ? 'failed' : payload.kind==='supported' && !payload.requiresRevision && evidenceIds.length ? 'passed' : 'inconclusive';
        recordOutcome(data,live,{kind:'trial',status,revision:trial.revision,eventId:trial.runId,evidenceIds,reason:payload.reason,calls:trial.calls});
        if (payload.requiresRevision) state.gaps = [...new Set([...(state.gaps||[]),payload.reason])].slice(-20);
        const revise = payload.requiresRevision && state.revisions.length<state.limits.maxRevisions &&
          !state.revisions.some(old=>old.feedbackId===payload.feedbackId);
        commitCommand(state,command,revise?'revising':'piloting');
      } else if (command.kind==='revise') {
        commitCommand(state,command,'piloting');
        if (payload && applyRevision(state,payload)) {
          registerDerived(data,payload.derived);
          rememberMethod(data,live,state.method,state.methodRevision,{sourcePolicy:policy});
          run.result = {reason:payload.reason,changed:payload.changedNodeIds};
          event(live,'已根据试验修订调查方法：'+payload.reason,'flow-activity');
        }
      } else {
        state.gaps = [...new Set([...(state.gaps||[]),failure || '本轮调查无法取得新的依据。'])];
        commitCommand(state,command,'executing');
      }
    });
  }
  return {step};
}
