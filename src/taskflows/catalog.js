import {selectionOwnerId,selectionOwnerName} from '../../public/employee-categories.js';
import {muyajuDuties} from '../workforce/muyaju-process.js';
import {opportunityDefinition} from '../workforce/selection-opportunity.js';
import {selectionAnalyses} from '../workforce/selection-analysis.js';
import {skillDefinitions} from '../workforce/skills.js';
import {productPlanningTemplate} from '../workforce/product-planning.js';
import {employeeProfileFit,skillRequestPatterns} from '../../public/goal-language.js';

export const flowCapabilities=[
 {...opportunityDefinition,executor:'skill',outputs:['artifacts','metrics'],acceptance:'交付逐项带来源的选品判断与采购待核项。'},
 {id:'method.guide',name:'查找技能与整理操作指南',description:'核对技能库和公开技能原文，按主题交付方法与来源。',executor:'method',roleIds:['research'],inputs:['goal'],outputs:['method.guide']},
 {id:'cdp.preview',name:'CDP 人群预览',description:'在已授权的 CDP 页面预览人群，核对实际生效的条件、人数及数据更新时间。',executor:'browser',roleIds:['analysis'],inputs:['goal'],outputs:['CDP 人群预览报告']},
 {id:'audience.prepare',name:'准备客群筛选与营销材料',description:'按任务目标编写客户标签筛选口径，按需求拟定邀约草稿。',executor:'audience',roleIds:['analysis'],inputs:['goal'],outputs:['audience.criteria']},
 {id:'audience.sms_draft',name:'撰写短信草稿',description:'依照已确认的商品信息和岗位要求编写可逐份验收的短信文案。',executor:'audience',roleIds:['creative'],inputs:['audience.criteria'],outputs:['audience.sms']},
 {id:'audience.select',name:'筛选 CRM 客群',description:'在本地核对提供的脱敏报表和目标标签，列明匹配客户与可触达人数。',executor:'audience',roleIds:['analysis'],inputs:['crmAudience','audience.criteria'],outputs:['audience.list']},
 {id:'audience.contact',name:'核对营销触达条件',description:'检查本次客群和可用发送方式，记录实际触达状态。',executor:'audience',roleIds:['coordination'],inputs:['audience.list'],outputs:['audience.deliveryStatus']},
 {id:'sourcing.1688',name:'1688 商品筛选',description:'按场景和采购条件比较可核对的报价，保存商品编号、来源及选款依据。',
  executor:'sourcing',roleIds:['selection'],inputs:['goal'],outputs:['sourcing.quotes','selected.sku']},
 {id:'sourcing.profit',name:'比较候选商品收益',description:'核对各款的计价单位、售价与费用。交付利润比较及影响结论的条件。',
  executor:'profit',roleIds:['profit','selection'],inputs:['sourcing.quotes','selected.sku'],outputs:['sourcing.profitComparison']},
 {id:'sourcing.product_profit',name:'重算指定商品利润',description:'对指定候选的报价、售价和费用重新测算并保留来源。',
  executor:'profit',roleIds:['profit','selection'],inputs:['sourcing.quotes','commerce'],outputs:['sourcing.productProfit']},
 {id:'evidence.collect',name:'检索知识与外部线索',description:'自动检索目标知识库，并在搜索服务可用时查询网页。保留来源，不把网页摘要当成已核验事实。',
  executor:'evidence',roleIds:['research'],inputs:['goal'],outputs:['evidence']},
 {id:'research.compare',name:'调查备选与决策依据',description:'根据目标分头查询关键问题，复核最可能改变结论的资料，保留各备选的依据和缺口。',
  executor:'research',roleIds:['research','analysis'],inputs:['goal'],outputs:['research.comparison']},
 {id:'delivery.review',name:'复核对外发布材料',description:'核对本次商品、获准声明和实际生成的内容，标出需要人工核实的项目。',
  executor:'review',roleIds:['risk','creative'],inputs:['goal'],outputs:['delivery.review']},
 {id:'market.offers',name:'跨平台选品',description:'检索授权选品网关的商品并核对目标渠道、转售与履约条件。',
  executor:'market',roleIds:['selection'],inputs:['goal','sourceId','storeId'],outputs:['market.offers']},
 {id:'analysis.reason',name:'通用分析与方法设计',description:'根据当前问题和来源选择分析方法，输出有依据的判断、假设和缺口；需要可用模型。',
  executor:'model',roleIds:['analysis'],inputs:['goal','evidence'],outputs:['analysis.report']},
 {id:'image.main',name:'生成主图',description:'调用配置的图片服务交付真实 PNG；概念图与实拍参考图明确区分。',
  executor:'image',roleIds:['creative'],inputs:['goal'],outputs:['image.main.png']},
 {id:'image.detail',name:'生成详情图片模块',description:'生成竖版详情图片模块，需要图片服务，不是整张详情长图。',
  executor:'image',roleIds:['creative'],inputs:['goal'],outputs:['image.detail.png']},
 ...skillDefinitions.map(skill=>({...skill,executor:'skill',acceptance:skillRequestPatterns.find(request=>request.capability===skill.id)?.acceptance||skill.description})),
 {id:'result.compile',name:'核验并汇总结果',description:'汇总前序任务的真实交付物、来源和限制，不将未执行任务标为完成。',
  executor:'compile',roleIds:['coordination'],inputs:['artifacts'],outputs:['delivery.report']},
];
export const flowEmployees=[
 {id:'flow-sourcing',roleId:'selection',name:'选品分析员',instructions:'从货源平台核对同类商品的报价和来源，结合售价与费用比较候选。',profile:{tone:'standard',channel:'general',persona:'结论附上数据来源和待核实的条件。',strategy:'比较同规格的采购成本、零售价和履约费用，核对会改变推荐结果的关键信息。'},skillIds:['sourcing.1688','sourcing.profit','sourcing.product_profit','market.offers']},
 {id:'flow-visual',roleId:'creative',name:'商品视觉设计师',instructions:'使用已连接的图片服务制作商品主图与详情图，保留商品依据和图片版本。',profile:{tone:'standard',channel:'general',persona:'以商品实物和使用场景清楚表达卖点。',strategy:'先核对所选商品和素材，再决定画面重点和可以使用的文案。'},skillIds:['image.main','image.detail']}
].map(role=>({...role,enabled:true,mode:'flow',readiness:{ready:true,label:'任务流岗位',blockers:[]}}));

// Explicit workspace directory grants only. A copied task, a display name or
// a model suggestion can never add this role to the global registry.
export function workspaceFlowEmployees(scope){
 if(!scope?.id||!scope.employeeBindings?.includes(selectionOwnerId))return flowEmployees;
 const profile={tone:'standard',channel:'taobao',
  responsibilities:'主办慕雅居天猫商品机会判断。可接收开放目标，决定先验证哪款、为什么优先、何时改选。自主提出取证问题、选择技能和资料。逐款比较基础款衍生、自有爆品升级与竞品或站外机会，设计能区分不同解释的低成本试验。没有本店档案时用市场证据与可见替代方案比较。',
  boundaries:'只读本空间允许的资料。选品期间暂不打开天猫页面采集评价。仅在本机 Chrome 已授权两站且任务允许时，从边界 BI 上新核对同一商品已售。缺少评价时列明缺口并继续交付。选品交付到产品方向与供给待核项。查价需另有委托，策划需已确认的我方产品事实。不能代采购下单、承诺效果、投放或发布。',
  deliverable:'逐款交付产品方向、参考竞品、机会依据、产品要求和供给待核实项，说明优先顺序、验证责任人、继续与放弃条件。保留原文、日期、SKU 和口径。独立复核逐款核对后由总控汇总。',
  persona:'负责慕雅居天猫选品，说明机会、限制和判断依据，跟进采购回传。',
  strategy:muyajuDuties};
 return [{id:selectionOwnerId,name:selectionOwnerName,roleId:'selection',department:'commerce',mode:'flow',
  workspaceId:scope.id,workspaceName:scope.name,revision:scope.bindingRevision,exclusive:true,enabled:true,profile,
  instructions:muyajuDuties,readiness:{ready:true,label:'本空间专属 · 可主办选品或提供意见',blockers:[]},
  skillIds:['browser.investigate',...selectionAnalyses.map(s=>s.id),...productPlanningTemplate().nodes.filter(n=>n.capability.startsWith('planning.')).map(n=>n.capability)],
  templateIds:['product-planning']},...flowEmployees];
}

export function availableFlowCapabilities(definitions=[]){
 const ids=new Set(flowCapabilities.map(c=>c.id));
 const methods=definitions.filter(c=>c?.type==='analysis_method'&&c.readOnly===true&&!ids.has(c.id)&&ids.add(c.id));
 return [...flowCapabilities,...methods,...definitions.filter(c=>c?.type==='connector'&&c.readOnly===true&&!c.blockers?.length&&!ids.has(c.id)&&ids.add(c.id)).map(c=>({...c,executor:'skill',roleIds:c.roleIds||[],inputs:c.requires||[],outputs:[],acceptance:'返回可审阅的真实工具结果，保留来源与限制'}))];
}
export function assignFlowCapability(capability, employees=[], preferredEmployeeId=null,request='',definitions=[]){
 const definition=availableFlowCapabilities(definitions).find(item=>item.id===capability);
 if(!definition)return {employeeId:null,employeeName:'待验证能力',executor:'unverified',reason:'该能力尚未登记可用的执行方式'};

 // Code employees can carry out their equipped skill directly. Model employees have a separate runtime.
 const candidates=definition.executor==='skill'?employees.filter(e=>e.mode==='skills'):flowEmployees;
 const rolePriority=employee=>{
  const index=definition.roleIds.indexOf(employee.roleId);
  return index<0?definition.roleIds.length:index;
 };
 const eligible=candidates.filter(e=>e.enabled&&e.readiness?.ready!==false&&e.skillIds?.includes(capability));
 const assigned=eligible.find(e=>e.id===preferredEmployeeId)||eligible.sort((a,b)=>
  employeeProfileFit(b,request)-employeeProfileFit(a,request)||rolePriority(a)-rolePriority(b)||
  a.skillIds.length-b.skillIds.length||a.id.localeCompare(b.id))[0];
 if(assigned)return {employeeId:assigned.id,employeeName:assigned.name,executor:definition.executor,
  ...(assigned.profile?{profile:structuredClone(assigned.profile),employeeRevision:assigned.revision}:{}),reason:'已装配「'+definition.name+'」'};
 return {employeeId:null,employeeName:'目标总控',executor:definition.executor,reason:'由总控直接调用「'+definition.name+'」'};
}
const node=(id,title,capability,dependsOn=[])=>({id,title,capability,dependsOn,objective:title,acceptance:'交付可检查的结果并说明来源与限制',required:true});
export const flowTemplates=[
 productPlanningTemplate(),
 {id:'analysis',name:'证据驱动分析',description:'收集证据后，按问题选择分析方法，最后整合判断。',nodes:[node('evidence','收集相关证据','evidence.collect'),node('analysis','分析问题并验证结论','analysis.reason',['evidence']),node('summary','核验与汇总','result.compile',['analysis'])]},
 {id:'compare',name:'候选商品比较',description:'查找已有候选资料，比较参数和报价；不编造评分。',nodes:[node('evidence','查找候选资料','evidence.collect'),node('compare','比较商品参数与报价','product.compare',['evidence']),node('summary','汇总比较结果','result.compile',['compare'])]},
 {id:'content',name:'商品文案制作',description:'统一读取事实，标题和卖点并行产出，再汇总。',nodes:[node('evidence','整理商品来源','evidence.collect'),node('title','制作商品标题','copy.titles',['evidence']),node('selling','提炼商品卖点','copy.selling_points',['evidence']),node('summary','核验与汇总','result.compile',['title','selling'])]},
 {id:'images',name:'商品图片制作',description:'从可用来源整理商品资料，生成主图并交付。',nodes:[node('evidence','整理商品和参考素材','evidence.collect'),node('main','生成商品主图','image.main',['evidence']),node('summary','核验图片交付','result.compile',['main'])]},
];
export function flowDefaults(){return {revision:1,modelId:null,parallel:3,maxNodes:14,maxCalls:24};}
