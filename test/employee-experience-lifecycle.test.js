import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkspaceManager} from '../src/workspaces.js';

const customer='客户问：“收到的包裹破损了，该怎么办？”';
const employee='employee-service';
const instruction='以后遇到包裹破损，先核对物流单号，再核对订单编号。';
const logisticsFirst=/建议收集：\n- 物流单号和轨迹/;
const orderFirst=/建议收集：\n- 订单编号/;
const lookup={baseIds:['kb-default'],query:'包裹破损 物流单号'};
const operator={role:'operator',id:'operator-1',name:'售后运营'};

async function waitFor(platform,id,predicate){
 for(let i=0;i<12;i++){
  const current=platform.goals().find(goal=>goal.id===id);
  if(predicate(current))return current;
  await platform.pump();
 }
 assert.fail('任务未进入预期状态');
}

async function handleCustomer(platform,id=employee){
 const goal=await platform.create({text:customer,assignedEmployeeId:id,requestId:randomUUID()});
 const reviewed=await waitFor(platform,goal.id,current=>current.stage==='review');
 const file=reviewed.artifacts.find(file=>file.agent===id&&file.title==='售后分诊单');
 assert.ok(file,'交付物必须由受托员工实际生成');
 return {goal:reviewed,file};
}

async function giveFeedback(platform,goal,text){
 const send=(content,replyTo)=>platform.action(goal.id,{kind:'message',text:content,intent:'discuss',target:employee,replyTo});
 const message=await send(customer);
 const question=message.messages.findLast(m=>m.role==='human'&&m.text===customer&&m.targets?.includes(employee));
 assert.ok(question);
 const answered=await waitFor(platform,goal.id,g=>g.messages.some(m=>m.employeeId===employee&&m.replyTo===question.id&&m.status==='succeeded'));
 const reply=answered.messages.find(m=>m.employeeId===employee&&m.replyTo===question.id);
 const corrected=await send(text,reply.id);
 const ownerMessage=corrected.messages.findLast(m=>m.text===text&&m.role==='human');
 return {ownerMessage,reply};
}

test('a verified conversation changes the next employee delivery and its published knowledge can be retired after restart',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'experience-lifecycle-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const spaces=await createWorkspaceManager(dir);
 const platform=await spaces.get();
 const other=await spaces.get((await spaces.save(null,{name:'另一个售后团队'})).id);
 const base=platform.workforce.view().employees.find(e=>e.id===employee);
 const peer=await platform.workforce.saveEmployee(null,{...base,name:'同岗位的另一位客服'});

 const original=await handleCustomer(platform);
 assert.match(original.file.body,orderFirst);
 const {ownerMessage,reply}=await giveFeedback(platform,original.goal,instruction);
 const learned=(await platform.experiences.list(employee)).items.find(row=>row.text.includes('先核对物流单号'));
 assert.equal(learned?.status,'candidate','员工建议应进入运营审核队列');
 assert.ok(learned.evidence.some(e=>e.goalId===original.goal.id&&e.messageId===ownerMessage.id&&e.replyTo===reply.id));
 assert.equal((await platform.experiences.list(peer.id)).items.length,0);
 assert.equal((await other.experiences.list(employee)).items.length,0);
 await acceptRequiredArtifacts(platform,original.goal);await platform.action(original.goal.id,{kind:'complete',expectedVersion:original.goal.version});
 assert.match((await handleCustomer(platform)).file.body,orderFirst);
 await platform.experiences.decide(learned.id,{revision:learned.revision,decision:'accept'},operator);

 const trained=await handleCustomer(platform);
 assert.match(trained.file.body,logisticsFirst);
 assert.match(trained.file.body,/未承诺退款/);
 assert.ok(trained.file.employeeExperienceIds?.includes(learned.id));
 await acceptRequiredArtifacts(platform,trained.goal);await platform.action(trained.goal.id,{kind:'complete',expectedVersion:trained.goal.version});
 const current=(await platform.experiences.list(employee)).items.find(row=>row.id===learned.id);
 assert.ok(current.evidence.some(e=>e.kind==='accepted'&&e.goalId===trained.goal.id&&e.artifactId===trained.file.id));
 assert.match((await handleCustomer(platform,peer.id)).file.body,orderFirst);
 assert.match((await handleCustomer(other)).file.body,orderFirst);

 const publication=await platform.experiences.publishReviewed(learned.id,{revision:current.revision,baseId:'kb-default'},operator);
 const publishedId=publication.knowledgeDocumentId;
 assert.ok(publishedId);
 assert.ok((await platform.knowledge.search(lookup)).hits.some(hit=>hit.documentId===publishedId));
 assert.equal((await other.knowledge.search(lookup)).hits.length,0);
 const restored=await (await createWorkspaceManager(dir)).get();
 const entry=(await restored.experiences.list(employee)).items.find(row=>row.id===learned.id);
 assert.equal(entry.knowledgeDocumentId,publishedId);
 await restored.experiences.decide(entry.id,{revision:entry.revision,decision:'retire'},operator);
 assert.ok(!(await restored.knowledge.search(lookup)).hits.some(hit=>hit.documentId===publishedId));
 const afterRetirement=await handleCustomer(restored);
 assert.match(afterRetirement.file.body,orderFirst);
 assert.ok(!afterRetirement.file.employeeExperienceIds?.includes(learned.id));
});

test('an employee stops prioritizing a learned action after the owner explicitly reverses it in the same situation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'experience-correction-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const platform=await (await createWorkspaceManager(dir)).get();
 const original=await handleCustomer(platform);
 await giveFeedback(platform,original.goal,instruction);
 const suggestion=(await platform.experiences.list(employee)).items.find(item=>item.status==='candidate');
 await platform.experiences.decide(suggestion.id,{revision:suggestion.revision,decision:'accept'},operator);
 const trained=await handleCustomer(platform);
 assert.match(trained.file.body,logisticsFirst);
 const previous=(await platform.experiences.list(employee)).items.find(item=>item.status==='active');
 const publication=await platform.experiences.publishReviewed(previous.id,{baseId:'kb-default',revision:previous.revision},operator);
 await giveFeedback(platform,trained.goal,'以后遇到包裹破损，不要再先核对物流单号。');
 const withdrawal=(await platform.experiences.list(employee)).items.find(item=>item.status==='candidate');
 assert.ok(withdrawal.supersedesIds.includes(previous.id));
 assert.match((await handleCustomer(platform)).file.body,logisticsFirst);
 await platform.experiences.decide(withdrawal.id,{revision:withdrawal.revision,decision:'accept'},operator);
 const adjusted=await handleCustomer(platform);
 assert.match(adjusted.file.body,orderFirst);
 assert.match(adjusted.file.body,/物流单号和轨迹/,'只取消优先级，物流取证仍有必要');
 assert.ok(!(await platform.knowledge.search(lookup)).hits.some(hit=>hit.documentId===publication.knowledgeDocumentId));
});

test('eligible customer tasks join a trial before work starts, controls stay unmodified, and partial outcomes remain inconclusive',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'experience-controlled-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const platform=await (await createWorkspaceManager(dir)).get();
 const ops={role:'operator',id:'ops-1',name:'运营'};
 const seed=await handleCustomer(platform);
 await giveFeedback(platform,seed.goal,instruction);
 const [candidate]=platform.experiences.queue(ops).items;
 const rule=await platform.experiences.decide(candidate.id,{revision:candidate.revision,decision:'accept'},ops);
 let trial=await platform.strategyAnalytics.start(rule.id,{revision:rule.revision,metricName:'本次会话是否一次解决问题',windowDays:0,targetPerArm:20},ops);
 const arms=new Set();
 for(let i=0;i<21&&arms.size<2;i++){
  const {goal,file}=await handleCustomer(platform);
  trial=platform.strategyAnalytics.stats(rule.id,ops).currentTrial;
  const row=trial.assignments.find(a=>a.goalId===goal.id);
  assert.ok(row);
  assert.match(file.body,row.arm==='treatment'?logisticsFirst:orderFirst);
  assert.equal(row.delivery,row.arm==='treatment'?'applied':'eligible');
  arms.add(row.arm);
 }
 assert.equal(arms.size,2);
 const first=trial.assignments[0];
 trial=await platform.strategyAnalytics.outcome(rule.id,{trialId:trial.id,revision:trial.revision,
  goalId:first.goalId,goalVersion:first.goalVersion,success:true,source:'模拟回访单 01'},ops);
 assert.equal(trial.groups[first.arm].successes,1);
 const closed=await platform.strategyAnalytics.close(rule.id,{trialId:trial.id,revision:trial.revision},ops);
 assert.equal(closed.effect.conclusive,false);
 const restored=await (await createWorkspaceManager(dir)).get();
 const report=restored.strategyAnalytics.stats(rule.id,ops);
 assert.equal(report.currentTrial,null);
 assert.equal(report.trials[0].groups[first.arm].observed,1);
});
