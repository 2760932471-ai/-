import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {createPlatform} from '../src/platform.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {investigateMarket} from '../src/taskflows/market-study.js';
import {reportSites} from '../src/browser/report-sites.js';

const samples={
 dmp:[['商品名称','近30天销量(件)','账号'],['恒温花洒','611','hidden-account']],
 sycm:[['搜索词','搜索人数'],['恒温花洒','280']],
 bi:[['商品','价格(元)'],['恒温花洒','129']]
};
const all='结合达摩盘、生意参谋和边界 BI，分析花洒市场趋势、关键词需求和市场竞争';
const reply=obj=>({message:{content:JSON.stringify(obj)}});
async function setup(t,{withModel=false,ready=true}={}){
 const root=await mkdtemp('/tmp/reports47-'),calls=[],opened=[];
 const browser=createBrowserService({openSession:async(site,{directory})=>{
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
 const p=await createPlatform(root,{getBrowser:()=>ready?agentBrowser:null,workspace:()=>({id:'w',bindingRevision:1,employeeBindings:[selectionOwnerId]}),
  modelCall:async(_,messages)=>{
   if(messages.length===1)return reply('ok');
   const c=JSON.parse(messages[1].content);
   calls.push(c);
   if(c.templates)return reply(basicFlow({text:c.goal}));
   if(c.phase==='selection_dispatch')return reply({fit:'high',reason:'核对数据',skills:[]});
   if(c.phase?.startsWith('analysis.')){
    const key={'analysis.market_trend':'dmp','analysis.market_competition':'ecbis','analysis.keyword_demand':'sycm'}[c.phase];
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
 const run=async text=>pump((await p.create({requestId:randomUUID(),executionMode:'flow',text})).id);
 const startAndRetry=async g=>{
  ready=true;
  await p.action(g.id,{kind:'retry',nodeId:g.flow.nodes.find(n=>n.capability==='browser.investigate').id,expectedVersion:g.version});
  return pump(g.id);
 };
 return {enter,run,pump,opened,calls,agentBrowser,startAndRetry};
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
