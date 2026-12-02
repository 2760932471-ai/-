import {requiredArtifacts} from '../../src/artifact-reviews.js';

export async function acceptRequiredArtifacts(platform,goal){
 const current=()=>platform.goals().find(row=>row.id===goal.id);
 for(const file of requiredArtifacts(current())){
  if(file.status==='accepted')continue;
  const latest=current();
  await platform.action(goal.id,{kind:'artifact_review',expectedVersion:latest.version,
   artifactId:file.id,artifactRevision:file.artifactRevision,decision:'accept'});
 }
 return current();
}
