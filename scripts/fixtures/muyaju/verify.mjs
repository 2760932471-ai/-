// Independently match each displayed citation against the unfiltered upload.
// Counts are uses of evidence, never a claim of independent observations.
import assert from 'node:assert/strict';
import {sampleFacts,prior,estimate} from './data.mjs';
import {selectionOwnerId} from '../../../public/employee-categories.js';
import {selectionAnalyses} from '../../../src/workforce/selection-analysis.js';

export const scenarios=[
 {name:'记录一致',params:{},decision:'advance',verdict:'support',note:'同款、同周、同单位。只建议拿样，需再核对交易口径。'},
 {name:'销量冲突',params:{secondUnits:54},decision:'verify',verdict:'conflict',note:'回查退款和更新时间，不能取平均值。'},
 {name:'单位不同',params:{secondUnit:'单'},decision:'verify',verdict:'insufficient',note:'一单可以买多件，先统一计量单位。'},
 {name:'周期错位',params:{secondPeriod:prior,secondUnits:60},decision:'verify',verdict:'insufficient',note:'两份表跨周，不能当作同一周的印证。'},
 {name:'规格不同',params:{secondSku:'A18'},decision:'verify',verdict:'insufficient',note:'名称相同也要落实到同一款号。'},
 {name:'缺少对照',params:{singleChannel:true},decision:'verify',note:'只有一张成交表，搜索热度无法代替成交。'},
 {name:'增长转弱',params:{units:43},decision:'hold',verdict:'support',note:'两表都报 43 件，比上期 60 件少 17 件。先延长观察期。'}
];
export function matchSources({goal,files}){
 const matching=new Map(),items=goal.flow.evidenceChain.items;
 let references=0;
 assert.equal(goal.flow.evidenceChain.version,goal.version);
 for(const item of items){
  assert(item.conclusion&&item.sources.length&&item.limitations.length,item.step);
  for(const ref of item.sources){
   references++;
   let key;
   if(ref.location===sampleFacts.source){
    assert(sampleFacts.facts.includes(ref.quote),'采购事实不匹配 '+ref.quote);
    key=ref.location+'#'+ref.quote;
   }else{
    const table=files.find(row=>ref.title===row.name);
    assert(table,'没有找到引文原表 '+ref.title);
    const n=Number(ref.location.match(/取数表第 (\d+) 行/)?.[1]);
    const row=table.csv.split('\n')[n-1];
    assert(n>1&&row&&ref.quote&&row.includes(ref.quote),'行号或原句不匹配 '+ref.location+' '+ref.quote);
    if(ref.location.includes('字段 ')){
     assert.equal(ref.location.split('字段 ').at(-1),table.csv.split('\n')[0]);
     assert.equal(row,ref.quote);
    }
    key=table.name+'#'+n;
   }
   matching.set(key,(matching.get(key)||0)+1);
  }
 }
 return {items:items.length,references,distinct:matching.size};
}
export function cardFor(goal){
 const card=goal.artifacts.find(a=>a.opportunity&&a.version===goal.version&&a.status!=='superseded');
 assert(card,goal.messages.at(-1)?.text);
 return card;
}
export function checkScenario(result,scenario){
 const {goal,calls,intake,reply}=result;
 const card=cardFor(goal);
 const {opportunity:o}=card;
 const n=intake.flow.nodes.find(r=>r.capability==='planning.position');
 assert.equal(intake.flow.status,'blocked');
 assert.equal(n.status,'needs_input');
 assert.match(n.error,/采购/);
 assert.equal(intake.artifacts.filter(r=>r.planning).length,0);
 const tasks=goal.flow.nodes.filter(n=>n.capability.startsWith('analysis.')&&n.capability!=='analysis.opportunity');
 assert.deepEqual(tasks.map(r=>r.capability).sort(),selectionAnalyses.map(a=>a.id).sort());
 assert(tasks.every(n=>n.assignment.employeeId===selectionOwnerId&&n.status==='succeeded'));
 assert.equal(goal.flow.nodes.find(n=>n.capability==='analysis.opportunity').assignment.employeeName,'目标总控');
 assert.equal(o.decision,scenario.decision,scenario.name+' '+o.briefing);
 assert.equal(o.crossChecks[0]?.verdict,scenario.verdict);
 if(o.decision!=='advance'){
  assert(!reply);
  assert(!calls.some(r=>r.phase.startsWith('planning.')));
  assert(!goal.artifacts.some(a=>a.imageJobId||a.planning));
  assert.doesNotMatch(o.briefing,/建议交采购核实|先打样可拆/);
 }
 if(o.decision==='verify')assert(card.evidenceItems.every(r=>r.status==='unverified'));
 return o;
}
export function verifyDemo(result){
 const {goal,visual,calls,reply}=result;
 const o=checkScenario(result,scenarios[0]);
 assert.deepEqual(o.ownSkus,['M10']);
 assert.equal(goal.stage,'review');
 assert(goal.flow.nodes.every(n=>n.status==='succeeded'));
 assert.equal(goal.flow.nodes.length,13);
 const {reviews,questions,duplicates}=goal.artifacts.find(r=>r.sampleScope).sampleScope;
 assert.deepEqual({reviews,questions,duplicates},{reviews:5,questions:2,duplicates:1});
 assert.equal(calls.filter(c=>c.phase==='analysis.opportunity').length,1);
 assert.equal(calls.filter(c=>c.phase.startsWith('analysis.')).length,6);
 assert.equal(goal.artifacts.filter(r=>r.planning).length,6);
 assert.equal(reply.opportunityId,cardFor(goal).id);
 assert.equal(visual.calls,1);
 assert.match(visual.prompt,/面盖可拆.*拆下后可冲洗内侧.*手持花洒 \/ 单头装/);
 assert.equal(visual.job.composition.ratio,'3:4');
 assert.equal(visual.job.width*4,visual.job.height*3);
 assert(goal.artifacts.some(a=>a.imageJobId===visual.job.id));
 assert(!goal.messages.filter(m=>m.reportVersion).at(-1).text.includes('取数表第'));
 const counts=matchSources(result);
 const items=goal.flow.evidenceChain.items;
 assert(!items.filter(r=>r.step==='消费者洞察').some(r=>r.limitations.some(s=>/已排除|目标价/.test(s))));
 assert(items.some(r=>r.step==='市场趋势分析'&&r.limitations.some(s=>s.includes('已排除'))));
 assert.equal(counts.items,29);
 assert(!goal.flow.evidenceChain.items.some(r=>r.sources.some(s=>/X90|Y10/.test(s.quote))));
 assert.equal(estimate.retail,139);
 return counts;
}
