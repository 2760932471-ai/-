import {privateWebSubject, requestedWebUrls, requestParts, workspaceSourcesOnly} from '../../public/goal-language.js';
import {cleanOffers, isSourcingQuery, matchesSourcingQuery, respectsSourcingSpecs} from '../../public/sourcing.js';
import {withAttachmentMaterial} from '../../public/task-attachment-context.js';
import {validateToolArguments} from '../connectors-mcp.js';
import {bm25, chunkText} from '../knowledge-retrieval.js';
import {webpageURL} from '../public-web-transport.js';
import {executeGeneral} from '../workforce/general-skills.js';
import {classifyFlowFailure} from './failure.js';
import {bindInputs} from './capability-contracts.js';
import {runDerived} from './derived-method.js';

const unavailable = (reason, failureKind = 'missing_input') => ({
  status:'needs_input', failureKind, summary:reason, missing:[reason], artifacts:[]
});

function evidenceResult(summary, evidence, structuredContent, extras = {}) {
  return {
    status:'succeeded', summary, missing:[], structuredContent,
    artifacts:[{title:summary, evidence, body:JSON.stringify(structuredContent, null, 2)}],
    ...extras
  };
}

function scopedEvidence(goal, observations) {
  return observations.filter(row => row.goalId === goal.id && row.goalVersion === goal.version);
}

function sourcePolicy(goal) {
  const contract = goal.flow?.plan?.contract || goal.flow?.exploration?.contract;
  const {requested, excluded} = requestParts(goal.text);
  return {contract, workspaceOnly:contract?.decision?.sources === 'workspace' || workspaceSourcesOnly(requested, excluded)};
}

function allowedSearch(query) {
  return typeof query === 'string' && query.trim().length > 0 && query.length <= 180 &&
    !privateWebSubject(query) && !/[\u0000-\u001f<>{}]|https?:\/\/|\b(?:bearer\s+|sk-|gh[pousr]_|github_pat_)\S+/iu.test(query);
}

function checkedPage(value) {
  try { return webpageURL(value).href; } catch { return ''; }
}

function authorizedPage(goal, value, observations) {
  const url = checkedPage(value);
  if (!url) return '';
  const authorized = requestedWebUrls(goal.text);
  for (const obs of observations) {
    if (obs.factType === 'web.lead') authorized.push(obs.fields?.url || obs.url);
  }
  return authorized.some(candidate => candidate && checkedPage(candidate) === url) ? url : '';
}

// Only extracted text from this goal is eligible. Table data is analyzed via
// table.profile, which preserves original columns and per-file source names.
function attachmentHits(goal, query) {
  const rows = [];
  for (const file of goal.attachments || []) {
    if (file.kind !== 'document' || !file.id || !file.text?.trim()) continue;
    const text = file.text.slice(0, 80000);
    for (const chunk of chunkText(text).chunks) {
      rows.push({
        id:file.id + ':' + chunk.ordinal, title:file.name, text:chunk.text,
        source:'任务附件 · ' + file.name, attachmentId:file.id, revision:goal.version
      });
    }
  }
  return bm25(query, rows).slice(0, 3);
}

async function collect(context, query) {
  const {goal, knowledge} = context;
  const attached = attachmentHits(goal, query);
  let recall;
  const limitations = [];
  if (knowledge && goal.knowledge?.baseIds?.length) {
    await context.charge('knowledge.search');
    try {
      recall = await knowledge.search({...goal.knowledge, mode:'bm25', query, sku:'', topK:Math.min(5, goal.knowledge.topK || 5)});
    } catch (error) {
      if (!attached.length) throw error;
      limitations.push('本次知识库查询未取得有效回执，仅引用本任务附件。');
    }
  } else {
    await context.charge('evidence.collect');
  }
  const records = [...(recall?.hits || []), ...attached];
  if (!records.length) return unavailable('当前知识范围和已提取的任务附件中没有命中该问题。');
  // Keep the KB snapshot for revision checks and save attachments alongside
  // its rows; both sources remain tied to this goal.
  return evidenceResult('已找到 ' + records.length + ' 段可核对资料', '授权知识库与本任务附件', {records}, {recall, missing:limitations});
}

async function webProbe(context, inputs, query, observations) {
  const {goal, node, skillWeb} = context;
  const searching = node.capability === 'web.search';
  const fn = searching ? skillWeb?.search : skillWeb?.read;
  if (!fn) return unavailable('当前未接入网页查询或正文读取能力。', 'unavailable');
  const arg = searching ? query : authorizedPage(goal, inputs.url, observations);
  if (searching ? !allowedSearch(arg) : !arg) {
    return unavailable(searching ? '公开检索词超出允许范围。' : '没有可对应到用户请求或本任务搜索回执的公开网址。', 'authorization');
  }
  let exhausted = false;
  const reserve = async kind => {
    try { await context.charge(kind); return true; } catch (error) {
      if (error.failureKind !== 'budget') throw error;
      exhausted = true;
      return false;
    }
  };
  if (!skillWeb.managesProbeBudget) await context.charge(node.capability);
  const value = await fn.call(skillWeb, arg, skillWeb.managesProbeBudget ? {reserveCall:reserve} : {});
  if (exhausted) return unavailable('试验调用预算已用完。', 'budget');
  if (searching) {
    const sources = [];
    for (const hit of Array.isArray(value) ? value : []) {
      if (!hit.title || !hit.url || !checkedPage(hit.url) || sources.some(row => row.url === hit.url)) continue;
      sources.push({title:String(hit.title).slice(0, 180), url:hit.url, snippet:String(hit.snippet || '').slice(0, 500)});
      if (sources.length === 5) break;
    }
    return sources.length
      ? evidenceResult('已取得 ' + sources.length + ' 条网页线索', '公开搜索', {sources}, {metrics:{query, sources}})
      : unavailable('搜索没有返回带公开来源的网址。');
  }
  if (!value?.body?.trim() || !checkedPage(value.url)) return unavailable('网页读取未取得带来源的正文。');
  const page = {url:value.url, title:value.title || new URL(value.url).hostname, text:value.body.slice(0, 6000)};
  return {
    status:'succeeded', summary:'已读取网页片段', missing:[], structuredContent:{pages:[page]},
    artifacts:[{title:page.title, body:page.text, evidence:page.url,
      reading:{requestedUrl:arg, characters:value.body.length}}]
  };
}

async function offerProbe(context, query, contract) {
  const {offerSearch} = context;
  if (!offerSearch) return unavailable('未接入公开报价查询。', 'unavailable');
  const specs = contract?.criteria;
  if (!allowedSearch(query) || !isSourcingQuery(query, specs) || !respectsSourcingSpecs(specs?.query, query) || (specs?.literalQuery && specs.query !== query)) {
    return unavailable('采购试验关键词未满足目标搜索范围或原始规格。', 'authorization');
  }
  await context.charge('sourcing.1688');
  const offers = cleanOffers(await offerSearch(query), offer => matchesSourcingQuery(offer, query)).slice(0, 5);
  if (!offers.length) return unavailable('本轮没有找到规格匹配且可追溯的公开报价。');
  return evidenceResult('已取得 ' + offers.length + ' 份采购报价', '1688 公开报价 · ' + query, {quotes:offers}, {offers});
}

function profitProbe(inputs, observations) {
  const {sku, unit, price, expense, retail} = inputs;
  if (!sku || !unit || ![price, expense, retail].every(v => Number.isFinite(v) && v >= 0)) {
    return unavailable('单件核算缺少可对齐的 SKU、计价单位、进货价、费用或零售价。');
  }
  const compatible = observations.filter(({fields}) => fields?.sku === sku && fields.unit === unit && fields.currency === 'CNY');
  for (const key of ['price', 'expense', 'retail']) {
    if (!compatible.some(row => row.fields[key] === inputs[key])) return unavailable('单件核算需要同一 SKU、币种和计价单位的真实回执。');
  }
  const comparison = {sku, unit, currency:'CNY', price, expense, retail,
    unitContribution:Math.round(retail * 100 - price * 100 - expense * 100) / 100};
  return evidenceResult('已按已核实的单件口径测算收益', '本次同口径报价与费用回执', {comparison});
}

export async function executeProbe({
  goal, node, inputs = {}, definition, observations = [], reserveCall,
  knowledge, skillWeb, offerSearch, skillCall, capabilities
}) {
  const {contract, workspaceOnly} = sourcePolicy(goal);
  const id = node.capability;
  if (contract?.excludedCapabilities?.includes(id)) return unavailable('用户已排除该项能力。', 'authorization');
  const external = id.startsWith('web.') || id.startsWith('connector_tool_') || id === 'sourcing.1688';
  if (workspaceOnly && external) return unavailable('本任务仅允许使用工作空间资料。', 'authorization');
  const query = String(inputs.query ?? node.query ?? '').trim();
  const scoped = scopedEvidence(goal, observations);
  const charge = async kind => {
    if (!reserveCall || !await reserveCall(kind)) {
      throw Object.assign(Error('试验调用预算已用完。'), {failureKind:'budget'});
    }
  };
  const context = {goal, node, knowledge, skillWeb, offerSearch, charge};
  try {
    if (id === 'evidence.collect') return await collect(context, query || goal.text);
    if (id === 'web.search' || id === 'web.read') return await webProbe(context, inputs, query, scoped);
    if (id === 'sourcing.1688') return await offerProbe(context, query, contract);
    if (id === 'sourcing.profit') {
      await charge(id);
      return profitProbe(inputs, scoped);
    }
    if (id === 'table.profile' || id === 'document.outline') {
      await charge(id);
      const material = withAttachmentMaterial(id, {...goal.skillData, goal:goal.text}, goal.attachments);
      return executeGeneral(id, material);
    }
    if (id.startsWith('derived_')) {
      const catalog = typeof capabilities === 'function' ? capabilities() : capabilities;
      const current = catalog?.find(row => row.id === id);
      if (current?.type !== 'derived' || !current.recipe || current.readOnly !== true || current.blockers?.length ||
          !Number.isSafeInteger(current.revision) || current.revision !== node.connectorRevision) {
        return unavailable('本地计算能力的版本与任务计划不符。', 'unavailable');
      }
      if (node.query || Object.keys(node.toolInput || {}).length || !Object.keys(node.inputBindings || {}).length ||
          Object.keys(inputs).some(key => !Object.hasOwn(node.inputBindings, key))) {
        return unavailable('本地计算能力的入参必须来自已取得的字段回执。', 'invalid_result');
      }
      const args = bindInputs(node, scoped, {definition:current, goalId:goal.id, goalVersion:goal.version});
      await charge(id);
      return runDerived(current, args);
    }
    if (id.startsWith('connector_tool_')) {
      const catalog = typeof capabilities === 'function' ? capabilities() : capabilities;
      const current = catalog ? catalog.find(row => row.id === id) : definition;
      if (!current || current.id !== id || current.type !== 'connector' || current.readOnly !== true ||
          current.blockers?.length || !Number.isSafeInteger(current.revision) || node.connectorRevision !== current.revision || !skillCall) {
        return unavailable('当前只读连接器版本或授权不符合计划。', 'authorization');
      }
      const args = validateToolArguments(inputs, current.inputSchema);
      await charge(id);
      return await skillCall(id, args, {revision:current.revision});
    }
    return unavailable('当前试验执行器缺少该能力。', 'unavailable');
  } catch (error) {
    const kind = classifyFlowFailure(error);
    if (kind === 'budget') return unavailable('试验调用预算已用完。', kind);
    return unavailable('本次试验未取得有效结果，请根据运行状态选择其他取证路径。', kind);
  }
}
