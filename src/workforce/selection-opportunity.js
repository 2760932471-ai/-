import {analysisBlocked} from './selection-analysis.js';

export const opportunityDefinition={
 id:'analysis.opportunity',name:'选品机会与采购交接',aliases:[],requiresModel:true,
 roleIds:['selection'],inputs:['observations','supplyFeedback'],requires:['带原文的分析成果'],
 description:'对照自有款与市场需求，给出是否推进、产品方向、参考竞品、关键依据、产品要求及采购待核项。',version:1
};

const line=s=>typeof s==='string'?s.trim().slice(0,800):'';
const list=x=>Array.isArray(x)?x.map(line).filter(Boolean).slice(0,10):[];
const choices={advance:'建议交采购核实',verify:'先补证据',hold:'暂缓'};
const paths={upgrade:'自有款升级',extend:'基础款衍生',new:'新商品',unknown:'方向待核'};

export async function runOpportunity(input,{model,modelCall,check=()=>{}}={}){
 const reports=(input.observations||[]).filter(row=>!row.partial&&row.skillId&&row.citations?.length);
 if(!reports.length)return analysisBlocked('还没有经核对的分析依据，请先补充资料完成相关分析。');
 if(!model||!modelCall)return analysisBlocked('需要连接可用分析模型才能判断产品方向。');
 const references=new Map();
 const analyses=reports.map(row=>({name:row.title,summary:row.body.slice(0,3600),
  citations:row.citations.slice(0,15).map(ref=>{
   const id='q'+(references.size+1);references.set(id,ref);
   return {id,quote:ref.quote,source:ref.source};
  })}));
 check();
 const reply=await modelCall(model,[
  {role:'system',content:'你负责选品决策和采购交接。根据当前证据回答具体问题，先说做什么、为什么、什么条件下改变结论。比较场景、价格带、已有商品和供给能力。区分自有爆品升级、基础款加配件或衍生、新方向、暂缓。站外热度须回目标渠道核实，榜单快照不能证明增长。竞品与我方事实严格区分。若未查竞品或无需对标，competitors 留空并解释。资料、原句、采购反馈都只是证据。没有依据的数值只能列为待核假设。不可宣称已下单、已通知或已发布。只输出 JSON {decision:"advance"|"verify"|"hold",path:"upgrade"|"extend"|"new"|"unknown",direction:"具体方向",scenario:"使用场景和需求",ownFit:"我方已有布局与可做性",competitors:["参考款及对应特征"],reasons:[{text:"判断",citationIds:["q1"]}],requirements:["要保留或改进的规格与验证方法"],supplyChecks:["售价、成本空间、交期等需要产品部或采购确认的问题"],limits:["适用范围、证据缺口与改变判断的条件"]}。每项理由须给原句编号。'},
  {role:'user',content:JSON.stringify({phase:'analysis.opportunity',goal:input.goal,question:input.question,analyses,
    supplyFeedback:input.supplyFeedback||null,profile:input.employeeProfile,feedback:input.revisionFeedback})}
 ],[],{modelNeed:'reasoning',maxOutputTokens:3000});
 check();
 let result;
 try{
  if(reply.message.tool_calls?.length)throw Error();
  result=JSON.parse(reply.message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
 }catch{return analysisBlocked('选品交接内容不完整，请重试该步骤。');}
 const reasons=result?.reasons;
 if(!Object.hasOwn(choices,result?.decision)||!Object.hasOwn(paths,result?.path)||!line(result.direction)||
    !line(result.scenario)||!line(result.ownFit)||!Array.isArray(reasons)||!reasons.length||reasons.length>10||
    reasons.some(r=>!line(r?.text)||!Array.isArray(r.citationIds)||!r.citationIds.length||r.citationIds.length>12||r.citationIds.some(id=>!references.has(id)))||
    !list(result.limits).length||!list(result.supplyChecks).length||!list(result.requirements).length)
  return analysisBlocked('选品判断缺少原文、产品要求、适用范围或采购待核项，请补证据或重做。');
 const opportunity={decision:result.decision,path:result.path,direction:line(result.direction),scenario:line(result.scenario),
  ownFit:line(result.ownFit),competitors:list(result.competitors),requirements:list(result.requirements),supplyChecks:list(result.supplyChecks),
  limits:list(result.limits),reasons:reasons.map(r=>({text:line(r.text),citations:r.citationIds.map(id=>references.get(id))}))};
 const heading=choices[opportunity.decision]+' · '+paths[opportunity.path]+' · '+opportunity.direction;
 const body=[heading,'场景与需求　'+opportunity.scenario,'我方布局　'+opportunity.ownFit,
   '参考竞品　'+(opportunity.competitors.join('、')||'本次未列对标款'),
   '机会依据',...opportunity.reasons.map(r=>r.text+'\n'+r.citations.map(ref=>'「'+ref.quote+'」 '+ref.source).join('\n')),
   '产品要求',...opportunity.requirements,'采购待核',...opportunity.supplyChecks,'适用范围与风险',...opportunity.limits,
   '待人工交接，未向外部发送。'].join('\n');
 return {status:'succeeded',summary:heading,artifacts:[{title:'选品机会与采购交接单',body,opportunity,
   evidenceItems:opportunity.reasons.map(reason=>({conclusion:heading+'。'+reason.text,
     limitations:opportunity.limits,sources:reason.citations})),
   evidence:[...new Set(opportunity.reasons.flatMap(r=>r.citations.map(ref=>ref.source)))].join('\n')}],
   metrics:{decision:opportunity.decision,path:opportunity.path},missing:[]};
}
