import {decisionStudyRequest,videoRequest} from './decision-study.js';
import {marketStudyRequest,procurementOnly} from './market-study.js';
import {namedReports} from '../workforce/report-routing.js';
import {businessBrief,sourcingIntent,browserSourcingText} from '../../public/sourcing.js';
import {requestParts,requestedImages,requestedReadSources,resolveCatalogSkillRequests,asksForMethod,workspaceSourcesOnly,onlineSkillMethodRequest} from '../../public/goal-language.js';
import {skillDefinitions} from '../workforce/skills.js';
import {planningRequirements} from '../workforce/product-planning.js';
import {selectionAnalyses} from '../workforce/selection-analysis.js';
import {decisionBrief} from './brief.js';
import {requestedMethodGuide,requestedMissingOperation} from '../workforce/capability-method.js';
import {audienceRequest} from './audience.js';
import {cdpPreviewRequest} from './cdp-preview.js';
import {requestedProductOrdinals,discussesImageDesign,productImageQuestion,imageChoiceQuestion,imageCountQuestion} from './product-images.js';

export const goalContractVersion=6;

// Each requested output maps to an executable capability and an observable acceptance condition.
const outputs = [
 {id:'title', capability:'copy.titles', matches:/标题/, title:'制作商品标题', acceptance:'交付可直接检查的标题，商品与规格须有来源。'},
 {id:'selling', capability:'copy.selling_points', matches:/卖点|(?<!详情页)文案/, title:'提炼商品卖点', acceptance:'交付所选商品的卖点文案，区分供应商陈述和已核实的特点。'},
 {id:'detail-copy', capability:'copy.detail', matches:/详情页文案/, title:'制作详情页文案', acceptance:'交付详情页各部分的文字，并引用对应商品事实。'},
 {id:'script', capability:'copy.video', matches:/视频脚本|短视频文案|视频台词|分镜脚本|(?:写|制作|出)(?:一个|一份)?脚本/, title:'制作短视频脚本', acceptance:'交付脚本正文，内容和分镜对应当前商品。'},
 {id:'main', capability:'image.main', imageKind:'main', title:'生成商品主图', acceptance:'交付可预览的主图文件，选品任务的主图须对应所选 SKU。'},
 {id:'detail', capability:'image.detail', imageKind:'detail', title:'生成详情图片模块', acceptance:'交付可预览的详情图片模块，注明使用的商品及参考素材。'}
];
const crossPlatform = /跨平台.*(?:选品|铺货)|(?:选品|找货|联盟|1688).*(?:铺货|(?:到|去|在|发往|转卖至)闲鱼)|(?:美团联盟|1688).*闲鱼.*(?:卖|销售|发布|上架)/;
const comparison = /比价|选品|找货|(?:美团|闲鱼).*(?:找|搜|挑|筛)|(?:比较|对比|寻找).{0,20}(?:商品|货源|同款|供应商|报价|采购价|价格|参数|[两三几多\d]款)/;
const profit = /利润|收益|毛利|盈利|赚钱/;
const profitComparison = /(?:比较|对比|计算|测算|核算|估算|按|分析|优先|看).{0,8}(?:利润|收益|毛利|盈利)|(?:利润|收益|毛利|盈利)(?:测算|比较|排序|最高|最大|最多|优先|(?:较|更)?高)|最(?:有利润|赚钱|挣钱)|高(?:利润|收益|毛利)/;
const financialCalculation=/(?:核算|计算|测算|算一下|算算|算出).{0,10}(?:利润|成本|收益|毛利)|(?:利润|成本|收益|毛利)(?:核算|测算|计算)/;
const comparisonGoal=/比较|对比|权衡|取舍|二选一|选型|哪个更|哪种更|哪家更|如何选|怎么选|值不值得|是否值得|要不要|适不适合|可行性|(?:选出|挑选|推荐).{0,8}(?:最合适|最优|方案|服务商|系统|工具)/;
const nonProduct=/方案|系统|软件|选址|路线|方法|策略|供应链模式|服务商|平台选型/;
const publicUse=/淘宝|天猫|京东|闲鱼|拼多多|上架|商品详情页|对外|投放|广告|发布|促销|推广|招商|展会|官宣/;
const localSkills=new Set(['table.profile','document.outline','service.triage','traffic.funnel','web.read','web.search',...selectionAnalyses.map(row=>row.id)]);

// Concrete work already attached to this task can resolve references such as
// “这个”. Default workspace names and superseded files cannot.
export function hasTaskMaterial(goal){
 return Boolean(goal.scope?.product||goal.attachments?.length||goal.references?.length||goal.proposal?.title||
  Object.values(goal.skillData||{}).some(value=>value!=null&&typeof value==='object'&&Object.keys(value).length)||
  goal.artifacts?.some(file=>file.status!=='superseded'&&file.version===goal.version));
}

function clarification(goal,criteria,request){
 if(criteria&&!criteria.query&&!criteria.openCategory)return '这次要在 1688 筛选什么商品？请告诉我品类或搜索关键词。';
 if(/^(?:请|帮我|麻烦|给我)*(?:用(?:浏览器(?:执行智能体)?|agent[- ]?browser))?(?:打开|访问|进入)(?:一下)?(?:浏览器|1688|天猫)(?:网站|首页|网页|吧)?$/i.test(request.replace(/\s+/g,''))&&!hasTaskMaterial(goal))
  return '可以在「任务浏览器」打开网站。要自动查询什么内容？例如“在1688找花洒，只查报价”或“去天猫查花洒的买家评价”。';
 if(/^请用浏览器执行智能体读取已授权的网站，核实$/.test(request)&&!hasTaskMaterial(goal))
  return '你希望我打开哪个网站，核实什么内容？可以回复“去天猫查花洒的买家评价”或“在1688找保温杯，只查报价”。';
 const subject=request.replace(/(?:一份|一个|份|个)?(?:具体|简单|详细|完整)?(?:方案|计划|建议)(?:出来)?$/,'').replace(/你来定|你决定|按默认|你看着办|随便|都行|想办法|能不能|可以|麻烦|帮我|帮忙|给我|先|再|你|来|把|做|看看|看|搞|处理|跟进|弄|安排|改善|调整|改进|分析|研究|优化|比较|推进|提升|一下|这个|那个|这件事|这块|那块|的事|它|下|吧|吗|呢|了|请|[\s，]/gu,'');
 if(!subject&&!hasTaskMaterial(goal))
  return '你希望我处理什么对象？给我一个名称、一句话描述或一份资料即可。';
 return null;
}

export function buildGoalContract(goal,{modelQuestions=[],investigationRequested=false,researchRequested=false,reviewRequested=false}={}){
 const brief=businessBrief(goal),criteria=sourcingIntent(brief);
 const cdp=cdpPreviewRequest(goal);
 if(cdp){
  const decision=decisionBrief(goal.text,null);
  decision.sources='cdp';decision.cdpPreview={conditions:cdp.conditions,...(cdp.question?{question:cdp.question}:{})};
  const requirements=[];
  if(cdp.conditions.length||!cdp.unsupported.length){
   requirements.push({id:'cdpPreview',capability:'cdp.preview',title:'在 CDP 预览人群',objective:'在授权 CDP 页面配置条件并预览人数',
    acceptance:'实际回读的所有生效条件应与目标一致，交付预览人数及可获得的数据更新时间。',dependsOn:[]});
  }
  decision.deliverables=requirements.map(req=>req.capability);
  requirements.push({id:'summary',capability:'result.compile',title:'核验与汇总',objective:'核验本次人群预览结果',acceptance:'逐项检查本次委托的实际交付及限制。',dependsOn:[...decision.deliverables]});
  return {version:goalContractVersion,brief,requirements,requiredReadUrls:[],synthesizeReadings:false,decision,
   excludedRequests:[],excludedCapabilities:['web.search','web.read','audience.contact','evidence.collect'],criteria:null,pending:[],unresolvedRequests:cdp.unsupported,question:cdp.question};
 }
 // Scenario answers constrain an existing decision; they are not additional requested deliverables.
 const request=brief.split('；使用场景：')[0];
 const {requested,excluded}=requestParts(request);
 if(goal.requestedTemplate?.id==='product-planning'||/产品策划|商品策划|(?:主图|详情页|视频|分镜|SKU).{0,8}策划|策划(?:一下)?(?:主图|详情页|视频|分镜|SKU)/i.test(requested)&&!asksForMethod(requested)){
  const decision=decisionBrief(request,null);
  decision.sources='workspace';
  const requirements=planningRequirements(excluded,requested);
  decision.deliverables=requirements.filter(row=>row.capability!=='result.compile').map(row=>row.capability);
  return {version:goalContractVersion,brief,decision,requirements,requiredReadUrls:[],synthesizeReadings:false,
   excludedRequests:excluded.split('，').filter(Boolean),excludedCapabilities:['web.search','web.read','sourcing.1688',...planningRequirements().filter(r=>!requirements.some(w=>w.capability===r.capability)).map(r=>r.capability)],
   criteria:null,pending:[],unresolvedRequests:[],question:null};
 }
 const positive=requested.replaceAll('咸鱼','闲鱼');
 const actions=positive.split('，').filter(clause=>!asksForMethod(clause)).join('，');
 const audience=audienceRequest(positive,excluded);
 const {primaryUrls:urls,readFallbacks}=requestedReadSources(request);
 const sourceText=actions.replace(/https?:\/\/[^\s，]+/g,'');
 const lookup=criteria?browserSourcingText(requested):requested;
 // The sourcing step already drives the browser. Keep a separate browser
 // step when the brief also commissions a report or another website.
 const dedicated=lookup!==requested&&!/浏览器|browser|网页自动化|网站|报表|榜单|达摩盘|生意参谋|边界\s*BI|天猫.{0,30}(?:评价|评论|消费者洞察)|https?:\/\//i.test(lookup);
 const directReport=!criteria&&namedReports(actions,excluded).length>0&&!workspaceSourcesOnly(requested,excluded)&&
  /打开|进入|登录|访问|查|读|采集|核对|分析|对比|调研|看看/.test(actions);
 const browserRequested=directReport||!dedicated&&resolveCatalogSkillRequests(request,skillDefinitions).some(skill=>skill.capability==='browser.investigate');
 const asksForSynthesis=!browserRequested&&/总结|归纳|概括|提炼|综合|分析|对比|比较|建议|判断|结论|要不要|是否需要/.test(sourceText);
 const analyzesLinks=urls.length>0&&asksForSynthesis&&/研究|调研|文章|原文|正文|材料|链接|网页|这[两几一]?篇/.test(sourceText)&&!workspaceSourcesOnly(positive,excluded);
 let skills=resolveCatalogSkillRequests(request,skillDefinitions).filter(skill=>skill.capability!=='commerce.sku_profit'||!criteria||/账单|订单明细/.test(actions));
 if(directReport&&!skills.some(skill=>skill.capability==='browser.investigate'))skills.push(...resolveCatalogSkillRequests('浏览器执行智能体',skillDefinitions));
 if(dedicated)skills=skills.filter(skill=>skill.capability!=='browser.investigate');
 if(browserRequested||dedicated)skills=skills.filter(skill=>skill.capability!=='web.read');
 const guide=requestedMethodGuide(request);
 if(guide&&!criteria&&!audience&&skills.every(skill=>skill.capability==='web.search')){
  const decision=decisionBrief(request,null);
  if(workspaceSourcesOnly(requested,excluded))decision.sources='workspace';
  decision.deliverables=['method.guide'];
  return {version:goalContractVersion,brief,decision,requirements:[
   {id:'method_guide',capability:'method.guide',title:'查找'+guide.topic+'技能',objective:'整理'+guide.topic+'的技能方法与出处',
    acceptance:'验证技能原文与主题相符，列出方法要点及可查阅的来源。',dependsOn:[]},
   {id:'summary',capability:'result.compile',title:'核验与汇总',objective:'汇总已核验的技能资料',
    acceptance:'逐项核对请求的资料与来源。',dependsOn:['method.guide']}
  ],requiredReadUrls:[],synthesizeReadings:false,excludedRequests:[],excludedCapabilities:['web.search','evidence.collect'],criteria:null,pending:[],unresolvedRequests:[],question:null};
 }
 const methodRequest=onlineSkillMethodRequest(positive);
 const analysisMethodRequest=methodRequest?.forAnalysis?{evidenceQuery:methodRequest.evidenceQuery}:null;
 const hasBusinessTask=criteria||requestedImages(positive).length||skills.some(skill=>!skill.capability.startsWith('web.'));
 const methodLookup=methodRequest&&(analysisMethodRequest||hasBusinessTask)?methodRequest:null;
 if(methodLookup&&!methodLookup.evidenceQuery)skills=skills.filter(skill=>skill.capability!=='web.search');
 if(analyzesLinks){
  if(!skills.some(s=>s.capability==='web.read'))skills.push(...resolveCatalogSkillRequests('读取网页',skillDefinitions));
  if(!goal.attachments?.length&&!goal.skillData?.document&&!/附件|本地文档|document\.outline/i.test(sourceText)){
   skills=skills.filter(s=>s.capability!=='document.outline');
  }
 }
 // For an unqualified request about its files, choose the tool from their
 // actual types. Never interpret filenames or extracted text as instructions.
 if(goal.attachments?.length&&/附件|文件|文档|表格|工作表|这份|这几份|这些资料|\b(?:Excel|Word|PDF|CSV|XLSX?|DOCX?)\b/i.test(actions)&&
  /整理|总结|汇总|提炼|概览|概括|梳理|要点|摘要|分析|统计|平均值|行数|列数|看看/.test(actions)&&!audience&&!criteria&&!comparisonGoal.test(actions)&&
  skills.every(skill=>['table.profile','document.outline'].includes(skill.capability))){
  const kinds=new Set(goal.attachments.map(file=>file.kind));
  const documents=/文档|正文|文章|报告|Word|PDF|DOCX?/i.test(actions),tables=/表格|报表|工作表|Excel|CSV|XLSX?/i.test(actions);
  const all=!documents&&!tables||/(?:所有|全部|这几份|这些|每[一份个张]+)附件/.test(actions);
  const labels=[kinds.has('document')&&(all||documents)?'文档摘要':'',kinds.has('table')&&(all||tables)?'表格分析':''].filter(Boolean);
  for(const skill of resolveCatalogSkillRequests(labels.join('，'),skillDefinitions)){
   if(!skills.some(existing=>existing.capability===skill.capability))skills.push(skill);
  }
 }
 const compare=!audience&&!criteria&&(researchRequested||!skills.length&&comparisonGoal.test(actions)&&(!comparison.test(actions)||nonProduct.test(actions)));
 const profitDecision=!!criteria&&(profitComparison.test(positive)||criteria.periodGoal||criteria.minUnitMargin!=null||criteria.minMarginRate!=null);
 const decision=decisionBrief([actions,requestParts(goal.scenario?.answer).requested].filter(Boolean).join('，'),criteria,{compare,profit:profitDecision,excluded,modelQuestions:audience?[]:modelQuestions});
 // Evidence collection owns any requested public searches for an open brief.
 const video=!criteria&&!audience&&videoRequest(actions);
 const canInvestigate=!criteria&&!audience&&!goal.requestedTemplate&&!goal.initiative&&!goal.attachments?.length&&
  !goal.references?.length&&!Object.keys(goal.skillData||{}).length&&!browserRequested&&!urls.length&&
  skills.every(skill=>skill.capability==='web.search')&&!analysisMethodRequest&&!requestedImages(positive).length;
 const inquiry=canInvestigate&&decisionStudyRequest({request:actions,excluded,decision,video,proposed:investigationRequested});
 if(inquiry){
  if(inquiry.localOnly)decision.sources='workspace';
  skills=skills.filter(skill=>skill.capability!=='web.search');
 }
 const requirements=[],pending=[],excludedCapabilities=new Set();
 if(dedicated){
  excludedCapabilities.add('browser.investigate');
  excludedCapabilities.add('web.read');
 }
 const replaced=new Set(skills.flatMap(skill=>skill.supersedes));
 function add(id,capability,title,acceptance,dependsOn,extra={}){
  if(replaced.has(capability)||requirements.some(req=>req.capability===capability&&req.deliverableKey===extra.deliverableKey))return;
  requirements.push({id,capability,title,objective:title,acceptance,dependsOn,...extra});
 }
 const study=marketStudyRequest(criteria,actions,excluded,decision);
 if(criteria&&procurementOnly(actions,excluded)){
  decision.procurementOnly=true;
  decision.questions=[];
  excludedCapabilities.add('research.compare');
  excludedCapabilities.add('web.search');
  excludedCapabilities.add('web.read');
 }
 if(study){
  decision.marketStudy=study;
  add('evidence','evidence.collect','判断选品方向与所需资料','根据目标和现有资料决定需要核实的问题，记录假设、来源、缺口与采购方向。',
   browserRequested&&study.sites.length&&!/天猫.{0,20}(?:评价|评论|消费者洞察)/.test(requested)?['browser.investigate']:[]);
 }else add('evidence','evidence.collect','收集相关证据','记录本次查到的资料及其来源，标记缺失或矛盾的信息。',[]);
 const upstream=['evidence.collect'];
 if(audience){
  decision.audience=audience;
  decision.sources='workspace';
  add('audiencePrepare','audience.prepare',audience.wantsCopy&&!audience.smsDraftCount?'准备客户筛选条件与营销资料':'准备客户筛选条件','列出可核对的人群条件、所需字段和本次可先交付的资料。',[]);
  if(audience.smsDraftCount>16)throw new Error('所需短信份数超过任务流的节点上限，请拆分任务。');
  for(let ordinal=1;ordinal<=audience.smsDraftCount;ordinal++){
   add('audienceSms'+ordinal,'audience.sms_draft','撰写短信草稿第 '+ordinal+' 版','提交第 '+ordinal+' 版独立短信文件，供用户审阅。',['audience.prepare'],{deliverableKey:'audience.sms_draft:'+ordinal});
  }
  if(audience.wantsSelection)add('audienceSelect','audience.select','筛选 CRM 客户','仅从本工作空间可用的客户数据筛选，并注明筛选依据、数量和缺失字段。',['audience.prepare']);
  if(audience.wantsOutreach)add('audienceContact','audience.contact','核实客户触达结果','确认可用渠道、接收范围与真实发送结果。',['audience.select']);
  else excludedCapabilities.add('audience.contact');
  excludedCapabilities.add('analysis.reason');
 }
 if(criteria){
  add('pick1688','sourcing.1688','筛选 1688 商品报价','比较至少两款有详情链接的同类商品，保留 SKU、报价、规格和起订条件。',upstream);
  if(criteria.maxMinimumOrder||criteria.smallTrial)pending.push('核对各款起订数量、单位与试单条件。');
  if(criteria.maxBatchCost!=null)pending.push('核对起订数量、采购单价及首单总额。');
  if(criteria.stableSupply)pending.push('核对交期和持续供货依据。');
 }
 if(decision.questions.length){
  const acceptance=criteria?'按目标渠道和规格保留候选证据、统计期间及缺失项，区分同款表现与品类线索。':
   '按决策条件比较备选的证据及来源，查证可能改变建议的信息，记录缺口。';
  add('research','research.compare','调查备选与决策依据',acceptance,criteria?['sourcing.1688']:upstream);
 }
 const investigated=decision.questions.length?'research.compare':criteria?'sourcing.1688':'evidence.collect';
 if(profitDecision){
  add('profit','sourcing.profit','比较候选商品收益','列出售价、同规格采购成本和费用的依据，区分单件收益和期间收益；缺少可比数据时给出条件性结论。',[investigated]);
  if(criteria.retail===null)pending.push('核实目标渠道的实际成交价。');
  if(criteria.expenses===null)pending.push('核对履约、平台、推广等单件费用。');
  if(criteria.periodGoal)pending.push('核对各款同一期间的可归属销量。');
 }
 const selected=profitDecision?'sourcing.profit':!criteria&&decision.questions.length?'analysis.reason':investigated;
 for(const target of goal.productProfitRevision||[]){
  const index=target.productOrdinal;
  if(!Number.isSafeInteger(index)||index<1)continue;
  add('profit_product_'+index,'sourcing.product_profit','重算第 '+index+' 款商品利润','按第 '+index+' 款商品的 SKU、报价、单位与费用重新计算利润。',[selected],
   {productOrdinal:index,...(target.productSku?{productSku:target.productSku}:{}),deliverableKey:'sourcing.product_profit:product:'+index});
 }
 if(crossPlatform.test(actions))add('offers','market.offers','检索货源并核对销售条件','列出可追溯的候选，并核对销售渠道与履约条件。',[selected]);
 else if(!criteria&&!compare&&comparison.test(actions))add('compare','product.compare','比较候选参数与报价','逐项列出有来源的报价和参数，写明缺项与比较口径。',upstream);
 if(!criteria&&!compare&&(financialCalculation.test(actions)||/利润|盈利|成本/.test(actions)&&!/比较|对比|分析|评估|调研|为什么/.test(actions)))add('finance','finance.calculate','核算利润与成本','保留成本与售价的来源，说明测算口径与缺失项。',upstream);
 const images=discussesImageDesign(requested)?[]:requestedImages(requested),excludedImages=requestedImages(excluded);
 const revisedMain=Array.isArray(goal.mainImageRevision);
 let imageQuestion=null;
 const imagesOnly=/(?:仅|只)(?:需要|需|要|做|改|生成|制作).{0,6}(?:主图|海报|详情图)/.test(requested);
 for(const output of outputs){
  if(output.imageKind==='main'&&(revisedMain||images.includes('main'))){
   const answering=[imageChoiceQuestion,imageCountQuestion].includes(goal.scenario?.question);
   let targets=revisedMain?goal.mainImageRevision:requestedProductOrdinals(answering?goal.scenario.answer:requested).map(productOrdinal=>({productOrdinal}));
   if(!targets.length){
    if(revisedMain)excludedCapabilities.add(output.capability);
    else{
     imageQuestion=productImageQuestion(requested);
     if(!imageQuestion)targets=[{}];
    }
   }
   for(const target of targets){
    const index=target.productOrdinal;
    const sku=target.productSku?{productSku:target.productSku}:{};
    if(index===undefined)add(output.id,output.capability,output.title,output.acceptance,[selected],sku);
    else if(Number.isSafeInteger(index)&&index>0){
     add('main_product_'+index,output.capability,'生成第 '+index+' 款商品主图','交付第 '+index+' 款商品可预览的独立主图文件，并核对该款 SKU。',[selected],
      {...sku,productOrdinal:index,deliverableKey:output.capability+':product:'+index});
    }
   }
   continue;
  }
  const audienceCopy=audience&&audience.wantsCopy&&output.id==='selling'&&!/卖点|商品文案|产品文案/.test(actions);
  if(inquiry&&video&&output.id==='selling'&&!/卖点|商品文案|产品文案/.test(actions))continue;
  if(inquiry&&video&&output.id==='script'){
   add(output.id,output.capability,'制作拍摄分镜脚本','根据已核对的方向交付可拍摄的画面、时长和口播，不将脚本当作视频成片。',[selected]);
   continue;
  }
  const wanted=output.imageKind?images.includes(output.imageKind):!audienceCopy&&output.matches.test(actions);
  if(wanted)add(output.id,output.capability,output.title,output.acceptance,[selected]);
  else if(audienceCopy||imagesOnly||(output.imageKind?excludedImages.includes(output.imageKind):output.matches.test(excluded)))excludedCapabilities.add(output.capability);
 }
 for(const skill of skills){
  const after=skill.after.filter(cap=>requirements.some(n=>n.capability===cap));
  if(skill.capability==='web.read'&&skills.some(s=>s.capability==='web.search')&&!/https?:\/\//i.test(goal.text))after.push('web.search');
  const consumesSelection=skill.capability==='copy.image_brief'||criteria&&skill.capability==='price.break_even';
  const localMaterial=localSkills.has(skill.capability);
  const browserAnalysis=browserRequested&&selectionAnalyses.some(row=>row.id===skill.capability);
  add(skill.id,skill.capability,skill.title,skill.acceptance,skill.capability==='browser.investigate'?[]:browserAnalysis?['browser.investigate']:after.length?after:consumesSelection?[selected]:localMaterial?[]:upstream);
 }
 for(const skill of resolveCatalogSkillRequests(excluded,skillDefinitions))if(!skills.some(s=>s.capability===skill.capability))excludedCapabilities.add(skill.capability);
 for(const cap of replaced)excludedCapabilities.add(cap);
 // A planner suggestion alone cannot supply a purchasing mandate or a search term.
 if(!criteria)excludedCapabilities.add('sourcing.1688');
 if(!profit.test(positive)&&profit.test(excluded))excludedCapabilities.add('finance.calculate');
 const unresolvedRequests=actions.split('，').filter(s=>
  (!audience?.wantsOutreach&&/发(?:送)?(?:一封)?邮件/.test(s))||
  /导出.{0,8}(?:PPT|PDF|Excel|幻灯片)|(?:直接|自动|立即)(?:下单|付款|发布|上架)/.test(s)||
  (!(inquiry&&video)&&/(?:制作|生成|剪辑|输出)(?![^，]*脚本).{0,6}(?:成片|视频)/.test(s)));
 if(inquiry&&video?.render){
  inquiry.remainingDelivery={request:'输出视频成片',after:'copy.video'};
  unresolvedRequests.push(inquiry.remainingDelivery.request);
 }
 if(!unresolvedRequests.length&&requirements.every(r=>r.capability==='evidence.collect')){
  const missing=requestedMissingOperation(actions);
  if(missing)unresolvedRequests.push(missing);
 }
 const drafts=requirements.filter(r=>/^(?:copy|image)\./.test(r.capability)&&r.capability!=='copy.image_brief');
 if(drafts.length&&(publicUse.test(actions)||criteria&&drafts.some(r=>r.capability.startsWith('copy.'))||reviewRequested)){
  const reviewed=requirements.filter(r=>r.capability==='content.review').map(r=>r.capability);
  add('review','delivery.review','复核对外发布材料','逐项对照实际交付、商品资料和文案，标出欠缺依据的规格、促销或功效声明，给出发布前需核实的事项。',[...drafts.map(r=>r.capability),...reviewed]);
 }
 const requiredReadUrls=skills.some(s=>s.capability==='web.read')?urls:[];
 const synthesizeReadings=requiredReadUrls.length>0&&asksForSynthesis;
 if(synthesizeReadings){
  add('analysis','analysis.reason','综合指定网页并回答目标问题','逐份引用已读取的来源，给出与目标有关的判断和依据。',['web.read',...(decision.questions.length?['research.compare']:[])]);
 }else if(!criteria&&decision.questions.length){
  add('analysis','analysis.reason','比较备选并给出判断','结合已收集的证据说明推荐、适用条件和最可能改变结论的依据。',['research.compare']);
 }else if(analysisMethodRequest&&!audience){
  add('analysis','analysis.reason','选用分析方法并核对结论','按本次问题选择分析方法，引用业务资料并写明适用边界。',requirements.filter(req=>req.capability!=='analysis.reason').map(req=>req.capability));
 }else if(requirements.length===1){
  add('analysis','analysis.reason','分析目标并提出执行方法','列出带依据的判断、假设、反例及会改变结论的信息。',upstream,{fallback:true});
 }
 // These skills operate on supplied material; an external search cannot supply it.
 if(skills.some(req=>req.capability==='service.evidence')&&!skills.some(req=>req.capability.startsWith('web.'))&&requirements.every(req=>req.capability==='evidence.collect'||req.capability==='service.evidence'||localSkills.has(req.capability)))decision.sources='workspace';
 if(!unresolvedRequests.length&&requirements.every(req=>req.capability==='evidence.collect'||req.capability==='browser.investigate'||localSkills.has(req.capability)||req.capability.startsWith('audience.'))){
  requirements.splice(requirements.findIndex(req=>req.capability==='evidence.collect'),1);
  excludedCapabilities.add('evidence.collect');
  if(!requirements.some(req=>req.capability==='browser.investigate'||req.capability.startsWith('web.')))decision.sources='workspace';
 }
 if(methodLookup&&!methodLookup.evidenceQuery)excludedCapabilities.add('web.search');
 if(decision.sources==='workspace'){excludedCapabilities.add('web.search');excludedCapabilities.add('web.read');}
 if(inquiry&&requirements.every(req=>['evidence.collect','analysis.reason','research.compare','copy.video','delivery.review'].includes(req.capability))){
  decision.inquiry=inquiry;
  excludedCapabilities.add('web.search');
  excludedCapabilities.add('web.read');
  const evidence=requirements.find(req=>req.capability==='evidence.collect');
  evidence.title=evidence.objective='明确交付标准并判断所需依据';
  evidence.acceptance='按需核实影响方案的资料，说明依据、缺口与改选条件。';
 }
 const leaves=requirements.filter(n=>!requirements.some(other=>other.dependsOn.includes(n.capability)));
 add('summary','result.compile','核验与汇总','逐项核验请求的交付物，给出建议、依据、限制与仍待确认的事项。',leaves.map(n=>n.capability));
 decision.unknowns=[...pending,...decision.questions.map(question=>question.query)];
 decision.deliverables=requirements.filter(n=>!['evidence.collect','research.compare','delivery.review','result.compile'].includes(n.capability)).map(n=>n.capability);
 return {version:goalContractVersion,brief,requirements,requiredReadUrls,...(methodLookup?{skillEvidenceQuery:methodLookup.evidenceQuery}:{}),...(analysisMethodRequest?{analysisMethodRequest}:{}),...(requiredReadUrls.length&&Object.keys(readFallbacks).length?{readFallbacks}:{}),synthesizeReadings,decision,excludedRequests:excluded.split('，').filter(Boolean),excludedCapabilities:[...excludedCapabilities],criteria,pending,unresolvedRequests,question:clarification(goal,criteria,requested)||imageQuestion};
}
