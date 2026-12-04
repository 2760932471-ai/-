export const cdpFieldLabels={
 tag:'会员标签', purchaseCategory:'购买品类', purchaseWindowDays:'购买时间范围',
 spendMetric:'消费金额口径', spendCategory:'消费统计品类', spendWindowDays:'消费统计期间',
 spendAmount:'累计消费金额', inactiveCategory:'未购统计品类', inactiveDays:'未购时间范围'
};
export const cdpOperatorLabels={eq:'等于',gt:'大于',gte:'大于等于',lt:'小于',lte:'小于等于'};
export function isCdpFieldOperator(field,operator){
 return Object.hasOwn(cdpFieldLabels,field)&&(field==='spendAmount'?Object.hasOwn(cdpOperatorLabels,operator):operator==='eq');
}
export function formatCdpConditions(conditions){
 return conditions.map(({field,operator,value})=>{
  let label=value;
  if(field==='spendMetric')label=({netPaid:'净实付金额',orderTotal:'订单原价'})[value]||value;
  else if(field.endsWith('Days'))label=value==='all'?'全部历史':'最近 '+value+' 天';
  else if(field.endsWith('Category')&&value==='all')label='所有品类';
  else if(field==='spendAmount')label=value+' 元';
  return (cdpFieldLabels[field]||field)+' '+(cdpOperatorLabels[operator]||operator)+' '+label;
 }).join('\n');
}
