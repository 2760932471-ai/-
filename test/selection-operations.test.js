import test from 'node:test';
import assert from 'node:assert/strict';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {assessGoal,reviewBasis} from '../src/taskflows/goal-supervision.js';
import {readOwnerDecisions,ownerMessage} from '../src/workforce/selection-decisions.js';
import {reviewResearch} from '../src/workforce/research-review.js';
import {selectionOwnerId} from '../public/employee-categories.js';

const goal='手持花洒哪些方向值得先试？';
const answer=response=>({message:{content:JSON.stringify(response)}});
const example={name:'常用水型单手切换',priority:'优先验证',path:'new',refs:['e1'],
 scenario:'洗发时单手拿着喷头切换水型',observation:'站外有多档款，直播销量与昨日销量落在相同区间。',
 hypothesis:'不同水型可能分担冲洗动作，使用者会主动切换。',
 alternative:'直播展示可能更吸引注意，实际只用默认档。',
 simpler:'先用普通喷头演示冲洗角度',tradeoff:'先比较实际操作，避免为演示效果改模。',
 test:'同一水压下遮住档位标识，观察洗发和冲墙时的切换动作。',
 goWhen:'不同动作主动选择不同水型，再询同规格样品。',
 stopWhen:'只用默认档则停止加档，改试角度说明。',
 owner:'产品部',requirement:'单手可以找到常用档',supplyQuestion:'现有公模能否单手拨动，可否借样并分别报单头价？'};
const row={id:'r1',source:'蝉妈妈导出表',location:'第 2 行 · 字段 商品,昨日销量,直播销量',quote:'手持花洒多档,10~50,10~50',clueOnly:true};
const skill='analysis.product_styles';
const backup={...example,name:'比较切换阻力',priority:'备选',refs:['e2'],observation:'另一款标注轻触。',tradeoff:'先核对按键回弹。'};
function study(rows=[row]){
 const file={id:'a',title:'样本',body:'',version:1,runId:'r',skillId:skill,verifiedQuotes:rows.length,citations:rows};
 const assignment={employeeId:selectionOwnerId};
 const research={decision:goal,finishWhen:'有方向',sources:[],qualitative:true};
 const dispatch={employeeId:selectionOwnerId,skills:[{id:skill}],commission:{...assignment,mode:'lead',employeeName:'选品负责人',goal},
  muyajuProcess:{research,qualitative:true,category:'手持花洒',priceBand:'99–199 元'}};
 const nodes=[{id:'s',capability:skill,artifactIds:['a'],status:'succeeded',runId:'r',assignment},{capability:'analysis.opportunity'}];
 return {version:1,artifacts:[file],flow:{nodes,model:{},plan:{dispatch},supervision:{work:[],changes:[],sources:[],methods:[]}}};
}
async function decide(g,candidates=[example],review,objection=''){
 const calls=[];
 const model=async(_,messages)=>{
  const request=JSON.parse(messages[1].content);
  calls.push(request);
  if(request.phase==='employee_recommendation')return answer({candidates,objection});
  if(request.phase==='goal_review')return answer({
   state:'enough',refs:request.evidence.map(e=>e.ref),reason:'仅支持试验。',
   candidateReviews:request.advice?.candidates.map(c=>({id:c.id,refs:c.refs,decision:'support',reason:'可以对照验证。'})),
   ...review?.(request)
  });
  throw Error('unexpected model call');
 };
 const verdict=await assessGoal(g,{goal,sites:[],review:model,advise:model,replan:model,check(){},reserveCall:async()=>true});
 return {verdict,calls};
}

test('a single market row carries the entire falsifiable finding to both actors, with no store prerequisite',async()=>{
 const g=study(),p=g.flow.plan.dispatch.muyajuProcess;
 const response=await runSelectionAnalysis(skill,{goal,muyajuProcess:p,table:{source:'蝉妈妈导出表',csv:'商品,昨日销量,直播销量\n'+row.quote}},
  {model:{},modelCall:async(_,messages)=>{
   const {evidence}=JSON.parse(messages[1].content);
   return answer({findings:[{conclusion:example.observation,hypothesis:'条件性解释'.repeat(44),alternative:example.alternative,
    test:example.test,stopWhen:example.stopWhen,evidence:[{id:evidence[0].id,quote:'手持花洒多档'}]}]});
  }});
 assert.equal(response.status,'succeeded',response.summary);
 Object.assign(g.artifacts[0],response.artifacts[0]);
 const {verdict,calls}=await decide(g);
 assert.equal(verdict.state,'enough',JSON.stringify(verdict.issues));
 assert.deepEqual(calls.map(c=>c.phase),['employee_recommendation','goal_review']);
 for(const turn of calls){
  assert.equal(turn.reports[0].findings[0].stopWhen,example.stopWhen);
  assert.equal(turn.reports[0].findings[0].alternative,example.alternative);
  assert.deepEqual(turn.reports[0].findings[0].refs,['e1']);
  assert.match(turn.market.ownership,/无已核实/);
  assert.match(turn.market.observations[0].checks.join(''),/直播销量.*不能据此换算/);
 }
 assert.equal(verdict.advice.candidates[0].tradeoff,example.tradeoff);
 assert.deepEqual(verdict.decisions.map(d=>d.decision),['support']);
 assert.match(ownerMessage(verdict),/产品部.*水压/);
 g.artifacts[0].selectionFindings[0].test='新试法';
 assert.notEqual(verdict.basis,reviewBasis(g));
});

test('a challenge cannot change the other recommendation, and one blanket approval cannot substitute for two rulings',async()=>{
 const g=study([row,{...row,quote:'手持花洒轻触,20~30,0',location:row.location.replace('2','3')}]);
 const {verdict}=await decide(g,[example,backup],req=>({
  candidateReviews:req.advice.candidates.map((r,i)=>({id:r.id,refs:r.refs,decision:i?'support':'reject',reason:i?'可试。':'仅有直播线索。'}))
 }));
 assert.equal(verdict.state,'enough',JSON.stringify(verdict.issues));
 assert.deepEqual(verdict.decisions.map(r=>r.decision),['reject','support']);
 assert.match(ownerMessage(verdict),/暂缓.*常用水型.*仅有直播/);
 assert.match(ownerMessage(verdict),/备选.*切换阻力/);
 const missing=await decide(g,[example,backup],()=>({candidateReviews:[],adviceReview:{decision:'support',reason:'通过',refs:['e1','e2']}}));
 assert.equal(missing.verdict.state,'partial');
 assert.ok(missing.verdict.decisions.every(d=>d.decision==='unresolved'));
 const mismatch=await decide(g,[example,backup],req=>({candidateReviews:req.advice.candidates.map(r=>({
  id:r.id,refs:['e1'],decision:'support',reason:'仅核对第一条。'}))}));
 assert.equal(mismatch.verdict.decisions[1].decision,'unresolved');
 assert.equal(mismatch.verdict.decisions[0].decision,'support');
});

test('a cross-channel disagreement holds only the affected candidate while retaining the overall warning',async()=>{
 const first={id:'x1',source:'生意参谋',quote:'手持花洒多档,8',location:'第 2 行 · 字段 商品,销量',variant:'A1',period:'2026-10-09'};
 const g=study([first,{...first,quote:'手持花洒轻触,3',variant:'B1'},{...first,source:'达摩盘',quote:'手持花洒多档,6'}]);
 const {verdict,calls}=await decide(g,[example,backup]);
 assert.equal(verdict.state,'partial');
 assert.deepEqual(calls[1].disputes[0].refs,['e1','e3']);
 assert.equal(verdict.decisions[0].decision,'unresolved');
 assert.equal(verdict.decisions[1].decision,'support');
 assert.match(verdict.issues[0],/销量.*冲突/);
});

test('proposed ownership, unsupported figures and non-discriminating choices never acquire approval',async()=>{
 const refs=new Map([['e1',row]]);
 const read=(change,extra={})=>readOwnerDecisions({candidates:[{...example,...change}],...extra},refs);
 assert.equal(read({path:'upgrade'}).candidates[0].path,'unknown');
 assert.equal(read({observation:'本店已有多档现款'}),undefined);
 assert.equal(read({refs:['e2']}),undefined);
 assert.equal(read({alternative:example.hypothesis}),undefined);
 assert.equal(read({goWhen:example.stopWhen}),undefined);
 refs.set('e1',{...row,location:'第 2 行 · 字段 商品,销量',quote:'手持花洒,6'});
 assert.equal(read({observation:'销量为80'}),undefined);
 const g=study();
 const {verdict}=await decide(g,[{...example,refs:['e1','e9']}]);
 assert.equal(verdict.state,'partial');
 assert.ok(!verdict.advice);
});

test('a valid observation stops optional websites when only offline tests can change the action',async()=>{
 const check=async(impact,required=false)=>reviewResearch({
  goal,plan:{},history:[],latest:{source:'a'},pending:[{id:'b',required}],evidence:[{ref:'r1',source:'a'}],
  qualitative:true,canFinish:true,supportsRefs:()=>true
 },{model:{},modelCall:async()=>answer({state:'missing',refs:['r1'],reason:'需要对照验证',next:'b',focus:'验证动作',impact})});
 assert.equal((await check({kind:'sample',ifYes:'试样',ifNo:'暂缓'})).next,null);
 assert.equal((await check({kind:'web',ifYes:'观察。',ifNo:'观察'})).next,null);
 assert.equal((await check({kind:'web',ifYes:'试样',ifNo:'暂缓'})).next,'b');
 assert.equal((await check(null,true)).next,'b');
});


test('a reorganized title stays a directional lead, never a sales, ownership or cross-category claim',async()=>{
 const g=study();
 const p=g.flow.plan.dispatch.muyajuProcess;
 const csv=['商品,售价,昨日销量,直播销量','花洒三档手持单头,139,1w~2w,1w~2w','手持喷淋花洒,149,11,8',
  '花洒手持配件,149,6,2','花洒手持套装,109,6,1','花洒三档手持单头,399,70,55','厨房水槽,109,7,1'].join('\n');
 const check=async process=>runSelectionAnalysis(skill,{goal,muyajuProcess:process,table:{source:'蝉妈妈',csv}},
  {model:{},modelCall:async(_,messages)=>{
   const {evidence}=JSON.parse(messages[1].content);
   assert.ok(process.qualitative);
   assert.match(evidence[0].text,/三档.*\n手持喷淋花洒/);
   assert.doesNotMatch(evidence[0].text,/配件|套装|399|水槽/);
   return answer({findings:[{conclusion:'多档款出现在站外榜单。',evidence:[{id:evidence[0].id,quote:'花洒三档手持单头'}]}]});
  }});
 const result=await check(p);
 assert.equal(result.status,'succeeded');
 assert.equal(result.artifacts[0].citations[0].clueOnly,true);
 assert.equal((await check({...p,qualitative:false})).status,'needs_input');
 Object.assign(g.artifacts[0],result.artifacts[0]);
 assert.equal((await decide(g)).verdict.state,'enough');
});


import {runOpportunity} from '../src/workforce/selection-opportunity.js';

const deliver=(g,independentReview,modelCall)=>runOpportunity({goal,observations:g.artifacts,
 muyajuProcess:{...g.flow.plan.dispatch.muyajuProcess,independentReview}},{model:{},modelCall});
test('独立复核的逐款决定控制最后动作，写作模型不能恢复被否决的方案或换掉引用',async()=>{
 const g=study([row,{...row,id:'r2',quote:'手持花洒轻触,10~50,0'}]);
 const {verdict}=await decide(g,[example,backup],req=>({
  candidateReviews:req.advice.candidates.map((c,i)=>({id:c.id,refs:c.refs,decision:i?'support':'reject',reason:i?'可试。':'直播影响无法排除。'}))
 }));
 const prompts=[];
 const result=await deliver(g,verdict,async(_,messages)=>{
  const context=JSON.parse(messages[1].content);
  prompts.push(context);
  return answer({candidateId:context.candidateId,decision:'advance',directions:[example],concept:{position:example.name},supplyChecks:['直接下单']});
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(prompts.length,1);
 assert.deepEqual(prompts[0].evidence.map(e=>e.id),['e2']);
 const {opportunity:o}=result.artifacts[0];
 assert.equal(o.decision,'verify');
 assert.deepEqual(o.directions.map(d=>d.name),[backup.name]);
 assert.equal(o.directions[0].priority,'备选');
 assert.equal(o.directions[0].candidateId,verdict.advice.candidates[1].id);
 assert.equal(o.directions[0].citations[0].id,'r2');
 assert.equal(o.directions[0].tradeoff,backup.tradeoff);
 assert.equal(o.withheld[0].name,example.name);
 assert.ok(!o.concept.position.includes(example.name));
 assert.ok(!o.supplyChecks.includes('直接下单'));
 assert.equal(o.requirements[0],backup.requirement);
 assert.equal((await deliver(g,verdict,async()=>{throw Error('内容模型不可用');})).status,'succeeded');
 g.artifacts[0].citations[1].quote='其他商品';
 assert.equal((await deliver(g,verdict)).status,'needs_input');
});
test('单款缺证不清空其他候选，只复核有效引用，未通过的提案不外传',async()=>{
 const g=study([row,{...row,id:'r2',quote:'手持花洒轻触,10~50,0'}]);
 const {verdict,calls}=await decide(g,[{...example,name:'未验证的商品主张',refs:['e99']},{...backup,refs:[' [E2] ']}]);
 assert.deepEqual(calls.map(c=>c.phase),['employee_recommendation','goal_review']);
 assert.deepEqual(calls[1].advice.candidates.map(c=>c.refs),[['e2']]);
 assert.doesNotMatch(JSON.stringify(calls[1]),/未验证的商品主张|e99/);
 assert.deepEqual(verdict.decisionSources.map(s=>s.id),['e2']);
 const result=await deliver(g,verdict);
 const item=result.artifacts[0].opportunity;
 assert.equal(item.decision,'verify');
 assert.equal(item.directions.length,1);
 assert.equal(item.directions[0].priority,'备选');
 assert.equal(item.directions[0].citations[0].id,'r2');
 assert.match(item.withheld[0].reason,/引用编号/);
 assert.doesNotMatch(result.artifacts[0].body,/未验证的商品主张/);
});

test('主办建议缺少验证条件时只用原始记录修正一次，失败给出具体原因',async()=>{
 const g=study(),{verdict,calls}=await decide(g,[{...example,stopWhen:''}]);
 assert.equal(verdict.unverifiedDecision,true);
 assert.equal(calls.filter(c=>c.phase==='employee_recommendation').length,2);
 assert.deepEqual(calls[0].evidence,calls[1].evidence);
 assert.match(calls[1].validation[0].reason,/停止条件/);
 const result=await deliver(g,verdict);
 assert.equal(result.artifacts[0].opportunity.decision,'hold');
 assert.match(result.artifacts[0].body,/停止条件/);
});

test('所有候选都未通过时仅保留暂缓和原因，无需重复采集或再次决定',async()=>{
 const g=study();
 const {verdict}=await decide(g,[example],req=>({candidateReviews:[{id:req.advice.candidates[0].id,
  refs:['e1'],decision:'reject',reason:'可见结果无法区分产品与流量影响。'}]}));
 let calls=0;
 const result=await deliver(g,verdict,async()=>{calls++;});
 assert.equal(calls,0);
 assert.equal(result.artifacts[0].opportunity.decision,'hold');
 assert.deepEqual(result.artifacts[0].opportunity.directions,[]);
 assert.match(result.summary,/暂缓/);
 assert.match(result.artifacts[0].body,/流量影响/);
 const malformed=await decide(g,[{...example,refs:['e99']}]);
 assert.equal(malformed.calls.filter(c=>c.phase==='employee_recommendation').length,2);
 assert.equal((await deliver(g,malformed.verdict)).artifacts[0].opportunity.decision,'hold');
});

test('升级依据逐款核实，购前顾虑、重复评价和其他款销量均不能证明本款反复使用问题',()=>{
 const ownSku='S10';
 const refs=new Map([
  ['e1',{ownSku,quote:'我用的时候关水后漏水',feedbackKind:'使用评价'}],
  ['e2',{ownSku,quote:'按键关水了却还在滴水',feedbackKind:'使用评价'}],
  ['e3',{ownSku,quote:'S10,主力款',location:'第 2 行 · 字段 SKU,本店定位'}]]);
 const usageProof=[{ref:'e1',quote:'关水后漏水'},{ref:'e2',quote:'还在滴水'}];
 const read=()=>readOwnerDecisions({candidates:[{...example,path:'upgrade',usageProof,refs:[...refs.keys()]}]},refs).candidates[0];
 assert.equal(read().path,'upgrade');
 refs.get('e3').ownSku='S11';
 assert.equal(read().path,'unknown');
 refs.get('e3').ownSku=ownSku;
 refs.get('e2').feedbackKind='购前提问';
 assert.equal(read().path,'unknown');
 refs.get('e2').feedbackKind='使用评价';
 usageProof[1].quote='这里没说过';
 assert.equal(read().path,'unknown');
 refs.get('e2').quote=refs.get('e1').quote;
 usageProof[1].quote='关水后漏水';
 assert.equal(read().path,'unknown');
});

test('未限定具体品名时，岗位按同一条商品记录核对候选和画面，写作阶段不能偷换主体',async()=>{
 const g=study();
 const p=g.flow.plan.dispatch.muyajuProcess;
 Object.assign(p,{scopeSource:'employee',category:'卫浴五金',priceBand:''});
 const item={...example,name:'手持花洒单手切换'};
 const {verdict}=await decide(g,[item]);
 assert.equal(verdict.state,'enough',JSON.stringify(verdict.issues));
 const result=await deliver(g,verdict,async(_,messages)=>{
  const data=JSON.parse(messages[1].content);
  return answer({candidateId:data.candidateId,concept:{content:{main:'打开抽屉拿起毛衣',imageBrief:'画面主角为毛衣'}}});
 });
 assert.equal(result.status,'succeeded',result.summary);
 const o=result.artifacts[0].opportunity;
 assert.equal(o.subject,'手持花洒');
 assert.equal(o.subject,o.directions[0].subject);
 assert.match(o.concept.content.imageBrief,/手持花洒.*操作侧/);
 assert.doesNotMatch(JSON.stringify(o.concept),/毛衣|抽屉/);
 const bad=await decide(g,[{...example,name:'毛衣'}]);
 assert.equal((await deliver(g,bad.verdict)).artifacts[0].opportunity.decision,'hold');
});
