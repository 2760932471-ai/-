import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createInitiativeManager} from '../src/initiative/manager.js';
import {rememberMethod} from '../src/taskflows/method-memory.js';

const hour = 3600000;
const startingTime=Date.UTC(2026,2,1);
const id='connector:read-log@1';
const source=at=>({id:'log:07',title:'工艺交接',source:'工作空间连接器',kind:'connector',connectorId:'log',
  toolId:id,configRevision:1,revision:1,at:new Date(at).toISOString(),excerpt:'两次交接的复核结论不同。'});
const check={tool:id,query:'{}'};
function rig(callbacks={}) {
  let data={goals:[]}, now=startingTime, calls=0,enabled=true;
  const transaction=async fn=>{const next=structuredClone(data),result=fn(next);data=next;return structuredClone(result);};
  const services={
    getData:()=>data,transaction,clock:()=>now,modelReady:()=>true,
    connectorReader:{tools:()=>enabled?[{id}]:[],current:()=>enabled,
      async check(){calls++;return [source(now)];}},
    propose:async()=>({topic:'交接复核',question:'不同班次交接的复核结果是否一致？',hypothesis:'两班的判定口径不同。',
      alternative:'样本的内容不同。',falsifier:'同一内容按相同口径复核仍呈现差异。',whyNow:'来源可查询。',evidenceIds:[],nextCheck:check}),
    assess:async({evidence})=>({action:'launch',conclusion:'实查返回两次交接的复核结论不同。',evidenceIds:evidence.map(row=>row.id),
      goal:{text:'整理对照核查草稿',acceptance:'列出原始记录和具体差别。'},outcomeCheck:{...check,criterion:'追查后续样本中能复现的差异。'},reviewAfterDays:1}),
    createGoal:async spec=>{
      const goal={id:'auto-goal',initiative:{id:spec.id},stage:'draft',version:1,artifacts:[]};
      await transaction(d=>d.goals.push(goal));return goal;
    },
    ...callbacks
  };
  return {services,engine:createInitiativeManager(services),state:()=>data,transaction,
    calls:()=>calls,advance:n=>{now+=n;},authorise:value=>{enabled=value;}};
}

test('a connector-only workspace can explore without seeded business facts and launch only after a real read',async()=>{
  const r=rig();
  await r.engine.configure({mode:'active'});
  await r.engine.pump();
  const [inquiry]=r.engine.view().agenda;
  assert.equal(inquiry.status,'checking');
  assert.deepEqual(inquiry.evidence,[]);
  assert.deepEqual(r.state().goals,[]);
  await r.engine.pump();
  assert.equal(r.calls(),1);
  assert.deepEqual(r.engine.view().agenda[0].checks[0].records.map(row=>row.id),['log:07']);
  await r.engine.pump();
  const spec=r.state().initiative.agenda[0].spec;
  assert.equal(r.engine.canLaunch(r.state(),spec),true);
  r.authorise(false);
  assert.equal(r.engine.canLaunch(r.state(),spec),false);
  await r.engine.pump();
  assert.equal(r.state().goals.length,0);
  assert.equal(r.engine.view().agenda[0].status,'checking');
});

test('a committed goal can be reattached after the process lost its acknowledgement even when sources are no longer available',async()=>{
  const r=rig();
  await r.engine.configure({mode:'active'});
  for(let i=0;i<3;i++) await r.engine.pump();
  const spec=r.state().initiative.agenda[0].spec;
  await r.services.createGoal(spec);
  r.authorise(false);
  const restarted=createInitiativeManager({...r.services,createGoal(){throw Error('duplicate dispatch');}});
  await restarted.pump();
  assert.equal(r.state().goals.length,1);
  assert.equal(restarted.view().agenda[0].goalId,'auto-goal');
  assert.equal(restarted.view().agenda[0].status,'running');
});

test('a broken check backs off independently while another inquiry can retrieve evidence',async()=>{
  const r=rig();
  await r.engine.configure({mode:'observe'});
  await r.engine.pump();
  await r.transaction(d=>{
    const first=d.initiative.agenda[0];
    d.initiative.agenda.push({...structuredClone(first),id:'other-inquiry',topic:'第二项核查'});
    first.nextCheck={tool:'connector:removed@1',query:'{}'};
  });
  await r.engine.pump();
  let rows=r.engine.view().agenda;
  assert.ok(rows.find(row=>row.id!=='other-inquiry').lastError);
  assert.equal(r.engine.view().retryAt,null);
  await r.engine.pump();
  rows=r.engine.view().agenda;
  assert.equal(rows.find(row=>row.id==='other-inquiry').status,'assessing');
  await r.engine.pump();
  assert.equal(r.engine.view().agenda[0].status,'observed');
  assert.equal(r.state().goals.length,0);
  r.advance(hour/2);
  await r.engine.pump();
  assert.equal(r.calls(),1);
});

test('disabling autonomous work while an outstanding model request is in flight discards its result',async()=>{
  let finish,started;
  const waiting=new Promise(resolve=>{started=resolve;});
  const paused=new Promise(resolve=>{finish=resolve;});
  const template=rig();
  const r=rig({propose:async input=>{started();await paused;return template.services.propose(input);}});
  await r.engine.configure({mode:'active'});
  const work=r.engine.pump();
  await waiting;
  await r.engine.configure({mode:'off'});
  finish();
  await work;
  assert.equal(r.engine.view().mode,'off');
  assert.equal(r.engine.view().agenda.length,0);
});

test('a repeat read of identical connector content yields no measured effect or duplicate goal and informs later exploration',async()=>{
  const reviewed=[];
  const delegate=rig();
  const r=rig({propose:async ctx=>{reviewed.push(ctx.findings);return delegate.services.propose(ctx);},
    review:()=>assert.fail('Identical content is not a new measurement')});
  await r.engine.configure({mode:'active'});
  for(let i=0;i<4;i++)await r.engine.pump();
  const viewFinding=()=>r.engine.view().findings[0];
  await r.transaction(d=>{
    const goal=d.goals[0];
    goal.stage='review';
    goal.artifacts=[{id:'file-1',version:1,title:'复核说明',status:'draft',artifactRevision:1}];
  });
  await r.engine.pump();
  const {id}=viewFinding();
  await r.engine.act(id,{action:'adopt',revision:viewFinding().revision});
  await r.engine.act(id,{action:'implemented',revision:viewFinding().revision});
  r.advance(24*hour);
  await r.engine.pump();
  assert.equal(viewFinding().outcome.verdict,'inconclusive');
  for(let i=0;i<5;i++)await r.engine.pump();
  assert.equal(reviewed.at(-1)[0].outcome.verdict,'inconclusive');
  assert.ok(reviewed.at(-1)[0].adoptedAt);
  assert.ok(reviewed.at(-1)[0].implementedAt);
  assert.equal(r.state().goals.length,1);
  assert.equal(r.engine.view().agenda[0].relatedGoalId,'auto-goal');
});

test('a pending notification follows actual deliverable versions and cannot approve a superseded version',async()=>{
  const r=rig();
  await r.engine.configure({mode:'active'});
  for(let i=0;i<4;i++)await r.engine.pump();
  await r.transaction(d=>{
    d.goals[0].stage='review';
    d.goals[0].artifacts=[{id:'file-v1',version:1,title:'指导草稿',status:'draft',artifactRevision:1}];
  });
  await r.engine.pump();
  const previous=r.engine.view().findings[0];
  assert.equal(r.engine.notifications().pending,1);
  await r.transaction(d=>{
    const g=d.goals[0];
    g.stage='draft';g.version=2;g.flow={status:'blocked',nodes:[{status:'needs_input',error:'请补当前记录。'}]};
  });
  assert.equal(r.engine.notifications().pending,0);
  assert.equal(r.engine.view().agenda[0].nextAction,'请补当前记录。');
  await assert.rejects(r.engine.act(previous.id,{action:'adopt',revision:previous.revision}),/变化/);
  await r.transaction(d=>{
    const g=d.goals[0];
    g.stage='review';g.flow.status='review';
    g.artifacts.push({id:'file-v2',version:2,title:'指导草稿第二版',status:'draft',artifactRevision:2});
  });
  await r.engine.pump();
  const next=r.engine.view().findings[0];
  assert.equal(next.id,previous.id);
  assert.equal(next.revision,previous.revision+1);
  assert.equal(next.artifacts[0].id,'file-v2');
});

async function awaitingOutcome(r,at,budget=0) {
  const baseline=source(at-48*hour);
  await r.engine.configure({mode:'active'});
  await r.transaction(d=>{
    const s=d.initiative;
    s.budget={date:new Date(at).toISOString().slice(0,10),used:budget};
    s.agenda=[{id:'judgement',question:'复核结果是否一致？',hypothesis:'操作人不一致。',status:'delivered',
      initialEvidenceIds:[baseline.id],evidence:[baseline],checks:[],outcomeCheck:{...check,criterion:'相同复核量下仍然出现的差异。'}}];
    s.findings=[{id:'judgement',revision:3,status:'implemented',reviewAt:new Date(at).toISOString(),
      implementedAt:new Date(at-24*hour).toISOString(),evidence:[baseline]}];
  });
}

test('a last operation reads the follow-up once, then the next day independently budgets its assessment after restart',async()=>{
  const outcome={...source(startingTime),id:'log:fresh',excerpt:'新一轮复核后相同样本只出现一次差异。'};
  let reads=0, reviews=0;
  const r=rig({connectorReader:{tools:()=>[{id}],current:()=>true,check:async()=>{reads++;return [outcome];}},
    review:async({evidence})=>{reviews++;return {verdict:'improved',conclusion:'本期差异减少。',evidenceIds:[evidence[0].id]};}});
  await awaitingOutcome(r,startingTime,23);
  await r.transaction(d=>{
    const goal={id:'open-case',version:1,stage:'completed',flow:{exploration:{methodRevision:3}}};
    d.goals.push(goal);
    rememberMethod(d,goal,{name:'交接复核'},2);
    rememberMethod(d,goal,{name:'另一次修订'},3);
    Object.assign(d.initiative.findings[0],{goalId:goal.id,goalVersion:goal.version,methodRevision:2});
  });
  await r.engine.pump();
  assert.equal(r.state().initiative.budget.used,24);
  assert.equal(r.engine.view().findings[0].reviewSample,undefined);
  assert.equal(r.engine.view().findings[0].status,'implemented');
  assert.equal(reviews,0);
  const next=createInitiativeManager(r.services);
  await next.pump();
  assert.equal(reviews,0);
  r.advance(24*hour);
  await next.pump();
  const [finding]=next.view().findings;
  assert.equal(reads,1);assert.equal(reviews,1);
  assert.equal(r.state().initiative.budget.used,1);
  assert.equal(finding.outcome.verdict,'improved');
  assert.deepEqual(finding.outcomeBaselineIds,['log:07']);
  const [effect]=r.state().methodOutcomes;
  assert.equal(effect.kind,'effect');
  assert.equal(effect.status,'improved');
  assert.equal(effect.revision,2);
  assert.deepEqual(effect.evidenceIds,['log:fresh']);
});

test('an improvement is withheld if baseline access is withdrawn while the model is reviewing a newer measurement',async()=>{
  let finish, started, baselineAllowed=true;
  const waiting=new Promise(resolve=>{started=resolve;});
  const hold=new Promise(resolve=>{finish=resolve;});
  const observed={...source(startingTime),id:'log:post',excerpt:'新记录。'};
  const r=rig({connectorReader:{tools:()=>[{id}],current:row=>row.id!== 'log:07'||baselineAllowed,check:async()=>[observed]},
    review:async()=>{started();await hold;return {verdict:'improved',conclusion:'复查记录呈现改善。',evidenceIds:[observed.id]};}});
  await awaitingOutcome(r,startingTime);
  await r.engine.pump();
  const work=r.engine.pump();
  await waiting;
  baselineAllowed=false;finish();await work;
  const [finding]=r.engine.view().findings;
  assert.equal(finding.outcome.verdict,'inconclusive');
  assert.deepEqual(finding.outcomeBaselineIds,[]);
  assert.deepEqual(finding.evidence,[]);
});

test('manual scans honor observation mode, workspace generation, pending requests, focus changes and deduplication',async()=>{
 const r=rig();
 await assert.rejects(r.engine.requestScan(),/先选择/);
 await assert.rejects(r.engine.configure({mode:'observe',focus:'密钥 https://example.com'}),/凭证/);
 const state=await r.engine.configure({mode:'observe',focus:'关注商品规格的差异'});
 await assert.rejects(r.engine.requestScan({generation:0}),/已更新/);
 for(let i=0;i<3;i++)await r.engine.pump();
 assert.equal(r.engine.view().agenda[0].status,'observed');
 const remaining=r.engine.view().remaining;
 await r.engine.requestScan({generation:state.generation});
 await r.engine.requestScan({generation:state.generation});
 assert.equal(r.engine.view().scanQueued,true);
 await r.engine.pump();
 assert.equal(r.engine.view().scanQueued,false);
 assert.equal(r.engine.view().remaining,remaining-1);
 assert.equal(r.engine.view().agenda.length,1);
 assert.match(r.engine.view().lastScan,/不重复/);
 await r.engine.configure({mode:'active',focus:'监测物流可达性',generation:state.generation});
 assert.equal(r.engine.view().agenda[0].status,'closed');
 await r.engine.pump();
 assert.equal(r.state().goals.length,0);
 assert.equal(r.engine.view().agenda[0].focus,'监测物流可达性');
 await r.engine.configure({mode:'off'});
 await assert.rejects(r.engine.requestScan(),/先选择/);
});

test('switching away from automatic launches immediately suspends unfinished automatic work across reactivation',async()=>{
 const r=rig();await r.engine.configure({mode:'active'});
 for(let i=0;i<4;i++)await r.engine.pump();
 assert.equal(r.state().goals.length,1);
 await r.transaction(d=>{
  d.goals[0].flow={status:'running',nodes:[{status:'running',runId:'old'}]};
  d.runs=[{id:'old',status:'running'}];
  d.goals.push({id:'human',stage:'draft'},{id:'done',initiative:{id:'prior'},stage:'review'});
 });
 await r.engine.configure({mode:'observe'});
 const [job,user,done]=r.state().goals;
 assert.equal(job.paused,true);assert(job.initiativeControl.revokedAt);
 assert.equal(job.flow.nodes[0].status,'failed');assert.equal(r.state().runs[0].status,'discarded');
 assert(!user.paused&&!done.paused);
 await r.engine.configure({mode:'active'});assert.equal(r.state().goals[0].paused,true);
});
