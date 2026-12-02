import test from 'node:test';
import assert from 'node:assert/strict';
import {runEmployee} from '../src/workforce/runtime.js';
import {validateEmployee,employeeReadiness,workforceView} from '../src/workforce/employees.js';
import {validateFlow,proposeFlow} from '../src/taskflows/planner.js';
import {availableFlowCapabilities,assignFlowCapability} from '../src/taskflows/catalog.js';
import {analyzeDecision} from '../src/taskflows/decision.js';

const def={id:'connector_tool_catalog',name:'目录查询',description:'查询公开商品目录',type:'connector',connectorId:'connector_catalog',toolName:'catalog.search',revision:3,version:3,readOnly:true,sideEffect:'remote-declared-read-only',inputSchema:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false},blockers:[],roleIds:[],requires:[]};
const employee={id:'employee-catalog',roleId:'research',name:'资料查询员',instructions:'按任务查阅资料',enabled:true,mode:'model',skillIds:[def.id],maxSteps:5,revision:1};
const result={status:'succeeded',summary:'已查询',missing:[],artifacts:[{title:'目录',body:'保温杯的公开参数',evidence:'测试目录'}],metrics:{}};
const call=query=>({message:{role:'assistant',tool_calls:[{id:'call-'+query,type:'function',function:{name:def.id,arguments:JSON.stringify({query})}}]}});

test('model employees see MCP argument schemas and pass only validated arguments plus pinned revision',async()=>{
 let turn=0;const invoked=[];
 const output=await runEmployee(employee,{}, {goal:'核对保温杯',facts:{private:true}},{definitions:[def],modelCall:async(_m,_messages,tools)=>{
  assert.deepEqual(tools[0].function.parameters,def.inputSchema);
  return turn++===0?call('保温杯'):turn===2?call('陶瓷杯'):{message:{role:'assistant',content:'根据两次实际查询整理结果。'}};
 },skillCall:async(id,input,options)=>{invoked.push({id,input,options});return result;}});
 assert.equal(output.status,'succeeded');assert.equal(invoked.length,2);assert.deepEqual(invoked[0].input,{query:'保温杯'});assert.deepEqual(invoked[0].options,{revision:3});
 assert.equal(output.trace.filter(t=>t.phase==='act').every(t=>t.configVersion===3),true);
 await assert.rejects(()=>runEmployee(employee,{}, {goal:'核对资料'},{definitions:[def],modelCall:async()=>({message:{role:'assistant',tool_calls:[{id:'bad',function:{name:def.id,arguments:'{"query":"a","facts":{"cost":1}}'}}]}}),skillCall:async()=>assert.fail('invalid args must not execute')}),/未声明字段/);
});

test('employees may equip only workspace connector definitions and become blocked after connector tests expire',()=>{
 const saved=validateEmployee({...employee,modelId:null},null,[],[def]);assert.equal(saved.skillIds[0],def.id);
 assert.throws(()=>validateEmployee({...employee,skillIds:['connector_tool_other']},null,[],[def]),/已实现/);
 assert.equal(employeeReadiness({...saved,mode:'skills'},[],[],[def]).ready,true);
 const stale={...def,blockers:['当前配置需要测试']};
 assert.equal(employeeReadiness({...saved,mode:'skills'},[],[],[stale]).ready,false);
 const view=workforceView({employees:[saved]},[],[],[def]);assert(view.skills.some(s=>s.id===def.id));
});

test('taskflow validation retains tool parameters, pins revisions and rejects stale or unsafe connectors',()=>{
 const proposal={name:'查询目录',rationale:'根据公开资料生成可验收清单',nodes:[{id:'lookup',title:'读取目录',objective:'查阅保温杯资料',acceptance:'交付实际查询结果',capability:def.id,toolInput:{query:'保温杯'},dependsOn:[]},{id:'summary',title:'汇总',objective:'核验结果',acceptance:'交付可审核的结果',capability:'result.compile',dependsOn:['lookup']}]};
 const settings={capabilityDefinitions:[def]};
 const saved=validateFlow(proposal,settings);assert.deepEqual(saved.nodes[0].toolInput,{query:'保温杯'});assert.equal(saved.nodes[0].connectorRevision,3);
 assert.equal(assignFlowCapability(def.id,[],null,'', [def]).executor,'skill');
 assert.throws(()=>validateFlow(saved,{capabilityDefinitions:[{...def,revision:4}]}),/版本已变化/);
 assert.throws(()=>validateFlow(saved,{capabilityDefinitions:[{...def,readOnly:false}]}),/未就绪|停用/);
 assert.throws(()=>validateFlow({...proposal,nodes:[{...proposal.nodes[0],toolInput:{fake:'a'}},proposal.nodes[1]]},settings),/缺少 query/);
});

test('planner receives ready connector definitions and preserves its selected concrete tool input',async()=>{
 const goal={text:'读取公开资料目录，并解释重要发现',messages:[],references:[],artifacts:[],version:1};
 const settings={maxNodes:12,maxCalls:24,parallel:3,capabilityDefinitions:[def]};
 const plan=await proposeFlow(goal,settings,{id:'model',revision:1},async(_model,messages)=>{
  const context=JSON.parse(messages[1].content);assert(context.availableCapabilities.some(t=>t.id===def.id&&t.inputSchema.required.includes('query')));
  return {message:{content:JSON.stringify({name:'查阅资料目录',rationale:'按公开目录记录提供依据',nodes:[{id:'lookup',title:'读取目录',objective:'查阅公开资料目录',acceptance:'保留实际查询结果',capability:def.id,toolInput:{query:'公开资料目录'},dependsOn:[]},{id:'summary',title:'汇总',objective:'汇总证据',acceptance:'可审核',capability:'result.compile',dependsOn:['lookup']}]})}};
 });
 const selected=plan.nodes.find(n=>n.capability===def.id);assert(selected);assert.equal(selected.connectorRevision,3);assert.deepEqual(selected.toolInput,{query:'公开资料目录'});
});

test('a user-selected taskflow executes its saved snapshot without asking a model to rediscover it',async()=>{
 const selected={id:'template-user',revision:4,name:'公开目录调查',description:'查询已连接目录后交付原始依据',nodes:[{id:'lookup',title:'读取目录',objective:'查阅公开目录',acceptance:'保留查询原文',capability:def.id,toolInput:{query:'保温杯'},connectorRevision:3,dependsOn:[]},{id:'summary',title:'汇总',objective:'汇总依据',acceptance:'可审阅',capability:'result.compile',dependsOn:['lookup']}]};
 const plan=await proposeFlow({text:'查阅目录里的保温杯',requestedTemplate:selected},{maxNodes:12,maxCalls:24,parallel:3,capabilityDefinitions:[def]},{id:'model'},async()=>assert.fail('an explicit template must not be guessed again'));
 assert.equal(plan.source,'template');assert.equal(plan.templateId,selected.id);assert.equal(plan.templateRevision,4);assert.deepEqual(plan.nodes.find(n=>n.capability===def.id).toolInput,{query:'保温杯'});
});

test('analysis autonomously selects MCP arguments, persists them and resumes real tool execution with revision',async()=>{
 const node={id:'analysis',title:'目录分析',objective:'基于真实资料给出建议'};
 const goal={text:'核对目录中保温杯的资料',flow:{nodes:[node,{id:'summary',status:'pending'}],calls:1,policy:{maxCalls:12},model:{id:'configured'},plan:{contract:{decision:{sources:'available'}}}}};
 const executed=[];
 const run=async()=>{
  const output=await analyzeDecision({goal,node,input:{observations:[]},toolCatalog:availableFlowCapabilities([def]),skillCall:async(id,input,options)=>{executed.push({id,input,options});return result;},modelCall:async(_model,messages)=>{
   const context=JSON.parse(messages[1].content);assert(context.tools.some(t=>t.id===def.id));
   return {message:{content:JSON.stringify(context.toolResults.length?{conclusion:'目录中已有保温杯资料。'}:{tool:{id:def.id,arguments:{query:'保温杯'}},why:'查证目录参数'})}};
  }});
  if(output.continueAnalysis)node.investigation=structuredClone(output.investigation);goal.flow.calls++;return output;
 };
 const planned=await run();assert.equal(planned.investigation.tool.connectorRevision,3);
 assert.deepEqual(planned.investigation.tool.arguments,{query:'保温杯'});
 await run();assert.deepEqual(executed,[{id:def.id,input:{query:'保温杯'},options:{revision:3}}]);
 const finished=await run();assert.equal(finished.status,'succeeded');assert.match(finished.artifacts[0].body,/保温杯/);
});

test('analysis workspace-only scope never exposes external connector tools',async()=>{
 const node={id:'analysis',title:'分析',objective:'只读空间资料'};
 const goal={text:'只使用工作空间资料',flow:{nodes:[node],calls:1,policy:{maxCalls:12},model:{id:'m'},plan:{contract:{decision:{sources:'workspace'}}}}};
 await assert.rejects(()=>analyzeDecision({goal,node,input:{observations:[]},toolCatalog:availableFlowCapabilities([def]),skillCall:async()=>assert.fail('scope must prevent call'),modelCall:async(_m,messages)=>{const c=JSON.parse(messages[1].content);assert(!c.tools.some(t=>t.id===def.id));return {message:{content:JSON.stringify({tool:{id:def.id,arguments:{query:'a'}}})}};}}),/未开放/);
});
