import test from 'node:test';
import assert from 'node:assert/strict';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {assessGoal} from '../src/taskflows/goal-supervision.js';
import {recordFindings} from '../src/taskflows/evidence-chain.js';

const reply=value=>({message:{content:JSON.stringify(value)}});
const abstain=async()=>reply({findings:[],nextQuestions:['核对同一规格的支付记录']});
const analyze=(input,modelCall=abstain,skill='analysis.market_competition')=>
 runSelectionAnalysis(skill,input,{model:{},modelCall});
function request(){
 const data=[['搜索词','搜索人气'],['厨房水槽','92'],['手持喷头','61'],['手持花洒','56']];
 const snapshot={siteId:'sycm',supervised:true,sync:{clueOnly:true,complete:false},tables:[data],
  citations:[{table:1,row:1},{table:1,row:2,sourceTable:3,sourceRow:8}],quotes:data.slice(1,3).map(row=>row.join('\t'))};
 return {goal:'99–199 元手持花洒，近期哪些产品方向值得打样。',observations:[
  {title:'搜索排行',evidence:'https://sycm.taobao.com/mc/free/search_rank',browserObservation:snapshot}],
  muyajuProcess:{category:'手持花洒',priceBand:'99–199 元',keywordCategory:'花洒',reportGaps:['成交记录缺失。'],
   research:{decision:'判断打样方向',finishWhen:'核对同款交易和反例',sources:[
    {id:'sycm',name:'生意参谋',question:'目标产品是否已有成交？',signals:[]}]}}};
}

test('a sparse study proceeds from a specialist abstention and cited search clue through independent review to a limited handoff',async()=>{
 const input=request();
 const noMarket=await analyze(input);
 assert.equal(noMarket.status,'succeeded',noMarket.summary);
 assert.equal(noMarket.metrics.findings,0);
 const [note]=noMarket.artifacts;
 assert.ok(note.analysisGap);
 assert.equal(note.verifiedQuotes,1);
 assert.equal(note.citations[0].quote,'"手持喷头","61"');
 assert.match(note.citations[0].location,/第 3 行/);
 assert.match(note.citations[0].location,/原表 3 · 数据行 8/);
 assert.match(note.body,/近义检索词/);
 assert.doesNotMatch(note.body,/厨房水槽|56/);
 const words=await analyze(input,async(_,messages)=>{
  const {evidence}=JSON.parse(messages[1].content);
  assert.equal(evidence[0].clueOnly,true);
  assert.doesNotMatch(evidence[0].text,/厨房水槽|56/);
  return reply({findings:[{conclusion:'可关注手持喷头的检索需求，搜索人气为61。',evidence:[{id:evidence[0].id,quote:'手持喷头'}]}]});
 },'analysis.keyword_demand');
 assert.equal(words.status,'succeeded',words.summary);
 const files=[note,words.artifacts[0]];
 const nodes=files.map((a,i)=>{
  const node={id:'n'+i,runId:'r'+i,status:'succeeded',capability:a.skillId,artifactIds:['a'+i]};
  Object.assign(a,{id:node.artifactIds[0],runId:node.runId,version:1});
  recordFindings({},node,{artifacts:[a]});
  assert.equal(a.evidenceItems[0].status,'unverified');
  return node;
 });
 const dispatch={muyajuProcess:input.muyajuProcess,skills:nodes.map(n=>({id:n.capability}))};
 const g={version:1,artifacts:files,flow:{model:{},plan:{dispatch},nodes,supervision:{work:[],sources:[],methods:[]}}};
 let context;
 const verdict=await assessGoal(g,{goal:input.goal,sites:[],check(){},reserveCall:async()=>true,review:async(_,messages)=>{
  context=JSON.parse(messages[1].content);
  return reply({state:'enough',refs:['e1'],reason:'榜单已显示样本'});
 }});
 assert.equal(context.evidence.length,1);
 assert.equal(context.evidence[0].clueOnly,true);
 assert.deepEqual(context.reports[0].findings,[]);
 assert.equal(verdict.state,'partial');
 assert.match(verdict.issues.join(' '),/仅有样本线索/);
 const result=await runOpportunity({...input,observations:files,muyajuProcess:{...input.muyajuProcess,independentReview:verdict}},
  {model:{},modelCall:async(_,messages)=>{
   const {analyses}=JSON.parse(messages[1].content);
   assert.equal(analyses[0].gap,note.analysisGap);
   assert.equal(analyses[1].citations[0].clueOnly,true);
   return reply({decision:'advance',path:'new',direction:'手持喷头',scenario:'冲洗',ownFit:'待核实',
    reasons:[{text:'手持喷头有搜索记录，成交待查。',citationIds:['q2']}],requirements:['核对规格'],
    limits:['只有搜索词'],supplyChecks:['核实采购价']});
  }});
 assert.equal(result.status,'succeeded',result.summary);
 const [{opportunity}]=result.artifacts;
 assert.equal(opportunity.decision,'verify');
 assert.match(opportunity.briefing,/阶段报告.*\n[\s\S]*手持喷头有搜索记录/);
 assert.doesNotMatch(opportunity.briefing,/建议交采购/);
});

test('an honest stage report can withhold a product specification but must still cite its observations',async()=>{
 const input=request();
 const gap=await analyze(input);
 const summarize=citationIds=>runOpportunity({...input,observations:gap.artifacts},{model:{},modelCall:async()=>reply({
  decision:'hold',path:'unknown',direction:'暂缓打样',reasons:[{text:'搜索人气不能证明成交。',citationIds}],
  competitors:[],requirements:[],supplyChecks:[],limits:[]
 })});
 const result=await summarize(['q1']);
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.artifacts[0].body,/暂不确定规格/);
 assert.equal(result.artifacts[0].evidenceItems[0].status,'unverified');
 assert.equal((await summarize(['q9'])).status,'needs_input');
 assert.equal((await summarize([])).status,'needs_input');
});

test('a missing or non-attributable row, explicit intake or review request cannot be replaced by search clues',async()=>{
 for(const change of [
  (i,s)=>s.quotes[1]='手持喷头\t999',
  (i,s)=>s.siteId='other',
  i=>i.observations[0].partial=true,
  (i,s)=>s.tables[0][2][0]='厨房水槽',
  i=>i.goal='逐日初始化手持花洒数据',
  i=>i.goal='全量读取手持花洒榜单'
 ]){
  const input=request();change(input,input.observations[0].browserObservation);
  assert.equal((await analyze(input)).status,'needs_input');
 }
 const input=request();
 input.goal='只分析天猫用户评价';
 assert.equal((await analyze(input,abstain,'analysis.customer_feedback')).status,'needs_input');
});

test('a sparse study still rejects malformed responses, invented quotes and metric changes',async()=>{
 for(const answer of [{}, {findings:null}, {findings:[{conclusion:'观察',evidence:[]}]},
  {quote:'未读过的关键词',conclusion:'可关注'}, {quote:'手持喷头',conclusion:'搜索人数为61'}]){
  const result=await analyze(request(),async(_,messages)=>{
   const {evidence}=JSON.parse(messages[1].content);
   return reply(answer.quote?{findings:[{conclusion:answer.conclusion,evidence:[{id:evidence[0].id,quote:answer.quote}]}]}:answer);
  });
  assert.equal(result.status,'needs_input',result.summary);
 }
});
