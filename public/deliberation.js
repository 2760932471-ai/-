// These selectors are shared by the browser and server. A review belongs to
// one executed observation. Re-running its producer invalidates the decision.
export function currentDecisionReview(goal){
 const review=goal.flow?.decisionReview;
 if(!review || review.version!==goal.version || !['proceed','clarify','fallback'].includes(review.status))return null;
 const basis=goal.flow.nodes.find(node=>node.id===review.basisNodeId);
 if(basis?.status!=='succeeded' || basis.runId!==review.basisRunId)return null;
 if(review.evidenceIds?.some(id=>!basis.artifactIds?.includes(id) || !goal.artifacts?.some(file=>
  file.id===id && file.runId===basis.runId && file.version===goal.version && file.status!=='superseded')))return null;
 return review;
}

export function selectedPlanAction(goal,node){
 const decision=goal.flow?.plan?.deliberation;
 if(decision?.mode!=='open'||decision.adaptive!==true||!node)return null;
 const actions=decision.actions.filter(action=>action.nodeId===node.id && action.capability===node.capability);
 const review=currentDecisionReview(goal);
 if(review?.status==='clarify')return null;
 if(review?.directionId){
  const match=actions.find(action=>action.directionIds?.includes(review.directionId));
  if(match)return match;
 }
 return actions[0] || null;
}
