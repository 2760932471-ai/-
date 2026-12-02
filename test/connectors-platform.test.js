import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createPlatform} from '../src/platform.js';

async function setup(t){
 const dir=await mkdtemp('/tmp/connectors-platform-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const previous=process.env.MODEL_SECRET_CONNECTOR_PLATFORM;process.env.MODEL_SECRET_CONNECTOR_PLATFORM='test-only-model-secret';t.after(()=>{if(previous===undefined)delete process.env.MODEL_SECRET_CONNECTOR_PLATFORM;else process.env.MODEL_SECRET_CONNECTOR_PLATFORM=previous;});
 const requests=[];
 const options={connectorRequest:async(endpoint,payload,opts)=>{
  requests.push({endpoint,payload,opts});const result=value=>({value:{jsonrpc:'2.0',id:payload.id,result:value}});
  if(payload.method==='initialize')return {...result({protocolVersion:'2025-03-26',capabilities:{tools:{}}}),session:'session-platform'};
  if(payload.method==='notifications/initialized')return {value:null};
  if(payload.method==='tools/list')return result({tools:[{name:'catalog.search',description:'检索公开产品目录',inputSchema:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false},annotations:{readOnlyHint:true}}]});
  if(payload.method==='tools/call'){assert.deepEqual(payload.params.arguments,{query:'保温杯'});return result({structuredContent:{source:'公开产品目录',items:[{name:'保温杯',capacity:'500ml'}]}});}
  assert.fail('unexpected MCP method');
 },modelCall:async(_model,messages,tools)=>{
  if(messages.length===1)return {message:{role:'assistant',content:'连接正常'}};
  if(messages.some(m=>m.role==='tool'))return {message:{role:'assistant',content:'已根据目录核对保温杯，容量为 500ml。'}};
  const tool=tools.find(t=>t.function.name.startsWith('connector_tool_'));assert(tool,'assigned MCP tool must reach the model');assert.deepEqual(tool.function.parameters.required,['query']);
  return {message:{role:'assistant',tool_calls:[{id:'mcp_call',type:'function',function:{name:tool.function.name,arguments:'{"query":"保温杯"}'}}]}};
 }};
 const p=await createPlatform(dir,options);
 let connector=await p.connectors.save(null,{provider:'mcp',name:'公开目录',description:'只读产品资料',endpoint:'https://catalog.example.com/mcp',enabled:true,secretEnv:'',timeoutMs:20000});
 connector=await p.connectors.test(connector.id,{revision:connector.revision});
 connector=await p.connectors.updateTools(connector.id,{revision:connector.revision,tools:[{name:'catalog.search',enabled:true}]});
 connector=await p.connectors.test(connector.id,{revision:connector.revision});
 const definition=p.connectors.definitions()[0];
 let model=await p.workforce.saveModel(null,{name:'目录查询模型',provider:'api',model:'test',endpoint:'https://model.example.com/chat',secretEnv:'MODEL_SECRET_CONNECTOR_PLATFORM',timeoutMs:1000});
 await p.workforce.testModel(model.id);await p.pump();
 const base=p.workforce.view().employees.find(e=>e.id==='employee-research');
 const employee=await p.workforce.saveEmployee(null,{...base,name:'目录查询员',mode:'model',modelId:model.id,skillIds:[definition.id],maxSteps:3});
 assert.equal(p.workforce.view().employees.find(e=>e.id===employee.id).readiness.ready,true);
 return {p,dir,options,connector,definition,employee,requests};
}

test('real platform saves MCP employee, preflights a goal, runs protocol calls and keeps the tool snapshot',async t=>{
 const {p,dir,options,connector,definition,employee,requests}=await setup(t);
 const goal=await p.create({assignedEmployeeId:employee.id,text:'请通过公开目录核对保温杯的容量，整理依据。',requestId:randomUUID()});
 for(let i=0;i<5&&p.goals().find(g=>g.id===goal.id).stage!=='review';i++)await p.pump();
 const completed=p.goals().find(g=>g.id===goal.id);
 assert.equal(completed.stage,'review',JSON.stringify(completed.runtime));
 assert(completed.artifacts.some(a=>a.body.includes('500ml')));
 assert.equal(requests.filter(r=>r.payload.method==='tools/call').length,1);
 const stored=JSON.parse(await readFile(dir+'/platform.json','utf8'));
 const run=stored.runs.find(r=>r.goalId===goal.id&&r.agentId===employee.id);
 assert.equal(run.config.connectorTools[0].id,definition.id);assert.equal(run.config.connectorTools[0].revision,connector.revision);
 assert.deepEqual(run.config.connectorTools[0].inputSchema.required,['query']);
 const restored=await createPlatform(dir,options);assert.equal(restored.connectors.get(connector.id).ready,true);assert(restored.workforce.view().skills.some(s=>s.id===definition.id));
});

test('queued employee cannot silently use a newer connector config even after that config passes testing',async t=>{
 const {p,connector,employee,requests}=await setup(t);
 const queued=await p.workforce.testEmployee(employee.id);
 let changed=await p.connectors.save(connector.id,{...connector,name:'更新后的目录'});
 changed=await p.connectors.test(changed.id,{revision:changed.revision});assert.equal(changed.ready,true);
 await p.pump();
 assert.equal(p.run(queued.id).status,'failed');assert.match(p.run(queued.id).error,/版本已变化/);
 assert.equal(requests.filter(r=>r.payload.method==='tools/call').length,0);
});

test('employee workspace-only requests block MCP dispatch before any remote invocation',async t=>{
 const {p,employee,requests}=await setup(t);
 const goal=await p.create({assignedEmployeeId:employee.id,text:'仅使用工作空间资料，分析保温杯。',requestId:randomUUID()});
 for(let i=0;i<3;i++)await p.pump();
 const current=p.goals().find(g=>g.id===goal.id);
 assert.notEqual(current.stage,'review');assert.equal(requests.filter(r=>r.payload.method==='tools/call').length,0);
 assert(JSON.stringify(current).includes('工作空间资料'));
});
