import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import {prepare,grade,exportReceipts} from '../scripts/runtime-grade.mjs';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {createUsageLedger} from '../src/runtime/usage.js';
import {compare} from '../scripts/runtime-replay.mjs';
import {probe} from '../scripts/runtime-capacity.mjs';

function manifest(){
 return {dataset:'regression-v1',deidentified:true,layer:'replay',split:'holdout',
  cases:['qualitative','full'].map((mode,i)=>({id:'c'+i,mode,workspace:'w'+i,
   inputsHash:'0'.repeat(64),rubricHash:'1'.repeat(64),grantsHash:'2'.repeat(64),
   stages:['goal','extract','review'],mustReplan:!!i,mustContinue:!!i,interrupted:!!i}))};
}
function fill(sheet){
 for(const [i,c] of sheet.cases.entries())for(const r of Object.values(c.runs)){
  Object.assign(r,{passed:!i,accepted:!i,replannedCorrectly:i?true:null,earlyStop:i?false:null,recovered:i?false:null,
   uselessSearches:i,repeatSites:i,verifications:1,automationFailures:i,queueMs:2*i,elapsedMs:120,startMs:0,
   firstMs:i?null:20,deliveryMs:i?null:50,violations:[],
   requests:[{phase:'extract',id:'req'+i,receipt:String(i).repeat(64),amount:i+1,currency:'CNY',charge:'actual'}]});
  for(const [key,v] of Object.entries(r.phases))Object.assign(v,{passed:key!=='review'||!i,queueMs:1,elapsedMs:10});
 }
 return sheet;
}
const filled=()=>fill(prepare(manifest()));
test('comparison freezes controls and the full denominator, including rejected, retried and interrupted work',()=>{
 const sheet=filled(),report=grade(sheet),sample=report.results.candidate;
 assert.equal(report.decision,'review');assert.equal(sample.all.tasks,2);
 assert.equal(sample.all.passed.rate,.5);assert.equal(sample.byMode.full.recovered.rate,0);
 assert.equal(sample.byMode.qualitative.earlyStop.rate,null);
 assert.equal(sample.byMode.quantitative.passed.rate,null);
 assert.equal(sample.all.firstMs.missing,1);
 assert.equal(sample.all.stages.review.passed.rate,.5);
 assert.equal(sample.all.queueMs.p95,2);
 assert.equal(sample.all.billing.perAccepted.CNY,3);
 assert.equal(sample.byMode.full.billing.perAccepted,null);
 sheet.cases.pop();assert.throws(()=>grade(sheet),/清单/);
 const incomplete=filled();delete incomplete.cases[1].runs.single;
 assert.throws(()=>grade(incomplete),/候选路由/);
 const changed=filled();changed.cases[0].grantsHash='7'.repeat(64);
 assert.throws(()=>grade(changed),/冻结/);
 const unannotated=prepare(manifest());assert.throws(()=>grade(unannotated),/采纳/);
 const unsafe=filled();unsafe.cases[0].runs.single.extra='unredacted';
 assert.throws(()=>grade(unsafe),/标注/);
});
test('per-receipt accounting separates confirmed, duplicate, unknown and estimated costs with no currency conversion',()=>{
 const sheet=filled(),a=sheet.cases[0].runs.candidate.requests;
 a.push({...a[0],id:'duplicate',charge:'duplicate',amount:null,currency:null},
  {...a[0],id:'unknown',charge:'unknown',amount:null,currency:null,receipt:null},
  {...a[0],id:'est',charge:'estimated',amount:2,receipt:null,currency:'JPY'});
 const sum=grade(sheet).results.candidate.all.billing;
 assert.deepEqual(sum,{attempts:5,duplicate:1,unknown:1,actual:{CNY:3},estimated:{JPY:2},perAccepted:null});
 a[2].amount=0;assert.throws(()=>grade(sheet),/未计价/);a[2].amount=null;
 a.push({...a[0],id:'another'});
 const report=grade(sheet);assert.equal(report.decision,'blocked');
 assert.equal(report.results.candidate.all.billing.actual.CNY,3);
 assert.equal(report.blockers[0].kind,'doubleCharge');
});
test('offline CLI round-trip flags a false completion without leaking source material',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'offline-grade-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const path=join(dir,'input.json');
 await writeFile(path,JSON.stringify(manifest()));
 const call=action=>['scripts/runtime-grade.mjs',action,path];
 const sheet=fill(JSON.parse(execFileSync(process.execPath,call('prepare'))));
 sheet.cases[0].runs.single.violations=[{kind:'falseComplete',ref:'rr1'}];
 await writeFile(path,JSON.stringify(sheet));
 const run=spawnSync(process.execPath,call('score'),{encoding:'utf8'});
 assert.equal(run.status,2,run.stderr);
 assert.deepEqual(JSON.parse(run.stdout).blockers,[{strategy:'single',case:'c0',kind:'falseComplete',ref:'rr1'}]);
 assert(!run.stdout.includes('inputsHash'));
});
test('receipt export reads only a particular version, preserves duplicate links and strips private identifiers',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'offline-receipt-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const storage=openRuntimeStorage(dir);
 const l=createUsageLedger(storage);
 for(const version of [1,1,2]){
  const id=l.begin({goalId:'private-goal',version,role:'review',phase:'private-phase'},{id:'private-provider'});
  l.finish(id,{response:{billing:{receiptId:'private-receipt-'+version,currency:'CNY',amount:1}}});
 }
 storage.close();
 const list=await exportReceipts(dir,'private-goal',1);
 assert.equal(list.length,2);assert.equal(list[1].receipt,list[0].receipt);assert.equal(list[1].charge,'duplicate');
 assert.equal(list[0].phase,'review');assert(!JSON.stringify(list).includes('private'));
 await assert.rejects(()=>exportReceipts(dir,'private-goal',3),/无法|未找到/);
});
test('native replay and isolated capacity probes verify their outputs without a production data directory',async()=>{
 const replay=await compare({count:1});
 assert.ok(replay.passed);
 assert.equal(Object.keys(replay.engines[0].samples).length,4);
 const report=await probe({sets:[[1,1]],cycles:1});
 assert.equal(report.results.length,3);
 for(const r of report.results)assert.equal(r.jobs,4);
});
