import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPickBrowser} from '../public/pick-browser.js';
import {createTmallBrowser} from '../public/tmall-browser.js';
import {createCloudBrowser} from '../public/cloud-browser.js';
import {createFlowsUI} from '../public/flows.js';
import {createTaskBrowserPanel} from '../public/task-browser.js';
import {decisionMarkdown} from '../public/deliberation.js';
import {sourcingSearch} from '../public/sourcing.js';

function browser(t,sendMessage){
 const values=new Map(),scheduled=[],clicks=[],opened=[],tabs=[],listeners=new Map();
 const globals={
  document:{hidden:false,addEventListener:(name,fn)=>{if(name==='click')clicks.push(fn);const list=listeners.get(name)||[];list.push(fn);listeners.set(name,list);}},
  window:{addEventListener(){},open(url){opened.push(url);const tab={};tabs.push(tab);return tab;}},
  setInterval:fn=>scheduled.push(fn),
  sessionStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},
  chrome:sendMessage?{runtime:{sendMessage:(extension,cmd,reply)=>sendMessage(cmd,reply)}}:undefined
 };
 for(const [name,value] of Object.entries(globals)){
  const original=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>original?Object.defineProperty(globalThis,name,original):delete globalThis[name]);
 }
 return {clicks,tick:()=>scheduled.forEach(fn=>fn()),clickOpen:id=>{
  const button={dataset:{pickOpen:id}};
  clicks.forEach(fn=>fn({target:{closest:selector=>selector==='[data-pick-open]'?button:null}}));
 },opened,tabs,ready:()=>listeners.get('commerce-cloud-ready')?.forEach(fn=>fn())};
}

function pickGoal(){
 const node={id:'pick',runId:'r1',capability:'sourcing.1688',status:'needs_input',dependsOn:[],title:'获取报价',objective:'核对检索结果',acceptance:'取得同规格报价'};
 const action={nodeId:node.id,capability:node.capability,purpose:'核对通勤需求',query:'防漏保温杯',directionIds:['commute'],completion:'查到对应规格'};
 return {id:'goal-1',mode:'flow',version:2,text:'在1688选冬季杯子',artifacts:[],flow:{
  status:'blocked',nodes:[node],calls:0,policy:{maxCalls:12},
  plan:{contract:{decision:{sources:'available'}},deliberation:{version:1,mode:'open',adaptive:true,options:[{id:'commute',label:'通勤用杯',rationale:'核对防漏表现',test:'查验密封结构'}],unknowns:['目标渠道'],actions:[action]}}
 }};
}

test('manual browser opening waits for an executable search and uses its approved term',t=>{
 const bg=browser(t),goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 createPickBrowser({state,esc:String,render(){},act(){}});
 const committed=goal.flow.plan;
 goal.flow.plan=null;
 bg.clickOpen(goal.id);
 goal.flow.plan=committed;
 goal.flow.nodes[0].status='pending';
 bg.clickOpen(goal.id);
 goal.flow.nodes[0].status='needs_input';
 goal.flow.plan.contract.decision.sources='workspace';
 bg.clickOpen(goal.id);
 goal.flow.plan.contract.decision.sources='available';
 goal.paused=true;bg.clickOpen(goal.id);goal.paused=false;
 goal.flow.calls=12;bg.clickOpen(goal.id);goal.flow.calls=0;
 assert.deepEqual(bg.opened,[]);
 bg.clickOpen(goal.id);
 const opened=new URL(bg.opened[0]);
 assert.equal(bg.opened.length,1);
 assert.equal(opened.searchParams.get('keywords'),'防漏保温杯');
});

test('a changed search direction cannot receive an earlier browser read at the same goal version',async t=>{
 const commands=[],writes=[],reads=[];
 const bg=browser(t,(cmd,reply)=>{
  commands.push(cmd);
  if(cmd.action==='openSearch')reply({value:true});
  else reads.push(reply);
 });
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 createPickBrowser({state,esc:String,render(){},act:async(...args)=>writes.push(args)});
 bg.tick();bg.tick();
 assert.equal(commands[0].action,'openSearch');
 assert.equal(commands[0].query,'防漏保温杯');
 const revised=structuredClone(goal);
 Object.assign(revised.flow.plan.deliberation.actions[0],{query:'陶瓷马克杯礼盒',directionIds:['gift']});
 state.goals=[revised];
 const rows=[{url:'https://detail.1688.com/offer/109.html',title:'杯具',price:20}];
 reads.shift()({rows,phase:'complete'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(writes,[]);
 bg.tick();bg.tick();
 assert.deepEqual(commands.map(cmd=>cmd.query),['防漏保温杯','防漏保温杯','陶瓷马克杯礼盒','陶瓷马克杯礼盒']);
 assert.notEqual(commands[0].key,commands[2].key);
 reads.shift()({rows,phase:'complete'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(writes,[['browserOffers',{expectedVersion:2,...sourcingSearch(revised),rows},goal.id]]);
});

test('planning never opens a tab and only visible approved collection dispatches the search',t=>{
 const commands=[],bg=browser(t,(cmd,reply)=>{commands.push(cmd);reply({value:true});});
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 goal.flow.nodes[0].status='pending';
 bg.tick();assert.doesNotMatch(ui.panel(goal),/data-pick-open/);
 document.hidden=true;goal.flow.nodes[0].status='needs_input';bg.tick();
 assert.deepEqual(commands,[]);assert.deepEqual(bg.opened,[]);
 document.hidden=false;state.view='ai-config';bg.tick();
 state.view='overview';state.home=true;bg.tick();
 assert.deepEqual(commands,[]);assert.deepEqual(bg.opened,[]);
 state.home=false;bg.tick();
 assert.deepEqual(commands.map(c=>[c.action,c.query]),[['openSearch','防漏保温杯']]);
 assert.deepEqual(bg.opened,[]);
});

function supervisedUI(state,options={}){
 const pickBrowser=createPickBrowser({state,esc:String,render(){},act(){}});
 const browserSessions={button:(site,g,n)=>`<button data-browser-start="${site}" data-browser-goal="${g.id}" data-browser-node="${n.id}"></button>`};
 const discussionUI={composer:()=>'',uploadButton:()=>'',modelPicker:()=>''};
 const ui=createFlowsUI({browserSessions,discussionUI,pickBrowser,state,expandedPanels:new Set(),drafts:{},esc:String,badge:String,...options});
 return {ui,pickBrowser};
}

test('only current monitored selection work offers a stage report and checks the version and run at click time',async t=>{
 const {clicks}=browser(t),goal=pickGoal(),node=goal.flow.nodes[0],writes=[],notices=[];
 const state={agentBrowser:true,goal:goal.id,goals:[goal],flows:{capabilities:[],modelReady:true}};
 goal.messages=[];
 Object.assign(node,{capability:'browser.investigate',status:'running'});
 goal.flow.plan.dispatch={skills:[],muyajuProcess:{sources:[],steps:[],gaps:[]}};
 const {ui}=supervisedUI(state,{toast:text=>notices.push(text),act:async(...args)=>{
  writes.push(args);
  if(writes.length===1)throw Error('尚无可引用的原始记录');
 }});
 const view=()=>ui.discussion(goal,null,()=>null);
 assert.doesNotMatch(view(),/先出阶段报告/);
 goal.flow.policy.watchReportProgress=true;
 for(const status of ['running','needs_input','failed']){
  node.status=status;
  assert.match(view(),/data-stage-report="goal-1" data-stage-node="pick" data-stage-run="r1" data-stage-version="2".*先出阶段报告/);
 }
 node.status='succeeded';
 assert.doesNotMatch(view(),/先出阶段报告/);
 node.status='running';node.supplementalSite='tmall';
 assert.doesNotMatch(view(),/先出阶段报告/);
 delete node.supplementalSite;
 goal.stage='completed';
 assert.doesNotMatch(view(),/先出阶段报告/);
 goal.stage='running';
 const button={dataset:{stageReport:goal.id,stageNode:node.id,stageRun:node.runId,stageVersion:'2'}};
 const click=()=>Promise.all(clicks.map(fn=>fn({target:{closest:selector=>selector==='[data-stage-report]'?button:null}})));
 node.runId='r2';await click();
 node.runId='r1';goal.version=3;await click();
 assert.equal(writes.length,0);
 goal.version=2;await click();
 assert.deepEqual(writes,[['stageReport',{expectedVersion:2,nodeId:node.id,runId:'r1'},goal.id]]);
 assert.equal(notices.at(-1),'尚无可引用的原始记录');
 assert.equal(button.disabled,false);
 await click();
 assert.match(notices.at(-1),/阶段报告已生成/);
 goal.artifacts=[{reportStage:true,id:'valid',version:2},{reportStage:true,id:'stale',version:1},{reportStage:true,id:'old',version:2,status:'superseded'}];
 assert.match(view(),/data-preview="valid" data-parent="goal-1">查看阶段报告/);
 assert.doesNotMatch(view(),/先出阶段报告/);
 await click();
 assert.equal(writes.length,2);
});

test('a monitored study can finish from checkpoints without reopening a legacy Tmall handoff',async t=>{
 const {clicks}=browser(t),goal=pickGoal(),node=goal.flow.nodes[0],writes=[],notices=[];
 const state={agentBrowser:true,goal:goal.id,goals:[goal],flows:{capabilities:[],modelReady:true}};
 goal.messages=[];goal.tmallBrowser='chrome';goal.flow.model={id:'m1'};
 Object.assign(node,{capability:'browser.investigate',browserHandoff:'tmall',reportResearch:{runId:'r1',mode:'study',sites:[]}});
 goal.flow.policy.watchReportProgress=true;
 const d=goal.flow.plan.dispatch={skills:[],requiresTmall:true,reportSites:[{id:'agent-browser-sycm'}],
  muyajuProcess:{research:{},sources:[],steps:[],gaps:[]}};
 const {ui}=supervisedUI(state,{toast:text=>notices.push(text),act:async(...args)=>writes.push(args)});
 const view=()=>ui.discussion(goal,null,()=>null);
 assert.doesNotMatch(view(),/data-finish-research|data-browser-start="tmall"/);
 node.reportSaved=['生意参谋'];
 for(const status of ['running','failed','needs_input']){
  node.status=status;
  assert.match(view(),/data-finish-research="goal-1".*停止补采，跳过天猫评价.*用已有数据出报告/);
  assert.doesNotMatch(view(),/data-browser-start="tmall"/);
 }
 delete node.reportSaved;
 node.stageArtifactId='stage';
 goal.artifacts=[{reportStage:true,id:'stage',version:goal.version}];
 assert.match(view(),/查看阶段报告.*用已有数据出报告/);
 const button={dataset:{finishResearch:goal.id,stageNode:node.id,stageRun:'r1',stageVersion:'2'}};
 const click=()=>Promise.all(clicks.map(fn=>fn({target:{closest:selector=>selector==='[data-finish-research]'?button:null}})));
 for(const [target,field,value] of [[node,'status','succeeded'],[node,'supplementalSite','bi'],[node.reportResearch,'mode','daily'],
  [node.reportResearch,'mode','full'],[goal,'paused',true],[goal.flow.policy,'watchReportProgress',false],
  [d,'reportSites',[]],[d,'savedStudyOnly',true],[d.muyajuProcess,'research',null],[node,'stageArtifactId',null]]){
  const old=target[field];
  target[field]=value;assert.doesNotMatch(view(),/data-finish-research/);await click();target[field]=old;
 }
 goal.version=3;await click();goal.version=2;
 node.runId='r2';await click();node.runId='r1';
 assert.equal(writes.length,0);
 await Promise.all([click(),click()]);
 assert.deepEqual(writes,[['finishResearch',{expectedVersion:2,nodeId:node.id,runId:'r1'},goal.id]]);
 assert.match(notices.at(-1),/已停止补采/);
});

test('station progress and diagnostics distinguish saved records from reused records',t=>{
 browser(t);
 const goal=pickGoal(),node=goal.flow.nodes[0],state={agentBrowser:true,goals:[goal]};
 Object.assign(node,{capability:'browser.investigate',status:'running',stageArtifactId:'draft',reportSaved:['达摩盘','生意参谋'],
  reportResearch:{runId:'r1',mode:'study',sites:[{name:'生意参谋',rows:12,resumed:true,status:'sample'},{name:'达摩盘',rows:5,status:'done'}]}});
 goal.flow.plan.dispatch={reportSites:[{id:'agent-browser-dmp'}]};
 const panel=createTaskBrowserPanel({state,esc:String,extension:()=>true});
 assert.match(panel.panel(goal),/生意参谋.*已读 12 行 · 已复用.*达摩盘.*已读 5 行 · 已保存/s);
 const md=decisionMarkdown(goal);
 assert.match(md,/已保存原始行 · 达摩盘、生意参谋/);
 assert.match(md,/分站取证 · 生意参谋 · 已读 12 行 · 已复用/);
 assert.match(md,/阶段报告 · 已生成 · draft/);
 node.runId='r2';
 assert.doesNotMatch(panel.panel(goal),/已复用|已保存/);
 assert.doesNotMatch(decisionMarkdown(goal),/已复用/);
});

test('insufficient server quotes can be resumed in the workbench without sending extension messages',t=>{
 const messages=[],bg=browser(t,m=>messages.push(m));
 const goal=pickGoal(),node=goal.flow.nodes[0],state={agentBrowser:true,goal:goal.id,goals:[goal],flows:{capabilities:[]}};
 goal.messages=[];
 node.sourceAttempts=['agent-browser · 1688 搜索页取得 0 条有效报价'];
 const {ui,pickBrowser}=supervisedUI(state);
 pickBrowser.arm(goal);
 bg.tick();bg.ready();bg.clickOpen(goal.id);
 const html=ui.panel(goal);
 assert.match(html,/agent-browser · 1688 搜索页取得 0 条有效报价/);
 assert.match(html,/data-flow-retry="pick"/);
 assert.match(html,/data-browser-start="1688" data-browser-goal="goal-1" data-browser-node="pick"/);
 assert.match(html,/data-pick-paste=/);
 assert.doesNotMatch(html,/Chrome|浏览器尚未连接|扩展|data-pick-open|data-cloud-workspace/);
 assert.equal(pickBrowser.pairingAttributes(goal),'');
 node.browserHandoff='1688';
 assert.match(ui.discussion(goal),/1688 需要登录或验证/);
 assert.match(ui.discussion(goal),/data-browser-start="1688"/);
 assert.doesNotMatch(ui.discussion(goal),/等待连接器自动打开/);
 assert.deepEqual(bg.opened,[]);assert.deepEqual(messages,[]);
 goal.paused=true;
 assert.doesNotMatch(ui.discussion(goal),/data-browser-start/);
 goal.paused=false;goal.flow.calls=12;
 assert.doesNotMatch(ui.panel(goal),/data-browser-start/);
 goal.flow.calls=0;goal.flow.refreshNodes=[node.id];
 assert.doesNotMatch(ui.discussion(goal),/data-browser-start/);
 goal.flow.refreshNodes=[];goal.flow.plan.contract.decision.sources='workspace';
 assert.doesNotMatch(ui.panel(goal),/data-browser-start/);
 assert.doesNotMatch(ui.discussion(goal),/data-browser-start/);
});

test('the blocked step chooses its site, respects model setup and cannot retry submitted image jobs',t=>{
 const messages=[],bg=browser(t,m=>messages.push(m));
 const goal=pickGoal(),node=goal.flow.nodes[0],state={agentBrowser:true,goal:goal.id,goals:[goal],flows:{capabilities:[],modelReady:true}};
 goal.messages=[];
 Object.assign(node,{capability:'browser.investigate',id:'review',error:'请安装 Chrome 扩展'});
 goal.flow.plan.dispatch={requiresTmall:true,skills:[]};
 const {ui}=supervisedUI(state);
 assert.match(ui.discussion(goal),/使用已连接模型重新规划/);
 assert.doesNotMatch(ui.discussion(goal),/data-browser-start/);
 goal.flow.model={id:'m1'};
 assert.match(ui.panel(goal),/data-browser-start="tmall" data-browser-goal="goal-1" data-browser-node="review"/);
 assert.match(ui.discussion(goal),/data-browser-start="tmall"/);
 goal.flow.plan.dispatch.siteId='registered-mcp';
 assert.doesNotMatch(ui.panel(goal),/data-browser-start/);
 for(const site of ['bi','dmp']){
  node.browserHandoff=site;
  assert.match(ui.panel(goal),new RegExp('data-browser-start="'+site+'"'));
  assert.match(ui.discussion(goal),new RegExp('data-browser-start="'+site+'"'));
 }
 delete goal.flow.plan.dispatch;
 delete node.browserHandoff;
 Object.assign(node,{capability:'image.main',error:'所选商品的参考图',preparation:{candidate:{sku:'123'}}});
 bg.tick();bg.ready();
 assert.match(ui.panel(goal),/data-browser-start="1688"/);
 assert.deepEqual(messages,[]);
 node.imageJobId='existing';
 assert.doesNotMatch(ui.discussion(goal),/data-browser-start/);
 assert.match(ui.panel(goal),/data-previous-image="existing"/);
 assert.doesNotMatch(ui.panel(goal),/data-browser-start|立即重新取图/);
});

test('legacy marketplace clients leave agent-browser cards untouched when dashboard polling runs',async t=>{
 const messages=[],bg=browser(t,m=>messages.push(m));
 const deps={state:{agentBrowser:true},esc:String,currentWorkspace:()=>'default'};
 const legacyTmall=createTmallBrowser(deps);
 const legacy1688=createCloudBrowser({...deps,serverBrowser:()=>true});
 document.querySelector=selector=>selector.startsWith('[data-search-connection]')?{classList:{contains:()=>true}}:null;
 assert.equal(legacyTmall.card(),'');
 assert.equal(legacy1688.searchConnection(),'');
 bg.tick();bg.ready();await legacyTmall.tick();
 assert.deepEqual(messages,[]);
});

test('reconnecting resumes a failed automatic open instead of keeping the old one-shot failure',t=>{
 const commands=[];let paired=false;
 const bg=browser(t,(cmd,reply)=>{commands.push(cmd);reply(paired?{value:true}:{error:'请重新连接当前工作空间'});});
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 bg.tick();bg.tick();assert.equal(commands.length,1);
 assert.match(ui.panel(goal),/请重新连接当前工作空间/);
 assert.match(ui.panel(goal),/data-pick-open/);
 paired=true;bg.ready();assert.equal(commands.length,2);
 assert.match(ui.panel(goal),/搜索页已在当前窗口打开/);
});

test('manual recovery remains visible without an extension, and popup rejection has an actionable status',t=>{
 const bg=browser(t),goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 bg.tick();assert.match(ui.panel(goal),/标签页尚未打开/);assert.match(ui.panel(goal),/data-pick-open/);
 assert.match(ui.pairingAttributes(goal),/data-cloud-workspace/);
 window.open=()=>null;bg.clickOpen(goal.id);
 assert.match(ui.panel(goal),/浏览器拦截了新标签页/);
});

test('an unresponsive extension times out and allows another connection attempt',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let reply;
 const bg=browser(t,(_cmd,callback)=>{reply=callback;});
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 bg.tick();t.mock.timers.tick(8001);
 assert.match(ui.panel(goal),/浏览器连接器未响应/);
 assert.match(ui.panel(goal),/data-pick-open/);
 bg.ready();reply({value:true});
 assert.match(ui.panel(goal),/搜索页已在当前窗口打开/);
});

test('a successful public quote lookup skips the browser entirely',t=>{
 const commands=[],bg=browser(t,cmd=>commands.push(cmd)),goal=pickGoal();
 createPickBrowser({state:{goal:goal.id,goals:[goal]},esc:String,render(){},act(){}});
 for(const status of ['pending','running','succeeded']){
  goal.flow.nodes[0].status=status;bg.tick();bg.clickOpen(goal.id);
 }
 assert.deepEqual(commands,[]);assert.deepEqual(bg.opened,[]);
});

test('a paired content-script bridge opens and returns offers when external Chrome messaging is unavailable',async t=>{
 const bg=browser(t),goal=pickGoal(),state={goal:goal.id,goals:[goal]},commands=[],writes=[];
 const listeners=new Map();document.addEventListener=(name,fn)=>{const list=listeners.get(name)||[];list.push(fn);listeners.set(name,list);};
 const rows=[{url:'https://detail.1688.com/offer/321.html',title:'保温杯',price:20}];
 document.dispatchEvent=event=>{
  if(event.type==='commerce-cloud-command'){
   const cmd=JSON.parse(event.detail);commands.push(cmd);
   const value=cmd.op==='openSearch'?true:{rows,phase:'complete'};
   document.dispatchEvent(new CustomEvent('commerce-cloud-result',{detail:JSON.stringify({id:cmd.id,value})}));
  }else for(const fn of listeners.get(event.type)||[])fn(event);
 };
 createPickBrowser({state,esc:String,render(){},act:async(...args)=>writes.push(args)});
 bg.tick();bg.tick();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(commands.map(row=>row.op),['openSearch','pick1688']);
 assert.equal(writes.length,1);assert.deepEqual(writes[0][1].rows,rows);
});

test('execution view shows the accepted plan and the review for the current observed run only',t=>{
 browser(t);
 const goal=pickGoal();
 const node=goal.flow.nodes[0];
 Object.assign(node,{status:'pending'});
 const observation={id:'check',capability:'evidence.collect',title:'验证需求',objective:'获取记录',acceptance:'有可核实的来源',dependsOn:[],status:'succeeded',runId:'r1'};
 goal.flow.nodes.unshift(observation);
 node.dependsOn=[observation.id];
 goal.flow.decisionReview={version:goal.version,status:'proceed',basisNodeId:'check',basisRunId:'r1',nextNodeId:'pick',directionId:'commute',reason:'来源支持通勤场景'};
 const ui=createFlowsUI({state:{flows:{capabilities:[]}},expandedPanels:new Set(),esc:String,badge:String});
 const html=ui.panel(goal);
 for(const text of ['待验证方向','查验密封结构','核对通勤需求','防漏保温杯','来源支持通勤场景','查看「验证需求」的运行记录'])assert.ok(html.includes(text),text);
 observation.runId='r2';
 assert.doesNotMatch(ui.panel(goal),/来源支持通勤场景/);
});

test('method criteria appear before a trial, and later revisions keep the historical label and run link', t => {
 browser(t);
 const goal=pickGoal();
 const ui=createFlowsUI({state:{flows:{capabilities:[]}},expandedPanels:new Set(),esc:String,badge:String});
 const priorMethod={
  name:'参与率诊断',sourceIds:['guide'],
  criteria:[{question:'活动报名后是否实际到场',test:'按同一场次核对签到',source:'guide'}],
  operations:[{id:'lookup',objective:'先查报名'}]
 };
 const investigation=goal.flow.exploration={
  goalVersion:goal.version,phase:'piloting',methodRevision:1,
  method:priorMethod,candidates:[{id:'guide',title:'活动签到复核说明'}],trials:[],revisions:[]
 };
 let html=ui.panel(goal);
 for(const text of ['调查方法与取证记录','活动报名后是否实际到场','按同一场次核对签到','活动签到复核说明']) assert.ok(html.includes(text),text);
 assert.doesNotMatch(html,/查看取证记录/);

 const revised={...priorMethod,operations:[{id:'lookup',objective:'逐场核对签到'}]};
 Object.assign(investigation,{method:revised,methodRevision:2,compiled:{operations:revised.operations},
  trials:[
   {revision:1,nodeId:'lookup',capability:'evidence.collect',runId:'original-run',feedback:{feedbackId:'f1',reason:'只有报名数'}},
   {revision:2,nodeId:'lookup',capability:'evidence.collect',runId:'new-run'}
  ],revisions:[{from:1,to:2,reason:'按场次补查实际参与',feedbackId:'f1',priorMethod}]
 });
 html=ui.panel(goal);
 assert.match(html,/按场次补查实际参与[^<]*<button[^>]*data-run="original-run"[^>]*>查看修订依据/);
 assert.match(html,/先查报名<p>只有报名数<\/p> <button[^>]*data-run="original-run"/);
 assert.match(html,/逐场核对签到 <button[^>]*data-run="new-run"/);
});

test('only a fresh submission can use a legacy unpaired reply to try one native tab',t=>{
 const bg=browser(t,(cmd,reply)=>reply(cmd.action==='openSearch'?{error:'请先在扩展中连接当前工作空间。'}:{phase:'scanning',rows:[]}));
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 ui.arm(goal);
 goal.flow.nodes[0].status='pending';
 bg.tick();assert.deepEqual(bg.opened,[]);
 goal.flow.nodes[0].status='needs_input';bg.tick();bg.tick();bg.ready();
 assert.equal(bg.opened.length,1);
 assert.equal(new URL(bg.opened[0]).searchParams.get('keywords'),'防漏保温杯');
 assert.equal(bg.tabs[0].opener,null);
 assert(ui.browserStatus(goal).activity.some(r=>r.phase==='browser_auto'));
 goal.version++;bg.tick();
 assert.equal(bg.opened.length,1);
 assert.equal(ui.browserStatus(goal).phase,'unpaired');
});

test('a delayed reply never opens an extra tab after timeout or explicit grant requirement',t=>{
 const pending=[];
 const bg=browser(t,(cmd,reply)=>pending.push(reply));
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 ui.arm(goal);bg.tick();bg.ready();
 assert.equal(pending.length,1);
 pending.shift()({error:'浏览器连接器未响应，请在当前任务页重新连接扩展。'});
 assert.deepEqual(bg.opened,[]);
 assert.equal(pending.length,1);
 pending.shift()({error:'请先在扩展中连接当前工作空间。',requiresGrant:true});
 assert.equal(ui.browserStatus(goal).phase,'unpaired');
 assert.match(ui.panel(goal),/允许自动打开 1688/);
 bg.ready();pending.shift()({value:true});
 assert.equal(ui.browserStatus(goal).phase,'scanning');
 assert.deepEqual(bg.opened,[]);
 assert.deepEqual(ui.browserStatus(goal).activity.map(a=>a.phase),['request','timeout','request','unpaired','request','extension_opened']);
});

test('rejecting legacy popup does not loop or create speculative search sessions',t=>{
 const bg=browser(t,(cmd,reply)=>reply({error:'请先在扩展中连接当前工作空间。'}));
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]};
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 let attempts=0;
 window.open=()=>{attempts++;return null;};
 ui.arm(goal);bg.tick();bg.ready();bg.ready();
 assert.equal(attempts,1);
 assert.equal(ui.browserStatus(goal).phase,'popup');
 assert.match(ui.panel(goal),/手动打开/);
});

test('a legacy grant refusal is verified and retried once with the same task key',t=>{
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]},requests=[];
 const bg=browser(t,(cmd,reply)=>{
  requests.push(cmd);
  if(cmd.action==='status')return reply({value:{installed:true,searchGranted:true}});
  if(requests.length===1)return reply({error:'请先在扩展中连接当前工作空间。',requiresGrant:true,version:'1.9.1'});
  reply({value:true,version:'1.9.1'});
 });
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 bg.tick();
 assert.deepEqual(requests.map(x=>x.action),['openSearch','status','openSearch']);
 assert.deepEqual(requests[0],requests[2]);
 assert.equal(ui.browserStatus(goal).phase,'scanning');
 assert.equal(bg.opened.length,0);
});

test('a confirmed workspace grant and a stale task page never produce a disconnection prompt',t=>{
 const goal=pickGoal(),state={goal:goal.id,goals:[goal]},requests=[];
 const bg=browser(t,(cmd,reply)=>{
  requests.push(cmd);
  if(cmd.action==='status')return reply({value:{installed:true,searchGranted:true}});
  reply({error:'请先在扩展中连接当前工作空间。',requiresGrant:true,version:'1.9.1'});
 });
 const ui=createPickBrowser({state,esc:String,render(){},act(){}});
 bg.tick();bg.tick();
 assert.equal(requests.length,3);
 assert.equal(ui.browserStatus(goal).phase,'syncing');
 assert.doesNotMatch(ui.panel(goal),/重新连接|下载 Chrome/);
 assert.equal(bg.opened.length,0);
});

test('a Chrome handback requires a positive Tmall probe for this attempt, even after a lost callback',async t=>{
 const goal=pickGoal(),node=goal.flow.nodes[0],events=[],notices=[];
 goal.id=crypto.randomUUID();
 goal.tmallBrowser='chrome';
 goal.flow.plan.dispatch={requiresTmall:true};
 Object.assign(node,{id:'tmall',runId:crypto.randomUUID(),capability:'browser.investigate'});
 const state={agentBrowser:true,goals:[goal]};
 let answer=null,delivered=false;
 browser(t,(cmd,reply)=>{
  if(cmd.action==='call')reply({challenge:'original',value:{blocked:'verification'}});
  else if(cmd.action==='check')reply(answer);
  else reply({installed:true,ready:true,version:'1.13.11'});
 });
 const locationBefore=Object.getOwnPropertyDescriptor(globalThis,'location');
 Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:'#overview/goal/'+goal.id}});
 t.after(()=>locationBefore?Object.defineProperty(globalThis,'location',locationBefore):delete globalThis.location);
 document.querySelectorAll=()=>[];
 const api=async(path,{body})=>{
  if(JSON.parse(body).action==='poll'&&!delivered){
   delivered=true;
   return {request:{tool:'workbench_browser_snapshot',args:{sessionId:node.runId+'-item-0'}}};
  }
  return {};
 };
 const ui=createTmallBrowser({state,api,esc:String,currentWorkspace:()=>'default',
  act:async(kind,data)=>events.push([kind,data.runId]),toast:text=>notices.push(text)});
 await ui.tick();
 assert(ui.waiting(goal,node));
 for(const value of [null,{readable:false},{waiting:true,reason:'redirect'},{waiting:true,reason:'loading'}]){
  answer=value;
  await ui.switchTask(goal,node);
  assert(ui.waiting(goal,node));
  assert.deepEqual(events,[]);
 }
 assert.match(notices.join(' '),/跳转.*加载/);
 answer={readable:true};
 await Promise.all([ui.switchTask(goal,node),ui.switchTask(goal,node)]);
 assert.deepEqual(events,[['tmallChrome',node.runId]]);
 assert(!ui.waiting(goal,node));
});

test('the Tmall relay ignores old selection retries and a late verification callback',async t=>{
 const goal=pickGoal(),node=goal.flow.nodes[0],events=[],commands=[];
 goal.id=crypto.randomUUID();
 goal.tmallBrowser='chrome';
 const d=goal.flow.plan.dispatch={requiresTmall:true,muyajuProcess:{},reportSites:[{id:'agent-browser-sycm'}]};
 Object.assign(node,{id:'tmall',runId:crypto.randomUUID(),capability:'browser.investigate',browserHandoff:'tmall'});
 const state={agentBrowser:true,goals:[goal]};
 let answer;
 browser(t,(cmd,reply)=>{
  commands.push(cmd.action);
  if(cmd.action==='call')reply({challenge:'original',value:{blocked:'verification'}});
  else if(cmd.action==='check')answer=reply;
  else reply({installed:true,ready:true,version:'1.13.11'});
 });
 const locationBefore=Object.getOwnPropertyDescriptor(globalThis,'location');
 Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:'#overview/goal/'+goal.id}});
 t.after(()=>locationBefore?Object.defineProperty(globalThis,'location',locationBefore):delete globalThis.location);
 document.querySelector=()=>null;document.querySelectorAll=()=>[];
 const api=async(path,{body})=>JSON.parse(body).action==='poll'?
  {request:{tool:'workbench_browser_snapshot',args:{sessionId:node.runId+'-item-0'}}}:{};
 const ui=createTmallBrowser({state,api,esc:String,currentWorkspace:()=>'default',act:async kind=>events.push(kind)});
 await ui.tick();
 await ui.switchTask(goal,node);
 assert.deepEqual(commands,[]);
 delete d.reportSites;
 const pending=ui.tick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(typeof answer,'function');
 d.commission={employeeId:'flow-muyaju-selection'};
 answer({readable:true});await pending;
 await ui.tick();await ui.switchTask(goal,node);
 assert.deepEqual(commands,['status','call','check']);
 assert.deepEqual(events,[]);
});
