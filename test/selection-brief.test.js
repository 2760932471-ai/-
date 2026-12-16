import test from 'node:test';
import assert from 'node:assert/strict';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {selectionDocument} from '../public/selection-report.js';
import {selectionBriefSections} from '../public/selection-brief.js';

const sample={source:'边界 BI',location:'报表第 2 行 · 字段 商品名称,规格,价格',quote:'甲款,短柄,109'};
const focus={priority:'优先验证',name:'便携短柄',scenario:'出门收纳',observation:'甲款有短柄规格。',
 hypothesis:'携带时可能更省空间。',alternative:'也可能只为减少重量。',test:'试装同一只包。',
 goWhen:'不影响握持且更易收纳',stopWhen:'装不下或不易握持',citationIds:['q1']};
const answer={decision:'verify',path:'new',directions:[focus],requirements:['保留有效握持区，缩短闲置柄尾。'],
 competitors:['虚构对手'],benchmarks:[{citationId:'q1',feature:'短柄'},{citationId:'q4',feature:'虚构特点'}],
 supplyChecks:['采购核价'],concept:{consumer:'携带时会占多少地方？',competition:'对照同类手柄的握持区。',
 position:'小包收纳的短柄提案',value:'缩短柄尾，试装后再判断空间收益。',content:{detail:['摆出日常随身物品','对照柄尾尺寸'],
 main:'拍摄收纳场景',sku:'按长度区分',video:['试握','装包'],faq:'是否硌手？需先试握。'},pending:['产品部回传实测尺寸']}};
async function select(input=answer,ref=sample,qualitative=true){
 const response=await runOpportunity({goal:'评估方向',observations:[{skillId:'analysis.product_styles',body:'对照原表',citations:[ref]}],
  muyajuProcess:{qualitative,category:'手持产品',priceBand:'99–199 元',independentReview:{state:'enough'}}},
  {model:{},modelCall:async(_,messages)=>{
   assert.match(messages[0].content,/benchmarks.*concept/);
   return {message:{content:JSON.stringify(input)}};
  }});
 assert.equal(response.status,'succeeded',response.summary);
 return response.artifacts[0];
}

const headings=['产品方向','参考竞品','机会依据','产品要求','供给待核实项','整理输入','分析消费者与竞品','确定核心定位','将特点转成价值','形成内容方案','待核实清单'];
test('handoff and draft use the leading direction, keep requirements distinct and bind an actual comparison to the cited row',async()=>{
 const {opportunity:o,body}=await select();
 assert.deepEqual(o.handoff.requirements,answer.requirements);
 assert.equal(o.handoff.references.length,1);
 assert.match(o.handoff.references[0],/甲款.*短柄.*边界 BI/);
 assert.match(o.handoff.direction,/便携短柄.*出门收纳.*99–199/);
 assert.deepEqual(selectionBriefSections(o).flatMap(s=>s.rows.map(r=>r.label)),headings);
 for(const label of [...headings,'详情页逐屏 2','主图','SKU 选择','视频分镜 2','消费者答疑','待实物核验'])assert.ok(body.includes(label),label);
 assert.doesNotMatch(body,/虚构/);
 assert.equal(o.concept.position,answer.concept.position);
 assert.equal(o.decision,'verify');
});

test('legacy, held and strict replies can still produce a brief without inventing competitor details',async()=>{
 const ref={...sample,ownSku:'本店款'};
 const {opportunity:o,body}=await select({...answer,decision:'hold',concept:undefined,requirements:undefined},ref);
 assert.match(body,/暂缓推进/);
 assert.match(o.handoff.references[0],/尚无可核对/);
 assert.notDeepEqual(o.handoff.requirements,[focus.test]);
 assert.match(o.concept.content.faq,/待样品验证/);
 const strict=await select({...answer,decision:'advance',direction:'便携款',scenario:'出门收纳',ownFit:'待核',
  limits:['上新不代表成交'],reasons:[{text:'上新有短柄规格',citationIds:['q1']}]},sample,false);
 assert.equal(strict.opportunity.decision,'verify');
 assert.match(strict.opportunity.handoff.direction,/便携款/);
 assert.match(strict.body,/选品与采购交接单[\s\S]*内容策划提案/);
});

test('the export replaces hypotheses only with reviewed outputs belonging to the current product and published evidence',async()=>{
 const base={goalId:'goal',version:1,status:'draft'};
 const card={...base,...await select(),id:'c',taskId:'decision',runId:'r'};
 const b={confirmed:true,source:'我方验收单',productName:'样品',facts:['可折叠'],opportunityId:card.id};
 const g={id:'goal',version:1,stage:'review',text:'选品',skillData:{copyBrief:b},artifacts:[card],
  flow:{plan:{dispatch:{planning:true,muyajuProcess:{}}},nodes:[{id:'decision',capability:'analysis.opportunity',runId:'r',status:'succeeded',artifactIds:['c']}],
  evidenceChain:{version:1,items:[{id:'c-1',conclusion:'短柄的收纳机会',sources:[{title:sample.source,quote:sample.quote}]}]}}};
 for(const key of ['position','detail','review']){
  const kind='planning.'+key;
  const node={id:key,capability:kind,runId:'run-'+key,status:'succeeded',artifactIds:[key]};
  const planning={kind,opportunityId:'c',briefId:key==='position'?null:'position',factsVersion:'v1',
   sections:[{factQuotes:b.facts,role:key==='review'?'answer':'content'}],pending:['上架前检查适用范围']};
  if(key==='position')planning.strategy={inputs:'我方样品',consumer:'收纳',competition:'对照固定手柄',position:'折叠后收纳',value:'折起手柄，方便放入包内。'};
  g.artifacts.push({...base,id:key,taskId:key,runId:node.runId,planning});
  g.flow.nodes.push(node);
  g.flow.evidenceChain.items.push({id:key+'-1',conclusion:key==='review'?'支持折叠吗？可折叠。':'展示折叠动作',sources:[{title:'验收单',quote:'可折叠'}]});
 }
 const {html}=await selectionDocument(g);
 assert.match(html,/产品与内容策划方案[\s\S]*折叠后收纳[\s\S]*详情页逐屏[\s\S]*消费者答疑/);
 assert.doesNotMatch(html,/小包收纳的短柄提案|拍摄收纳场景|视频分镜|待实物核验/);
 for(const change of [x=>x.artifacts[2].planning.factsVersion='old',x=>x.artifacts[3].partial=true,
  x=>x.artifacts[3].planning.briefId='old',x=>x.artifacts[2].planning.opportunityId='other',x=>x.flow.evidenceChain.items.pop(),
  x=>x.skillData.copyBrief.confirmed=false,x=>x.skillData.copyBrief.facts=['固定式'],x=>x.skillData.copyBrief.facts=['不可折叠']]){
  const altered=structuredClone(g);
  change(altered);
  const draft=(await selectionDocument(altered)).html;
  assert.match(draft,/待实物核验[\s\S]*小包收纳的短柄提案/);
  assert.doesNotMatch(draft,/产品与内容策划方案|折叠后收纳|展示折叠动作/);
 }
});
