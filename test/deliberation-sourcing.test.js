import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {matchesSourcingQuery,respectsSourcingSpecs,sourcingDirections,sourcingIntent,sourcingSearch} from '../public/sourcing.js';

const text='在1688选冬季杯子';
const directions=[['commute','通勤保温杯'],['desk','带柄保温马克杯']];
const reply=data=>({message:{content:JSON.stringify(data)}});
function planned(goal) {
 const plan=basicFlow(goal);
 const pick=plan.nodes.find(node=>node.capability==='sourcing.1688');
 return {...plan,deliberation:{mode:'open',adaptive:true,objective:'比较可行方向',
  options:directions.map(([id,query])=>({id,label:query,rationale:'该使用场景需要核实供应',test:'取得两款实际报价'})),
  actions:directions.map(([id,query])=>({nodeId:pick.id,capability:pick.capability,query,
    directionIds:[id],purpose:'核实'+query+'的货源',completion:'取得两款有链接的实际报价'})),
  completion:'交付价格来源、限制与待核问题'}};
}
const quote=(id,name)=>({url:'https://detail.1688.com/offer/'+id+'.html',title:name,price:18,terms:'元/件'});

test('pilot handoff excludes refuted routes and only reuses reviewed quotes from this goal version',()=>{
 const plan=planned({text});
 const pick=plan.nodes.find(node=>node.capability==='sourcing.1688');
 const op=(id,query)=>({id,query,capability:'sourcing.1688'});
 const operations=[op('commute',directions[0][1]),op('desk',directions[1][1])];
 const session={goalVersion:2,phase:'executing',compiled:{operations},trials:[
  {nodeId:'check',capability:'evidence.collect',feedback:{kind:'hypothesis_refuted',closedOperationIds:['commute']}},
  {nodeId:'desk',capability:'sourcing.1688',query:directions[1][1],runId:'narrow',feedback:{kind:'supported'}}
 ],observations:[{goalId:'a',goalVersion:2,runId:'narrow',factType:'sourcing.quote',fields:{sku:'77'}}]};
 const goal={id:'a',text,version:2,flow:{plan,exploration:session}};
 assert.deepEqual(sourcingDirections(goal,pick),[{query:directions[1][1],directionId:'pilot/narrow'}]);
 session.observations[0].goalVersion=1;
 assert(sourcingDirections(goal,pick).every(row=>row.query!==directions[0][1]&&row.directionId!=='pilot/narrow'));
 plan.contract.criteria.literalQuery=true;
 assert.deepEqual(sourcingDirections(goal,pick),[{query:plan.contract.criteria.query,directionId:''}]);
});

test('scoped searches follow the observed direction, and ignore old reviews, uncommitted plans and model rewrites of literal terms',()=>{
 const plan=planned({text}), nodes=plan.nodes.map(node=>({...node,status:node.capability==='evidence.collect'?'succeeded':'pending',runId:'run-'+node.id}));
 const goal={text,version:2,flow:{nodes,plan,model:{id:'model'}}};
 assert.equal(sourcingSearch(goal),null);
 const basis=nodes.find(n=>n.capability==='evidence.collect');
 const review={version:2,basisNodeId:basis.id,basisRunId:basis.runId,status:'proceed',directionId:'desk'};
 goal.flow.decisionReview=review;
 assert.equal(sourcingSearch(goal),null,'an adaptive review cannot stand in for the market study');
 basis.marketBrief={rows:[],attempts:[],bindings:[]};
 assert.equal(sourcingSearch(goal).query,directions[1][1]);
 goal.flow.decisionReview={...review,basisRunId:'discarded'};
 assert.equal(sourcingSearch(goal),null);
 goal.flow.plan=null;
 assert.equal(sourcingSearch(goal),null);
 const literal='在1688只搜「500ml 轻量杯」，不要扩词';
 const locked=sourcingIntent(literal);
 assert(!respectsSourcingSpecs('500ml 杯子','冬季保温杯'));
 assert(!respectsSourcingSpecs('500ml 杯子','1500ml 保温杯'));
 assert(respectsSourcingSpecs('500ml 杯子','500 mL 保温杯'));
 assert(respectsSourcingSpecs('500ml cup','保温杯 500 ml'));
 assert.equal(locked.literalQuery,true);assert.equal(locked.query,'500ml 轻量杯');
 goal.flow={nodes,plan:{...plan,contract:{...plan.contract,criteria:locked}},model:null};
 assert.deepEqual(sourcingSearch(goal),{query:'500ml 轻量杯',directionId:''});
 goal.flow.plan.contract.decision={sources:'workspace'};
 assert.equal(sourcingSearch(goal),null);
});

test('an underfilled authorized direction continues to an approved alternative, rejects stale browser rows, and attributes only matching SKUs',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'sourcing-directions-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const key='MODEL_SECRET_SOURCING_DIRECTION_TEST';
 const original=process.env[key];
 process.env[key]='fixture';
 t.after(()=>{if(original===undefined)delete process.env[key];else process.env[key]=original;});
 const queries=[];
 const p=await createPlatform(dir,{modelCall:async(_model,messages)=>{
  if(messages.length===1)return reply('连通');
  const request=JSON.parse(messages[1].content);
  return reply(request.availableCapabilities?planned({text}):{conclusion:'待查'});
 },offerSearch:async query=>{
  queries.push(query);
  return query===directions[0][1]?[quote('703','保温杯 通勤款')]:[quote('900','餐具收纳盒')];
 },offerDetail:async()=>null});
 const model=await p.workforce.saveModel(null,{name:'选品测试',provider:'api',model:'fake',endpoint:'https://example.com/chat',secretEnv:key,timeoutMs:1000});
 await p.workforce.testModel(model.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id});
 const {id}=await p.create({executionMode:'flow',requestId:'directions',text});
 const current=()=>p.goals().find(g=>g.id===id);
 const pick=()=>current().flow.nodes.find(n=>n.capability==='sourcing.1688');
 for(let i=0;i<20&&pick()?.status!=='needs_input';i++)await p.pump();
 assert.deepEqual(queries,directions.map(row=>row[1]));
 assert.deepEqual(pick().offers.map(row=>row.sku),['703']);
 const committed=sourcingSearch(current());
 assert.equal(committed.query,'通勤保温杯');
 const add={kind:'browserOffers',expectedVersion:1,...committed,rows:[quote('704','保温杯 通勤轻便款')]};
 await assert.rejects(p.action(id,{...add,directionId:'old-direction'}),/检索方向/);
 await assert.rejects(p.action(id,{...add,query:'冬季杯子'}),/检索方向/);
 await assert.rejects(p.action(id,{...add,rows:[quote('705','太阳镜')]}),/有效报价/);
 await p.action(id,add);
 for(let i=0;i<10&&pick().status!=='succeeded';i++)await p.pump();
 assert.equal(pick().status,'succeeded');
 assert.deepEqual(new Set(pick().searchHistory.find(item=>item.query===committed.query).skus),new Set(['703','704']));
 assert.equal(queries.length,2);
 assert(matchesSourcingQuery({title:'保温马克杯',facts:['款式：带柄']},'带柄保温马克杯'));
});
