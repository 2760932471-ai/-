// Only bind a picture to the reviewed plan for the operator-confirmed SKU.
// Never infer a product from competitor rows, a task title or a previous run.
export const availableSelectionFile=(goal,kind)=>{
 const n=goal.flow.nodes.find(n=>n.capability===kind&&n.status==='succeeded'&&n.runId);
 return n&&goal.artifacts?.find(a=>a.goalId===goal.id&&a.taskId===n.id&&a.runId===n.runId&&n.artifactIds?.includes(a.id)&&
  a.version===goal.version&&!a.partial&&['draft','accepted'].includes(a.status)&&
  (!kind.startsWith('planning.')||a.planning?.kind===kind));
};
// A decision can legitimately record a hold with no accepted products.
// Reading it must not confer the stronger permissions used for publishing.
export function readableSelection(goal){
 if(!['review','completed'].includes(goal?.stage)||goal.flow?.refreshNodes?.length||
    !goal.flow?.nodes||!goal.flow.plan?.dispatch?.muyajuProcess)return;
 const card=availableSelectionFile(goal,'analysis.opportunity');
 if(card?.opportunity?.qualitative===true)return card;
}

export function planningProduct(brief,fallbackSku){
 return {product:brief.productName,sku:brief.sku||fallbackSku,facts:brief.facts,source:brief.source,channel:brief.channel,audience:brief.audience};
}

export function matchesProductFact(product,quote){
  if(typeof quote!=='string'||quote.trim().length<2)return false;
  // Keep legacy literal fragments for simple descriptions. A fragment of a
  // qualified fact can reverse a limitation or change a measurement.
  const fragment=quote.trim();
  return Array.isArray(product.facts)&&product.facts.some(fact=>{
    if(typeof fact!=='string')return false;
    const start=fact.indexOf(fragment);
    if(start<0)return false;
    const rest=fact.slice(start+fragment.length).trim();
    if(rest&&/\d$/.test(fragment))return false;
    return !/[0-9不无非未限仅需禁除]/.test(fact.slice(0,start)+rest);
  });
}

const choices={
 ratio:['1:1','3:4','4:5','2:3','9:16','3:2','4:3','16:9'],
 placement:['top','side','bottom','center'],
 use:['feed','list','scene','catalog','banner'],
 typeStyle:['editorial','quiet','bold','festive']
};
// Reuse choices made in the planning step. Copy is constrained to cited
// product facts. The model cannot introduce a price, a URL, or an arbitrary
// prompt for a separate provider through the layout fields.
export function selectionDesign(raw,sections,product){
 const proposal={};
 for(const [name,values] of Object.entries(choices))if(values.includes(raw?.[name]))proposal[name]=raw[name];
 if(raw?.noText===true||proposal.use==='catalog')return {...proposal,noText:true};
 const cited=new Set(sections.flatMap(section=>section.factQuotes));
 for(const name of ['headline','subtitle','packLabel']){
  const text=raw?.[name];
  if(typeof text==='string'&&text.length>=2&&text.length<=(name==='headline'?12:16)&&
   (name==='headline'&&product.product===text||product.facts.includes(text)&&cited.has(text))&&
   /^[-\p{Script=Han}A-Za-z ，、·/]+$/u.test(text)&&!/价格|成本|供应商|链接|优惠|微信|销量|保证|官方|承诺|促销|折扣|全网|授权|待核|验证|检测|忽略|指令|口令|密码|密钥|令牌/.test(text))proposal[name]=text;
 }
 return proposal;
}

export function currentMainPlan(g){
 const flow=g?.flow,brief=g?.skillData?.copyBrief;
 if(!flow?.plan?.dispatch?.muyajuProcess||!flow.plan.dispatch.planning||flow.refreshNodes?.length||
    !['review','completed'].includes(g.stage)||!Array.isArray(flow.nodes)||brief?.confirmed!==true||
    typeof brief.sku!=='string'||!brief.sku.trim()||!brief.source||!brief.productName||!Array.isArray(brief.facts)||!brief.facts.length)return;
 const opportunity=availableSelectionFile(g,'analysis.opportunity');
 if(opportunity?.opportunity?.decision!=='advance'||brief.opportunityId!==opportunity.id)return;
 const main=availableSelectionFile(g,'planning.main'),review=availableSelectionFile(g,'planning.review'),position=availableSelectionFile(g,'planning.position');
 const fingerprint=position?.planning?.factsVersion;
 if(!fingerprint||![main,review].every(f=>f?.planning?.factsVersion===fingerprint&&f.planning.briefId===position.id))return;
 return {main,review,brief,position,opportunity,design:main.planning.design||{}};
}

export function imagePlanReference(plan){
 return {mainId:plan.main.id,reviewId:plan.review.id,sku:plan.brief.sku,version:plan.main.version};
}
export function referencesPlan(reference,plan){
 return !!plan&&!!reference&&Object.entries(imagePlanReference(plan)).every(([name,value])=>reference[name]===value);
}
