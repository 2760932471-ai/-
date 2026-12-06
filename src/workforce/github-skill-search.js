// Search using public subject words supplied by the router. A repository or a
// filename is only a candidate; the caller still has to read the skill itself.
const api = 'https://api.github.com';
const ignored = new Set(['skill','skills','md','commercial','product','detail','analytic','methodology','github','in','or','and']);
const groups = [
  ['photography','photographic','photo','photographer','imagery','packshot'],
  ['apparel','garment','clothing','fashion'],
  ['jewelry','jewellery','gemstone'],
  ['analysis','analytical','analytics'],
];
const words = value => String(value || '').toLowerCase().normalize('NFKC').match(/[\p{L}]+/gu) || [];
const sha = value => /^[a-f\d]{40}$/.test(value || '');
function matchingWords(text, terms) {
  const present = new Set(words(text));
  return terms.filter(term => present.has(term) || groups.some(group => group.includes(term) && group.some(word => present.has(word)))).length;
}

async function repoManifests(repo, terms, readJSON) {
  const archive = api+'/repos/'+repo.full_name;
  const commits = await readJSON(archive+'/commits?'+new URLSearchParams({sha:repo.default_branch, per_page:'1'}));
  const head = commits?.[0];
  if (!sha(head?.sha) || !sha(head?.commit?.tree?.sha)) return [];
  const tree = await readJSON(archive+'/git/trees/'+head.commit.tree.sha+'?recursive=1');
  if (!Array.isArray(tree?.tree)) return [];
  const repoScore = matchingWords(repo.full_name+' '+(repo.description || ''), terms);
  const manifests = tree.tree.slice(0,12000).filter(entry => entry?.type === 'blob' && typeof entry.path === 'string' && /(^|\/)skill\.md$/i.test(entry.path));
  return manifests.flatMap(entry => {
    const path = entry?.path;
    if (path.length > 480 ||
        path.split('/').some(part => !part || part === '.' || part === '..' || /[\\\x00-\x1f\x7f]/.test(part))) return [];
    const topic = path.split('/').slice(0,-1).join(' ');
    const pathScore = matchingWords(topic, terms);
    // A single-skill repo often names its directory after the project itself.
    // For a registry of several skills, insist on a topical path or root skill.
    if (!pathScore && (!repoScore || (topic && (manifests.length !== 1 || tree.truncated)))) return [];
    return [{rank:pathScore*4+repoScore,
      url:'https://raw.githubusercontent.com/'+repo.full_name+'/'+head.sha+'/'+path.split('/').map(encodeURIComponent).join('/'),
      title:repo.full_name+' · '+path, snippet:''}];
  });
}

export async function searchGithubSkillManifests(query, {readJSON}) {
  if (typeof readJSON !== 'function' || typeof query !== 'string' || query.length > 220 || !/^[\p{L}\p{Zs}.\-]+$/u.test(query)) return [];
  const terms = [...new Set(words(query).filter(word => word.length >= 2 && word.length <= 30 && !ignored.has(word)))].slice(0,5);
  if (!terms.length) return [];
  const params = new URLSearchParams({q:terms.join(' ')+' "SKILL.md" in:readme', per_page:'24'});
  let result;
  try { result = await readJSON(api+'/search/repositories?'+params); } catch { return []; }
  if (!Array.isArray(result?.items)) return [];
  const ranked = result.items.slice(0,24).filter(repo =>
    repo && !repo.archived && !repo.disabled && /^[\w.-]+\/[\w.-]+$/.test(repo.full_name) &&
    !repo.full_name.split('/').some(part => part === '.' || part === '..') &&
    typeof repo.default_branch === 'string' && repo.default_branch.length > 0 && repo.default_branch.length <= 200
  ).map(repo => {
    const descriptive = repo.full_name+' '+(repo.description || '')+' '+(Array.isArray(repo.topics) ? repo.topics.join(' ') : '');
    const exact = new Set(words(descriptive));
    return {repo,rank:matchingWords(descriptive,terms)*4 + terms.filter(t=>exact.has(t)).length*2 + (/\bskills?\b/i.test(descriptive) ? 1 : 0)};
  }).sort((a,b) => b.rank-a.rank);
  const batches = await Promise.all(ranked.slice(0,2).map(({repo}) => repoManifests(repo,terms,readJSON).catch(() => [])));
  const unique = new Map();
  for (const {rank,...hit} of batches.flat().sort((a,b) => b.rank-a.rank)) unique.set(hit.url,hit);
  return [...unique.values()].slice(0,6);
}
