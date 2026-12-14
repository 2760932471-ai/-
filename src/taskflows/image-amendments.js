import {randomUUID} from 'node:crypto';
import {goalSelection} from '../../public/sourcing.js';
import {supersedeArtifact} from '../artifact-reviews.js';
import {attachAcceptanceChecks} from './acceptance.js';
import {buildGoalContract} from './contract.js';
import {invalidateBranches} from './deliveries.js';
import {reconcileFlow} from './planner.js';
import {discussesImageDesign as imageDiscussion,requestedProductOrdinals} from './product-images.js';

export {imageDiscussion};

const main=node=>node.capability==='image.main';
const key=target=>target.productOrdinal||0;
const imageWord=/主图|商品图|做图|出图|制图|画图/;
const cancellation=/取消|(?:先|暂时)?(?:别|不再|不用|无需|不要|不必|停止|暂停|不)(?:再|继续)?(?:给.{0,8})?(?:生成|制作|做|画|出|改|重做|重画|制图)|(?:主图|制图).{0,5}(?:先别做|先停|取消|不做|不用了|不要了)/;
const style=/背景|构图|色调|底色|字[体号]|排版|颜色|角标|留白|画面|改亮|调亮|放大|缩小|画幅|比例|横版|竖版|方图|标题|加字|文字|无字|\d+\s*[:：]\s*\d+/;
const leaveImageUnchanged=/(?:别|不必|不用|不要|不再|先不)(?:再|重新)?(?:改|重做|重画|修改|取消)/;
const modifying=/改|重做|重新|重画|换|调整|调亮|放大|缩小|替换|去掉|移除|加上|写上|添加/;
const imageTextOnly=/(?:起草|写|准备|整理|需要|给出|给我).{0,20}(?:主图|商品图)(?:设计|制作)?(?:文案|标题|简报|说明|提示词|描述|思路)|(?:主图|商品图)(?:设计|制作)?(?:简报|需求说明|提示词|文案草稿)/;
const creating=/(?:做|画|制作|生成|出|新增|增加|追加|补|再来|加|要|给|各一张|每款一张)[^。！？]{0,22}(?:主图|商品图)|(?:主图|商品图)[^。！？]{0,10}(?:各一张|各做|做一张|出一张)/;

export function imageDesignAdvice(goal,text){
 if(!/构图|颜色|色调|背景|设计|效果|风格|暖色|冷色/.test(text))return null;
 const selected=goalSelection(goal).winner?.title||goal.scope?.product;
 const subject=selected?'「'+selected+'」':'商品';
 return /暖色|冷色|色调|背景/.test(text)?
  '可以让'+subject+'保持原本的颜色，只调整背景。暖色更容易突出使用氛围，浅灰或白底更方便看清轮廓；建议先比较主体与背景的明暗反差。':
  '如果重点是看清'+subject+'的外观，建议用浅色背景、单一主体和适度留白。需要表现使用场景时，可加一件尺度明确的参照物，避免遮挡商品。';
}

function choiceReply(text){
 return /^(?:(?:那就|选|用|要|只改|修改|改|做|制作|请用|就用)\s*)?(?:第?[一二两三四五六七八九十\d]+(?:款|个|张)|两款都(?:要|做|改)?)[吧。！\s]*$/.test(text.trim());
}

export function imageAmendmentRequest(g,text){
 if(imageDiscussion(text))return null;
 if(g.flow.imageChoice&&/^(?:算了|取消|先不做了|暂时不做)[。！\s]*$/.test(text))return [{type:'dismiss'}];
 if(g.flow.imageChoice&&choiceReply(text)){
  const choice=g.flow.imageChoice;
  const ordinals=text.includes('都')?choice.options:requestedProductOrdinals(text.replace('张','款'));
  if(!ordinals.length||ordinals.some(n=>!choice.options.includes(n)))return [{type:'repeatChoice'}];
  return choice.changes.map((change,i)=>i===choice.index?{...change,oneOf:false,ordinals}:change);
 }
 const hasMain=g.flow.nodes.some(main)||g.mainImageRevision?.length;
 const parts=text.split(/[，,；;。\n]/).map(v=>v.trim()).filter(Boolean);
 const changes=[];
 let contextOrdinals=[];
 for(const clause of parts){
  if(clause.includes('详情')&&!clause.includes('主图')||leaveImageUnchanged.test(clause)||imageTextOnly.test(clause))continue;
  // A cancelled target is deliberately in the negative clause; retain its ordinal.
  const cancelledRefs=cancellation.test(clause)&&clause.match(/第\s*[一二两三四五六七八九十\d]+\s*(?:款|个|张|种)/g);
  const ordinals=requestedProductOrdinals(cancelledRefs?cancelledRefs.join('和').replaceAll('张','款'):clause);
  if(ordinals.length&&/重(?:新)?(?:算|测算|计算)|重新核算/.test(clause)&&/利润|收益|毛利/.test(clause)){
   changes.push({type:'profit',text:clause,ordinals});contextOrdinals=[];continue;
  }
  const named=imageWord.test(clause);
  const contextual=hasMain&&(ordinals.length>0||contextOrdinals.length>0||changes.at(-1)?.type==='edit')&&style.test(clause);
  const type=(named||hasMain&&ordinals.length&&/(?:取消|不做|别做|先停)(?:了|吧)?$/.test(clause))&&cancellation.test(clause)?'cancel':
   (named||contextual)&&(modifying.test(clause)||contextual&&/^(?:不要文字|无字|主标题|标题|副标题|加字|加一句|配一句)/.test(clause))&&(!/换(?:一款|个商品)|重新选品/.test(clause))?'edit':
   named&&creating.test(clause)&&!/简报|提示词|方案|建议|脚本|描述|文案草稿/.test(clause)?'add':null;
  if(type)changes.push({type,text:clause,ordinals:ordinals.length?ordinals:contextOrdinals,
   oneOf:/第.{1,6}款(?:或|还是)(?:者)?第.{1,6}款/.test(clause),each:/每(?:一)?款|各(?:自)?[做画出制一1]|两款都/.test(clause)});
  contextOrdinals=contextual&&!ordinals.length?contextOrdinals:ordinals;
 }
 return changes.length?changes:null;
}

function targetOf(node){
 return {...(node.productOrdinal?{productOrdinal:node.productOrdinal}:{}),
  ...(node.productSku||node.preparation?.candidate?.sku?{productSku:node.productSku||node.preparation.candidate.sku}:{})};
}

function targetsOf(goal){
 const live=goal.flow.nodes.filter(main);
 const initial=goal.mainImageRevision??(goal.flow.plan?live:buildGoalContract(goal).requirements.filter(main));
 return initial.map(item=>targetOf({...live.find(node=>key(node)===key(item)),...item}));
}

// Apply the user's scope to the latest state inside the workspace transaction.
// Compiler input, runtime nodes and durable request history are changed together.
export function amendMainImages(goal,changes,messageId){
 if(changes[0].type==='dismiss'){delete goal.flow.imageChoice;return '已取消刚才待选择的修改。';}
 if(changes[0].type==='repeatChoice')return '请从当前候选中选择：'+goal.flow.imageChoice.options.map(n=>'第'+n+'款').join('、')+'。';
 const targets=targetsOf(goal),initial=JSON.stringify(targets);
 const {rows,winner}=goalSelection(goal);
 const edits={...goal.flow.mainImageAdjustment?.edits};
 const profits=[...(goal.productProfitRevision||[])];
 const recompute=new Set(goal.flow.mainImageAdjustment?.profitOrdinals);
 let hasEdit=false;
 for(const change of changes){
  if(change.type==='profit'){
   for(const ordinal of change.ordinals){
    const productSku=rows[ordinal-1]?.sku;
    const target=profits.find(t=>key(t)===ordinal);
    if(!target)profits.push({productOrdinal:ordinal,...(productSku?{productSku}:{})});
    recompute.add(ordinal);
   }
   continue;
  }
  let ordinals=change.ordinals;
  if(!ordinals.length&&change.type==='cancel')ordinals=targets.map(key);
  if(!ordinals.length&&change.each)ordinals=rows.length?rows.map((_,i)=>i+1):targets.map(key);
  if(!ordinals.length&&change.type!=='add'&&targets.length===1)ordinals=[key(targets[0])];
  if(change.oneOf||!ordinals.length&&(targets.length>1||change.each||!targets.length&&rows.length>1&&!winner)){
   const options=change.oneOf?requestedProductOrdinals(change.text.replace(/或(?:者)?|还是/g,'和')):targets.length>1?targets.map((t,i)=>key(t)||rows.findIndex(r=>r.sku===t.productSku)+1||i+1):rows.map((_,i)=>i+1);
   if(!options.length)return '还没有可逐款绑定的商品，请提供商品或先完成选品。';
   goal.flow.imageChoice={changes,index:changes.indexOf(change),options};
   return '这次主图用哪一款？请回复'+options.map(n=>'第'+n+'款').join('、')+'。';
  }
  if(!ordinals.length)ordinals=[targets.length===1?key(targets[0]):0];
  for(const ordinal of ordinals){
   const sku=(ordinal?rows[ordinal-1]:winner)?.sku;
   const found=targets.find(item=>key(item)===ordinal)||sku&&targets.find(item=>item.productSku===sku);
   if(change.type==='cancel'){
    if(found){targets.splice(targets.indexOf(found),1);delete edits[key(found)];}
    continue;
   }
   const target=found||{...(ordinal?{productOrdinal:ordinal}:{}),...(sku?{productSku:sku}:{})};
   if(!found)targets.push(target);
   else if(ordinal&&!target.productOrdinal)target.productOrdinal=ordinal;
   if(change.type==='edit'||!found&&style.test(change.text)){
    edits[key(target)]=[...(edits[key(target)]||[]),change.text].slice(-5);
    hasEdit=true;
   }
  }
 }
 delete goal.flow.imageChoice;
 if(initial===JSON.stringify(targets)&&!hasEdit&&!recompute.size)return changes.every(change=>change.type==='cancel')?'当前委托中没有对应的主图制作步骤。':'这项主图已在交付清单中。';
 if(changes.some(c=>c.type!=='profit'))goal.mainImageRevision=targets;
 if(recompute.size)goal.productProfitRevision=profits;
 goal.flow.mainImageAdjustment={edits,messageId,profitOrdinals:[...recompute]};
 return null;
}

export function applyMainImageAmendment(goal,data,{policy,assign,sync}){
 const flow=goal.flow,adjustment=flow.mainImageAdjustment;
 if(!adjustment||!flow.plan)return false;
 const prior=flow.plan,old=flow.nodes;
 const targets=targetsOf(goal);
 const binding=node=>targets.find(target=>key(target)===key(node))||
  targets.find(target=>target.productSku&&target.productSku===targetOf(node).productSku);
 const removed=old.filter(node=>main(node)&&!binding(node));
 const removedIds=new Set(removed.map(node=>node.id));
 const contract=buildGoalContract(goal,{modelQuestions:prior.contract?.decision?.questions,
  researchRequested:prior.planner==='model'&&old.some(n=>n.capability==='research.compare'),
  reviewRequested:prior.planner==='model'&&old.some(n=>n.capability==='delivery.review')});
 const proposal={...prior,nodes:prior.nodes.filter(n=>!removedIds.has(n.id)).map(n=>{
  const target=main(n)&&binding(old.find(node=>node.id===n.id)||n);
  const deliverable=target?.productOrdinal?{...target,deliverableKey:'image.main:product:'+target.productOrdinal}:{};
  return {...n,...deliverable,dependsOn:n.dependsOn.filter(id=>!removedIds.has(id))};
 })};
 const updated=reconcileFlow(contract,proposal,policy);
 for(const node of old)if(!updated.nodes.some(spec=>spec.id===node.id))removedIds.add(node.id);
 const previous=new Map(old.map(n=>[n.id,n]));
 const roots=new Set(removedIds);
 for(const node of updated.nodes){
  const before=previous.get(node.id);
  if(!before||main(node)&&adjustment.edits[key(node)]||node.capability==='sourcing.product_profit'&&adjustment.profitOrdinals?.includes(node.productOrdinal)||
   before.dependsOn.length!==node.dependsOn.length||node.dependsOn.some(id=>!before.dependsOn.includes(id)))roots.add(node.id);
 }
 roots.add(updated.nodes.find(n=>n.capability==='result.compile').id);
 // The old graph is still authoritative until any already submitted calls settle.
 const impacted=new Set(roots);
 for(let size=-1;size!==impacted.size;){
  size=impacted.size;
  for(const node of old)if(node.dependsOn.some(id=>impacted.has(id)))impacted.add(node.id);
 }
 for(const node of old.filter(n=>impacted.has(n.id))){
  node.imageChangePending=true;
  const job=node.imageJobId&&data.imageJobs?.find(j=>j.id===node.imageJobId);
  if(job?.status==='queued'){
   Object.assign(job,{status:'failed',error:'主图要求已更新，原排队请求已撤销。',finishedAt:new Date().toISOString()});
  }
 }
 if(old.some(n=>n.imageChangePending&&['running','waiting_external'].includes(n.status)))return false;
 for(const node of old.filter(n=>removedIds.has(n.id))){
  for(const id of node.artifactIds||[]){
   const file=goal.artifacts.find(a=>a.id===id);
   if(file&&file.status!=='superseded')supersedeArtifact(goal,file,'用户已取消这项交付');
  }
  if(main(node)&&node.imageJobId&&node.imageUnconfirmed){
   (flow.withdrawnImageReceipts??=[]).push({...targetOf(node),imageJobId:node.imageJobId,error:node.error});
  }
 }
 flow.nodes=updated.nodes.map(spec=>{
  const before=previous.get(spec.id);
  const node=before?{...before,...spec}:{...spec,status:'pending',attempts:0,artifactIds:[],assignment:assign(spec),
   ...(main(spec)?{imageRetryId:randomUUID()}:{})};
  delete node.imageChangePending;
  if(main(node)){
   const target=targets.find(t=>key(t)===key(node));
   if(target?.productSku)node.productSku=target.productSku;
   const receipts=flow.withdrawnImageReceipts||[];
   const index=receipts.findIndex(r=>node.productSku&&r.productSku?r.productSku===node.productSku:key(r)===key(node));
   if(!before&&index>=0){
    const [receipt]=receipts.splice(index,1);
    Object.assign(node,{imageUnconfirmed:true,imageJobId:receipt.imageJobId,status:'failed',
     error:receipt.error||'上次出图结果尚未确认，请先核对费用后决定是否重试。'});
   }
   if(adjustment.edits[key(node)])node.imageEdits=[...(node.imageEdits||[]),...adjustment.edits[key(node)]].slice(-5);
  }
  return node;
 });
 flow.plan=attachAcceptanceChecks({...prior,...updated,contract},prior,contract);
 invalidateBranches(goal,[...roots],randomUUID);
 flow.version=(flow.version||goal.version)+1;
 (flow.planChanges??=[]).push({version:flow.version,messageId:adjustment.messageId,mainImages:structuredClone(targets)});
 delete flow.mainImageAdjustment;
 delete goal.deliveryReview;
 sync(goal);
 return true;
}
