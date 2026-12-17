import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportCheckpoint} from '../src/workforce/report-checkpoints.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

const brief='99–199 元手持花洒，近期哪些产品方向值得打样。';
const order=['sycm','dmp','bi'];
const ids=order.map(key=>'agent-browser-'+key);
const scope={goalId:'goal',version:1,nodeId:'research'};
const mission=id=>({id,required:true,subject:'product',question:'核实成交量',why:'核对实际需求',signals:['成交量'],enoughWhen:'有实际成交数据'});
const process={category:'花洒',research:{decision:'是否打样',hypothesis:'近期有需求',counterexample:'只有一家成交',finishWhen:'核对三站',sources:ids.map(mission)}};

async function read({blocked='dmp',options={},tables,goal=brief,study=process,checkpoints={},partial=false,onSave,revoked,override,review}={}){
 const opened=[],calls=[],saved={};
 const reader=createAgentReports({enabled:()=>true,supervised:()=>true,monitored:()=>true,
  openSession:async site=>{
   opened.push(site);
   return {async open(){},async blocked(){return false;},async close(){},async handoff(){},
    async localSnapshot(){return {condition:blocked===site?'login':'ok',controls:[],url:reportEntries[site],
     tables:tables||[[['商品名称','成交量'],['手持花洒','113']]],
     scroll:{position:0,up:false,down:partial,more:partial,report:true,truncated:false}};}};
  }});
 const reportSites=ids.map(id=>reader.sites().find(s=>s.id===id));
 const result=await runBrowserAgent({goal,muyajuProcess:study},{
  ...reader,model:{},guidedReports:true,watchReportProgress:true,reportSites,reportScope:scope,
  sites:()=>reader.sites().map(s=>s.id===revoked?{...s,supervised:false}:override?.(s)||s),
  modelCall:async(_,messages)=>{
   const c=JSON.parse(messages[1].content);
   calls.push(c.phase);
   const decision=c.page?{action:'finish',evidence:[{snapshotId:c.page.snapshotId,table:1,row:1}]}:review?.(c)||{};
   return {message:{content:JSON.stringify(decision)}};
  },
  reportCheckpoints:checkpoints,async saveReportCheckpoint(entry){saved[entry.siteId]=entry;await onSave?.(entry,opened);},...options});
 return {result,opened,saved,calls};
}

test('a blocked DMP tab does not restart the verified SYCM sample, even across multiple persisted retries',async()=>{
 const initial=await read({partial:true,onSave:(entry,opened)=>assert.deepEqual(opened,['sycm'])});
 assert.equal(initial.result.status,'needs_input',initial.result.summary);
 assert.deepEqual(initial.opened,['sycm','dmp']);
 assert.deepEqual(Object.keys(initial.saved),[ids[0]]);
 assert.equal(initial.result.artifacts[0].partial,true);
 const original=initial.saved[ids[0]].artifacts[0].browserObservation;
 assert.equal(original.sync.complete,false);
 const again=await read({checkpoints:JSON.parse(JSON.stringify(initial.saved))});
 assert.deepEqual(again.opened,['dmp']);
 assert.deepEqual(again.calls,[]);
 assert.equal(again.result.status,'needs_input');
 const ready=await read({blocked:null,checkpoints:JSON.parse(JSON.stringify(again.saved))});
 assert.deepEqual(ready.opened,['dmp','bi']);
 assert.equal(ready.result.status,'succeeded',ready.result.summary);
 assert.deepEqual(ready.result.artifacts.map(a=>a.browserObservation.siteId),ids);
 const restored=ready.result.artifacts[0].browserObservation;
 assert.equal(restored.snapshotId,original.snapshotId);
 assert.equal(restored.sync.complete,false);
 assert.equal(restored.sync.resumed,true);
 assert.deepEqual(restored.quotes,original.quotes);
 assert(ready.result.trace.some(e=>e.phase==='report_research'&&e.index===0&&e.progress.resumed&&e.progress.status==='sample'));
});

test('a qualifying saved sample may retire optional work without reopening a tab or certifying full coverage',async()=>{
 const study=structuredClone(process);
 study.qualitative=study.research.qualitative=true;
 for(const mission of study.research.sources){
  mission.required=false;
  mission.signals.push('统计日期');
 }
 let raw;
 const first=await read({study,partial:true,onSave:entry=>{if(entry.inProgress&&entry.siteId===ids[0])raw=entry;}});
 assert.deepEqual(first.opened,['sycm','dmp','bi']);
 assert.match(first.result.reportGaps.join(' '),/达摩盘.*需要登录或验证/);
 assert.equal(first.saved[ids[1]],undefined);
 const checkpoints={[ids[0]]:first.saved[ids[0]]};
 const resumed=await read({study,checkpoints,review:c=>({state:'enough',refs:[c.evidence[0].ref],
  reason:'已能识别待验证的产品形态，实际统计期仍未知。',next:null})});
 assert.deepEqual(resumed.opened,[]);
 assert.deepEqual(resumed.calls,['selection_research_review']);
 assert.equal(resumed.result.status,'succeeded',resumed.result.summary);
 assert.deepEqual(resumed.result.researchReviews[0].skipped,ids.slice(1));
 const {sync,quotes}=resumed.result.artifacts[0].browserObservation;
 assert.equal(sync.complete,false);
 assert.equal(sync.resumed,true);
 assert.deepEqual(quotes,['手持花洒\t113']);
 assert.match(resumed.result.reportGaps.join(''),/统计日期/);
 // All already-saved evidence, including another station, belongs in
 // the review before optional visits are cancelled.
 const all=await read({study,checkpoints:first.saved,review:c=>({state:'enough',refs:c.evidence.map(r=>r.ref),
  reason:'两份样本都可用于方向初筛。',next:null})});
 assert.deepEqual(all.opened,[]);
 assert.deepEqual(all.result.artifacts.map(a=>a.browserObservation.siteId),[ids[0],ids[2]]);
 assert.deepEqual(all.result.researchReviews[0].skipped,[ids[1]]);
 // A separately projected, interrupted observation remains a clue.
 const recovered=await read({study,checkpoints:{[ids[0]]:raw},options:{recoverStudyGaps:true},
  review:c=>({state:'enough',refs:[c.evidence[0].ref],reason:'只保留样本线索。',next:null})});
 assert.deepEqual(recovered.opened,[]);
 assert.equal(recovered.result.artifacts[0].browserObservation.sync.clueOnly,true);
 assert.equal(recovered.result.artifacts[0].browserObservation.sync.complete,false);
});

test('an adaptive detour to BI is retained when the earlier planned DMP tab blocks twice',async()=>{
 const first=await read({review:c=>({state:'missing',reason:'还需复核样品',next:ids[2],focus:'核对样品销量',refs:[c.evidence[0].ref]})});
 assert.deepEqual(first.opened,['sycm','bi','dmp']);
 const again=await read({checkpoints:first.saved});
 assert.deepEqual(again.opened,['dmp']);
 assert.deepEqual(Object.keys(again.saved),[ids[0],ids[2]]);
 assert.equal(again.result.artifacts.length,2);
 assert.equal(again.result.status,'needs_input');
});

test('a missing day or an explicit refresh cannot be skipped as a completed full import',async()=>{
 for(const goal of ['初始化花洒近5天逐日报表','重新采集花洒完整报表']){
  const first=await read({goal});
  assert.equal(first.opened[0],'sycm');
  assert.ok(first.saved[ids[0]]);
  if(goal.startsWith('初始化'))assert.match(first.saved[ids[0]].reportGap,/逐日数据/);
  const resumed=await read({goal,checkpoints:first.saved});
  assert.equal(resumed.opened[0],'sycm');
 }
});

test('stage-only uses just the cited evidence and discloses missing sources with zero new site or model calls',async()=>{
 const first=await read({blocked:'bi'});
 const stage=await read({checkpoints:first.saved,options:{stageOnly:true}});
 assert.deepEqual(stage.opened,[]);
 assert.deepEqual(stage.calls,[]);
 assert.equal(stage.result.status,'succeeded');
 assert.equal(stage.result.stageOnly,true);
 assert.equal(stage.result.artifacts.length,2);
 assert.match(stage.result.reportGaps.join(' '),/边界 BI.*尚无/);
 const revoked=await read({checkpoints:first.saved,revoked:ids[0],options:{stageOnly:true}});
 assert.deepEqual(revoked.opened,[]);
 assert.deepEqual(revoked.result.artifacts.map(a=>a.browserObservation.siteId),[ids[1]]);
 assert.match(revoked.result.reportGaps.join(' '),/生意参谋.*授权/);
 const none=await read({options:{stageOnly:true}});
 assert.equal(none.result.status,'needs_input');
 assert.deepEqual(none.opened,[]);
 assert.deepEqual(none.calls,[]);
 assert.deepEqual(none.result.artifacts,[]);
});

test('changed grants, goal, category, question, day, version or invalid evidence cannot reuse a receipt',async()=>{
 const {saved}=await read();
 const tampered=structuredClone(saved);
 tampered[ids[0]].artifacts[0].browserObservation.tables[0][1][1]='fake';
 for(const patch of [
  {checkpoints:tampered},{goal:brief+'改用中端预算。'},{study:{...process,category:'龙头'}},
  {study:{...process,research:{...process.research,sources:ids.map(id=>({...mission(id),question:'核实搜索量'}))}}},
  {options:{reportScope:{...scope,goalId:'other'}}},{options:{reportScope:{...scope,version:2}}},
  {options:{reportScope:{...scope,nodeId:'new'}}},{options:{reportNow:Date.now()+86400000}},
  {override:s=>({...s,endpoint:s.endpoint+'alternate'})}
 ]){
  const attempt=await read({checkpoints:saved,...patch,options:{...patch.options,stageOnly:true}});
  assert.deepEqual(attempt.opened,[]);
  assert.deepEqual(attempt.result.artifacts,[]);
 }
 const revoked=await read({checkpoints:saved,revoked:ids[0]});
 assert.deepEqual(revoked.opened,[]);
 assert.equal(revoked.result.status,'needs_input');
 assert.deepEqual(revoked.result.artifacts,[]);
});

test('a 0.56.1 receipt needs a matching selected report, ledger, snapshot and projected quote',async()=>{
 const first=await read();
 const options={resumeTrace:first.result.trace,resumeArtifacts:first.result.artifacts};
 const next=await read({options});
 assert.deepEqual(next.opened,['dmp']);
 assert.equal(next.saved[ids[0]].artifacts[0].partial,undefined);
 for(const phase of ['browser_site_selected','browser_observation','report_research']){
  const unsafe=await read({options:{...options,resumeTrace:options.resumeTrace.filter(t=>t.phase!==phase)}});
  assert.deepEqual(unsafe.opened,['sycm','dmp']);
 }
 const wrong=structuredClone(options);
 wrong.resumeArtifacts[0].browserObservation.quotes[0]='invented';
 assert.deepEqual((await read({options:wrong})).opened,['sycm','dmp']);
 wrong.resumeArtifacts[0].browserObservation.citations=[null];
 assert.deepEqual((await read({options:wrong})).opened,['sycm','dmp']);
});

test('read-time receipts retain raw coordinates across overlapping windows and are not finished evidence',async()=>{
 const site={id:ids[0],name:'生意参谋',revision:1,monitored:true,supervised:true,endpoint:reportEntries.sycm};
 const options={reportScope:scope};
 const receipts=[];
 const session=(opts={})=>reportCheckpoint(site,0,mission(site.id),'study',{goal:brief,muyajuProcess:process},
  {...options,saveReportCheckpoint:async entry=>receipts.push(entry),...opts});
 const capture=session();
 const a=['静音手持花洒','118'],b=['手持花洒','119'];
 const batch=(id,rows)=>({url:site.endpoint,sessionId:'tab',title:'商品排行',snapshotId:id,
  observedAt:new Date().toISOString(),tables:[[['商品名称','成交金额'],...rows]],text:'not for storage',controls:[{label:'private'}]});
 await capture.observe(batch('one',[a,b]),{});
 await capture.observe(batch('again',[a,b]),{});
 await capture.observe({...batch('blocked',[['新花洒','112']]),blocked:'login'},{});
 assert.equal(receipts.length,1);
 const prior={reportCheckpoints:{[site.id]:JSON.parse(JSON.stringify(receipts[0]))}};
 assert.equal(session(prior).read(),undefined);
 assert.equal(session({...prior,stageOnly:true}).read().artifacts[0].browserObservation.sync.complete,false);
 const restarted=session(prior);
 restarted.read();
 await restarted.observe(batch('two',[b,['手持花洒','121']]),{});
 assert.equal(receipts.length,2);
 const reading=receipts[1];
 assert.deepEqual(reading.artifacts.map(a=>a.browserObservation.quotes.length),[2,1]);
 const last=reading.artifacts[1].browserObservation;
 assert.equal(last.citations[0].sourceRow,2);
 assert.equal(last.citations[0].snapshotId,'two');
 assert.equal(last.quotes[0],'手持花洒\t121');
 assert.doesNotMatch(JSON.stringify(reading),/not for storage|private/);
});

test('接管前各页仅保留本题原始行，和恢复页面重叠的行只引用一次',async()=>{
 const site={id:ids[0],name:'生意参谋',revision:1,monitored:true,supervised:true,endpoint:reportEntries.sycm};
 const input={goal:brief,muyajuProcess:{...process,category:'手持花洒'}};
 const receipts=[];
 const check=entry=>reportCheckpoint(site,0,mission(site.id),'study',input,{
  reportScope:scope,saveReportCheckpoint:r=>receipts.push(r),reportCheckpoints:{[site.id]:entry}});
 const page=(snapshotId,rows)=>({url:site.endpoint,title:site.name,snapshotId,observedAt:new Date().toISOString(),
  tables:[[['商品名称','成交量'],...rows]]});
 const first=check();
 const a=['低压手持花洒','98'],b=['轻便手持花洒','104'],c=['单头手持花洒','140'];
 const position={site:'sycm',finished:['0-100'],page:{number:2}};
 await first.observe(page('start',[['厨房水槽','900'],a,b]),{rows:3},position);
 const resumed=check(receipts[0]);
 assert.equal(resumed.read(),undefined);
 assert.deepEqual(resumed.position(),position);
 await check().observe(page('after',[b,c]),{rows:2});
 const fresh={status:'succeeded',artifacts:receipts[1].artifacts};
 const combined=resumed.combine(fresh);
 assert.equal(combined.limitedEvidence,true);
 assert.deepEqual(combined.artifacts.flatMap(f=>f.browserObservation.quotes),[b,c,a].map(r=>r.join('\t')));
 const kept=combined.artifacts[1].browserObservation;
 assert.equal(kept.citations[0].sourceRow,2);
 assert.equal(kept.snapshotId,'start');
 assert.ok(kept.sync.resumed&&kept.sync.clueOnly&&!kept.sync.complete);
 assert.doesNotMatch(JSON.stringify(combined),/厨房水槽/);
 assert.equal(resumed.combine({status:'needs_input'}).artifacts,undefined);
 const forged=structuredClone(receipts[0]);forged.cursor.page.number++;
 const other=check(forged);
 assert.equal(other.read(),undefined);
 assert.equal(other.position(),undefined);
 assert.equal(other.combine(fresh),fresh);
});

test('an in-scope projected clue retains its original row after filtering and never certifies a full export',async()=>{
 const site={id:ids[0],name:'生意参谋',revision:1,monitored:true,supervised:true,endpoint:reportEntries.sycm};
 const input={goal:brief,muyajuProcess:{...process,category:'手持花洒'}};
 const options={reportScope:scope,saveReportCheckpoint(){}};
 for(const mode of ['study','daily','full']){
  const checkpoint=reportCheckpoint(site,0,mission(site.id),mode,input,options);
  await checkpoint.observe({url:site.endpoint,title:site.name,snapshotId:'original',observedAt:new Date().toISOString(),
   tables:[[['搜索词','搜索人气'],['水槽套餐','1987'],['增压手持花洒','586']]]},{});
  const result=checkpoint.clues();
  if(mode!=='study'){assert.equal(result,undefined);continue;}
  const o=result.artifacts[0].browserObservation;
  assert.equal(o.citations[0].sourceRow,2);
  assert.equal(o.citations[0].row,1);
  assert.deepEqual(o.quotes,['增压手持花洒\t586']);
  assert.equal(o.sync.complete,false);
  assert.equal(o.sync.clueOnly,true);
  assert.doesNotMatch(JSON.stringify(result),/水槽套餐|1987/);
 }
});

test('an exhausted study tries a newly bound alternative without reopening an exhausted dashboard',async()=>{
 const opened=[],decisions=[];
 const reader=createAgentReports({enabled:()=>true,supervised:()=>true,monitored:()=>true,
  openSession:async site=>{
   opened.push(site);
   return {async open(){},async close(){},async blocked(){return false;},async handoff(){},
    async localSnapshot(){return {condition:'ok',controls:[],url:reportEntries[site],
     tables:[[['商品名称','售价','成交量'],[site==='bi'?'手持花洒':'厨房水槽','129','106']]],
     scroll:{position:0,up:false,down:false,more:false,report:true,truncated:false}};}};
  }});
 const byId=id=>reader.sites().find(s=>s.id===id);
 const initial={...process,research:{...process.research,sources:[mission(ids[0])]}};
 const result=await runBrowserAgent({goal:brief,muyajuProcess:initial},{
  ...reader,model:{},reportSites:[byId(ids[0])],reportScope:scope,guidedReports:true,watchReportProgress:true,
  saveReportCheckpoint:async()=>{},supplementReport:async gaps=>{
   decisions.push(gaps);
   return {binding:byId(ids[2]),process:{...initial,research:{...initial.research,sources:[mission(ids[0]),mission(ids[2])]}}};
  },
  modelCall:async(_,messages)=>{
   const {page}=JSON.parse(messages[1].content);
   const decision=page?.url.includes('ecbis.cn')?{action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]}:{action:'no_data'};
   return {message:{content:JSON.stringify(decision)}};
  }
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(decisions.length,1);
 assert.match(decisions[0].join(' '),/未匹配目标品类/);
 assert.deepEqual(opened,['sycm','bi']);
 assert.equal(result.artifacts.length,1);
 assert.equal(result.artifacts[0].browserObservation.siteId,ids[2]);
 assert.match(result.reportGaps[0],/生意参谋/);
 assert.deepEqual(result.trace.findLast(row=>row.phase==='report_research').planned,['生意参谋','边界 BI']);
});

test('a reworded optional question may re-examine authorized rows, never complete a new plan or reuse stale grants',async()=>{
 const study=structuredClone(process);
 study.qualitative=study.research.qualitative=true;
 for(const item of study.research.sources)item.required=false;
 const binding=['ws-a',3,false,true];
 const first=await read({study,partial:true,options:{reportScope:{...scope,binding}}});
 const saved=first.saved[ids[0]];
 assert(saved?.projection);
 const changed=structuredClone(study);
 changed.research.sources[0].question='复核这个形态是否有买家记录';
 const openings=[];
 const next={...scope,binding,version:2,nodeId:'newStep'};
 const options={reportScope:next,previousProjection:()=>saved,reserveInvestigation:async check=>{
  openings.push(check.siteId);return {allowed:false,reason:'同一范围已核对'};
 }};
 const result=await read({study:changed,options});
 assert.deepEqual(result.opened,[]);
 const row=result.result.artifacts[0]?.browserObservation;
 assert(row?.sync?.clueOnly,JSON.stringify(result.result.reportGaps));
 assert.equal(row.sync.complete,false);
 assert.equal(row.sync.resumed,true);
 assert.equal(row.snapshotId,saved.artifacts[0].browserObservation.snapshotId);
 assert(!openings.includes(ids[0]));
 for(const patch of [{reportScope:{...next,binding:['ws-b',3,false,true]}},{reportScope:{...next,goalId:'another'}},
  {reportScope:{...next,binding:['ws-a',4,false,true]}},{reportNow:Date.now()+86400000},
  {previousProjection:()=>({...saved,digest:'tampered'})}]){
  const attempt=await read({study:changed,options:{...options,...patch}});
  assert.equal(attempt.result.artifacts.length,0);
  assert.deepEqual(attempt.opened,[]);
 }
});
