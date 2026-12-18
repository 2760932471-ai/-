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
import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';
import {researchProgress} from '../public/research-progress.js';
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
async function setup(t,{withModel=false,probe,ready=true,assigned=true,offers=[],computer=false,planner,review,employee,advice,judge,adjust,decide,scope}={}){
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
 const p=await createPlatform(root,{getBrowser:()=>ready?agentBrowser:null,workspace:scope||(()=>({id:'w',bindingRevision:1,employeeBindings:assigned?[selectionOwnerId]:[]})),
  offerSearch:async query=>{offers.push(query);return [];},
  modelCall:async(_,messages)=>{
   if(messages.length===1)return probe?probe():reply('ok');
   const c=JSON.parse(messages[1].content);
   calls.push(c);
   if(c.templates)return reply(basicFlow({text:c.goal}));
   if(c.phase==='text_response')return {message:{content:'Which option should we prototype?'}};
   if(c.phase==='employee_proposal')return reply(employee?employee(c):null);
   if(c.phase==='employee_recommendation')return reply(advice?advice(c):null);
   if(c.phase==='selection_consensus')return reply(decide?decide(c):null);
   if(c.phase==='goal_review')return reply(judge?judge(c):{state:'enough',reason:'核对了本次引文与反例，仅回答已查部分。',refs:c.evidence.map(e=>e.ref)});
   if(c.phase==='goal_replan')return reply(adjust?adjust(c):{skillId:null,source:null,reason:'没有补查所需的同口径证据。'});
   if(c.phase==='selection_research_review'&&review)return reply(review(c));
   if(['selection_dispatch','selection_research_repair'].includes(c.phase)&&planner)return reply(planner(c));
   if(c.phase==='selection_dispatch')return reply({fit:'high',reason:'核对数据',skills:[],siteId:c.sourcePlan?'agent-browser-dmp':null});
   if(c.phase==='analysis.opportunity'){
    const citationIds=c.analyses.flatMap(a=>a.citations.map(r=>r.id));
    const qualitative=c.muyajuProcess?.qualitative;
    return reply({decision:qualitative?'verify':'advance',path:'new',direction:'核查恒温花洒',
     ...(qualitative?{directions:[{name:'核查恒温花洒',priority:'优先验证',scenario:'家庭淋浴',observation:'资料中出现恒温花洒。',
      hypothesis:'温度稳定可能影响体验。',alternative:'也可能受外观影响。',test:'同外观对照出水温度。',goWhen:'体验改善后再试样。',stopWhen:'没有差别就暂缓。',citationIds}]}:{}),scenario:'家庭淋浴',ownFit:'需对照自有款',competitors:[],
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
 const say=async(g,text)=>{
  await p.action(g.id,{kind:'message',text,intent:'auto',requestId:randomUUID()});
  return pump(g.id);
 };
 return {enter,run,pump,opened,calls,agentBrowser,startAndRetry,say,p,request:msg=>p.browserSession(msg,'operator')};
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
 assert.deepEqual(opened,['sycm'],'排除达摩盘不代表自动指定另一个网站');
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
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>{
  const plan=researchAnswer(['dmp','sycm','bi'],{skill:'analysis.market_trend'});
  plan.skills.push({id:'analysis.market_competition',question:'对照其他款式的供应差异'});
  plan.research.sources[0].signals=['销量'];
  Object.assign(plan.research.sources[1],{subject:'keyword',signals:['搜索人数']});
  return plan;
 }});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run(newProduct);
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,['dmp','sycm','bi']);
 const {dispatch}=g.flow.plan;
 assert.equal(dispatch.employeeId,selectionOwnerId);
 assert.equal(dispatch.muyajuProcess.category,'花洒');
 assert.match(dispatch.muyajuProcess.priceBand,/99–199/);
 assert.equal(dispatch.autoReports,undefined);
 assert.deepEqual(dispatch.muyajuProcess.research.sources.map(s=>s.id),['agent-browser-dmp','agent-browser-sycm','agent-browser-bi']);
 assert.deepEqual(g.flow.nodes.map(n=>n.capability),['browser.investigate','analysis.market_trend','analysis.market_competition','analysis.opportunity','result.compile']);
 assert(g.flow.nodes.slice(0,3).every(n=>n.assignment.employeeId===selectionOwnerId));
 assert(g.flow.nodes.slice(3).every(n=>n.assignment.employeeName==='目标总控'&&!n.assignment.employeeId));
 const inventory=calls.find(c=>c.phase==='selection_dispatch').sourcePlan.sources;
 assert.deepEqual(inventory.map(s=>s.site).filter(Boolean).sort(),['bi','dmp','sycm']);
 assert(!inventory.some(s=>s.id==='tmall'),'选品默认不向总控提供天猫入口');
 assert(!inventory.some(s=>s.required));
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
 let g=await run('帮慕雅居结合达摩盘、生意参谋和边界 BI 选一款花洒，再去1688查货源');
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
 assert.equal(step.marketBrief.rows.length,3,JSON.stringify([step.marketBrief,g.flow.plan.contract.decision.marketStudy]));
 assert.equal(step.marketBrief.query,'恒温花洒');
 assert.equal(offers.length,0); // The agent browser opened 1688 without an alternate search.
});

test('the employee selects distinct sources for extensions and leads, and respects excluded channels',async t=>{
 let missions;
 const {enter,run,opened}=await setup(t,{withModel:true,planner:()=>researchAnswer(missions)});
 for(const site of Object.keys(samples))await enter(site);
 for(const [text,path,expected] of [
  ['评估基础款花洒能不能加配件做衍生款','extension',['bi']],
  ['小红书上的花洒值得跟吗','external',['dmp','sycm','bi']],
  ['产品部推荐了一款花洒，值得跟吗','internal',['dmp','sycm','bi']],
  ['帮慕雅居做花洒选品，别查竞店','opportunity',['dmp','sycm']]
 ]){
  missions=path==='opportunity'?[...expected,'bi']:expected;
  opened.length=0;
  const g=await run(text);
  const route=g.flow.plan?.dispatch;
  assert.equal(route?.muyajuProcess?.path,path,statusOf(g));
  assert.deepEqual(opened,expected,text);
  assert.deepEqual(route.muyajuProcess.research.sources.map(s=>s.id),expected.map(site=>'agent-browser-'+site));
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

const researchAnswer=(keys,options={})=>({
 fit:'high',reason:'根据这次任务检查最有区分力的原始证据。',
 skills:[{id:options.skill||'analysis.product_styles',question:'本款的价格差异是否值得补查？'}],category:'花洒',
 research:{decision:'花洒哪个款式值得继续核查',hypothesis:'不同款式的价差足以影响选择',
  counterexample:'同一款式价格相近，差异来自配件',finishWhen:'有原始价格和对应款式，并说明缺失的规格',
  sources:keys.map(key=>({id:key==='workspace'?key:'agent-browser-'+key,question:'哪些款式存在价差',
   why:'核实每个款式实际标价',signals:['价格'],enoughWhen:'有同一时期的直接报价',subject:'product',
   ...(options.conditional?.includes(key)?{ifNeeded:'只有规格不能解释价格差时补查'}:{})}))}
});

test('a supervisor can plan just one question instead of inheriting all default sites and analyses',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('给慕雅居做花洒选品，先看哪种款式值得跟进');
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,['bi']);
 const {dispatch}=g.flow.plan;
 assert.equal(dispatch.autoReports,undefined);
 assert.deepEqual(dispatch.skills.map(s=>s.id),['analysis.product_styles']);
 assert.deepEqual(dispatch.reportSites.map(s=>s.id),['agent-browser-bi']);
 assert.deepEqual(dispatch.muyajuProcess.sources.map(s=>s.id),['agent-browser-bi']);
 assert.match(g.messages.find(m=>m.text.includes('待验证')).text,/反例.*配件[\s\S]*结束条件/);
 const analysis=calls.find(c=>c.phase==='analysis.product_styles');
 assert.equal(analysis.muyajuProcess.research.decision,dispatch.muyajuProcess.research.decision);
 assert.deepEqual(analysis.evidence.map(e=>e.source).filter(s=>s.includes('taobao')),[]);
});

test('an explicit source survives a model omission and an early finish, without widening an exclusive source',async t=>{
 const planner=()=>researchAnswer(['bi','dmp','sycm','unregistered'],{conditional:['dmp','sycm']});
 const review=c=>({state:'enough',refs:[c.evidence[0].ref],reason:'仅凭当前样本已能判断。',next:null});
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner,review});
 for(const site of Object.keys(samples))await enter(site);
 const first=await run('给慕雅居做花洒选品，只看边界 BI 和达摩盘');
 assert.equal(first.stage,'review',statusOf(first));
 assert.deepEqual(opened,['bi','dmp']);
 const reviewCall=calls.find(c=>c.phase==='selection_research_review');
 assert(reviewCall.pending[0].required);
 assert.equal(reviewCall.pending[0].ifNeeded,undefined);
 assert.equal(reviewCall.evidence[0].source,'agent-browser-bi');
 assert.doesNotMatch(JSON.stringify(reviewCall),/hidden-account|https?:/);
 assert(!JSON.stringify(first.flow.plan.dispatch).includes('unregistered'));
});

test('an optional source is retired only on a valid row-based review and the task records the actual choice',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,
  planner:()=>researchAnswer(['bi','sycm'],{conditional:['sycm']}),
  review:c=>({state:'enough',refs:c.evidence.map(r=>r.ref),reason:'已查到可用标价，问题无需搜索热度。',next:null})});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('调研慕雅居花洒选品，找一个标价样本');
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,['bi']);
 const node=g.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(node.reportResearch.sites[1].status,'skipped');
 assert.match(node.reportResearch.sites[0].review,/无需搜索热度/);
 const evidence=calls.find(c=>c.phase==='analysis.opportunity').muyajuProcess;
 assert.deepEqual(evidence.reviews[0].skipped,['agent-browser-sycm']);
 assert(!evidence.gaps.length);
 assert.doesNotMatch(g.artifacts.find(a=>a.opportunity).body,/未引用生意参谋/);
});

test('a workspace answer can rely on supplied evidence alone, despite all dashboards being available',async t=>{
 const {run,enter,opened}=await setup(t,{withModel:true,planner:()=>researchAnswer(['workspace'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('帮慕雅居做花洒选品，分析不同配件的价格差。',[
  {name:'本店标价.csv',base64:Buffer.from('商品名称,价格\n恒温花洒,129\n双头花洒,149').toString('base64')}
 ]);
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,[]);
 assert.equal(g.flow.plan.dispatch.sources,'workspace');
 assert(!g.flow.nodes.some(n=>n.capability==='browser.investigate'));
});

test('preferred sites are available choices and negative constraints narrow the inventory before planning',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi','sycm'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('帮慕雅居做花洒选品，优先参考达摩盘和边界 BI，不看生意参谋');
 const inventory=calls.find(c=>c.phase==='selection_dispatch').sourcePlan.sources;
 assert(!inventory.some(s=>s.required||s.site==='sycm'));
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,['bi']);
 assert.match(g.flow.plan.dispatch.muyajuProcess.gaps.join(''),/不在本次可用范围/);
});

test('goal-specific analysis can stop before purchasing, with an explicit request for a recommendation still honored',async t=>{
 const {run,enter,opened}=await setup(t,{withModel:true,planner:()=>{
  const choice=researchAnswer(['bi']);
  choice.research.outcome='answer';
  return choice;
 }});
 await enter('bi');
 for(const needsDecision of [false,true]){
  const g=await run('按慕雅居选品流程核对花洒标价'+(needsDecision?'，判断是否值得跟进':''));
  assert.equal(g.stage,'review',statusOf(g));
  assert.equal(g.flow.nodes.some(n=>n.capability==='analysis.opportunity'),needsDecision);
 }
 assert.deepEqual(opened,['bi','bi']);
});

test('a malformed research plan gets one repair attempt before any website opens, and a second failure cannot trigger a three-site tour',async t=>{
 for(const repairable of [true,false]){
  const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:c=>{
   if(repairable&&c.phase==='selection_research_repair')return researchAnswer(['bi']).research;
   const wrong=researchAnswer(['sycm']);
   delete wrong.research.finishWhen;
   return wrong;
  }});
  for(const site of Object.keys(samples))await enter(site);
  const g=await run('给慕雅居做花洒选品，核查实际标价',[
   {name:'现价.csv',base64:Buffer.from('商品名称,价格\n花洒,99').toString('base64')}
  ]);
  assert.equal(calls.filter(c=>c.phase==='selection_research_repair').length,1);
  assert.deepEqual(opened,repairable?['bi']:[]);
  assert.equal(g.stage,'review',statusOf(g));
  if(!repairable)assert.match(g.flow.plan.dispatch.reason,/仅用已有资料/);
 }
});

test('an incomplete plan with a required source can be repaired without losing the user constraint',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:c=>
   c.phase==='selection_research_repair'?researchAnswer(['bi']).research:researchAnswer(['dmp'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('慕雅居花洒选品，只用边界 BI 核查实际标价');
 assert.equal(calls.filter(c=>c.phase==='selection_research_repair').length,1);
 assert.deepEqual(opened,['bi']);
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(g.flow.plan.dispatch.muyajuProcess.sampleSources,['边界 BI']);
 assert.match(g.artifacts.find(a=>a.opportunity).body,/边界 BI 仅核对了已读样本/);
});

test('existing quoted evidence can retire an optional web query before opening Chrome, but not a requested website',async t=>{
 for(const required of [false,true]){
  const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['workspace','bi'],{conditional:['bi']}),
   review:c=>({state:'enough',refs:[c.evidence[0].ref],reason:'原始表格已有同款价格。',next:null})});
  await enter('bi');
  const g=await run('给慕雅居做花洒选品，查一个恒温花洒标价样本'+(required?'，同时核对边界 BI':''),[
   {name:'本店标价.csv',base64:Buffer.from('商品名称,价格,手机号\n恒温花洒,129,13898761234').toString('base64')}
  ]);
  assert.equal(g.stage,'review',statusOf(g));
  assert.deepEqual(opened,required?['bi']:[]);
  const review=calls.find(c=>c.phase==='selection_research_review');
  if(!required){
   assert.equal(review.latest.source,'workspace');
   assert.equal(review.canFinish,true);
   assert.doesNotMatch(JSON.stringify(review),/13898761234|手机号/);
   assert.deepEqual(g.flow.plan.dispatch.muyajuProcess.research.workspaceReview.skipped,['agent-browser-bi']);
   assert(!g.flow.nodes.some(n=>n.capability==='browser.investigate'));
  }
 }
});
test('a workspace order count cannot stand in for price, even when the reviewer tries to finish',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['workspace','bi'],{conditional:['bi']}),
  review:c=>({state:'enough',refs:[c.evidence[0].ref],reason:'订单足够。',next:null})});
 await enter('bi');
 const g=await run('慕雅居花洒选品，核实恒温花洒的标价',[
  {name:'订单.csv',base64:Buffer.from('商品名称,销量\n恒温花洒,722').toString('base64')}
 ]);
 assert.equal(g.stage,'review',statusOf(g));
 assert.equal(calls.find(c=>c.phase==='selection_research_review').canFinish,false);
 assert.deepEqual(opened,['bi']);
});

test('a mixed sourcing task can investigate just the selected retail question and reuse it before 1688',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>{
  const c=researchAnswer(['dmp','bi'],{conditional:['bi']});
  Object.assign(c.research.sources[0],{question:'核实花洒销量',signals:['销量'],enoughWhen:'同款的可见销量'});
  return c;
 },review:c=>({state:'enough',refs:[c.evidence[0].ref],reason:'已有销量依据，下一步查供货。',next:null})});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('帮慕雅居选一款花洒，再去1688查货源');
 assert(g.flow.plan.dispatch.mixedSourcing,statusOf(g));
 assert.equal(g.flow.nodes.find(n=>n.capability==='evidence.collect').status,'succeeded',statusOf(g));
 assert.deepEqual(opened,['dmp','1688']);
 assert.deepEqual(g.flow.plan.dispatch.muyajuProcess.reviews[0].skipped,['agent-browser-bi']);
 assert.equal(calls.filter(c=>c.phase==='selection_dispatch').length,1);
 assert.equal(g.flow.nodes.find(n=>n.capability==='evidence.collect').marketBrief.rows.length,1);
});

test('employee changes method, flags an objection and independent review triggers one authorized, non-repeating supplement',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,
  planner:()=>researchAnswer(['bi'],{skill:'analysis.market_trend'}),
  employee:()=>({reason:'标价不足以判断成交，先看款式。',objection:'标价能反映销量吗？',
   skills:[{id:'analysis.product_styles',question:'核对商品和价格'}]}),
  judge:c=>c.evidence.some(e=>e.source==='agent-browser-dmp')?
   {state:'enough',reason:'核实了当期销量和对应标价，无法据此推出增长。',refs:c.evidence.map(e=>e.ref),
    objections:[{id:'o1',decision:'upheld',resolution:'价格不能替代交易记录，已另查销量。',refs:c.evidence.map(e=>e.ref)}]}:
   {state:'missing',reason:'只有标价，缺少实际成交依据。',refs:c.evidence.map(e=>e.ref),focus:'该款是否有交易'},
  adjust:()=>({reason:'核实成交与价格是否一致',skillId:'analysis.market_trend',question:'核对销量',
   source:{id:'agent-browser-dmp',question:'同类商品销量',why:'标价仅为供应线索',signals:['销量'],subject:'product',comparison:'single',enoughWhen:'核实当期销量'}})});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('慕雅居做花洒选品，看看哪些款值得继续核实');
 assert.equal(g.stage,'review',statusOf(g));
 const state=g.flow.supervision;
 assert.deepEqual(opened,['bi','dmp'],JSON.stringify([state,statusOf(g)]));
 assert.equal(state.changes.length,1);
 assert.equal(state.verdict.state,'enough',JSON.stringify(state.verdict));
 assert.equal(state.verdict.responses[0].id,'o1');
 assert.equal(state.verdict.citations.length,2);
 assert.equal(state.work.filter(w=>w.findings).length,2);
 assert.equal(calls.filter(c=>c.phase==='goal_review').length,2);
 assert.deepEqual(calls.filter(c=>c.phase?.startsWith('analysis.')).map(c=>c.phase),
  ['analysis.product_styles','analysis.market_trend','analysis.opportunity']);
 assert.equal(calls.find(c=>c.phase==='analysis.market_trend').sharedContext.peerReports.length,1);
 assert(!JSON.stringify(g).includes('hidden-account'));
});

test('an invalid independent citation cannot certify a study or grant a new site',async t=>{
 const {run,enter,opened,calls,p}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi']),
  judge:()=>({state:'enough',reason:'假装查到成交',refs:['invented']}),
  adjust:()=>{throw Error('必须拒绝');}});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('帮慕雅居分析花洒选品，只看边界 BI');
 assert.equal(g.stage,'review',statusOf(g));
 assert.deepEqual(opened,['bi']);
 assert.equal(g.flow.supervision.verdict.state,'partial');
 assert.equal(calls.filter(c=>c.phase==='goal_replan').length,0);
 assert.equal(g.artifacts.find(a=>a.opportunity).opportunity.decision,'verify');
 assert.match(g.messages.at(-1).text,/阶段结论|验收/);
 assert.equal(researchProgress(g).partial,true);
 await assert.rejects(p.action(g.id,{kind:'complete',expectedVersion:g.version}),/独立复核/);
});

test('an objection cannot be dropped by a reviewer and the same evidence cannot keep a supervisor running',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi']),
  employee:()=>({reason:'核对标价和款式',skills:[{id:'analysis.product_styles',question:'核对报价'}],objection:'标价是否含配件'}),
  adjust:()=>({reason:'没有新证据',skillId:'analysis.product_styles',question:'再看一次报价',source:null})});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('给慕雅居做花洒选品，判断这个品类');
 assert.equal(g.stage,'review',statusOf(g));
 assert.equal(g.flow.supervision.verdict.state,'partial');
 assert.match(g.flow.supervision.verdict.issues.join(''),/含配件/);
 assert.deepEqual(opened,['bi']);
 assert.equal(calls.filter(c=>c.phase==='goal_replan').length,1);
 assert.equal(g.flow.supervision.changes.length,0);
});

test('a second task can reuse prior experience, but previous quotations are not new evidence',async t=>{
 const {run,enter,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi'])});
 await enter('bi');
 const first=await run('慕雅居花洒选品，推荐两款');
 const second=await run('给慕雅居做花洒选品，核查款式');
 const previous=calls.filter(c=>c.phase==='selection_dispatch').at(-1).businessMemory;
 assert.equal(previous.previous[0].goalId,first.id);
 // UUIDs and the timestamp's milliseconds can coincidentally contain the
 // sample price. Check what the model actually receives as business history.
 const history={...previous,previous:previous.previous.map(({goalId,at,...content})=>content)};
 assert(!JSON.stringify(history).includes('129'));
 assert.equal(second.flow.supervision.verdict.evidenceCount,1);
 assert.equal(second.flow.supervision.verdict.state,'enough',JSON.stringify(second.flow.supervision.verdict));
 await run('仅用附件给慕雅居做花洒选品');
 assert.equal(calls.filter(c=>c.phase==='selection_dispatch').at(-1).businessMemory,undefined);
});

test('business reminders are user-managed, survive a new task and cannot substitute for fresh evidence',async t=>{
 const {run,enter,say,calls,opened,p}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi'])});
 await enter('bi');
 const first=await run('慕雅居花洒选品，推荐两款');
 const note='按整套到货成本比较，先核实配件';
 let g=await say(first,'记住，'+note);
 assert.match(g.messages.at(-1).text,/已记录/);
 g=await say(first,'记住，https://example.org/hidden');
 assert.match(g.messages.at(-1).text,/只保留在讨论/);
 g=await say(g,'查看业务记忆');
 assert.match(g.messages.at(-1).text,/到货成本/);
 assert.doesNotMatch(g.messages.at(-1).text,/hidden/);
 assert.equal(g.version,first.version);
 const next=await run('给慕雅居做花洒选品，核实报价');
 assert.deepEqual(next.flow.supervision.memory.userNotes.map(n=>n.value),[note]);
 const progress=researchProgress(next);
 assert.match(progress.status,/复核通过/);
 assert.match(JSON.stringify(progress),/参考 1 个同类任务和 1 条业务提醒/);
 assert(!JSON.stringify(progress).includes(note));
 g=await say(next,'清除本类目业务记忆');
 assert.match(g.messages.at(-1).text,/已停止/);
 assert.match((await say(g,'查看业务记忆')).messages.at(-1).text,/暂无/);
 const third=await run('帮慕雅居做花洒选品，核实款式差异');
 assert.deepEqual(calls.filter(c=>c.phase==='selection_dispatch').at(-1).businessMemory.userNotes,[]);
 assert.deepEqual(opened,['bi','bi','bi']);
 assert.equal(third.flow.supervision.verdict.evidenceCount,1);
 const accepted=await acceptRequiredArtifacts(p,third);
 assert.equal(accepted.stage,'completed',accepted.messages.at(-1).text);
});

test('a supervisor cannot use a supplemental investigation to override an explicit site restriction',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi']),
  judge:c=>({state:'missing',reason:'标价无法证明销量。',refs:c.evidence.map(r=>r.ref)}),
  adjust:()=>({reason:'再看销量',skillId:'analysis.market_trend',question:'是否有销量',
   source:{id:'agent-browser-dmp',signals:['销量'],why:'交叉核实',question:'核实销量',enoughWhen:'能查到当期成交'}})});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('慕雅居花洒选品，只用边界 BI 进行分析');
 assert.deepEqual(opened,['bi']);
 assert.equal(g.flow.supervision.verdict.state,'partial');
 assert.equal(g.flow.supervision.changes.length,0);
 assert.deepEqual(calls.find(c=>c.phase==='goal_replan')?.remaining,[]);
});

for (const kind of ['open','duplicate','dismissed'])test('method change without an explicit objection still requires one cited ruling - '+kind,async t=>{
 const {run,enter,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi'],{skill:'analysis.market_trend'}),
  employee:()=>({reason:'本题只有规格与标价。',skills:[{id:'analysis.product_styles',question:'核对商品和价格'}]}),
  judge:c=>{
   const refs=c.evidence.map(e=>e.ref),objection={id:'o1',decision:kind==='open'?'open':'dismissed',resolution:'记录对应原来的规格与标价，只能回答本次报价。',refs};
   return {state:'enough',reason:'只核对报价。',refs,objections:kind==='duplicate'?[objection,{...objection,decision:'upheld'}]:[objection]};
  }});
 await enter('bi');
 const g=await run('给慕雅居做花洒选品，只看边界 BI，判断这个品类');
 const check=calls.find(c=>c.phase==='goal_review');
 assert.equal(check.division.changed,true);
 assert.deepEqual(check.division.proposed,['analysis.market_trend']);
 assert.deepEqual(check.division.chosen,['analysis.product_styles']);
 assert.match(check.objections[0].text,/总控初议/);
 assert.equal(g.flow.supervision.verdict.state,kind==='dismissed'?'enough':'partial',JSON.stringify(g.flow.supervision.verdict));
 if(kind==='dismissed')assert.equal(g.flow.supervision.verdict.responses[0].decision,kind);
});

const sampleGoal='99–199 元手持花洒，近期哪些产品方向值得打样。';
test('打样方向先看当前空间的岗位、技能和报表，负责人能在访问前改变总控初案',async t=>{
 const alternate=researchAnswer(['dmp','sycm'],{skill:'analysis.market_trend'});
 alternate.research.sources[0].signals=['销量'];
 alternate.research.sources[1].signals=['搜索人数'];
 const {enter,run,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi']),
  employee:()=>({...alternate,objection:'单独标价不能验证近期需求，先核对成交与搜索。'}),
  decide:()=>({choice:'employee',reason:'先核对实际需求。'})});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run(sampleGoal),d=g.flow.plan.dispatch;
 assert.equal(d?.employeeId,selectionOwnerId,statusOf(g));
 assert.equal(d.muyajuProcess.category,'手持花洒');
 assert.equal(d.muyajuProcess.priceBand,'99–199 元');
 assert.deepEqual(calls.slice(0,3).map(c=>c.phase),['selection_dispatch','employee_proposal','selection_consensus']);
 const [first,proposal]=calls;
 for(const directory of [first.sourcePlan,proposal.availableResearch]){
  assert.equal(directory.priceBand,'99–199 元');
  assert.deepEqual(directory.sources.map(s=>s.id).sort(),['agent-browser-bi','agent-browser-dmp','agent-browser-sycm'],
   '总控和主办负责人可见相同的授权报表，不含天猫');
 }
 assert(proposal.options.some(s=>s.id==='analysis.market_trend'));
 assert.equal(proposal.questions[0].id,'agent-browser-bi');
 assert.equal(d.considered.responded,true);
 assert.match(d.proposal.resolution,/采纳/);
 assert.deepEqual(opened,['dmp','sycm'],statusOf(g));
 assert(!g.flow.nodes.some(n=>n.capability==='sourcing.1688'));
 assert(g.flow.nodes.some(n=>n.capability==='analysis.opportunity'));
 assert(g.messages.some(m=>m.text.includes('可选技能')&&m.text.includes('达摩盘')&&m.text.includes('生意参谋')));
});
test('总控亲自评估打样也有技能、来源目录，排除的网站和员工均不可用',async t=>{
 const {enter,run,opened,calls}=await setup(t,{withModel:true,planner:()=>researchAnswer(['bi'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('总控自己判断手持花洒优先打样哪个方向，不要查达摩盘');
 assert.equal(g.flow.plan.dispatch?.employeeId,null,statusOf(g));
 const plan=calls.find(c=>c.phase==='selection_dispatch');
 assert(!plan.employee);
 assert(plan.methods.some(s=>s.id==='analysis.product_styles'));
 assert(plan.availableResearch.sources.some(s=>s.id==='agent-browser-sycm'));
 assert(!plan.availableResearch.sources.some(s=>s.id==='agent-browser-dmp'));
 assert(!calls.some(c=>c.phase==='employee_proposal'));
 assert.deepEqual(opened,['bi']);
});
test('未命中选品术语时按业务决策语义复核，员工不能扩到目录外的网站',async t=>{
 const {enter,run,opened,calls}=await setup(t,{withModel:true,
  planner:()=>({...researchAnswer(['sycm']),domain:'selection'}),
  employee:()=>researchAnswer(['bi','unregistered'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run('预算只够一个系列，下一季应该押哪种浴室喷头？');
 assert.equal(g.flow.plan.dispatch?.employeeId,selectionOwnerId,statusOf(g));
 assert.match(g.flow.plan.dispatch.proposal.resolution,/未切换/);
 assert(!calls.some(c=>c.phase==='selection_consensus'));
 assert.deepEqual(opened,['sycm']);
});
test('旧打样任务误排未指定网站的采集与无采购品类的查价，继续时整体重评，查询状态不触发操作',async()=>{
 const g={id:'test',stage:'draft',mode:'flow',version:1,messages:[],artifacts:[],audit:[],text:sampleGoal,
  flow:{plan:{contract:{criteria:null}},nodes:[
   {id:'reviews',status:'needs_input',capability:'browser.investigate',error:'没有找到适用的网站，请补充网站用途或指定网站'},
   {id:'suppliers',status:'needs_input',capability:'sourcing.1688',error:'目前尚未核实可用于采购检索的品类。'}
  ],status:'blocked',calls:4,policy:{maxCalls:24}}};
 const manager=createTaskflowManager({event:(g,text)=>g.messages.push({text})});
 const say=text=>manager.action({},g,{kind:'message',intent:'blockedStatus',text,routedVersion:1});
 await say('卡在哪里？');
 assert.match(g.messages.at(-1).text,/重新核对/);
 assert.equal(g.version,1);
 await say('继续');
 assert.equal(g.flow.status,'planning');
 assert.equal(g.version,2);
});


test('没有绑定负责人时，打样决策由总控评估已授权报表和本空间技能',async t=>{
 const {enter,run,opened,calls}=await setup(t,{assigned:false,withModel:true,planner:()=>researchAnswer(['bi'])});
 for(const site of Object.keys(samples))await enter(site);
 const g=await run(sampleGoal);
 const d=g.flow.plan.dispatch,first=calls.find(c=>c.phase==='selection_dispatch');
 assert.equal(d?.employeeId,null,statusOf(g));
 assert(!first.employee);
 assert(first.methods.some(m=>m.id==='analysis.product_styles'));
 assert.deepEqual(first.availableResearch.sources.map(s=>s.id).sort(),['agent-browser-bi','agent-browser-dmp','agent-browser-sycm'],
  '未绑定负责人也不应默认加入天猫');
 assert(!calls.some(c=>c.phase==='employee_proposal'));
 assert.deepEqual(opened,['bi']);
 assert(!g.flow.nodes.some(n=>n.capability==='sourcing.1688'));
});
// The stub supplies semantic decisions. It never parses the text of the cases
// below. The platform must let the model see the brief, capabilities and staff
// before opening a site or imposing a graph, and enforce the decision afterwards.
const leadDecision=(mode='lead')=>({domain:'selection',fit:'high',reason:'要解决有限陈列位的取舍，允许先提出一个可验证的方向。',
 assignment:{mode,employeeId:selectionOwnerId,goal:'给出一个应优先验证的方向和反例',completionCriteria:'能回到原始交易记录，并指出需要补查的条件。'},
 skills:[],research:null});
const demandProposal=()=>{
 const p=researchAnswer(['dmp'],{skill:'analysis.market_trend'});
 Object.assign(p,{path:'extension',reason:'核实成交线索后再看现有基础款是否支持组合。'});
 Object.assign(p.research,{outcome:'recommend',decision:'是否先验证搭配款',hypothesis:'该款有成交需求',
  counterexample:'若只是店铺汇总则不能证明单品需求',finishWhen:'有对应商品和销量，并列明还缺什么'});
 Object.assign(p.research.sources[0],{question:'该款有成交吗',why:'核实需求',signals:['销量'],enoughWhen:'核实单品和统计期内的销量'});
 return p;
};
const recommendation=c=>({direction:'先核对恒温款能否和现有配件组合',reason:'有销量记录，但没有本店规格，无法直接判断适配。',
 check:'核实配件口径和成本。',refs:[c.evidence[0].ref]});
const inspectWith=decision=>c=>({state:'enough',reason:'仅支持样本中的当前销量。',refs:c.evidence.map(r=>r.ref),
 ...(decision?{adviceReview:{decision,reason:decision==='support'?'原始记录支持继续验证。':'本店规格仍然缺失，不能直接打样。',refs:c.evidence.map(r=>r.ref)}}:{})});

const sampleRequest='分析一下近期有哪些卫浴五金值得打样，选出最值得验证的一款。';
function rejectHost(){
 throw Object.assign(Error('unexpected raw endpoint secret'),{transport:{
  protocol:'chat_completions',stage:'resolve',failureCode:'host_not_allowed'}});
}
test('分析模型域名未授权时保留慕雅居主办，连接恢复后同一任务重新核对授权与分工',async t=>{
 let repaired=false;
 const {run,enter,p,opened,calls,say}=await setup(t,{withModel:true,
  planner:()=>repaired?leadDecision():rejectHost(),employee:demandProposal,advice:recommendation,judge:inspectWith('support')});
 await enter('dmp');
 const blocked=await run(sampleRequest),{flow}=blocked,d=flow.plan.dispatch;
 assert.equal(d.roleFallback,true,statusOf(blocked)+d.reason);
 assert.equal(flow.plan.planner,'rules');
 assert.equal(flow.status,'blocked');
 assert.equal(d.employeeId,selectionOwnerId);
 assert.equal(d.commission.mode,'lead');
 assert.equal(blocked.assignedEmployeeId,selectionOwnerId);
 assert.equal(flow.nodes.find(n=>n.capability==='analysis.market_trend').assignment.employeeId,selectionOwnerId);
 assert.equal(flow.nodes[0].failureKind,'model_connection');
 assert.match(flow.nodes[0].error,/AGENT_ALLOWED_HOSTS.*测试连接/);
 assert.doesNotMatch(d.reason,/unexpected raw|先补资料|已读到/);
 assert.ok(!flow.nodes.some(n=>n.runId));
 assert.deepEqual(calls.map(c=>c.phase),['selection_dispatch']);
 assert.deepEqual(opened,[]);
 assert.equal(flow.modelCalls.length,1);
 assert.equal(flow.modelCalls[0].transport.failureCode,'host_not_allowed');
 repaired=true;
 const g=await say(blocked,'继续');
 assert.equal(g.id,blocked.id);
 assert.equal(g.version,2,statusOf(g));
 assert.equal(g.flow.history[0].modelCalls.length,1);
 assert.equal(g.flow.plan.dispatch.commission.mode,'lead');
 assert.equal(g.flow.plan.dispatch.roleFallback,undefined);
 assert.equal(g.assignedEmployeeId,selectionOwnerId);
 assert.ok(calls.some(c=>c.phase==='employee_proposal'));
 assert.deepEqual(opened,['dmp'],statusOf(g));
 assert.equal(p.goals().length,1);
});

test('已失败的模型测试不再自动发送请求，明确打样任务保留主办人',async t=>{
 let reject=false;
 const {p,run,enter,calls,opened}=await setup(t,{withModel:true,probe:()=>reject?rejectHost():reply('ok')});
 await enter('dmp');
 reject=true;
 await p.workforce.testModel(p.flows.view().settings.modelId);
 await p.pump();
 const g=await run(sampleRequest);
 assert.match(g.flow.analysisRoute.reason,/上次连接测试失败/);
 assert.equal(g.flow.plan.dispatch.roleFallback,true);
 assert.equal(g.assignedEmployeeId,selectionOwnerId);
 assert.equal(g.flow.nodes[0].failureKind,'model_connection');
 assert.deepEqual(calls,[]);
 assert.deepEqual(opened,[]);
});

test('模型域名校验失败不会扩大授权、转派无关任务或改写仅用附件的限制',async t=>{
 for(const assigned of [false,true]){
  const {run,opened}=await setup(t,{withModel:true,assigned,planner:rejectHost});
  for(const text of assigned?['只用附件，'+sampleRequest,'总控自己分析，'+sampleRequest,'请把这句话翻译成英文：'+sampleRequest]:[sampleRequest]){
   const g=await run(text);
   assert.ok(!g.flow.plan?.dispatch?.roleFallback,text);
   assert.notEqual(g.assignedEmployeeId,selectionOwnerId,text);
  }
  assert.deepEqual(opened,[]);
 }
});

test('口语、隐喻和外语先交总控理解，主办人可从零设计调研、带引文建议，再独立复核',async t=>{
 const offers=[];
 const {run,enter,opened,calls}=await setup(t,{withModel:true,offers,planner:()=>leadDecision(),employee:demandProposal,advice:recommendation,judge:inspectWith('support')});
 await enter('dmp');
 for(const brief of ['花洒的架子上只空了一格，给老板留个拍板的理由。','Our shower range has room for one more. What earns that slot?','这季花洒预算就够押一个方向，钱该往哪儿放？']){
  calls.length=0;opened.length=0;
  const g=await run(brief);
  const d=g.flow.plan?.dispatch;
  const detail=JSON.stringify([statusOf(g),calls.map(c=>c.phase),d?.reason,g.flow.supervision?.verdict?.issues]);
  assert.equal(g.stage,'review',detail);
  assert.deepEqual(calls.slice(0,2).map(c=>c.phase),['selection_dispatch','employee_proposal'],detail);
  const [boss,owner]=calls;
  assert(boss.agentRuntime.authority.delegateTo.includes(selectionOwnerId));
  assert(boss.agents.some(a=>a.name==='慕雅居选品负责人'&&a.responsibilities&&a.deliverable));
  assert.equal(owner.agentRuntime.goal,d.commission.goal);
  assert.equal(owner.agentRuntime.identity.id,selectionOwnerId);
  assert.deepEqual(owner.agentRuntime.authority.delegateTo,[]);
  assert.equal(owner.agentRuntime.completionCriteria,d.commission.completionCriteria);
  assert.equal(d.commission.mode,'lead',detail);
  assert.equal(g.assignedEmployeeId,selectionOwnerId);
  assert.equal(d.muyajuProcess.path,'extension');
  assert.deepEqual(opened,['dmp'],detail);
  assert.equal(g.flow.nodes.find(n=>n.capability==='analysis.market_trend').assignment.employeeId,selectionOwnerId);
  const phases=['analysis.market_trend','employee_recommendation','goal_review','analysis.opportunity'];
  assert.deepEqual(calls.map(c=>c.phase).filter(p=>phases.includes(p)),phases,detail);
  for(const phase of phases){
   const turn=calls.find(c=>c.phase===phase).agentRuntime;
   assert(turn,phase);
   assert.deepEqual(Object.keys(turn).sort(),['identity','responsibilities','goal','constraints','skills','tools','memory','evidence','completionCriteria','authority'].sort());
   assert.equal(turn.authority.externalWrites,false);
  }
  const audit=calls.find(c=>c.phase==='goal_review');
  assert.equal(audit.agentRuntime.identity.role,'reviewer');
  assert.deepEqual(audit.agentRuntime.tools,[]);
  assert.equal(audit.advice.refs[0],audit.evidence[0].ref);
  assert.equal(g.flow.supervision.verdict.adviceReview.decision,'support',detail);
  const note=g.messages.find(m=>m.author===d.employeeName&&m.text.startsWith('主办建议'));
  assert(note?.artifactIds.some(id=>g.artifacts.some(a=>a.id===id)),detail);
  assert(!JSON.stringify(g).includes('hidden-account'));
 }
 assert.deepEqual(offers,[]);
});

test('同一业务表述中，咨询、总控自办、不可用岗位均不得被自动改为员工主办',async t=>{
 for(const mode of ['consult','self','unknown']){
  const choice=leadDecision(mode==='unknown'?'lead':mode);
  if(mode==='unknown')choice.assignment.employeeId='foreign-owner';
  const {run,enter,calls}=await setup(t,{withModel:true,planner:()=>({...demandProposal(),domain:'selection',assignment:choice.assignment}),employee:demandProposal});
  await enter('dmp');
  const g=await run('花洒选品，找一个方向。');
  assert.equal(g.stage,'review',statusOf(g));
  assert.equal(g.flow.plan.dispatch.commission.mode,mode==='consult'?'consult':'self');
  assert.equal(g.flow.plan.dispatch.employeeId,null);
  assert(!g.flow.nodes.some(n=>n.assignment.employeeId===selectionOwnerId));
  assert.equal(calls.filter(c=>c.phase==='employee_proposal').length,Number(mode==='consult'));
  assert(!calls.some(c=>c.phase==='employee_recommendation'));
 }
});

test('语义为复述文字时，出现选品和打样原话也不派给选品负责人',async t=>{
 const offers=[];
 const {run,opened,calls}=await setup(t,{withModel:true,offers,planner:()=>({domain:'text'})});
 for(const brief of ['将这段话翻成英文「花洒选品，哪些产品方向值得打样」','翻译这句“在1688选一款花洒”']){
  calls.length=0;
  const g=await run(brief);
  assert.equal(g.stage,'review',statusOf(g));
  assert.deepEqual(calls.map(c=>c.phase),['selection_dispatch','text_response']);
  assert(!g.flow.plan?.dispatch?.employeeId);
  assert.deepEqual(g.flow.nodes.map(n=>n.capability),['analysis.reason','result.compile']);
  assert(g.artifacts.some(a=>a.body?.includes('Which option')));
 }
 assert.deepEqual(opened,[]);
 assert.deepEqual(offers,[]);
});

test('总控收到主办意见，独立评估若有异议或遗漏裁决，不能按 “enough” 直接通过',async t=>{
 for(const decision of ['revise','reject',null]){
  const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>leadDecision(),employee:demandProposal,advice:recommendation,judge:inspectWith(decision)});
  await enter('dmp');
  const g=await run('花洒柜台只剩一个空位。');
  const verdict=g.flow.supervision?.verdict;
  assert.equal(verdict?.state,'partial',statusOf(g));
  assert(verdict.issues.some(issue=>issue.includes('主办建议')));
  assert.equal(calls.filter(c=>c.phase==='employee_recommendation').length,1);
  assert.deepEqual(opened,['dmp']);
  assert(!g.artifacts.some(a=>a.data?.opportunity?.decision==='advance'));
 }
});
test('岗位未响应时总控只收回一次，按原目标和现有权限核对，不能暗中继续以员工名义执行',async t=>{
 for(const valid of [true,false]){
  const {run,enter,calls,opened}=await setup(t,{withModel:true,planner:c=>c.phase==='selection_dispatch'?leadDecision():
   valid?demandProposal():{...demandProposal(),skills:[{id:'unregistered',question:'错误授权'}]}});
  await enter('dmp');
  const g=await run('花洒样品间还有个空位，放哪种？');
  assert.equal(calls.filter(c=>c.phase==='selection_research_repair').length,1);
  assert.equal(calls.filter(c=>c.phase==='employee_proposal').length,1);
  const retry=calls.find(c=>c.phase==='selection_research_repair');
  assert.deepEqual(retry.agentRuntime.authority.delegateTo,[]);
  assert.equal(g.flow.plan.dispatch?.commission?.mode,'self',statusOf(g));
  assert(!g.flow.nodes.some(n=>n.assignment.employeeId===selectionOwnerId));
  assert.deepEqual(opened,valid?['dmp']:[]);
  if(valid)assert.equal(g.stage,'review',statusOf(g));
  else assert(g.flow.plan.dispatch.muyajuProcess.unverifiedPlan);
 }
});

test('委托期间撤销工作空间岗位后，不能继续向员工交办或打开报表',async t=>{
 const bound={id:'w',bindingRevision:1,employeeBindings:[selectionOwnerId]};
 const {run,enter,calls,opened}=await setup(t,{withModel:true,scope:()=>bound,planner:()=>{
  bound.bindingRevision++;bound.employeeBindings=[];
  return leadDecision();
 },employee:demandProposal});
 await enter('dmp');
 const g=await run('花洒新品有机会吗？');
 assert.equal(g.flow.status,'planning_failed',statusOf(g));
 assert.match(g.flow.error,/岗位.*变化/);
 assert(!calls.some(c=>c.phase==='employee_proposal'));
 assert.deepEqual(opened,[]);
});

test('主办建议引文不存在时既不发布虚构意见也不能通过验收',async t=>{
 const {run,enter,calls}=await setup(t,{withModel:true,planner:()=>leadDecision(),employee:demandProposal,
  advice:c=>({...recommendation(c),refs:['foreign-id']}),judge:inspectWith('support')});
 await enter('dmp');
 const g=await run('花洒下一季押哪款？');
 assert(!calls.find(c=>c.phase==='goal_review').advice);
 assert(!g.messages.some(m=>m.text.startsWith('主办建议')));
 assert.equal(g.flow.supervision.verdict.state,'partial');
 assert(g.flow.supervision.verdict.issues.some(s=>s.includes('主办建议')));
});

test('混合目标里，提到供应平台可以只做零售选择，另有找货委托才进入采购核价',async t=>{
 for(const alsoSource of [false,true]){
  const {run,calls,opened,enter}=await setup(t,{withModel:true,planner:()=>({...leadDecision(),alsoSource}),
   employee:demandProposal,advice:recommendation,judge:inspectWith('support')});
  await enter('dmp');await enter('1688');
  const g=await run(alsoSource?'帮慕雅居选一款花洒，再去1688查货源':'1688 有好几个现成方案，花洒柜台就剩一格，哪类能打动我们的客人？');
  assert.equal(calls.filter(c=>c.phase==='selection_dispatch').length,1,statusOf(g));
  assert.equal(calls.filter(c=>c.phase==='employee_proposal').length,1,statusOf(g));
  assert.equal(g.flow.plan.dispatch?.commission.mode,'lead',statusOf(g));
  assert.equal(g.flow.nodes.some(n=>n.capability==='sourcing.1688'),alsoSource,statusOf(g));
  assert.equal(opened[0],'dmp',statusOf(g));
  assert.equal(opened.includes('1688'),alsoSource,statusOf(g));
 }
});
test('委托相同时，主办人可用本次文件独立完成核查，已有浏览权限也无需开站',async t=>{
 const {run,enter,opened,calls}=await setup(t,{withModel:true,planner:()=>leadDecision(),
  employee:()=>researchAnswer(['workspace']),advice:recommendation,judge:inspectWith('support')});
 for(const key of Object.keys(samples))await enter(key);
 const g=await run('花洒的架子上只空了一格，给老板留个拍板的理由。',[
  {name:'本店选样.csv',base64:Buffer.from('商品名称,价格,销量,手机号\n恒温花洒,129,611,13898761234').toString('base64')}]);
 assert.equal(g.stage,'review',statusOf(g));
 assert.equal(g.flow.plan.dispatch.commission.mode,'lead');
 assert(calls.find(c=>c.phase==='employee_proposal').availableResearch.sources.some(s=>s.id==='workspace'));
 assert.deepEqual(opened,[]);
 assert.equal(g.flow.plan.dispatch.sources,'workspace');
 assert(!g.flow.nodes.some(n=>n.capability==='browser.investigate'));
 assert.equal(calls.find(c=>c.phase==='goal_review').advice.refs.length,1);
 assert(!JSON.stringify(calls).includes('13898761234'));
});

test('没有岗位绑定或用户明确不委托时，模型指定负责人也不能生效',async t=>{
 for(const assigned of [false,true]){
  const {run,enter,calls,opened}=await setup(t,{withModel:true,assigned,
   planner:()=>({...demandProposal(),domain:'selection',assignment:leadDecision().assignment}),employee:demandProposal});
  await enter('dmp');
  const g=await run((assigned?'总控自己做，':'')+'花洒的架子上只空了一格，给老板留个拍板的理由。');
  const request=calls.find(c=>c.phase==='selection_dispatch');
  assert(!request.agentRuntime.authority.delegateTo.includes(selectionOwnerId));
  assert(!calls.some(c=>c.phase==='employee_proposal'));
  assert(!g.flow.plan.dispatch.employeeId);
  assert.equal(g.flow.plan.dispatch.commission.mode,'self');
  assert(!g.flow.nodes.some(n=>n.assignment.employeeId===selectionOwnerId));
  assert.deepEqual(opened,['dmp']);
 }
});
test('可选模型联调用实际规划器检查两种交办和一个文字反例，只发模拟任务，不发工具、端点或客户数据',async()=>{
 const {diagnoseDispatch}=await import('../scripts/diagnose-dispatch.mjs');
 const cases=[];
 const model={id:'sample',model:'fixed',secretEnv:'EXAMPLE_KEY',endpoint:'https://private.invalid'};
 const invoke=async (selected,messages,tools)=>{
  assert.equal(selected,model);
  assert.deepEqual(tools,[]);
  assert.doesNotMatch(JSON.stringify(messages),/EXAMPLE_KEY|private\.invalid|https?:\/\/\w+\.example\.invalid/);
  const input=JSON.parse(messages[1].content);
  if(input.phase==='selection_dispatch')cases.push(input.goal);
  else assert.equal(input.phase,'employee_proposal');
  const result=cases.length===3?{domain:'text'}:input.phase==='selection_dispatch'?leadDecision():demandProposal();
  return {message:{content:JSON.stringify(result)}};
 };
 const checked=await diagnoseDispatch(model,{invoke});
 assert(checked.passed,JSON.stringify(checked));
 assert.deepEqual(checked.rows.map(r=>r.calls),[2,2,1]);
 assert.equal(new Set(cases).size,3);
 assert(cases[2].includes(cases[0]));
 const same=await diagnoseDispatch(model,{invoke:async()=>({message:{content:'{"domain":"text"}'}})});
 assert.equal(same.passed,false);
 assert.deepEqual(same.rows.map(r=>r.passed),[false,false,true]);
 let count=0;
 const failed=await diagnoseDispatch(model,{invoke:async()=>{count++;throw Error('private-diagnostic');}});
 assert.equal(count,1);
 assert(!failed.passed);
 assert(!JSON.stringify(failed).includes('private-diagnostic'));
});
