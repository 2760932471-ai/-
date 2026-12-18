import {safeEvidenceText} from './deliberation.js';
import {selectionOwnerId} from './employee-categories.js';
import {requestParts} from './goal-language.js';
import {availableSelectionFile} from './selection-design.js';
import {reviewedSelectionPlan} from './selection-brief.js';

// A provisional recommendation is allowed to illustrate only the first
// direction's actual evidence. Match the same public projection used by
// the evidence chain, including its redactions and field length limits.
export function proposalCitations(card,chain){
 const sources=chain?.items?.find(item=>item.id===card.id+'-1')?.sources;
 const refs=card?.opportunity?.directions?.[0]?.citations;
 if(!Array.isArray(refs)||!Array.isArray(sources))return [];
 function projected(value,length){
  const text=safeEvidenceText(value);
  return text.length>length?text.slice(0,length)+'…':text;
 }
 return refs.filter(ref=>ref?.quote&&ref.location&&(ref.title||ref.source)&&sources.some(s=>s?.quote&&
  s.quote!=='（已省略）'&&s.quote===projected(ref.quote,1100)&&s.location===projected(ref.location,400)&&
  s.title===projected(ref.title||ref.source,200)));
}

// The proposal and the reviewed product plan have different visual briefs.
// Bind an illustration to immutable output IDs, never to the task title.
export function selectionExampleTarget(goal,chain=goal?.flow?.evidenceChain){
 const flow=goal?.flow,dispatch=flow?.plan?.dispatch,policy=dispatch?.muyajuProcess;
 if(!policy||goal.mode!=='flow'||goal.initiative||goal.paused||flow.refreshNodes?.length||
    !['review','completed'].includes(goal.stage)||!Array.isArray(flow.nodes)||
    (policy.channelGuide!=='muyaju'&&dispatch.employeeId!==selectionOwnerId&&dispatch.considered?.consultedId!==selectionOwnerId)||
    chain?.version!==goal.version||!Array.isArray(chain.items))return;
 const card=availableSelectionFile(goal,'analysis.opportunity');
 if(!card?.opportunity?.concept?.content||!['advance','verify'].includes(card.opportunity.decision))return;
 const o=card.opportunity,focus=o.directions?.[0],verdict=flow.supervision?.verdict;
 if(!dispatch.planning&&policy.scopeSource&&(policy.scopeSource==='employee'||o.qualitative)){
  if(!o.subject||focus?.subject!==o.subject)return;
  // Missing channels can prevent a sampling decision without invalidating
  // a cited product. A rejected direction or conflicting evidence cannot
  // be rescued by the illustration. Never change the review verdict.
  if(verdict?.state==='partial'){
   if(o.decision!=='verify'||!o.qualitative||!focus.name||focus.name!==o.direction||
     !['优先验证','备选'].includes(focus.priority)||o.crossChecks?.some(c=>c.verdict==='conflict')||
     !proposalCitations(card,chain).length)return;
   if(o.reviewedDecisions&&!verdict.decisions?.some(r=>focus.candidateId&&r.id===focus.candidateId&&r.decision==='support'))return;
  }
 }
 const items=new Map(chain.items.map(item=>[item.id,item]));
 if(!items.get(card.id+'-1')?.sources?.some(s=>s.quote&&s.title))return;
 const target={cardId:card.id,briefId:null,reviewId:null};
 if(!dispatch.planning)return target;
 if(!reviewedSelectionPlan(goal,card,items))return;
 return {...target,briefId:availableSelectionFile(goal,'planning.position').id,reviewId:availableSelectionFile(goal,'planning.review').id};
}

export function sameSelectionExample(a,b){
 return !!a&&!!b&&a.cardId===b.cardId&&a.briefId===b.briefId&&a.reviewId===b.reviewId&&
  (a.kind||'main')===(b.kind||'main');
}

export function selectionExampleState(goal,kind='main'){
 const base=selectionExampleTarget(goal);
 if(!base||!['main','detail'].includes(kind))return;
 const detail=kind==='detail',target=detail?{...base,kind,mainJobId:goal.flow.selectionExample?.jobId}:base;
 const state=detail?goal.flow.selectionDetail:goal.flow.selectionExample;
 if(detail){
  const main=selectionExampleState(goal);
  if(!main||main.kind!=='main'||main.status==='idle'||state&&state.mainJobId!==main.jobId)return;
  if(main.status!=='succeeded')return {...target,mainJobId:main.jobId,
   status:['queued','running'].includes(main.status)?'waiting':'blocked'};
 }
 if(!sameSelectionExample(state,target))return {...target,kind,status:'idle'};
 // A paired illustration belongs to a specific product and task version.
 // Earlier unpaired illustrations retain their original historical label.
 if(state.kind){
  const subject=target.reviewId?goal.skillData?.copyBrief?.productName:
   goal.artifacts.find(a=>a.id===target.cardId)?.opportunity?.subject;
  if(state.subject&&subject&&state.subject!==subject)return;
  if(detail&&state.subject!==goal.flow.selectionExample.subject&&state.status!=='unavailable')return;
  if(['uncertain','mismatch'].includes(state.visualReview)&&state.status==='succeeded')return;
 }
 if(state.status==='succeeded'&&!goal.artifacts.some(a=>a.version===goal.version&&a.goalId===goal.id&&
   state.jobId&&a.imageJobId===state.jobId&&sameSelectionExample(a.selectionExample,target)&&
   (!state.kind||a.selectionExample.kind===kind&&a.outputKind===kind)&&!a.partial&&['draft','accepted'].includes(a.status)))return;
 return state;
}

export function automaticSelectionExample(goal){
 if(legacyOpenSelection(goal))return false;
 const {excluded}=requestParts(goal.text);
 return !/(?:生图|制图|配图|出图|图片|示例图|主图|详情页图|详情图|插图|图像|付费|扣费|调用.*模型)/.test(excluded)&&
  !/(?:只|仅|纯)(?:要|用|做|输出|交付|需要|给出|保留)?(?:文[字本]|文案|提示词)|(?:不|别|免|禁止)(?:要|用|再|自动|直接|需要|生成|提供|调用|制作|附带|画|给|加|配|出|生|带)*(?:图|示例图|主图|图片|生图模型)|不外发|离线|text[- ]only|no (?:images?|illustrations?)\b/i.test(goal.text)&&
  !goal.flow.nodes.some(n=>n.capability?.startsWith('image.'));
}

// Preserve old work for inspection. Do not pass an unscoped legacy
// illustration off as verified material in a newly exported report.
export function legacyOpenSelection(goal){
 const process=goal?.flow?.plan?.dispatch?.muyajuProcess;
 return process?.channelGuide==='muyaju'&&process.qualitative===true&&!process.category&&!process.scopeSource;
}

// With a broad brief and no image review, the illustration remains a draft
// in the workbench. It cannot stand in for the accepted customer result.
export function draftSelectionExample(goal,example){
 return !example?.reviewId&&goal?.flow?.plan?.dispatch?.muyajuProcess?.scopeSource==='employee'&&
  example?.status==='succeeded'&&example.visualReview!=='passed';
}
