import {createHash} from 'node:crypto';
import {materialProblem} from '../sources.js';
import {bm25} from '../knowledge-retrieval.js';

export const evidenceTools = [
  {id: 'workspace.read', description: '按已有证据 ID 读取当前版本原文，query 填一个完整 ID。'},
  {id: 'workspace.search', description: '按 query 中的短关键词检索工作空间已授权资料，返回具有版本和来源的匹配原文。'}
];

export function evidenceText(value, limit) {
  if (typeof value !== 'string' || !value) return '';
  // Only project readable text. Configuration, original bytes and full URLs
  // (which can contain signed access parameters) are never part of a record.
  return value.replace(/https?:\/\/[^\s<>，。]+/gi,'[链接]')
    .replace(/-----BEGIN [^\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\r\n]*PRIVATE KEY-----|$)/g,'[已隐藏凭证]')
    .replace(/(?:authorization|proxy-authorization)\s*["']?\s*[:=：]\s*["']?\s*(?:bearer|basic)\s+[^\s"',;，；]+/gi,'[已隐藏凭证]')
    .replace(/(?:bearer\s+|(?:cookie|authorization|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|token|secret|password|credential|口令|密码|密钥)\s*["']?\s*[:=：]\s*["']?)[^\s"'，；;]+/gi,'[已隐藏凭证]')
    .replace(/\b(?:sk-(?:proj-)?[a-z\d_-]{16,}|gh[pousr]_[a-z\d]{20,}|github_pat_[a-z\d_]{20,})\b/gi,'[已隐藏凭证]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b/gi,'[已省略个人信息]')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim().slice(0,limit);
}

function clock(value) {
  return value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
}

// Read only from this workspace's current authorized versions. The caller may
// supply a historical clock; future revisions stay invisible during replay.
function recordsAt(data, now, after) {
  const cutoff = clock(now);
  const start = after == null ? -Infinity : clock(after);
  const records = [];
  function add(kind, key, revision, date, title, source, body, links, chunks) {
    const time = clock(date);
    if (!key || !body?.trim() || !Number.isFinite(time) || !(time <= cutoff && time > start)) return;
    records.push({id: kind + ':' + key + '@' + revision, kind, title, source, revision,
      at:new Date(time).toISOString(), body, links, chunks});
  }
  const bases = new Map((data.knowledge?.bases || []).filter(b=>b.enabled).map(b=>[b.id,b]));
  const readableDocuments=new Map();
  for (const doc of data.knowledge?.documents || []) {
    const base = bases.get(doc.baseId);
    if (!doc.enabled || !base || !(clock(doc.updatedAt)<=cutoff)) continue;
    readableDocuments.set(doc.id,doc.revision);
    add('knowledge', doc.id, doc.revision, doc.updatedAt, doc.title,
      [base.name,doc.source].filter(Boolean).join(' · '),doc.body,{documentId:doc.id,baseId:base.id},doc.chunks);
  }
  const sources = new Map((data.sources || []).map(s=>[s.id,s]));
  const readableMaterials=new Map();
  for (const material of data.materials || []) {
    const source = sources.get(material.sourceId);
    if (materialProblem(material,source,undefined,cutoff) || !(clock(material.updatedAt)<=cutoff)) continue;
    readableMaterials.set(material.id,material.revision);
    add('material',material.id,material.revision,
      material.updatedAt,material.title,source.name,material.body,{materialId:material.id,sourceId:source.id});
  }
  const recalledByRun=new Map((data.runs || []).filter(run=>run.input?.knowledgeRecall?.hits?.length)
    .map(run=>[run.id,run.input.knowledgeRecall.hits]));
  const staleHit=hit=>readableDocuments.get(hit.documentId)!==hit.revision;
  for (const goal of data.goals || []) {
    if (goal.initiative?.id) continue;
    if (goal.references?.some(ref=>readableMaterials.get(ref.id)!==ref.revision) ||
        goal.flow?.nodes?.some(node=>node.recall?.hits?.some(staleHit))) continue;
    const files = goal.artifacts || [];
    for (const file of files) {
      if (file.status !== 'accepted' || file.version !== goal.version || recalledByRun.get(file.runId)?.some(staleHit)) continue;
      const review = file.review;
      const legacy = !review && goal.stage === 'completed';
      if (!legacy && !(review?.decision === 'accept' && review.artifactId === file.id &&
          review.goalVersion === goal.version && review.artifactRevision === file.artifactRevision)) continue;
      // A historical task's last edit time is not proof of when an individual
      // file was reviewed. Include that legacy context only before effect checks.
      if (legacy && after != null) continue;
      add('artifact',goal.id + '/' + file.id,file.artifactRevision || file.version,
        review?.reviewedAt || goal.deliveryReview?.checkedAt || goal.updatedAt,
        file.title,'已验收交付 · ' + goal.text,file.summaryBody || file.body,{goalId:goal.id,artifactId:file.id});
    }
    for (const review of goal.artifactReviews || []) {
      if (review.goalVersion !== goal.version || !review.reason?.trim()) continue;
      const file = files.find(f=>f.id===review.artifactId);
      if (file) add('feedback',goal.id + '/' + review.id,review.artifactRevision,review.reviewedAt,
        file.title,'验收反馈 · ' + goal.text,review.reason,{goalId:goal.id,artifactId:file.id});
    }
  }
  return records;
}

function project(row, text, limit) {
  return {id:row.id, kind:row.kind, title:evidenceText(row.title,180), source:evidenceText(row.source,280),
    revision:row.revision, at:row.at, excerpt:evidenceText(text,limit), ...row.links};
}

export function snapshotEvidence(data,{now=Date.now(),rotation=0,limit=10,connectors=[]}={}) {
  const records = recordsAt(data,now);
  for (const connector of connectors) {
    if (connector.kind !== 'connector_catalog' || clock(connector.at) > clock(now)) continue;
    records.push({...connector,body:connector.excerpt,links:{connectorId:connector.connectorId,toolId:connector.toolId,configRevision:connector.configRevision}});
  }
  records.sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id));
  const metadata = records.map(row=>[row.id,row.at,row.source]);
  const fingerprint = createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
  const groups = new Map();
  for (const row of records) {
    if (!groups.has(row.kind)) groups.set(row.kind,[]);
    groups.get(row.kind).push(row);
  }
  // Round-robin across sources, keeping fresh items visible while periodically
  // sampling older topics. Rotation does not affect the change fingerprint.
  const count = Math.max(0,Math.min(24,Math.floor(limit)));
  const offset = Math.max(0,Math.floor(rotation));
  const seen = new Set(), sample = [];
  function include(row) {
    if (sample.length >= count || seen.has(row.id)) return;
    seen.add(row.id);
    sample.push(project(row,row.body.slice(0,900),280));
  }
  for (const group of groups.values()) include(group[0]);
  for (let i=0; i<records.length && sample.length<Math.min(count,records.length); i++) {
    for (const group of groups.values()) if (i<group.length) include(group[(offset+i)%group.length]);
  }
  return {fingerprint,records:sample};
}

function searchableRows(records) {
  const rows = [];
  for (const row of records) {
    // Reuse the existing knowledge chunks to surface matches deep in a document.
    // Search other text in windows so the cited excerpt contains the hit.
    const chunks = row.chunks?.length ? row.chunks.map(c=>c.text) : row.body.match(/[\s\S]{1,800}/gu);
    for (const text of chunks || []) {
      if (typeof text === 'string' && text.trim()) rows.push({id:row.id,title:row.title,text,record:row});
    }
  }
  return rows;
}

export function checkEvidence(data,check,{now=Date.now(),after}={}) {
  if (typeof check?.query !== 'string' || !check.query.trim()) return [];
  const records = recordsAt(data,now,after);
  if (check.tool === 'workspace.read') {
    const id = check.query.trim();
    const entity = value=>value.slice(0,value.lastIndexOf('@'));
    const row = records.find(r=>r.id===id || after!=null && /^.+@\d+$/u.test(id) && entity(r.id)===entity(id));
    return row ? [project(row,row.body,1600)] : [];
  }
  if (check.tool !== 'workspace.search') return [];
  const ranked = bm25(check.query.slice(0,500),searchableRows(records));
  const hits = new Map();
  for (const hit of ranked) {
    if (!hits.has(hit.id)) hits.set(hit.id,project(hit.record,hit.text,1600));
    if (hits.size === 6) break;
  }
  return [...hits.values()];
}

export function createEvidenceValidator(data,{now=Date.now()}={}) {
  const rows = recordsAt(data,now);
  const versions = new Map(rows.map(row=>[row.id,row.at]));
  const sourceVersions = new Map();
  for (const row of rows) {
    if (row.kind==='knowledge' || row.kind==='material') {
      sourceVersions.set(row.kind+':'+(row.links.documentId || row.links.materialId),row);
    }
  }
  const exact = record=>Boolean(record?.id && versions.has(record.id) && versions.get(record.id)===record.at);
  function historical(record) {
    if (exact(record)) return true;
    if (!record || !['knowledge','material'].includes(record.kind) || !Number.isInteger(record.revision)) return false;
    const key=record.kind+':'+(record.documentId || record.materialId);
    const current=sourceVersions.get(key);
    return Boolean(current && record.id===key+'@'+record.revision && record.revision<current.revision &&
      clock(record.at)<=clock(current.at) && (record.kind==='knowledge' ?
        record.baseId===current.links.baseId : record.sourceId===current.links.sourceId));
  }
  return Object.assign(exact,{historical});
}
