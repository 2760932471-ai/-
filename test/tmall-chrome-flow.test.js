import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {createTmallRelay} from '../src/browser/tmall-relay.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {tmallSearchUrl} from '../src/workforce/consumer-evidence.js';

const goalText='分析天猫花洒消费者的真实使用反馈，判断慕雅居现有花洒有没有值得升级的方向，给出判断依据和采购需要核实的事项。';
const product='https://detail.tmall.com/item.htm?id=131';
const review='装上第二天接头就开始渗水';
const reply=value=>({message:{content:JSON.stringify(value)}});

function pageResult({tool,args}){
 if(tool==='workbench_browser_release')return {released:true};
 const page={sessionId:args.sessionId,snapshotId:randomUUID(),observedAt:new Date().toISOString(),
  title:'手持花洒',url:args.entryUrl||product,text:'',controls:[],tables:[],blocked:''};
 if(args.reviewMode==='tmall_search')page.tables=[[['商品标题','天猫链接'],['手持花洒',product]]];
 else if(args.reviewMode==='tmall')page.controls=[{ref:'r0',label:'商品评价',actions:['click']}];
 else page.tables=[[['评价内容','SKU','日期'],[review,'单头','2026-12-08']]];
 return page;
}

for(const owner of [true,false])test(owner?
 'an imported model can replan a blocked selection without opening Tmall, even when a task tab is ready':
 'a separately authorized feedback task can replan with its own Chrome tab, without MCP registration',async t=>{
 const dir=await mkdtemp('/tmp/muyaju-chrome-flow-');
 t.after(()=>rm(dir,{force:true,recursive:true}));
 const secretEnv='MODEL_SECRET_MUYAJU_CHROME_TEST',previous=process.env[secretEnv];
 process.env[secretEnv]='test-only';
 t.after(()=>{if(previous===undefined)delete process.env[secretEnv];else process.env[secretEnv]=previous;});
 const relay=createTmallRelay({timeoutMs:3000}),calls=[],requests=[],tested=[];
 async function modelCall(model,messages){
  if(messages.length===1){tested.push(model.id);return reply('ok');}
  const ctx=JSON.parse(messages[1].content);
  calls.push(ctx);
  switch(ctx.phase){
   case 'selection_dispatch':return reply({fit:'high',reason:'先查接头的使用反馈',skills:[{id:'analysis.customer_feedback'}],reviewQuery:'花洒'});
   case 'browser_review_query':return reply({query:'花洒'});
   case 'browser_review_selection':return reply({ids:['t0']});
   case 'browser_decision':return reply({action:'click',ref:'r0',reason:'展开评价'});
   case 'analysis.customer_feedback':return reply({findings:[{conclusion:'出现渗水反馈',evidence:[{id:ctx.evidence[0].id,quote:review}]}]});
   case 'analysis.opportunity':return reply({
    decision:'verify',path:'upgrade',direction:'检查密封圈',scenario:'替换旧花洒',ownFit:'对照自有款接口',competitors:[],
    reasons:[{text:'有渗水反馈',citationIds:['q1']}],requirements:['验证连接密封'],supplyChecks:['核实密封圈成本'],limits:['仅为单条反馈']
   });
   default:throw Error('Unexpected phase '+ctx.phase);
  }
 }
 const factory=(path,{workspace})=>createPlatform(path,{workspace,modelCall,
  chromeForGoal:goalId=>relay.forWorkspace(workspace().id,goalId)});
 const manager=await createWorkspaceManager(dir,{factory});
 const source=await manager.get('default'),scope=await ensureMuyajuWorkspace(manager);
 const initial=await manager.get(scope.id);
 const model=await source.workforce.saveModel(null,{name:'分析',model:'gpt-6.3-astra',provider:'api',secretEnv,
  endpoint:'https://model.example.com/v1/chat/completions'});
 await source.workforce.testModel(model.id);
 await source.pump();

 const task=await initial.create({executionMode:'flow',text:owner?goalText:'只分析天猫花洒消费者的真实使用反馈，不要交给慕雅居选品负责人。',requestId:randomUUID()});
 for(let i=0;i<4;i++)await initial.pump();
 const blocked=initial.goals().find(g=>g.id===task.id);
 assert.equal(blocked.flow.status,'blocked');
 assert.equal(blocked.flow.model,null);
 assert.equal(blocked.flow.nodes[0].capability,owner?'analysis.product_styles':'browser.investigate');
 assert.equal(blocked.flow.nodes[0].status,'needs_input');

 await manager.close();
 // Simulate the upgrade. The original task and its blocked state survive restart.
 const restarted=await createWorkspaceManager(dir,{factory});
 t.after(()=>restarted.close());
 assert.equal((await restarted.importMuyajuModels()).chat,1);
 const target=await restarted.get(scope.id);
 const current=()=>target.goals().find(g=>g.id===task.id);
 assert.equal(current().flow.status,'blocked');
 assert.deepEqual(tested,[model.id]);
 assert.equal(calls.length,0);

 // Pair this task only. Drive the same exchange the Chrome client uses as each tool is requested.
 const client={clientId:randomUUID(),goalId:task.id,version:'1.10.0',visible:true};
 const poll=()=>relay.exchange(scope.id,{...client,action:'poll'});
 assert.equal((await poll()).ready,true);
 await target.action(task.id,{kind:'replan',expectedVersion:blocked.version});
 let done=false;
 async function run(){
  try{for(let i=0;i<10;i++)await target.pump();}
  finally{done=true;}
 }
 async function respond(){
  while(!done){
   const {request}=await poll();
   if(!request){await delay(5);continue;}
   requests.push(request);
   await relay.exchange(scope.id,{...client,action:'reply',requestId:request.requestId,value:pageResult(request)});
  }
 }
 await Promise.all([run(),respond()]);
 const g=current();
 const diagnostic=JSON.stringify([g.flow.status,g.flow.error,g.flow.nodes.map(n=>[n.capability,n.status,n.error])]);

 assert.equal(g.version,blocked.version+1);
 assert.equal(g.flow.model.model,'gpt-6.3-astra');
 assert.notEqual(g.flow.model.id,model.id);
 if(owner){
  assert.equal(g.assignedEmployeeId,selectionOwnerId);
  assert.equal(g.flow.plan.dispatch.workspaceId,scope.id);
  assert.equal(g.flow.status,'blocked',diagnostic);
  assert.match(g.flow.nodes[0].error,/业务资料/);
  assert.equal(!!g.flow.plan.dispatch.requiresTmall,false);
  assert(!g.flow.nodes.some(n=>n.capability==='browser.investigate'));
  assert.deepEqual(requests,[]);
  assert(!calls.find(c=>c.phase==='employee_proposal')?.availableResearch?.sources?.some(s=>s.id==='tmall'));
  // The same employee can still investigate a locally supplied, documented sample.
  const local=await target.create({executionMode:'flow',requestId:randomUUID(),
   text:'只用附件，做消费者洞察，判断自有款花洒是否值得升级，别查竞品'});
  await target.action(local.id,{kind:'inputs',expectedVersion:local.version,
   data:{table:{source:product,csv:'评价内容,问大家,SKU\n'+review+',,白色'}}});
  await run();
  const supplied=target.goals().find(x=>x.id===local.id);
  assert.equal(supplied.stage,'review',JSON.stringify(supplied.flow.nodes.map(n=>[n.status,n.error])));
  assert.equal(supplied.assignedEmployeeId,selectionOwnerId);
  assert.deepEqual(supplied.flow.nodes.map(n=>n.capability),['analysis.customer_feedback','analysis.opportunity','result.compile']);
  assert.equal(supplied.flow.nodes[0].assignment.employeeId,selectionOwnerId);
  assert(supplied.flow.nodes.slice(1).every(n=>!n.assignment.employeeId&&n.assignment.employeeName==='目标总控'));
  assert.equal(supplied.flow.plan.dispatch.muyajuProcess.path,'upgrade');
  const handoff=supplied.artifacts.find(a=>a.opportunity);
  assert.equal(handoff.opportunity.reasons[0].citations[0].quote,review);
  assert(handoff.body.includes(product));
  assert(handoff.body.includes('核实密封圈成本'));
  assert.deepEqual(requests,[]);
  return;
 }
 assert.equal(g.stage,'review',diagnostic);
 assert(!g.assignedEmployeeId);
 assert.equal(g.flow.plan.dispatch.workspaceId,undefined);
 assert.deepEqual(g.flow.nodes.map(n=>n.capability),['browser.investigate','analysis.customer_feedback','result.compile']);
 assert(g.flow.nodes.every(n=>!n.assignment.employeeId));
 assert.deepEqual(requests.map(r=>r.args.reviewMode||r.tool),['tmall_search','workbench_browser_release','tmall','workbench_browser_action','workbench_browser_release']);
 assert.equal(requests[0].args.entryUrl,tmallSearchUrl('花洒'));
 assert.equal(requests[2].args.entryUrl,product);
 assert.equal(requests[3].args.ref,'r0');
 assert.equal(requests[3].args.action,'click');
 assert.equal(requests[3].args.sessionId,requests[2].args.sessionId);
 assert.deepEqual(calls.find(c=>c.phase==='analysis.customer_feedback').evidence.map(e=>e.text),[review]);
 assert(g.artifacts.some(a=>a.body.includes(product)&&a.body.includes(review)));
});
