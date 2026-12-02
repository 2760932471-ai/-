import test from 'node:test';
import assert from 'node:assert/strict';
import {createExperienceAnalytics} from '../src/workforce/experience-analytics.js';

const actor={role:'operator',id:'owner-3',name:'运营负责人'};
const item={id:'strategy',employeeId:'staff',text:'到店后先核对售后凭证',revision:4,status:'active',review:{decision:'accept'}};
function setup(){
 const d={employees:[{id:'staff',enabled:true,revision:2}],goals:[],runs:[],employeeExperiences:[structuredClone(item)]};
 const a=createExperienceAnalytics({getData:()=>d,transaction:async work=>work(d)});
 return {d,a};
}
const start=(a,more={})=>a.start(item.id,{revision:4,metricName:'复访客户在观察期内确认问题已解决',...more},actor);
function assign(d,trial,goalId,arm,success){
 const assignedAt=new Date(Date.now()-8*86400000).toISOString();
 const row={goalId,goalVersion:1,arm,assignedAt,delivery:arm==='treatment'?'applied':'eligible'};
 if(success!==undefined)row.outcome={success,observedAt:assignedAt,source:'回访台账'};
 d.goals.push({id:goalId,version:1,text:'客户回访',artifacts:[],messages:[]});
 d.employeeStrategyTrials.find(t=>t.id===trial.id).assignments.push(row);
}

test('operational statistics count current delivered work separately from material supplied to models',()=>{
 const {a,d}=setup();
 const run=(id,goalId,extras={})=>({id,goalId,goalVersion:1,agentId:'staff',purpose:'draft',status:'succeeded',...extras});
 const trace=[{phase:'experience',status:'supplied',employeeExperienceIds:[item.id]}];
 const file=(runId,status)=>({id:'doc-'+runId,runId,version:1,status,employeeExperienceIds:[item.id]});
 d.runs.push(run('r1','one',{trace}),run('r2','one',{trace}),run('r3','two'),run('r4','two',{status:'failed',trace}),
  run('r5','stale',{trace}),run('r6','wrong',{agentId:'peer',trace}),run('r7','old-file'));
 d.goals.push({id:'one',version:1,stage:'review',artifacts:[]},
  {id:'two',version:1,stage:'completed',artifacts:[file('r3','accepted'),file('r4','accepted')]},
  {id:'stale',version:2,artifacts:[file('r5','draft')]},{id:'wrong',version:1,artifacts:[file('r6','draft')]},
  {id:'old-file',version:1,artifacts:[file('r7','superseded')]});
 assert.throws(()=>a.stats(item.id,{role:'member'}),/运营/);
 assert.deepEqual(a.stats(item.id,actor).usage,{supplied:1,applied:1,accepted:1});
});

test('trial start freezes an approved strategy and metric; shared knowledge and overlapping assignments cannot be tested',async()=>{
 const {a,d}=setup();
 await assert.rejects(start(a,{revision:0}),/更新/);
 await assert.rejects(start(a,{metricName:' '}),/成功标准/);
 await assert.rejects(start(a,{targetPerArm:2}),/样本/);
 await assert.rejects(start(a,{windowDays:0.5}),/观察期/);
 const target=d.employeeExperiences[0];
 target.status='candidate';await assert.rejects(start(a),/采纳/);target.status='active';
 target.publishedAt='2025-01-01';await assert.rejects(start(a),/知识库/);delete target.publishedAt;
 const trial=await start(a,{targetPerArm:30,windowDays:3});
 assert.equal(trial.windowDays,3);assert.equal(trial.targetPerArm,30);assert.equal(trial.strategyRevision,4);
 assert.equal(trial.startedBy.id,actor.id);assert.deepEqual(trial.groups.control,{assigned:0,exposed:0,applied:0,observed:0,successes:0,failures:0,missing:0,rate:null});
 d.employeeExperiences.push({...item,id:'overlap',capability:'service.triage',channel:'taobao'});
 await assert.rejects(a.start('overlap',{revision:4,metricName:'复购'},actor),/实验在运行/);
 assert.equal(a.stats(item.id,actor).currentTrial.id,trial.id);
});

test('outcomes retain source, observation window and amendment history; missing outcomes never become failures',async()=>{
 const {a,d}=setup(),trial=await start(a,{metricMode:'event'});
 assign(d,trial,'g-a','treatment');assign(d,trial,'g-b','control');
 const witness={trialId:trial.id,revision:trial.revision,goalId:'g-a',goalVersion:1,success:true,source:'工单日报 第3行'};
 await assert.rejects(a.outcome(item.id,{...witness,goalVersion:9},actor),/版本/);
 await assert.rejects(a.outcome(item.id,{...witness,source:'  '},actor),/来源/);
 await assert.rejects(a.outcome(item.id,witness,actor),/观察期/);
 let updated=await a.outcome(item.id,{...witness,observedAt:new Date(Date.now()-2*86400000).toISOString()},actor);
 assert.equal(updated.groups.treatment.successes,1);
 assert.equal(updated.groups.control.missing,1);assert.equal(updated.groups.control.failures,0);
 assert.equal(updated.effect.interval,null);
 assert.equal(updated.assignments[0].outcome.operator.id,actor.id);
 await assert.rejects(a.outcome(item.id,witness,actor),/更新/);
 updated=await a.outcome(item.id,{...witness,revision:updated.revision,success:false,source:'台账更正 第4行'},actor);
 assert.equal(updated.assignments[0].outcomeHistory[0].source,witness.source);
 updated=await a.close(item.id,{trialId:trial.id,revision:updated.revision},actor);
 updated=await a.outcome(item.id,{...witness,revision:updated.revision,goalId:'g-b',success:false},actor);
 assert.equal(updated.groups.control.observed,1);assert.equal(updated.effect.conclusive,false);
 d.goals[0].version++;
 const changed=a.stats(item.id,actor).trials[0];
 assert.equal(changed.groups.treatment.observed,0);assert.ok(changed.assignments[0].stale);
});

test('absence of a repeat consultation cannot count as success before the full observation window',async()=>{
 const {a,d}=setup(),trial=await start(a,{metricName:'48 小时无二次咨询',windowDays:2});
 assign(d,trial,'previous','treatment');
 const assigned=d.employeeStrategyTrials[0].assignments[0];
 const input={trialId:trial.id,revision:1,goalId:'previous',goalVersion:1,source:'48 小时工单巡检记录',success:true};
 assert.equal(trial.metricMode,'window_end');
 for(const success of [true,false]){
  await assert.rejects(a.outcome(item.id,{...input,success,observedAt:assigned.assignedAt},actor),/观察期/);
 }
 const mature=await a.outcome(item.id,input,actor);
 assert.equal(mature.groups.treatment.successes,1);
});

test('a delivery experiment derives acceptance from versioned audit events and never accepts a manual override',async()=>{
 const {a,d}=setup(),options={metricSource:'goal_acceptance',windowDays:2};
 await assert.rejects(start(a,{...options,windowDays:0}),/至少为 1 天/);
 const trial=await a.start(item.id,{revision:4,...options},actor);
 assert.equal(trial.metricName,'任务在观察期内获人工验收');
 assert.equal(trial.metricMode,'event');
 for(const [id,arm] of [['within','treatment'],['late','control'],['unresolved','control'],['pending','treatment'],['legacy','treatment'],['revised','control']])assign(d,trial,id,arm);
 const iso=daysAgo=>new Date(Date.now()-daysAgo*86400000).toISOString();
 const goals=Object.fromEntries(d.goals.map(g=>[g.id,g]));
 goals.within.stage='completed';goals.within.audit=[{action:'complete',id:'capture',version:1,at:iso(7)}];
 goals.late.stage='completed';goals.late.audit=[{action:'complete',id:'past-window',version:1,at:iso(3)}];
 goals.legacy.stage='completed';goals.legacy.messages=[{text:'负责人已验收',at:iso(7)}];
 goals.revised.version=2;goals.revised.audit=[{action:'complete',id:'previous',version:1,at:iso(7)}];
 d.employeeStrategyTrials[0].assignments.find(x=>x.goalId==='pending').assignedAt=iso(.5);
 const outcome={trialId:trial.id,revision:trial.revision,goalId:'pending',goalVersion:1,success:true,source:'线下确认'};
 await assert.rejects(a.outcome(item.id,outcome,actor),/系统.*验收记录/);
 const current=a.stats(item.id,actor).currentTrial;
 const rows=Object.fromEntries(current.assignments.map(row=>[row.goalId,row]));
 assert.equal(rows.within.outcome.auditId,'capture');assert.equal(rows.within.outcome.success,true);
 assert.equal(rows.late.outcome.success,false);assert.equal(rows.unresolved.outcome.success,false);
 assert.ok(rows.within.outcome.automatic);assert.equal(rows.pending.outcome,null);
 assert.equal(rows.legacy.outcome,null);assert.ok(rows.revised.stale);
 assert.equal(current.groups.control.observed,2);assert.equal(current.groups.treatment.observed,1);
});

test('the result distinguishes preliminary differences, inconclusive findings and a measured improvement',async()=>{
 const {a,d}=setup();
 for(const [round,successT,successC] of [['benefit',19,5],['tie',11,11],['no-outcomes',0,0]]){
  const trial=await start(a,{windowDays:0});
  for(let i=0;i<20;i++)for(const [arm,count] of [['control',successC],['treatment',successT]]){
   assign(d,trial,round+arm+i,arm,round==='no-outcomes'?undefined:i<count);
  }
  assert.equal(a.stats(item.id,actor).currentTrial.effect.conclusive,false);
  const result=await a.close(item.id,{trialId:trial.id,revision:trial.revision},actor);
  assert.equal(result.effect.conclusive,round==='benefit');
  if(round==='benefit'){
   assert.equal(result.effect.difference,.7);
   assert.ok(result.effect.interval[0]>0&&result.effect.interval[0]<.7&&result.effect.interval[1]>.7&&result.effect.interval[1]<=1);
   for(const row of d.employeeStrategyTrials.at(-1).assignments)row.delivery='eligible';
   assert.equal(a.stats(item.id,actor).trials[0].effect.conclusive,false);
  }else if(round==='tie'){
   assert.equal(result.effect.difference,0);
   assert.ok(result.effect.interval[0]<0&&result.effect.interval[1]>0);
  }else{
   assert.equal(result.effect.difference,null);
   assert.equal(result.effect.interval,null);assert.equal(result.groups.control.missing,20);
  }
 }
});
