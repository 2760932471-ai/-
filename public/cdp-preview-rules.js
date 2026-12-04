const compact=value=>value.replace(/\s+/gu,' ').trim();

export function prepareCdpControls(mapping,conditions){
 if(!Array.isArray(conditions)||!conditions.length||conditions.length>32||!Array.isArray(mapping?.fields))throw Error('缺少可执行的 CDP 圈选条件或页面映射。');
 const used=new Set();
 const controls=conditions.map(({field,operator,value})=>{
  const matches=mapping.fields.filter(rule=>rule.field===field&&rule.operator===operator);
  if(matches.length!==1||typeof value!=='string'||!value.trim())throw Error('当前 CDP 尚未配置此圈选条件或运算符。');
  const rule=matches[0];
  let input=rule.input,control=value,label=value;
  if(rule.values){
   if(!Object.hasOwn(rule.values,value))throw Error('该条件值未对应到 CDP 页面选项。');
   const option=rule.values[value];
   ({control,label}=option);
   input=option.input??input;
  }
  if(typeof input!=='string'||!input.trim())throw Error('此条件尚未配置页面控件。');
  if(used.has(input))throw Error('有多个条件使用同一页面控件，请核对条件与页面映射。');
  used.add(input);
  if(typeof control!=='string'||!control||typeof label!=='string'||!label||typeof rule.appliedText!=='string'||rule.appliedText.split('{value}').length!==2)throw Error('CDP 条件回读映射无效。');
  return {input,control,text:compact(rule.appliedText.replace('{value}',()=>label)),condition:{field,operator,value}};
 });
 if(new Set(controls.map(rule=>rule.text)).size!==controls.length)throw Error('多条圈选规则对应相同的页面文字，无法逐项核对。');
 return controls;
}

export function buildExpectedAppliedRows(mapping,conditions){
 return prepareCdpControls(mapping,conditions).map(rule=>rule.text);
}
