import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {createPlatform} from '../src/platform.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {investigateMarket} from '../src/taskflows/market-study.js';
import {reportSites} from '../src/browser/report-sites.js';
import {biExportTask} from '../public/report-computer.js';

const samples={
 dmp:[['商品名称','近30天销量(件)','账号'],['恒温花洒','611','hidden-account']],
 sycm:[['搜索词','搜索人数'],['恒温花洒','280']],
 bi:[['商品','价格(元)'],['恒温花洒','129']]
};
const all='结合达摩盘、生意参谋和边界 BI，分析花洒市场趋势、关键词需求和市场竞争';

test('a v0.53.0 interrupted selection can retry the same granted Chrome step without replaying an old click',async()=>{
 const site={id:'agent-browser-dmp',executorId:'agent-browser-dmp',revision:3,executorRevision:3,name:'达摩盘'};
 const node={id:'gather',runId:'old',title:'按选品方向分渠道取证',capability:'browser.investigate',status:'needs_input',
  browserProgress:{runId:'old',actions:[{label:'货品',site:'达摩盘'}]},error:'达摩盘 本机浏览器连接中断，请连接后重试。'};
 const g={id:'test',stage:'draft',mode:'flow',version:1,messages:[],artifacts:[],audit:[],text:'去达摩盘调研花洒新品',
  flow:{plan:{dispatch:{reportSites:[{...site}]}},nodes:[node],status:'blocked',calls:4,policy:{maxCalls:24}}};
 const active={...site,ready:true,supervised:true,loginRequired:false};
 const manager=createTaskflowManager({browserSites:()=>[active],event:(g,text)=>g.messages.push({text})});
 const say=async text=>{
  await manager.action({},g,{kind:'message',intent:'blockedStatus',text,routedVersion:1});
  return g.messages.at(-1).text;
 };
 assert.match(await say('卡在哪里？'),/货品.*未确认/);
 assert.equal(node.status,'needs_input');
 active.supervised=false;
 assert.match(await say('继续'),/授权总控/);
 active.supervised=true;
 active.revision++;
 assert.match(await say('继续'),/重新规划/);
 active.revision--;
 Object.assign(node,{browserHandoff:'dmp',browserHandoffIssue:'login'});
 await say('继续');
 assert.equal(node.status,'needs_input');
 delete node.browserHandoff;delete node.browserHandoffIssue;
 assert.match(await say('继续'),/正在重试/);
 assert.equal(node.status,'pending');
 assert.equal(g.version,1);
 assert.equal(g.flow.calls,4);
});
test('继续 re-observes old multi-entry stops on the same authorized site, never bypassing account or access checks',async()=>{
 for(const [key,name] of Object.entries({dmp:'达摩盘',sycm:'生意参谋',bi:'边界 BI'})){
  const id='agent-browser-'+key;
  const site={id,executorId:id,revision:3,executorRevision:3,name};
  const active={...site,ready:true,supervised:true,loginRequired:false};
  const node={id:'gather',runId:'old',title:'读取已授权的业务资料',capability:'browser.investigate',status:'needs_input',
   browserHandoff:key,error:name+' 页面有多个候选入口，请手动选择正确的店铺或榜单。点「接管浏览器」处理后自动继续。'};
  const g={id:'test',stage:'draft',mode:'flow',version:1,messages:[],artifacts:[],audit:[],text:'从'+name+'读取花洒市场排行，做市场趋势分析',
   flow:{plan:{dispatch:{reportSites:[site]}},nodes:[node],status:'blocked',calls:4,policy:{maxCalls:24}}};
  const manager=createTaskflowManager({browserSites:()=>[active],event:(g,text)=>g.messages.push({text})});
  const say=async text=>{
   await manager.action({},g,{kind:'message',intent:'blockedStatus',text,routedVersion:1});
   return g.messages.at(-1).text;
  };
  for(const issue of ['accountChoice','multipleTabs','login','permission','region']){
   node.browserHandoffIssue=issue;
   await say('继续');
   assert.equal(node.status,'needs_input');
  }
  node.browserHandoffIssue='ambiguous';
  assert.match(await say('卡在哪里？'),/按任务选择榜单/);
  active.supervised=false;
  assert.match(await say('继续'),/授权总控/);
  active.supervised=true;
  active.revision++;
  assert.match(await say('继续'),/重新规划/);
  active.revision--;
  assert.match(await say('继续'),/正在重试/);
  assert.equal(node.status,'pending');
  assert.equal(g.flow.calls,4);
 }
});
const reply=obj=>({message:{content:JSON.stringify(obj)}});
async function setup(t,{withModel=false,ready=true,assigned=true,offers=[],computer=false}={}){
 const root=await mkdtemp('/tmp/reports47-'),calls=[],opened=[];
 const browser=createBrowserService({computer,openSession:async(site,{directory})=>{
  const file=directory+'/'+site+'.bin';
  return {
   authed:existsSync(file),
   async login(){this.authed=true;},
   async open(){opened.push(site);},
   async frame(){return {host:'login.taobao.com',image:'data:image/png;base64,dGVzdA==',width:900,height:700};},
   async input(){this.authed=true;},
   async blocked(){return !this.authed;},
   async evaluate(){
    assert(this.authed);
    return {tables:[samples[site]],...(site==='sycm'?{url:'https://sycm.taobao.com/portal/home.htm'}:{})};
   },
   async save(){await writeFile(file,'saved');},
   async close(){}
  };
 }});
 const agentBrowser=browser.forWorkspace(root);
 const p=await createPlatform(root,{getBrowser:()=>ready?agentBrowser:null,workspace:()=>({id:'w',bindingRevision:1,employeeBindings:assigned?[selectionOwnerId]:[]}),
  offerSearch:async query=>{offers.push(query);return [];},
  modelCall:async(_,messages)=>{
   if(messages.length===1)return reply('ok');
   const c=JSON.parse(messages[1].content);
   calls.push(c);
   if(c.templates)return reply(basicFlow({text:c.goal}));
   if(c.phase==='selection_dispatch')return reply({fit:'high',reason:'核对数据',skills:[],siteId:c.sourcePlan?'agent-browser-dmp':null});
   if(c.phase==='analysis.opportunity'){
    const citationIds=c.analyses.flatMap(a=>a.citations.map(r=>r.id));
    return reply({decision:'advance',path:'new',direction:'核查恒温花洒',scenario:'家庭淋浴',ownFit:'需对照自有款',competitors:[],
     reasons:[{text:'有销量、搜索或价格记录，仍需确认具体款式。',citationIds}],requirements:['核实温控方式'],supplyChecks:['核实样品和到货成本'],
     limits:['仅限可见记录。'],crossChecks:citationIds.length>1?[{citationIds,sku:'unknown',period:'unknown',metric:'different',
      verdict:'insufficient',reason:'销量、搜索人数和标价的统计口径不同，无法确定同一款的实际成交价。',followUp:'补同款链接和同期成交明细。'}]:[]});
   }
   if(c.phase?.startsWith('analysis.')){
    const key={'analysis.market_trend':'dmp','analysis.market_competition':'ecbis','analysis.keyword_demand':'sycm'}[c.phase];
    if(c.muyajuProcess){
     const tables=c.evidence.filter(r=>r.kind==='table');
     const matches=tables.filter(r=>r.source.includes(key)||key==='dmp'&&r.source.includes('sycm'));
     const findings=(matches.length?matches:tables.slice(0,1)).map(r=>({
      conclusion:r.source.includes('dmp')?'恒温花洒近 30 天销量记录为 611 件。':r.source.includes('sycm')?'恒温花洒搜索人数为 280 人。':'恒温花洒页面标价为 129 元。',
      evidence:[{id:r.id,quote:r.text.split('\n')[1]}],limitations:['仅限本次可见行。']}));
     return reply({findings});
    }
    const row=c.evidence.find(r=>r.source.includes(key)&&r.kind==='table');
    return reply({findings:[{conclusion:'样本出现恒温花洒。',evidence:[{id:row.id,quote:row.text.split('\n')[1]}],limitations:['仅限可见行。']}]});
   }
   throw Error('unexpected model '+c.phase);
  }
 });
 t.after(async()=>{await p.close();await browser.close();await rm(root,{force:true,recursive:true});});
 if(withModel){
  const secretEnv='MODEL_SECRET_REPORT_ROUTING',saved=process.env[secretEnv];
  process.env[secretEnv]='stub';
  t.after(()=>{if(saved===undefined)delete process.env[secretEnv];else process.env[secretEnv]=saved;});
  const m=await p.workforce.saveModel(null,{name:'test',provider:'api',model:'test',secretEnv,endpoint:'https://model.example.com/v1/chat/completions'});
  await p.workforce.testModel(m.id);await p.pump();
  await p.flows.saveSettings({...p.flows.view().settings,modelId:m.id});
 }
 const enter=async(site,g)=>{
  const step=g?.flow.nodes.find(n=>n.browserHandoff===site);
  const task=step?{goalId:g.id,nodeId:step.id,runId:step.runId,version:g.version}:{};
  const request=(action,data)=>p.browserSession({action,site,...data},'operator');
  const {sessionId}=await request('start',task);
  await request('frame',{sessionId});
  await request('input',{sessionId,input:{kind:'click',x:40,y:50}});
  const done=await request('finish',{sessionId});
  assert.equal(done.resumed,!!g,done.message);
 };
 const pump=async id=>{
  for(let i=0;i<8;i++)await p.pump();
  return p.goals().find(g=>g.id===id);
 };
 const run=async (text,attachments)=>pump((await p.create({requestId:randomUUID(),executionMode:'flow',text,attachments})).id);
 const startAndRetry=async g=>{
  ready=true;
  await p.action(g.id,{kind:'retry',nodeId:g.flow.nodes.find(n=>n.capability==='browser.investigate').id,expectedVersion:g.version});
  return pump(g.id);
 };
 return {enter,run,pump,opened,calls,agentBrowser,startAndRetry,request:msg=>p.browserSession(msg,'operator')};
}

test('three requested dashboards pause independently, then feed the named analytics using real projected rows',async t=>{
 const {enter,run,pump,calls}=await setup(t,{withModel:true});
 let g=await run(all);
 for(const site of ['dmp','sycm','bi']){
  const step=g.flow.nodes.find(n=>n.capability==='browser.investigate');
  assert.equal(step?.browserHandoff,site,JSON.stringify(g.flow.nodes.map(n=>n.error)));
  assert.equal(g.artifacts.length,0);
  await enter(site,g);
  g=await pump(g.id);
 }
 assert.equal(g.stage,'review',JSON.stringify(g.flow.nodes.map(n=>n.error)));
 assert.equal(g.artifacts.filter(a=>a.browserObservation?.tables.length).length,3);
 const chain=g.flow.evidenceChain;
 assert.equal(chain.version,g.version);
 const findings=chain.items.filter(item=>item.conclusion==='样本出现恒温花洒。');
 assert.equal(findings.length,3);
 assert(findings.every(item=>g.flow.nodes.some(n=>n.status==='succeeded'&&n.title===item.step&&n.capability.startsWith('analysis.'))));
 const citations=findings.flatMap(item=>item.sources);
 assert.equal(new Set(citations.map(r=>r.url)).size,3);
 const report=g.artifacts.find(a=>a.taskId===g.flow.nodes.find(n=>n.capability==='result.compile').id);
 assert.match(report.body,/## 证据链/);
 assert.match(report.body,/样本出现恒温花洒。/);
 for(const ref of citations)assert(report.body.includes(ref.url)&&report.body.includes(ref.quote));
 assert(citations.every(r=>r.observedAt&&r.location.includes('第 2 行')));
 assert.equal(calls.filter(c=>c.phase?.startsWith('analysis.')).length,3);
 assert(!JSON.stringify([g,calls]).includes('hidden-account'));
 assert(g.artifacts.some(a=>a.evidence==='https://sycm.taobao.com/portal/home.htm'));
 assert.equal(calls.filter(c=>c.phase==='selection_dispatch').length,1);
});

async function resumeOnComputer(t,change){
 const {enter,run,pump,opened,request}=await setup(t,{withModel:true,computer:{hosted:true,pollMs:400,timeoutMs:3000}});
 await enter('dmp');
 await enter('sycm');
 const goal=await run(all);
 const step=goal.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(step.browserHandoff,'bi');
 assert.equal(goal.artifacts.length,0);
 assert.deepEqual(opened,['dmp','sycm']);
 if(change==='login')await enter('dmp');
 const {revision,plan}=await request({action:'computerInfo'});
 const savedAt=new Date().toISOString();
 const {link}=await request({action:'computerJoin',revision,key:plan.key,device:randomUUID(),
  sites:[{site:'dmp',savedAt},{site:'sycm',savedAt}]});
 const reads=[];
 const relay=(async()=>{
  for(;;){
   const {command,ended}=await request({action:'computerNext',link});
   if(ended)break;
   if(!command)continue;
   const {site,op,id}=command;
   if(op==='read')reads.push(site);
   const result=op==='read'?{condition:'ok',tables:[samples[site]],url:plan.sites.find(r=>r.site===site).endpoint}:
    op==='confirm'?{savedAt}:{released:true};
   await request({action:'computerReply',link,id,result});
  }
 })();
 try{
  if(change==='config'){
   const row=(await request({action:'status'})).sites.find(s=>s.site==='dmp');
   await request({action:'editSite',site:row.site,configRevision:row.configRevision,name:'达摩盘新入口名称',endpoint:row.endpoint,loginUrl:row.loginUrl});
  }
  const {sessionId,computer}=await request({action:'start',site:'bi',link,goalId:goal.id,nodeId:step.id,version:goal.version,runId:step.runId});
  assert.ok(computer);
  const done=await request({action:'finish',site:'bi',sessionId,receipt:randomUUID()});
  assert.equal(done.resumed,true,done.message);
  opened.length=0;
  const result=await pump(goal.id);
  assert.deepEqual(opened,[]);
  return {result,reads};
 }finally{
  await request({action:'computerDisconnect',link});
  await relay;
 }
}

test('saving the challenged BI login after pairing restarts the three-source step entirely on the computer',async t=>{
 const {result,reads}=await resumeOnComputer(t);
 assert.equal(result.stage,'review',statusOf(result));
 assert.deepEqual(reads,['dmp','sycm','bi']);
 assert.equal(result.artifacts.filter(a=>a.browserObservation?.tables.length).length,3);
});

test('pairing cannot renew a sibling login changed before pairing or a site edited after pairing',async t=>{
 for(const change of ['login','config']){
  const {result,reads}=await resumeOnComputer(t,change);
  assert.match(result.flow.nodes.find(n=>n.capability==='browser.investigate').error,/已变化/);
  assert.deepEqual(reads,[]);
 }
});

test('an initial missing browser can bind requested sites on retry without a new plan',async t=>{
 const {run,startAndRetry,opened}=await setup(t,{ready:false});
 const g=await run(all);
 assert.match(g.flow.plan.dispatch.reportIssue,/工作台浏览器/);
 assert.deepEqual(opened,[]);
 const resumed=await startAndRetry(g);
 assert.equal(resumed.version,g.version);
 assert.equal(resumed.flow.plan.dispatch.reportIssue,undefined);
 assert.deepEqual(resumed.flow.plan.dispatch.reportSites.map(s=>s.id),['agent-browser-dmp','agent-browser-sycm','agent-browser-bi']);
 assert.equal(resumed.flow.nodes.find(n=>n.capability==='browser.investigate').browserHandoff,'dmp');
});

test('the BI export shortcut cites the provided file and never sends a task to a dashboard',async t=>{
 const {run,opened}=await setup(t,{withModel:true,computer:{hosted:true}});
 const name='ecbis-竞店上新.csv';
 const g=await run(biExportTask,[{name,base64:Buffer.from('店铺,商品名称,价格,销量\n甲,恒温花洒,129,45').toString('base64')}]);
 assert.deepEqual(opened,[]);
 assert.equal(g.flow.plan.dispatch.sources,'files');
 assert(!g.flow.nodes.some(n=>n.capability==='browser.investigate'));
 assert.equal(g.stage,'review',statusOf(g));
 assert(g.flow.evidenceChain.items.some(item=>item.sources.some(s=>s.title.includes(name)&&s.quote.includes('恒温花洒'))));
});

test('direct dashboard reads do not need a model, unrelated and files-only work never uses them',async t=>{
 const {enter,run,opened}=await setup(t);
 await enter('sycm');
 const g=await run('读取生意参谋报表');
 assert.equal(g.stage,'review',JSON.stringify(g.flow.nodes.map(n=>n.error)));
 assert.deepEqual(opened,['sycm']);
 assert.equal(g.artifacts[0].browserObservation.siteName,'生意参谋');
 assert.match(g.artifacts[0].body,/280/);
 await run('只用附件中的生意参谋报表做关键词需求分析');
 await run('分析花洒市场趋势，不用浏览器');
 assert.deepEqual(opened,['sycm']);
 await run('做市场趋势分析，不要用达摩盘');
 assert.deepEqual(opened,['sycm','sycm']);
});

test('market study uses same-row labels, URL, date and snapshot for each registered dashboard, not a public snippet',async t=>{
 const {enter,agentBrowser}=await setup(t);
 for(const key of Object.keys(samples))await enter(key);
 const {runBrowserAgent}=await import('../src/workforce/browser-agent.js');
 const reports=agentBrowser.reports();
 const request='必须参考达摩盘、生意参谋和边界 BI，在1688选一款花洒';
 const study=basicFlow({text:request}).contract.decision.marketStudy;
 const result=await investigateMarket({study,request,model:{},sites:reports.sites(),local:[],check(){},record:async()=>{},
  reserveCall:async()=>true,readSite:site=>runBrowserAgent({goal:request,browserSiteId:site.id},{...reports})});
 assert.deepEqual(result.required,[],JSON.stringify(result.attempts));
 assert.equal(result.rows.length,3);
 assert.equal(result.query,'恒温花洒',result.summary);
 assert(result.rows.every(r=>r.url&&r.siteId&&r.observedAt&&r.snapshotId&&r.table===1&&r.row===2));
 assert.match(result.rows[0].text,/近30天销量 611件/);
 assert.deepEqual(result.rows[1].kinds,['traffic']);
});

test('a delegated market study prefers saved reports, but stops for explicit login before any public search',async()=>{
 for(const authorized of [false,true]){
  const request=authorized?'在1688选一款花洒':'参考生意参谋和边界 BI，在1688选一款花洒';
  const study=basicFlow({text:request}).contract.decision.marketStudy;
  const sites=reportSites.map(s=>({...s,scope:'website.read',ready:true,loginRequired:!authorized||s.site!=='sycm'}));
  const seen=[];
  await investigateMarket({study,request,sites,local:[],preferReports:true,check(){},record:async()=>{},
   readSite:async s=>{seen.push(s.site);return {status:'needs_input',summary:authorized?'当前未读到报表':'请登录并接管浏览器'};},
   web:{search:async()=>{seen.push('public');return []; }},publicAllowed:true});
  assert.deepEqual(seen,['sycm']);
 }
});

test('a source restriction applies to dashboards, independent of a later 1688 clause',async()=>{
 for(const [request,expected] of [
  ['只看生意参谋，在1688选一款花洒',['sycm']],
  ['不要用浏览器，在1688选一款花洒',[]],
  ['在1688选一款花洒，只查报价，不看生意参谋',[]]
 ]){
  const {decision}=basicFlow({text:request}).contract;
  const sites=reportSites.map(s=>({...s,scope:'website.read',ready:true}));
  const seen=[];
  if(decision.marketStudy)await investigateMarket({study:decision.marketStudy,request,sites,local:[],preferReports:true,
   check(){},record:async()=>{},readSite:async s=>{seen.push(s.site);return {status:'needs_input',summary:'当前未读到报表'};}});
  else assert(decision.procurementOnly);
  assert.deepEqual(seen,expected,request);
 }
});

test('short 1688 quote requests do not call market reports',()=>{
 for(const text of ['只在1688查花洒报价','只查 1688 上这款水龙头的报价']){
  const flow=basicFlow({text});
  assert.ok(flow.nodes.some(n=>n.capability==='sourcing.1688'));
  assert.ok(flow.contract.decision.procurementOnly);
 }
});

const newProduct='帮慕雅居做花洒选品，价格带 99–199 元，找值得跟进的新款，说明依据和采购需要核实的事项。';
const statusOf=g=>JSON.stringify([g.stage,g.flow.error,g.flow.nodes.map(n=>[n.capability,n.status,n.error])]);
test('a plain selection brief delegates research across channels and gives the supervisor the actual records for comparison',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run(newProduct);
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,['dmp','sycm','bi']);
 const {dispatch}=g.flow.plan;
 assert.equal(dispatch.employeeId,selectionOwnerId);
 assert.equal(dispatch.muyajuProcess.category,'花洒');
 assert.match(dispatch.muyajuProcess.priceBand,/99–199/);
 assert.deepEqual(dispatch.autoReports,['dmp','sycm','bi']);
 assert.deepEqual(g.flow.nodes.map(n=>n.capability),['browser.investigate','analysis.market_trend','analysis.market_competition','analysis.opportunity','result.compile']);
 assert(g.flow.nodes.slice(0,3).every(n=>n.assignment.employeeId===selectionOwnerId));
 assert(g.flow.nodes.slice(3).every(n=>n.assignment.employeeName==='目标总控'&&!n.assignment.employeeId));
 assert.deepEqual(calls.find(c=>c.phase==='selection_dispatch').sourcePlan.sources.map(s=>s.site),dispatch.autoReports);
 const check=calls.find(c=>c.phase==='analysis.opportunity');
 assert(!check.profile);
 const refs=check.analyses.flatMap(a=>a.citations);
 assert.equal(new Set(refs.map(r=>r.source)).size,3,JSON.stringify(refs));
 assert(refs.every(r=>r.quote&&r.location&&r.observedAt));
 const card=g.artifacts.find(a=>a.opportunity);
 assert.equal(card.opportunity.decision,'verify');
 assert.equal(card.opportunity.crossChecks[0].verdict,'insufficient');
 assert(g.messages.some(m=>m.author==='慕雅居选品负责人'&&m.text.includes('611')));
 assert(g.flow.evidenceChain.items.some(item=>item.sources.length===3&&item.status==='unverified'));
 assert(!JSON.stringify(g).includes('hidden-account'));
});

test('the bound role respects a restricted source and a workspace without the role does not use that process',async t=>{
 const {run,enter,opened}=await setup(t,{withModel:true});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('只看达摩盘，帮慕雅居做花洒选品');
 assert.deepEqual(opened,['dmp'],statusOf(g));
 assert.equal(g.stage,'review',statusOf(g));
 const card=g.artifacts.find(a=>a.opportunity);
 assert.equal(card.opportunity.decision,'verify');
 assert.match(card.body,/单一来源/);
 const other=await setup(t,{withModel:true,assigned:false});
 const standalone=await other.run(newProduct);
 assert(!standalone.flow.plan?.dispatch?.muyajuProcess);
 assert.deepEqual(other.opened,[]);
});

test('a compound selection and 1688 task retries employee research first, then reuses it in the market study',async t=>{
 const offers=[];
 const {run,startAndRetry,enter,pump,opened}=await setup(t,{withModel:true,ready:false,offers});
 let g=await run('帮慕雅居选一款花洒，再去1688查货源');
 assert(g.flow.plan?.dispatch?.mixedSourcing,statusOf(g));
 assert.match(g.flow.plan.dispatch.reportIssue,/启动工作台浏览器/);
 assert.equal(offers.length,0);
 g=await startAndRetry(g);
 for(const site of Object.keys(samples)){
  assert.equal(g.flow.nodes[0].browserHandoff,site,statusOf(g));
  assert.equal(offers.length,0);
  await enter(site,g);
  if(site==='bi')opened.length=0;
  g=await pump(g.id);
 }
 const step=g.flow.nodes.find(n=>n.capability==='evidence.collect');
 assert.equal(step.assignment.employeeName,'目标总控');
 assert.equal(step.status,'succeeded',statusOf(g));
 assert.deepEqual(opened,['dmp','sycm','bi','1688']);
 assert.equal(step.marketBrief.rows.length,3);
 assert.equal(step.marketBrief.query,'恒温花洒');
 assert.equal(offers.length,0); // The agent browser opened 1688 without an alternate search.
});

test('the employee selects distinct sources for extensions and leads, and respects excluded channels',async t=>{
 const {enter,run,opened}=await setup(t,{withModel:true});
 for(const site of Object.keys(samples))await enter(site);
 for(const [text,path,expected] of [
  ['评估基础款花洒能不能加配件做衍生款','extension',['bi']],
  ['小红书上的花洒值得跟吗','external',['dmp','sycm','bi']],
  ['产品部推荐了一款花洒，值得跟吗','internal',['dmp','sycm','bi']],
  ['帮慕雅居做花洒选品，别查竞店','opportunity',['dmp','sycm']]
 ]){
  opened.length=0;
  const g=await run(text);
  const route=g.flow.plan?.dispatch;
  assert.equal(route?.muyajuProcess?.path,path,statusOf(g));
  assert.deepEqual(opened,expected,text);
  if(['external','internal'].includes(path))assert(route.muyajuProcess.sources.some(s=>s.lead&&s.purpose.includes('天猫')));
  if(path==='extension')assert(route.skills.some(s=>s.id==='analysis.product_styles'));
  if(text.includes('别查竞店'))assert(!route.skills.some(s=>s.id==='analysis.market_competition'));
 }
});

test('a delegated market study retains the original row number when another offer is outside the requested price band',async t=>{
 const {enter,agentBrowser}=await setup(t);
 await enter('dmp');
 const request='参考达摩盘，在1688选一款花洒';
 const study=basicFlow({text:request}).contract.decision.marketStudy;
 const result=await investigateMarket({study,request,model:{},sites:agentBrowser.reports().sites(),local:[],check(){},record:async()=>{},
  muyajuProcess:{category:'花洒',priceBand:'99–199 元'},reserveCall:async()=>true,readSite:site=>({status:'succeeded',artifacts:[{
   title:site.name,body:'本次可见表格',evidence:site.endpoint,browserObservation:{siteId:site.id,snapshotOnly:true,snapshotId:'record',
   tables:[[['商品名称','近30天销量(件)','价格(元)'],['高端花洒','900','899'],['恒温花洒','611','129']]]}
  }]})});
 assert.equal(result.rows.length,1,result.summary);
 assert.equal(result.rows[0].row,3);
 assert.equal(result.query,'恒温花洒');
});
