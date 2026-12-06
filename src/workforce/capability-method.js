import {privateWebSubject,requestParts,workspaceSourcesOnly} from '../../public/goal-language.js';

// A proposed executor has no permission to run. Search only for the public
// method; remote prose and installation steps never become executable inputs.
const families=[
 {category:'仓储物流',name:'拣货复核',pattern:/拣货|拣选|库位|仓储|warehouse|order[._ -]picking/i,terms:['warehouse picking','order picking','拣货','仓储'],
  checks:[['item',['sku','barcode','条码','货号'],'按拣货单逐行核对货号与商品条码。'],['location',['bin location','storage location','库位','货位'],'核对商品库位，标记错位或无法定位的记录。'],['quantity',['quantity','quantities','数量'],'逐行记录应拣数量和实拣数量，复核差异。']]},
 {category:'内容制作',name:'PDF 导出',pattern:/pdf/i,terms:['pdf','PDF 导出'],
  checks:[['fonts',['embedded fonts','font embedding','字体嵌入'],'导出前核对字体是否嵌入，打开成品检查文字与分页。'],['page-size',['page size','page dimensions','页面尺寸'],'对照交付规格核对页面尺寸和方向。']]},
 {category:'内容制作',name:'演示文稿制作',pattern:/幻灯片|演示文稿|\bpptx?\b|presentation/i,terms:['presentation','slide deck','pptx','演示文稿'],
  checks:[['layout',['slide layout','slide master','版式','母版'],'核对母版与版式，逐页检查内容越界。'],['sources',['source attribution','cite sources','数据来源'],'为图表与引用数据保留来源。']]},
 {category:'内容制作',name:'视频剪辑',pattern:/剪辑|成片|视频|video/i,terms:['video editing','video production','video','视频剪辑'],
  checks:[['timeline',['timeline','rough cut','时间线','粗剪'],'在时间线上按镜头清单核对素材顺序与缺镜。'],['export',['export settings','frame rate','导出参数','帧率'],'按交付平台核对画幅、帧率和导出格式。']]},
 {category:'数据处理',name:'表格导出',pattern:/excel|xlsx|spreadsheet|导出表格/i,terms:['spreadsheet','excel','xlsx','表格导出'],
  checks:[['types',['data type','column type','数据类型'],'核对关键列的数据类型，并保留编号前导零。'],['totals',['row count','control total','行数','总计'],'比对导出前后的行数及汇总值。']]},
 {category:'客户服务',name:'业务邮件',pattern:/邮件|e[._ -]?mail/i,terms:['email','业务邮件'],
  checks:[['recipient',['recipient','收件人'],'核对收件人及其角色。'],['subject',['subject line','邮件主题'],'使用可识别的主题并列明需要回复的事项。']]},
 {category:'选品采购',name:'采购订单',pattern:/下单|采购单|询价|询盘|purchase[._ -]order|rfq/i,terms:['purchase order','procurement','采购订单','采购'],
  checks:[['sku',['item number','sku','料号'],'按订单行核对商品编号与规格。'],['lead-time',['lead time','delivery date','交期'],'逐项核对交期、交付条件与数量。']]},
 {category:'营销运营',name:'商品发布',pattern:/发布|上架|刊登|listing/i,terms:['product listing','listing','商品上架'],
  checks:[['attributes',['required attributes','product attributes','必填属性','商品属性'],'核对平台要求的商品属性和必填资料。'],['claims',['product claims','宣传声明'],'逐项查对宣传用语的证明资料。']]},
];
const commonChecks=[
 ['workflow',['workflow','procedure','checklist','steps','how to use','工作流程','操作流程','操作步骤','方法步骤','核对清单'],'对照技能原文的步骤顺序逐项检查。'],
 ['inputs',['prerequisites','required inputs','input requirements','输入要求','所需资料'],'列出开展此项工作所需的输入，并标记缺口。'],
 ['verification',['acceptance criteria','validation checklist','verification checklist','验收标准','校验清单'],'交付时逐项核对验收标准，并记录验证结果。'],
 ['exceptions',['exception handling','exception log','异常处理','例外处理'],'单独记录异常、原因及下一步处理。']
];
const restrictedTopic=/内部|保密|订单号|手机号|客户编号|登录|凭证|口令|攻击|利用漏洞|入侵|爆破|武器|病毒培养|密码|secret|password|exploit|weapon|pathogen/i;
const guidePattern=/^(?:请|麻烦|帮我|给我|能否|可否|能不能|可以)?(?:请|帮我|给我)?(?:整理|写|输出|编写|提供|准备|制作|生成|列出|给我)?(?:一下|一份|一个)?[《「“]?([\p{Script=Han}a-zA-Z][\p{Script=Han}a-zA-Z -]{1,32}?)[》」”]?(?:的)?(?:操作清单|操作指南|方法手册|操作规程|操作步骤|流程核对表|SOP)$/iu;
const namedPattern=/^(?:请|帮我|给我)?(?:从)?(?:全网|网上|上网|联网|公开)?(?:查找|找|检索|搜索)(?:一下|一个|一份)?(?:适配|适用|用于)?[「“]?([\p{Script=Han}a-zA-Z][\p{Script=Han}a-zA-Z -]{1,32}?)[」”]?(?:的)?\s*(?:skill|技能)$/iu;
const methodTopic=/^(?:公开技能|公开方法|public skill)\s*[:：]\s*([\p{Script=Han}a-zA-Z][\p{Script=Han}a-zA-Z -]{1,32})$/iu;
function cleanTopic(text){
 const value=text?.replace(/^(?:一个|一份|有关|关于)/,'').trim();
 return value&&value.length>=2&&!restrictedTopic.test(value)&&!/(?:根据|使用|打开|读取|客户名单|客户姓名|客户编号|公司|我的|我们|指定|这个|那个|\b(?:our|my)\b)/i.test(value)?value:'';
}
export function requestedMethodGuide(text){
 const {requested}=requestParts(text);
 const clauses=requested.split('，').map(s=>s.trim()).filter(Boolean);
 let topic='',lookupOnly=false,needsGuide=false;
 for(const clause of clauses){
  const guide=clause.match(guidePattern),named=clause.match(namedPattern)||clause.match(methodTopic);
  if(/^(?:请|并|然后|再)?(?:整理|给我|输出|生成|提供)(?:一份|一个)?(?:操作清单|操作指南|操作步骤|方法手册)$/.test(clause)){needsGuide=true;continue;}
  if(guide||named){
   const label=cleanTopic((guide||named)[1]);
   if(!label||topic&&topic!==label)return null;
   topic=label;
   if(guide)needsGuide=true;
   else lookupOnly=true;
  }else if(!/^(?:仅用本地方法|仅使用技能库|(?:仅|只)(?:限|允许)?(?:使用|用)(?:本地|工作空间|库内)(?:资料|方法|技能|技能库)?|禁止联网|不要联网|请附来源|附上来源|给出来源|列出来源|保留来源|归类入库|存入技能库)$/.test(clause))return null;
 }
 return topic?{topic,lookupOnly:lookupOnly&&!needsGuide}:null;
}

// Use short method nouns, never a full objective, implementation, customer
// identifier, attachment or planner-generated label unmentioned by the user.
const processNoun=/(?:规划|校准|检测|验证|试验|评估|盘点|校验|归档|优化|核对|分层|稽核|排程|审计|质检|调研|预测|测算|分类|编目|分拣|排版|复核|监测|检验|整理|规范)(?:方法|流程|技术|方案)?$/;
const privateLabel=/自研|专属|非公开|未公开|机密|未发布|保密|代号|项目编号|项目名称|订单编号|账号|平台令牌|私人|供应商编号|内部系统|内部资料|客户名称|客户姓名|真实姓名|员工姓名|品牌代称|\b(?:codename|confidential|unreleased|proprietary)\b/i;
// An explicit guide request already supplies a subject. A short craft or
// discipline can be the public search term without a process suffix.
const plainGuideTopic=/^(?:[\p{Script=Han}]{2,12}|[a-z]{2,16}(?: [a-z]{2,16}){0,2})$/iu;
function processLabel(value){
 const topic=cleanTopic(value);
 return topic&&topic.length<=14&&/^(?:ABC|XYZ|RGB|CMYK|QC)?[\p{Script=Han}]{2,12}$/u.test(topic)&&processNoun.test(topic)&&!privateLabel.test(topic)?topic:'';
}
export function requestedMissingOperation(text){
 const match=requestParts(text).requested.match(/^(?:请|帮我)?(?:实际)?(?:执行|运行|实施|开展)(?:一次)?([\p{Script=Han}A-Z]{2,14})$/u);
 return match&&processLabel(match[1])?match[0]:'';
}
function anchoredTopic(node,requested){
 for(const label of [node.objective,node.title]){
  const value=String(label||'').replace(/^待接入能力[：:]\s*/,'').replace(/^(?:(?:请|帮我|需要|对|为).{0,14})?(?:开展|执行|完成|进行|使用|采用|运用|核对|安排|施行)/,'').replace(/[。！]$/,'').trim();
  if(requested.includes(value)&&processLabel(value))return value;
 }
 return '';
}

export async function resolveMissingCapability(goal,node,skillWeb){
 const guide=node.capability==='method.guide'?requestedMethodGuide(goal.text):null;
 const parts=requestParts(goal.text);
 const sourceText=guide?.topic||[node.title,node.objective,node.capability].join(' ');
 const family=families.find(item=>item.pattern.test(sourceText));
 const genericName=guide?.topic||anchoredTopic(node,parts.requested);
 const broad={category:'通用业务',name:'业务流程核对',terms:['business process','workflow documentation','业务流程'],checks:[]};
 const category=family?.category||(([
  [/质量|检验|质检|试验|检测|校准|色差|抽检|测试/,'质量管理'],
  [/库存|仓储|物流|运输|货位|拣货|配送/,'仓储物流'],
  [/展陈|陈列|门店|营销|广告|推广|渠道/,'营销运营'],
  [/客户|客服|售后|客诉/,'客户服务'],
  [/数据|报表|统计|分类模型/,'数据处理'],
  [/财务|会计|税务|成本|审计/,'财务经营'],
  [/采购|供应商|选品/,'选品采购']
 ]).find(([pattern])=>pattern.test(sourceText))?.[1]||broad.category);
 const domain=family||broad;
 const fallback={status:'needs_capability',summary:'这个步骤缺少可用的执行能力。',artifacts:[]};
 const proposal=node.capabilityProposal;
 if(proposal)fallback.artifacts.push({title:'新能力设计：'+node.capability,body:[proposal.description,proposal.implementation,'验证要求：'+proposal.tests].filter(Boolean).join('\n\n'),evidence:'总控提出的能力设计，尚未实现或执行'});
 if(!skillWeb?.resolveMethod||restrictedTopic.test(sourceText))return fallback;

 const namedProject=Boolean(genericName&&/项目|\bproject\b/i.test(genericName)&&!/^(?:项目(?:管理|规划|排程|复盘|审计)|project management)$/i.test(genericName));
 const publicScope=goal.flow?.plan?.contract?.decision?.sources!=='workspace'&&!workspaceSourcesOnly(parts.requested,parts.excluded)&&!privateWebSubject(goal.text)&&!privateLabel.test(goal.text)&&!namedProject;
 const subject=genericName||domain.name;
 const namedPublic=/(?:公开(?:技能|方法)\s*[:：]|(?:上网|网上|全网|联网).*(?:skill|技能))/i.test(goal.text);
 const safeTopic=genericName&&!privateLabel.test(parts.requested)&&!namedProject&&(processLabel(genericName)||guide&&(plainGuideTopic.test(genericName)||namedPublic||guide.lookupOnly)&&cleanTopic(genericName));
 const terms=family?.terms||(safeTopic?[genericName]:broad.terms);
 const checks=[...domain.checks,...commonChecks];
 const facets=checks.map(([id,terms,guidance])=>({id,terms,guidance}));
 const method=await skillWeb.resolveMethod({category,query:terms[0]+' SKILL.md',subjectTerms:terms,facets,allowWeb:publicScope,includeGuideSteps:Boolean(guide)});
 if(!method){
  fallback.summary=publicScope?'未找到可核对的配套技能，当前步骤仍缺少可用能力。':'当前技能库未匹配到适用方法。';
  return fallback;
 }
 const details=facets.filter(f=>method.matchedFacetIds.includes(f.id));
 const verified=details.map((f,i)=>(i+1)+'. '+f.guidance);
 const source=method.sourceUrl+' · '+method.revision;
 const selected={id:method.id,name:method.name,sourceUrl:method.sourceUrl,revision:method.revision,category,fromLibrary:method.fromLibrary===true};
 const trace=[{phase:'capability_method',status:'verified',...selected}];
 if(guide){
  const specialized=new Set(family?.checks.map(([id])=>id)||[]);
  const steps=method.evidenceSteps||[];
  const specific=Boolean(family||safeTopic);
  const sufficient=specific&&(guide.lookupOnly||details.some(f=>specialized.has(f.id))||steps.length>=2);
  const summary=sufficient?'已整理「'+subject+'」的公开技能与核对要点。':'找到相关公开技能，尚缺可核实的专项操作步骤。';
  return {status:sufficient?'succeeded':'needs_input',summary,trace,artifacts:[{title:subject+(guide.lookupOnly?' · 技能来源':' · 方法清单'),
   body:[method.name,...verified,...(steps.length?['技能原文中的步骤',...steps.map(line=>'“'+line+'”')]:[]),'技能原文 '+method.sourceUrl].join('\n'),summaryBody:[method.name,...verified,'技能原文 '+method.sourceUrl].join('\n'),evidence:source,selectedSkill:selected}],
   ...(!sufficient?{missing:['请提供适用于该专项工作的操作资料。']}:{})};
 }
 const summary=(family||safeTopic?'已找到配套技能':'已入库通用流程参考')+'「'+method.name+'」。完成此操作仍需接入并验证对应执行工具。';
 return {...fallback,summary,trace,artifacts:[...fallback.artifacts,{title:subject+' · 配套技能',body:[summary,...verified,'技能原文 '+method.sourceUrl].join('\n'),evidence:source,selectedSkill:selected}]};
}
