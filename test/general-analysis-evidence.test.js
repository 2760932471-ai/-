import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeDecision} from '../src/taskflows/decision.js';
import {explorationAnalysis} from '../src/taskflows/exploration-delivery.js';

const reply=value=>({message:{content:JSON.stringify(value)}});
const goal={id:'this-goal',version:2,text:'比较花洒的经营数据',flow:{nodes:[],model:{id:'test'},plan:{contract:{}}}};
const node={id:'analysis',title:'分析'};
const url='https://sycm.taobao.com/';
const observedAt='2026-12-13T08:20:00.000Z';
const row={goalId:goal.id,version:goal.version,title:'生意参谋 · 本周',body:'花洒 支付件数 150。',evidence:url,
 browserObservation:{observedAt}};
const run=(input,answer,overrides={})=>analyzeDecision({goal,node,input,modelCall:async(_,messages)=>
 reply(answer(JSON.parse(messages[1].content))),...overrides});

test('general analysis resolves exact excerpts from the current business observations and ignores model metadata',async()=>{
 const observations=[row,{...row,goalId:'other'},{...row,version:1},{...row,status:'superseded'},
  {...row,partial:true},{...row,skillId:'analysis.market_trend'}];
 const result=await run({observations,knowledgeRecall:{hits:[{title:'往期统计',source:'上周报表',text:'上周为 100 件'}]}},input=>{
  assert.equal(input.observations.length,3);
  assert(input.observations[0].citationId);
  assert(!input.observations[1].citationId&&!input.observations[2].citationId);
  return {conclusion:'件数增加 50。',citations:[
   {id:input.observations[0].citationId,quote:'支付件数 150',url:'https://invented.example',title:'错误'},
   {id:input.knowledge[0].citationId,quote:'上周为 100 件'}],limitations:['只比较两期']};
 });
 const [item]=result.artifacts[0].evidenceItems;
 assert.equal(item.conclusion,'件数增加 50。');
 assert.deepEqual(item.limitations,['只比较两期']);
 assert.equal(item.sources.length,2);
 assert.equal(item.sources[0].url,url);
 assert.equal(item.sources[0].observedAt,observedAt);
 assert.equal(item.sources[0].quote,'支付件数 150');
 assert.equal(item.sources[0].title,row.title);
 assert.match(item.sources[1].location,/上周报表/);
 assert.doesNotMatch(JSON.stringify(result),/invented/);
});

test('missing or invalid references never inherit the list of available materials',async()=>{
 for(const invalid of [undefined, [{id:'bad',quote:'花洒'}], [{id:'src-1',quote:'捏造'}],
   [{id:'src-1',quote:'支付件数 150'},{id:'not-seen',quote:'花洒'}]]){
  const result=await run({observations:[row]},()=>({conclusion:'预测增长',citations:invalid}));
  assert.equal(result.status,'succeeded');
  assert.match(result.decisionFinding.summary,/待核实/);
  assert.deepEqual(result.artifacts[0].evidenceItems[0].sources,[]);
 }
});

test('tool observations are citable, but a model summary and a failed tool do not become evidence',async()=>{
 const record={id:'web.read',name:'正文',status:'succeeded',at:observedAt,summary:'模型摘要不能作为依据',sources:[{url}],
  observations:[{title:'原始报表',body:'花洒访客 800 人',evidence:url}]};
 const toolResults=[record,{...record,status:'failed',missing:['未取到数据']}];
 const result=await run({observations:[]},input=>{
  const [found,failed]=input.toolResults;
  assert(!found.citationId&&!failed.observations[0].citationId);
  return {conclusion:'访客 800 人。',citations:[{id:found.observations[0].citationId,quote:'花洒访客 800 人'}]};
 },{node:{...node,investigation:{toolResults}}});
 const [item]=result.artifacts[0].evidenceItems;
 assert.equal(item.sources[0].observedAt,observedAt);
 assert.equal(item.sources[0].url,url);
 assert.doesNotMatch(JSON.stringify(item),/摘要|未取到/);
 assert(!record.observations[0].citationId);
});

test('comparison uses only accepted ids and leaves an unsupported synthesis without citations',async()=>{
 const one={id:'a',title:'实际报表',text:'花洒支付 150 件',source:'本周报表'};
 const two={...one,id:'b',text:'支付 100 件'};
 const research={observations:[one,two],gaps:['缺少供给侧数据']};
 for(const id of ['b','no-such-record']){
  const result=await run({research},()=>({conclusion:'待核对',citations:[id]}));
  const [item]=result.artifacts[0].evidenceItems;
  assert.deepEqual(item.sources.map(s=>s.quote),id==='b'?[two.text]:[]);
  assert.deepEqual(item.limitations,research.gaps);
 }
});

test('page synthesis links verified quotes to the resolved page and text position',async()=>{
 const requestedUrl='https://example.org/rules',body='原文：真实数据';
 const page={id:'doc',title:'报表',evidence:url,body,reading:{requestedUrl,characters:body.length}};
 const contract={synthesizeReadings:true,requiredReadUrls:[requestedUrl]};
 const result=await run({observations:[page]},()=>({conclusion:'核对完成',basis:[{source:1,quote:'真实数据'}]}),
  {goal:{...goal,flow:{...goal.flow,plan:{contract}}}});
 const [source]=result.artifacts[0].evidenceItems[0].sources;
 assert.equal(source.url,url);
 assert.equal(source.quote,'真实数据');
 assert.match(source.location,/第 4 字/);
});

test('exploration keeps independent citation sets and excludes stale observations and search leads',async()=>{
 const first={goalId:goal.id,goalVersion:goal.version,id:'a',runId:'run1',factType:'web.page',title:'原文',text:'花洒需求',url};
 const second={...first,id:'b',text:'本月营收',url:null,source:'销售报表',fieldPath:'/records/1'};
 const session={goalVersion:goal.version,observations:[first,second,{...first,id:'stale',goalVersion:1},
  {...first,id:'lead',factType:'web.lead'}]};
 const result=await explorationAnalysis({goal,session,model:goal.flow.model,modelCall:async()=>reply({recommendations:[
  {text:'建议一',citations:['a']},{text:'建议二',citations:['b']},{text:'无效',citations:['lead','stale']}
 ]})});
 const items=result.artifacts[0].evidenceItems;
 assert.deepEqual(items.map(item=>item.sources.map(s=>s.id)),[['a'],['b']]);
 assert.equal(items[0].sources[0].url,url);
 assert.match(items[1].sources[0].location,/销售报表.*records\/1/);
 const fallback=await explorationAnalysis({goal,session});
 assert.deepEqual(fallback.artifacts[0].evidenceItems[0].sources,[]);
});

test('file excerpts, task data and search leads remain individually attributable',async()=>{
 const reportGoal={...goal,attachments:[{kind:'document',name:'周报.txt',text:'本周上新 3 款'},
  {kind:'document',name:'另有附件.txt',text:'未读原文'}]};
 const input={observations:[{title:'证据收集记录',body:'任务附件 · 周报.txt\n本周上新 3 款',evidence:'本次实际执行结果'}],
  webSources:[{title:'检索结果',url,snippet:'花洒相关商品'}],
  goalData:{table:{source:'本周报价.csv',csv:'品名,单价\n花洒,25'}}};
 const result=await run(input,ctx=>{
  assert.equal(ctx.attachments.length,1);
  assert.equal(ctx.observations[0].citationId,undefined);
  return {conclusion:'还有待核实的款式。',citations:[
   {id:ctx.attachments[0].citationId,quote:'上新 3 款'},
   {id:ctx.decisionData.table.citationId,quote:'花洒,25'},
   {id:ctx.webLeads[0].citationId,quote:'花洒相关商品'}]};
 },{goal:reportGoal});
 const [doc,csv,link]=result.artifacts[0].evidenceItems[0].sources;
 assert.match(doc.location,/周报/);
 assert.match(csv.location,/本周报价/);
 assert.match(link.location,/检索摘要/);
 assert.equal(link.url,url);
 assert.equal(input.goalData.table.citationId,undefined);
});
