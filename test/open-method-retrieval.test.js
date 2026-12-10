import test from 'node:test';
import assert from 'node:assert/strict';
import {createMethodSearch,isMethodCurrent} from '../src/taskflows/method-search.js';
import {findComparable, rememberMethod, recordOutcome} from '../src/taskflows/method-memory.js';

function fixture(extras={}) {
  let data={knowledge:{bases:[{id:'local',enabled:true},{id:'other',enabled:true}],documents:[]}};
  const transaction=async update=>{
    const next=structuredClone(data);
    const result=update(next);
    data=next;
    return result;
  };
  const service=createMethodSearch({getData:()=>data,transaction,
    embeddingConfig:()=>({configured:false}),...extras});
  return {retrieve:service.retrieve,transaction,data:()=>data};
}

function document(id,baseId,text,vector) {
  return {id,enabled:true,revision:3,baseId,title:id,body:text,index:{status:'ready',signature:'sig'},
    chunks:[{id:'chunk-'+id,start:0,text,vector}]};
}

test('open method retrieval merges lexical/semantic neighbours only within the selected knowledge scope',async()=>{
  const f=fixture({embeddingConfig:()=>({configured:true,signature:'sig'}),embed:async()=>[[1,0]]});
  await f.transaction(d=>d.knowledge.documents.push(
    document('scheduling','local','对活动安排分时段核验', [0,1]),
    document('engagement','local','Reach and conversion procedure', [1,0]),
    document('outside','other','对活动安排分时段核验', [1,0])));
  const result=await f.retrieve({decision:'活动安排',baseIds:['local'],sourcePolicy:'available',budget:1});
  assert.deepEqual(new Set(result.candidates.map(row=>row.id)),new Set(['kb:scheduling','kb:engagement']));
  assert.equal(result.usage.calls,1);
  for(const row of result.candidates) {
    const source=f.data().knowledge.documents.find(doc=>'kb:'+doc.id===row.id);
    assert.equal(row.sourceRef.text,source.body.slice(row.sourceRef.start,row.sourceRef.end));
  }
});

test('applicability uses verbatim quotes; a revoked source never survives a slow assessment',async()=>{
  const f=fixture();
  await f.transaction(d=>d.knowledge.documents.push(
    document('samples','local','社区活动，分层抽样'),document('irrelevant','local','社区活动，只适用万人展会')));
  const request={decision:'社区活动',sourcePolicy:'workspace',baseIds:['local'],budget:1,model:{},
    modelCall:async()=>({message:{content:JSON.stringify({reviews:[
      {id:'kb:samples',status:'compatible',quote:'分层抽样',reason:'可以按时段区分样本'},
      {id:'kb:irrelevant',status:'incompatible',quote:'只适用万人展会',reason:'规模不匹配'}
    ]})}})};
  const result=await f.retrieve(request);
  assert.deepEqual(result.candidates.map(row=>row.id),['kb:samples']);
  assert.equal(result.candidates[0].applicability,'compatible');
  const goal={knowledge:{baseIds:['local']}};
  assert.equal(isMethodCurrent(f.data(),goal,result.candidates[0]),true);
  const stale=await f.retrieve({...request,modelCall:async()=>{
    await f.transaction(d=>{d.knowledge.bases[0].enabled=false;});
    return request.modelCall();
  }});
  assert.deepEqual(stale.candidates,[]);
  assert.equal(isMethodCurrent(f.data(),goal,result.candidates[0]),false);
});

test('cold start reads the original methodology once, caches its revision and charges fallback attempts',async()=>{
  const url='https://example.org/handbook';
  const body='社区活动适合结合问卷和签到记录，先对齐活动人数、邀请范围和观察时段，然后复核来源。';
  const contacts=[];
  const f=fixture({skillWeb:{managesProbeBudget:true,
    async search(query,{reserveCall}) {
      assert.ok(query.includes('社区活动'));
      if (await reserveCall('search')) contacts.push('search');
      if (await reserveCall('fallback')) contacts.push('fallback');
      return [{url,title:'社区活动调研指南'}];
    },
    async read(target,{reserveCall}) {
      assert.equal(target,url);
      if (!await reserveCall('read')) return null;
      contacts.push('read');
      return {url,body};
    }}});
  const request={decision:'我想为社区活动评估报名情况',sourcePolicy:'available',budget:3};
  const found=await f.retrieve(request);
  assert.deepEqual(contacts,['search','fallback','read']);
  assert.equal(found.usage.calls,3);
  assert.equal(found.candidates[0].sourceRef.text,body);
  assert.equal((await f.retrieve(request)).usage.calls,0);
  assert.equal((await f.retrieve({...request,sourcePolicy:'workspace'})).candidates.length,0);
  await f.transaction(d=>{d.methodDocuments=[];});
  assert.deepEqual((await f.retrieve({...request,budget:2})).candidates,[]);
  assert.equal(contacts.length,5);
});

test('sensitive subject never becomes a public method lookup',async()=>{
  const f=fixture({skillWeb:{search:()=>assert.fail(),read:()=>assert.fail()}});
  const result=await f.retrieve({decision:'协助手机号 13812345678 的用户评估活动',sourcePolicy:'available'});
  assert.equal(result.usage.calls,0);
  assert.ok(result.missingMethods.length);
});

test('reusable methods keep immutable revisions, distinct trial/acceptance/effect, and scoped counterexamples',async()=>{
  const f=fixture();
  const source={id:'s',version:1,text:'分析活动流失',knowledge:{baseIds:['local']},stage:'draft',
    flow:{exploration:{methodRevision:1}}};
  const method={name:'活动比较',criteria:[{question:'活动流失在哪个时段',test:'签到时段相同'}],
    operations:[{capability:'evidence.collect',objective:'复核签到资料'}]};
  await f.transaction(d=>{
    d.goals=[source];
    rememberMethod(d,source,method,1,{sourcePolicy:'workspace'});
    rememberMethod(d,source,method,2,{sourcePolicy:'workspace'});
    assert.equal(d.methodDefinitions[1].parentRevision,1);
    const failed={revision:1,kind:'trial',status:'failed',eventId:'probe1',reason:'签到样本时段不同'};
    recordOutcome(d,source,failed);
    recordOutcome(d,source,failed);
    recordOutcome(d,source,{revision:2,kind:'trial',status:'passed',eventId:'probe2'});
    assert.equal(recordOutcome(d,source,{revision:2,kind:'delivery',status:'accepted',eventId:'premature'}),null);
    source.stage='completed';
    recordOutcome(d,source,{revision:2,kind:'delivery',status:'accepted',eventId:'accept'});
    assert.equal(recordOutcome(d,source,{revision:2,kind:'effect',status:'improved',eventId:'empty'}),null);
    recordOutcome(d,source,{revision:2,kind:'effect',status:'improved',eventId:'followup',evidenceIds:['comparison']});
    assert.equal(d.methodOutcomes.length,4);
  });
  const next={id:'next',text:'调查活动流失',knowledge:{baseIds:['local']}};
  const history=findComparable(f.data(),next,{sourcePolicy:'workspace'});
  assert.equal(history.find(row=>row.revision===2).outcomes.effect,'improved');
  assert.deepEqual(history.find(row=>row.revision===1).outcomes.feedback,['签到样本时段不同']);
  const found=await f.retrieve({decision:next.text,baseIds:['local'],sourcePolicy:'workspace',history});
  assert.equal(found.candidates[0].origin,'case');
  assert.deepEqual(findComparable(f.data(),{...next,storeConnectionId:'other'}),[]);
  await f.transaction(d=>{d.knowledge.bases[0].enabled=false;});
  assert.deepEqual(findComparable(f.data(),next),[]);
});
