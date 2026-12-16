// Optional, isolated experiment. This file has no server import or network
// adapter and neither runner can acquire a live job or submit a model request.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {trackMission,missionBlock,reserveStation} from '../src/runtime/mission.js';
import {captureProposal,resolveIssue} from '../src/runtime/collaboration.js';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {createUsageLedger} from '../src/runtime/usage.js';

const scenarios={
 rebuttal:[['propose','judge'],'held'],
 revoked:[['read','revoke','read'],'denied'],
 resumed:[['read','resume','resume'],'read,read,stop'],
 duplicate:[['call','call'],'1+1']
};
function seed(name,run){
 const node={id:'part',runId:'run',capability:'analysis.product_styles',status:'succeeded',
  title:'核对规格',artifactIds:['a'],dependsOn:[]};
 const g={id:name+'-'+run,version:1,mode:'flow',stage:'draft',text:'核查记录',
  messages:[],flow:{status:'running',plan:{dispatch:{reportSites:[{id:'report',revision:1}]}},nodes:[node]},
  artifacts:[{id:'a',version:1,runId:'run',verifiedQuotes:true,citations:[{id:'ref',source:'复核表',location:'第一行',quote:'原件已撤回'}]}]};
 trackMission(g,{id:'test-only'});
 return {g,steps:scenarios[name][0],result:'',index:0};
}
function apply(state,ledger){
 const {g,index,steps}=state,op=steps[index],n=g.flow.nodes[0];
 let {result}=state;
 switch(op){
  case 'propose':
   captureProposal(g,n,{proposal:{type:'counterexample',observation:'引用已撤回',subject:'规格',citationIds:['ref']}},[]);
   break;
  case 'judge':{
   const issue=g.execution.issues[0];
   resolveIssue({goals:[g]},g,issue,{verdict:'supported',refs:issue.refs,reason:'反例成立，暂缓交付'},{});
   result=missionBlock(g)&&issue.phase==='held'?'held':'unexpected';
   break;
  }
  case 'revoke':
   g.flow.plan.dispatch.reportSites=[];break;
  case 'resume':
  case 'read':{
   const t={...n,status:'running',runId:'try-'+index,reportResumeRunId:op==='resume'?'try-0':null};
   try{
    const permit=reserveStation(g,t,{siteId:'report',question:'检查范围',mode:'sample',days:['2026-01-01']});
    result=[result,permit.allowed?'read':'stop'].filter(Boolean).join(',');
   }catch(error){
    if(!/报表范围/.test(error.message))throw error;
    result='denied';
   }
   break;
  }
  case 'call':{
   const id=ledger.begin({goalId:g.id,version:g.version,callId:g.id+'-'+index},{id:'offline'});
   ledger.finish(id,{response:{billing:{receiptId:'test-'+g.id,currency:'CNY',amount:1}}});
   const {summary}=ledger.report(g.id);
   result=summary.actual.CNY+'+'+summary.duplicates;break;
  }
  default:throw Error('不支持的回放事件');
 }
 return {...state,result,index:index+1};
}
const percentile=(numbers,p)=>numbers.length?+numbers.toSorted((a,b)=>a-b)[Math.ceil(numbers.length*p)-1].toFixed(3):null;
async function runEngine(name,compile,count){
 const dir=await mkdtemp(join(tmpdir(),'offline-engine-'));
 const storage=openRuntimeStorage(dir);
 try{
  const service=compile(createUsageLedger(storage));
  const samples={};
  for(const [scenario,[,expected]] of Object.entries(scenarios)){
   const times=[];let errors=0;
   for(let j=-1;j<count;j++){
    const state=seed(scenario,j);
    const begin=performance.now();
    const out=await service(state);
    if(out.result!==expected||out.index!==out.steps.length)errors++;
    if(j>=0)times.push(performance.now()-begin);
   }
   samples[scenario]={runs:count,errors,p50:percentile(times,.50),p95:percentile(times,.95)};
  }
  return {name,samples};
 }finally{storage.close();await rm(dir,{recursive:true,force:true});}
}
export async function compare({framework,count=25}={}){
 if(!Number.isSafeInteger(count)||count<1||count>1000)throw Error('回放轮次无效');
 const engines=[await runEngine('native',ledger=>async state=>{
  while(state.index<state.steps.length)state=apply(state,ledger);
  return state;
 },count)];
 if(framework){
  const local=createRequire(resolve(framework,'comparison.cjs'));
  const graph=await import(pathToFileURL(local.resolve('@langchain/langgraph')));
  const {StateGraph,Annotation,START,END}=graph;
  engines.push(await runEngine('langgraph',ledger=>{
   const schema=Annotation.Root({state:Annotation()});
   const flow=new StateGraph(schema);
   const routing=({state})=>state.steps[state.index]||END;
   const names=[...new Set(Object.values(scenarios).flatMap(([steps])=>steps))];
   for(const name of names)flow.addNode(name,({state})=>({state:apply(state,ledger)}));
   for(const node of [START,...names])flow.addConditionalEdges(node,routing,[...names,END]);
   const app=flow.compile();
   return async state=>(await app.invoke({state})).state;
  },count));
 }
 const passed=engines.every(e=>Object.values(e.samples).every(s=>!s.errors));
 return {unit:'ms',mode:'offline-state-transition-only',passed,engines};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const report=await compare({framework:process.argv[2],count:Number(process.argv[3]||25)});
 console.log(JSON.stringify(report,null,2));
 if(!report.passed)process.exitCode=1;
}
