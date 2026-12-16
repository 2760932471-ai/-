import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createWorkspaceManager} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {browserTools} from '../src/browser/protocol.js';
import {analysisMethodDefinitions,draftAnalysisMethod,publishAnalysisMethod} from '../src/workforce/analysis-methods.js';
import {runSelectionAnalysis,businessChecks} from '../src/workforce/selection-analysis.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {runProductPlanning} from '../src/workforce/product-planning.js';
const result=value=>({message:{content:JSON.stringify(value)}});
const reviews={source:'天猫导出',csv:'评价内容,问大家,SKU,昵称\n两天就漏水了,,白色,绝不应发送\n两天就漏水了,,白色,别的用户\n,接口能不能拆,白色,某客户\n很好清洗,,黑色,小明'};
const input={executionMode:'flow',text:'只用附件，做消费者洞察，判断自有款花洒是否值得升级，别查竞品'};
const method={name:'配件兼容性复核',purpose:'对照配件与现有接口规格',method:'逐项核对接口和配件尺寸，区分有证据的适配结论与待验证条件。',questions:['哪些规格可以互换？'],baseId:'analysis.product_styles'};
const card={decision:'verify',path:'upgrade',direction:'核查接口密封圈',scenario:'家用花洒更换',ownFit:'对照现有款',competitors:[],
 reasons:[{text:'有漏水反馈',citationIds:['q1']}],requirements:['验证连接处密封'],supplyChecks:['核实成本和交期'],limits:['样本有限']};
const product={productName:'替换花洒',sku:'A',facts:['黄铜接口','附密封圈'],confirmed:true,source:'采购样品确认单'};
async function setup(t,options={}){
 const dir=await mkdtemp('/tmp/muyaju-dispatch-');t.after(()=>rm(dir,{force:true,recursive:true}));
 const secretEnv='MODEL_SECRET_MUYAJU_TRIAL',previous=process.env[secretEnv];
 process.env[secretEnv]='local-mock';
 t.after(()=>{if(previous===undefined)delete process.env[secretEnv];else process.env[secretEnv]=previous;});
 const calls=[],requests=[];
 const factory=(path,context)=>createPlatform(path,{...context,modelCall:async(_model,messages)=>{
  if(messages.length===1)return result('ok');
  const c=JSON.parse(messages[1].content);
  calls.push(c);
  if(c.templates)return result(basicFlow({text:c.goal}));
  if(c.phase==='selection_dispatch')return result(await options.dispatch?.(c)||{fit:'high',reason:'我方商品升级，先看实际使用问题。',skills:[{id:'analysis.customer_feedback',question:'是否有持续漏水反馈？'}]});
  if(c.phase==='growth_probes')return result(options.challenge?.(c)||{checks:c.cases.map(row=>({id:row.id,
   state:row.objection?'withdraw':row.rows[0]?.fields?.[0]?.[1]||row.rows[0]?.excerpt?'checkable':'insufficient',reason:'依据可核对的规格与原始凭证作出判断'}))});
  if(c.phase==='goal_review'){
   if(options.review)return result(await options.review(c,_model));
   const refs=c.evidence.map(e=>e.ref);
   return result({state:'enough',reason:'本次资料中的接口记录足以说明所列规格。',refs,
    publication:{approve:true,benefit:'准确区分原表中的接口尺寸和配件对应关系',reason:'有可复核的规格证据，方法和职责可重复使用。',scope:'只核对有出处的接口规格，不能推断实物性能',refs}});
  }
  if(c.phase==='analysis_method_design')return result(method);
  if(c.phase==='browser_review_query')return result({query:options.term||'花洒'});
  if(c.phase==='browser_review_selection')return result({ids:[options.forged?'not-a-candidate':'t0']});
  if(c.phase==='browser_decision'&&c.page.url==='https://bi.example.com/')return result({action:'finish',reason:'核对两期交易额',evidence:[{snapshotId:c.page.snapshotId,quote:'本期成交额 60 元'}]});
  if(c.phase==='browser_decision')return result({action:'click',ref:'r0',reason:'打开评价'});
  if(c.phase==='analysis.opportunity')return result(card);
  if(c.phase.startsWith('planning.'))return result({sections:[{title:c.phase,text:'展示黄铜接口',factQuotes:['黄铜接口']}],issues:[],pending:[]});
  if(c.phase.startsWith('analysis.')){
   await options.beforeAnalysis?.(c);
   const evidence=c.evidence[0];
   return result({findings:[{conclusion:'核对接口',evidence:[{id:evidence.id,quote:options.invalid?'伪造引文':evidence.text.slice(0,20)}],limitations:['样本有限']}]});
  }
  throw Error('未知调用 '+c.phase);
 },connectorRequest:async(endpoint,payload)=>{
  const reply=value=>({value:{jsonrpc:'2.0',id:payload.id,result:value}});
  if(payload.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}}});
  if(payload.method==='notifications/initialized')return {value:null};
  if(payload.method==='tools/list')return reply({tools:browserTools});
  const {name,arguments:args}=payload.params;requests.push({name,args});
  if(options.worker)return reply({content:[],structuredContent:await options.worker.call(name,args)});
  if(name==='workbench_browser_release')return reply({content:[],structuredContent:{released:true}});
  const clicked=name==='workbench_browser_action';
  return reply({content:[],structuredContent:{sessionId:args.sessionId,snapshotId:clicked?'end':'initial',
   url:args.entryUrl||'https://detail.tmall.com/item.htm?id=131',title:'花洒',text:'账号名不能发送，商品宣传绝不漏水',observedAt:new Date().toISOString(),
   controls:[{ref:'r0',label:'商品评价',actions:['click']}],tables:clicked?[[['评价内容','SKU','日期'],['用了两天就漏水了','白色','周一']]]:[],
   blocked:'',...(args.entryUrl==='https://bi.example.com/'?{text:'上期成交额 30 元，本期成交额 60 元'}:{}),...(args.reviewMode==='tmall_search'?{tables:[[['商品标题','天猫链接'],['单头花洒','https://detail.tmall.com/item.htm?id=131&user=hidden'],['仿造链接','https://example.com/item.htm?id=99']]]}:{}),
   ...(args.entryUrl==='https://detail.tmall.com/'?{}:options.page?.(clicked))}});
 }});
 const manager=await createWorkspaceManager(dir,{factory});
 const scope=await manager.save(null,{name:'慕雅居',employeeBindings:[selectionOwnerId]});
 const configure=async id=>{
  const p=await manager.get(id);
  const model=await p.workforce.saveModel(null,{name:'分析',model:'test',provider:'api',secretEnv,endpoint:'https://model.example.com/v1/chat/completions',timeoutMs:5000});
  await p.workforce.testModel(model.id);await p.pump();
  await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id});
  return p;
 };
 const p=await configure(scope.id);
 async function connect(){
  let node=await p.connectors.save(null,{provider:'mcp',name:'浏览器',endpoint:'https://browser.example.com/mcp',enabled:true,secretEnv:'',timeoutMs:20000});
  node=await p.connectors.test(node.id,{revision:node.revision});
  node=await p.connectors.updateTools(node.id,{revision:node.revision,tools:browserTools.map(tool=>({name:tool.name,enabled:true}))});
  await p.connectors.test(node.id,{revision:node.revision});
  const site=await p.connectors.save(null,{name:'天猫商品页',provider:'browser',scope:'website.read',executorId:node.id,endpoint:'https://detail.tmall.com/',enabled:true});
  await p.connectors.test(site.id,{revision:site.revision});
  if(options.bi){
   const bi=await p.connectors.save(null,{name:'店铺BI',provider:'browser',scope:'website.read',executorId:node.id,endpoint:'https://bi.example.com/',enabled:true});
   await p.connectors.test(bi.id,{revision:bi.revision});
  }
  if(options.search){
   const search=await p.connectors.save(null,{name:'天猫搜索',provider:'browser',scope:'website.read',executorId:node.id,endpoint:'https://list.tmall.com/',enabled:true});
   await p.connectors.test(search.id,{revision:search.revision});
  }
  requests.length=0;
  return site;
 }
 return {p,manager,scope,configure,calls,requests,connect,dir,factory};
}
async function run(p,task=input,table=reviews){
 const g=await p.create({...task,requestId:crypto.randomUUID()});
 if(table)await p.action(g.id,{kind:'inputs',expectedVersion:g.version,data:{table}});
 return drain(p,g.id);
}
async function drain(p,id){
 for(let i=0;i<12;i++)await p.pump();
 return p.goals().find(row=>row.id===id);
}
const diagnostic=g=>JSON.stringify([g.flow.status,g.flow.error,g.flow.nodes.map(n=>[n.capability,n.status,n.error])]);

test('an exclusive job follows the workspace id through rename, never the display name',async t=>{
 const {p,configure,manager,scope,dir,factory}=await setup(t);
 const other=await configure('default');
 assert.equal(p.flows.view().employees.filter(e=>e.id===selectionOwnerId).length,1);
 assert(!other.flows.view().employees.some(e=>e.id===selectionOwnerId));
 await assert.rejects(other.create({...input,requestId:'cross-scope',assignedEmployeeId:selectionOwnerId}),/当前空间/);
 await assert.rejects(manager.save(null,{name:'另一个',employeeBindings:[selectionOwnerId]}),/其他工作空间/);
 const changed=await manager.save(scope.id,{name:'家居',revision:scope.revision});
 assert.equal(p.flows.view().employees[0].workspaceName,'家居');
 const fake=await manager.save(null,{name:'慕雅居'});
 assert(!(await manager.get(fake.id)).flows.view().employees.some(e=>e.id===selectionOwnerId));
 const reloaded=await createWorkspaceManager(dir,{factory});
 assert.equal((await reloaded.get(scope.id)).flows.view().employees[0].id,selectionOwnerId);
 await manager.save(scope.id,{...changed,employeeBindings:[]});
 assert(!p.flows.view().employees.some(e=>e.id===selectionOwnerId));
});

test('dispatch uses only relevant skills, binds the actual steps and reports a cited opportunity',async t=>{
 const {p,calls,requests,configure}=await setup(t);
 const g=await run(p);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.equal(g.assignedEmployeeId,selectionOwnerId);
 assert.deepEqual(g.flow.nodes.map(n=>n.capability),['analysis.customer_feedback','analysis.opportunity','result.compile']);
 assert.equal(g.flow.nodes[0].assignment.employeeId,selectionOwnerId);
 assert(g.flow.nodes.slice(1).every(n=>n.assignment.employeeId===null&&n.assignment.employeeName==='目标总控'));
 const check=calls.find(c=>c.phase==='analysis.opportunity');
 assert(!check.employeeProfile);
 assert.equal(g.flow.plan.dispatch.muyajuProcess.path,'upgrade');
 const row=calls.find(c=>c.phase==='analysis.customer_feedback');
 assert.equal(row.sampleScope.reviews,2);assert.equal(row.sampleScope.questions,1);assert.equal(row.sampleScope.duplicates,1);
 assert(!JSON.stringify(row).includes('绝不应发送'));
 assert.equal(requests.length,0);assert(g.artifacts.some(a=>a.opportunity&&a.body.includes('两天就漏水了')));
 const other=await configure('default');
 const standalone=await run(other,{...input,text:'只用附件做消费者洞察'});
 assert.equal(standalone.stage,'review',diagnostic(standalone));
 assert(!standalone.assignedEmployeeId);
 assert.equal(standalone.flow.nodes[0].assignment.employeeName,'目标总控');
 assert(!JSON.stringify(standalone).includes(selectionOwnerId));
});

test('consumer insight calls the registered browser, reads the bound item and suppresses page identities',async t=>{
 const {p,connect,calls,requests}=await setup(t);
 await connect();
 const g=await run(p,{...input,text:'请到天猫做消费者洞察 https://detail.tmall.com/item.htm?id=131&spm=ignore'},null);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.deepEqual(requests.map(x=>x.name),['workbench_browser_snapshot','workbench_browser_action','workbench_browser_release']);
 assert.equal(requests[0].args.entryUrl,'https://detail.tmall.com/item.htm?id=131');
 assert.equal(requests[0].args.reviewMode,'tmall');
 const reading=calls.find(c=>c.phase==='analysis.customer_feedback');
 assert.equal(reading.evidence[0].text,'用了两天就漏水了');
 assert(!JSON.stringify(calls).includes('账号名不能发送'));
 assert.match(g.artifacts.find(a=>a.skillId).body,/id=131/);
});

test('failed browser never substitutes product descriptions, review export can resume in place',async t=>{
 const {p,connect,calls}=await setup(t,{page:()=>({blocked:'请完成登录'})});await connect();
 let g=await run(p,{...input,text:'分析天猫评论 https://detail.tmall.com/item.htm?id=131'},null);
 assert.equal(g.flow.status,'blocked',diagnostic(g));assert.match(g.flow.nodes[0].error,/登录/);
 assert(!calls.some(row=>row.phase==='analysis.customer_feedback'));
 await p.action(g.id,{kind:'inputs',expectedVersion:g.version,data:{table:reviews}});
 g=await drain(p,g.id);
 assert.equal(g.stage,'review',diagnostic(g));
 assert(g.artifacts.some(a=>a.skillId&&a.body.includes('两天就漏水了')));
});

test('product planning reuses the same opportunity, waits for a human supply response and respects scope',async t=>{
 const {p,calls}=await setup(t);
 let g=await run(p,{...input,text:'用附件评价做花洒选品，再做产品策划，只做主图和详情页，不做视频或SKU'});
 assert.equal(g.flow.status,'blocked',diagnostic(g));
 const opportunity=g.artifacts.find(a=>a.opportunity);
 assert(opportunity,diagnostic(g));
 assert(!calls.some(row=>row.phase.startsWith('planning.')));
 await p.action(g.id,{kind:'inputs',expectedVersion:g.version,data:{copyBrief:{...product,opportunityId:opportunity.id}}});
 g=await drain(p,g.id);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.equal(calls.filter(row=>row.phase==='analysis.customer_feedback').length,1);
 assert.deepEqual(calls.filter(row=>row.phase.startsWith('planning.')).map(c=>c.phase).sort(),['planning.detail','planning.main','planning.position','planning.review']);
 assert.equal(g.artifacts.filter(a=>a.opportunity&&a.status!=='superseded').length,1);
 assert(calls.find(c=>c.phase==='planning.position').opportunity);
 assert(!JSON.stringify(calls.filter(c=>c.phase.startsWith('planning.'))).includes('绝不应发送'));
 assert(!g.flow.nodes.some(n=>n.capability.startsWith('image.')));
});

test('low fit creates a real scoped analysis skill after a successful trial, reuse and revision keep the original',async t=>{
 const trace=[];
 const {p,manager,configure,scope,dir,factory}=await setup(t,{dispatch:c=>{
  trace.push(c.methods);
  const existing=c.methods.find(m=>m.name===method.name);
  if(existing&&!c.createOrAdapt)return {fit:'high',reason:'有已验证的核查方法',skills:[{id:existing.id}]};
  return {fit:'low',reason:'需要核对接口，并非标准款式分析。',skills:[],adaptedMethod:existing?{...method,method:'先统一接口口径，再核对材料与配件的对应关系，无法判定时保留疑问。'}:method};
 }});
 const table={csv:'配件,接口\n金属软管,G1/2',source:'我方规格册'};
 await priorTrial(p,{...input,text:'只用附件做选品分析，重点看配件和接口的兼容性'});
 let g=await run(p,{...input,text:'只用附件做选品分析，重点看配件和接口的兼容性'},table);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.equal(g.flow.plan.dispatch.fit,'low');assert(!g.assignedEmployeeId);
 const active=()=>p.workforce.view().skills.find(x=>x.type==='analysis_method');
 const first=active();
 assert(first,diagnostic(g));
 assert.equal(first.version,1);assert.equal(first.name,method.name);assert.equal(first.baseId,'analysis.product_styles');
 assert.equal(first.readOnly,true);
 assert.equal(g.flow.nodes[0].capability,first.id);
 const reused=await run(p,{...input,text:'用「配件兼容性复核」分析附件'},table);
 assert.equal(reused.stage,'review',diagnostic(reused));
 assert.equal(reused.flow.nodes[0].capability,first.id);assert.equal(reused.flow.nodes[0].methodVersion,1);
 await priorTrial(p,{...input,text:'修订技能「配件兼容性复核」，先统一接口口径后再看材料'});
 const revised=await run(p,{...input,text:'修订技能「配件兼容性复核」，先统一接口口径后再看材料'},table);
 assert.equal(revised.stage,'review',diagnostic(revised));
 assert.equal(active().version,2);assert.equal(active().id,first.id);
 assert.equal(active().history[0].method,first.method);assert.notEqual(active().method,first.method);
 assert(p.workforce.view().skills.find(x=>x.id==='analysis.product_styles'&&x.version===1));
 const runInfo=await p.workforce.runSkill(first.id,{goal:'核查接口',table});
 await p.pump();
 assert.equal(p.run(runInfo.id).status,'succeeded');
 assert.equal(p.run(runInfo.id).result.artifacts[0].methodVersion,2);
 const worker={name:'接口分析员',mode:'skills',roleId:'analysis',enabled:true,instructions:'独立核查试跑表',skillIds:[first.id],maxSteps:3};
 const specialist=await p.workforce.saveEmployee(null,worker);
 const trial=await p.workforce.testEmployee(specialist.id);
 await p.pump();
 const completed=p.run(trial.id);
 assert.equal(completed.status,'succeeded',completed.error||completed.result?.summary);
 assert.equal(completed.result.artifacts[0].methodVersion,2);
 assert.equal(completed.result.artifacts[0].skillId,first.id);
 const other=await configure('default');
 await assert.rejects(other.workforce.saveEmployee(null,worker),/只能装配/);
 assert(!other.workforce.view().skills.some(x=>x.id===first.id));
 await assert.rejects(other.workforce.runSkill(first.id,{goal:'read',table}),/当前工作空间/);
 const loaded=await createWorkspaceManager(dir,{factory});
 assert.equal((await loaded.get(scope.id)).workforce.view().skills.find(s=>s.id===first.id).version,2);
 assert(!trace[1].some(s=>s.id===first.id));assert(trace[2].some(s=>s.id===first.id));assert.equal(manager.list().length,2);
});

test('an explicit new method runs only in the task until a checked citation succeeds',async t=>{
 const {p}=await setup(t,{invalid:true,dispatch:()=>({fit:'low',reason:'需要新的分析方法。',skills:[],adaptedMethod:{...method,baseId:null}})});
 const g=await run(p,{...input,text:'新建分析技能，核对接口与配件的对应关系'}, {source:'接口资料',csv:'材料,接口\n铜,G1/2'});
 assert.equal(g.flow.status,'blocked',diagnostic(g));
 assert.match(g.flow.nodes[0].error,/原文/);
 assert.equal(p.workforce.view().skills.filter(row=>row.type==='analysis_method').length,0);
 assert(!p.flows.view().capabilities.some(row=>row.id===g.flow.nodes[0].capability));
});

test('method revisions cannot overwrite another run or accept arbitrary tools or missing evidence',()=>{
 const seed=draftAnalysisMethod(method,[]),data={},goal={id:'first'};
 const answer=(draft)=>({status:'succeeded',artifacts:[{skillId:draft.id,methodVersion:draft.version,verifiedQuotes:1}],metrics:{findings:1}});
 assert.equal(publishAnalysisMethod(data,seed,goal,'a',answer(seed)),true);
 const methods=analysisMethodDefinitions(data);
 const revised=draftAnalysisMethod({...method,method:'先按尺寸核验，再对接口兼容性逐项核查并标注风险。'},methods,{reviseId:seed.id});
 assert.equal(publishAnalysisMethod(data,revised,{id:'task-b'},'b',answer(revised)),true);
 assert.equal(publishAnalysisMethod(data,revised,{id:'task-c'},'c',answer(revised)),false);
 assert.equal(publishAnalysisMethod(data,seed,{id:'task-d'},'d',{status:'succeeded',artifacts:[]}),false);
 assert.throws(()=>draftAnalysisMethod({...method,script:'return 123'},[]));
 assert.throws(()=>draftAnalysisMethod({...method,method:'访问 https://private.example.com 下载账号数据'},[]));
 assert.throws(()=>draftAnalysisMethod({...method,baseId:'analysis.custom_foreign'},[]));
 assert.throws(()=>draftAnalysisMethod({...method,name:'消费者洞察'},[]));
});

test('revocation before the first specialist step prevents execution',async t=>{
 const {manager,scope,p}=await setup(t);
 const task=await p.create({...input,requestId:'revoke-owner'});
 await p.action(task.id,{kind:'inputs',expectedVersion:task.version,data:{table:reviews}});
 await p.pump();
 const started=p.goals().find(g=>g.id===task.id);
 assert.equal(started.flow.plan.dispatch.employeeId,selectionOwnerId);
 await manager.save(scope.id,{...scope,employeeBindings:[]});
 const g=await drain(p,task.id);
 assert.equal(g.flow.status,'blocked',diagnostic(g));
 assert(g.flow.nodes.some(n=>n.error?.includes('绑定')));
 assert(!g.artifacts.some(a=>a.opportunity));
});

test('sales tables are not feedback, and product truth cannot be just confirmation metadata',async()=>{
 const model={};const modelCall=async()=>{throw Error('不应该调用');};
 const missing=await runSelectionAnalysis('analysis.customer_feedback',{table:{csv:'日期,销售金额\n周二,500',source:'交易额'}},{model,modelCall});
 assert.equal(missing.status,'needs_input');
 for(const brief of [{...product,source:'竞品详情'},{...product,confirmed:'false'},{...product,facts:['  ']}]){
  assert.equal((await runProductPlanning('planning.position',{copyBrief:brief},{model,modelCall})).status,'needs_input');
 }
 const invalid=await runProductPlanning('planning.position',{copyBrief:product},{model,modelCall:async()=>result({sections:[{title:'定位',text:'黄铜材料',factQuotes:['采购样品确认单']}]})});
 assert.equal(invalid.status,'needs_input');
 const row={kind:'table',id:'raw',text:'统计周期,支付金额,支付买家数,价格带\n当月,240,12,20-30\n上月,220,0,20-30'};
 const facts=businessChecks('analysis.market_trend',[row])[0];
 assert.equal(facts.averagePerBuyer.length,1);assert.equal(facts.averagePerBuyer[0].averagePerBuyer,20);
});

test('procurement may commission selected planning branches later without another analysis',async t=>{
 const {p,calls}=await setup(t);
 let g=await run(p);
 const opportunity=g.artifacts.find(a=>a.opportunity);
 const add={kind:'inputs',expectedVersion:g.version,data:{copyBrief:{...product,opportunityId:opportunity.id}},planningOutputs:['main','sku']};
 await assert.rejects(p.action(g.id,{...add,data:{copyBrief:{...product,opportunityId:'from-other-task'}}}),/机会单/);
 await p.action(g.id,add);
 g=await drain(p,g.id);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.equal(calls.filter(row=>row.phase==='analysis.opportunity').length,1);
 assert.equal(calls.filter(row=>row.phase==='analysis.customer_feedback').length,1);
 assert.deepEqual(calls.filter(row=>row.phase.startsWith('planning.')).map(c=>c.phase).sort(),['planning.main','planning.position','planning.review','planning.sku']);
 assert.equal(g.artifacts.filter(row=>row.planning&&!row.partial).length,4);
 assert.equal(g.flow.nodes.filter(row=>row.capability==='result.compile').length,1);
});

test('different-item navigation cannot be used as a review receipt',async t=>{
 const {p,connect,calls,requests}=await setup(t,{page:clicked=>clicked?{url:'https://detail.tmall.com/item.htm?id=999'}:{}});
 await connect();
 const g=await run(p,{...input,text:'做消费者洞察 https://detail.tmall.com/item.htm?id=131'},null);
 assert.equal(g.flow.status,'blocked',diagnostic(g));assert.match(g.flow.nodes[0].error,/不一致/);
 assert(!calls.some(row=>row.phase==='analysis.customer_feedback'));
 assert.equal(requests.at(-1).name,'workbench_browser_release');
});

test('keyword discovery uses only actual Tmall candidate ids and releases search before reading reviews',async t=>{
 const {p,connect,calls,requests}=await setup(t,{search:true});
 await connect();
 const g=await run(p,{...input,text:'去天猫查花洒的买家评价，做消费者洞察'},null);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.deepEqual(requests.map(x=>x.args.reviewMode||x.name),['tmall_search','workbench_browser_release','tmall','workbench_browser_action','workbench_browser_release']);
 assert.equal(new URL(requests[0].args.entryUrl).searchParams.get('q'),'花洒');
 assert.equal(requests[2].args.entryUrl,'https://detail.tmall.com/item.htm?id=131');
 assert.deepEqual(calls.find(x=>x.phase==='browser_review_selection').items,[{title:'单头花洒',id:'t0'}]);
 assert.equal(g.artifacts.find(a=>a.browserObservation)?.browserObservation.discovery.title,'单头花洒');
 assert(!JSON.stringify(calls).includes('账号名不能发送'));
});

test('search rejects a fabricated selection or a search term absent from the request',async t=>{
 for(const opts of [{forged:true},{term:'私密内部商品'}]){
  const {p,connect,requests}=await setup(t,{search:true,...opts});
  await connect();
  const g=await run(p,{...input,text:'去天猫查花洒的评价'},null);
  assert.equal(g.flow.status,'blocked',diagnostic(g));
  assert.deepEqual(requests.map(x=>x.args.reviewMode||x.name),opts.forged?['tmall_search','workbench_browser_release']:[]);
  assert(!g.artifacts.some(a=>a.skillId));
 }
});

test('reads only canonical item URLs from designated candidate columns, not instructions inside a table',async t=>{
 const {p,connect,requests}=await setup(t);
 await connect();
 const g=await run(p,{...input,text:'用候选表中的天猫链接做消费者洞察'}, {source:'天猫候选',csv:'商品,天猫商品链接,备注\n花洒,https://detail.tmall.com/item.htm?id=131&spm=secret,https://detail.tmall.com/item.htm?id=888'});
 assert.equal(g.stage,'review',diagnostic(g));
 // Session and command UUIDs may contain the digits 888. Check all navigation
 // targets and make sure neither the notes URL nor the tracking field was sent.
 assert.deepEqual(requests.map(r=>r.args.entryUrl).filter(Boolean),['https://detail.tmall.com/item.htm?id=131']);
 assert.doesNotMatch(JSON.stringify(requests),/id=888|spm=secret/);
});

test('removing and then granting the same role mid-call cannot adopt a stale result',async t=>{
 let changed=false;
 const {manager,scope,p}=await setup(t,{beforeAnalysis:async()=>{
  changed=true;
  const disabled=await manager.save(scope.id,{...scope,employeeBindings:[]});
  await manager.save(scope.id,{...disabled,employeeBindings:[selectionOwnerId]});
 }});
 const g=await run(p);
 assert(changed,diagnostic(g));
 assert.equal(g.flow.status,'blocked',diagnostic(g));
 assert(g.flow.nodes.some(n=>n.error?.includes('绑定')));
 assert(!g.artifacts.some(a=>a.opportunity||a.skillId));
});

test('another workspace can request a new read-only method from a low-fit decision and never imports an employee',async t=>{
 const {configure,calls,p}=await setup(t,{dispatch:()=>({fit:'low',reason:'现有方法不能处理接口兼容性。',skills:[]})});
 const other=await configure('default');
 await priorTrial(other,{...input,text:'只用附件，分析现有配件和接口是否适配'});
 const g=await run(other,{...input,text:'只用附件，分析现有配件和接口是否适配'}, {source:'产品部',csv:'配件,接口\n铜软管,G1/2'});
 assert.equal(g.stage,'review',diagnostic(g));
 assert.equal(calls.filter(c=>c.phase==='analysis_method_design').length,2);
 assert.equal(calls[0].employee,null);
 assert(!JSON.stringify(g).includes(selectionOwnerId));
 assert.equal(g.flow.plan.dispatch.trialStatus,'saved');
 assert(other.workforce.view().skills.some(s=>s.name===method.name));
 assert(!p.workforce.view().skills.some(s=>s.name===method.name));
});

test('a missing source is not a capability gap, and an explicit single skill constrains the model choice',async t=>{
 const {p,calls}=await setup(t,{dispatch:()=>({fit:'high',reason:'取用市场分析。',skills:[{id:'analysis.market_competition'},{id:'analysis.product_styles'}]})});
 const g=await run(p,{...input,text:'只做市场趋势分析，不需要竞品调研，不要联网'},null);
 assert.equal(g.flow.status,'blocked',diagnostic(g));
 assert.deepEqual(g.flow.nodes.map(n=>n.capability),['analysis.market_trend','result.compile']);
 assert.equal(g.flow.plan.dispatch.fit,'partial',JSON.stringify(calls[0].knowledgeMatches));assert(!g.assignedEmployeeId);
 assert(!calls.some(c=>c.phase==='analysis_method_design'));
 assert(!p.workforce.view().skills.some(s=>s.type==='analysis_method'));
});

test('each business analysis launches on its own from an ordinary task and uses its actual table',async t=>{
 const {p,calls}=await setup(t,{dispatch:ctx=>({fit:'high',reason:'单项分析',skills:[{id:ctx.methods.find(row=>ctx.goal.includes(row.name)).id}]})});
 const rows=[
  ['analysis.market_trend','市场趋势分析','交易额,买家数\n20,2'],
  ['analysis.market_competition','市场竞争分析','店铺,商品\n甲店,花洒'],
  ['analysis.keyword_demand','关键词需求分析','搜索词,搜索人数\n低水压,30'],
  ['analysis.product_styles','品类款式分析','归属,SKU,配件\n自有,蓝色,卡扣']
 ];
 for(const [id,label,csv] of rows){
  const g=await run(p,{...input,text:'仅做'+label+'，不联网'},{source:'内部表',csv});
  assert.equal(g.stage,'review',diagnostic(g));
  assert.equal(g.assignedEmployeeId,selectionOwnerId);
  assert.deepEqual(g.flow.nodes.map(n=>n.capability),[id,'result.compile']);
  const read=calls.find(c=>c.phase===id);
  assert.equal(read.evidence[0].text,csv);assert.equal(read.businessChecks.length,1);
  assert.equal(g.artifacts.filter(a=>a.skillId===id).length,1);
 }
});

test('a product-planning template is scoped to the commissioned deliverables',async t=>{
 const {p,calls}=await setup(t);
 const g=await p.create({executionMode:'flow',templateId:'product-planning',templateRevision:1,text:'为花洒做产品策划，仅要详情页和 SKU，不做视频',requestId:'partial-commission'});
 await p.action(g.id,{kind:'inputs',expectedVersion:g.version,data:{copyBrief:product}});
 const final=await drain(p,g.id);
 assert.equal(final.stage,'review',diagnostic(final));
 assert.deepEqual(calls.filter(c=>c.phase?.startsWith('planning.')).map(c=>c.phase).sort(),['planning.detail','planning.position','planning.review','planning.sku']);
});

test('a pre-task connection probe checks the intended item without retaining its query or claiming that a review was found',async t=>{
 const {p,connect,requests}=await setup(t);
 const site=await connect();
 const checked=await p.connectors.test(site.id,{revision:site.revision,query:'https://detail.tmall.com/item.htm?id=101&spm=drop-this'});
 assert.equal(checked.ready,true);
 assert.equal(requests[0].args.reviewMode,'tmall');
 assert.equal(requests[0].args.entryUrl,'https://detail.tmall.com/item.htm?id=101');
 assert.match(checked.lastTest.message,/首屏尚未读到评论/);
 assert(!/id=101|drop-this/.test(JSON.stringify(checked)));
 await assert.rejects(p.connectors.test(site.id,{revision:site.revision,query:'https://example.com/item.htm?id=101'}),/商品详情链接/);
 assert.equal(requests.filter(r=>r.name==='workbench_browser_snapshot').length,1);
});

test('standalone review tool searches, reads and cites a DOM review, and closes the tabs',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to test the Chromium integration');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const {readFile}=await import('node:fs/promises');
 const {createBrowserWorker}=await import('../src/browser/worker.js');
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_TEST_EXECUTABLE?{executablePath:process.env.BROWSER_TEST_EXECUTABLE}:{})});
 t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'block'});
 const policy=JSON.parse(await readFile(new URL('../config/browser-policy.tmall.example.json',import.meta.url),'utf8'));
 const worker=createBrowserWorker({context,policy});
 t.after(()=>worker.close());
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  const html=url.hostname==='list.tmall.com'?'<a href="//detail.tmall.com/item.htm?id=131&spm=test">单头花洒</a>':
    '<button onclick="document.querySelector('+"'article'"+').hidden=false">全部评价</button>'+
    '<article data-review-item hidden><span>昵称不可外发</span><span data-review-sku>白色</span><p data-review-content>装好后两天就漏水了</p><time>2026-02-08</time></article>';
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html>'+html});
 });
 const {p,calls,requests,connect}=await setup(t,{worker,search:true});
 await connect();
 const g=await run(p,{...input,text:'去天猫查花洒的买家评价，只做消费者洞察'},null);
 assert.equal(g.stage,'review',diagnostic(g));
 assert(g.flow.plan.dispatch.requiresTmall);
 const card=g.artifacts.find(a=>a.skillId==='analysis.customer_feedback');
 assert(card);assert.match(card.body,/装好后两天就漏水了/);
 assert.match(card.body,/https:\/\/detail.tmall.com\/item.htm\?id=131/);
 assert(!JSON.stringify([g,calls,requests]).includes('昵称不可外发'));
 assert.equal(context.pages().length,0);
});

test('mixed BI and Tmall task uses distinct authorized sources and each skill receives its own evidence',async t=>{
 const {p,connect,calls,requests}=await setup(t,{bi:true,dispatch:()=>({fit:'high',reason:'交易看报表，口碑看评论。',skills:[{id:'analysis.market_trend'},{id:'analysis.customer_feedback'}]})});
 await connect();
 const g=await run(p,{...input,text:'用店铺BI做市场趋势分析，再去天猫做消费者洞察 https://detail.tmall.com/item.htm?id=131'},null);
 assert.equal(g.stage,'review',diagnostic(g));
 assert.deepEqual(requests.filter(r=>r.args.entryUrl).map(r=>r.args.entryUrl),['https://bi.example.com/','https://detail.tmall.com/item.htm?id=131']);
 const trends=calls.find(c=>c.phase==='analysis.market_trend');
 const reviews=calls.find(c=>c.phase==='analysis.customer_feedback');
 assert(trends.evidence.every(e=>e.source==='https://bi.example.com/'));
 assert(reviews.evidence.every(e=>e.source==='https://detail.tmall.com/item.htm?id=131'));
 assert(!JSON.stringify(reviews.evidence).includes('本期成交额'));
 assert(!JSON.stringify(trends.evidence).includes('漏水'));
 assert(!g.artifacts.some(a=>a.opportunity));
});

test('a consumer-only export cannot be presented as business performance for a second skill',async()=>{
 const result=await runSelectionAnalysis('analysis.market_trend',{goal:'查看成交额走势',table:reviews},
  {model:{},modelCall:async()=>{throw Error('不应该用评论表计算成交额');}});
 assert.equal(result.status,'needs_input');
});

async function priorTrial(p,request=attachmentTrial){
 const previous=await run(p,request,{csv:'商品名称,接口\n手持花洒转接头,G3/4',source:'产品部规格单'});
 const d=previous.flow.plan.dispatch;
 assert.equal(d.growth?.status,'probation',JSON.stringify([diagnostic(previous),d.growth,previous.flow.supervision?.verdict]));
 assert(!p.workforce.view().employees.some(e=>e.id===d.growth.role?.id));
 if(d.trial)assert(!p.workforce.view().skills.some(s=>s.id===d.trial.id&&s.version===d.trial.version));
 return previous;
}
const attachmentTrial={...input,text:'只用附件，分析花洒的接口与配件适配情况。'};
const attachmentTable={csv:'商品名称,接口\n花洒软管,G1/2',source:'规格册'};
const localPlan={decision:'核对接口兼容性',hypothesis:'规格可能一致',counterexample:'同名型号的尺寸可能不同',finishWhen:'明确接口和待确认尺寸',
 outcome:'answer',sources:[{id:'workspace',question:'花洒接口规格是什么',signals:['接口'],why:'避免错配',subject:'any',comparison:'single',enoughWhen:'有原始规格记录'}]};
const candidate={name:'接口核验专员',purpose:'核对规格和接口能否互换',why:'需要独立复核不同接口的尺寸口径',skillIds:[]};
const proposedRole={fit:'low',reason:'需要核对接口和配件的对应关系',skills:[],adaptedMethod:method,specialist:candidate,research:localPlan};
const approve=({evidence})=>{
 const refs=evidence.map(e=>e.ref);
 return {state:'enough',reason:'有原文支持，可核对接口。',refs,
  publication:{approve:true,benefit:'准确区分原表中的接口尺寸和配件对应关系',scope:'仅做接口规格的初步核验',reason:'已有试跑的引用且职责可复用',refs}};
};
test('verified specialist and method ship together, survive restart, participate in subsequent work and respect disable',async t=>{
 const {p,scope,dir,factory,calls,configure}=await setup(t,{dispatch:c=>{
  const role=c.specialists.find(s=>s.name===candidate.name);
  const saved=c.methods.find(s=>s.name===method.name);
  return saved?{fit:'high',reason:'已有合适方法',employeeId:role?.id,skills:[{id:saved.id}],research:localPlan}:proposedRole;
 }});
 await priorTrial(p);
 const task=await run(p,attachmentTrial,attachmentTable);
 const growth=task.flow.plan.dispatch.growth;
 assert.equal(growth.status,'published',JSON.stringify([diagnostic(task),growth,task.flow.supervision?.verdict]));
 assert.equal(task.flow.nodes[0].assignment.provisional,true);
 assert.equal(calls.find(c=>c.phase==='goal_review').publicationCandidate.employee.name,candidate.name);
 const other=await configure('default');
 assert(!other.workforce.view().employees.some(e=>e.id===growth.role.id));
 const again=await createWorkspaceManager(dir,{factory});
 const current=await again.get(scope.id);
 const employee=current.workforce.view().employees.find(e=>e.id===growth.role.id);
 assert.equal(employee.readiness.ready,true);
 assert.equal(employee.origin.goalId,task.id);
 assert.deepEqual(employee.skillIds,[task.flow.plan.dispatch.trial.id]);
 const reused=await run(current,attachmentTrial,attachmentTable);
 assert.equal(reused.flow.nodes[0].assignment.employeeId,employee.id,diagnostic(reused));
 assert.equal(reused.flow.nodes[0].assignment.provisional,undefined);
 assert.equal(reused.flow.plan.dispatch.growth,undefined);
 assert(calls.some(c=>c.phase==='employee_proposal'&&c.role===employee.name));
 const direct=await run(current,{...attachmentTrial,executionMode:'team',assignedEmployeeId:employee.id},attachmentTable);
 assert.equal(direct.mode,'flow');
 assert.equal(direct.flow.supervision.verdict.state,'enough',diagnostic(direct));
 assert.equal(direct.flow.nodes[0].assignment.employeeId,employee.id);
 assert.deepEqual(calls.findLast(c=>c.phase==='selection_dispatch').methods.map(m=>m.id),employee.skillIds);
 await current.workforce.saveEmployee(employee.id,{...employee,enabled:false});
 const stopped=await run(current,attachmentTrial,attachmentTable);
 assert.notEqual(stopped.flow.nodes[0].assignment.employeeId,employee.id);
 assert.equal(current.workforce.view().employees.find(e=>e.id===employee.id).origin.goalId,task.id);
 assert.equal(current.workforce.view().employees.filter(e=>e.name===employee.name).length,1);
});

for(const [label,change] of [
 ['missed publication review',a=>({...a,publication:undefined})],
 ['unsupported approval',a=>({...a,publication:{...a.publication,refs:['made-up']}})],
 ['insufficient facts',a=>({...a,state:'missing'})],
 ['explicit refusal',a=>({...a,publication:{...a.publication,approve:false}})],
 ['conflicting evidence',a=>({...a,state:'conflict'})]
])test('automatic publication is atomic and fails closed on '+label,async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole,review:c=>change(approve(c))});
 const g=await run(p,attachmentTrial,attachmentTable);
 assert.equal(g.flow.plan.dispatch.growth.status,'held',diagnostic(g));
 assert.equal(g.flow.plan.dispatch.trialStatus,'not_saved');
 assert(!p.workforce.view().employees.some(e=>e.name===candidate.name));
 assert(!p.workforce.view().skills.some(s=>s.name===method.name));
});
test('workspace publication switch and explicit user restrictions win over the generated proposal',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole,review:approve});
 const task=await run(p,{...attachmentTrial,text:attachmentTrial.text+'不要自动上架。'},attachmentTable);
 assert.equal(task.flow.plan.dispatch.growth.status,'held',diagnostic(task));
 await p.flows.saveSettings({...p.flows.view().settings,autoPublish:false});
 const again=await run(p,attachmentTrial,attachmentTable);
 assert.equal(again.flow.plan.dispatch.growth.status,'held');
 assert(!p.workforce.view().skills.some(s=>s.name===method.name));
});
test('only tested reviewer is used, rejection does not prevent the independently accepted analysis',async t=>{
 let used;
 const {p}=await setup(t,{dispatch:()=>proposedRole,review:(c,m)=>{used=m.id;return {...approve(c),publication:{approve:false,reason:'职责暂时不能复用'}};}});
 const reviewer=await p.workforce.saveModel(null,{name:'复核',model:'review-a',provider:'api',secretEnv:'MODEL_SECRET_MUYAJU_TRIAL',
  endpoint:'https://review.example.com/v1/chat/completions',timeoutMs:5000});
 const settings={...p.flows.view().settings,reviewModelId:reviewer.id};
 await assert.rejects(p.flows.saveSettings(settings),/连接并通过测试/);
 await p.workforce.testModel(reviewer.id);await p.pump();
 await p.flows.saveSettings(settings);
 const task=await run(p,attachmentTrial,attachmentTable);
 assert.equal(used,reviewer.id);
 assert.equal(task.flow.supervision.verdict.reviewer.separate,true);
 assert.equal(task.flow.supervision.verdict.state,'enough');
 assert.equal(task.flow.plan.dispatch.growth.status,'held');
 assert.equal(task.flow.modelCalls.filter(c=>c.modelId===reviewer.id).length,1);
 assert.equal(task.flow.modelCalls.find(c=>c.modelId===reviewer.id).roleLabel,'独立复核');
});
test('a job may use an already available method, without new skills or new tools',async t=>{
 const existing='analysis.product_styles';
 const {p}=await setup(t,{dispatch:()=>({...proposedRole,adaptedMethod:null,skills:[{id:existing}],specialist:{...candidate,skillIds:[existing]}})});
 await priorTrial(p);
 const task=await run(p,attachmentTrial,attachmentTable);
 assert.equal(task.flow.plan.dispatch.growth?.status,'published',JSON.stringify([diagnostic(task),task.flow.plan.dispatch.growth,task.flow.supervision.verdict]));
 assert.equal(task.flow.plan.dispatch.trial,undefined);
 const person=p.workforce.view().employees.find(e=>e.name===candidate.name);
 assert.deepEqual(person.skillIds,[existing]);
 assert.equal(person.mode,'skills');
 assert.equal(person.modelId,null);
 assert(!p.workforce.view().skills.some(s=>s.type==='analysis_method'));
 const again=await run(p,attachmentTrial,attachmentTable);
 assert.equal(again.flow.nodes[0].assignment.employeeId,person.id);
 assert.equal(p.workforce.view().employees.filter(e=>e.name===candidate.name).length,1);
});
test('untrusted role specs cannot add tool grants or reuse credentials',async t=>{
 const {p}=await setup(t,{dispatch:()=>({...proposedRole,specialist:{...candidate,endpoint:'https://example.com',skillIds:['browser.investigate']}})});
 const task=await run(p,attachmentTrial,attachmentTable);
 assert.equal(task.flow.plan.dispatch.growth.status,'held',diagnostic(task));
 assert(!p.workforce.view().employees.some(e=>e.name===candidate.name));
 assert(!p.workforce.view().skills.some(s=>s.name===method.name));
});

test('a repeated proposal for the same approved work reuses its method and employee even if the planner omits their ids',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole});
 await priorTrial(p);
 const first=await run(p,attachmentTrial,attachmentTable);
 const second=await run(p,attachmentTrial,attachmentTable);
 const approved=first.flow.plan.dispatch;
 assert.equal(approved.growth.status,'published');
 assert.equal(second.flow.supervision?.verdict?.state,'enough',diagnostic(second));
 assert.equal(second.flow.nodes[0].capability,approved.trial.id);
 assert.equal(second.flow.nodes[0].assignment.employeeId,approved.growth.role.id);
 assert.equal(second.flow.plan.dispatch.growth,undefined);
 assert.equal(p.workforce.view().employees.filter(e=>e.name===candidate.name).length,1);
 assert.equal(p.workforce.view().skills.filter(s=>s.name===method.name).length,1);
});

test('a reviewer changed while the analyst is working never falls back to the planner',async t=>{
 let reviewer,changed=false;
 const spec={name:'复核',model:'review-a',provider:'api',secretEnv:'MODEL_SECRET_MUYAJU_TRIAL',
  endpoint:'https://review.example.com/v1/chat/completions',timeoutMs:5000};
 const {p,calls}=await setup(t,{dispatch:()=>proposedRole,beforeAnalysis:async()=>{
  if(changed)return;
  await p.workforce.saveModel(reviewer.id,{...spec,model:'review-b',revision:reviewer.revision});
  changed=true;
 }});
 reviewer=await p.workforce.saveModel(null,spec);
 await p.workforce.testModel(reviewer.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,reviewModelId:reviewer.id});
 const task=await run(p,attachmentTrial,attachmentTable);
 assert(changed,diagnostic(task));
 assert.equal(calls.filter(c=>c.phase==='goal_review').length,0);
 assert.equal(task.flow.supervision?.verdict?.reviewer.status,'unavailable',diagnostic(task));
 assert.equal(task.flow.plan.dispatch.growth.status,'held');
 assert(!p.workforce.view().skills.some(s=>s.name===method.name));
 assert(!p.workforce.view().employees.some(e=>e.name===candidate.name));
});

test('disabling publication between the review and delivery prevents both catalog changes',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole,review:async c=>{
  await p.flows.saveSettings({...p.flows.view().settings,autoPublish:false});
  return approve(c);
 }});
 const task=await run(p,attachmentTrial,attachmentTable);
 assert.equal(task.flow.supervision.verdict.publication.approved,true);
 assert.equal(task.flow.plan.dispatch.growth.status,'held');
 assert(!p.workforce.view().skills.some(s=>s.name===method.name));
 assert(!p.workforce.view().employees.some(e=>e.name===candidate.name));
});

test('concurrent goals requesting a new role leave a single matching employee and method in the workspace',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole});
 await priorTrial(p);
 const tasks=await Promise.all([1,2].map(async()=>{
  const item=await p.create({...attachmentTrial,requestId:crypto.randomUUID()});
  await p.action(item.id,{kind:'inputs',expectedVersion:item.version,data:{table:attachmentTable}});
  return item.id;
 }));
 const results=[];
 for(const id of tasks)results.push(await drain(p,id));
 const roles=p.workforce.view().employees.filter(e=>e.name===candidate.name);
 const methods=p.workforce.view().skills.filter(e=>e.name===method.name);
 assert.equal(roles.length,1);
 assert.equal(methods.length,1);
 assert.deepEqual(roles[0].skillIds,[methods[0].id]);
 assert.equal(results.filter(g=>g.flow.plan.dispatch.growth?.status==='published').length,1);
 for(const g of results)assert.equal(g.flow.supervision?.verdict?.state,'enough',diagnostic(g));
});

test('recycling a reviewed pair suppresses automatic regeneration and restoring it makes it available again',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole});
 await priorTrial(p);
 const item=await run(p,attachmentTrial,attachmentTable);
 const {trial,growth}=item.flow.plan.dispatch;
 await p.records.remove('goals',item.id,{revision:item.version});
 const staff=await p.records.remove('employees',growth.role.id,{revision:growth.role.revision});
 const skill=await p.records.remove('methods',trial.id,{revision:trial.version});
 const rerun=await run(p,attachmentTrial,attachmentTable);
 assert.equal(rerun.flow.plan.dispatch.growth.status,'held');
 assert(!p.workforce.view().employees.some(e=>e.name===candidate.name));
 assert(!p.workforce.view().skills.some(e=>e.name===method.name));
 await p.records.restore(skill.token);
 await p.records.restore(staff.token);
 const back=await run(p,attachmentTrial,attachmentTable);
 assert.equal(back.flow.nodes[0].assignment.employeeId,growth.role.id,diagnostic(back));
 assert.equal(back.flow.nodes[0].capability,trial.id);
});

test('a renamed file or a new goal using the same rows does not count as unseen data',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole});
 const original=await priorTrial(p);
 const again=await run(p,attachmentTrial,{csv:'商品名称,接口\n手持花洒转接头,G3/4',source:'另外的文件'});
 assert.equal(again.flow.plan.dispatch.growth.status,'probation');
 assert.notEqual(original.id,again.id);
 assert.equal(p.runtimeSettings().growth.staff.length,0);
 assert.equal(p.runtimeSettings().growth.methods.length,0);
 assert(!JSON.stringify(p.runtimeSettings().growth).includes('G3/4'));
});
test('a new skill failing the withdrawal challenge is withheld without blocking the business result',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole,challenge:c=>({checks:c.cases.map(row=>({id:row.id,
  reason:'错误地接受已撤销的记录',state:'checkable'}))})});
 for(const table of [attachmentTable,{csv:'商品名称,接口\n手持花洒转接头,G3/4',source:'产品部规格单'}]){
  const g=await run(p,attachmentTrial,table);
  assert.equal(g.stage,'review');
  assert.equal(g.flow.supervision.verdict.state,'enough');
  assert.equal(g.flow.plan.dispatch.growth.status,'held');
  assert.match(g.flow.plan.dispatch.growth.message,/撤销证据复测/);
 }
 assert.equal(p.runtimeSettings().growth.methods.length,0);
});
test('version quarantine stops new calls and reinstating a skill does not silently enable its previous specialist',async t=>{
 const {p}=await setup(t,{dispatch:()=>proposedRole});
 await priorTrial(p);
 const g=await run(p,attachmentTrial,attachmentTable);
 const {trial,growth}=g.flow.plan.dispatch;
 const change={id:trial.id,kind:'method',action:'suspend',revision:1,reason:'采购复核发现接口单位不一致'};
 await p.changeGrowth(change,'owner');
 await assert.rejects(p.changeGrowth(change,'owner'),/已更新/);
 await assert.rejects(p.workforce.runSkill(trial.id,{goal:'核查',table:attachmentTable}),/当前工作空间/);
 assert(!p.workforce.view().employees.find(e=>e.id===growth.role.id).enabled);
 const versions=await p.changeGrowth({...change,action:'restore',revision:2,restore:1},'owner');
 assert.equal(versions.methods[0].revision,3);
 assert.equal(versions.methods[0].change.from,1);
 assert.equal(p.workforce.view().skills.find(s=>s.id===trial.id).version,3);
 assert(!p.workforce.view().employees.find(e=>e.id===growth.role.id).enabled);
});
