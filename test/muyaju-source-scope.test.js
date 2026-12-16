import test from 'node:test';
import assert from 'node:assert/strict';
import {runSelectionAnalysis,scopedSelectionEvidence} from '../src/workforce/selection-analysis.js';
import {tmallTableProducts} from '../src/workforce/consumer-evidence.js';

const plan={path:'opportunity',category:'花洒',priceBand:'价格带 80–150 元',gaps:[],steps:[],
 sources:[{name:'达摩盘',purpose:'热销新品'},{name:'生意参谋',purpose:'同类目交易'}]};
const at='2026-12-13T08:20:00Z';
const dmp='https://dmp.taobao.com/index_new.html#!/compete/market-rank',sycm='https://sycm.taobao.com/';
const report=(name,source,...tables)=>({title:name,evidence:source,browserObservation:{observedAt:at,snapshotOnly:true,tables}});
const products=[['天猫商品ID','商品名称','售价','统计周期','近7日成交量','SKU'],
 ['11','单把龙头','125','近一周','338','A1'],['12','恒温花洒','169','近一周','15','A2'],['13','手持花洒','90','近一周','321','A3']];
const observed=report('达摩盘',dmp,products);
const findings=(e,quote)=>({conclusion:'仅描述本期记录',evidence:[{id:e.id,quote}],limitations:['没有基期']});
const run=(id,data,answer)=>runSelectionAnalysis('analysis.'+id,{goal:'为花洒找新品',muyajuProcess:plan,...data},
 {model:{},modelCall:async(_,messages)=>{
  const q=JSON.parse(messages[1].content);
  const rows=answer(q,messages[0].content);
  return {message:{content:JSON.stringify({findings:rows})}};
 }});

test('employee uses the commissioned category and price scope before selecting a Tmall page, citing original table offsets',async()=>{
 const data={observations:[observed]};
 const {materials}=scopedSelectionEvidence({...data,muyajuProcess:plan});
 assert.deepEqual(tmallTableProducts(materials),['https://detail.tmall.com/item.htm?id=13']);
 const result=await run('market_trend',data,(q,prompt)=>{
  assert.equal(q.muyajuProcess.priceBand,plan.priceBand);
  assert.match(prompt,/按渠道.*统计期间/);
  assert.match(prompt,/跨渠道验证.*总控/);
  assert.match(prompt,/热销新品/);
  assert.equal(q.tableChecks[0].rowCount,1);
  assert.doesNotMatch(q.evidence[0].text,/单把龙头|恒温花洒/);
  return [findings(q.evidence[0],'手持花洒')];
 });
 assert.equal(result.status,'succeeded',result.summary);
 const [file]=result.artifacts,[ref]=file.citations;
 assert.match(ref.location,/取数表第 4 行/);
 assert.equal(ref.source,dmp);
 assert.equal(ref.variant,'A3');assert.equal(ref.ownSku,undefined);
 assert.equal(ref.productUrl,'https://detail.tmall.com/item.htm?id=13');
 assert.equal(ref.period,'近一周');
 assert.equal(ref.observedAt,at);
 assert.match(ref.quote,/321/);
 assert.equal(file.sourceReports[0].used,true);
 assert.match(file.body,/没有基期/);
 assert.match(file.body,/品类不匹配 1 条/);
 assert.match(file.body,/目标价带外 1 条/);
});

test('out-of-scope rows cannot be used as market evidence, but unknown amounts are disclosed rather than guessed',async()=>{
 const data={table:{source:'竞品表',csv:'商品,售价\n水龙头,90\n手持花洒,180'}};
 const blocked=await run('market_competition',data,()=>assert.fail('No matching products'));
 assert.equal(blocked.status,'needs_input');assert.match(blocked.summary,/符合委托范围/);
 const sparse=await run('market_competition',{table:{source:'竞店',csv:'商品,客单价\n手持花洒,201'}},q=>[findings(q.evidence[0],'手持花洒')]);
 assert.equal(sparse.status,'succeeded');
 assert.match(sparse.artifacts[0].body,/售价待核/);
});

test('each channel reports its own evidence and does not cite unused sheets or the schedule',async()=>{
 const other=report('生意参谋',sycm,[['商品名称','支付人数'],['手持花洒','200']]);
 const data={observations:[report('达摩盘',dmp,products,products),other]};
 const result=await run('market_trend',data,({evidence})=>{
  assert.equal(new Set(evidence.map(r=>r.id)).size,3);
  return [findings(evidence[1],'手持花洒'),findings(evidence[2],'手持花洒')];
 });
 assert.equal(result.status,'succeeded',result.summary);
 const [a]=result.artifacts;
 assert.deepEqual(a.sourceReports.map(row=>row.used),[false,true,true]);
 assert.match(a.citations[0].title,/表格 2/);
 assert.deepEqual(a.citations.map(ref=>ref.source),[dmp,sycm]);
 assert.match(a.body,/本项未引用/);
 const mixed=await run('market_trend',data,({evidence})=>[{conclusion:'擅自汇总结论',evidence:[0,2].map(i=>({id:evidence[i].id,quote:'手持花洒'}))}]);
 assert.equal(mixed.status,'needs_input');assert.match(mixed.summary,/按渠道/);
});

test('a structured citation cannot join unrelated records or confer ownership on a competitor',async()=>{
 const csv='归属,商品,SKU,售价,商品ID,功能\n自有,手持花洒,MY-1,39,77,"密封圈\n可拆"\n竞品,手持花洒,MY-2,139,89,止水';
 const input={table:{source:'产品部',csv}};
 const result=await run('product_styles',input,({evidence})=>['密封圈','止水'].map(q=>findings(evidence[0],q)));
 assert.equal(result.status,'succeeded',result.summary);
 const [own,external]=result.artifacts[0].citations;
 assert.equal(own.ownSku,'MY-1');
 assert.equal(external.ownSku,undefined);
 assert.equal(own.productUrl,undefined);
 assert.match(own.location,/第 2–3 行/);
 assert.match(external.location,/第 4 行/);
 for(const fragment of ['手持花洒','可拆"\n竞品','商品,SKU']){
  const rejected=await run('product_styles',input,({evidence})=>[findings(evidence[0],fragment)]);
  assert.equal(rejected.status,'needs_input');
 }
});

test('consumer insight keeps feedback, ownership, date and permissions local to the cited row',async()=>{
 const csv='归属,商品,SKU,评价内容,昵称,日期\n自有,花洒,MF-1,喷头漏水,不可见A,周一\n竞品,花洒,MF-2,凹槽有积水,不可见B,周二';
 const result=await run('customer_feedback',{table:{source:'反馈',csv}},({evidence})=>{
  assert.equal(evidence.length,2);
  return evidence.map(r=>findings(r,r.text));
 });
 assert.equal(result.status,'succeeded',result.summary);
 const [own,other]=result.artifacts[0].citations;
 assert.equal(own.ownSku,'MF-1');assert.equal(other.ownSku,undefined);
 assert.match(other.location,/第 3 行.*周二/);assert.equal(other.period,undefined);
 assert.doesNotMatch(JSON.stringify(result),/不可见/);
});

test('a competitor record with a comparison SKU cannot authorize a handoff for our SKU',async()=>{
 const csv='店铺,归属,商品,SKU,我方SKU,统计期间\n甲店,竞品,手持花洒,COMP-1,OWN-2,11月';
 const result=await run('product_styles',{table:{source:'对标款',csv}},q=>[findings(q.evidence[0],'COMP-1')]);
 assert.equal(result.status,'succeeded',result.summary);
 const [ref]=result.artifacts[0].citations;
 assert.equal(ref.ownSku,undefined);
 assert.equal(ref.variant,'COMP-1');
 assert.equal(ref.period,'11月');
 assert.doesNotMatch(result.artifacts[0].body,/表头未注明统计期间/);
});

test('redaction preserves source line references through multiline fields and filtering',async()=>{
 const csv='店铺,商品信息,到手价,账号\n甲店,面盆龙头,88,"不能发送\n给模型"\n乙店,恒温花洒,129,私人数据';
 const result=await run('market_competition',{table:{source:'边界 BI 上新',csv}},q=>{
  assert.doesNotMatch(JSON.stringify(q),/不能发送|私人数据|面盆龙头/);
  return [findings(q.evidence[0],'恒温花洒')];
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.artifacts[0].citations[0].location,/取数表第 4 行/);
 assert.match(result.artifacts[0].body,/乙店,恒温花洒,129/);
});

test('explicit search fields support keyword reporting independently of unrelated prices and traffic',async()=>{
 const reportData=report('生意参谋',sycm,[['搜索词','搜索人数'],['低水压花洒','200']]);
 const reply=await run('keyword_demand',{observations:[observed,reportData]},({evidence})=>{
  assert.deepEqual(evidence.map(e=>e.source),[sycm]);
  return [findings(evidence[0],'低水压花洒')];
 });
 assert.equal(reply.status,'succeeded');
 assert.equal(reply.artifacts[0].evidence,sycm);
});

test('board history and recomputed averages keep original source lines through scope filtering',async()=>{
 const csv='商品ID,快照日期,品类,榜单,上架天数,排名,交易额,支付买家数\nA,2026-05-02,龙头,搜索榜,20,25,1000,10\nB,2026-05-02,花洒,搜索榜,30,20,2600,20\nB,2026-05-03,花洒,搜索榜,31,19,2800,20\nC,2026-05-02,花洒,搜索榜,30,2,600,2';
 const result=await run('market_trend',{table:{source:'达摩盘',csv}},q=>{
  assert.deepEqual(q.businessChecks[0].averagePerBuyer.map(r=>r.row),[3,4,5]);
  assert.equal(q.selectionCenter.history.examples[0].current.row,4);
  assert.equal(q.selectionCenter.history.examples[0].previous.row,3);
  assert.equal(q.selectionCenter.newProducts.examples[0].search.row,4);
  return [findings(q.evidence[0],'2800,20')];
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.artifacts[0].citations[0].location,/第 4 行/);
 const rejected=await run('market_trend',{table:{source:'达摩盘',csv}},q=>[findings(q.evidence[0],'280')]);
 assert.equal(rejected.status,'needs_input');
});

test('ranking checks recognize a native dashboard title and do not merge ranks from another site',async()=>{
 const table=[['天猫商品ID','统计日期','榜单','排名','上架天数'],['13','2026-12-12','搜索热门','5','30']];
 const data={observations:[report('搜索热门',dmp,table),report('市场洞察',sycm,table)]};
 const result=await run('market_trend',data,q=>{
  assert.equal(q.selectionCenter.sourceRows,1);
  assert.equal(q.selectionCenter.newProducts.count,1);
  return [findings(q.evidence[0],'搜索热门')];
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].citations[0].source,dmp);
});

test('上级品类只用于解释搜索词，不能扩大商品、评论或采购范围',()=>{
 const words=[['搜索词','搜索人数'],['可拆洗花洒','560'],['手持花洒','900'],['水槽','300']];
 const labels=[['商品名称','搜索词','价格'],['恒温花洒','可拆洗花洒','129']];
 const {materials,limitations}=scopedSelectionEvidence({muyajuProcess:{...plan,category:'手持花洒',keywordCategory:'花洒',priceBand:'99–199 元'},
  observations:[observed,report('搜索排行',sycm,words,labels)]});
 const all=materials.map(m=>m.text).join('\n');
 assert.match(all,/可拆洗花洒/);
 assert.match(all,/手持花洒/);
 assert.doesNotMatch(all,/恒温花洒|水槽|龙头/);
 assert.match(limitations.join('\n'),/只能作为需求线索/);
});
