import assert from 'node:assert/strict';
import test from 'node:test';
import {basicFlow,proposeFlow,reconcileFlow} from '../src/taskflows/planner.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {imageChoiceQuestion,imageCountQuestion} from '../src/taskflows/product-images.js';

const mains=rows=>rows.filter(row=>row.capability==='image.main');
const ordinals=plan=>mains(plan.nodes).map(n=>n.productOrdinal).sort((a,b)=>a-b);

test('per-product image requirements retain their own identities through plan compilation',()=>{
 for(const text of ['两款露营灯各做一张主图，每款单独交付','给第一款和第二款分别生成主图','第一、二款产品，分别做主图','先找到两款露营灯，再给它们各做一张主图']){
  const plan=basicFlow({text});
  const targets=mains(plan.contract.requirements);
  assert.deepEqual(targets.map(n=>n.deliverableKey),['image.main:product:1','image.main:product:2'],text);
  assert.deepEqual(ordinals(plan),[1,2]);
  const images=mains(plan.nodes);
  for(const image of images)assert.ok(plan.nodes.at(-1).dependsOn.includes(image.id));
  assert.deepEqual(reconcileFlow(plan.contract,plan).nodes,plan.nodes);
 }
 const first=basicFlow({text:'给第一款做主图，给第二款测算利润'});
 assert.deepEqual(ordinals(first),[1]);
 assert.equal(mains(basicFlow({text:'如果做主图，哪种构图好？'}).nodes).length,0);
 assert.equal(mains(basicFlow({text:'别做主图，只要卖点'}).nodes).length,0);
});

test('a proposal cannot add a billed product, reassign its SKU, or duplicate a bound output',()=>{
 const plan=basicFlow({text:'给第一款和第二款各做一张主图',mainImageRevision:[{productOrdinal:1,productSku:'A'},{productOrdinal:2,productSku:'B'}]});
 const [a,b]=mains(plan.nodes);
 const raw=structuredClone(plan);
 raw.nodes.find(n=>n.id===a.id).productSku='wrong';
 raw.nodes.push({...b,id:'extra',deliverableKey:'image.main:product:3',productOrdinal:3,productSku:'C'});
 const repaired=reconcileFlow(plan.contract,raw);
 assert.deepEqual(ordinals(repaired),[1,2]);
 assert.deepEqual(mains(repaired.nodes).map(n=>n.productSku),['A','B']);
 assert.equal(repaired.nodes.some(n=>n.id==='extra'),false);
 const weak=raw.nodes.filter(n=>n.id!==b.id&&n.id!=='extra');
 for(const node of weak)node.dependsOn=node.dependsOn.filter(id=>id!==b.id);
 delete weak.find(n=>n.id===a.id).deliverableKey;
 assert.deepEqual(ordinals(reconcileFlow(plan.contract,{...raw,nodes:weak})),[1,2]);
});

test('incremental image and profit targets survive rebuilding the goal contract',()=>{
 const goal={text:'在1688找露营灯，比较单件利润，给我做主图',mainImageRevision:[{productOrdinal:2,productSku:'B'},{productSku:'A'}],
  productProfitRevision:[{productOrdinal:2,productSku:'B'}]};
 const plan=basicFlow(goal);
 assert.deepEqual(mains(plan.nodes).map(n=>n.productSku),['B','A']);
 const profit=plan.nodes.find(n=>n.capability==='sourcing.product_profit');
 assert.deepEqual([profit.id,profit.productOrdinal,profit.productSku,profit.deliverableKey],['profit_product_2',2,'B','sourcing.product_profit:product:2']);
 assert.equal(mains(basicFlow({...goal,mainImageRevision:[]}).nodes).length,0);
});

test('an unspecified per-product count or an either-or choice can be answered without starting a job',async()=>{
 for(const [text,question,answer,expected] of [
  ['为每款商品做一张主图',imageCountQuestion,'前两款',[1,2]],
  ['给第一款或第二款做一张主图',imageChoiceQuestion,'第二款',[2]]
 ]){
  const start=await proposeFlow({text},flowDefaults(),null);
  assert.equal(start.question,question);
  const plan=await proposeFlow({text,scenario:{question,kind:start.questionKind,answer}},flowDefaults(),null);
  assert.deepEqual(ordinals(plan),expected);
 }
});
