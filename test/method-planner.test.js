import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeMethod,compileMethod} from '../src/taskflows/method-planner.js';
import {describeCapabilities,normalizeReceipt,bindInputs} from '../src/taskflows/capability-contracts.js';

const goal={id:'g',version:2,text:'帮我调查居民参加社区活动的不同动机，方案你来定'};
const criterion={id:'motive',question:'能否解释居民真实参与动机',test:'检查访谈和活动记录是否支持同一解释',source:'hypothesis'};
const method={name:'社区访谈与记录交叉核验',criteria:[criterion],operations:[
  {id:'original',capability:'web.read',objective:'核验一手记录',satisfies:['motive']}
]};
const context={goal,sourcePolicy:'available'};

test('compiler plans backwards from the source page and binds its actual search result',()=>{
  const {operations,gaps}=compileMethod(method,context);
  assert.deepEqual(gaps,[]);
  assert.deepEqual(operations.map(x=>x.capability),['web.search','web.read']);
  const [search,read]=operations;
  assert.deepEqual(read.dependsOn,[search.id]);
  const result={status:'succeeded',structuredContent:{sources:[{url:'https://example.com/a',title:'调查原文',snippet:'记录摘要'}]}};
  const facts=normalizeReceipt({goalId:goal.id,goalVersion:goal.version,node:search,runId:'first',result});
  const def=describeCapabilities().find(c=>c.id==='web.read');
  const scope={goalId:goal.id,goalVersion:goal.version,definition:def};
  assert.deepEqual(bindInputs(read,facts,scope),{url:'https://example.com/a'});
  assert.throws(()=>bindInputs(read,[...facts,{...facts[0],id:'other',fields:{url:'https://example.com/b'}}],scope),/多条/);
  assert.throws(()=>bindInputs(read,facts,{...scope,goalVersion:3}),/缺少/);
  assert.throws(()=>bindInputs(read,facts,{...scope,goalId:'other'}),/缺少/);
});

test('only ready read-only MCP producers can bind real result fields to dependent invocations',()=>{
  const make=(id,inputSchema)=>({id,name:id,type:'connector',connectorId:'store',revision:3,readOnly:true,blockers:[],inputSchema});
  const list=make('connector_tool_list',{type:'object',properties:{},additionalProperties:false});
  const inspect=make('connector_tool_inspect',{type:'object',properties:{offerId:{type:'string'}},required:['offerId']});
  const details={id:'inspect',capability:inspect.id,objective:'查询同一报价的履约资料',satisfies:['motive'],
    inputBindings:{offerId:{factType:list.id+'.result',field:'offerId',rowKey:{offerId:'two'}}}};
  const compiled=compileMethod({...method,operations:[details]},{...context,capabilities:[list,inspect]});
  const [first,second]=compiled.operations;
  assert.equal(first.capability,list.id);
  const facts=normalizeReceipt({goalId:goal.id,goalVersion:goal.version,node:first,runId:'mcp1',result:{
    status:'succeeded',remote:{connectorId:'store',configVersion:3,toolName:'list'},structuredContent:{rows:[{offerId:'one',days:2},{offerId:'two',days:18}]}
  }});
  assert.equal(facts[1].fieldPath,'/rows/1');
  const scope={goalId:goal.id,goalVersion:goal.version,definition:inspect};
  assert.deepEqual(bindInputs(second,facts,scope),{offerId:'two'});
  assert.throws(()=>bindInputs(second,facts,{...scope,definition:{...inspect,connectorId:'other'}}),/缺少/);
  assert.throws(()=>bindInputs(second,facts,{...scope,definition:{...inspect,revision:4}}),/版本/);
  const denied=compileMethod({...method,operations:[details]},{...context,capabilities:[{...list,readOnly:false},inspect]});
  assert.equal(denied.operations.length,0);
});

test('workspace policy, missing actual identifiers and loops are surfaced as plan gaps',()=>{
  assert.equal(compileMethod(method,{...context,sourcePolicy:'workspace'}).operations.length,0);
  const bad={...method.operations[0],dependsOn:['original']};
  assert.match(compileMethod({...method,operations:[bad]},context).gaps[0],/循环/);
  const bogus={...method.operations[0],inputBindings:{url:{factType:'web.lead',field:'url',observationId:'invented'}}};
  assert.equal(compileMethod({...method,operations:[bogus]},context).operations.length,0);
});

test('semantic proposal checks claimed method provenance and cannot invent user constraints',async()=>{
  const generated={...method,criteria:[{...criterion,source:'user',quote:'活动必须在明天'}],
    sourceIds:['method1','fake']};
  const result=await proposeMethod({...context,candidates:[{id:'method1',excerpt:'先核对实际签到'}],model:{id:'m'},
    modelCall:async(m,messages)=>{
      const payload=JSON.parse(messages[1].content);
      assert.equal(payload.phase,'compose_method');
      assert.equal(payload.candidateMethods[0].excerpt,'先核对实际签到');
      return {message:{content:JSON.stringify(generated)}};
    }});
  assert.equal(result.origin,'model');
  assert.equal(result.criteria[0].source,'hypothesis');
  assert.deepEqual(result.sourceIds,['method1']);
  const fallback=await proposeMethod({...context,sourcePolicy:'workspace',model:{id:'bad'},modelCall:async()=>{throw Error('offline');}});
  assert.equal(fallback.origin,'fallback');
  assert.deepEqual(compileMethod(fallback,{...context,sourcePolicy:'workspace'}).operations.map(op=>op.capability),['evidence.collect']);
});

test('host-registered calculations accept bound receipt fields and reject invented numeric inputs',()=>{
  const definition={id:'derived_abc',name:'试销金额',type:'derived',readOnly:true,recipe:{},revision:1,
    inputSchema:{type:'object',properties:{amount:{type:'number'}},required:['amount'],additionalProperties:false}};
  const first={id:'calc',capability:definition.id,objective:'计算实际金额',toolInput:{amount:80}};
  const bad=compileMethod({...method,operations:[first]},{...context,capabilities:[definition]});
  assert.equal(bad.operations.length,0);
  const evidence={id:'verified',goalId:goal.id,goalVersion:goal.version,runId:'quoted',factType:'sourcing.quote',fields:{price:45},rowKey:{sku:'A'}};
  const confirmed={...first,toolInput:{},inputBindings:{amount:{observationId:'verified',factType:'sourcing.quote',field:'price'}}};
  const good=compileMethod({...method,operations:[confirmed]},{...context,capabilities:[definition],observations:[evidence]});
  const node=good.operations[0];
  assert.deepEqual(bindInputs(node,[evidence],{goalId:goal.id,goalVersion:goal.version,definition}),{amount:45});
  const rows=normalizeReceipt({goalId:goal.id,goalVersion:goal.version,node,runId:'calc-1',result:{status:'succeeded',structuredContent:{computed:90}}});
  assert.equal(rows[0].factType,'derived_abc.result');
  assert.equal(rows[0].fields.computed,90);
});
