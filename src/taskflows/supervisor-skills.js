// Capability adapters. Only these declarations know about installed skills,
// explicit business templates and the legacy contract. No account selection.

export const supervisorSkills=(()=>{
 const compose='analysis.reason',verify='result.compile';
 const advisory=new Set([compose,verify,'research.compare','evidence.collect','delivery.review']);
 const contextual=new Set(['copy.titles','copy.selling_points','product.compare','document.outline','copy.video']);
 const list=x=>Array.isArray(x)?x:[];
 const text=v=>typeof v==='string'?v.trim():'';
 const positive=value=>value.split(/[。；，,;\n]/).filter(s=>!/(?:无需|不要|不必|不用|禁止|不需要|别再|先不|不含)(?:再|去)?(?:查|调研|引用|比较|评选|核对|搜索|上网|联网|执行|发布|下单|付款)/.test(s)).join('，');
 function profile(def){
  const method=def.type==='analysis_method',connector=def.type==='connector',provider=method||connector;
  return {...def,permission:provider?'仅限当前空间可读的已授权版本':'由岗位或模板核对授权',
   effect:provider&&def.readOnly===true?'read':def.executor==='model'?'compose':'managed',
   cost:connector?'依连接器授权':method||def.executor==='model'?'模型调用上限':'按执行器预算',
   recovery:provider?'核对来源与版本，读取失败不虚报结果':'保留已核验步骤',
   verified:!!def.executor&&(!provider||def.readOnly===true),revision:def.revision??def.version,
   validation:def.acceptance||'检查本轮产物和来源'};
 }
 function specialized(goal,c){
  if(goal.initiative||goal.requestedTemplate||goal.requestedEmployeeId||goal.assignedEmployeeId||
     c.criteria||c.decision.cdpPreview||c.decision.audience||c.decision.marketStudy||c.analysisMethodRequest||
     c.requiredReadUrls?.length||goal.attachments?.some(a=>a.kind==='image')||c.question)return true;
  const t=positive(c.brief);
  const products=!!goal.scope?.product||!!goal.skillData?.product||/商品|货源|卖点|上架|店铺|产品详情| SKU\b|电商|产品标题/i.test(t);
  // Legacy title/copy matches have no authority without a product context.
  return c.requirements.some(({capability:id})=>{
   if(advisory.has(id))return false;
   if(!contextual.has(id))return true;
   if(id==='document.outline')return !!goal.skillData?.document||(/摘要|提纲|提取段落|大纲/.test(t)&&!!goal.attachments?.length);
   if(id==='copy.video')return products&&!/只要(?:一份)?(?:文案|口播|脚本)|只写/.test(t);
   if(id==='product.compare')return products||/商品|同款|比价|货源|供应商|采购|选品/.test(t);
   return products;
  });
 }
 // The selection planner is a specialist, not the default first caller.
 function selection(goal,c,sites=[]){
  return specialized(goal,c)||/选品|选款|采购|货源|店铺|类目|同款|竞品|上新|动销|买家秀|商家报表|生意参谋|达摩盘|边界\s*BI|品牌份额|天猫|淘宝|1688/.test(positive(c.brief))||
   sites.some(s=>s.ready&&s.name&&c.brief.includes(s.name));
 }
 const optional=/可选|如有|有条件|有空|顺便|最好|可以不|非必需|能查到就|查不到.{0,8}(跳过|省略|不写|算了)|(?:可以|允许)(省略|跳过)/;
 const decision=/(?:比较|对比|比选|择优|二选一).{0,60}(?:推荐|选出|判断|哪[家个种]|报价|取舍|怎么选|更好|更优|选择|优劣)|(?:推荐|选出).{0,30}(?:最合适|最优|一家|一份)|哪[个家种].{0,8}更|权衡|怎么选型/;
 const required=/(?:引用|摘录|逐字|出处|有据可查|原文|真实(?:用户|评价|评论|反馈|数据|案例)|必须核实|查证|核实|核验|最新数据|实测|调研结果|调查结果|官方数据|注明来源|根据.{0,25}(?:附件|知识库|文档|资料|评价|评论|反馈|原文|记录|数据)|(?:汇总|分析|总结|整理).{0,18}(?:评价|评论|反馈|投诉|纪要|记录|附件)|以.{0,16}为准|读取.{0,30}(?:记录|数据|结果|日志)|根据指定评价|报价.{0,16}推荐|整理.{0,18}纪要)/;
 // Detect user-imposed evidence, never infer a business workflow from a subject.
 const inquiry=/(?:查一下|查询|查查|查找|检索|查阅|搜索|调查|搜集|调取|读取|核对|查清|查明|获取).{0,48}(?:公开|官网|真实|实际|现行|最新|当前|记录|信息|政策|数据|时间|费用|价格|日期|安排|名单|报告|证据|来源|原件|公告|依据|联系方式|规定)|(?:研究|统计|汇总|分析|解读|核对|计算|总结|整理|梳理|提炼).{0,38}(?:记录|数据|明细|日志|样本|报表|清单|报告原文|附件|会议内容)|(?:依据|根据|参考|基于|提交|提供).{0,20}(?:原件|备案|官方|现行|最新|真实|有效记录)|(?:上网|联网|公开渠道)(?:查|搜|检索|核对|调查)/;
 const factRequest=s=>(required.test(s)||inquiry.test(s))&&!(/(?:虚构|假想|杜撰|模拟|编一个|虚拟).{0,24}(?:案例|剧情|情节|故事|示例|演练|对话|练习|报告|数据)/.test(s)&&!/必须|真实|原文|引用|核实/.test(s));
 const askData=/来源|数据|评论|记录|证据|事实|案例|统计|报价|规格|文件|文档|政策|评价|调查|调研|附件|原话|报告|样本|原文|标准|价格|结果|依据|核对|最新|准确|检索|技术参数/;
 const callsToAction=/(?:欢迎|请|邀请|引导|鼓励|让).{0,10}(?:留言|评论|参与讨论)|评论区.{0,6}(?:留言|说说|讨论|聊聊|告诉|分享)/;
 const noEvidence=s=>callsToAction.test(s)&&!factRequest(s)||/^(?:不要|无需|不必|别|不需要).{0,6}(?:查|调研|比较|引用|数据|实测)/.test(s);
 function gate(t){
  const clauses=positive(t).split(/[，。；;！\n]/).map(text).filter(Boolean);
  const concession=/(?:查不到|找不到|没有.{0,6}(?:材料|数据|资料)|不行).{0,9}(?:跳过|略过|省略|不用|别写|算了|不写|也可以)/;
  const isOptional=(s,i)=>optional.test(s)||!/(?:必须|务必|不可省略|一定要)/.test(s)&&concession.test(clauses[i+1]||'');
  const mandatory=clauses.filter((s,i)=>!isOptional(s,i)&&!noEvidence(s));
  const requiredText=mandatory.join('，');
  const compare=decision.test(mandatory.join('，'))||/报价.{0,22}推荐|推荐.{0,16}报价/.test(mandatory.join('，'));
  const essential=mandatory.find(factRequest);
  const binding=/只(?:以|用|能用|允许|根据)|仅(?:以|用|限|根据)|唯一来源|指定/.test(requiredText);
  const local=/(?:不要|不得|不许|禁止|不用|不|无需)(?:去)?(?:上网|联网|网页|外查|搜索)|仅限本地|仅用内部/.test(t);
  const source=/根据附件|以附件|按附件|提供的附件|指定附件|只用附件|仅用附件|仅限附件/.test(requiredText)?'attachment':
   /(?:指定|根据|只用|仅用|仅限|以|按)(?:本空间)?知识库/.test(requiredText)?'knowledge':binding&&/来源|文档|资料|链接|报告|文件|官网|站点|网页|评价|评论|截图|报价/.test(requiredText)?'specified':'available';
  const proof=compare||!!essential||source!=='available';
  const count=requiredText.match(/([一二两三四五六七八九十\d]+)\s*(?:条|份|则|家|篇|个|段|组)(?:不同的?)?(?:真实|用户|实际|有效)?(?:引文|评论|评价|原文|反馈|证据|报价|报告|案例|来源|文档|数据|资料|记录)/);
  const minimum=Math.max(compare?2:1,Number(count?.[1])||'零一二三四五六七八九十'.indexOf(count?.[1]?.replace('两','二')));
  return {compare,proof,price:compare&&/报价|费用|比价|价格/.test(t),quote:essential||mandatory.find(s=>decision.test(s))||t,minimum,source,local,
   optional:clauses.some((s,i)=>isOptional(s,i)&&(askData.test(s)||factRequest(s))),verbatim:/引用|原文|逐字|摘录/.test(requiredText),
   publicQuery:clauses.find(s=>/公开|联网查|上网查|网页搜索|网上查|检索公开/.test(s))?.slice(0,160),
   publicRead:!local&&source==='available'&&/公开|联网查|上网查|网页搜索|网上查|检索公开/.test(t)};
 }
 const requestedRead=s=>/(?:查询|查找|读取|调取|查阅|检索|获取|核对|核实|调用)/.test(s);
 const specificRead=s=>/(?:必须|只能|仅限|指定|独家|唯一|原系统|实时|最新|本次|当前|当晚|当日|今天|昨日|昨天|截至|原始回执|通过.{2,10}查|从.{2,15}(?:读取|查询|取出))/.test(s);
 function commission(goal,c,settings){
  const t=c.brief.trim();
  // Keep explicit additive requests even if a response omits one deliverable.
  const outputs=t.split(/(?:[，,。；;\n]\s*)?(?:另外(?:再)?(?:附上?|给出|写|做|整理)|另附上?|另给|同时(?:提交|给出|交付|写|生成|整理)|以及再|并(?:附上?|提交|另写|另给|交付|提供一份|给出一份))\s*/).map(text).filter(Boolean);
  const rules=[],mandatory=new Map(),local=gate(t).local;
  for(const part of outputs){
   const fact=gate(part);
   if(local){fact.local=true;fact.publicRead=false;}
   mandatory.set(part,fact);
   if(fact.proof)rules.push({origin:'user',for:part,
    need:fact.compare?'决策对象与可比较的实际依据':'与委托相符的原始资料',effect:part.slice(0,180),
    test:fact.compare?'核对每个对象的依据与相同口径，材料不全时不选胜者':'核对来源并逐字校验引用',...fact,
    quote:part.includes(fact.quote)?fact.quote:part});
  }
  return {outputs,rules,mandatory,local,separator:s=>!s.replace(/[，,。；;、\s]/g,'').replace(/^(?:同时|并且|以及|然后|还要|还有|再|并|与|和|或是)$/,''),
   dependsOnPrevious:s=>/^(?:据此|由此|以上述|根据(?:前述|上述|此|它)|用上述|沿用(?:上|前)|承接上|在此基础)/.test(s),
   directEvidence:(quote,part)=>part.includes(quote)&&!optional.test(quote)&&!noEvidence(quote)&&
    !/(?:创作|文案|故事|假设|虚构|假想|模拟|示例|邀请|比喻|不用|不要|不需|不必|禁止|无需)/.test(quote)&&
    !part.split(/[，。；;！,\n]/).some(s=>s.includes(quote)&&optional.test(s))&&
    !(gate(part).optional&&!gate(part).proof),
   requiresPrior:s=>/(?:基于|以上|上述|上面|据此|根据(?:前述|此|它)|前一|沿用|承接|在此基础|接着|再将|并把)/.test(s),limits:{maxCalls:settings.maxCalls,maxNodes:settings.maxNodes},
   restrictions:list(c.excludedRequests),inputs:list(goal.attachments).map(f=>({id:f.id,kind:f.kind,version:f.version})),
   necessary:(quote,part)=>part.includes(quote)&&!optional.test(quote)&&!noEvidence(quote)&&(askData.test(quote)||inquiry.test(quote))&&
    !part.split(/[，。；;！,\n]/).some(s=>s.includes(quote)&&optional.test(s))&&
    !(gate(part).optional&&!gate(part).proof)&&!/示例|举例|假设|虚构|不需要/.test(quote)&&(/必须|核对|核实|基于|根据|原文|引用|真实|统计|时效|最新|验证/.test(quote)||gate(quote).proof)};
 }
 // Preserve the request for a real side effect even if an invalid planner
 // response loses the operation. A promise in prose is never its receipt.
 const operation=q=>!/(?:仅|只)(?:需|要)?(?:写|起草|规划|建议|模拟)|(?:不|勿|不要|无需|不得)(?:实际|真实|帮我|现在|直接)?(?:提交|发布|执行|推送|发送|下单|支付|转账|付款|预约|上传|删除|导出)/.test(q)&&
  /(?:^|[，,。；;！\s]|还要|并且|然后|同时|再|并|请|帮我|直接|立即|实际|自动)(?:下单|支付|付款|转账|上传(?:到|至|文件)|预约(?:到|在|今天|明天)|发送(?:给|到|邮件)|发布(?:到|至)|导出(?:成|为|文件)|删除(?:文件|账号|全部))|(?:把|将).{1,40}(?:发给|发送至|发布到|提交到|删除)/.test(q);
 function adapt(goal,modelProposal,c){
  if(!modelProposal||goal.requestedTemplate||goal.initiative||c.criteria||c.decision.marketStudy||
    c.decision.inquiry?.researchRequired||c.decision.inquiry?.only||c.decision.questions?.length&&gate(c.brief).proof)return modelProposal;
  const p=modelProposal,impact=p.researchImpact,check=commission(goal,c,{}).necessary;
  if(gate(c.brief).proof||impact?.mode==='required'&&check(text(impact.requirement),c.brief)&&text(impact.effect).length>=4)return p;
  const cut=new Set(list(p.nodes).filter(n=>n?.capability==='research.compare').map(n=>n.id));
  for(const n of list(p.nodes))if(n?.capability===compose&&list(n.dependsOn).some(id=>cut.has(id))&&
   !c.requirements.some(r=>r.capability===compose&&!r.fallback))cut.add(n.id);
  return {...p,nodes:list(p.nodes).filter(n=>!cut.has(n?.id)).map(n=>Array.isArray(n?.dependsOn)?{...n,dependsOn:n.dependsOn.filter(id=>!cut.has(id))}:n),
   researchQuestions:[],investigateBeforeAction:false,checks:list(p.checks).filter(x=>x?.kind!=='comparison'&&x?.kind!=='sources')};
 }
 return {compose,verify,operation,requestedRead,specificRead,profile,specialized,selection,commission,gate,adapt};
})();
