import {createHash} from 'node:crypto';
import {bm25} from '../knowledge-retrieval.js';

const maxDefinitions = 256;
const maxOutcomes = 2048;
const statuses = {
  trial: new Set(['passed','failed','inconclusive']),
  delivery: new Set(['accepted','rejected']),
  effect: new Set(['improved','worse','unchanged','inconclusive'])
};
const text = (value, max = 240) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const strings = (values, max = 12) => Array.isArray(values)
  ? [...new Set(values.map(value => text(value)).filter(Boolean))].slice(0,max) : [];
const array = value => Array.isArray(value) ? value : [];
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const storeId = goal => goal.storeConnectionId || goal.scope?.store || null;
const goalSources = goal => goal.flow?.plan?.contract?.decision?.sources;
const forGoal = (definition,goal,revision) => definition.goalId === goal.id &&
  definition.goalVersion === goal.version && definition.revision === revision;

// Filter reusable lesson text separately from in-goal evidence. Never project call arguments,
// delivery bodies, quoted source observations, or raw configuration into another goal.
function lesson(value) {
  const line = text(value,400);
  return /https?:\/\/|[\w.+-]+@[\w.-]+\.[\w.-]+|\b(?:bearer\s+|sk-|gh[pousr]_|github_pat_)\S+|(?:password|secret|token|api[_-]?key|密钥|密码|手机号|订单号)\s*[:=：]/iu.test(line)
    ? '' : line;
}

function sourceStamp(data,goal) {
  const baseIds = [...(goal.knowledge?.baseIds || [])].sort();
  const documents = array(data.knowledge?.documents)
    .filter(doc => baseIds.includes(doc.baseId) && doc.enabled)
    .map(doc => [doc.id,doc.revision]).sort((a,b)=>a[0].localeCompare(b[0]));
  return {baseIds, docSignature:hash(documents)};
}

function methodOperations(method,compiled) {
  const bindings=new Map(array(compiled?.operations).map(op=>[op.id,op]));
  return array(method.operations).slice(0,20).map(op => {
    const bound=bindings.get(op.id);
    const connectorRevision=bound?.connectorRevision ?? op.connectorRevision;
    return {
      capability:text(op.capability,120),
      objective:lesson(op.objective),
      requires:strings(op.requires), produces:strings(op.produces),
      ...(Number.isInteger(connectorRevision)?{connectorRevision}:{})
    };
  }).filter(op=>op.capability);
}

// Called inside the workspace transaction. A goal revision owns its method lineage;
// a learned step can never upgrade the old goal's outcome by overwriting its method.
export function rememberMethod(data,goal,method,revision = goal.flow?.exploration?.methodRevision,context = {}) {
  if (!goal?.id || !method || !Number.isSafeInteger(revision) || revision < 1) return null;
  const definitions = data.methodDefinitions ??= [];
  const existing = definitions.find(row=>forGoal(row,goal,revision));
  if (existing) return existing;
  const id = 'method-' + hash([goal.id,goal.version]).slice(0,24);
  const conditions = array(context.constraints || goal.flow?.plan?.deliberation?.constraints)
    .map(lesson).filter(Boolean).slice(0,12);
  const definition = {
    methodId:id, revision, parentRevision:definitions.findLast(row=>row.methodId===id)?.revision ?? null,
    goalId:goal.id, goalVersion:goal.version, title:lesson(method.name) || '开放目标分析方法',
    decision:lesson(context.decision || goal.flow?.plan?.contract?.brief || goal.text),
    conditions, criteria:array(method.criteria).slice(0,12).map(item=>({
      question:lesson(item.question), test:lesson(item.test)
    })).filter(item=>item.question||item.test),
    operations:methodOperations(method,goal.flow?.exploration?.compiled), sourceIds:strings(method.sourceIds),
    sourcePolicy:context.sourcePolicy || goalSources(goal) || 'available',
    scope:{store:storeId(goal),...sourceStamp(data,goal)}, createdAt:new Date().toISOString()
  };
  definitions.push(definition);
  if (definitions.length > maxDefinitions) {
    // Active sessions still need their current definition to receive completion events.
    const removable = definitions.findIndex(row => {
      const owner = data.goals?.find(other=>other.id===row.goalId);
      return !owner || owner.stage==='completed' || owner.version!==row.goalVersion ||
        owner.flow?.exploration?.methodRevision!==row.revision;
    });
    if (removable !== -1 && definitions[removable] !== definition) {
      const [removed] = definitions.splice(removable,1);
      data.methodOutcomes = array(data.methodOutcomes).filter(row =>
        row.methodId!==removed.methodId || row.revision!==removed.revision);
    }
  }
  return definition;
}

export function recordOutcome(data,goal,event) {
  if (!goal || !event || !statuses[event.kind]?.has(event.status) || !text(event.eventId,256)) return null;
  const revision = event.revision ?? goal.flow?.exploration?.methodRevision ?? goal.flow?.nodes?.find(n=>n.decisionBrief)?.decisionBrief.methodRevision;
  const definition = data.methodDefinitions?.find(row=>forGoal(row,goal,revision));
  if (!definition) return null;
  if (event.kind==='delivery' && event.status==='accepted' && goal.stage!=='completed') return null;
  const evidenceIds = strings(event.evidenceIds);
  if (event.kind==='effect' && event.status!=='inconclusive' && !evidenceIds.length) return null;
  const outcomes = data.methodOutcomes ??= [];
  const eventId = hash([definition.methodId,revision,event.kind,event.eventId]);
  const existing = outcomes.find(row=>row.id===eventId);
  if (existing) return existing;
  const outcome = {
    id:eventId, methodId:definition.methodId, revision, goalId:goal.id, goalVersion:goal.version,
    kind:event.kind,status:event.status,evidenceIds,reason:lesson(event.reason),
    calls:Number.isSafeInteger(event.calls) && event.calls>=0 ? event.calls : null,
    at:event.at || new Date().toISOString()
  };
  outcomes.push(outcome);
  if (outcomes.length>maxOutcomes) outcomes.splice(0,outcomes.length-maxOutcomes);
  return outcome;
}

function comparable(data,row,goal,policy) {
  if (row.goalId===goal.id || row.scope.store!==storeId(goal) ||
    policy==='workspace' && row.sourcePolicy!=='workspace') return false;
  const source = data.goals?.find(other=>other.id===row.goalId);
  if (!source || source.version!==row.goalVersion) return false;
  const enabledBases = array(data.knowledge?.bases).filter(base=>base.enabled).map(base=>base.id);
  const targetBases = goal.knowledge?.baseIds || [];
  if (row.scope.baseIds.some(id=>!targetBases.includes(id)||!enabledBases.includes(id))) return false;
  if (row.scope.docSignature!==sourceStamp(data,{knowledge:{baseIds:row.scope.baseIds}}).docSignature) return false;
  return true;
}

// An async suitability review may finish after a source or an authorized base was withdrawn.
export function currentMethodCase(data,item,goal,policy) {
  const row=array(data.methodDefinitions).find(definition=>definition.methodId===item.methodId &&
    definition.revision===item.revision && definition.goalId===item.sourceGoal);
  return !!row && comparable(data,row,goal,policy);
}

function historyRow(definition,outcomes) {
  const trials = outcomes.filter(event=>event.kind==='trial');
  const delivery = outcomes.findLast(event=>event.kind==='delivery')?.status;
  const effect = outcomes.findLast(event=>event.kind==='effect')?.status;
  const feedback = strings(trials.filter(trial=>trial.status!=='passed').map(trial=>trial.reason),3);
  const summary = [
    ...definition.conditions, ...definition.criteria.map(c=>[c.question,c.test].filter(Boolean).join(' · ')),
    ...definition.operations.map(op=>op.objective || op.capability), ...feedback.map(reason=>'曾遇到的问题：'+reason)
  ].filter(Boolean).join('\n').slice(0,2200);
  return {
    id:definition.methodId+'@'+definition.revision,methodId:definition.methodId,revision:definition.revision,
    sourceGoal:definition.goalId,checks:definition.criteria,title:definition.title,name:definition.title,conditions:definition.conditions,
    excerpt:summary,text:summary,
    outcomes:{trials:trials.length,passed:trials.filter(row=>row.status==='passed').length,
      failed:trials.filter(row=>row.status==='failed').length,delivery:delivery||null,effect:effect||null,
      knownCalls:trials.filter(row=>row.calls!==null).reduce((sum,row)=>sum+row.calls,0),feedback}
  };
}

export function findComparable(data,goal,{decision,sourcePolicy,limit=6,capabilities}={}) {
  const query=decision || goal.text || '';
  const available=array(capabilities);
  const rows = array(data.methodDefinitions).filter(row=>comparable(data,row,goal,sourcePolicy || goalSources(goal)))
    .filter(row=>row.operations.every(op=>!op.connectorRevision || available.some(cap=>
      cap.id===op.capability && cap.revision===op.connectorRevision && !cap.blockers?.length)))
    .map(row=>{
      const events=array(data.methodOutcomes).filter(event=>event.methodId===row.methodId&&event.revision===row.revision);
      if (!events.length) return null;
      const history=historyRow(row,events);
      return {...history,text:[row.decision,history.text].join('\n')};
    }).filter(Boolean);
  // Break ties in favour of validated deliveries. Negative trials are useful counterexamples
  // and remain discoverable when they closely match the new decision.
  const ranked=bm25(query,rows).sort((a,b)=>b.score-a.score ||
    Number(b.outcomes.delivery==='accepted')-Number(a.outcomes.delivery==='accepted') ||
    b.revision-a.revision);
  return ranked.slice(0,Math.max(0,Math.min(12,limit)));
}
