import test from 'node:test';
import assert from 'node:assert/strict';
import {recordFindings,buildEvidenceChain,attachCalculationEvidence} from '../src/taskflows/evidence-chain.js';
import {evidenceMarkdown} from '../public/evidence-chain.js';
import {executeSkill,skillSample} from '../src/workforce/skills.js';

function step(capability){
 const node={id:'step',status:'succeeded',capability,artifactIds:['file'],runId:'run',title:'测试'};
 const goal={id:'g',version:2,flow:{nodes:[node]},artifacts:[]};
 function save(result){
  recordFindings(goal,node,result);
  goal.artifacts=result.artifacts.map(file=>({...file,id:'file',version:2,taskId:node.id,runId:node.runId,goalId:goal.id}));
  goal.flow.evidenceChain=buildEvidenceChain(goal);
  return goal.flow.evidenceChain;
 }
 return {node,goal,save};
}
test('only literal quotes from the correct input table appear under each conclusion',async()=>{
 const cap='analysis.keyword_demand',input={goal:'分析关键词需求',table:{files:[
  {source:'搜索渠道甲.csv',csv:'关键词,人数\n花洒,609'},{source:'搜索渠道乙.csv',csv:'关键词,人数\n龙头,208'}]}};
 const run=override=>executeSkill(cap,input,{model:{},modelCall:async(_,messages)=>{
  const {evidence}=JSON.parse(messages[1].content);
  const findings=evidence.map((e,i)=>({conclusion:'第'+i+'条',evidence:[{id:e.id,quote:override||e.text.split('\n')[1],url:'https://injected.example.org/'}]}));
  return {message:{content:JSON.stringify({findings})}};
 }});
 for(const quote of ['关键词,人数','花洒,123'])assert.equal((await run(quote)).status,'needs_input');
 const {save,goal}=step(cap),chain=save(await run());
 assert.equal(chain.items.length,2);
 for(const [i,item] of chain.items.entries()){
  assert.equal(item.sources.length,1);
  assert.equal(item.sources[0].title,input.table.files[i].source);
  assert.match(item.sources[0].location,/第 2 行.*关键词,人数/);
  assert.equal(item.sources[0].quote,input.table.files[i].csv.split('\n')[1]);
 }
 assert.doesNotMatch(evidenceMarkdown(goal),/injected/);
});
test('superseded, stale, partial and foreign runs cannot add sources to a new conclusion',()=>{
 const {save,goal,node}=step('analysis.reason');
 const chain=save({artifacts:[{body:'尚待确认',evidence:'计划查询来源'}]});
 assert.equal(chain.items[0].status,'unverified');
 assert.equal(chain.items[0].sources.length,0);
 assert.match(evidenceMarkdown(goal),/待核实/);
 const file=goal.artifacts[0];
 for(const changes of [{runId:'other'},{taskId:'other'},{goalId:'other'},{version:1},{status:'superseded'}]){
  goal.artifacts=[{...file,...changes}];
  assert.equal(buildEvidenceChain(goal),undefined);
 }
 goal.artifacts=[file];
 goal.flow.refreshNodes=['step'];
 assert.equal(buildEvidenceChain(goal),undefined);
 goal.flow.refreshNodes=[];
 node.status='needs_input';
 assert.equal(buildEvidenceChain(goal),undefined);
});
test('a 1688 comparison only cites the selected offer and its explicit comparator',()=>{
 const {node,goal,save}=step('sourcing.1688');
 node.offers=['A','B','C'].map((sku,i)=>({title:'款式'+sku,sku,price:8+i,url:'https://detail.1688.com/offer/'+(100+i)+'.html',terms:'1件起购'}));
 node.offerReview={sku:'B',decision:{against:'A'},summary:'选择 B'};
 node.selection={sku:'B'};
 const chain=save({artifacts:[{body:'商品报价'}]});
 assert.deepEqual(chain.items[0].sources.map(r=>r.id),['sku-B','sku-A']);
 assert.match(evidenceMarkdown(goal),/展示报价 ¥9 · 1件起购/);
 assert.doesNotMatch(evidenceMarkdown(goal),/款式C/);
});
test('browser observations stay separate from findings and export excludes credentials',()=>{
 const {save,goal}=step('browser.investigate');
 const data={body:'do-not-export',title:'报表',evidence:'https://test.example.org/index?token=hidden',
  browserObservation:{snapshotOnly:true,observedAt:'2026-12-14T05:08:26Z',tables:[[['产品','销量'],['花洒','10']]]}};
 save({artifacts:[data]});
 const text=evidenceMarkdown(goal);
 assert.match(text,/产品 花洒，销量 10/);
 assert.match(text,/13:08/);
 assert.doesNotMatch(text,/token|hidden|do-not-export/);
});
test('calculated business metrics reference only the input fields used by the skill',async()=>{
 for(const cap of ['traffic.funnel','finance.calculate','table.profile','commerce.sku_profit','price.break_even','selection.score','product.compare','inventory.coverage','campaign.discount']){
  const input=skillSample(cap);
  for(const value of Object.values(input))if(value&&typeof value==='object')value.private='not-for-export';
  const result=await executeSkill(cap,input);
  assert.equal(result.status,'succeeded',cap);
  const {save,goal}=step(cap);
  const [item]=save(attachCalculationEvidence(cap,input,result)).items;
  assert.ok(item.sources.length,cap);
  const text=evidenceMarkdown(goal);
  assert.doesNotMatch(text,/not-for-export|undefined/);
  if(cap==='selection.score')assert.match(text,/需求 80/);
  if(cap==='traffic.funnel')assert.match(text,/曝光 10000/);
  if(cap==='commerce.sku_profit')assert.match(text,/净销售额 3000/);
 }
});
