import {selectionOwnerId} from './employee-categories.js';
import {requestParts} from './goal-language.js';
import {availableSelectionFile} from './selection-design.js';
import {reviewedSelectionPlan} from './selection-brief.js';

// The proposal and the reviewed product plan have different visual briefs.
// Bind an illustration to immutable output IDs, never to the task title.
export function selectionExampleTarget(goal,chain=goal?.flow?.evidenceChain){
 const flow=goal?.flow,dispatch=flow?.plan?.dispatch,policy=dispatch?.muyajuProcess;
 if(!policy||goal.mode!=='flow'||goal.initiative||goal.paused||flow.refreshNodes?.length||
    !['review','completed'].includes(goal.stage)||!Array.isArray(flow.nodes)||
    (policy.channelGuide!=='muyaju'&&dispatch.employeeId!==selectionOwnerId&&dispatch.considered?.consultedId!==selectionOwnerId)||
    chain?.version!==goal.version||!Array.isArray(chain.items))return;
 const card=availableSelectionFile(goal,'analysis.opportunity');
 if(!card?.opportunity?.concept?.content||!['advance','verify','hold'].includes(card.opportunity.decision))return;
 const items=new Map(chain.items.map(item=>[item.id,item]));
 if(!items.get(card.id+'-1')?.sources?.some(s=>s.quote&&s.title))return;
 const target={cardId:card.id,briefId:null,reviewId:null};
 if(!dispatch.planning)return target;
 if(!reviewedSelectionPlan(goal,card,items))return;
 return {...target,briefId:availableSelectionFile(goal,'planning.position').id,reviewId:availableSelectionFile(goal,'planning.review').id};
}

export function sameSelectionExample(a,b){
 return !!a&&!!b&&a.cardId===b.cardId&&a.briefId===b.briefId&&a.reviewId===b.reviewId;
}

export function selectionExampleState(goal){
 const target=selectionExampleTarget(goal);
 if(!target)return;
 const state=goal.flow.selectionExample;
 if(!sameSelectionExample(state,target))return {...target,status:'idle'};
 if(state.status==='succeeded'&&!goal.artifacts.some(a=>a.version===goal.version&&a.goalId===goal.id&&
   a.imageJobId===state.jobId&&sameSelectionExample(a.selectionExample,target)&&!a.partial&&['draft','accepted'].includes(a.status)))return;
 return state;
}

export function automaticSelectionExample(goal){
 const {excluded}=requestParts(goal.text);
 return !/(?:生图|制图|配图|出图|图片|示例图|主图|插图|图像|付费|扣费|调用.*模型)/.test(excluded)&&
  !/(?:只|仅|纯)(?:要|用|做|输出|交付|需要|给出|保留)?(?:文[字本]|文案|提示词)|(?:不|别|免|禁止)(?:要|用|再|自动|直接|需要|生成|提供|调用|制作|附带|画|给|加|配|出|生|带)*(?:图|示例图|主图|图片|生图模型)|不外发|离线|text[- ]only|no (?:images?|illustrations?)\b/i.test(goal.text)&&
  !goal.flow.nodes.some(n=>n.capability?.startsWith('image.'));
}
