import {createHash} from 'node:crypto';
import {discoverPublicMethod,matchStoredPublicMethod} from './public-skill-methods.js';
import {extractPublicGuideSteps} from './guide-steps.js';

const normalize = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const termsKey = terms => [...new Set((terms || []).map(normalize))].sort();

function scopeFingerprint(request) {
  const facets = request.facets.map(facet => [
    facet.id, termsKey(facet.terms), normalize(facet.guidance), normalize(facet.label)
  ]).sort((a,b) => a[0].localeCompare(b[0]));
  const scope = [normalize(request.category), normalize(request.query), termsKey(request.subjectTerms),
    termsKey(request.techniqueTerms), normalize(request.scopeKey), termsKey(request.conditions), facets];
  // Scope text can contain internal vocabulary. Persist only the fingerprint.
  return createHash('sha256').update(JSON.stringify(scope)).digest('hex');
}

function sourceIdentity(url) {
  const location = new URL(url);
  // GitHub registry hits use immutable permalinks. Group a newly verified revision
  // of the same manifest with its previous entry, even when its commit changed.
  if (location.hostname === 'raw.githubusercontent.com') {
    location.pathname = location.pathname.replace(/^(\/[^/]+\/[^/]+\/)\b[a-f0-9]{40}\//i,'$1@commit/');
  }
  return location.href;
}

function lookup(data, key, includeGuideSteps) {
  for (const entry of data.discoveredSkills || []) {
    const scope = entry.scopes.find(scope => scope.key === key);
    if (scope) return {
      id:entry.id, name:entry.name, sourceUrl:entry.sourceUrl, revision:entry.revision,
      matchedFacetIds:[...scope.matchedFacetIds], parameters:{...entry.parameters}, fromLibrary:true,
      ...(includeGuideSteps ? {evidenceSteps:scope.evidenceSteps?.slice() ?? extractPublicGuideSteps(entry.snapshot || '')} : {})
    };
  }
  return null;
}

// Keep exact scope proofs even when the workspace no longer caches an entire
// document. Full documents are inert and never returned by resolve() or list().
function retainSnapshots(library) {
  let bytes = 0, count = 0;
  const cached = library.filter(entry => entry.snapshot).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const entry of cached) {
    if (count >= 64 || bytes + entry.snapshotBytes > 4 * 1024 * 1024) {
      delete entry.snapshot;
      delete entry.snapshotBytes;
    } else {
      count++;
      bytes += entry.snapshotBytes;
    }
  }
}

function conditionsKey(request) {
  return createHash('sha256').update(JSON.stringify(termsKey(request.conditions))).digest('hex');
}

function rematch(data, request) {
  const conditions = conditionsKey(request);
  const hasTopic = request.subjectTerms?.length || request.techniqueTerms?.length;
  const entries = (data.discoveredSkills || []).filter(entry =>
    entry.snapshot && entry.scopes.some(scope => scope.conditions === conditions &&
      (hasTopic || scope.category === request.category.trim())));
  return matchStoredPublicMethod(entries, request);
}

export function createMethodLibrary({getData,transaction}) {
  const pending = new Map();

  async function findAndStore(request, services, key) {
    const archived = rematch(getData(), request);
    if (!archived && request.allowWeb === false) return null;
    const found = archived || await discoverPublicMethod(request, {...services, captureManifest:true});
    if (!found || services.signal?.aborted) return null;
    const {snapshot,...method} = found;
    return transaction(data => {
      const saved = lookup(data, key, request.includeGuideSteps);
      if (saved) return saved;
      const library = data.discoveredSkills ??= [];
      const source = sourceIdentity(method.sourceUrl);
      if (data.recordBin?.some(item => item.kind === 'library' && item.rows.some(row => row.source === source))) return null;
      let entry = library.find(item => item.source === source);
      // Another request may have verified an updated manifest since this read.
      if (archived && (!entry || entry.revision !== method.revision)) return null;
      if (!entry) {
        entry = {source, id:method.id, scopes:[]};
        library.push(entry);
      }
      if (entry.revision !== method.revision) entry.scopes = [];
      Object.assign(entry, {name:method.name, sourceUrl:method.sourceUrl, revision:method.revision,
        parameters:method.parameters, updatedAt:new Date().toISOString()});
      if (snapshot) {
        entry.snapshot = snapshot;
        entry.snapshotBytes = new TextEncoder().encode(snapshot).length;
        retainSnapshots(library);
      }
      const matched = request.facets.filter(facet => method.matchedFacetIds.includes(facet.id));
      const guide = request.includeGuideSteps ? {evidenceSteps:extractPublicGuideSteps(snapshot || entry.snapshot || '')} : {};
      entry.scopes.push({key, category:request.category.trim(), conditions:conditionsKey(request),
        ...guide, matchedFacetIds:method.matchedFacetIds, guidance:matched.map(facet => facet.guidance).filter(Boolean),
        methods:matched.map(facet => facet.label || facet.guidance || facet.id)});
      return {...method, ...guide, id:entry.id, fromLibrary:!!archived};
    });
  }

  async function resolve(request, services={}) {
    if (!request || typeof request.category !== 'string' || !request.category.trim() ||
        typeof request.query !== 'string' || !request.query.trim() || !request.facets?.length) return null;
    const key = scopeFingerprint(request);
    if (services.signal?.aborted) return null;
    const saved = lookup(getData(), key, request.includeGuideSteps);
    if (saved) return saved;
    // An offline request cannot join a network operation, and an individual
    // caller's cancellation must not affect other callers in the workspace.
    if (request.allowWeb === false || services.signal) return findAndStore(request, services, key);
    const pendingKey = request.includeGuideSteps ? key + ':guide' : key;
    if (!pending.has(pendingKey)) {
      pending.set(pendingKey, findAndStore(request, services, key).finally(() => pending.delete(pendingKey)));
    }
    return pending.get(pendingKey);
  }

  function list() {
    return (getData().discoveredSkills || []).map(entry => ({
      id:entry.id, name:entry.name, sourceUrl:entry.sourceUrl, revision:entry.revision, updatedAt:entry.updatedAt,
      categories:[...new Set(entry.scopes.map(scope => scope.category))],
      methods:[...new Set(entry.scopes.flatMap(scope => scope.methods))],
      guidance:[...new Set(entry.scopes.flatMap(scope => scope.guidance || []))]
    })).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
  }
  return {resolve,list};
}
