import {createHash} from 'node:crypto';

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  }
  return value;
}

export function probeKey(node, observations = []) {
  const dependencies = new Set(node.dependsOn || []);
  const inputs = observations.filter(row => dependencies.has(row.nodeId)).map(row => [row.id, row.revision]).sort();
  return createHash('sha256').update(JSON.stringify(stable([
    node.capability, node.query || '', node.toolInput || {}, node.inputBindings || {},
    node.connectorRevision ?? null, inputs
  ]))).digest('hex');
}

export function choosePilot(session, readyNodes = [], compiled = session.compiled) {
  if (session.trials.length >= session.limits.maxTrials || session.trialCalls >= session.limits.maxTrials) return null;
  const observations = session.observations || [];
  const currentTrials = session.trials.filter(trial => !trial.invalidated);
  const prior = new Set(currentTrials.map(trial => trial.probeKey).filter(Boolean));
  const closed = new Set(currentTrials.flatMap(trial => trial.feedback?.closedOperationIds || []));
  const unresolved = new Set(currentTrials.filter(trial => trial.feedback?.kind === 'incompatible_data')
    .flatMap(trial => trial.feedback.criterionIds || []));
  const usedCriteria = new Set(currentTrials.flatMap(trial => trial.satisfies || []));
  const criteria = compiled?.criteria || [];
  const candidates = [];
  for (const [order, node] of readyNodes.entries()) {
    if (node.role === 'delivery' || node.capability === 'result.compile' || closed.has(node.id)) continue;
    const key = probeKey(node, observations);
    if (prior.has(key)) {
      // A recoverable transport fault gets one further attempt on a later pump.
      // Changed inputs have their own key and can already run independently.
      const attempts = currentTrials.filter(trial => trial.probeKey === key);
      if (attempts.length !== 1 || attempts[0].feedback?.kind !== 'transient') continue;
    }
    const covered = criteria.filter(item => node.satisfies?.includes(item.id));
    const hard = covered.filter(item => item.source === 'user' || unresolved.has(item.id)).length;
    const distinguishes = new Set(covered.flatMap(item => item.rule?.refuteOperationIds || [])).size;
    const novel = covered.filter(item => !usedCriteria.has(item.id)).length;
    candidates.push({node, hard, distinguishes, novel, cost: node.cost ?? 1, order});
  }
  candidates.sort((a, b) => b.hard - a.hard || b.distinguishes - a.distinguishes ||
    b.novel - a.novel || a.cost - b.cost || a.order - b.order);
  return candidates[0]?.node || null;
}

export function nextCommand(session, readyNodes = [], compiled = session.compiled) {
  if (session.pendingCommand) return null;
  const phaseActions = {
    retrieving: 'retrieve', composing: 'compose', reviewing: 'review', revising: 'revise',
    executing: 'execute', delivering: 'deliver'
  };
  if (session.phase === 'piloting') {
    const node = choosePilot(session, readyNodes, compiled);
    return node ? {kind: 'probe', nodeId: node.id, expectedRevision: session.revision, readOnly: true} : null;
  }
  const kind = phaseActions[session.phase];
  return kind ? {kind, expectedRevision: session.revision, readOnly: kind !== 'execute'} : null;
}
