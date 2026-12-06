import test from 'node:test';
import assert from 'node:assert/strict';
import {searchGithubSkillManifests} from '../src/workforce/github-skill-search.js';

const commit = 'a'.repeat(40), tree = 'b'.repeat(40);
const repository = name => ({full_name:'studio/'+name, description:'A photography skill', default_branch:'work/photo', topics:[]});
const blob = path => ({type:'blob',path});

test('discovery pins candidates to the commit, ranks methods and bounds repository and manifest reads', async () => {
  const calls = [];
  const hits = await searchGithubSkillManifests('apparel product photography SKILL.md',{readJSON:async input => {
    const url = new URL(input);
    calls.push(url);
    assert.equal(url.origin, 'https://api.github.com');
    if (url.pathname === '/search/repositories') {
      assert.equal(url.searchParams.get('q'),'apparel photography "SKILL.md" in:readme');
      return {items:[repository('one'),repository('two'),repository('three'),{...repository('archived'),archived:true},repository('../private')]};
    }
    if (url.pathname.endsWith('/commits')) {
      assert.equal(url.searchParams.get('sha'),'work/photo');
      return [{sha:commit,commit:{tree:{sha:tree}}}];
    }
    assert.ok(url.pathname.endsWith('/git/trees/'+tree));
    return {tree:[blob('SKILL.md'),blob('skills/clothing photo/SKILL.md'),blob('skills/unrelated/skill.md'),blob('skills/photography/examples.md'),{type:'tree',path:'skills/photo/skill.md'},blob('../photo/SKILL.md')]};
  }});
  assert.equal(calls.length,5);
  assert.equal(hits.length,4);
  assert.ok(hits[0].url.endsWith('/'+commit+'/skills/clothing%20photo/SKILL.md'));
  assert.ok(hits.every(row=>row.url.includes('/'+commit+'/')));
  assert.ok(!hits.some(row=>/three|archived|unrelated|examples|private/.test(row.url)));
});

test('unsafe or meaningless search inputs stay local, API failures and malformed pinning return no candidate', async () => {
  const none = async () => assert.fail('unexpected request');
  for (const query of ['SKILL.md','file:private SKILL.md','gallery/?token=secret']) {
    assert.deepEqual(await searchGithubSkillManifests(query,{readJSON:none}),[]);
  }
  for (const readJSON of [async () => {throw Error();}, async url =>
    url.includes('/search/repositories') ? {items:[repository('good')]} : [{sha:'main',commit:{tree:{sha:tree}}}]]) {
    assert.deepEqual(await searchGithubSkillManifests('服饰 photography SKILL.md',{readJSON}),[]);
  }
});

test('single skill installed in a project-named directory resolves from its repository description',async () => {
  const rows = await searchGithubSkillManifests('jewelry product photography SKILL.md',{readJSON:async url => {
    if (url.includes('/search/repositories')) return {items:[repository('studio-kit')]};
    if (url.includes('/commits?')) return [{sha:commit,commit:{tree:{sha:tree}}}];
    return {tree:[blob('studio-kit/SKILL.md'),blob('README.md')]};
  }});
  assert.equal(rows.length,1);
  assert.match(rows[0].url,/studio-kit\/SKILL\.md$/);
});
