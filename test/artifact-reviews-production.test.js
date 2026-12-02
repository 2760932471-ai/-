import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createPlatform} from '../src/platform.js';
import {defaultEmployees} from '../src/workforce/employees.js';
import {skillSample} from '../src/workforce/skills.js';
import {requiredArtifacts} from '../src/artifact-reviews.js';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
async function setup(t,options={}){
 const dir=await mkdtemp('/tmp/review-production-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const p=await createPlatform(dir,options);return {p,dir};
}
async function pump(p,n=5){for(let i=0;i<n;i++){await p.pump();await p.images.pump();}}
const review=(p,g,file,decision='accept',reason)=>p.action(g.id,{kind:'artifact_review',expectedVersion:g.version,artifactId:file.id,artifactRevision:file.artifactRevision,decision,reason});

test('an image revision reuses the accepted sibling and the paid job is not duplicated after restart',async t=>{
 const calls=[];
 const {p,dir}=await setup(t,{imageReady:()=>true,imageCall:async(config,input)=>{calls.push(input);return {base64:png,width:1,height:1};}});
 await p.images.save({revision:0,provider:'gemini',endpoint:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-2.5-flash-image',secretEnv:'IMAGE_SECRET_TEST',enabled:true});
 const g=await p.create({requestId:randomUUID(),text:'为水龙头生成商品主图和商品详情页图片',kind:'analysis',teamSelection:'auto',permission:'draft'});
 const get=()=>p.goals().find(goal=>goal.id===g.id);
 await pump(p);assert.equal(get().stage,'review');assert.equal(calls.length,2);
 const files=requiredArtifacts(get()),main=files.find(file=>file.taskId==='image-main'),detail=files.find(file=>file.taskId==='image-detail');
 assert(main&&detail);await review(p,g,main);await review(p,g,detail,'revise','背景换成干净的白色，去掉右上角标签');
 assert.equal(get().artifacts.find(file=>file.id===main.id).status,'accepted');
 assert.equal(get().artifacts.find(file=>file.id===detail.id).status,'superseded');
 await pump(p);assert.equal(calls.length,3);assert.match(calls.at(-1).prompt,/去掉右上角标签/);
 const newer=requiredArtifacts(get()).find(file=>file.taskId==='image-detail');
 assert.equal(newer.artifactRevision,2);assert.notEqual(newer.imageJobId,detail.imageJobId);
 assert.equal(get().production.jobIds.length,2);assert(get().production.jobIds.includes(main.imageJobId));
 const restored=await createPlatform(dir,{imageReady:()=>true,imageCall:async()=>assert.fail('must reuse the generated job')});
 await pump(restored);assert.equal(restored.images.view().jobs.length,3);
 await assert.rejects(review(restored,g,detail),/过期|替代/);
 await review(restored,g,newer);
 const complete=restored.goals().find(goal=>goal.id===g.id);
 assert.equal(complete.stage,'completed');assert.equal(complete.artifactReviews.length,3);
});

test('an uncertain image revision stays blocked without another billable request',async t=>{
 let calls=0;
 const {p}=await setup(t,{imageReady:()=>true,imageCall:async()=>{
  if(++calls===2)throw Object.assign(new Error('供应商未确认结果'),{imageSafe:true,outcome:'unknown'});
  return {base64:png,width:1,height:1};
 }});
 await p.images.save({revision:0,provider:'gemini',endpoint:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-2.5-flash-image',secretEnv:'IMAGE_SECRET_TEST',enabled:true});
 const g=await p.create({requestId:randomUUID(),text:'为水龙头生成商品主图',kind:'analysis',teamSelection:'auto',permission:'draft'});
 await pump(p);const file=requiredArtifacts(p.goals().find(goal=>goal.id===g.id))[0];
 await review(p,g,file,'revise','调整产品角度');await pump(p,8);
 const blocked=p.goals().find(goal=>goal.id===g.id);
 assert.equal(calls,2);assert.equal(blocked.stage,'draft');assert.equal(blocked.production.phase,'blocked');
 assert.match(blocked.production.blocked,/未确认/);
 assert.equal(blocked.artifactReviews.length,1);
});

test('team rework starts at the responsible employee and preserves earlier accepted work',async t=>{
 const {p}=await setup(t);
 let g=await p.create({requestId:randomUUID(),text:'为角阀准备资料、内容与经营测算',kind:'listing',permission:'draft',employeeIds:defaultEmployees().slice(0,4).map(employee=>employee.id)});
 g=await p.action(g.id,{kind:'facts',expectedVersion:g.version,confirmed:true,facts:skillSample('product.validate').facts});
 await p.action(g.id,{kind:'plan',expectedVersion:g.version});await pump(p);
 const initial=p.goals().find(goal=>goal.id===g.id);assert.equal(initial.stage,'review');
 const first=requiredArtifacts(initial).find(file=>file.agent===initial.members[0]);
 const last=requiredArtifacts(initial).find(file=>file.agent===initial.members.at(-1));
 await review(p,g,first);await review(p,g,last,'revise','请补充各项结论的使用条件');
 const pending=p.goals().find(goal=>goal.id===g.id);
 assert.equal(pending.version,g.version);assert.equal(pending.runtime.completed.length,initial.members.length-1);
 assert.equal(pending.artifacts.find(file=>file.id===first.id).status,'accepted');
 assert.equal(pending.artifacts.find(file=>file.id===last.id).status,'superseded');
 const newRun=p.run(pending.runtime.runId);
 assert.equal(newRun.agentId,last.agent);assert.match(newRun.input.revisionFeedback[0].reason,/使用条件/);
 await pump(p,2);
 const result=p.goals().find(goal=>goal.id===g.id);
 assert.equal(result.runtime.status,'needs_input');assert.match(result.runtime.error,/修改意见尚未落实/);
});
