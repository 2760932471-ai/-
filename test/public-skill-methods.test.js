import assert from 'node:assert/strict';
import test from 'node:test';
import {discoverPublicMethod} from '../src/workforce/public-skill-methods.js';

const facets = [
  {id: 'lay', terms: ['flat lay', '平铺']},
  {id: 'light', terms: ['diffused light', '柔光']},
];
const input = {query: 'apparel flat lay photography SKILL.md', facets, subjectTerms: ['apparel', '服装']};
const doc = (name, description, body) => `---\nname: "${name}"\ndescription: ${description}\n---\n${body}`;
const sample = doc('catalog-apparel', 'Concrete steps for apparel shoots.',
  'Use a flat-lay with diffused light in the morning.\nCamera angle: 90°\nLight angle: 45°\nSubject coverage: 77%\nFocal length: 85 mm.');
const hit = url => ({title: 'Apparel flat lay', url, snippet: '服装平铺拍摄，使用柔光。'});

test('compares the documents behind public search hits, pins a revision and returns bounded evidence', async () => {
  const article = 'https://merchant.example.org/tutorial';
  const generic = 'https://merchant.example.org/catalog/SKILL.md';
  const blob = 'https://github.com/org/project/blob/v1.0/skills/garment/SKILL.md?plain=1#more';
  const raw = 'https://raw.githubusercontent.com/org/project/v1.0/skills/garment/SKILL.md';
  const docs = new Map([[generic, doc('base', 'apparel catalog', 'Retain the entire outline and use diffused light in this shot.')], [raw, sample]]);
  const seen = [];
  const transport = {
    search: async query => { assert.equal(query, input.query); return [hit(article), hit(generic), hit(blob), hit(raw)]; },
    read: async url => { seen.push(url); return {url, body: docs.get(url)}; },
  };
  const chosen = await discoverPublicMethod(input, transport);
  assert.deepEqual(seen, [generic, raw]);
  assert.equal(chosen.name, 'catalog-apparel');
  assert.equal(chosen.sourceUrl, raw);
  assert.deepEqual(chosen.matchedFacetIds, ['lay', 'light']);
  assert.deepEqual(chosen.parameters, {cameraAngleDegrees: 90, lightAngleDegrees: 45, subjectCoveragePercent: 77, focalLengthMm: 85});
  assert.match(chosen.revision, /^[a-f\d]{64}$/);
  docs.set(raw, sample + '\nChanged one line.');
  const revised = await discoverPublicMethod(input, transport);
  assert.equal(chosen.id, revised.id);
  assert.notEqual(chosen.revision, revised.revision);
});

test('metadata, snippets, script text, links and an unrelated category cannot satisfy the method evidence', async () => {
  const contents = [
    '平铺拍摄，可用柔光。'.repeat(20),
    doc('apparel', '平铺与柔光', 'Browse the documentation for information on this public capability.'),
    doc('apparel', 'layout', 'Read the basic user instructions below while planning the image.\n```bash\necho "flat lay"\n```\n[example](https://example.org/flat-lay)'),
    doc('apparel', 'layout', 'Avoid using a flat lay or diffused light for this particular subject.'),
    doc('tableware', 'dinnerware', 'Place all ceramics on this flat lay with diffused light on both sides.'),
  ];
  const urls = contents.map((_, i) => 'https://publisher.example.org/' + i + '/SKILL.md');
  let seen = 0;
  const res = await discoverPublicMethod(input, {
    search: async () => [...urls.map(hit), hit('https://localhost/skill.md'), hit('http://public.example.org/skill.md')],
    read: async url => { seen++; return {url, body: contents[urls.indexOf(url)]}; },
  });
  assert.equal(res, null);
  assert.equal(seen, contents.length);
});

test('directory discovery verifies the real file and the advertised skill identity', async () => {
  const indexed = 'https://skills.sh/publisher/project/catalog-apparel';
  const target = 'https://raw.githubusercontent.com/publisher/project/HEAD/skills/catalog-apparel/skill.md';
  const seen = [];
  const found = await discoverPublicMethod(input, {
    search: async () => [hit(indexed)],
    read: async url => {
      seen.push(url);
      if (url === target) return {url, body: sample};
      if (url.endsWith('/HEAD/SKILL.md')) return {url, body: sample.replace('catalog-apparel', 'unrelated')};
      throw Error('404');
    },
  });
  assert.equal(found.sourceUrl, target);
  assert.equal(found.name, 'catalog-apparel');
  assert.ok(seen.length <= 6);
});

test('a requested specialty and a product category must both be supported by the source', async () => {
  const urls = [0, 1, 2].map(i => 'https://publisher.example.org/' + i + '/SKILL.md');
  const docs = [sample, sample.replaceAll('apparel', 'hardware') + '\nUse focus stacking.', sample + '\n使用焦点堆叠保留领口织物的纹理。'];
  const found = await discoverPublicMethod({...input, techniqueTerms: ['focus stacking', '焦点堆叠']}, {
    search: async () => urls.map(hit), read: async url => ({url, body: docs[urls.indexOf(url)]}),
  });
  assert.equal(found.sourceUrl, urls[2]);
});

test('a verified public result suppresses registry queries, while unavailable public search falls back', async () => {
  const url = 'https://publisher.example.org/a/SKILL.md';
  let registryCalls = 0;
  const services = {
    searchRegistry: async query => { assert.equal(query, input.query); registryCalls++; return [hit(url)]; },
    read: async location => ({url: location, body: sample}),
  };
  const first = await discoverPublicMethod(input, {...services, search: async () => [hit(url)]});
  assert.equal(first.sourceUrl, url);
  assert.equal(registryCalls, 0);
  const fallback = await discoverPublicMethod(input, {...services, search: async () => { throw Error('timeout'); }});
  assert.equal(fallback.id, first.id);
  assert.equal(registryCalls, 1);
});

test('a failed primary document is read only once and both sources share a total budget', async () => {
  const urls = Array.from({length: 10}, (_, i) => `https://publisher.example.org/${i}/SKILL.md`);
  const seen = [];
  const found = await discoverPublicMethod(input, {
    search: async () => urls.slice(0, 5).map(hit),
    searchRegistry: async () => [urls[1], ...urls.slice(5)].map(hit),
    read: async url => {
      seen.push(url);
      if (url === urls[6]) return {url, body: sample};
      return {url: 'https://other.example.org/ad/SKILL.md', body: sample};
    },
  });
  assert.equal(found.sourceUrl, urls[6]);
  assert.equal(seen.length, 6);
  assert.equal(seen.length, new Set(seen).size);
});

test('one deadline releases an uncooperative search and late results never start document reads', async () => {
  let release, searchSignal, calls = 0;
  const result = await discoverPublicMethod(input, {
    timeoutMs: 20,
    search: async (_, {signal}) => { searchSignal = signal; return new Promise(resolve => { release = resolve; }); },
    read: async () => { calls++; }, searchRegistry: async () => { calls++; },
  });
  assert.equal(result, null);
  assert.equal(searchSignal.aborted, true);
  release([hit('https://site.example.org/a/SKILL.md')]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
});

test('caller cancellation propagates to reads and suppresses fallback discovery', async () => {
  const cancel = new AbortController();
  let readSignal, searchSignal, registries = 0;
  const result = await discoverPublicMethod(input, {
    signal: cancel.signal,
    search: async (_, {signal}) => {searchSignal = signal; return [hit('https://site.example.org/a/SKILL.md')];},
    read: async (_, {signal}) => {readSignal = signal; cancel.abort(); return new Promise(() => {});},
    searchRegistry: async () => { registries++; },
  });
  assert.equal(result, null);
  assert.equal(readSignal, searchSignal);
  assert.equal(readSignal.aborted, true);
  assert.equal(registries, 0);
});

test('ignores unreachable sources, non-manifest redirects, ambiguous and out-of-range parameters', async () => {
  const urls = Array.from({length: 10}, (_, i) => `https://publisher.example.org/${i}/SKILL.md`);
  const seen = [];
  const found = await discoverPublicMethod(input, {
    search: async () => urls.map(hit),
    read: async url => {
      seen.push(url);
      if (url === urls[1]) return {url: 'https://publisher.example.org/login', body: sample};
      if (url === urls[2]) return {url, body: doc('safe-method', 'apparel',
        'Use diffused light around the garment, with a compact setup.\nCamera angle: 91°\nLight angle: 30°–60°\nSubject coverage: 32%\nSubject coverage: 50%\nAvoid focal length: 80 mm.')};
      return null;
    },
  });
  assert.equal(seen.length, 6);
  assert.equal(found.name, 'safe-method');
  assert.deepEqual(found.parameters, {});
  assert.equal(await discoverPublicMethod(input, {search: async () => { throw Error('offline'); }}), null);
});
