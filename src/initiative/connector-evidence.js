import {createHash} from 'node:crypto';
import {validateToolArguments} from '../connectors-mcp.js';
import {evidenceText} from './evidence.js';

const toolId = def=>'connector:' + def.id + '@' + def.revision;
const digest = value=>createHash('sha256').update(value).digest('hex');
const timestamp = input=>new Date(input).getTime();

// The model needs the argument shape, not a connector's samples, server
// settings, endpoint, credential environment variable or transport metadata.
function publicSchema(shape) {
  const schema=JSON.stringify(shape,(key,value)=>{
    if (['default','examples','$comment','$schema'].includes(key)) return undefined;
    if (typeof value === 'string') return evidenceText(value,360);
    return value;
  });
  return schema && schema.length<=6500 ? JSON.parse(schema) : null;
}

export function createInitiativeConnectorReader(connectors) {
  function available() {
    return (connectors?.definitions() || []).filter(def=>def.type==='connector' && def.id!=='web.search' &&
      def.readOnly===true && def.sideEffect==='remote-declared-read-only' && !def.blockers?.length &&
      Number.isSafeInteger(def.revision) && def.inputSchema);
  }
  function descriptor(def) {
    const inputSchema=publicSchema(def.inputSchema);
    return inputSchema && {id:toolId(def),description:evidenceText(def.description || def.name,350),inputSchema};
  }
  function tools() {
    return available().map(descriptor).filter(Boolean);
  }
  function inventory({now=Date.now()}={}) {
    const result=[];
    const configs=new Map((connectors?.view()?.connectors || []).map(row=>[row.id,row]));
    for (const def of available()) {
      const config=configs.get(def.connectorId);
      const tested = config?.lastTest?.at;
      if (!tested || timestamp(tested)>timestamp(now) || !descriptor(def)) continue;
      result.push({kind:'connector_catalog', id:'catalog:'+toolId(def), title:evidenceText(config.name+' · '+def.name,180),
        source:'工作空间已启用的只读连接器',revision:def.revision,at:tested,
        excerpt:'可用资料来源。'+evidenceText(def.description,240)+'。此记录仅说明可查询的范围，业务事实须实际查询。',
        connectorId:def.connectorId,toolId:toolId(def),configRevision:def.revision});
    }
    return result;
  }
  function current(record) {
    return ['connector','connector_catalog'].includes(record?.kind) && available().some(def=>
      toolId(def)===record.toolId && def.revision===record.configRevision && def.connectorId===record.connectorId);
  }
  async function check(check,{now=Date.now(),after}={}) {
    const def=available().find(item=>toolId(item)===check?.tool);
    if (!def || !descriptor(def) || typeof check.query!=='string' || check.query.length>4000) return [];
    const at=timestamp(now);
    if (!Number.isFinite(at) || after!=null && !(at>timestamp(after))) return [];
    let args;
    try { args=validateToolArguments(JSON.parse(check.query),def.inputSchema); }
    catch { throw new Error('调查连接器参数与当前工具定义不符'); }
    const result=await connectors.invoke(def.id,args,{revision:def.revision});
    if (result?.status!=='succeeded' || !result.artifacts?.length) return [];
    const base={kind:'connector',connectorId:def.connectorId,toolId:toolId(def),configRevision:def.revision,
      revision:def.revision,at:new Date(at).toISOString()};
    if (!current(base)) return [];
    return result.artifacts.slice(0,5).flatMap(file=>{
      const excerpt=evidenceText(file.body,1600);
      if (!excerpt) return [];
      const title=evidenceText(file.title || def.name,180);
      // Rephrasing a query or collecting the same report later is not a new measurement.
      const fingerprint=digest(file.body.replace(/\s+/gu,' ').trim());
      return [{...base,id:toolId(def)+'/'+fingerprint,title,
        source:'连接器实查 · '+evidenceText(def.name,120),excerpt}];
    });
  }
  return {tools,inventory,current,check};
}
