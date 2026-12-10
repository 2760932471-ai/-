import {createHash} from 'node:crypto';
import {validateToolArguments} from '../connectors-mcp.js';
import {privateWebSubject} from '../../public/goal-language.js';

const field = type => ({type});
const query = {type:'string',minLength:1,maxLength:240};
const schema = (properties, required = Object.keys(properties)) =>
  ({type:'object', properties, required, additionalProperties:false});
const local = schema({});
const builtins = [
  ['evidence.collect','从当前任务可访问的资料中取证',false,schema({query}),'evidence',{}],
  ['web.search','检索公开网页线索',true,schema({query}),'web.lead',{}],
  ['web.read','读取公开线索对应的原始网页',true,schema({url:field('string')}),'web.page',{url:{factType:'web.lead',field:'url'}}],
  ['sourcing.1688','对已提出的商品方向核实采购报价',true,schema({query}),'sourcing.quote',{}],
  ['document.outline','读取任务中已有的文档',false,local,'document.outline',{}],
  ['table.profile','核对任务中已有的表格',false,local,'table.profile',{}],
  ['sourcing.profit','按同一商品、货币及销售单位核算单件贡献',false,schema({
    sku:field('string'),unit:field('string'),price:field('number'),expense:field('number'),retail:field('number')
  }),'sourcing.profit',{price:{factType:'sourcing.quote',field:'price'}}]
];

export function describeCapabilities(definitions = []) {
  const descriptions = builtins.map(([id,name,external,inputSchema,produces,bindings]) =>
    ({id,name,external,inputSchema,produces:[produces],bindings,readOnly:true}));
  for (const def of definitions) {
    if (def?.type==='derived' && /^derived_[a-z0-9_-]{1,96}$/i.test(def.id) &&
        def.readOnly===true && def.recipe && def.inputSchema?.type==='object' &&
        !def.blockers?.length && !descriptions.some(row=>row.id===def.id)) {
      descriptions.push({id:def.id,name:def.name,description:def.description,type:'derived',
        readOnly:true,external:false,revision:def.revision,recipe:def.recipe,inputSchema:def.inputSchema,
        produces:[def.id+'.result'],bindings:{}});
      continue;
    }
    if (!def?.id?.startsWith('connector_tool_') || def.type !== 'connector' || def.readOnly !== true ||
        def.blockers?.length || !Number.isSafeInteger(def.revision) || descriptions.some(row=>row.id===def.id)) continue;
    descriptions.push({id:def.id,name:def.name,description:def.description,external:true,
      connectorId:def.connectorId,revision:def.revision,type:'connector',readOnly:true,inputSchema:def.inputSchema,
      outputSchema:def.outputSchema, produces:[def.id+'.result'],bindings:{}});
  }
  return descriptions;
}

export const safeField = key => typeof key==='string' && key.length>0 && key.length<=128 &&
  !['constructor','prototype','__proto__'].includes(key) && !/password|authorization|secret|credential|api.?key|cookie|token|口令|密钥|密码/iu.test(key);

function plainFields(row) {
  return Object.fromEntries(Object.entries(row || {}).filter(([key,value]) =>
    safeField(key) && (typeof value==='string' && value.length<=2000 ||
    typeof value==='boolean' || typeof value==='number' && Number.isFinite(value))).slice(0,64));
}

export function sameKey(row, key) {
  return key && Object.entries(key).every(([name,value]) => safeField(name) &&
    Object.hasOwn(row.rowKey || {},name) && row.rowKey[name]===value);
}

export function bindInputs(node, observations, {goalId,goalVersion,definition} = {}) {
  if (!definition || definition.id!==node.capability) throw new Error('探查工具未登记');
  if (definition.revision!==undefined && node.connectorRevision!==definition.revision) throw new Error('工具配置版本已变化');
  const external = definition.external || definition.type === 'connector';
  const args = {...node.toolInput};
  if (node.query && Object.hasOwn(definition.inputSchema?.properties || {},'query')) args.query=node.query;
  for (const [name,binding] of Object.entries(node.inputBindings || {})) {
    if (!safeField(name) || !safeField(binding?.field)) throw new Error('取证字段无效');
    const rows=observations.filter(row => row.goalId===goalId && row.goalVersion===goalVersion &&
      row.factType===binding.factType && (!binding.fromNode || row.nodeId===binding.fromNode) &&
      (!binding.observationId || row.id===binding.observationId) &&
      (!binding.rowKey || sameKey(row,binding.rowKey)) &&
      (!external || canSendField(definition,name,row,binding.field)) &&
      Object.hasOwn(row.fields || {},binding.field));
    if (rows.length!==1) throw new Error(rows.length?'取证参数匹配多条记录，需要明确主体':'缺少与主体、来源和版本一致的取证参数');
    args[name]=rows[0].fields[binding.field];
  }
  if (external && Object.values(args).some(value => privateWebSubject(typeof value==='string'?value:JSON.stringify(value)))) {
    throw new Error('外部探查参数含有受限资料');
  }
  return validateToolArguments(args,definition.inputSchema);
}

function canSendField(def,name,row,key) {
  if (def.connectorId) return row.connectorId===def.connectorId;
  if (def.id==='web.read') return name==='url' && key==='url' && row.factType==='web.lead';
  return false;
}

const clip = (value,max) => typeof value==='string'?value.trim().slice(0,max):'';
function publicUrl(value) {
  try {
    const url = new URL(value);
    return ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function normalizeReceipt({goalId,goalVersion,node,runId,result,artifacts}) {
  if (!goalId || !Number.isSafeInteger(goalVersion) || !runId || !node?.id || result?.status!=='succeeded') return [];
  const observations=[];
  function add(type,row,path,{title,text,source,url,rowKey,connectorId,documentId,documentRevision} = {}) {
    if (observations.length>=32) return;
    const fields=plainFields(row);
    const label=clip(title,240);
    const body=clip(text,1600) || clip(JSON.stringify(fields),1600);
    if (!body || body==='{}') return;
    const id='obs-'+createHash('sha256').update(JSON.stringify([goalId,goalVersion,runId,path])).digest('hex').slice(0,20);
    if (observations.some(item=>item.id===id)) return;
    const link=publicUrl(url);
    observations.push({id,nodeId:node.id,runId,goalId,goalVersion,revision:1,factType:type,fields,
      title:label||node.objective,text:body,source:clip(source,500)||link||node.capability,
      ...(link?{url:link}:{}),rowKey:rowKey || null,fieldPath:path,
      ...(documentId?{documentId,documentRevision}:{}),...(connectorId?{connectorId,connectorRevision:node.connectorRevision}:{})});
  }
  const structured=result.structuredContent || {};
  switch(node.capability) {
  case 'evidence.collect': {
    const rows = structured.records || result.recall?.hits || [];
    rows.forEach((r,i)=>add('evidence',r,'/records/'+i,{title:r.title,text:r.text||r.excerpt,source:r.source,
      documentId:r.documentId,documentRevision:r.documentRevision||r.revision,
      rowKey:r.id?{id:r.id}:r.documentId?{documentId:r.documentId}:undefined}));
    break;
  }
  case 'web.search':
    (structured.sources||result.metrics?.sources||[]).forEach((r,i)=>{
      const url=publicUrl(r.url);
      if(url)add('web.lead',{...r,url},'/sources/'+i,{title:r.title,text:r.snippet||r.title,source:url,url,rowKey:{url}});
    });
    break;
  case 'web.read':
    for (const [i,r] of (structured.pages || (result.artifacts||[]).filter(a=>a.reading).map(a=>({url:a.evidence,title:a.title,text:a.body}))).entries()) {
      const url=publicUrl(r.url);
      if(url)add('web.page',{...r,url},'/pages/'+i,{title:r.title,text:r.text,source:url,url,rowKey:{url}});
    }
    break;
  case 'sourcing.1688':
    (result.offers||structured.quotes||[]).forEach((r,i)=>{
      const sku=r.sku||r.offerId;
      if(sku)add('sourcing.quote',{...r,sku:String(sku)},'/quotes/'+i,{title:r.title,url:r.url,rowKey:{sku:String(sku)}});
    });
    break;
  case 'sourcing.profit':
    if(structured.comparison)add('sourcing.profit',structured.comparison,'/comparison',{rowKey:{sku:structured.comparison.sku}});
    break;
  default:
    if (node.capability.startsWith('derived_')) {
      const record=structured.result && typeof structured.result==='object' ? structured.result : structured;
      if (Object.keys(plainFields(record)).length) add(node.capability+'.result',record,
        record===structured?'/':'/result',{source:node.capability});
      break;
    }
    if (node.capability.startsWith('connector_tool_') && result.remote?.connectorId && result.remote.configVersion===node.connectorRevision) {
      const opts={connectorId:result.remote.connectorId,source:result.remote.toolName};
      const type=node.capability+'.result';
      if(Object.keys(plainFields(structured)).length)add(type,structured,'/',opts);
      for (const [name,rows] of Object.entries(structured)) {
        if(!Array.isArray(rows)||!safeField(name))continue;
        rows.slice(0,32).forEach((row,i)=>{
          if(!row || typeof row!=='object' || Array.isArray(row))return;
          const keys=Object.keys(plainFields(row)).filter(k=>/^(?:id|sku|url|[A-Za-z]+Id)$/u.test(k));
          const rowKey=keys.length?Object.fromEntries(keys.map(k=>[k,row[k]])):null;
          add(type,row,'/'+name.replaceAll('~','~0').replaceAll('/','~1')+'/'+i,{...opts,rowKey});
        });
      }
    }
    if (!observations.length) {
      (artifacts || result.artifacts || []).forEach((a,i) => add(['document.outline','table.profile'].includes(node.capability)?node.capability:node.capability+'.excerpt',{},'/artifacts/'+i,
        {title:a.title,text:a.body,source:a.evidence,url:a.evidence}));
    }
  }
  return observations;
}
