import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionGuide,saveSelectionGuide,withMuyajuGuidance,selectionContext} from '../src/workforce/muyaju-process.js';
import {selectionStage} from '../src/workforce/selection-stage.js';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {selectionDocument} from '../public/selection-report.js';

test('旧版四条指引可编辑及还原，保留自定义取证要求，不增加网站权限',()=>{
 const initial=selectionGuide({});
 const saved=initial.rules.filter(r=>r.id!=='chanmama');
 saved.find(r=>r.id==='sycm').focus='先核对实际价带中的商品样本';
 const data={selectionGuides:[{revision:1,rules:saved}]};
 const current=selectionGuide(data);
 assert.match(current.rules.find(r=>r.id==='chanmama').focus,/家具建材.*厨房卫浴.*卫浴五金/);
 assert.equal(current.rules.find(r=>r.id==='sycm').focus,'先核对实际价带中的商品样本');
 assert.equal(saved.length,4);
 const catalog={sources:[{id:'agent-browser-sycm'}],reports:[]};
 assert.equal(withMuyajuGuidance(catalog,data.selectionGuides[0]).sources.length,1);
 assert.match(withMuyajuGuidance(catalog,data.selectionGuides[0]).sources[0].selectionHint,/实际价带/);
 saveSelectionGuide(data,{rules:current.rules,revision:1,reason:'复核新版来源'});
 const recovered=saveSelectionGuide(data,{restore:1,revision:2,reason:'还原旧版自定义要求'});
 assert.deepEqual(recovered.rules,current.rules);
 assert.equal(selectionContext('用蝉妈妈寻找新品').path,'external');
});

const idea=(path,name,ref,priority='备选')=>({path,name,priority,scenario:'湿手操作',observation:'样本中存在握持需求。',
 hypothesis:'表面可能过滑。',alternative:'也可能是尺寸不合适。',test:'对比同尺寸握柄。',goWhen:'握持更稳。',stopWhen:'无差异。',citationIds:[ref]});
const own={source:'在售清单',quote:'本店,A1,单头',location:'字段 归属,SKU,包装',ownSku:'A1'};
const feedback={source:'本款反馈',quote:'握持时容易打滑',location:'使用评价',feedbackKind:'使用评价',ownSku:'B1'};
const external={source:'https://www.chanmama.com/',quote:'防滑花洒,50',location:'字段 商品,销量',variant:'C1',period:'本期'};
async function run(refs,reply,qualitative=true){
 const process={qualitative,category:'花洒',priceBand:'99-199 元',independentReview:{state:'enough'}};
 const observations=refs.map((ref,i)=>({id:'a'+i,skillId:'analysis.product_styles',body:'款式',citations:[ref]}));
 const result=await runOpportunity({observations,goal:'优先验证什么',muyajuProcess:process},{
  model:{},modelCall:async(_,messages)=>{
   assert.match(messages[0].content,/已有基础款的衍生.*自有爆品升级.*竞品或站外机会切入/);
   return {message:{content:JSON.stringify({decision:'verify',supplyChecks:['核对配件接口'],...reply})}};
  }});
 assert.equal(result.status,'succeeded',result.summary);
 return result.artifacts[0];
}

test('逐个判断机会路径，按优先级排序后交接首选方向，替补的本店款号不能给主方向背书',async()=>{
 const file=await run([own,feedback,external],{ownFit:'本店已有同款',directions:[
  idea('extend','配件组合','q1'),idea('upgrade','调整表面','q2'),idea('new','防滑手柄','q3','优先验证')
 ]});
 const o=file.opportunity;
 assert.deepEqual(o.directions.map(r=>r.path),['new','extend','upgrade']);
 assert.deepEqual(o.directions.map(r=>r.ownSkus),[[],['A1'],['B1']]);
 assert.equal(o.path,'new');
 assert.deepEqual(o.ownSkus,[]);
 assert.doesNotMatch(o.ownFit+o.concept.inputs,/本店已有同款|A1|B1/);
 assert.match(o.handoff.route,/竞品或站外机会.*蝉妈妈/);
 assert.match(file.body,/站外预估值/);
 const report={...file,id:'r',goalId:'g',version:1,taskId:'select',runId:'run'};
 const goal={id:'g',version:1,text:'先试哪款',artifacts:[report],flow:{
  plan:{dispatch:{muyajuProcess:{qualitative:true}}},nodes:[{id:'select',runId:'run',capability:'analysis.opportunity',status:'succeeded',artifactIds:['r']}],
  evidenceChain:{version:1,items:file.evidenceItems.map((r,i)=>({...r,id:'r-'+(i+1)}))}
 }};
 const {html}=await selectionDocument(goal);
 for(const [i,d] of o.directions.entries()){
  assert.ok(file.body.includes(d.pathLabel));
  assert.ok(html.includes(d.pathLabel));
  assert.ok(file.evidenceItems[i].conclusion.includes(d.pathLabel));
 }
});

test('购前疑问、其他方向的自有 SKU、内部推品都不能证明本款存在升级机会',async()=>{
 const file=await run([own,{...feedback,feedbackKind:'购前提问'},{source:'产品部推品',location:'记录',quote:'新品线索'}],
  {directions:[idea('extend','配件组合','q1'),idea('upgrade','改握柄','q2'),idea('new','供应商新品','q3'),idea('extend','换材质','q3')]});
 assert.deepEqual(file.opportunity.directions.map(d=>d.path),['extend','unknown','unknown','unknown']);
 assert.match(file.opportunity.directions[1].pathBasis,/购前提问/);
});

test('站外预估与站内成交同名同值，仍不得相互证明',async()=>{
 const file=await run([external,{...external,source:'生意参谋'}],{
  decision:'advance',path:'new',direction:'握柄防滑',scenario:'湿手',ownFit:'核对本店商品',requirements:['握持稳定'],limits:['样本有限'],
  reasons:[{text:'见同类商品',citationIds:['q1','q2']}],
  crossChecks:[{citationIds:['q1','q2'],sku:'same',period:'same',metric:'same',verdict:'support',reason:'表中数值一致'}]
 },false);
 assert.equal(file.opportunity.decision,'verify');
 assert.equal(file.opportunity.crossChecks[0].verdict,'insufficient');
 assert.match(file.body,/蝉妈妈的销量为站外预估值/);
});

test('阶段报告保留边界 BI 已售下限和蝉妈妈预估口径，不按真实成交推进',()=>{
 const sites=[{id:'agent-browser-bi',name:'边界 BI'},{id:'agent-browser-chanmama',name:'蝉妈妈'}];
 const files=sites.map(({id,name},i)=>({title:name,browserObservation:{supervised:true,siteId:id,citations:[{table:1,row:1}],
  tables:[[['商品','价格','统计日期',i?'销量':'已售'],['防滑花洒','129','2026-10-20',i?'10':'100+']]]}}));
 const report=selectionStage({goal:'花洒选品',sites,files,process:{category:'花洒',priceBand:'99-199 元'}});
 assert.match(report.body,/已售 100\+/);
 assert.match(report.body,/站外预估/);
 assert.doesNotMatch(report.body,/可进入打样前复核/);
});
