import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {browserTools} from '../src/browser/protocol.js';
import {basicFlow} from '../src/taskflows/planner.js';

async function setup(t,{afterSnapshot,maxCalls=24}={}){
 const dir=await mkdtemp('/tmp/browser-platform-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const key='MODEL_SECRET_BROWSER_TEST',old=process.env[key];process.env[key]='test-only';
 t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 const calls=[];
 const p=await createPlatform(dir,{modelCall:async(_model,messages)=>{
  const reply=value=>({message:{content:JSON.stringify(value)}});
  if(messages.length===1)return reply('connected');
  const ctx=JSON.parse(messages[1].content);
  if(ctx.templates)return reply(basicFlow({text:'浏览器采集后做市场趋势分析'}));
  if(ctx.phase==='browser_decision')return reply(ctx.page.text.includes('120')?
   {action:'finish',evidence:[{snapshotId:ctx.page.snapshotId,quote:'成交量 120'}]}:{action:'click',ref:'r0',reason:'运行查询'});
  if(ctx.phase==='analysis.market_trend'){
   assert(ctx.evidence.some(row=>row.text.includes('成交量 120')));
   const row=ctx.evidence.find(row=>row.text.includes('成交量 120'));
   return reply({findings:[{conclusion:'本次查询记录成交量120，基期未知。',evidence:[{id:row.id,quote:'成交量 120'}]}]});
  }
  assert.fail('unexpected model phase '+ctx.phase);
 },connectorRequest:async(_endpoint,payload)=>{
  const reply=result=>({value:{jsonrpc:'2.0',id:payload.id,result}});
  if(payload.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}}});
  if(payload.method==='notifications/initialized')return {value:null};
  if(payload.method==='tools/list')return reply({tools:browserTools});
  const {name,arguments:args}=payload.params;calls.push(name);
  if(name==='workbench_browser_release')return reply({content:[],structuredContent:{released:true}});
  const acted=name==='workbench_browser_action';
  const page={sessionId:args.sessionId,snapshotId:acted?'second':'first',url:'https://bi.example.com/report',title:'成交报表',
   text:acted?'成交量 120':'待查询',observedAt:new Date().toISOString(),blocked:'',tables:[],controls:[{ref:'r0',label:'查询',actions:['click']}]};
  if(!acted)await afterSnapshot?.();
  return reply({content:[],structuredContent:page});
 }});
 let connector=await p.connectors.save(null,{provider:'mcp',name:'大陆浏览器',endpoint:'https://browser.example.com/mcp',enabled:true,secretEnv:'',timeoutMs:20000});
 connector=await p.connectors.test(connector.id,{revision:connector.revision});
 connector=await p.connectors.updateTools(connector.id,{revision:connector.revision,tools:browserTools.map(tool=>({name:tool.name,enabled:true}))});
 await p.connectors.test(connector.id,{revision:connector.revision});
 const model=await p.workforce.saveModel(null,{name:'总控',provider:'api',model:'test',endpoint:'https://model.example.com/chat',secretEnv:key,timeoutMs:1000});
 await p.workforce.testModel(model.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id,maxCalls});
 return {p,calls,dir};
}

test('normal task dispatches MCP observation/action, supplies actual evidence to its analyst and persists trace',async t=>{
 const {p,calls,dir}=await setup(t);
 const goal=await p.create({executionMode:'flow',text:'浏览器采集后做市场趋势分析',requestId:'browser-test'});
 for(let i=0;i<7;i++)await p.pump();
 const done=p.goals().find(g=>g.id===goal.id);
 assert.equal(done.stage,'review',JSON.stringify(done.flow.nodes));
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_action','workbench_browser_release']);
 assert(done.artifacts.some(file=>file.skillId==='analysis.market_trend'));
 const run=p.run(done.flow.nodes.find(n=>n.capability==='browser.investigate').runId);
 assert(run.trace.some(row=>row.phase==='browser_action'));
 assert(done.flow.calls>=6,'nested model and browser invocations are charged');
 const restored=await createPlatform(dir);
 assert(restored.run(run.id).trace.some(row=>row.phase==='browser_observation'));
});

test('pausing during a page read stops subsequent decisions and releases the browser',async t=>{
 let release,opened;
 const reached=new Promise(resolve=>opened=resolve);
 const {p,calls}=await setup(t,{afterSnapshot:async()=>{opened();await new Promise(resolve=>release=resolve);}});
 const goal=await p.create({executionMode:'flow',text:'浏览器采集报表',requestId:'pause-browser'});
 const running=p.pump();await reached;
 await p.action(goal.id,{kind:'pause',expectedVersion:goal.version});release();await running;
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_release']);
 assert.notEqual(p.goals().find(g=>g.id===goal.id).stage,'review');
});

test('browser actions stop within the task budget with no complete delivery',async t=>{
 const {p,calls}=await setup(t,{maxCalls:4});
 const goal=await p.create({executionMode:'flow',text:'浏览器采集报表',requestId:'budget-browser'});
 for(let i=0;i<5;i++)await p.pump();
 const g=p.goals().find(g=>g.id===goal.id);
 assert(g.flow.calls<=4);assert.notEqual(g.stage,'review');
 assert(!calls.includes('workbench_browser_action'));
});
