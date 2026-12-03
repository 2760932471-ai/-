import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnectorManager} from '../src/connectors.js';
import {connectMcp,validateToolArguments} from '../src/connectors-mcp.js';
import {createIntegrations} from '../src/integrations.js';
import {requestIntegration} from '../src/integration-transport.js';

const readTool={name:'catalog.search',description:'Search the public catalog',inputSchema:{type:'object',properties:{query:{type:'string',minLength:1},count:{type:'integer',minimum:1,maximum:8}},required:['query'],additionalProperties:false},annotations:{readOnlyHint:true}};
const writeTool={name:'orders.create',inputSchema:{type:'object',properties:{}},annotations:{readOnlyHint:false,destructiveHint:true}};
const unknownTool={name:'anything',inputSchema:{type:'object',properties:{}}};
const output={status:'succeeded',summary:'连接正常',missing:[],artifacts:[{title:'测试结果',body:'协议有效',evidence:'测试接口'}],metrics:{}};
const mcpInput={name:'数据检索',description:'只读资料查询',provider:'mcp',endpoint:'https://connector.example.com/mcp',enabled:true,secretEnv:'',timeoutMs:20000};
function transport({tools=[readTool,writeTool,unknownTool],call,hook}={}){
 const calls=[];
 const request=async(endpoint,payload,options)=>{
  calls.push({endpoint,payload,options});await hook?.(payload);
  const value=result=>({value:{jsonrpc:'2.0',id:payload.id,result}});
  if(payload.method==='initialize')return {...value({protocolVersion:'2025-03-26',capabilities:{tools:{}}}),session:'session-test'};
  if(payload.method==='notifications/initialized')return {value:null};
  if(payload.method==='tools/list')return value({tools});
  if(payload.method==='tools/call')return value(call?await call(payload):{structuredContent:{items:[{name:'杯子'}]}});
  throw new Error('unexpected method');
 };
 return {request,calls};
}
function fixture(initial={},dependencies={}){
 let data=structuredClone({externalSkills:[],...initial}),chain=Promise.resolve();
 const getData=()=>data;
 const transaction=fn=>{const operation=chain.then(async()=>{const next=structuredClone(data),result=await fn(next);data=next;return structuredClone(result);});chain=operation.catch(()=>{});return operation;};
 const integrations=createIntegrations({getData,transaction,searchCall:dependencies.searchCall||(async()=>[{title:'结果',url:'https://example.com/a',snippet:'摘要'}])});
 return {getData,transaction,manager:createConnectorManager({getData,transaction,integrations,...dependencies})};
}
async function enabledMcp(f){let row=await f.manager.save(null,mcpInput);row=await f.manager.test(row.id,{revision:row.revision});row=await f.manager.updateTools(row.id,{revision:row.revision,tools:[{name:readTool.name,enabled:true}]});return f.manager.test(row.id,{revision:row.revision});}

test('a declared quote output schema requires a verifiable structured result from the connector',async()=>{
 const outputSchema={type:'object',required:['amount'],properties:{amount:{type:'number',minimum:0}}};
 let reply={content:[{type:'text',text:'报价为 20 元'}]};
 const f=fixture({},transport({tools:[{...readTool,outputSchema}],call:()=>reply}));
 await enabledMcp(f);
 const invoke=()=>f.manager.invoke(f.manager.definitions()[0].id,{query:'报价'});
 await assert.rejects(invoke,error=>error.failureKind==='invalid_result');
 reply.structuredContent={amount:-2};
 await assert.rejects(invoke,error=>error.failureKind==='invalid_result');
 reply.structuredContent={amount:20};
 assert.equal((await invoke()).status,'succeeded');
});

test('an unvalidated constraint inside oneOf cannot turn an ambiguous MCP output into a valid quote',async()=>{
 const outputSchema={type:'object',properties:{sku:{oneOf:[{type:'string'},{type:'string',pattern:'^SKU-'}]}}};
 const f=fixture({},transport({tools:[{...readTool,outputSchema}],call:()=>({structuredContent:{sku:'SKU-A'}})}));
 await enabledMcp(f);
 await assert.rejects(()=>f.manager.invoke(f.manager.definitions()[0].id,{query:'报价'}),error=>error.failureKind==='invalid_result');
});

test('MCP discovers tool schema but only explicitly selected read-only tools become schedulable',async()=>{
 const remote=transport(),f=fixture({},remote);
 let row=await f.manager.save(null,mcpInput);
 assert.equal(row.ready,false);assert.equal(f.manager.definitions().length,0);
 row=await f.manager.test(row.id,{revision:row.revision});
 assert.equal(row.lastTest.status,'succeeded');assert.equal(row.ready,false);assert.equal(row.tools.length,3);
 assert.equal(row.tools.find(t=>t.name===writeTool.name).readOnly,false);
 assert.match(row.tools.find(t=>t.name===unknownTool.name).blockedReason,/未明确/);
 await assert.rejects(()=>f.manager.updateTools(row.id,{revision:row.revision,tools:[{name:writeTool.name,enabled:true}]}),/不能启用/);
 row=await f.manager.updateTools(row.id,{revision:row.revision,tools:[{name:readTool.name,enabled:true}]});
 assert.equal(row.lastTest,null);assert.equal(row.ready,false);
 row=await f.manager.test(row.id,{revision:row.revision});assert.equal(row.ready,true);
 const definitions=f.manager.definitions();assert.equal(definitions.length,1);assert.equal(definitions[0].connectorId,row.id);assert.deepEqual(definitions[0].inputSchema,readTool.inputSchema);
 const result=await f.manager.invoke(definitions[0].id,{query:'杯子',count:3},{revision:row.revision});
 assert.equal(result.status,'succeeded');assert.match(result.artifacts[0].body,/杯子/);
 assert.deepEqual(remote.calls.at(-1).payload.params.arguments,{query:'杯子',count:3});
 assert.equal(remote.calls.at(-1).options.headers['Mcp-Session-Id'],'session-test');
 assert.equal(remote.calls.at(-1).options.timeoutMs,20000);
 await assert.rejects(()=>f.manager.invoke(definitions[0].id,{query:'杯子',unapproved:'private'}),/未声明字段/);
 await assert.rejects(()=>f.manager.invoke(definitions[0].id,{count:3}),/缺少 query/);
});

test('configuration edits invalidate readiness and stale revisions cannot save or invoke',async()=>{
 const f=fixture({},transport());const ready=await enabledMcp(f),definition=f.manager.definitions()[0];
 const changed=await f.manager.save(ready.id,{...ready,name:'新名称'});
 assert.equal(changed.revision,ready.revision+1);assert.equal(changed.lastTest,null);assert.equal(changed.ready,false);
 await assert.rejects(()=>f.manager.save(ready.id,{...ready,name:'过期写入'}),/已变化/);
 await assert.rejects(()=>f.manager.test(ready.id,{revision:ready.revision}),/已变化/);
 await assert.rejects(()=>f.manager.invoke(definition.id,{query:'杯子'},{revision:ready.revision}),/测试|变化/);
});

test('remote schema or safety changes block invocation before tools/call',async()=>{
 const remote=transport(),f=fixture({},remote);await enabledMcp(f);const definition=f.manager.definitions()[0];
 const before=remote.calls.filter(c=>c.payload.method==='tools/call').length;
 readTool.annotations.destructiveHint=true;
 try{await assert.rejects(()=>f.manager.invoke(definition.id,{query:'杯子'}),/定义或只读声明已变化/);}finally{delete readTool.annotations.destructiveHint;}
 assert.equal(remote.calls.filter(c=>c.payload.method==='tools/call').length,before);
});

test('configuration change during remote invocation discards the result',async()=>{
 let release,entered;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const f=fixture({},transport({call:async()=>{entered();await gate;return {content:[{type:'text',text:'结果'}]};}}));
 const row=await enabledMcp(f),definition=f.manager.definitions()[0];
 const pending=f.manager.invoke(definition.id,{query:'杯子'});await started;
 await f.manager.save(row.id,{...row,enabled:false});release();
 await assert.rejects(()=>pending,/已变化|停用/);
});

test('failed tests never remain ready and tests cannot overwrite newer configurations',async()=>{
 let failRemote=false;const remote=transport({hook:async()=>{if(failRemote)throw new Error('private external error');}}),f=fixture({},remote);
 let row=await enabledMcp(f);failRemote=true;
 await assert.rejects(()=>f.manager.test(row.id,{revision:row.revision}),/MCP 测试失败/);
 row=f.manager.get(row.id);assert.equal(row.ready,false);assert.equal(row.lastTest.status,'failed');assert.equal(JSON.stringify(row).includes('private external error'),false);
 let release,entered;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const other=fixture({},transport({hook:async p=>{if(p.method==='tools/list'){entered();await gate;}}}));
 const created=await other.manager.save(null,mcpInput);const pending=other.manager.test(created.id,{revision:created.revision});await started;
 await other.manager.save(created.id,{...created,name:'变更后配置'});release();await assert.rejects(()=>pending,/已变化/);
 assert.equal(other.manager.get(created.id).lastTest,null);
});

test('each workspace owns its catalog and cannot invoke another workspace tool',async()=>{
 const first=fixture({},transport()),second=fixture({},transport());const row=await enabledMcp(first),definition=first.manager.definitions()[0];
 assert.equal(second.manager.view().connectors.length,0);
 assert.throws(()=>second.manager.get(row.id),/当前工作空间/);
 await assert.rejects(()=>second.manager.invoke(definition.id,{query:'杯子'}),/当前工作空间/);
});

test('HTTP connector reuses externalSkills state, field allowlist and current-test contract',async t=>{
 const previous=process.env.EXTERNAL_SECRET_CONNECTOR_TEST;process.env.EXTERNAL_SECRET_CONNECTOR_TEST='unit-test-key';t.after(()=>{if(previous===undefined)delete process.env.EXTERNAL_SECRET_CONNECTOR_TEST;else process.env.EXTERNAL_SECRET_CONNECTOR_TEST=previous;});
 const inputs=[];let needsInput=false;
 const f=fixture({}, {externalCall:async(c,input)=>{inputs.push({c,input});return needsInput?{...output,status:'needs_input',missing:['请输入事实']} :output;}});
 let row=await f.manager.save(null,{name:'分析服务',description:'验证资料',provider:'http',endpoint:'https://connector.example.com/run',secretEnv:'EXTERNAL_SECRET_CONNECTOR_TEST',timeoutMs:20000,inputFields:['goal','facts'],outputKey:'result',readOnly:true,enabled:true});
 assert.match(row.id,/^external_/);assert.equal(f.getData().externalSkills.length,1);assert.equal(f.getData().connectors,undefined);
 row=await f.manager.test(row.id,{revision:row.revision,input:{goal:'分析',facts:{count:3}}});assert.equal(row.ready,true);assert.equal(row.tools[0].name,'invoke');
 const definition=f.manager.definitions()[0];assert.equal(definition.id,row.id);assert.deepEqual(definition.inputSchema.properties.facts,{description:'仅发送任务中已有的 facts 资料'});
 await f.transaction(d=>{d.externalSkills[0].enabled=false;d.externalSkills[0].revision++;});
 assert.equal(f.manager.get(row.id).enabled,false);assert.equal(f.manager.definitions().length,0);
 const latest=f.manager.get(row.id);needsInput=true;
 await assert.rejects(()=>f.manager.test(latest.id,{revision:latest.revision,input:{goal:'分析'}}),/需要补充输入/);
 assert.equal(f.manager.get(row.id).lastTest.status,'failed');
});

test('legacy search remains a single source of truth and stores are not search connectors',async()=>{
 const original={provider:'tavily',enabled:true,revision:2,endpoint:'https://api.tavily.com/search',secretEnv:'',readOnlyConfirmed:true,lastTest:{status:'succeeded',revision:2}};
 const f=fixture({searchConfig:original,stores:[{id:'shop-1',enabled:true}]});
 assert.equal(f.manager.view().connectors.length,1);assert.equal(f.manager.get('search').transport,'http');assert.equal(f.manager.get('search').ready,true);
 let row=await f.manager.save('search',{...f.manager.get('search'),name:'公开网络',readOnly:true});assert.equal(f.getData().searchConfig.name,'公开网络');assert.equal(f.getData().searchConfig.revision,3);
 row=await f.manager.test('search',{revision:row.revision,query:'测试'});assert.equal(row.ready,true);
 const result=await f.manager.invoke('web.search',{query:'杯子'});assert.equal(result.status,'succeeded');assert.equal(f.getData().stores[0].id,'shop-1');
});

test('an older search test cannot overwrite a more recent failed test at the same config revision',async()=>{
 let release,entered,calls=0;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const f=fixture({searchConfig:{provider:'tavily',enabled:true,revision:2,endpoint:'https://api.tavily.com/search',secretEnv:'',readOnlyConfirmed:true}},{searchCall:async()=>{if(calls++===0){entered();await gate;return [{title:'旧测试结果',url:'https://example.com/a'}];}throw new Error('new request failed');}});
 const earlier=f.manager.test('search',{revision:2});const rejected=assert.rejects(()=>earlier,/变化|搜索测试失败/);await started;
 await assert.rejects(()=>f.manager.test('search',{revision:2}),/搜索测试失败/);release();await rejected;
 const row=f.manager.get('search');assert.equal(row.lastTest.status,'failed');assert.equal(row.ready,false);assert.equal(f.getData().searchHistory?.length||0,0);
});

test('MCP paginates tools/list and rejects repeated cursors and mismatched responses',async()=>{
 const base=transport(),calls=[];
 const client=await connectMcp(mcpInput,{request:async(u,p,o)=>{calls.push(p);if(p.method==='tools/list')return {value:{jsonrpc:'2.0',id:p.id,result:p.params.cursor?{tools:[writeTool]}:{tools:[readTool],nextCursor:'second'}}};return base.request(u,p,o);}});
 assert.equal((await client.listTools()).length,2);assert.equal(calls.at(-1).params.cursor,'second');
 const looping=await connectMcp(mcpInput,{request:async(u,p,o)=>p.method==='tools/list'?{value:{jsonrpc:'2.0',id:p.id,result:{tools:[],nextCursor:'same'}}}:base.request(u,p,o)});
 await assert.rejects(()=>looping.listTools(),/分页游标/);
 await assert.rejects(()=>connectMcp(mcpInput,{request:async()=>({value:{jsonrpc:'2.0',id:123,result:{protocolVersion:'2025-03-26'}}})}),/匹配/);
});

test('JSON and multiline SSE transport preserve safeguards and never follow redirects',async t=>{
 const hosts=process.env.AGENT_ALLOWED_HOSTS;process.env.AGENT_ALLOWED_HOSTS='connector.example.com';t.after(()=>{if(hosts===undefined)delete process.env.AGENT_ALLOWED_HOSTS;else process.env.AGENT_ALLOWED_HOSTS=hosts;});
 const resolve=async()=>[{address:'8.8.8.8',family:4}],payload={jsonrpc:'2.0',id:7,method:'tools/list'};
 const result=await requestIntegration(mcpInput.endpoint,payload,{resolve,fetch:async(u,o)=>{assert.equal(o.redirect,'error');return new Response('event: message\ndata: {"jsonrpc":"2.0",\ndata: "id":7,"result":{"tools":[]}}\n\n',{headers:{'content-type':'text/event-stream','mcp-session-id':'abc'}});}});
 assert.equal(result.value.id,7);assert.equal(result.session,'abc');
 await assert.rejects(()=>requestIntegration(mcpInput.endpoint,payload,{resolve:async()=>[{address:'127.0.0.1',family:4}],fetch:async()=>assert.fail('must not fetch private IP')}),/公网/);
 await assert.rejects(()=>requestIntegration('https://denied.example.com/mcp',payload,{resolve,fetch:async()=>assert.fail('must not fetch denied host')}),/域名/);
 await assert.rejects(()=>requestIntegration(mcpInput.endpoint,payload,{resolve,fetch:async()=>new Response('x'.repeat(256001))}),/256KB/);
});

test('argument validation applies nested structures, references and union types',()=>{
 const schema={type:'object',properties:{values:{type:'array',items:{$ref:'#/$defs/item'}}},required:['values'],additionalProperties:false,$defs:{item:{type:'object',properties:{label:{type:['string','null']}},required:['label'],additionalProperties:false}}};
 assert.deepEqual(validateToolArguments({values:[{label:null},{label:'a'}]},schema),{values:[{label:null},{label:'a'}]});
 assert.throws(()=>validateToolArguments({values:[{label:3}]},schema),/类型/);
 assert.throws(()=>validateToolArguments({values:[{wrong:'a'}]},schema),/缺少/);
});
