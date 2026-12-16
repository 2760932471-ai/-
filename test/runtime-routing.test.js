import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createUsageLedger} from '../src/runtime/usage.js';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {createProviderRuntime} from '../src/runtime/providers.js';
import {createLeases} from '../src/runtime/resources.js';
import {saveRoutingPolicy,frozenStandbys,allowedModel} from '../src/workforce/routing-catalog.js';
import {analysisRoute,requireChatModel} from '../src/workforce/model.js';

const secretEnv='MODEL_SECRET_ROUTING_TEST';
const base={id:'m',revision:2,model:'gpt-6.3-astra',provider:'api',secretEnv,
 endpoint:'https://api.example.com/v1/chat/completions',lastTest:{status:'succeeded',revision:2}};
const ctx={role:'reasoning',goalId:'g',version:1,revision:2,nodeId:'node',price:{version:'v1',currency:'CNY',input:2,output:3}};
async function setup(t,opts={}){
 const dir=await mkdtemp(join(tmpdir(),'ledger-'));
 const env={AGENT_ALLOWED_HOSTS:'api.example.com',[secretEnv]:'fixture-not-a-credential'};
 for(const [k,v] of Object.entries(env)){
  const old=process.env[k];process.env[k]=v;
  t.after(()=>{if(old!==undefined)process.env[k]=old;else delete process.env[k];});
 }
 const s=openRuntimeStorage(dir,opts);
 t.after(async()=>{s.close();await rm(dir,{force:true,recursive:true});});
 return {dir,s};
}

test('meter each real compatibility attempt, charge once per receipt and never keep free-form provider text',async t=>{
 const {s}=await setup(t);
 const d={goals:[{id:'g',version:1}],models:[base]};
 saveRoutingPolicy(d,{revision:0,mode:'legacy',entries:[{...base,scopes:['workspace'],roles:['reasoning'],price:ctx.price}]});
 const {modelCall,ledger}=createProviderRuntime({getData:()=>d,storage:s,leases:createLeases(s),scheduleResource:(k,id,f)=>f()});
 let calls=0;
 const invoke=()=>modelCall(base,[{role:'system',content:'SENSITIVE material'}],[],{
  runtimeRequest:ctx,resolve:async()=>[{address:'93.184.216.34'}],
  fetch:async()=>{
   calls++;
   if(calls===1)return Response.json({error:{code:'unsupported_parameter',param:'max_completion_tokens'}},{status:400});
   return Response.json({choices:[{message:{content:'private answer'}}],
    usage:{prompt_tokens:1000,completion_tokens:2000,extra:'do not retain'}},{headers:{'x-request-id':'req_validReceipt1'}});
  }});
 await invoke();await invoke();
 const {rows,summary}=ledger.report('g');
 assert.equal(calls,3);
 assert.equal(summary.attempts,3);
 assert.equal(summary.duplicates,1);
 assert.equal(summary.unknown,1);
 assert.equal(summary.estimated.CNY,0.008);
 assert.equal(rows[1].attempt,2);
 assert.equal(rows[2].status,'parameter_retry');
 assert.doesNotMatch(JSON.stringify(rows),/SENSITIVE|private answer|do not retain|credential|api.example/);
 assert.equal(rows[1].info.price.version,'v1');
 const paid={amount:0.01,currency:'CNY',receiptId:'req_validReceipt1'};
 ledger.reconcile(rows[1].id,paid);ledger.reconcile(rows[1].id,paid);
 assert.equal(ledger.report().summary.actual.CNY,0.01);
 assert.deepEqual(ledger.report().summary.estimated,{});
 assert.throws(()=>ledger.reconcile(rows[2].id,paid),/其他请求/);
 assert.deepEqual(ledger.report('missing').rows,[]);
});

test('a lost paid result is retained, attempts beyond the UI buffer remain pageable, timeouts cool down only their revision',async t=>{
 let time=100;
 const {s,dir}=await setup(t,{clock:()=>time});
 const ledger=createUsageLedger(s);
 for(let i=0;i<104;i++){
  const id=ledger.begin(ctx,base);
  ledger.finish(id,{response:{usage:{}}});
 }
 for(let i=0;i<2;i++)ledger.finish(ledger.begin(ctx,base),{error:new DOMException('test','TimeoutError')});
 assert(ledger.cooling('m',2));assert(!ledger.cooling('m',3));time+=60_001;assert(!ledger.cooling('m',2));
 ledger.begin({...ctx,kind:'image'},base);s.close();
 const second=openRuntimeStorage(dir);
 try{
  const l=createUsageLedger(second);
  const {summary,rows,next}=l.report('g');
  assert.equal(rows.length,100);
  assert.equal(summary.attempts,107);
  assert.equal(summary.unknown,107);
  assert.equal(summary.unconfirmed,3);
  assert.equal(l.report('g',{before:next}).rows.length,7);
  assert.equal(rows[0].status,'unknown');
  assert.equal(rows[0].amount,null);
 }finally{second.close();}
});

test('quality gate is extraction-only, pinned to an authorized model, scope and matching benchmark',async t=>{
 await setup(t);
 const mini={...base,id:'mini',model:'gpt-4.1-mini'},other={...base,id:'other',model:'local-eval'};
 const d={models:[base,mini,other],goals:[]};
 const entry=m=>({id:m.id,revision:m.revision,roles:['extract','reasoning'],scopes:['workspace'],
  extraction:{dataset:'same-cases-v1',count:10,correct:9,critical:0,cost:5,latencyMs:30,currency:'CNY'}});
 const a=entry(base),b=entry(mini),c=entry(other);
 c.extraction.cost=1;c.backupFor=['mini'];
 const save=()=>saveRoutingPolicy(d,{mode:'measured',revision:d.routingPolicy?.revision||0,entries:[a,b,c]});
 save();
 const route=()=>analysisRoute(d,null,'extract');
 assert.equal(route().id,'other');
 assert.equal(analysisRoute(d,null,'reasoning').id,'m');
 assert.equal(analysisRoute(d,'mini','extract').id,'mini');
 assert.deepEqual(frozenStandbys(d,{...route(),id:'mini'},'extract',requireChatModel).map(x=>x.id),['other']);
 c.extraction.critical=1;save();assert.equal(route().id,'mini');
 c.extraction.critical=0;c.extraction.dataset='another';save();assert.equal(route().id,'mini');
 c.extraction.dataset=b.extraction.dataset;c.scopes=['public'];save();
 assert.equal(route().id,'mini');assert.equal(analysisRoute(d,'other','extract').id,undefined);
 assert(!allowedModel(d,other,'review'));
 assert(!allowedModel(d,{...base,revision:3},'reasoning'));
 c.scopes=['workspace'];c.roles.push('vision');assert.throws(save,/看图/);
});

test('changed role or model before leaving the queue prevents actual dispatch',async t=>{
 const {s}=await setup(t);
 const d={models:[base],goals:[{id:'g',version:1}]};
 let work,count=0;
 const providers=createProviderRuntime({storage:s,getData:()=>d,invoke:async()=>{count++;},
  scheduleResource:(kind,id,f)=>new Promise((resolve,reject)=>{work=()=>f().then(resolve,reject);})});
 const pending=providers.bind(ctx)(base,[]);
 d.goals[0].version++;await work();await assert.rejects(pending,/任务版本/);
 assert.equal(count,0);assert.equal(providers.ledger.report().summary.attempts,0);
});

test('a backup binds both endpoint revisions, the same role and current source grants, even after a partial policy update',async t=>{
 await setup(t);
 const other={...base,id:'other',model:'gpt-6.2-astra'};
 const d={models:[{...base},other]};
 const entry=(m,backupFor=[])=>({id:m.id,revision:m.revision,roles:['reasoning'],scopes:['workspace'],backupFor});
 const save=entries=>saveRoutingPolicy(d,{mode:'legacy',revision:d.routingPolicy?.revision||0,entries});
 const backups=()=>frozenStandbys(d,{id:'m',source:'auto',revision:d.models[0].revision},'reasoning',requireChatModel);
 save([entry(base),entry(other,['m'])]);assert.equal(backups().length,1);
 save([]);assert.equal(backups().length,1);assert.equal(allowedModel(d,other,'review'),false);
 save([{...entry(base),roles:[]}]);assert.equal(backups().length,0);
 save([entry(base)]);
 d.models[0].revision=3;
 save([entry(d.models[0])]);assert.equal(backups().length,0);
 save([entry(other,['m'])]);assert.equal(backups().length,1);
 other.revision++;
 assert.equal(backups().length,0);assert.equal(allowedModel(d,other,'reasoning'),false);
});

test('workspace text permission alone cannot authorize visual input or a retired connection in a queue',async t=>{
 const {s}=await setup(t);
 const d={models:[base],goals:[{id:'g',version:1}]};
 saveRoutingPolicy(d,{mode:'legacy',revision:0,entries:[{...base,roles:['reasoning'],scopes:['workspace']}]});
 const providers=createProviderRuntime({storage:s,getData:()=>d,invoke:async()=>assert.fail('must not dispatch'),
  scheduleResource:(kind,id,f)=>Promise.resolve().then(f)});
 const request=providers.bind(ctx);
 await assert.rejects(request(base,[{role:'user',content:[{type:'image_url'}]}]),/图片/);
 const pending=request(base,[]);
 d.models=[];
 await assert.rejects(pending,/已停用/);
 assert.equal(providers.ledger.report().summary.attempts,0);
});
