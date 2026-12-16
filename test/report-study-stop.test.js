import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createResearchCheck} from '../src/workforce/report-research.js';

const mission={id:'agent-browser-sycm',subject:'keyword',question:'核实花洒的搜索需求和支付意向',
 signals:['搜索人数','支付转化率'],comparison:'peers',why:'寻找可比对象',enoughWhen:'同一口径下能比较两组需求'};
const data=[['搜索词','搜索人数','支付转化率'],['恒温花洒','295','8%'],['手持花洒','311','5%']];
const partial=data.map(row=>row.slice(0,2));
const cite=page=>({action:'finish',evidence:page.tables[0].slice(1).map((_,i)=>({snapshotId:page.snapshotId,table:1,row:i+1}))});

async function study(read,choose,source=mission,priceBand){
 const decisions=[],actions=[];
 const api=createAgentReports({enabled:id=>id==='sycm',supervised:()=>true,monitored:()=>true,openSession:async()=>({
  async open(){},async close(){},async handoff(){},async blocked(){return false;},
  async localSnapshot({ref,scroll}){
   if(ref||scroll)actions.push(scroll||'click');
   assert(actions.length<5,'repeated sampling without a new decision fact');
   return {url:reportEntries.sycm,condition:'ok',controls:[],scroll:{report:true,position:0,up:false,down:true,more:true},
    ...read(actions.length)};
  }
 })});
 const result=await runBrowserAgent({goal:'在生意参谋调研花洒的需求和转化',muyajuProcess:{category:'花洒',priceBand,research:{
  decision:'核实需求',hypothesis:'有需求也有转化',counterexample:'只有搜索没有支付',finishWhen:mission.enoughWhen,sources:[source]
 }}},{...api,guidedReports:true,watchReportProgress:true,model:{},modelCall:async(_model,messages)=>{
  const input=JSON.parse(messages[1].content);
  decisions.push(input);
  return {message:{content:JSON.stringify(choose(input))}};
 }});
 return {result,decisions,actions};
}

test('only request citations once a structured comparison is supported, without claiming an unread end',async()=>{
 const {result,actions,decisions}=await study(()=>({tables:[data]}),({remaining,page})=>remaining===0?cite(page):{action:'scroll',value:'down'});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,[]);
 assert.equal(decisions.length,1);
 assert.equal(decisions[0].remaining,0);
 const observation=result.artifacts[0].browserObservation;
 assert.deepEqual(observation.quotes,data.slice(1).map(row=>row.join('\t')));
 assert.equal(observation.sync.complete,false);
});

test('a changing menu over the same partial evidence cannot keep the navigator working or lose the original sample',async()=>{
 const {result,actions,decisions}=await study(i=>({tables:[partial],controls:[{ref:randomUUID(),label:['市场','搜索排行','市场洞察'][i]}],
  scroll:{report:false,position:0,up:false,down:false,more:false}}),({page})=>({action:'click',ref:page.controls[0].ref}));
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['click','click']);
 assert.equal(decisions.filter(c=>c.remaining===0).length,1);
 assert.equal(decisions.at(-1).research.exhausted,true);
 assert.match(result.reportGaps.join(''),/支付转化率/);
 const observation=result.artifacts[0].browserObservation;
 assert.deepEqual(observation.quotes,partial.slice(1).map(row=>row.join('\t')));
 assert.equal(observation.sync.complete,false);
});

test('a false citation is never replaced by the study sample',async()=>{
 const {result}=await study(()=>({tables:[data]}),()=>({action:'finish',evidence:[{snapshotId:'S99',table:1,row:1}]}));
 assert.equal(result.artifacts?.length||0,0);
});

test('new evidence renews the study after a menu loop and non-study modes never close on sample sufficiency',()=>{
 const check=mode=>createResearchCheck({mode,mission,site:'sycm',category:'花洒',goal:'调研花洒'});
 const frame=tables=>({url:reportEntries.sycm,controls:[{label:'市场'}],monitor:{rows:2},tables});
 const review=check('study');
 review.inspect(frame([partial]));
 const menu=()=>review.inspect(frame([]),{});
 assert(!menu().testing);
 assert(menu().testing);
 assert(menu().exhausted);
 const update=review.inspect(frame([data]),{});
 assert(!update.testing&&!update.exhausted);
 assert(review.supported());
 for(const mode of ['daily','full'])assert.equal(check(mode).inspect(frame([data])).ready,false);
});

test('an out-of-band product never forces a premature final citation',async()=>{
 const products={...mission,subject:'product',comparison:'single',question:'核实花洒成交',signals:['销量']};
 const {result,actions,decisions}=await study(i=>({tables:[[['商品名称','销量','价格'],['手持花洒','99',i?'129':'320']]],
  scroll:{report:true,position:i*100,up:!!i,down:true,more:true}}),
  ({remaining,page})=>remaining===0||page.scroll.position?cite(page):{action:'scroll',value:'down'},products,'99–199 元');
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['down']);
 assert.notEqual(decisions[0].remaining,0);
 assert.deepEqual(result.artifacts[0].browserObservation.quotes,['手持花洒\t99\t129']);
});

test('unchanged rows with no matching fields cannot keep a changing menu alive or supply a sample',()=>{
 const review=createResearchCheck({mode:'study',mission,site:'sycm',category:'花洒',goal:'调研花洒'});
 const frame=label=>({controls:[{label}],monitor:{rows:1,added:0},tables:[[['搜索词','排名'],['手持花洒','2']]]});
 review.inspect(frame('首页'));
 assert(review.inspect(frame('市场'),{}).testing);
 assert(review.inspect(frame('搜索排行'),{}).exhausted);
 assert.equal(review.sample().size,0);
 assert(!review.supported());
});
