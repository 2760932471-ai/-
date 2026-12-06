import {requestParts, workspaceSourcesOnly} from '../../public/goal-language.js';
import {discoverPublicMethod} from './public-skill-methods.js';

const evidence = {
  id: 'evidence', terms: ['source attribution', 'cite sources', 'evidence', '证据', '可追溯'],
  guidance: '为每项判断标明对应的业务数据来源。'
};
const alternatives = {
  id: 'alternatives', terms: ['decision criteria', 'trade-offs', 'decision matrix', '决策矩阵', '比较维度'],
  guidance: '按相同维度比较各备选，给出改变推荐的条件。'
};
const uncertainty = {
  id: 'uncertainty', terms: ['sensitivity analysis', 'uncertainty', 'confidence interval', '敏感性分析', '置信区间'],
  guidance: '说明结论对关键假设的敏感程度；如果样本或数据不足，说明影响。'
};
const general = {id:'evidence-review', name:'证据核对', terms:['evidence-based analysis','evidence review','证据核对'], facets:[evidence, uncertainty]};
const methods = [
  {id:'cohort', name:'留存队列分析', pattern:/队列分析|留存分析|留存率|cohort analysis|cohort retention/i, lookup:true,
    terms:['cohort analysis','retention cohort','cohort','队列分析','留存分析'],
    facets:[
      {id:'cohort-entry',terms:['cohort definition','cohort entry','acquisition date','cohort grouping','分群起点','首次购买','首次事件'],guidance:'按同一首次事件和起始周期分组，标明各组基数。'},
      {id:'retention-window',terms:['retention window','retention rate','observation window','留存率','观察窗口'],guidance:'用相同观察窗口计算各组留存率，单列尚未走满周期的样本。'}
    ]},
  {id:'ab-test', name:'对照实验分析', pattern:/A\s*[/／]\s*B\s*(?:测试|实验|test)|随机对照|对照实验/i, lookup:true,
    terms:['controlled experiment','A/B testing','A/B test','随机对照','对照实验'],
    facets:[
      {id:'randomization',terms:['random assignment','randomization','random allocation','随机分组','随机分配'],guidance:'核对分组和样本来源，标明可比性及可能的混杂因素。'},
      {id:'effect',terms:['effect size','confidence interval','sample size','效应量','置信区间','样本量'],guidance:'比较实验组与对照组的指标差异，同时报告样本量和能支持的不确定性范围。'}
    ]},
  {id:'forecast', name:'时间序列预测', pattern:/需求预测|销量预测|时间序列|time[ -]series forecast/i, lookup:true,
    terms:['time series','demand forecasting','时间序列','需求预测'],
    facets:[
      {id:'backtest',terms:['backtesting','backtest','rolling origin','滚动回测','回测'],guidance:'用历史时间窗口回测，确保训练数据早于评估期间。'},
      {id:'baseline',terms:['naive forecast','seasonal naive','seasonal baseline','季节性基线','基准预测'],guidance:'给出可解释的基准预测，并比较误差和适用的预测跨度。'}
    ]},
  {id:'options', name:'备选方案比较', pattern:/方案比较|比较|对比|权衡|二选一|选型|trade-?offs?|decision matrix/i,
    terms:['decision analysis','decision matrix','决策分析','决策矩阵'],facets:[alternatives,uncertainty]},
];

// The only outbound text is built from the public vocabulary above.
export async function selectAnalysisSkill(goal, web) {
  const {requested,excluded}=requestParts(goal.text);
  const method=methods.find(item=>item.pattern.test(requested))||general;
  const contract=goal.flow?.plan?.contract;
  const localOnly=contract?.decision?.sources==='workspace'||workspaceSourcesOnly(requested,excluded);
  const seekPublic=Boolean(method.lookup||contract?.analysisMethodRequest);
  const request={category:'经营分析',scopeKey:method.id,query:method.terms[0]+' analytic methodology SKILL.md',
    facets:method.facets,subjectTerms:method.terms,allowWeb:seekPublic&&!localOnly};
  let found;
  if(web?.resolveMethod) found=await web.resolveMethod(request);
  else if(request.allowWeb&&web?.search&&web?.read) found=await discoverPublicMethod(request,web);
  if(found){
    const selected=method.facets.filter(facet=>found.matchedFacetIds.includes(facet.id));
    return {id:found.id,name:found.name,source:'web',sourceUrl:found.sourceUrl,revision:found.revision,fromLibrary:!!found.fromLibrary,
      reason:found.fromLibrary?'从工作空间技能库复用'+method.name+'的方法要点。':'已读取技能正文，匹配'+method.name+'的方法要点。',
      guidance:selected.map(f=>f.guidance).join('')};
  }
  return {id:'analysis.'+method.id,name:method.name,source:'local',revision:'1',
    reason:localOnly?'任务限定本地资料，选用本地分析方法。':seekPublic?'未取得适配的公开方法，采用本地分析方法。':'本地方法覆盖当前分析任务。',
    guidance:method.facets.map(f=>f.guidance).join('')};
}
