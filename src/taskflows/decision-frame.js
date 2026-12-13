import {requestParts} from '../../public/goal-language.js';

// Build a small set of falsifiable questions from the goal before requesting
// a plan. Only the compiler can bind a question to an executable capability.
export function decisionFrame(contract, now=new Date()){
 const {requested}=requestParts(contract.brief);
 const {decision,criteria}=contract;
 if(decision.inquiry){
  const {subject,scope,checks}=decision.inquiry;
  return {direction:'策划',subject,explore:true,tests:checks,queries:checks.map(c=>scope+' '+c.terms)};
 }
 const diagnose=/为什么|为何|原因|诊断|怎么回事|哪个环节|问题出在/.test(requested);
 const improve=/改进|提高|提升|优化|改善|降低|缩短|减少|怎么改/.test(requested);
 const market=decision.kind==='sourcing'||/卖什么|选品|试销|卖得好|适合.{0,18}卖|热销|卖的?产品/.test(requested);
 const choose=decision.kind==='comparison'||/怎么选|选哪|如何选|推荐|适合|拿主意|没(?:有)?想好|你来定/.test(requested);
 const direction=diagnose?'诊断':market?'选品':improve?'改进':choose?'选择':'调查';
 const topic=requested.split('，').map(s=>s
   .replace(/^(?:仅(?:限|用|使用)|只(?:用|使用)|根据|基于)?(?:工作空间|知识库|附件)(?:的)?(?:资料|数据)?/,'')
   .replace(/^(?:请|帮我|给我|我想|分析|看看|研究|调查|一下|如何|怎样|为什么|为何|怎么|才能|提高|改善|提升|优化|降低|减少|缩短|找一些|找一找)+/,'')
   .replace(/(?:的原因|是什么原因|怎么回事|怎么办|该怎么改|的问题)$/,'').trim())
  .filter(s=>s.length>=2&&!/未决定|你来定|没(?:有)?想好|别联网|不要联网/.test(s));
 const subject=(criteria?.query||decision.marketStudy?.subject||topic[0]||decision.subject||requested).slice(0,72);
 const genericMarket=market&&/^(?:适合)?(?:这个季节|当季|本季|现在)?(?:适合)?(?:卖|卖得好|热销|试销)(?:什么|的|得)?(?:产品|商品)?$/.test(subject);
 const searchTopic=genericMarket?'电商 消费趋势':subject;
 const tests=[];
 function check(id,question,test,terms){
  tests.push({id,question,test,terms});
 }
 const period=decision.season||(/这个季节|本季|当季|这个月|最近|当前/.test(requested)?now.getUTCFullYear()+'年'+(now.getUTCMonth()+1)+'月':'');
 const context=[period,decision.channel].filter(Boolean).join(' ');
 if(diagnose){
  check('baseline','变化在同一口径下仍然存在吗？','比较相同时段、对象和分母，剔除记录缺漏或统计规则变化。','基线 同期 口径');
  check('contrast','变化集中在哪个环节？','找到变化前后差异最大的环节，再对照未受影响的一组。若两组同步变化，先查共同因素。','环节 分组 异常 原因');
 }else if(market){
  if(!criteria||criteria.openCategory||criteria.demandGoal||decision.marketStudy?.research||/好卖|热销|卖得|近期|趋势|需求/.test(requested))check('demand','哪些方向有真实购买信号？','对齐时期与渠道，区分搜索热度、批发报价和零售成交。只见热度的方向先做试销。','零售 成交 复购 需求 品类');
  if(decision.marketStudy?.competition)check('competition','竞店在卖哪些款、卖什么价？','对照竞店款式、成交和价格带，优先核查有购买信号的细分方向。','竞店 竞品 价格带');
  if(criteria)check('viability','哪些候选符合本次采购条件？','按同规格核对进货、起订量、运费和退货成本。缺少成交或履约数据时不承诺利润。','成本 起订量 运费 退货 试销');
  else check('viability','哪些方向适合小规模验证？','先确认销售场景、首批预算与售后难度，再核实成本。','场景 成本 风险');
 }else if(improve){
  check('bottleneck','最值得先改的是哪个环节？','按环节比较耗时、损失或流失，优先核实影响最大的环节。','环节 耗时 瓶颈 反馈');
  check('control','改动会引入什么代价？','选两组相近样本，只改变一个条件，对照结果、额外成本和质量。','对照 试点 成本 质量');
 }else{
  check('alternatives',choose?'哪些备选满足硬条件？':'有哪些可核实的事实？','对照原始记录，按相同范围比较，区分可行、违反约束和证据不足。','备选 对比 原始记录');
  check('challenge','什么情况会推翻初步判断？','查找独立来源、失败案例或相反结果，确认适用边界。','失败 案例 限制 风险');
 }
 const measures=decision.criteria.slice(0,3).join('、');
 if(measures)check('constraints','如何核对'+measures+'？','按原始条件逐项核对记录，标出缺项，不用估计值代替。',measures.replaceAll('、',' '));
 const explore=diagnose||market||choose||/怎么(?:提高|提升|优化|改进|降低|改|办)|如何(?:改善|提高|提升|优化|降低|改进|缩短|减少)/.test(requested);
 const queries=tests.map(t=>[searchTopic,context,t.terms].filter(Boolean).join(' '));
 return {direction,subject,explore,tests,queries};
}
