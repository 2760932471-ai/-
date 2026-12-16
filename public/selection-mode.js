// Only invoked for a recommendation already routed by the planner. The goal
// may constrain price or category without asking us to prove a market size.
export function qualitativeGoal(text,plan){
 if(plan?.evidenceStandard==='strict'||typeof text!=='string'||!text.trim())return false;
 const ask=text.replace(/\s+/g,'').replace(/(?:不需要|不必|不用|无需|不要求|不要)(?:提供|做|给出|计算)?(?:定量|量化|具体数字|精确数据|全量|完整数据|逐日|统计数据|交叉验证|销量预测)(?:分析)?/g,'');
 const coverage=/逐日|逐天|按日|每日|每天|日报|按天|分日|初始化|入库|全量|全表|整表|全榜|逐条|逐行|读完|遍历|重新采集|(?:所有|全部)(?:页|记录|商品|数据|行)|完整(?:的)?(?:采集|读取|数据|报表|明细|榜单|排名)/;
 const measurement=/定量|量化|精确|同比|环比|增幅|增长率|市场规模|统计(?:出|每|各|销量|成交|销售|数量)|(?:计算|预测|测算|估算|证明|核实|核算|验证).{0,12}(?:销量|利润|增长|毛利|成本|金额|占比|转化|成交|回报)|(?:销量|成交额|销售额|销售量|毛利率|占比|转化率).{0,4}(?:多少|具体|明细|预测|对比|排名)|至少.{0,6}(?:条|行|款|家|份|个样本)|(?:top|前)[一二三四五六七八九十百\d]+/i;
 const commitment=/交叉(?:验证|核验|分析|核对)|多源验证|跨站核验|下单|采购交接|采购决策|采购数量|备货量|报价单|产品策划/;
 return !coverage.test(ask)&&!measurement.test(ask)&&!commitment.test(ask);
}

export function canReassessSelection(g){
 const f=g?.flow,d=f?.plan?.dispatch,p=d?.muyajuProcess;
 if(g?.mode!=='flow'||g.stage!=='review'||g.paused||g.initiative||f?.refreshNodes?.length||!p?.research||p.qualitative||
    !f.supervision||f.supervision.verdict?.state!=='partial'||d.planning||d.mixedSourcing||!qualitativeGoal(g.text,p.research))return false;
 const nodes=f.nodes||[],decision=nodes.find(n=>n.capability==='analysis.opportunity');
 if(!decision?.runId||!nodes.every(n=>n.status==='succeeded')||!nodes.some(n=>n.capability==='result.compile'))return false;
 const ids=new Set(nodes.flatMap(n=>n.artifactIds||[]));
 const files=(g.artifacts||[]).filter(a=>ids.has(a.id)&&a.version===g.version&&a.status!=='superseded'&&
  nodes.some(n=>n.runId===a.runId&&n.artifactIds?.includes(a.id)));
 return files.some(a=>a.skillId&&a.verifiedQuotes&&!a.partial&&a.citations?.length)&&
  !files.some(a=>a.status==='revision_requested'||a.opportunity&&a.status==='accepted');
}
