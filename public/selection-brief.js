import {availableSelectionFile,matchesProductFact} from './selection-design.js';

// Keep the handoff distinct from the product facts needed to approve copy.
// Both the task artifact and the portable report use this section order.
const lines=items=>Array.isArray(items)?items.filter(t=>typeof t==='string'&&t.trim()):[];
const row=(label,...parts)=>({label,lines:lines(parts.flat())});
const outputs=[
 ['detail','详情页逐屏'],['main','主图'],['sku','SKU 选择'],['video','视频分镜'],['faq','消费者答疑']
];
export function selectionBriefSections(opportunity,reviewed){
 const {handoff,concept}=opportunity;
 const sections=[];
 if(handoff)sections.push({
  id:'handoff',title:'选品与采购交接单',
  note:opportunity.decision==='hold'?'暂缓推进。以下只记录待验证方向与重启条件。':'供产品部与采购核对可行性，未下单或对外发送。',
  rows:[row('产品方向',handoff.direction,handoff.route),row('参考竞品',handoff.references),row('机会依据',handoff.evidence),
   row('产品要求',handoff.requirements),row('供给待核实项',handoff.supplyChecks)]
 });
 const strategy=reviewed?.strategy||concept;
 if(!strategy)return sections;
 const content=outputs.map(([key,label])=>row(label,reviewed?reviewed.content[key]:concept.content?.[key])).filter(r=>r.lines.length);
 const pending=lines((reviewed||concept).pending);
 sections.push({
  id:'plan',title:reviewed?'产品与内容策划方案':'内容策划提案 · 待实物核验',
  note:reviewed?'基于本轮确认的我方产品资料。上线前仍需复核适用条件和待核事项。':
   '仅作内部假设。取得我方实物、规格与来源后再定稿。竞品特点和预期效果均不能直接用于宣传。',
  rows:[row('整理输入',strategy.inputs),row('分析消费者与竞品','消费者　'+(strategy.consumer||'购买条件与顾虑待核实'),'竞品　'+(strategy.competition||'同场景替代品待核实')),
   row('确定核心定位',strategy.position),row('将特点转成价值',strategy.value||'使用收益与适用边界待核实'),
   row('形成内容方案',!content.length?['本轮仅核对定位，待确定具体制作项目。']:content.flatMap(r=>r.lines.map((text,i)=>r.label+(r.lines.length>1?' '+(i+1):'')+'　'+text))),
   row('待核实清单',pending.length?pending:['发布前核对实物与页面表达是否一致。'])]
 });
 return sections;
}
export function selectionBriefText(opportunity,reviewed){
 return selectionBriefSections(opportunity,reviewed).map(section=>[
  '## '+section.title,section.note,...section.rows.map(r=>'### '+r.label+'\n'+r.lines.map(t=>'• '+t).join('\n'))
 ].join('\n\n')).join('\n\n');
}

// Use only the reviewed branches from this handoff. A main image, a SKU
// layout or a video may have been deliberately left out of the commission.
export function reviewedSelectionPlan(goal,card,items){
 const flow=goal.flow,brief=goal.skillData?.copyBrief;
 if(!flow?.plan?.dispatch?.planning||!flow.plan.dispatch.muyajuProcess||flow.refreshNodes?.length||
    brief?.confirmed!==true||!brief.source||!brief.productName||!brief.facts?.length||brief.opportunityId!==card?.id)return;
 const nodes=flow.nodes.filter(n=>n.capability?.startsWith('planning.'));
 const position=availableSelectionFile(goal,'planning.position');
 const version=position?.planning?.factsVersion,strategy=position?.planning?.strategy;
 if(!version||!strategy?.position||!nodes.some(n=>n.capability==='planning.review'))return;
 const content={},pending=new Set(),ids=new Set();
 for(const node of nodes){
  const file=availableSelectionFile(goal,node.capability),plan=file?.planning;
  if(!plan?.sections?.length||file.taskId!==node.id||plan.opportunityId!==card.id||plan.factsVersion!==version||
     (file.id!==position.id&&plan.briefId!==position.id))return;
  const key=node.capability.split('.')[1];
  if(!['position','main','detail','sku','video','review'].includes(key))return;
  for(const [i,section] of plan.sections.entries()){
   const id=file.id+'-'+(i+1),item=items.get(id);
   if(!item?.sources?.length||!item.conclusion||!section.factQuotes?.length||
      !section.factQuotes.every(q=>matchesProductFact(brief,q)))return;
   ids.add(id);
   if(key==='position'||(key==='review'&&section.role!=='answer'))continue;
   const field=key==='review'?'faq':key;
   (content[field]??=[]).push(item.conclusion);
  }
  for(const task of lines(plan.pending))pending.add(task);
 }
 return {strategy,content,pending:[...pending],ids};
}
