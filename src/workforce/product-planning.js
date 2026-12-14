import {planningProduct,selectionDesign} from '../../public/selection-design.js';
import {createHash} from 'node:crypto';
import {analysisBlocked,analysisEvidence} from './selection-analysis.js';

const stages=[
  ['position','产品核心定位','选择一个核心卖点，说明人群、购买场景、购买顾虑及辅助卖点。'],
  ['main','主图策划方案','结合目标渠道与使用场景说明画幅比例、主图构图、信息层级、短标题或无字理由、素材和设计说明。渠道未知时说明假设、适用范围及上线前要核对的尺寸和文字规则。'],
  ['detail','详情页逐屏策划','逐屏写明消费者问题、标题、内容、证据、视觉素材和衔接。'],
  ['sku','SKU 表达方案','按实际SKU及规格设计名称、选项说明和选择指引。缺失规格明确待核。'],
  ['video','视频分镜方案','写明镜头、时长、画面、旁白、字幕和需要真实拍摄的素材。'],
  ['review','策划一致性复核','核对本次已委托产物的核心卖点、事实、SKU 和引用是否一致。列出消费者常见问题的答疑建议、依据与上线前待核事项。']
];
export const productPlanningDefinitions=stages.map(([key,name,description])=>({
  id:'planning.'+key,name,description,version:1,requiresModel:true,roleIds:['creative','merchandise'],
  inputs:['copyBrief','facts','scope','observations','supplyFeedback'],
  requires:['已确认的我方产品资料与本任务的策划简报'],aliases:[]
}));

export function planningRequirements(excluded='',requested='') {
  const targets={main:/主图/,detail:/详情/,sku:/SKU|规格表达/i,video:/视频|分镜/};
  const specific=requested.match(/(?:只|仅)(?:做|要|需|交付|输出|策划|制作)?([^。；]{0,60})/g)||[];
  const named=Object.values(targets).some(pattern=>pattern.test(requested));
  const limit=specific.find(s=>Object.values(targets).some(pattern=>pattern.test(s)))||
   (named&&!/产品策划|商品策划|全套|完整策划|全部/.test(requested)?requested:null);
  const requirements=[{id:'position',capability:'planning.position',title:'产品核心定位',dependsOn:[]}];
  for(const key of ['main','detail','sku','video']){
    const name=stages.find(row=>row[0]===key)[1];
    const excludedPart=targets[key].test(excluded)||limit&&!targets[key].test(limit);
    if(!excludedPart)requirements.push({id:key,capability:'planning.'+key,title:name,dependsOn:['planning.position']});
  }
  requirements.push({id:'planning_review',capability:'planning.review',title:'策划一致性复核',dependsOn:requirements.map(row=>row.capability)});
  requirements.push({id:'summary',capability:'result.compile',title:'策划交付汇总',dependsOn:['planning.review']});
  return requirements.map(row=>({...row,objective:row.title,acceptance:'交付'+row.title+'，引用本轮我方产品资料，列明待核事项。'}));
}

export function productPlanningTemplate() {
  const requirements=planningRequirements();
  const byCapability=new Map(requirements.map(row=>[row.capability,row.id]));
  return {id:'product-planning',name:'产品策划',description:'从已确认的产品资料确定核心定位，分别交付主图、详情页、SKU 和视频策划方案，逐份验收。',
    nodes:requirements.map(row=>({...row,dependsOn:row.dependsOn.map(cap=>byCapability.get(cap)),required:true}))};
}

const known=s=>typeof s==='string'&&s.trim().length>0&&!/^(?:待核实?|待确认|未知|暂无|竞品|参考资料|未提供|无)$/i.test(s.trim());
function ownProduct(input){
  const brief=input.copyBrief;
  if(brief?.confirmed===true&&known(brief.productName)&&known(brief.source)&&
    !/^(?:参考)?竞品|对标款|^同行/.test(brief.source.trim())&&Array.isArray(brief.facts)&&brief.facts.length&&brief.facts.every(known))
    return planningProduct(brief,input.scope?.sku);
  if(brief)return null;
  const facts=input.facts;
  if(facts?.confirmed===true&&known(facts.source)&&known(input.scope?.product)&&!/^(?:参考)?竞品|对标款|^同行/.test(facts.source.trim())){
    const lines=Object.entries(facts).filter(([k,v])=>!['source','confirmed'].includes(k)&&(known(v)||Number.isFinite(v))).map(([k,v])=>k+' '+v);
    if(lines.length)return {product:input.scope.product,sku:input.scope.sku,facts:lines,source:facts.source};
  }
  return null;
}

export async function runProductPlanning(id,input,{model,modelCall,check=()=>{}}={}){
  const spec=productPlanningDefinitions.find(row=>row.id===id);
  if(!spec)throw Error('策划能力不存在');
  const opportunity=(input.observations||[]).find(row=>row.opportunity);
  if(opportunity&&(input.copyBrief?.opportunityId!==opportunity.id||input.copyBrief?.confirmed!==true))
    return analysisBlocked('请先核对本轮选品交接单，再回填采购确认的我方商品、规格与来源，确认继续策划。');
  const product=ownProduct(input);
  if(!product)return analysisBlocked('产品策划需要已确认的我方产品资料。请在资料中补充产品名称、事实及来源。');
  const factsVersion=createHash('sha256').update(JSON.stringify([product,opportunity?.id])).digest('hex');
  const upstream=(input.observations||[]).filter(row=>row.planning?.factsVersion===factsVersion);
  const brief=upstream.find(row=>row.planning.kind==='planning.position');
  if(id!=='planning.position'&&!brief)return analysisBlocked('请先完成与当前产品事实版本一致的核心定位。');
  if(!model||!modelCall)return analysisBlocked('请连接总控执行模型以运行产品策划。');
  const insights=(input.observations||[]).filter(row=>row.skillId&&row.verifiedQuotes).map(row=>({name:row.title,body:row.body.slice(0,2400)}));
  // Cross the handoff with the verified research only. Do not send the
  // complete review export and its buyer data to every downstream branch.
  const evidence=insights.length?[]:analysisEvidence(input);
  const facts=product.facts.join('\n');
  const sources=[{id:'product-facts',title:product.product,text:facts,source:product.source},...evidence];
  check();
  const main=id==='planning.main';
  const designGuide=main?' 主图另给 design 对象供人工确认。选一种主版，注明 ratio（1:1、3:4、4:5、2:3、9:16、3:2、4:3、16:9）、use（feed、list、banner、scene 或 catalog 表示白底）、placement（top、side、bottom 或 center）、typeStyle（editorial、quiet、bold 或 festive）、noText 布尔值。字区可选 headline、subtitle、packLabel，各自仅取本节 factQuotes 对应的一整条已核事实，标题也可用产品名。不要使用成本、活动条件或待验证的性能。若图位禁字选 noText 为 true。':'';
  const response=await modelCall(model,[
    {role:'system',content:spec.description+' 使用我方产品事实。竞品内容仅作为参考，待核事项单独列出。从真实特点和消费者问题推导一个购买理由。围绕给定核心定位组织产物，保留明确的制作细节。交接建议和消费者原话不能证明我方性能。factQuotes 只能摘录 product.facts 中的原句。仅返回 JSON {sections:[{title,text,factQuotes:[逐字引用我方事实的片段]}],pending:[字符串],issues:[字符串]'+(main?',design:{}':'')+'}。每一节必须关联至少一条我方事实。不要生成图片或发送任何材料。'+designGuide},
    {role:'user',content:JSON.stringify({phase:id,goal:input.goal,product,brief:brief?.body,
      sources,insights,opportunity:opportunity?.opportunity,upstream:upstream.map(row=>({title:row.title,body:row.body})),feedback:input.revisionFeedback||[]})}
  ],[],{maxOutputTokens:3200});
  check();
  let result;
  try{
    if(response.message?.tool_calls?.length)throw Error();
    result=JSON.parse(response.message.content.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));
  }catch{return analysisBlocked('策划返回格式不完整，请重试该产物。');}
  const sections=Array.isArray(result?.sections)?result.sections:[];
  if(!sections.length||sections.length>20||sections.some(row=>!row||typeof row.title!=='string'||!row.title.trim()||typeof row.text!=='string'||!row.text.trim()||
    !Array.isArray(row.factQuotes)||!row.factQuotes.length||row.factQuotes.some(quote=>typeof quote!=='string'||quote.trim().length<2||!product.facts.some(fact=>fact.includes(quote))))){
    return analysisBlocked('策划内容缺少可匹配的我方事实，请核对资料后重做。');
  }
  if(result.pending!==undefined&&!Array.isArray(result.pending)||result.issues!==undefined&&!Array.isArray(result.issues))return analysisBlocked('策划待核事项格式不完整，请重试该产物。');
  const pending=(result.pending||[]).filter(x=>typeof x==='string').slice(0,12);
  const issues=(result.issues||[]).filter(x=>typeof x==='string').slice(0,12);
  const body=sections.map(row=>row.title+'\n'+row.text+'\n产品依据 '+row.factQuotes.join('、')).join('\n\n')+
    (pending.length?'\n\n待核事项\n'+pending.join('\n'):'')+(issues.length?'\n\n复核问题\n'+issues.join('\n'):'');
  return {status:issues.length&&id==='planning.review'?'needs_input':'succeeded',summary:issues.length&&id==='planning.review'?'策划复核有待修正项，请核对本轮方案。':spec.name+'已生成',
    missing:issues,artifacts:[{title:spec.name,body,evidence:product.source,
      evidenceItems:sections.map(section=>({conclusion:section.title+' · '+section.text,limitations:pending,
        sources:section.factQuotes.map(quote=>({title:product.product,source:product.source,location:product.source,quote}))})),
      planning:{kind:id,factsVersion,briefId:brief?.id||null,...(main?{design:selectionDesign(result.design,sections,product)}:{})},partial:id==='planning.review'&&!!issues.length}],metrics:{pending,issues}};
}
