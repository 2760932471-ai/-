import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createPlatform} from '../src/platform.js';
import {ensureArtifactReviews,reviewArtifact,requiredArtifacts,artifactAcceptanceSummary,registerArtifact,checkArtifactCompletion,assertArtifactsAccepted} from '../src/artifact-reviews.js';
import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';

const output=(id,body=id)=>({status:'succeeded',summary:id,missing:[],artifacts:[{title:id,body,evidence:'测试原始资料'}]});
async function setup(t,options={}){
 const dir=await mkdtemp('/tmp/artifact-review-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const p=await createPlatform(dir,{flowSkillCall:async(id,input)=>output(id,id+(input.revisionFeedback?.length?' 已按意见修改':'')),...options});
 const goal=await p.create({executionMode:'flow',text:'为水龙头制作标题和卖点',requestId:randomUUID()});
 for(let i=0;i<5&&p.goals().find(g=>g.id===goal.id).stage!=='review';i++)await p.pump();
 const get=()=>p.goals().find(g=>g.id===goal.id);
 const review=(file,decision='accept',extra={})=>p.action(goal.id,{kind:'artifact_review',expectedVersion:get().version,
  artifactId:file.id,artifactRevision:file.artifactRevision,decision,...extra});
 return {p,dir,goal,get,review};
}

test('required files are accepted independently; completing the goal cannot batch-accept them',async t=>{
 const {p,goal,get,review}=await setup(t);
 assert.equal(get().stage,'review');
 const files=requiredArtifacts(get());assert.equal(files.length,2);
 const supporting=get().artifacts.filter(file=>!file.requiredForAcceptance);assert(supporting.length);
 await assert.rejects(p.action(goal.id,{kind:'complete',expectedVersion:goal.version}),/逐份验收/);
 await review(files[0]);
 assert.equal(get().stage,'review');assert.equal(get().artifacts.find(file=>file.id===files[0].id).status,'accepted');
 assert.equal(get().artifacts.find(file=>file.id===files[1].id).status,'draft');
 assert.equal(get().artifactReviews.length,1);
 await review(files[1]);
 assert.equal(get().stage,'completed');assert.equal(get().deliveryReview.status,'completed');
 assert.equal(get().artifactReviews.length,2);
 assert(supporting.every(file=>get().artifacts.find(row=>row.id===file.id).status==='draft'));
});

test('revision feedback reruns only the producing branch and keeps unrelated accepted files',async t=>{
 const {p,get,review}=await setup(t);
 const files=requiredArtifacts(get()),keep=files.find(file=>file.title==='copy.titles'),change=files.find(file=>file.title==='copy.selling_points');
 await review(keep);
 const evidence=get().flow.nodes.find(node=>node.capability==='evidence.collect');
 await assert.rejects(review(change,'revise'),/修改/);
 await review(change,'revise',{reason:'补充适用场景，并删除未经核实的承诺'});
 const pending=get();
 assert.equal(pending.version,1);assert.equal(pending.stage,'draft');
 assert.equal(pending.artifacts.find(file=>file.id===keep.id).status,'accepted');
 assert.equal(pending.artifacts.find(file=>file.id===change.id).status,'superseded');
 assert.equal(pending.artifacts.find(file=>file.id===change.id).review.status,'revision_requested');
 assert.deepEqual(pending.flow.nodes.find(node=>node.id===evidence.id).artifactIds,evidence.artifactIds);
 assert.equal(pending.flow.nodes.find(node=>node.capability==='copy.titles').status,'succeeded');
 await assert.rejects(review(change),/过期|替代/);
 for(let i=0;i<4&&get().stage!=='review';i++)await p.pump();
 const revised=requiredArtifacts(get()).find(file=>file.deliveryKey===change.deliveryKey);
 assert(revised);assert.equal(revised.artifactRevision,2);assert.notEqual(revised.id,change.id);
 assert.match(revised.body,/已按意见修改/);
 await assert.rejects(review(revised,'accept',{artifactRevision:1}),/文件版本/);
 await review(revised);
 assert.equal(get().stage,'completed');assert.equal(get().artifactReviews.length,3);
});

test('a producer which ignores feedback is blocked instead of claiming a completed revision',async t=>{
 const {p,get,review}=await setup(t,{flowSkillCall:async id=>output(id)});
 const file=requiredArtifacts(get())[0];
 await review(file,'revise',{reason:'更正没有来源的商品参数'});await p.pump();
 const node=get().flow.nodes.find(node=>node.id===file.taskId);
 assert.equal(node.status,'needs_input');assert.match(node.error,/修改意见尚未落实/);
 assert.notEqual(get().stage,'review');assert.notEqual(get().stage,'completed');
});

test('parallel reviews cannot overwrite one another and stale goal/file revisions are rejected',async t=>{
 const {get,review}=await setup(t);const file=requiredArtifacts(get())[0];
 await assert.rejects(review(file,'accept',{expectedVersion:0}),/目标版本/);
 await assert.rejects(review(file,'accept',{artifactRevision:0}),/文件版本/);
 const results=await Promise.allSettled([review(file),review(file,'revise',{reason:'替换图片'})]);
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 assert.equal(get().artifactReviews.length,1);
});

test('final evidence failures preserve each acceptance and block whole-task success',async t=>{
 const {p,dir,goal,get}=await setup(t);
 const data=JSON.parse(await readFile(dir+'/platform.json','utf8'));
 const stored=data.goals.find(g=>g.id===goal.id),node=stored.flow.nodes.find(n=>n.capability==='copy.titles');
 node.recall={hits:[{id:'deleted-source',revision:1}],query:'missing'};
 await writeFile(dir+'/platform.json',JSON.stringify(data));
 const restored=await createPlatform(dir);
 await acceptRequiredArtifacts(restored,goal);
 const result=restored.goals().find(g=>g.id===goal.id);
 assert.equal(result.stage,'review');assert.equal(result.deliveryReview.status,'blocked');
 assert.match(result.deliveryReview.blockers.join(''),/不存在|更新|停用|知识/);
 assert(requiredArtifacts(result).every(file=>file.status==='accepted'));
 assert.equal(result.artifactReviews.length,2);
 assert.equal(get().stage,'review');
});

test('discussion attachments do not gate acceptance and historical completion is not reopened',()=>{
 const historical={version:1,stage:'completed',artifacts:[{id:'old',version:1,status:'accepted',body:'历史交付'}]};
 ensureArtifactReviews(historical);assert.equal(historical.stage,'completed');assert.equal(historical.artifacts[0].status,'accepted');
 assert.doesNotThrow(()=>assertArtifactsAccepted(historical));
 const goal={version:1,stage:'review',artifacts:[{id:'a',version:1,status:'draft',body:'交付',origin:'discussion_skill'}]};
 assert.equal(requiredArtifacts(goal).length,0);assert.equal(artifactAcceptanceSummary(goal).allAccepted,false);
 assert.throws(()=>assertArtifactsAccepted(goal),/没有/);
});

test('changing file contents invalidates only that acceptance and advances its revision',()=>{
 const goal={version:1,stage:'review',artifacts:[]};
 const file=registerArtifact(goal,{id:'file',taskId:'step',version:1,body:'第一稿',title:'报告',evidence:'来源'});
 reviewArtifact(goal,{expectedVersion:1,artifactId:file.id,artifactRevision:1,decision:'accept'});
 file.body='第二稿';ensureArtifactReviews(goal);
 assert.equal(file.artifactRevision,2);assert.equal(file.status,'draft');assert.equal(goal.artifactReviews.length,1);
 assert.throws(()=>reviewArtifact(goal,{expectedVersion:1,artifactId:file.id,artifactRevision:1,decision:'accept'}),/文件版本/);
 assert.equal(checkArtifactCompletion(goal,()=>assert.fail('must not check unaccepted files')),false);
});
