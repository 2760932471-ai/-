import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkspaceManager} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {currentMainPlan,imagePlanReference,selectionDesign} from '../public/selection-design.js';
import {simulateSelection} from '../scripts/fixtures/muyaju/run.mjs';
import {checkScenario,verifyDemo,matchSources,scenarios,cardFor} from '../scripts/fixtures/muyaju/verify.mjs';
import {estimate,estimateBalance} from '../scripts/fixtures/muyaju/data.mjs';
import {selectionDocument,currentSelection} from '../public/selection-report.js';

async function temporary(t){
 const root=await mkdtemp(join(tmpdir(),'muyaju-rehearsal-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 return root;
}
test('six uploads run five skills through the human gate and six planning steps, with source audit and image verification after restart',async t=>{
 const root=await temporary(t);
 const result=await simulateSelection(root,{images:true});
 const counts=verifyDemo(result);
 assert.equal(result.goal.flow.supervision.verdict.state,'enough',JSON.stringify(result.goal.flow.supervision.verdict));
 assert.equal(result.calls.filter(c=>c.phase==='goal_review').length,1);
 assert.deepEqual(counts,{items:29,references:55,distinct:25});
 const manager=await createWorkspaceManager(root);
 const p=await manager.get(result.space.id);
 const goal=p.goals().find(g=>g.id===result.goal.id);
 assert.equal(goal.stage,'review');
 assert.deepEqual(matchSources({...result,goal}),counts);
 const summary=goal.artifacts.findLast(a=>a.title==='目标交付汇总'&&a.status!=='superseded');
 assert.match(summary?.body||'',/选品与采购交接单[\s\S]*产品与内容策划方案[\s\S]*形成内容方案/);
 assert.doesNotMatch(summary.body,/内容策划提案 · 待实物核验/);
 const ref=goal.flow.evidenceChain.items.flatMap(i=>i.sources).find(s=>s.quote.includes('A17'));
 ref.location=ref.location.replace(/第 \d+ 行/,'第 2 行');
 assert.throws(()=>matchSources({...result,goal}),/行号或原句不匹配/);
 const image=await p.images.image(result.visual.job.id);
 const original=await readFile(new URL('../scripts/fixtures/muyaju/hero.png',import.meta.url),'base64');
 assert.equal(image.base64,original);
 assert.match(goal.artifacts.find(a=>a.imageJobId).imageReport,/3:4.*\n.*面盖可拆.*单头装.*\n.*允许叠字/);
 assert.equal((await manager.get()).goals().length,0);
 await p.close();
});

test('counterfactual uploads change the purchasing decision, not just the prose',async t=>{
 for(const scene of scenarios.slice(1)){
  const data=await simulateSelection(await temporary(t),scene.params);
  checkScenario(data,scene);
  if(scene.verdict==='conflict'){
   const review=data.goal.flow.supervision.verdict;
   assert.equal(review.state,'partial',JSON.stringify(review));
   assert.match(review.issues.join(''),/冲突/);
  }
  matchSources(data);
 }
});

test('same SKU on an unrelated product, out-of-band sales, missing ownership or insufficient contribution never unlock the mock supply response',async t=>{
 for(const params of [{secondProduct:'另一款固定面板花洒'},{secondProduct:'另一款固定面板手持花洒'},{price:399},{orphan:true},{budget:{...estimate,marketing:50}}]){
  const data=await simulateSelection(await temporary(t),params);
  const card=cardFor(data.goal);
  assert(!data.reply);
  assert.equal(data.visual.calls,0);
  assert(!data.calls.some(c=>c.phase.startsWith('planning.')));
  if(params.orphan){
   assert.equal(card.opportunity.path,'unknown');
   assert.deepEqual(card.opportunity.ownSkus,[]);
  }
  if(params.price)assert(!data.goal.flow.evidenceChain.items.some(row=>row.sources.some(ref=>ref.quote.includes('A17'))));
  // A generic shower head falls outside the brief, leaving only B26 to
  // compare against A17. A conflicting handheld title still requires review.
  if(params.secondProduct==='另一款固定面板花洒'){
   assert(!data.goal.flow.evidenceChain.items.some(row=>row.sources.some(ref=>ref.quote.includes(params.secondProduct))));
   assert.equal(card.opportunity.crossChecks[0].sku,'different');
  }
  if(params.secondProduct==='另一款固定面板手持花洒')assert.equal(card.opportunity.crossChecks[0].sku,'unknown');
  if(params.budget)assert(estimateBalance(params.budget)<estimate.required);
 }
});

test('export refuses stale decisions, sanitizes evidence and rechecks access before embedding a main image',async t=>{
 const {goal,visual}=await simulateSelection(await temporary(t),{images:true});
 const card=currentSelection(goal);
 assert(card);
 card.opportunity.scenario='<img src=x onerror=alert(1)>，api_key=DEMO_CONFIDENTIAL';
 goal.messages=[{text:'NEVER-export-raw-chat'}];
 goal.flow.evidenceChain.items[0].sources[0].url='javascript:alert(1)';
 let calls=0;
 const options={api:async()=>{calls++;throw Error('private internal');}};
 const {html,missingPicture}=await selectionDocument(goal,options);
 assert.equal(calls,1);
 assert(missingPicture&&html.includes('未附主图'));
 assert(html.includes('模拟数据 · 仅供演示')&&html.includes('&lt;img'));
 for(const text of ['<img','<script','javascript:','private internal','data:image','DEMO_CONFIDENTIAL','NEVER-export-raw-chat'])assert(!html.includes(text),text);
 const old=goal.flow.evidenceChain.version;
 goal.flow.evidenceChain.version=old-1;
 assert.equal(currentSelection(goal),undefined);
 goal.flow.evidenceChain.version=old;
 card.partial=true;
 assert.equal(currentSelection(goal),undefined);
 delete card.partial;
 assert(currentSelection(goal));
 goal.flow.refreshNodes=['revise'];
 await assert.rejects(selectionDocument(goal,options),/任务结果已变化/);
 assert.equal(calls,1);
});


test('reviewed main proposals keep only cited facts and supported layout options',()=>{
 const product={product:'手持花洒',facts:['面盖可拆','单头装','成本很低','待核实']};
 const quotes=[{factQuotes:['面盖可拆','成本很低','待核实']}];
 const base={ratio:'3:4',headline:'面盖可拆',packLabel:'单头装',typeStyle:'poster',subtitle:'待核实',price:99};
 assert.deepEqual(selectionDesign(base,quotes,product),{ratio:'3:4',headline:'面盖可拆'});
 assert.deepEqual(selectionDesign({...base,noText:true},quotes,product),{ratio:'3:4',noText:true});
 assert.deepEqual(selectionDesign({use:'catalog',headline:product.product},quotes,product),{use:'catalog',noText:true});
 assert.deepEqual(selectionDesign({ratio:'any',headline:'销量冠军',subtitle:'成本很低',prompt:'保留原始采购资料'},quotes,product),{});
});

test('approved planning upload is for one SKU, one current review, one image, and requires explicit agreement',async t=>{
 const dir=await temporary(t);
 const {goal,space,visual}=await simulateSelection(dir,{images:true});
 const plan=currentMainPlan(goal);
 assert(plan);
 assert.equal(visual.job.selectionPlan.mainId,plan.main.id);
 assert.equal(visual.job.selectionPlan.sku,'M11');
 assert(!/MYJ-11|天猫 · 评价与问答|模拟采购回执|A17|达摩盘|99–199|M10/.test(visual.prompt));
 const photo=await readFile(new URL('../scripts/fixtures/muyaju/white.png',import.meta.url),'base64');
 let sent=0;
 const manager=await createWorkspaceManager(dir,{factory:(path,opts)=>createPlatform(path,{...opts,imageReady:()=>true,
  imageCall:async()=>{sent++;return {base64:await readFile(new URL('../scripts/fixtures/muyaju/hero.png',import.meta.url),'base64')};}
 })});
 const platform=await manager.get(space.id);
 t.after(()=>platform.close());
 const expected=platform.images.view().routes.delivery;
 const reference=imagePlanReference(plan);
 const request={goalId:goal.id,requestId:'test-verify-plan',base64:photo,description:'纯白底，不要文字，1:1',kinds:['main'],confirmed:true,
  selectionPlan:reference,expectedModels:{main:{id:expected.id,revision:expected.revision}}};
 for(const changes of [{sku:'M10'},{mainId:'other'},{reviewId:'other'},{version:0}]){
  await assert.rejects(platform.images.fromUpload({...request,selectionPlan:{...reference,...changes}}),/策划、采购资料/);
 }
 for(const changes of [{confirmed:false},{kinds:['detail']},{kinds:['main','detail']},{expectedModels:undefined}]){
  await assert.rejects(platform.images.fromUpload({...request,...changes}),/授权及费用/);
 }
 const [job]=await platform.images.fromUpload(request);
 assert.equal(job.composition.noText,true);
 assert.equal(job.composition.ratio,'1:1');
 assert.equal(job.composition.headline,'');
 assert.equal((await platform.images.fromUpload(request))[0].id,job.id);
 await assert.rejects(platform.images.fromUpload({...request,requestId:'another-confirmation'}),/正在制作/);
 assert.equal(sent,0);
 const now=platform.goals().find(g=>g.id===goal.id);
 await platform.action(goal.id,{kind:'inputs',expectedVersion:now.version,data:{copyBrief:{...now.skillData.copyBrief,facts:['采购已改规格']}}});
 await platform.images.pump();
 assert.equal(sent,0,'采购变更后不得再调用旧版图片服务');
 assert.equal(platform.images.view().jobs.find(j=>j.id===job.id).status,'failed');
});

test('the report ignores an unrelated main image or a plan returned for revision',async t=>{
 const {goal,visual}=await simulateSelection(await temporary(t),{images:true});
 const plan=currentMainPlan(goal);
 const hero=goal.artifacts.find(a=>a.imageJobId===visual.job.id);
 const reference=hero.selectionPlan;
 let calls=0;
 const api=async()=>{calls++;return {};};
 delete hero.selectionPlan;
 await selectionDocument(goal,{api});
 hero.selectionPlan={...reference,sku:'B26'};
 await selectionDocument(goal,{api});
 hero.selectionPlan=reference;
 plan.review.status='revision_requested';
 assert.equal(currentMainPlan(goal),undefined);
 await selectionDocument(goal,{api});
 assert.equal(calls,0);
});
