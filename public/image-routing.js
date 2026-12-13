import {requestParts} from './goal-language.js';

// Role selection is shared by the preview and the server. The server binds the
// role to an enabled workspace connection. No generated prompt can select a host.
export const imageRoles={
 delivery:{model:'gpt-image-2.6-sunburst',label:'商品主图、详情页与精修'},
 creative:{model:'gpt-image-2.6-flare',label:'试构图与多版创意'}
};
export function imageRole(model){
 return Object.keys(imageRoles).find(role=>imageRoles[role].model===model);
}
function scopedBrief(text,kind){
 const {requested}=requestParts(text);
 const parts=requested.split(/，|(?:同时|并且|另外|以及|并)(?=(?:商品)?(?:主图|详情))/);
 // A request for a draft hero and a finished detail image has two briefs.
 if(kind&&parts.some(s=>/主图/.test(s))&&parts.some(s=>/详情/.test(s))){
  return parts.filter(s=>kind==='main'?(!/详情/.test(s)||/主图/.test(s)):(!/主图/.test(s)||/详情/.test(s))).join('，');
 }
 return requested;
}
const finalWork=/精(?:细|准)?(?:修|改|调整)|定稿|最终版|正式(?:版|交付|出图|主图|详情)|成品图|可直接上架|只改|仅改|逐像素|局部(?:修改|调整)/;
const composition=/试(?:试|一试)?(?:下|一下|几个|几种)?构图|构图(?:草稿|草图|测试|探索|方案|小样)|创意(?:草稿|发散|探索|测试|初稿|小样)|(?:快速|先|试着)(?:出|做|生成|画|试)?(?:一张|一版)?(?:草图|草稿|概念图|预览图|样稿)/;
const multiple=/(?:多|几|[两二三四五六七八九十2-9]|[1-9]\d+)(?:个|种|套|版|张)/;
function variants(clause){
 if(/A\s*\/\s*B\s*(?:构图|创意|测图)/i.test(clause))return true;
 if(!multiple.test(clause))return false;
 return /构图|创意|草图|风格|版(?:主图|海报|配图)/.test(clause)
  && !/创意(?:文案|标题|脚本|方案)/.test(clause);
}
// The planner may explain an ambiguous brief, but cannot name a model,
// add an image, turn an excluded request into an order or authorize a retry.
export function checkedImageUses(plan,items){
 const uses={};
 if(!Array.isArray(items))return uses;
 for(const item of items.slice(0,6)){
  const {kind,use,quote}=item||{};
  if(!['main','detail'].includes(kind)||!['composition','variants'].includes(use)||uses[kind])continue;
  if(!plan.nodes.some(n=>n.capability==='image.'+kind))continue;
  if(typeof quote!=='string'||quote.length<3||quote.length>80||!scopedBrief(plan.contract.brief,kind).includes(quote))continue;
  if(!/初步|先看|先试|比一比|备选|打样|草稿|小样|摆法|摆位|版式|不同方向|不同风格/.test(quote))continue;
  if(use==='variants'&&!multiple.test(quote)&&!/不同|几版|多版|多套|多个/.test(quote))continue;
  uses[kind]={use,quote};
 }
 return uses;
}
export function imageIntent({text,kind,mode,edits=[],plan}={}){
 const latest=scopedBrief(edits.at(-1)||text,kind);
 if(finalWork.test(latest))return {role:'delivery',reason:'要求定稿或精细修改'};
 if(latest.split('，').some(variants))return {role:'creative',reason:'多版创意合成一张对比稿',variants:true};
 const hint=plan?.imageUses?.[kind];
 if(!edits.length&&hint&&latest.includes(hint.quote)){
  const compare=hint.use==='variants';
  return {role:'creative',reason:'根据“'+hint.quote+'”'+(compare?'合成一张创意对比稿':'试构图'),variants:compare};
 }
 if(composition.test(latest))return {role:'creative',reason:'快速试构图'};
 if(mode==='reference'||edits.at(-1))return {role:'delivery',reason:'基于参考图或修改意见保持商品细节'};
 return {role:'delivery',reason:kind==='detail'||/详情/.test(latest)?'制作商品详情页':'制作商品主图或正式图片'};
}
export function imagePlan(view,request){
 const intent=imageIntent(request);
 const target=view?.routes?.[intent.role]||view?.config||{};
 return {...target,...intent};
}
