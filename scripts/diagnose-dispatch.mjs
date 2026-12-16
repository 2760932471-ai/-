import {selectionOwnerId} from '../public/employee-categories.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {proposeSelection} from '../src/taskflows/selection-dispatch.js';
import {reportRoles} from '../src/workforce/report-routing.js';
import {callModel} from '../src/workforce/model.js';

// Opt-in diagnostic only. Use the same planner as a normal task without
// injecting expected decisions, creating a task, or granting a live browser.
const direct='99–199 元手持花洒，近期哪些产品方向值得打样？';
const cases=[
 ['直接提出经营问题',direct,'lead'],
 ['相同决策换一种说法','下季天猫店的手持花洒货架只空出一个位置，定价在一百到两百之间。这一格押什么？给我拍板的依据。','lead'],
 ['仅处理引用的文字','把这句话翻译成英文，保留原意「'+direct+'」','text']
];
const stages=new Set(['selection_dispatch','employee_proposal','selection_research_repair','selection_consensus']);
const sites=reportRoles.map(({site,name,question})=>({id:'agent-browser-'+site,name,description:question,
 endpoint:'https://'+site+'.example.invalid/',revision:1,scope:'website.read',executorId:'test-only',
 executorRevision:1,supervised:true,ready:true}));

export async function diagnoseDispatch(model,{invoke=callModel,progress=()=>{}}={}){
 const scope={id:'sample',employeeBindings:[selectionOwnerId],bindingRevision:1};
 const rows=[];
 for(const [label,text,expected] of cases){
  const goal={text,messages:[],flow:{model,policy:{...flowDefaults(),autoPublish:false}}};
  const phases=[];
  let plan,failure;
  const modelCall=async (selected,messages,tools,options)=>{
   const phase=JSON.parse(messages[1].content).phase;
   if(failure||tools.length||!stages.has(phase)||phases.includes(phase)){
    failure||='发生了预期之外的调用，已停止联调。';
    throw Error(failure);
   }
   phases.push(phase);
   try{return await invoke(selected,messages,[],{purpose:'supervisor',...options});}
   catch{failure='模型请求失败，已停止联调。';throw Error(failure);}
  };
  try{plan=await proposeSelection(goal,{scope,data:{},sites,modelCall});}
  catch{failure||='分工计划未通过校验。';}
  const d=plan?.dispatch;
  const assigned=d?.commission?.mode==='lead'&&d.employeeId===selectionOwnerId&&
   d.proposal?.employeeId===selectionOwnerId&&phases.includes('employee_proposal');
  const lead=assigned&&plan.supervision&&plan.nodes.some(n=>n.capability==='analysis.opportunity');
  const textOnly=plan?.contract?.decision?.textOnly&&!d&&phases.length===1;
  const passed=!failure&&plan?.planner==='model'&&Boolean(expected==='lead'?lead:textOnly);
  const outcome=failure||(textOnly?'仅处理文字':lead?'选品负责人主办，已提出可复核的方案':
   assigned?'收到了意见，但缺少可复核的决策方案':d?.commission?.mode==='consult'?'征询岗位意见':
   phases.includes('employee_proposal')?'未采纳岗位提案':d?'总控保留处理':'未形成选品或文字处理方案');
  const row={label,passed,outcome,calls:phases.length};
  rows.push(row);
  progress(row);
  if(failure)break;
 }
 return {passed:rows.length===cases.length&&rows.every(r=>r.passed),rows};
}
