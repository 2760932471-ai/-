import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {runtimeRequest} from '../src/runtime/api.js';
import {activeOutcomes,outcomeHistory,recordOutcomeEvent,summarizeOutcomes} from '../src/runtime/outcomes.js';
import {recallBusinessMemory,retainBusinessMemory} from '../src/taskflows/business-memory.js';
import {selectionGuide,saveSelectionGuide,withMuyajuGuidance} from '../src/workforce/muyaju-process.js';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';

const now=Date.parse('2026-12-14T02:00Z');
const fact={version:1,revision:0,kind:'purchasing_rejected',subject:'更换接头',sku:'S-6',reason:'最低采购量超出试样需要',
 category:'手持花洒',cause:'supply',artifactId:'brief',validUntil:'2026-12-18',source:'采购纪要第 5 项'};
const make=()=>({id:'original',version:1,artifacts:[{id:'brief',version:1,title:'更换接头',status:'draft'}],
 flow:{plan:{dispatch:{muyajuProcess:{category:fact.category}}}}});

test('outcome chain keeps decline distinct from model error and preserves comparable cost/launch results',()=>{
 const g=make(),data={goals:[g]};
 function add(fields){
  const input={...fact,requestId:randomUUID(),revision:g.outcomes?.length||0,...fields};
  return recordOutcomeEvent(g,input,now);
 }
 const first=add({});
 assert.equal(recordOutcomeEvent(g,{...fact,requestId:first.requestId},now),first);
 assert.throws(()=>recordOutcomeEvent(g,{...fact,requestId:first.requestId,sku:'S-8'},now),/同一请求/);
 assert.throws(()=>add({revision:0}),/变化/);
 assert.throws(()=>add({reason:'电话 token=88888'}));
 assert.throws(()=>add({category:'厨柜'}));
 assert.throws(()=>add({kind:'result',metric:'退单',amount:5,unit:'单'}),/期间/);
 assert.throws(()=>add({kind:'cost',sku:'',amount:100,currency:'CNY',unit:'套'}),/SKU/);
 assert.throws(()=>add({kind:'cost',amount:-1,currency:'CNY',unit:'套'}));
 add({kind:'adopted',cause:'preference'});
 add({kind:'sample_started'});add({kind:'sample_returned',cause:'quality'});
 const cost=add({kind:'cost',amount:5,currency:'CNY',unit:'只'});
 assert.throws(()=>add({kind:'cost',requestId:cost.requestId,amount:15,currency:'CNY',unit:'只'}),/同一请求/);
 add({kind:'launched'});
 add({kind:'result',metric:'退单',period:'上架第 2 周',amount:3,unit:'单'});
 assert.equal(outcomeHistory(g,now).length,7);
 // Use unexpired dates when querying with the host clock.
 for(const r of g.outcomes)r.validUntil=null;
 const report=summarizeOutcomes(data);
 assert.equal(report.decisions,1);assert.equal(report.reasons.analysis,0);
 assert.equal(report.reasons.quality,1);assert.equal(report.reasons.supply,1);
 assert.equal(report.counts.launched,1);
});

test('business reminder matches exact category and SKU, drops on revocation, expiry, withdrawal and deletion',()=>{
 const g=make(),other={id:'other',scope:{sku:'S-6',category:'手持花洒'}};
 const data={goals:[g,other]};
 const row=recordOutcomeEvent(g,{...fact,requestId:randomUUID()},now);
 assert.equal(activeOutcomes(data,other,{clock:now}).length,1);
 assert.equal(activeOutcomes(data,other,{clock:now,sku:'S-61'}).length,0);
 assert.equal(activeOutcomes(data,other,{clock:now,category:'顶喷'}).length,0);
 assert.equal(activeOutcomes(data,other,{clock:now,allowed:false}).length,0);
 assert.equal(activeOutcomes(data,other,{clock:now+86400000*6}).length,0);
 g.trashedAt='today';assert.equal(activeOutcomes(data,other,{clock:now}).length,0);delete g.trashedAt;
 row.validUntil=null;
 assert.equal(recallBusinessMemory(data,other,{category:fact.category}).outcomes[0].reason,fact.reason);
 const removal={requestId:randomUUID(),targetId:row.id,kind:'retract',revision:1,version:1,reason:'采购量已核对'};
 recordOutcomeEvent(g,removal,now);
 assert.equal(recallBusinessMemory(data,other,{category:fact.category}),undefined);
 assert.equal(outcomeHistory(g,now)[0].status,'retracted');
 assert.throws(()=>recordOutcomeEvent(g,{...removal,revision:2,requestId:randomUUID()},now),/撤回/);
 assert.equal(g.artifacts[0].status,'draft');
});
test('versioned employee channel guidance can be restored without adding a source',()=>{
 const d={},catalog={sources:[{id:'workspace'}],reports:[]};
 const initial=selectionGuide(d);
 initial.rules.at(-1).focus='对照已有配件的尺寸和成本';
 const changed=saveSelectionGuide(d,{revision:0,rules:initial.rules,reason:'先核对适配'});
 assert.equal(changed.revision,1);
 assert.equal(withMuyajuGuidance(catalog,changed).sources.length,1);
 assert.match(withMuyajuGuidance(catalog,changed).sources[0].selectionHint,/尺寸和成本/);
 assert.throws(()=>saveSelectionGuide(d,{revision:1,rules:[...initial.rules,{id:'remote'}],reason:'开一个网站'}));
 assert.throws(()=>saveSelectionGuide(d,{revision:0,rules:initial.rules,reason:'旧版本'}));
 assert.equal(saveSelectionGuide(d,{restore:0,revision:1,reason:'恢复原指引'}).revision,2);
 assert.equal(withMuyajuGuidance(catalog,selectionGuide(d)).sources[0].selectionHint.includes('尺寸和成本'),false);
});
test('workspace-local runtime endpoints reject a forged version, missing operator, and cross-space data',async t=>{
 const root=await mkdtemp('/tmp/runtime-api-'),spaces=await createWorkspaceManager(root);
 const bound=await ensureMuyajuWorkspace(spaces);
 const a=await spaces.get(bound.id),b=await spaces.get('default');
 t.after(async()=>{await Promise.all([a.close(),b.close()]);await rm(root,{recursive:true,force:true});});
 const task=await a.create({requestId:randomUUID(),executionMode:'flow',text:'为手持花洒制作标题和卖点'});
 const user={role:'operator',id:'test'};
 const route='runtime/goals/'+task.id;
 assert.equal((await runtimeRequest(a,route,'GET',null,user)).id,task.id);
 await assert.rejects(()=>runtimeRequest(b,route,'GET',null,user),/不存在/);
 assert((await runtimeRequest(a,'runtime/settings','GET',null,user)).guide);
 assert(!b.runtimeSettings().guide);
 await assert.rejects(()=>runtimeRequest(a,'runtime/guide','PUT',{},{}),/经营负责人/);
 await assert.rejects(()=>runtimeRequest(b,'runtime/guide','PUT',{},user),/未绑定/);
 await assert.rejects(()=>runtimeRequest(a,route+'/outcomes','POST',{...fact,version:99,requestId:randomUUID()},user),/版本/);
 assert.equal((await runtimeRequest(a,route+'/usage?limit=3','GET',null,user)).summary.attempts,0);
 await assert.rejects(()=>runtimeRequest(a,route+'/usage?limit=-10','GET',null,user),/分页/);
});

test('withdrawal, a changed decision and revoked source invalidate cached reminders without adding new facts',()=>{
 const g=make(),other={id:'other',scope:{category:fact.category,sku:fact.sku}};
 const data={goals:[g,other]};
 g.messages=[{role:'human',intent:'businessMemory',at:'2026-12-14',text:'记住本品类只看适配款'}];
 const row=recordOutcomeEvent(g,{...fact,validUntil:null,requestId:randomUUID()},now);
 const recall=()=>recallBusinessMemory(data,other,{category:fact.category});
 const original=recall();
 assert.equal(original.outcomes.length,1);
 assert.equal(original.userNotes.length,1);
 const copy=structuredClone(original);
 assert.equal(retainBusinessMemory(data,other,copy,()=>true),true);
 const deny=g=>g.id!=='original';
 assert.equal(summarizeOutcomes(data,deny).events,0);
 assert.equal(retainBusinessMemory(data,other,copy,deny),false);
 assert.deepEqual(copy.outcomes,[]);assert.deepEqual(copy.userNotes,[]);
 g.artifacts[0].artifactRevision=2;
 assert.equal(recall().outcomes,undefined);
 g.artifacts[0].artifactRevision=1;g.artifacts[0].status='revision_requested';
 assert.equal(outcomeHistory(g)[0].status,'historical');
 g.artifacts[0].status='draft';
 recordOutcomeEvent(g,{requestId:randomUUID(),targetId:row.id,kind:'retract',revision:1,version:1,reason:'原建议已撤销'},now);
 assert.equal(retainBusinessMemory(data,other,original,()=>true),false);
 assert.deepEqual(original.outcomes,[]);
});
