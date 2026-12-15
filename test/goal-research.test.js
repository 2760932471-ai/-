import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {researchInventory,researchBookmarks,readResearchPlan} from '../src/workforce/research-plan.js';
import {researchRows,reviewResearch} from '../src/workforce/research-review.js';
import {matchCustomReport,namedReports} from '../src/workforce/report-routing.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {createMarketTarget} from '../src/workforce/report-market.js';

const external={site:'custom-'+randomUUID(),endpoint:'https://stock.example.org/supply',custom:true,name:'售后看板',
 description:'商品退款及质量核验',loginUrl:'https://auth.example.com/sso?token=private'};
const id='agent-browser-'+external.site;
const dmp='agent-browser-dmp',bi='agent-browser-bi';
const rawSource=(id,signals=['退货率'])=>({id,signals,question:'实际退货率是否异常',why:'检查上新后的风险',
 subject:'product',comparison:'single',enoughWhen:'从原始记录核实退货率'});
const plan={decision:'判断花洒售后风险',hypothesis:'高销量的商品也可能退货集中',counterexample:'退货率低于同类目基准',
 finishWhen:'确认是否值得进一步检查',sources:[rawSource(id),rawSource(dmp,['销量']),rawSource(bi)]};
const inventory=(available,requested='调研花洒售后风险')=>{
 const bookmark=researchBookmarks(matchCustomReport(available,requested),available,requested,[]);
 return researchInventory({available,requested,roles:namedReports(requested),bookmark});
};
const reply=value=>({message:{content:JSON.stringify(value)}});

test('the catalog supports authorized non-preset reports but never selects an account by guesswork',()=>{
 const api=createAgentReports({enabled:()=>true,customSites:()=>[external]});
 const sites=api.sites();
 const first=inventory(sites);
 assert(first.sources.some(s=>s.id===id));
 assert.doesNotMatch(JSON.stringify(first.sources),/https|token|private/);
 const other={...sites.find(s=>s.id===id),name:'售后看板二',id:'second'};
 const ambiguous=inventory([...sites,other]);
 assert(!ambiguous.sources.some(s=>[id,'second'].includes(s.id)));
 const explicit=inventory([...sites,other],'调研花洒，结合「售后看板」和达摩盘');
 assert(explicit.sources.find(s=>s.id===id).required);
 assert(explicit.sources.find(s=>s.id===dmp).required);
 assert(!explicit.sources.some(s=>s.id===other.id));
 const named=inventory(sites,'对比售后看板和达摩盘的花洒记录');
 assert(!named.issue);
 const omitted=readResearchPlan({...plan,sources:[rawSource(bi)]},named);
 assert.deepEqual(omitted.sources.filter(s=>s.required).map(s=>s.id).sort(),[id,dmp].sort());
 const proposal=readResearchPlan({...plan,sources:[rawSource('invented'),rawSource(id),rawSource(id)]},first);
 assert.deepEqual(proposal.sources.map(s=>s.id),[id]);
 assert.match(proposal.gaps.join(''),/未访问/);
 assert(!readResearchPlan({...plan,hypothesis:'https://external.example/'},first));
});

test('a fourth source can execute first, then send the remaining question to a monitored dashboard with no data leakage',async()=>{
 const visits=[],calls=[];
 const api=createAgentReports({customSites:()=>[external],enabled:()=>true,
  supervised:s=>s!==external.site,monitored:s=>s!==external.site,
  openSession:async key=>({
   async open(){visits.push(key);},async blocked(){return false;},async close(){},
   async evaluate(){return {url:external.endpoint,tables:[[['商品名称','退货率','手机号'],['花洒','14%','13812345678']]]};},
   ...(key===external.site?{}:{async localSnapshot(){return {condition:'ok',url:reportEntries.dmp,tables:[[['商品名称','销量'],['花洒','129']]],
    controls:[],scroll:{position:0,down:false,up:false,report:true}};}})
  })});
 const catalog=inventory(api.sites());
 const research=readResearchPlan({...plan,sources:plan.sources.slice(0,2)},catalog);
 const result=await runBrowserAgent({goal:'帮慕雅居调研花洒，先排除退货风险',muyajuProcess:{category:'花洒',research}},{
  ...api,model:{},watchReportProgress:true,guidedReports:true,
  reportSites:research.sources.map(s=>api.sites().find(r=>r.id===s.id)),
  modelCall:async(_,messages)=>{
   const c=JSON.parse(messages[1].content);
   calls.push(c);
   if(c.phase==='selection_research_review')return reply({state:'missing',reason:'仍需核对销量规模',next:dmp,focus:'核实销量分母',refs:[c.evidence[0].ref]});
   return reply({action:'finish',evidence:[{snapshotId:c.page.snapshotId,table:1,row:1}]});
  }});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(visits,[external.site,'dmp']);
 assert.deepEqual(calls.map(c=>c.phase),['selection_research_review','browser_decision']);
 assert.equal(calls[1].research.mission.focus,'核实销量分母');
 assert.equal(calls[1].research.mode,'study');
 assert(result.artifacts[0].browserObservation.snapshotOnly);
 assert(result.artifacts[1].browserObservation.supervised);
 assert.doesNotMatch(JSON.stringify([result,calls]),/13812345678|手机号|auth\.example|private/);
});

test('a reviewer cannot fabricate references, use another source as the latest one, invent new sites or expose secrets',async()=>{
 const evidence=researchRows([{browserObservation:{siteId:id,snapshotOnly:true,tables:[
  [['姓名','账号','商品名称','退货率'],['姓名样例','secret','花洒','2%']]]}}],id);
 assert.deepEqual(evidence[0].fields,[['商品名称','花洒'],['退货率','2%']]);
 const data={plan,goal:'花洒',pending:[rawSource(dmp)],latest:{source:id},evidence:evidence.map(e=>({...e,source:id})),canFinish:true};
 const enough={state:'enough',refs:[evidence[0].ref],reason:'可用原始记录确认比例',next:null};
 const ask=(value,params=data)=>reviewResearch(params,{model:{},modelCall:async()=>reply(value)});
 for(const value of [{...enough,refs:['invented']},{...enough,refs:[]},{...enough,reason:'请打开 https://fake.example'},
  {...enough,state:'missing',next:'unbound',focus:'查询'}, {...enough,state:'missing',next:id,focus:'重复访问'}])
  assert.equal(await ask(value),undefined);
 assert(!await ask(enough,{...data,canFinish:false}));
 assert(!await ask(enough,{...data,latest:{source:'other'}}));
 assert.deepEqual(await ask(enough),enough);
});

test('a new question can target shops or a category without a forced product tab',()=>{
 const page=()=>({url:reportEntries.dmp,market:{category:'卫浴/花洒',subject:'店铺'},tables:[[['店铺名称','销量'],['甲店','10']]],
  controls:[{actions:['click'],label:'榜单主体 · 宝贝',ref:'product'}]});
 for(const subject of ['category','shop','any','product']){
  const target=createMarketTarget('帮我调研花洒市场机会','花洒',()=>[],()=>{},subject);
  const state=page(),action=target.inspect(state);
  assert.equal(action?.ref,subject==='product'?'product':undefined);
  assert.equal(state.tables.length,subject==='product'?0:1);
 }
});
