import {createHash} from 'node:crypto';
import {webpageURL} from '../public-web-transport.js';

const manifestPath = /\/skill\.md$/i;
const maxReads = 6;

function manifestLocations(hit) {
  let url;
  try { url = webpageURL(hit?.url); } catch { return []; }
  if (url.hostname === 'github.com') {
    const blob = url.pathname.match(/^\/([\w.-]+)\/([\w.-]+)\/(blob|tree)\/(.+)$/);
    if (!blob) return [];
    const [, owner, repo, type, path] = blob;
    const raw = `https://raw.githubusercontent.com/${owner}/${repo}/${path.replace(/\/$/, '')}`;
    if (type === 'tree') return [raw + '/SKILL.md', raw + '/skill.md'];
    return manifestPath.test(path) ? [raw] : [];
  }
  if (url.hostname === 'skills.sh') {
    const match = url.pathname.match(/^\/([\w.-]+)\/([\w.-]+)\/([\w-]+)\/?$/);
    if (!match) return [];
    const [, owner, repo, name] = match;
    const raw = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD`;
    return [`${raw}/skills/${name}/SKILL.md`, `${raw}/skills/${name}/skill.md`, `${raw}/${name}/SKILL.md`, `${raw}/SKILL.md`];
  }
  if (!manifestPath.test(url.pathname)) return [];
  if (url.hostname === 'gitlab.com') url.pathname = url.pathname.replace('/-/blob/', '/-/raw/');
  return [url.href];
}

function normalized(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[-_‐‑–—]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function hasTerm(text, term) {
  if (typeof term !== 'string' || !term.trim() || term.length > 100) return false;
  const needle = normalized(term);
  const index = text.indexOf(needle);
  if (index === -1) return false;
  if (!/[a-z0-9]/.test(needle)) return true;
  // Match “ring” in “gold ring”, but not in “hearing” or “steering”.
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp((/^[a-z0-9]/.test(needle) ? '(?<![a-z0-9])' : '') + escaped +
    (/[a-z0-9]$/.test(needle) ? '(?![a-z0-9])' : '')).test(text);
}

const negation = /\b(?:avoid|without|never|not|don't|do not)\b|禁止|不要|避免|不建议|不适用|不推荐/i;
const specifications = [
  ['cameraAngleDegrees', /(?:camera angle|shooting angle|俯拍角度|拍摄角度|机位俯角)\s*[:：=]?\s*(\d{1,3})\s*(?:°|度|degrees?\b)/i, 0, 90],
  ['lightAngleDegrees', /(?:light(?:ing)? angle|主光角度|布光角度)\s*[:：=]?\s*(\d{1,3})\s*(?:°|度|degrees?\b)/i, 0, 180],
  ['subjectCoveragePercent', /(?:subject coverage|frame coverage|主体占比|主体占画面(?:比例)?)\s*[:：=]?\s*(\d{1,3})\s*%/i, 10, 95],
  ['focalLengthMm', /(?:focal length|镜头焦距|焦距)\s*[:：=]?\s*(\d{1,3})\s*(?:mm\b|毫米)/i, 14, 200],
];

function groundedParameters(sentences) {
  const parameters = {};
  for (const [field, pattern, low, high] of specifications) {
    const values = new Set();
    for (const sentence of sentences) {
      const match = pattern.exec(sentence);
      if (!match) continue;
      const value = Number(match[1]);
      const following = sentence.slice(match.index + match[0].length);
      if (value >= low && value <= high && !/^\s*(?:[–—~～-]|至|到|to\s)\s*\d/i.test(following)) values.add(value);
    }
    if (values.size === 1) parameters[field] = [...values][0];
  }
  return parameters;
}

function proseSentences(markdown) {
  const prose = [];
  let fence = '';
  for (const line of markdown.split('\n')) {
    const trim = line.trimStart();
    if (fence) {
      if (trim.startsWith(fence) && trim.slice(fence.length).replaceAll(fence[0], '').trim() === '') fence = '';
      continue;
    }
    const marker = trim.match(/^(`{3,}|~{3,})/);
    if (marker) { fence = marker[0]; continue; }
    prose.push(line);
  }
  const text = prose.join('\n').replace(/<!--[\s\S]*?(?:-->|$)|<[^<>\n]{1,1200}>/g, ' ')
    .replace(/\]\([^()\n]*\)|https?:\/\/[^\s)]+/g, ' ');
  return text.normalize('NFKC').split(/[\n。！？;；]+|(?<=[.!?])\s+/)
    .filter(line => line.trim() && !negation.test(line));
}

function verifiedCandidate(page, requestedUrl, facets, subjectTerms, techniqueTerms, expectedName) {
  if (typeof page?.body !== 'string' || page.body.length > 128000) return null;
  let url;
  try { url = webpageURL(page.url); } catch { return null; }
  if (!manifestPath.test(url.pathname) || url.origin !== new URL(requestedUrl).origin) return null;
  const document = page.body.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const header = document.match(/^---[ \t]*\n([\s\S]{1,8000}?)\n---[ \t]*(?:\n|$)/);
  if (!header || !/^description:[ \t]*\S/m.test(header[1])) return null;
  const name = header[1].match(/^name:[ \t]*["']?([\p{L}\p{N}][\p{L}\p{N}._ -]{0,63})["']?[ \t]*$/mu)?.[1].trim();
  if (!name || (expectedName && expectedName.toLowerCase() !== name.toLowerCase())) return null;
  const description = header[1].match(/^description:[ \t]*(.*(?:\n[ \t]+[^\n]*)*)/m)?.[1] || '';
  const sentences = proseSentences(document.slice(header[0].length));
  const text = normalized(sentences.join('\n'));
  if (text.length < 25) return null;
  if (techniqueTerms.length && !techniqueTerms.some(term => hasTerm(text, term))) return null;
  const heading = normalized(name + ' ' + description);
  const subjects = subjectTerms.filter(term => hasTerm(heading, term) || hasTerm(text, term));
  if (subjectTerms.length && !subjects.length) return null;
  const matchedFacetIds = [...new Set(facets.filter(facet => facet.terms.some(term => hasTerm(text, term))).map(facet => facet.id))];
  if (!matchedFacetIds.length) return null;
  const digest = value => createHash('sha256').update(value).digest('hex');
  return {
    rank: [matchedFacetIds.length, subjects.filter(term => hasTerm(heading, term)).length, subjects.length],
    method: {id: 'public-' + digest(url.href).slice(0, 24), name, sourceUrl: url.href, revision: digest(page.body),
      matchedFacetIds, parameters: groundedParameters(sentences)},
  };
}

function bestCandidate(candidates) {
  const ranked = candidates.filter(Boolean).sort((a, b) =>
    b.rank[0] - a.rank[0] || b.rank[1] - a.rank[1] || b.rank[2] - a.rank[2]);
  return ranked[0]?.method || null;
}

// Reuse the same evidence checks as a live discovery. An archived document is
// eligible only if its source and original revision still match its contents.
export function matchStoredPublicMethod(entries, {facets, subjectTerms = [], techniqueTerms = []}) {
  return bestCandidate(entries.map(entry => {
    const page = {url:entry.sourceUrl, body:entry.snapshot};
    const checked = verifiedCandidate(page, page.url, facets, subjectTerms, techniqueTerms);
    return checked?.method.revision === entry.revision ? checked : null;
  }));
}

function candidatesFrom(hits, tried, limit) {
  const groups = hits.slice(0, 12).map(hit => {
    const locations = manifestLocations(hit);
    const expectedName = locations.length > 0 && new URL(hit.url).hostname === 'skills.sh'
      ? new URL(hit.url).pathname.split('/').filter(Boolean).at(-1) : null;
    return {locations, expectedName};
  });
  const targets = new Map();
  // Read direct hits before trying an alternate location for an index entry.
  for (let index = 0; index < 4 && targets.size < limit; index++) {
    for (const {locations, expectedName} of groups) {
      const url = locations[index];
      if (url && !tried.has(url) && !targets.has(url)) targets.set(url, expectedName);
      if (targets.size === limit) break;
    }
  }
  return targets;
}

async function resolveMethod({query, facets = [], subjectTerms = [], techniqueTerms = []}, {search, searchRegistry, read, captureManifest}, signal) {
  if (typeof query !== 'string' || !query.trim() || query.length > 600 || !facets.length) return null;
  const tried = new Set();
  const providers = [search, searchRegistry].filter(fn => typeof fn === 'function');
  for (const [index, provider] of providers.entries()) {
    if (signal.aborted) return null;
    let hits;
    try { hits = await provider(query, {signal}); } catch { continue; }
    if (signal.aborted) return null;
    if (!Array.isArray(hits)) continue;
    const budget = index === 0 && providers.length > 1 ? Math.floor(maxReads / 2) : maxReads - tried.size;
    const targets = candidatesFrom(hits, tried, budget);
    const candidates = await Promise.all([...targets].map(async ([url, expectedName]) => {
      if (signal.aborted) return null;
      tried.add(url);
      try {
        const page = await read(url, {signal});
        if (signal.aborted) return null;
        const checked = verifiedCandidate(page, url, facets, subjectTerms, techniqueTerms, expectedName);
        if (checked && captureManifest) checked.method.snapshot = page.body;
        return checked;
      }
      catch { return null; }
    }));
    const found = bestCandidate(candidates);
    if (found) return found;
  }
  return null;
}

export async function discoverPublicMethod(request, services) {
  const controller = new AbortController();
  const signal = services.signal ? AbortSignal.any([controller.signal, services.signal]) : controller.signal;
  const timeoutMs = Number.isFinite(services.timeoutMs) ? Math.min(12000, services.timeoutMs) : 12000;
  if (signal.aborted || timeoutMs <= 0) return null;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let notifyAbort;
  const stopped = new Promise(resolve => {
    notifyAbort = () => resolve(null);
    signal.addEventListener('abort', notifyAbort, {once:true});
  });
  try {
    return await Promise.race([stopped, resolveMethod(request, services, signal)]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', notifyAbort);
  }
}
