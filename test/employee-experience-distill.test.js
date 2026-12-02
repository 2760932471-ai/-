import test from 'node:test';
import assert from 'node:assert/strict';
import {createExperienceDistiller} from '../src/workforce/experience-distill.js';
import {queueAcceptedEmployeeLearning,interruptEmployeeLearning} from '../src/workforce/experience-queue.js';

function workload(t,respond){
 const key='MODEL_SECRET_DISTILL_UNIT';
 const prev=process.env[key]; process.env[key]='test-only';
 t.after(()=>{if(prev===undefined)delete process.env[key];else process.env[key]=prev;});
 const data={employees:[{id:'van',revision:3,name:'客服',modelId:'model'}],models:[{
  id:'model',revision:1,lastTest:{status:'succeeded',revision:1},secretEnv:key
 }],runs:[],goals:[
  {id:'A',mode:'team',members:['van'],version:1,text:'淘宝售后诉求',messages:[
   {id:'m0',role:'agent',employeeId:'van',status:'succeeded',text:'请问如何处理补发？'},
   {id:'m1',role:'human',text:'与买家先确认破损位置，再选择补发部件。客户手机号是13911111111。'},
   {id:'m2',role:'agent',employeeId:'someone-else',status:'succeeded',text:'其他员工资料'},
   {id:'m3',role:'human',replyTo:'m2',text:'不要影响其他员工'}
  ],artifacts:[],stage:'draft'},
  {id:'B',mode:'team',members:['van'],version:2,text:'客服',stage:'draft',messages:[
   {id:'m4',role:'agent',employeeId:'van',status:'succeeded',goalVersion:1,text:'过期回复'},
   {id:'m5',role:'human',replyTo:'m4',goalVersion:2,text:'过期反馈'}
  ],artifacts:[]}
 ]};
 const messages=[];
 const {distill,pump}=createExperienceDistiller({getData:()=>data,transaction:async fn=>fn(data),modelCall:async (_,conversation,tools)=>{
  assert.deepEqual(tools,[]);
  const payload=JSON.parse(conversation[1].content);
  messages.push(payload);
  return {message:{content:JSON.stringify(await respond(payload,data))}};
 }});
 return {data,distill,pump,messages};
}

test('employee history distills grounded conditional practices once and leaves them pending review',async t=>{
 const lesson={text:'遇到买家申请破损补发时，先确认损坏部件。',basis:[{id:'m1',quote:'先确认破损位置'}]};
 const {data,distill,messages}=workload(t,()=>({lessons:[lesson]}));
 const [first,retry]=await Promise.all([distill('van'),distill('van')]);
 assert.deepEqual(first,retry);
 assert.equal(first.created,1);
 assert.deepEqual(messages[0].materials.map(s=>s.id),['m1']);
 assert.doesNotMatch(JSON.stringify(messages),/13911111111|其他员工资料|过期反馈/);
 assert.equal(data.employeeExperiences[0].status,'candidate');
 assert.equal(data.employeeExperiences[0].channel,'taobao');
 assert.equal(data.employeeExperiences[0].evidence[0].quote,'先确认破损位置');
 assert.equal((await distill('van')).sources,0);
 assert.equal(messages.length,1);
});

test('invented evidence and changes to the source during distillation do not save drafts or mark work reviewed',async t=>{
 let mode='invented';
 const {data,distill}=workload(t,(_,d)=>{
  if(mode==='changed')d.goals[0].chatContext={excludedIds:['m1']};
  return {lessons:[{text:'补发时先确认具体部件',basis:[{id:'m1',quote:mode==='changed'?'先确认破损位置':'用户并未说这句话'}]}]};
 });
 await assert.rejects(distill('van'),/来源核验/);
 assert.equal(data.experienceReviews,undefined);
 mode='changed';
 await assert.rejects(distill('van'),/来源已变化/);
 assert.equal(data.employeeExperiences,undefined);
 assert.equal(data.experienceReviews,undefined);
});

test('acceptance schedules a bounded review of the actual employee work, including recovery after restart',async t=>{
 const {data,distill,pump,messages}=workload(t,()=>({lessons:[{text:'补发前先确认破损位置，再确定需补发的部件。',basis:[{id:'m1',quote:'先确认破损位置'}]}]}));
 const g=data.goals[0],person=data.employees[0];
 person.enabled=true;
 const run={id:'run-A',status:'succeeded',goalId:g.id,goalVersion:g.version,config:{employee:person}};
 data.runs.push(run);
 g.artifacts.push({id:'file-A',status:'draft',body:'请先核对破损处。',runId:run.id,version:1});
 queueAcceptedEmployeeLearning(data,g);
 assert.equal(data.employeeLearningJobs,undefined);
 g.stage='completed';
 g.artifacts[0].status='accepted';
 queueAcceptedEmployeeLearning(data,g);
 queueAcceptedEmployeeLearning(data,g);
 const [job]=data.employeeLearningJobs;
 assert.deepEqual(job.goalIds,['A']);
 job.status='running';
 interruptEmployeeLearning(data);
 await pump();
 assert.equal(job.status,'failed');
 assert.equal(messages.length,0);
 await distill(person.id);
 assert.equal(job.status,'done');
 assert.equal(data.employeeExperiences[0].status,'candidate');
 g.artifacts.push({...g.artifacts[0],id:'file-next'});
 queueAcceptedEmployeeLearning(data,g);
 await pump();
 // This model repeated an old quote without a new source. A failed review retains the previous findings.
 assert.equal(job.status,'failed');
 assert.equal(data.employeeExperiences.length,1);
});
