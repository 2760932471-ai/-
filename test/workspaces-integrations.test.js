import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createWorkspaceManager} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {normalizeSearchResults} from '../src/integrations.js';
import {searchTransport,requestIntegration} from '../src/integration-transport.js';
const dir=async t=>{const d=await mkdtemp('/tmp/workspaces-test-');t.after(()=>rm(d,{recursive:true,force:true}));return d;};
const config={revision:0,provider:'tavily',enabled:true,secretEnv:'SEARCH_SECRET_PRIMARY',readOnlyConfirmed:true};
const doc={baseId:'kb-default',title:'商品资料',body:'商品资料测试。黄铜角阀接口 G1/2。',source:'测试数据',size:700,overlap:100,confirmed:true,enabled:true};
const goal={requestId:'workspace-test-goal',text:'寻找淋浴头候选',teamSelection:'auto',kind:'analysis',permission:'draft'};
test('workspace isolation persists goals, knowledge, integrations and rename; unknown IDs never create storage',async t=>{
 const root=await dir(t),manager=await createWorkspaceManager(root),a=await manager.get(),w=await manager.save(null,{name:'抖店团队'}),b=await manager.get(w.id);await a.create(goal);await a.knowledge.saveDocument(null,doc);await a.integrations.saveSearch(config);assert.equal(b.goals().length,0);assert.equal(b.knowledge.view().documents.length,0);assert.equal(b.integrations.view().search.revision,0);await assert.rejects(()=>manager.get('../default'),/不存在/);await assert.rejects(()=>b.action(a.goals()[0].id,{kind:'pause'}),/不存在/);await assert.rejects(()=>manager.save(null,{name:'抖店团队'}),/同名/);await manager.save(w.id,{name:'抖店运营组',revision:w.revision});const reloaded=await createWorkspaceManager(root);assert.equal(reloaded.list().find(x=>x.id===w.id).name,'抖店运营组');assert.equal((await reloaded.get()).goals().length,1);assert.equal((await reloaded.get(w.id)).goals().length,0);
});
test('deletion removes chunks and vectors, invalidates citations, rejects stale revisions and nonempty bases',async t=>{
 const p=await createPlatform(await dir(t));const saved=await p.knowledge.saveDocument(null,doc),recall=await p.knowledge.search({baseIds:['kb-default'],query:'黄铜角阀'});assert(recall.hits.length);await assert.rejects(()=>p.knowledge.deleteBase('kb-default',{confirmed:true,revision:1}),/非空/);await assert.rejects(()=>p.knowledge.deleteDocument(saved.id,{confirmed:true,revision:0}),/版本/);await p.knowledge.deleteDocument(saved.id,{confirmed:true,revision:saved.revision});assert.equal(p.knowledge.view().documents.length,0);assert.throws(()=>p.knowledge.assertRecall(recall),/不存在/);assert.equal((await p.knowledge.search({baseIds:['kb-default'],query:'黄铜角阀'})).hits.length,0);await p.knowledge.deleteBase('kb-default',{confirmed:true,revision:1});assert.equal(p.knowledge.view().bases.length,0);assert.equal(p.knowledge.view().starters.length,6);
});
test('search test gate, caching, 1688 filtering and automatic coordinator lookup preserve evidence limits',async t=>{
 let calls=0;const p=await createPlatform(await dir(t),{searchCall:async()=>{calls++;return [{title:'花洒厂家',url:'https://detail.1688.com/offer/123.html',content:'价格和规格需核验'},{title:'其他网页',url:'https://example.com/item',content:'普通线索'}];}});await p.integrations.saveSearch(config);await assert.rejects(()=>p.integrations.query({query:'花洒'}),/先测试/);let r=await p.integrations.testSearch({query:'花洒',site:'1688.com'});assert.equal(r.results.length,1);assert(p.integrations.view().search.ready);await p.integrations.query({query:'花洒',site:'1688.com'});assert.equal(calls,1);let g=await p.create({...goal,text:'寻找1688淋浴头候选'});assert(g.researchRequest);await p.pump();g=p.goals()[0];assert.equal(g.webResearch.results.length,1);assert.equal(g.research.candidates.length,0);assert(g.messages.some(m=>m.links?.length===1));assert.equal(g.artifacts.length,0);await p.action(g.id,{kind:'plan',expectedVersion:g.version});await p.pump();const run=p.runs().find(r=>r.goalId===g.id&&r.purpose==='draft');assert.equal(p.run(run.id).input.webResearch.results.length,1);assert.equal(p.run(run.id).input.webResearch.goalVersion,g.version);await p.integrations.saveSearch({...config,revision:1,enabled:false});await assert.rejects(()=>p.integrations.query({query:'花洒'}),/尚未启用/);
});
test('in-flight search changes cannot apply old results or preserve a passed test',async t=>{
 let release,entered;const pending=new Promise(r=>entered=r);const p=await createPlatform(await dir(t),{searchCall:()=>{entered();return new Promise(r=>release=r);}});await p.integrations.saveSearch(config);const testing=p.integrations.testSearch({query:'测试'});await pending;await p.integrations.saveSearch({...config,revision:1,enabled:false});release([]);await assert.rejects(()=>testing,/配置已变化/);assert(!p.integrations.view().search.ready);assert.equal(p.integrations.view().history.length,0);
});
test('MCP initialization, tool selection, session and structured results use only the configured search tool',async()=>{
 const calls=[];const out=await searchTransport({provider:'mcp',endpoint:'https://search.example.com/mcp',toolName:'web_search',queryField:'q',secretEnv:''},{query:'花洒',site:'1688.com'},{request:async(u,p,opts)=>{calls.push({p,opts});if(p.method==='initialize')return {value:{result:{protocolVersion:'2025-03-26'}},session:'session-1'};if(p.method==='tools/list')return {value:{result:{tools:[{name:'web_search',annotations:{readOnlyHint:true}}]}}};if(p.method==='tools/call')return {value:{result:{structuredContent:{results:[{title:'结果',url:'https://1688.com/a',content:'摘要'}]}}}};return {value:null};}});assert.equal(out.length,1);assert.equal(calls.at(-1).p.params.arguments.q,'site:1688.com 花洒');assert.equal(calls.at(-1).opts.headers['Mcp-Session-Id'],'session-1');assert.deepEqual(calls.map(x=>x.p.method),['initialize','notifications/initialized','tools/list','tools/call']);
});
test('web result URLs reject active content, credentials and off-site matches',()=>{assert.equal(normalizeSearchResults([{url:'javascript:alert(1)'},{url:'https://user:password@1688.com/x'},{url:'https://1688.com.evil.test/x'},{url:'https://detail.1688.com/x'}],'1688.com').length,1);});
test('shop identity checks are real transport calls, wrong shop IDs fail and bindings remain draft-only',async t=>{
 let calls=0,wrong=false;const p=await createPlatform(await dir(t),{storeCall:async s=>{calls++;return {schemaVersion:1,connected:true,shopId:wrong?'wrong':s.shopId,scopes:['product.read','product.write']};}});let s=await p.integrations.saveStore(null,{name:'品牌淘宝店',platform:'taobao',url:'https://shop.example.com',shopId:'123',endpoint:'https://gateway.example.com/shop',secretEnv:'STORE_SECRET_PRIMARY',enabled:true});assert.equal(s.connection,null);s=await p.integrations.testStore(s.id);assert.equal(calls,1);assert.equal(s.connection.status,'succeeded');assert.equal(s.executionMode,'draft_only');const g=await p.create({...goal,storeConnectionId:s.id});assert.equal(g.scope.store,'品牌淘宝店');assert.equal(g.permission,'draft');wrong=true;await assert.rejects(()=>p.integrations.testStore(s.id),/未通过/);assert.equal(p.integrations.view().stores[0].connection.status,'failed');await assert.rejects(()=>p.create({...goal,requestId:'another-shop-goal',storeConnectionId:'other-workspace-shop'}),/不属于/);
});
test('outbound connector validates host, prevents redirects and rejects echoed credentials',async t=>{
 const oldHosts=process.env.AGENT_ALLOWED_HOSTS,oldKey=process.env.SEARCH_SECRET_TEST;process.env.AGENT_ALLOWED_HOSTS='search.example.com';process.env.SEARCH_SECRET_TEST='private-test-secret';t.after(()=>{if(oldHosts===undefined)delete process.env.AGENT_ALLOWED_HOSTS;else process.env.AGENT_ALLOWED_HOSTS=oldHosts;if(oldKey===undefined)delete process.env.SEARCH_SECRET_TEST;else process.env.SEARCH_SECRET_TEST=oldKey;});const resolve=async()=>[{address:'8.8.8.8',family:4}];let requested=false;await assert.rejects(()=>requestIntegration('https://wrong.example.com',{}, {resolve,fetch:async()=>{requested=true;}}),/域名/);assert.equal(requested,false);await assert.rejects(()=>requestIntegration('https://search.example.com',{}, {resolve,secretEnv:'SEARCH_SECRET_TEST',fetch:async(u,o)=>{assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer private-test-secret');return new Response(JSON.stringify({content:'private-test-secret'}));}}),/敏感凭证/);const r=await requestIntegration('https://search.example.com',{}, {resolve,fetch:async()=>new Response('{"ok":true}')});assert(r.value.ok);
});

test('explicit Muyaju startup creates once, reuses an existing space and respects exclusive bindings',async t=>{
 const {ensureMuyajuWorkspace}=await import('../src/workspaces.js');
 const root=await dir(t),manager=await createWorkspaceManager(root);
 const initial=manager.list()[0];
 const w=await ensureMuyajuWorkspace(manager);
 assert.deepEqual(w.employeeBindings,['flow-muyaju-selection']);
 const restarted=await createWorkspaceManager(root);
 assert.deepEqual(await ensureMuyajuWorkspace(restarted),w);
 assert.deepEqual(restarted.list(),[initial,w]);
 await restarted.save(w.id,{...w,employeeBindings:[]});
 assert.equal((await ensureMuyajuWorkspace(restarted)).id,w.id);
 const other=await createWorkspaceManager(await dir(t));
 await other.save(null,{name:'其他空间',employeeBindings:w.employeeBindings});
 const before=other.list();
 await assert.rejects(ensureMuyajuWorkspace(other),/已绑定其他/);
 assert.deepEqual(other.list(),before);
});
