import {randomUUID} from 'node:crypto';

function limit(value, fallback) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

export function createExploration(goalVersion, {maxCalls, maxTrials, maxRevisions} = {}) {
  return {
    version: 2, goalVersion, revision: 1, phase: 'retrieving',
    methodRevision: 0, planRevision: 0, revisions: [], trials: [], observations: [],
    pendingCommand: null, usedCalls: 0, reservedCalls: 0, trialCalls: 0,
    limits: {maxCalls: limit(maxCalls, 24), maxTrials: limit(maxTrials, 6), maxRevisions: limit(maxRevisions, 2)}
  };
}

const phases = {
  retrieve: 'retrieving', compose: 'composing', probe: 'piloting', review: 'reviewing',
  revise: 'revising', deliver: 'delivering', execute: 'executing'
};

function owns(session, command) {
  return Boolean(command && session?.pendingCommand?.id === command.id &&
    session.goalVersion === command.goalVersion && session.revision === command.revision);
}

// Invoke only inside the workspace transaction. The clone returned to the worker
// never owns the state by itself; completion must compare the persisted token.
export function claimCommand(session, next) {
  if (!next || session.pendingCommand || phases[next.kind] !== session.phase ||
      (next.expectedRevision !== undefined && next.expectedRevision !== session.revision)) return null;
  const cost = next.cost ?? 0;
  if (!Number.isSafeInteger(cost) || cost < 0 || session.usedCalls + session.reservedCalls + cost > session.limits.maxCalls) return null;
  session.revision++;
  const command = {
    id: randomUUID(), goalVersion: session.goalVersion, revision: session.revision,
    kind: next.kind, readOnly: next.readOnly === true, cost,
    ...(next.nodeId ? {nodeId: next.nodeId} : {})
  };
  session.reservedCalls += cost;
  session.pendingCommand = command;
  return command;
}

// Call immediately before dispatch. An attempted call is charged even when its
// answer is lost. Unused reservations are released on completion or recovery.
export function reserveCall(session, command, {trial = false} = {}) {
  if (!owns(session, command)) return false;
  if (trial && session.trialCalls >= session.limits.maxTrials) return false;
  const pending = session.pendingCommand;
  if (pending.cost > 0) {
    pending.cost--;
    session.reservedCalls--;
  } else if (session.usedCalls + session.reservedCalls >= session.limits.maxCalls) return false;
  session.usedCalls++;
  if (trial) session.trialCalls++;
  return true;
}

export function commitCommand(session, command, nextPhase) {
  if (!owns(session, command)) return false;
  session.reservedCalls -= session.pendingCommand.cost;
  session.pendingCommand = null;
  session.phase = nextPhase;
  session.revision++;
  return true;
}

export function recoverCommand(session) {
  const command = session.pendingCommand;
  if (!command) return {action: 'none'};
  const readOnly = command.readOnly;
  commitCommand(session, command, readOnly ? session.phase : 'recovery');
  return {action: readOnly ? 'resume' : 'reconcile', command};
}

export function applyRevision(session, revision) {
  if (!revision || !Array.isArray(revision.invalidatedNodeIds) || session.pendingCommand ||
      session.revisions.length >= session.limits.maxRevisions || revision.baseRevision !== session.methodRevision ||
      session.revisions.some(entry => entry.feedbackId === revision.feedbackId)) return false;
  const changed = revision.invalidatedNodeIds;
  const discarded = session.observations.filter(obs => changed.includes(obs.nodeId));
  session.revisions.push({
    feedbackId: revision.feedbackId, evidenceIds: revision.evidenceIds, reason: revision.reason,
    from: session.methodRevision, to: session.methodRevision + 1,
    priorMethod: session.method, changedNodeIds: revision.changedNodeIds,
    invalidatedNodeIds: changed, discardedObservationIds: discarded.map(obs => obs.id)
  });
  session.observations = session.observations.filter(obs => !changed.includes(obs.nodeId));
  for (const trial of session.trials) {
    if (changed.includes(trial.nodeId) && !trial.invalidated) trial.invalidated = true;
  }
  session.method = revision.method;
  session.compiled = revision.compiled;
  session.methodRevision++;
  session.planRevision++;
  session.revision++;
  session.phase = 'piloting';
  return true;
}
