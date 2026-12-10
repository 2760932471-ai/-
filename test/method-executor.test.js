import assert from 'node:assert/strict';
import test from 'node:test';
import {executeProbe} from '../src/taskflows/method-executor.js';
import {runWebSkill} from '../src/workforce/web-skills.js';

const goal = {id:'G', version:3, text:'调查哪些活动适合新居民', flow:{plan:{contract:{decision:{sources:'available'}}}}};
const page = 'https://events.example.com/guide';
function probe(capability, overrides = {}) {
  return executeProbe({
    goal, node:{id:'trial', capability}, reserveCall:async () => true, ...overrides
  });
}

test('a local probe can cite evidence from the selected knowledge bases and task upload together', async () => {
  const source = {...goal, knowledge:{mode:'hybrid',baseIds:['KB']}, attachments:[
    {id:'doc', kind:'document', name:'活动访谈', text:'受访者提到夜间活动的场地和交通是阻碍。'}
  ]};
  let charges = 0;
  const result = await probe('evidence.collect', {goal:source, inputs:{query:'活动场地与交通'}, reserveCall:()=>++charges<=1,
    knowledge:{search:async input=>{
      assert.equal(input.mode,'bm25');
      assert.deepEqual(input.baseIds,['KB']);
      return {hits:[{id:'chunk', documentId:'D', revision:9, title:'签到表', text:'活动签到受天气影响。', source:'内部活动记录'}]};
    }}});
  assert.equal(charges,1);
  assert.equal(result.status,'succeeded');
  assert.deepEqual(result.structuredContent.records.map(row=>row.id),['chunk','doc:1']);
  assert.equal(result.recall.hits[0].revision,9);
});

test('probes read user-provided or observed public URLs and reject links from a different goal revision', async () => {
  let reads = 0;
  const ctx = {inputs:{url:page}, skillWeb:{read:async url => {reads++; return {url,body:'这是报名流程说明及现场签到数据的来源。'};}}};
  const obs = {factType:'web.lead',goalId:goal.id,goalVersion:2, fields:{url:page}};
  assert.equal((await probe('web.read',{...ctx,observations:[obs]})).failureKind,'authorization');
  assert.equal(reads,0);
  const result = await probe('web.read',{...ctx,observations:[{...obs,goalVersion:3}]});
  assert.equal(reads,1);
  assert.equal(result.structuredContent.pages[0].url,page);
  assert.equal((await probe('web.read',{...ctx,goal:{...goal,text:'帮我阅读 '+page}})).status,'succeeded');
});

test('workspace-only and rejected connector versions do not call external services',async ()=>{
  const local = {...goal, text:'只用工作空间资料调研活动'};
  const ctx = {goal:local,inputs:{query:'活动'}, reserveCall:()=>assert.fail('no reservation expected')};
  assert.equal((await probe('web.search',ctx)).failureKind,'authorization');
  assert.equal((await probe('sourcing.1688',ctx)).failureKind,'authorization');
  const def={id:'connector_tool_q',type:'connector',revision:3,readOnly:true,inputSchema:{type:'object',properties:{q:{type:'string'}},required:['q']}};
  const node={id:'q',capability:def.id,connectorRevision:3};
  const remote = {definition:def,node,inputs:{q:'公开活动'},skillCall:async (id,args,opts)=>{
    assert.equal(id,def.id);
    assert.equal(args.q,'公开活动');
    assert.equal(opts.revision,3);
    return {status:'succeeded',structuredContent:{count:30}};
  }};
  assert.equal((await probe(def.id,{...remote,capabilities:[]})).failureKind,'authorization');
  assert.equal((await probe(def.id,{...remote,node:{...node,connectorRevision:2}})).failureKind,'authorization');
  assert.equal((await probe(def.id,remote)).structuredContent.count,30);
});

test('public supplier sampling retains an attributable matching quote and drops unrelated rows',async ()=>{
  const result = await probe('sourcing.1688',{inputs:{query:'手套'},offerSearch:async query=>{
    assert.equal(query,'手套');
    return [{url:'https://detail.1688.com/offer/12345.html',price:12,title:'冬季手套'},
      {url:'https://detail.1688.com/offer/12346.html',price:1,title:'鞋带'}];
  }});
  assert.deepEqual(result.offers.map(row=>row.sku),['12345']);
});

test('profit probe accepts only the same SKU, unit and currency from authorized receipts',async ()=>{
  const inputs={sku:'a',unit:'件',price:19,expense:4,retail:28};
  const evidence={goalId:'G',goalVersion:3,fields:{...inputs,currency:'CNY'}};
  const result=await probe('sourcing.profit',{inputs,observations:[evidence]});
  assert.equal(result.structuredContent.comparison.unitContribution,5);
  assert.equal((await probe('sourcing.profit',{inputs,observations:[{...evidence,fields:{...evidence.fields,sku:'b'}}]})).status,'needs_input');
  assert.equal((await probe('sourcing.profit',{inputs,observations:[{...evidence,goalVersion:2}]})).status,'needs_input');
});

test('budget includes each public provider fallback, and negative allocation prevents another request',async ()=>{
  let requests=0, allocations=0;
  const result=await runWebSkill('web.search',{query:'社区活动'},{readPage:async()=>{requests++;return {text:''};},reserveCall:async()=>++allocations<=1});
  assert.equal(requests,1);
  assert.equal(allocations,2);
  assert.equal(result.failureKind,'budget');
});

test('an unreadable knowledge base does not suppress relevant local attachments',async ()=>{
  const file={id:'manual',kind:'document',name:'居民访谈',text:'社区活动期间照护时间冲突。'};
  const result = await probe('evidence.collect',{goal:{...goal,knowledge:{baseIds:['expired']},attachments:[file]},
    inputs:{query:'社区活动'},knowledge:{search:async()=>{throw Error('读取失败');}}});
  assert.equal(result.status,'succeeded');
  assert.equal(result.structuredContent.records[0].attachmentId,file.id);
  assert.equal(result.missing.length,1);
});

test('registered local calculations read the actual receipt values and reject unbound model numbers',async ()=>{
  const {prepareDerived}=await import('../src/taskflows/derived-method.js');
  const [{definition}]=prepareDerived([{
    alias:'calc_cost', name:'合计金额', inputs:['amount','quantity'],
    expression:{op:'multiply',args:[{input:'amount'},{input:'quantity'}]},
    examples:[{inputs:{amount:4,quantity:2},expected:8},{inputs:{amount:3,quantity:5},expected:15}]
  }]);
  const node={id:'cost',capability:definition.id,connectorRevision:definition.revision,inputBindings:{
    amount:{factType:'offer',field:'amount'},quantity:{factType:'offer',field:'quantity'}
  }};
  const observations=[{id:'quote',goalId:goal.id,goalVersion:goal.version,factType:'offer',fields:{amount:4,quantity:5}}];
  const ctx={node,capabilities:[definition],observations,inputs:{amount:99,quantity:99}};
  const result=await probe(definition.id,ctx);
  assert.equal(result.structuredContent.value,20);
  assert.equal((await probe(definition.id,{...ctx,node:{...node,toolInput:{quantity:100}}})).failureKind,'invalid_result');
  assert.equal((await probe(definition.id,{...ctx,capabilities:[]})).failureKind,'unavailable');
});
