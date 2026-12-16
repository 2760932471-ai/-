import test from 'node:test';
import assert from 'node:assert/strict';
import {additionalSource,bindAdditionalSource} from '../src/taskflows/goal-supervision.js';
import {processForResearch} from '../src/workforce/research-plan.js';

const goal='判断手持花洒近期有哪些方向值得打样';
const issues=['首站没有可核实的成交记录'];
const method={id:'analysis.product_styles',name:'品类款式分析',version:1};
const unused={id:'analysis.keyword_demand',name:'关键词需求分析',version:1};
const initial={id:'agent-browser-dmp',name:'达摩盘',revision:1,executorId:'chrome',executorRevision:1};
const alternative={...initial,id:'agent-browser-bi',name:'边界 BI'};
const answer={skillId:method.id,reason:'可核对竞店新款的规格',question:'竞店上新是否提供同价位的候选款',
 source:{id:alternative.id,question:'同价位有哪些新款',why:'区分单品和套装',signals:['商品名称','上架日期'],
  subject:'product',comparison:'single',enoughWhen:'核对可比单品名称和上架日期'}};

function setup(){
 const research={decision:goal,hypothesis:'同价位有新款',counterexample:'只有不同规格的套装',
  finishWhen:'查到可比单品或明确缺口',gaps:[],sources:[
   {id:initial.id,name:initial.name,question:'同价位单品成交如何',signals:['成交量'],required:true}]};
 const dispatch={reportSites:[initial],skills:[method],sources:'browser',
  muyajuProcess:processForResearch({category:'手持花洒'},research)};
 const supervision={sources:[alternative],methods:[method,unused],changes:[],records:{},work:[]};
 const g={version:1,text:goal,artifacts:[],flow:{model:{},plan:{dispatch,contract:{excludedRequests:[]}},supervision,nodes:[]}};
 const sites=[initial,alternative].map(ref=>({...ref,ready:true}));
 const calls=[];
 const propose=(value=answer)=>additionalSource(g,{goal,sites,issues,check(){},reserveCall:async()=>true,
  modelCall:async(_,messages)=>{
   calls.push(JSON.parse(messages[1].content));
   return {message:{content:typeof value==='string'?value:JSON.stringify(value)}};
  }});
 return {g,sites,propose,calls};
}

test('only preauthorized unused sources are eligible before and after a replanning call',async()=>{
 const limited=setup();
 limited.g.flow.supervision.sources=[]; // The dispatcher freezes an empty list for a restricted commission.
 assert.equal(await limited.propose(),undefined);
 assert.equal(limited.calls.length,0);
 for(const change of [{ready:false},{loginRequired:true},{revision:2},{executorId:'other'},{executorRevision:2}]){
  const {g,sites,propose,calls}=setup();
  const proposal=await propose();
  assert.ok(proposal);
  Object.assign(sites[1],change);
  const before=structuredClone(g);
  assert.equal(bindAdditionalSource(g,proposal,sites),undefined);
  assert.equal(await propose(),undefined);
  assert.equal(calls.length,1);
  assert.deepEqual(g,before);
 }
});

test('a missing report cannot authorize a new skill, an invented site or an invalid mission',async()=>{
 const {g,propose}=setup();
 const before=structuredClone(g);
 for(const invalid of ['invalid JSON',{...answer,skillId:unused.id},{...answer,source:null},
  {...answer,source:{...answer.source,id:'invented'}},{...answer,source:{...answer.source,signals:[]}},
  {...answer,source:{...answer.source,enoughWhen:''}},{...answer,reason:'https://example.org'}]){
  assert.equal(await propose(invalid),undefined);
 }
 assert.deepEqual(g,before);
});

test('supplemental research cannot dispatch a method removed while the supervisor was deciding',async()=>{
 const {g,sites,propose,calls}=setup();
 const proposal=await propose();
 assert.deepEqual(calls[0].methods.map(m=>m.id),[method.id]);
 g.flow.plan.dispatch.skills=[];
 const before=structuredClone(g);
 assert.equal(bindAdditionalSource(g,proposal,sites),undefined);
 assert.equal(await propose(),undefined);
 assert.equal(calls.length,1);
 assert.deepEqual(g,before);
});

test('a validated alternative augments the original study exactly once without replacing its first source',async()=>{
 const {g,sites,propose,calls}=setup();
 const proposal=await propose();
 assert.equal(calls[0].phase,'goal_replan');
 assert.deepEqual(calls[0].remaining.map(s=>s.id),[alternative.id]);
 assert.deepEqual(proposal.binding,alternative);
 assert.equal(proposal.method.id,method.id);
 assert.equal(proposal.reason,answer.reason);
 assert.equal(proposal.question,answer.question);
 assert.equal(proposal.source.name,alternative.name);
 assert.deepEqual(proposal.source.signals,answer.source.signals);
 const process=bindAdditionalSource(g,proposal,sites);
 const expected=[initial.id,alternative.id];
 assert.deepEqual(process.research.sources.map(s=>s.id),expected);
 assert.deepEqual(process.sources.map(s=>s.id),expected);
 assert.deepEqual(g.flow.plan.dispatch.reportSites,[initial,alternative]);
 assert.deepEqual(g.flow.supervision.sources,[]);
 const bound=structuredClone(g);
 assert.equal(bindAdditionalSource(g,proposal,sites),undefined);
 assert.equal(await propose(),undefined);
 assert.equal(calls.length,1);
 assert.deepEqual(g,bound);
});
