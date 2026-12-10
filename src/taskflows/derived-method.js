// Workspace calculations use a finite arithmetic language. All values at run time
// are supplied by the caller's evidence binder. A recipe has no access to services.
import {createHash} from 'node:crypto';

const operators = new Map([
  ['add', (a,b) => a + b], ['subtract', (a,b) => a - b],
  ['multiply', (a,b) => a * b], ['divide', (a,b) => a / b],
  ['min', Math.min], ['max', Math.max]
]);
const validName = value => typeof value === 'string' && /^[a-z][a-zA-Z0-9_]{0,39}$/.test(value) &&
  !['constructor','prototype','__proto__'].includes(value);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const sortedKeys = value => Object.keys(value).sort();
function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function checkedExpression(node, inputs, used, depth) {
  requireValid(object(node) && depth <= 5, '计算表达式过深或不完整');
  if (Object.hasOwn(node,'input')) {
    requireValid(Object.keys(node).length === 1 && inputs.includes(node.input), '计算表达式引用了未知输入');
    used.add(node.input);
    return {input:node.input};
  }
  if (Object.hasOwn(node,'constant')) {
    requireValid(Object.keys(node).length === 1 && Number.isFinite(node.constant), '计算常量无效');
    return {constant:node.constant};
  }
  requireValid(Object.keys(node).length === 2 && operators.has(node.op) && Array.isArray(node.args) &&
    node.args.length === 2, '计算方法只支持已登记的二元运算');
  return {op:node.op, args:node.args.map(arg => checkedExpression(arg,inputs,used,depth+1))};
}

function evaluate(node, inputs) {
  if ('input' in node) return inputs[node.input];
  if ('constant' in node) return node.constant;
  const [a,b] = node.args.map(arg => evaluate(arg,inputs));
  const result = operators.get(node.op)(a,b);
  requireValid(Number.isFinite(result), '计算结果超出数值范围或分母为零');
  return result;
}

function operands(names, values) {
  requireValid(object(values) && sortedKeys(values).length === names.length &&
    names.every(name => Object.hasOwn(values,name) && Number.isFinite(values[name])), '计算需要完整且有限的数值输入');
  return Object.fromEntries(names.map(name => [name,values[name]]));
}

function makeDefinition(raw) {
  requireValid(object(raw) && typeof raw.name === 'string' && raw.name.trim() &&
    raw.name.length <= 120 && !/[\u0000-\u001f]/.test(raw.name), '计算名称无效');
  requireValid(Array.isArray(raw.inputs) && raw.inputs.length > 0 && raw.inputs.length <= 8 &&
    raw.inputs.every(validName) && new Set(raw.inputs).size === raw.inputs.length, '计算参数无效');
  const inputs = [...raw.inputs].sort();
  const used = new Set();
  const expression = checkedExpression(raw.expression,inputs,used,0);
  requireValid(expression.op && used.size === inputs.length, '计算方法需要使用声明的输入与运算');
  requireValid(Array.isArray(raw.examples) && raw.examples.length >= 2 && raw.examples.length <= 8,
    '计算方法至少需要两个可核对的样例');
  const examples = raw.examples.map(sample => {
    const values = operands(inputs,sample?.inputs);
    const actual = evaluate(expression,values);
    requireValid(Number.isFinite(sample.expected) &&
      Math.abs(actual-sample.expected) <= Math.max(1,Math.abs(sample.expected))*1e-10, '计算样例核验失败');
    return {inputs:values,expected:sample.expected};
  });
  requireValid(new Set(examples.map(row => JSON.stringify(row.inputs))).size >= 2 &&
    new Set(examples.map(row => row.expected)).size >= 2, '计算样例缺少有区别的输入和结果');
  const name = raw.name.trim();
  const id = 'derived_' + createHash('sha256').update(JSON.stringify([name,inputs,expression])).digest('hex').slice(0,32);
  const properties = Object.fromEntries(inputs.map(key => [key,{type:'number'}]));
  return {id,name,description:name+'（依据试验回执执行计算）',revision:1,type:'derived',readOnly:true,external:false,
    inputSchema:{type:'object',required:inputs,additionalProperties:false,properties},
    outputSchema:{type:'object',properties:{value:{type:'number'}},required:['value']},
    produces:[id+'.result'],bindings:{},recipe:{inputs,expression,examples}};
}

export function prepareDerived(recipes) {
  const entries = [];
  for (const raw of (Array.isArray(recipes) ? recipes : []).slice(0,3)) {
    if (!/^calc_[a-z][a-z0-9_]{0,31}$/.test(raw?.alias || '') || entries.some(row=>row.alias===raw.alias)) continue;
    try { entries.push({alias:raw.alias,definition:makeDefinition(raw)}); }
    catch { /* The unresolved operation remains a reported compilation gap. */ }
  }
  return entries;
}

export function derivedDefinitions(data) {
  return (data.derivedMethods || []).map(row=>row.definition);
}

export function registerDerived(data, entries) {
  const registry = data.derivedMethods ??= [];
  for (const {definition} of entries) {
    if (registry.some(row => row.definition.id === definition.id)) continue;
    registry.push({definition,registeredAt:new Date().toISOString()});
  }
}

export function runDerived(definition, values) {
  requireValid(definition.type === 'derived' && definition.readOnly === true, '计算能力未注册');
  const args = operands(definition.recipe.inputs,values);
  const value = evaluate(definition.recipe.expression,args);
  return {status:'succeeded',summary:definition.name+'已完成',missing:[],structuredContent:{value},
    metrics:{value},artifacts:[{title:definition.name,body:JSON.stringify({inputs:args,value}),
      evidence:definition.name+' · 已绑定的本轮取证记录'}]};
}
