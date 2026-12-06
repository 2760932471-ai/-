import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import test from 'node:test';
import {createPlatform} from '../src/platform.js';
import {buildGoalContract} from '../src/taskflows/contract.js';
import {sourcingMethods,sourcingMethodReport} from '../src/workforce/sourcing-skill-routing.js';

test('sourcing method lookup only requests a separate evidence search when the user names one',()=>{
  const intended=buildGoalContract({text:'在1688找露营灯，如果缺少选品方法就去网上找 skill'});
  assert.ok(intended.requirements.some(node=>node.capability==='sourcing.1688'));
  assert.ok(!intended.requirements.some(node=>node.capability==='web.search'));
  const mixed=buildGoalContract({text:'在1688找露营灯，用网上的供应商尽调 skill 筛选商品，另上网搜索海运运费指数'});
  assert.equal(mixed.skillEvidenceQuery,'海运运费指数');
  assert.ok(mixed.requirements.some(node=>node.capability==='web.search'));
});

test('ordinary 1688 selection and a skill requested only for a photo do not look for procurement methods',async()=>{
  const service={resolveMethod(){throw Error('unexpected method lookup')}};
  for(const brief of ['在1688找露营灯，预算八十元','在1688找露营灯，起订量不超过20件','在1688找露营灯，做主图时在全网找适合的摄影 skill']){
    assert.deepEqual(await sourcingMethods(brief,false,service),[]);
  }
});

test('method searches use public terminology and honour a workspace-only request',async()=>{
  let seen;
  const methods=await sourcingMethods('仅用内部资料，做供应商尽调，核实客户名单',false,{resolveMethod:async request=>{seen=request;return null;}});
  assert.equal(seen.allowWeb,false);
  assert.equal(seen.query,'supplier due diligence procurement SKILL.md');
  assert.equal(methods[0].source,'local');
  assert.match(sourcingMethodReport(methods,[],null).body,/未收录/);
});

test('sourcing report applies verified landed-cost checks then uses the catalog without web after restart',async t=>{
  const dir=await mkdtemp('/tmp/sourcing-method-');
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const calls=[];
  const skillUrl='https://procurement.example.org/landed/SKILL.md';
  const goalText='在1688找露营灯，执行到岸成本核查';
  const rows=[
    {title:'露营灯甲',url:'https://detail.1688.com/offer/101.html',price:12,terms:'元/件；10件起订；首批运费 8 元',repurchase:38},
    {title:'露营灯乙',url:'https://detail.1688.com/offer/102.html',price:11,terms:'元/件；30件起订',repurchase:24}
  ];
  const options={
    offerSearch:async()=>rows,offerDetail:async()=>null,skillIndexRead:async()=>null,
    webPageRead:async url=>{
      calls.push(url);
      if(url===skillUrl)return {url,status:200,type:'text/markdown',text:'---\nname: landed-cost-check\ndescription: Procurement landed cost comparison.\n---\nCompare the purchase price and freight on the same order. Check customs duties on imports.'};
      return {url,status:200,type:'text/xml',text:'<rss><item><title>Landed cost skill</title><link>'+skillUrl+'</link></item></rss>'};
    }
  };
  for(const source of ['web','library']){
    const platform=await createPlatform(dir,options);
    const goal=await platform.create({requestId:randomUUID(),executionMode:'flow',text:goalText});
    for(let tick=0;tick<6;tick++)await platform.pump();
    const live=platform.goals().find(g=>g.id===goal.id);
    const pick=live.flow.nodes.find(n=>n.capability==='sourcing.1688');
    assert.equal(pick.status,'succeeded',pick.error||live.stage);
    assert.equal(pick.sourcingMethods[0].source,source);
    assert.equal(pick.sourcingMethods[0].sourceUrl,skillUrl);
    const file=live.artifacts.find(a=>pick.artifactIds.includes(a.id));
    assert.match(file.body,/露营灯甲（101）.*首批货款 ¥120.00.*运费 ¥8.00/);
    assert.match(file.body,/露营灯乙（102）.*首批货款 ¥330.00.*未取得该批入库运费/);
    assert.match(file.body,/关税及清关费用需/);
    assert.match(file.body,/landed-cost-check/);
    assert.equal(calls.length,2);
  }
});

test('non-1688 comparisons and scoring reuse supplier due diligence without inventing values or changing weighted scores',async t=>{
  const dir=await mkdtemp('/tmp/candidate-method-');
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const calls=[];
  const url='https://example.org/procurement/supplier/SKILL.md';
  const p=await createPlatform(dir,{
    webPageRead:async address=>{
      calls.push(address);
      if(address===url)return {url,status:200,type:'text/markdown',text:'---\nname: supplier-check\ndescription: Supplier due diligence.\n---\nCheck supplier identity against business registration. Request lead time and minimum order quantity.'};
      return {url:address,status:200,type:'text/xml',text:'<rss><item><title>Supplier due diligence</title><link>'+url+'</link></item></rss>'};
    },skillIndexRead:async()=>null
  });
  const candidates=[
    {sku:'CUP-1',name:'玻璃杯甲',source:'报价单甲',price:65,supplierName:'甲厂',dispatchHours:24,scores:{demand:60,competition:60,profit:60,supply:60,risk:60}},
    {sku:'CUP-2',name:'玻璃杯乙',source:'报价单乙',price:42,scores:{demand:80,competition:80,profit:80,supply:80,risk:80}}
  ];
  const goal=await p.create({requestId:randomUUID(),executionMode:'flow',text:'使用商品参数比较，执行供应商尽调'});
  await p.action(goal.id,{kind:'inputs',expectedVersion:goal.version,data:{candidates}});
  for(let i=0;i<7;i++)await p.pump();
  const live=p.goals().find(g=>g.id===goal.id);
  const compare=live.flow.nodes.find(n=>n.capability==='product.compare');
  assert.equal(compare.status,'succeeded');
  const delivery=live.artifacts.find(a=>compare.artifactIds.includes(a.id));
  assert.match(delivery.body,/supplier-check/);
  assert.match(delivery.body,/CUP-2.*未取得供货方身份/);
  assert.match(delivery.body,/起订量或规格待核实/);
  assert.doesNotMatch(delivery.body,/首批货款 ¥|供货方 报价单乙/);
  assert.equal(calls.length,2);
  const scored=await p.workforce.runSkill('selection.score',{goal:'按供应商尽调方法比较候选',candidates});
  await p.pump();
  const result=p.run(scored.id).result;
  assert.equal(result.sourcingMethods[0].source,'library');
  assert.deepEqual(result.metrics.ranked,[{sku:'CUP-2',score:80},{sku:'CUP-1',score:60}]);
  const ordinary=await p.workforce.runSkill('product.compare',{candidates});
  await p.pump();
  assert.equal(p.run(ordinary.id).result.sourcingMethods,undefined);
  assert.equal(calls.length,2);
});
