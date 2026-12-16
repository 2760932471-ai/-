import test from 'node:test';
import assert from 'node:assert/strict';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';

const worker=(input,respond,skill='analysis.product_styles')=>runSelectionAnalysis(skill,input,{
 model:{},modelCall:async(_,messages)=>{
  const result=respond(JSON.parse(messages[1].content),messages[0].content);
  return {message:{content:JSON.stringify(result)}};
 }
});
const request=()=>({goal:'手持花洒，近期哪些产品方向值得打样？',
 muyajuProcess:{category:'手持花洒',qualitative:true,priceBand:'99–199 元'},
 table:{source:'观察笔记.csv',csv:'商品,试用记录,手机号\n厨房水槽,容易积水,13900000000\n手持花洒,手湿时很难拨动,13800000000'}});
const finding=(row,quote)=>({conclusion:'试用者手湿时很难拨动。',evidence:[{id:row.id,quote}],
 hypothesis:'湿手时可能缺少着力点，值得试防滑拨片。',alternative:'也可能是开关阻力过大。',
 test:'保持阻力不变，对比湿手操作平面拨片和防滑拨片。',stopWhen:'若两款都难以拨动，放弃改纹理，先检查阻力。'});

test('one relevant non-numeric observation yields a bounded, testable direction before coverage notes',async()=>{
 const result=await worker(request(),({evidence,questions},prompt)=>{
  assert.match(prompt,/小样本定性/);
  assert.match(prompt,/一条相关原话/);
  assert.match(questions[0],/设计细节/);
  assert.doesNotMatch(JSON.stringify(evidence),/厨房水槽|积水|手机号|13[89]0/);
  return {findings:[finding(evidence[0],'手湿时很难拨动')]};
 });
 assert.equal(result.status,'succeeded',result.summary);
 const [report]=result.artifacts;
 const [item]=report.evidenceItems;
 assert.match(item.conclusion,/样本观察.*手湿.*\n可能解释.*着力点.*\n替代解释.*阻力.*\n最小验证.*对比.*\n放弃条件.*放弃改纹理/);
 assert.ok(report.body.includes(item.conclusion));
 assert.ok(report.body.indexOf(item.conclusion)<report.body.indexOf('已排除'));
 assert.match(item.limitations.join(''),/不能据此外推/);
 assert.match(report.body,/售价/);
 assert.doesNotMatch(JSON.stringify(report),/手机号|13[89]0/);
 assert.equal(report.verifiedQuotes,1);
 assert.equal(report.citations[0].quote,'手持花洒,手湿时很难拨动');
 assert.match(report.citations[0].location,/第 3 行/);
});

test('a scoped proxy keeps the signed row, original field, and unverified status even with an older observation-only reply',async()=>{
 const {goal,muyajuProcess}=request();
 muyajuProcess.research={sources:[{id:'sycm'}]};
 const input={goal,muyajuProcess,observations:[{evidence:'https://sycm.taobao.com/mc/free/search_rank',title:'搜索排行',
  browserObservation:{siteId:'sycm',supervised:true,sync:{clueOnly:true},tables:[[['搜索词','搜索人气'],['手持喷头','61'],['手持花洒','72']]],
   citations:[{table:1,row:1,sourceTable:3,sourceRow:8}],quotes:['手持喷头\t61']}}]};
 const run=fields=>worker(input,({evidence})=>{
  assert.doesNotMatch(evidence[0].text,/72/);
  return {findings:[{conclusion:'手持喷头搜索人气为61。',evidence:[{id:evidence[0].id,quote:'手持喷头'}],...fields}]};
 },'analysis.keyword_demand');
 const result=await run({});
 assert.equal(result.status,'succeeded',result.summary);
 const [report]=result.artifacts;
 assert.match(report.body,/近义检索词/);
 assert.match(report.body,/样本观察/);
 assert.doesNotMatch(report.body,/最小验证|替代解释/);
 assert.equal(report.citations[0].quote,'"手持喷头","61"');
 assert.match(report.citations[0].location,/原表 3 · 数据行 8/);
 assert.equal(report.citations[0].clueOnly,true);
 assert.equal(report.evidenceItems[0].status,'unverified');
 const wrong=await run({hypothesis:'搜索人数为61'});
 assert.equal(wrong.status,'needs_input');
 assert.match(wrong.summary,/原始口径/);
});

test('a presale question can suggest an intent in a qualitative brief and stays distinct from usage or sales',async()=>{
 const input=request();
 input.table.csv='商品,购前问题\n手持花洒,老人能单手调节吗？电话 13800000000';
 const result=await worker(input,({evidence})=>{
  assert.equal(evidence[0].kind,'购前提问');
  assert.doesNotMatch(evidence[0].text,/13800000000/);
  return {findings:[{conclusion:'有顾客询问能否单手调节。',evidence:[{id:evidence[0].id,quote:'老人能单手调节吗'}]}]};
 },'analysis.keyword_demand');
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].citations[0].feedbackKind,'购前提问');
 input.muyajuProcess.qualitative=false;
 const strict=await worker(input,()=>assert.fail('quantitative study requires its original evidence'),'analysis.keyword_demand');
 assert.equal(strict.status,'needs_input');
});

test('multiple interpretations of one original row still yield a single receipt',async()=>{
 const result=await worker(request(),({evidence:[row]})=>{
  const first=finding(row,'手湿时很难拨动');
  first.evidence.push({id:row.id,quote:'很难拨动'});
  return {findings:[first,{conclusion:'记录提到拨动操作。',evidence:[{id:row.id,quote:'拨动'}]}]};
 });
 assert.equal(result.status,'succeeded',result.summary);
 const [report]=result.artifacts;
 assert.equal(report.evidenceItems.length,2);
 assert.equal(report.evidenceItems[0].sources.length,1);
 assert.equal(report.verifiedQuotes,1);
 assert.equal(report.citations.length,1);
});

test('an adjacent specialist can abstain on a signed non-review row without inventing customer feedback',async()=>{
 const {goal,muyajuProcess}=request();
 muyajuProcess.research={sources:[{id:'bi'}]};
 const input={goal,muyajuProcess,observations:[{title:'竞店上新',evidence:'竞店报表',
  browserObservation:{siteId:'bi',supervised:true,tables:[[['商品','款式'],['手持花洒','哑光']]],
   citations:[{table:1,row:1}],quotes:['手持花洒\t哑光']}}]};
 const result=await worker(input,()=>assert.fail('no consumer quotes to interpret'),'analysis.customer_feedback');
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.metrics.findings,0);
 const [report]=result.artifacts;
 assert.ok(report.analysisGap);
 assert.equal(report.citations[0].clueOnly,true);
 assert.equal(report.citations[0].feedbackKind,undefined);
});

test('qualitative findings cannot cite excluded rows, headers or invented text',async()=>{
 for(const quote of ['厨房水槽','商品,试用记录','手湿时无法关闭']){
  const result=await worker(request(),({evidence})=>({findings:[finding(evidence[0],quote)]}));
  assert.equal(result.status,'needs_input');
  assert.deepEqual(result.artifacts,[]);
 }
 const input=request();
 input.table.csv='商品,试用记录\n厨房水槽,容易积水';
 const result=await worker(input,()=>assert.fail('unrelated material must be excluded'));
 assert.equal(result.status,'needs_input');
});

test('the qualitative mode requires an explicit boolean flag',async()=>{
 const input=request();
 input.muyajuProcess.qualitative='true';
 const result=await worker(input,({evidence},prompt)=>{
  assert.doesNotMatch(prompt,/小样本定性/);
  return {findings:[finding(evidence[0],'手湿时很难拨动')]};
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.doesNotMatch(result.artifacts[0].body,/样本观察|最小验证/);
});
