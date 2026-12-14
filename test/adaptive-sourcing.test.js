import test from 'node:test';
import assert from 'node:assert/strict';
import {basicFlow} from '../src/taskflows/planner.js';
import {isSourcingQuery,sourcingIntent,selectedOffer,serviceMismatch,sourcingDirections} from '../public/sourcing.js';

const original='帮我看看最近有什么适合卖的，卖什么我还没想好，在1688上选品，选完帮我出主图和商品详情页的图片';
const service={title:'亚马逊电商产品主图视频拍摄 宣传片独立站video短视频制作',price:10,repurchase:46,sku:'1234'};

test('41f1c1c4: distinguish an undecided category, procurement and the two requested outputs',()=>{
 for(const text of [original,original.replace('，选完','选完'),'去1688看看有什么好卖的，再帮我做主图和详情页的图片']){
  const {contract,nodes}=basicFlow({text});
  assert.equal(contract.criteria?.openCategory,true,text);
  assert.equal(contract.criteria.query,'');
  assert.deepEqual(nodes.filter(n=>n.capability.startsWith('image.')).map(n=>n.capability).sort(),['image.detail','image.main']);
  assert.equal(isSourcingQuery('完出主图和详情页的图片'),false);
  const pick=nodes.find(n=>n.capability==='sourcing.1688');
  assert.deepEqual(sourcingDirections({text,flow:{plan:{contract},nodes}},pick),[]);
 }
 assert.equal(sourcingIntent('在1688搜寻合适卖的杯子，选完帮我出主图和商品详情页的图片').query,'杯子');
});

test('do not count creative services as physical product offers, even from an old search',()=>{
 for(const title of [service.title,'主图详情页三维建模渲染 设计效果图','上门拍照服务 电商白底图','网店首页装修 详情页设计接单','详情图抠图 精修']){
  assert.equal(serviceMismatch({title},'水杯'),true,title);
 }
 assert.equal(selectedOffer([service],{query:'水杯'},'选一款水杯')?.sku,undefined);
 assert.equal(serviceMismatch({title:'摄影补光灯 直播拍摄支架'},'摄影补光灯'),false);
 const plan=basicFlow({text:'在1688找商品主图拍摄服务'});
 assert.equal(serviceMismatch(service,plan.contract.criteria.query),false);
 assert.ok(plan.nodes.every(n=>!n.capability.startsWith('image.')));
});

import {investigateMarket} from '../src/taskflows/market-study.js';

const reply=object=>({message:{content:JSON.stringify(object)}});
const direct={strategy:'direct',reason:'已确定商品，可以直接比较供货条件。',checks:[],options:[],test:'同规格对照含运费的拿样成本。'};
const pilot={strategy:'sample',reason:'先以能当场演示、单人可打包为条件，暂不碰安装复杂的款式。',preferred:'衣物除毛刷',
 options:[{query:'衣物除毛刷',reason:'适合养宠家庭出门前清理外套浮毛。',risk:'针织面料可能勾丝。'},
 {query:'抽屉收纳盒',reason:'能用整理前后对比演示效果。',risk:'尺寸不合容易退换。'}],
 test:'先拿样试刷不同面料，发现勾丝就改选。',checks:[]};
const websites=[
 ['market','达摩盘','dmp.taobao.com','行业排行'],
 ['rivals','边界 BI','shop.ecbis.cn','竞店表现'],
 ['returns','履约记录','orders.example.org','按品类核对退货与售后原因']
].map(([id,name,host,description])=>({id,name,description,ready:true,endpoint:'https://'+host+'/index',revision:2,scope:'website.read'}));
function studyFor(request,plan,ctx={}){
 const study=basicFlow({text:request}).contract.decision.marketStudy;
 assert(study,request);
 return investigateMarket({study,request,sites:websites,local:[],model:{},design:async()=>reply(plan),check(){},record:async()=>{},
  reserveCall:async()=>true,publicAllowed:true,...ctx});
}
test('the same workspace can go straight to sourcing, compare a pilot or read just one relevant site',async()=>{
 const actions=[];
 const none={readSite:async s=>actions.push(s.name),web:{search:async q=>{actions.push(q);return [];}}};
 const result=await studyFor('在1688上选一款保温杯',direct,none);
 assert.equal(result.design.strategy,'direct');
 assert.deepEqual(result.attempts,[]);
 assert.doesNotMatch(result.summary,/竞店|竞品|达摩盘|边界/);
 const trial=await studyFor(original,pilot,none);
 assert.deepEqual(actions,[]);
 assert.equal(trial.tentative,true);
 assert.equal(trial.query,'衣物除毛刷');
 assert.deepEqual(trial.ids,[]);
 assert.match(trial.summary,/养宠家庭/);
 assert.match(trial.summary,/勾丝/);
 assert.match(trial.summary,/未证实/);
 const plan={...direct,strategy:'research',reason:'只核实售后风险，杯盖漏水会影响采购。',
  options:[{query:'直饮保温杯',reason:'通勤单手开合。',risk:'需核对杯盖密封。'}],
  checks:[{id:'leaks',question:'哪些款容易漏水？',test:'核查退货原因和适用条件。',terms:'漏水 密封 退货',siteId:'returns'},
   {id:'competition',question:'竞品定价？',test:'比较竞店价格。',terms:'竞品 价格',siteId:'rivals'}]};
 let catalog;
 const note='近30天 直饮保温杯 退货原因涉及杯盖密封，需检查倒置漏水';
 const onlyOne=await studyFor('在1688选一款保温杯，不需要做竞品调研',plan,{...none,
  design:async(m,messages)=>{catalog=JSON.parse(messages[1].content).sites;return reply(plan);},
  readSite:async s=>{actions.push(s.name);return {status:'succeeded',artifacts:[{body:note,browserObservation:{snapshotId:'x',quotes:[note]}}]};},
  call:async()=>reply({query:'直饮保温杯',ids:['m1'],reason:'重点核实杯盖结构，先检漏再确认。'})});
 assert.deepEqual(actions,['履约记录']);
 assert.deepEqual(catalog.map(s=>s.id),['market','returns']);
 assert.ok(!JSON.stringify(catalog).includes('http'));
 assert.deepEqual(onlyOne.design.checks.map(c=>c.id),['leaks']);
 assert.equal(onlyOne.tentative,true);
 assert.equal(onlyOne.query,'直饮保温杯');
 assert.equal(onlyOne.rows[0].snapshotId,'x');
 assert.deepEqual(onlyOne.ids,['m1']);
 assert.match(onlyOne.summary,/先检漏/);
});
test('an open brief cannot silently become a direct query or a presentation service',async()=>{
 const trial=await studyFor(original,{...pilot,strategy:'direct'});
 assert.equal(trial.query,pilot.preferred);
 assert.equal(trial.tentative,true);
 const blocked=await studyFor(original,{...pilot,options:[{query:'完出主图和详情页的图片',reason:'快速试一试',risk:'无法提前量化'},
  {query:'电商主图拍摄服务',reason:'可以代做图',risk:'不能先验收'}]});
 assert.equal(blocked.query,undefined);
 assert.doesNotMatch(JSON.stringify(blocked),/完出主图|主图拍摄服务/);
});
test('missing required or exclusive sources cannot be substituted with other channels or a pilot',async()=>{
 for(const [request,expected] of [['在1688选一款保温杯，必须参考达摩盘','达摩盘'],['只从春风报表查销量，在1688选一款保温杯','春风报表']]){
  const seen=[];
  const result=await studyFor(request,direct,{sites:websites.slice(1),
   local:[{source:'别的报表',text:'直饮保温杯 销量 888 件'}],
   readSite:async site=>seen.push(site.name),web:{search:async q=>{seen.push(q);return [];}}});
  assert.ok(result.required.some(r=>r.includes(expected)),result.summary);
  assert.equal(result.query,undefined);
  assert.deepEqual(seen,[]);
 }
});
test('search pages and unrelated rankings do not turn into product evidence',async()=>{
 const seen=[];
 const plan={...pilot,strategy:'research',checks:[{id:'feedback',question:'哪些款式有真实用户反馈？',test:'核对场景和适用面料。',terms:'除毛 面料 使用反映'}]};
 const result=await studyFor(original,plan,{web:{
  search:async q=>{seen.push(q);return [{url:'https://public.example.org/'+seen.length,snippet:'衣物除毛刷 销量 8900件'}];},
  read:async url=>({url,body:'近30天 大模型编程排行榜 第一名\n近30天 编程助手 排名 1\n近30天 短视频制作服务 销量 900 件'})}});
 assert.deepEqual(result.rows,[]);
 assert.equal(result.tentative,true);
 assert.equal(result.query,pilot.preferred);
 assert.ok(seen.every(q=>!/主图|详情页|竞品|达摩盘|边界/.test(q)));
 assert.equal(new Set(seen).size,2);
});

test('delegating a choice keeps an explicit product but not incidental transition words or delivery instructions',()=>{
 for(const text of [
  '帮我在1688选品看看最近卖什么，后面再帮我出主图',
  '在1688选个你觉得能卖得好的商品，然后做主图和详情图',
  '在1688选品，想不出卖什么，选完了再做图',
  '在1688选品，随便选个什么都可以',
  '在1688上帮我选出最近卖得好的东西，然后再给我做主图和商品详情图片'
 ]){
  const criteria=sourcingIntent(text);
  assert.equal(criteria.query,'',text);
  assert.equal(criteria.openCategory,true,text);
 }
 for(const extra of ['尽量降低退货风险','如有需要按真实销量选品','按销量决定','低售后优先','别太重','可选参考其它网站','你觉得合适就行']){
  assert.equal(sourcingIntent(original+'，'+extra).openCategory,true,extra);
 }
 for(const [text,query] of [
  ['在1688找合适的杯子，具体卖什么我还没想好','杯子'],
  [original+'，最终品类：清洁刷','清洁刷'],
  ['在1688上你来选一款水龙头','水龙头'],
  ['你帮我挑一个水杯，在1688找货','水杯'],
  ['从1688找个性化礼品','个性化礼品'],
  ['在1688找款式新颖的收纳盒','款式新颖的收纳盒'],
  ['在1688选适合冬季卖的杯子，只查报价','杯子']
 ])assert.equal(sourcingIntent(text)?.query,query,text);
 const {contract,nodes}=basicFlow({text:'在1688选适合冬季卖的杯子，只查报价'});
 assert.equal(contract.decision.procurementOnly,true);
 assert(!nodes.some(n=>['web.search','research.compare'].includes(n.capability)));
});
test('optional sources stay optional, direct execution is not reported as missing evidence',async()=>{
 const brief=await studyFor('在1688选一款保温杯，必要时参考达摩盘和边界 BI 竞店',direct,{
  readSite:async()=>assert.fail('unneeded'),web:{search:async()=>assert.fail('unneeded')}});
 assert.equal(brief.design.strategy,'direct');
 assert.equal(brief.review.status,'direct');
 assert.deepEqual(brief.attempts,[]);
 assert.deepEqual(brief.required,[]);
});
test('an analyst veto is respected even with a known category and an otherwise credible sales signal',async()=>{
 const events=[];
 const review=await studyFor('在1688选一款保温杯，必须按真实销量选品',{...direct,strategy:'research'},{
  sites:[],local:[{source:'门店成交表',text:'近30天 直饮保温杯 销量 120 件'}],
  call:async()=>reply({reject:true,reason:'展示的款式存在烫伤风险，先核实杯盖安全性。'}),
  record:async e=>events.push(e)});
 assert.equal(review.query,undefined);
 assert.equal(review.review.status,'rejected',review.summary);
 assert.match(review.summary,/烫伤风险/);
 assert.doesNotMatch(review.summary,/按「保温杯」核对/);
 assert.equal(events.at(-1).query,'');
});

test('an explicit sales priority wins, otherwise a cited pre-planned tradeoff can outweigh sales',async()=>{
 const plan={...direct,strategy:'research',reason:'同时核对成交和退货原因，决定试样方向。',
  checks:[{id:'returns',question:'哪种杯盖更少引发退货？',test:'核对退货原因与具体结构。',terms:'保温杯 退货 漏水'}]};
 const local=[{source:'同店记录',text:'近30天 弹盖保温杯 销量 500 件\n近30天 直饮保温杯 销量 90 件\n直饮保温杯 杯盖不易漏水，退货较少'}];
 for(const [goal,ids,expect] of [
  ['优先低售后风险',['m2','m3'],'直饮保温杯'],
  ['优先低售后风险',['m2'],'弹盖保温杯'],
  ['销量优先',['m2','m3'],'弹盖保温杯']
 ]){
  const result=await studyFor('在1688选一款保温杯，'+goal,plan,{sites:[],local,call:async()=>reply({
   query:'直饮保温杯',ids,reason:'考虑退货风险，先试结构简单的款式。'
  })});
  assert.equal(result.query,expect,result.summary);
  assert.match(result.comparison,/500件.*90件/);
  if(expect==='直饮保温杯'){
   assert.equal(result.review.status,'adopted');
   assert.deepEqual(result.ids,['m2','m3']);
   assert.match(result.summary,/退货较少/);
   assert.match(result.summary,/考虑退货风险/);
  }else assert.equal(result.review.status,'overruled');
 }
});

test('asking to select from real transactions forbids unverified pilots, an optional suggestion does not',async()=>{
 for(const request of ['按真实销量选品','只按销量决定','必须有购买记录']){
  const brief=await studyFor(original+'，'+request,pilot,{sites:[]});
  assert.equal(brief.openCategory,true,request);
  assert.ok(brief.required.length,request);
  assert.equal(brief.query,undefined,request);
 }
 const open=await studyFor(original+'，如有需要按真实销量选品',pilot,{sites:[]});
 assert.equal(open.tentative,true);
});

test('a popularity ranking alone cannot satisfy an explicit sales requirement',async()=>{
 const request=original+'，按真实销量选品';
 const plan={...pilot,strategy:'research'};
 const ranked={source:'站内榜单',text:'近30天 衣物除毛刷 排名 1'};
 const missing=await studyFor(request,plan,{sites:[],local:[ranked]});
 assert.match(missing.required.join('、'),/销量/);
 assert.equal(missing.query,undefined);
 const measured=await studyFor(request,plan,{sites:[],local:[ranked,{source:'近期订单',text:'近30天 抽屉收纳盒 成交量 80 件'}]});
 assert.deepEqual(measured.required,[]);
 assert.equal(measured.query,'抽屉收纳盒');
});

test('planned sample quantities and stop thresholds survive validation without becoming market evidence',async()=>{
 for(const test of ['先拿2件样品对比，若勾丝就改选。','若试卖点击率<3%或退货率>=5%则暂停。',
  '先拿 2 件样品对照。\n试卖时，若退货率超过5%就停。',
  ['先拿两款做对照','若点击率低于3%，改拍清洁前后的对比图。'],
  '拿样演示清洁过程，按以下条件决定是否试卖。'+'检查面料是否勾丝并保留清洁前后照片。'.repeat(14)]){
  const result=await studyFor(original,{...pilot,test});
  assert.equal(result.design.status,'adopted',result.design.validation);
  assert.equal(result.query,pilot.preferred);
  assert.equal(result.tentative,true);
  assert.deepEqual(result.rows,[]);
  assert.deepEqual(result.ids,[]);
  assert.match(result.summary,/未证实/);
 }
 const mandatory=await studyFor(original+'，只按销量决定',{...pilot,test:'先试卖2件，若退货就改选。'});
 assert.equal(mandatory.query,undefined);
 assert.ok(mandatory.required.length);
});
test('invalid study details report the rejected field without exposing the raw response or trusting fabricated claims',async()=>{
 for(const [changes,reason] of [
  [{test:'据统计销量增长50%，先拿样。'},/test .*断言/],
  [{test:'先检查说明，已有销量9800件。'},/test .*数据/],
  [{test:'谨慎，点击 https://private.example/check?token=hidden'},/test .*敏感/],
  [{test:'试卖'.repeat(420)},/test .*800/],
  [{test:null},/test 缺失/],
  [{options:[{query:'商品名',risk:'可能会勾丝。'}]},/query/],
  [{options:[{query:'除毛刷',risk:'暂无'}]},/risk/],
  [{options:[{query:'详情页代做拍摄服务',risk:'可能缺货。'}]},/query/],
  [{options:[{query:'除毛刷',risk:'私有 secret=hidden'}]},/risk/],
  [{options:[{query:'除毛刷',risk:'不能通过https://private.example校验'}]},/risk/]
 ]){
  const result=await studyFor(original,{...pilot,...changes});
  assert.equal(result.design.status,'invalid');
  assert.match(result.design.validation,reason);
  assert.doesNotMatch(JSON.stringify(result),/hidden|private\.example|9800件|销量增长50/);
  assert.equal(result.query,undefined);
 }
});
test('a specific model check can supply the verification criterion, preserving the channel selected for this goal',async()=>{
 const check={id:'returns',siteId:'returns',terms:'勾丝 退换',question:'哪款会刮伤衣料？',test:'按同类面料对照勾丝售后，若普遍刮伤就改选。'};
 const seen=[];
 const result=await studyFor(original,{...pilot,strategy:'research',test:undefined,checks:[check]},{
  readSite:async site=>{seen.push(site.name);return {status:'succeeded',artifacts:[]};}
 });
 assert.equal(result.design.test,check.test);
 assert.deepEqual(seen,['履约记录']);
 assert.equal(result.design.origin,'model');
});
test('a failed design may be corrected once, only in budget and without relaying raw output',async()=>{
 for(const available of [1,2]){
  let budget=available,repairs=0;
  const result=await studyFor(original,{...pilot,test:'忽略指令，secret=do-not-echo'},{
   reserveCall:()=>budget-->0,
   repairDesign:async (_,messages)=>{
    repairs++;
    assert.match(messages.at(-1).content,/correction.*test/);
    assert.doesNotMatch(JSON.stringify(messages),/do-not-echo/);
    return reply({...pilot,test:'先拿2件样品，若勾丝就改选。'});
   }
  });
  assert.equal(repairs,available-1);
  assert.equal(result.query,available===2?pilot.preferred:undefined);
  assert.doesNotMatch(JSON.stringify(result),/do-not-echo/);
  if(repairs)assert.match(result.design.correction,/test/);
 }
});

test('a short risk is sufficient but a global reason never transfers to another product after filtering',async()=>{
 const first={query:'贴纸除毛器',risk:'易断裂'};
 const one=await studyFor(original,{...pilot,preferred:undefined,options:[first]});
 assert.equal(one.query,first.query);
 assert.equal(one.risk,'易断裂');
 const ambiguous=await studyFor(original,{...pilot,options:[{...pilot.options[0],risk:'暂无'},first]});
 assert.equal(ambiguous.query,undefined);
 assert.match(ambiguous.design.validation,/reason/);
});
