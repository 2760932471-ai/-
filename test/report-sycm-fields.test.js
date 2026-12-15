import test from 'node:test';
import assert from 'node:assert/strict';
import {reportTables} from '../src/browser/report-page.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {proposeSelection} from '../src/taskflows/selection-dispatch.js';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {transactionMetric,misquotedMetric} from '../src/workforce/selection-measures.js';

const site='https://sycm.taobao.com/mc/free/search_rank';
const observedAt='2026-11-12T08:00:00.000Z';
const keyword='analysis.keyword_demand';

test('search ranking and hot query requests dispatch keyword analysis, including combined selection research',async()=>{
 for(const word of ['搜索排行','搜索排名','搜索热词','热搜词']){
  const request={text:'分析生意参谋的花洒'+word,flow:{policy:flowDefaults()}};
  const result=await proposeSelection(request,{scope:{id:'here'},data:{}});
  assert.deepEqual(result.dispatch.skills.map(s=>s.id),[keyword]);
 }
 const text='按照慕雅居的选品流程，调研值得跟进的花洒新品。结合达摩盘的市场排行、生意参谋的搜索需求、边界 BI 的竞店上新进行交叉分析。';
 const {dispatch}=await proposeSelection({text,flow:{policy:flowDefaults()}},{scope:{id:'here',employeeBindings:[selectionOwnerId]},data:{}});
 assert.ok(dispatch.skills.some(s=>s.id===keyword));
 assert.match(dispatch.muyajuProcess.sources.find(s=>s.site==='sycm').purpose,/搜索排行.*搜索人气.*搜索人数/);
});

test('SYCM keyword columns and bounded numeric values survive projection without private or unknown fields',()=>{
 for(const term of ['搜索关键词','搜索关键字','热搜词','搜索热词']){
  const header=[term,'近7日搜索人气','搜索次数（次）','搜索涨幅(%)','点击人气','点击转化率'];
  const row=['低压花洒','1,204','680','↑12%','207','2.5%'];
  const [projected]=reportTables([[
   [...header,'账号','搜索人气明细','搜索关键词备注','联系方式'],
   [...row,'private','secret','备注','个人信息'],
   ['13812345678','101','abc','x','秘密','secret','','','','']
  ]]);
  assert.deepEqual(projected,[header,row,['','101','','','','']]);
  for(const metric of header.slice(1))assert.equal(transactionMetric(metric),false);
 }
});

test('SYCM search report retains its source, original row position, period and independent popularity measure',async()=>{
 const tables=reportTables([[['搜索热词','统计周期','搜索人气','点击人气'],['水龙头','昨日','992','180'],['节水花洒','昨日','321','95']]]);
 const input={goal:'花洒搜索需求',muyajuProcess:{category:'花洒',sources:[{name:'生意参谋',purpose:'核实搜索排行'}]},
  observations:[{title:'搜索排行',evidence:site,browserObservation:{observedAt,supervised:true,tables}}]};
 const result=await runSelectionAnalysis(keyword,input,{model:{},modelCall:async(_,messages)=>{
  const {evidence:[record],businessChecks:[check]}=JSON.parse(messages[1].content);
  assert.doesNotMatch(record.text,/水龙头/);
  assert.deepEqual(check.fields,['搜索热词','统计周期']);
  return {message:{content:JSON.stringify({findings:[{conclusion:'节水花洒搜索人气为321',evidence:[{id:record.id,quote:'节水花洒'}]}]})}};
 }});
 assert.equal(result.status,'succeeded',result.summary);
 const [ref]=result.artifacts[0].citations;
 assert.equal(ref.source,site);
 assert.equal(ref.observedAt,observedAt);
 assert.equal(ref.period,'昨日');
 assert.match(ref.location,/第 3 行.*搜索人气.*点击人气/);
 assert.match(misquotedMetric('搜索人数为321人',[ref]),/缺少原表同名字段/);
 assert.match(misquotedMetric('搜索人气为321人',[ref]),/原表不符/);
 assert.match(misquotedMetric('搜索人气为322',[ref]),/原表不符/);
 assert.match(misquotedMetric('点击人气为321',[ref]),/原表不符/);
 assert.equal(misquotedMetric('点击人气为95',[ref]),undefined);
});
