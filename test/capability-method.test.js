import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {resolveMissingCapability,requestedMethodGuide} from '../src/workforce/capability-method.js';
import {extractPublicGuideSteps} from '../src/workforce/guide-steps.js';

const url='https://process.example.org/carton/SKILL.md';
const steps=['在规定温湿度下对样箱进行预处理，并记录试验条件。','按规定高度依次测试角、棱、面，记录每次跌落后的破损情况。'];
const doc=['---','name: carton-test','description: 包装跌落试验的操作流程','---','# 包装跌落试验','## 操作步骤',...steps.map((s,i)=>(i+1)+'. '+s)].join('\n');

test('method guides and explicit missing operations get their own execution steps without a planner model',()=>{
 assert.deepEqual(basicFlow({text:'给我一份包装跌落试验操作指南'}).nodes.map(n=>n.capability),['method.guide','result.compile']);
 assert(basicFlow({text:'执行色彩校准'}).nodes.some(n=>n.capabilityProposal));
 assert.equal(requestedMethodGuide('整理收货复核操作清单，给供应商发送邮件'),null);
 assert.equal(basicFlow({text:'制作商品标题'}).nodes.some(n=>n.capability==='method.guide'),false);
});

test('public step extracts are bounded workflow quotes and exclude install sections, shell and unrelated text',()=>{
 const other=doc+'\n### 安装\n- 下载脚本并导入密钥再运行命令。\n## Other references\n- This is another section outside the procedure.\n## Workflow\n```bash\n- pretend that this paragraph came from the method itself.\n```';
 assert.deepEqual(extractPublicGuideSteps(other),steps);
 assert.deepEqual(extractPublicGuideSteps('这份无标题的目录内容没有具体步骤。'),[]);
});

test('unserved operational capabilities search proactively and never substitute a guide for the actual operation',async()=>{
 const goal={text:'执行色彩校准',flow:{plan:basicFlow({text:'执行色彩校准'})}};
 const node=goal.flow.plan.nodes.find(n=>n.capabilityProposal),requests=[];
 const result=await resolveMissingCapability(goal,node,{resolveMethod:async q=>{
  requests.push(q);return {id:'learned',name:'calibration',sourceUrl:url,revision:'v1',matchedFacetIds:['workflow'],fromLibrary:false};
 }});
 assert.equal(requests.length,1);
 assert.equal(requests[0].query,'色彩校准 SKILL.md');
 assert.equal(requests[0].allowWeb,true);
 assert.equal(result.status,'needs_capability');
 assert.equal(result.artifacts.at(-1).selectedSkill.id,'learned');
 assert.match(result.summary,/执行工具/);
});

test('a fresh open-category guide discovers, quotes actual source steps and survives restart without another network search',async t=>{
 const dir=await mkdtemp('/tmp/workspace-public-guide-');t.after(()=>rm(dir,{recursive:true,force:true}));
 let queries=0,reads=0;
 const opts={skillIndexRead:async()=>null,webPageRead:async u=>{
  if(u===url){reads++;return {status:200,type:'text/plain',text:doc,url:u};}
  queries++;assert.equal(new URL(u).searchParams.get('q'),'包装跌落试验 SKILL.md');
  return {status:200,type:'text/xml',text:'<rss><item><title>A skill</title><link>'+url+'</link></item></rss>',url:u};
 }};
 for(let i=0;i<2;i++){
  const p=await createPlatform(dir,opts);
  const g=await p.create({text:(i?'禁止联网，':'')+'给我一份包装跌落试验操作指南',executionMode:'flow',requestId:randomUUID()});
  for(let j=0;j<3;j++)await p.pump();
  const goal=p.goals().find(v=>v.id===g.id);
  const delivered=goal.artifacts.find(a=>a.selectedSkill);
  assert.equal(goal.stage,'review',JSON.stringify(goal.flow.nodes.map(n=>[n.capability,n.error])));
  assert.equal(delivered.selectedSkill.fromLibrary,!!i);
  assert.equal(delivered.selectedSkill.category,'质量管理');
  assert.ok(steps.every(step=>delivered.body.includes(step)));
  assert.ok(steps.every(step=>!delivered.summaryBody.includes(step)));
 }
 assert.equal(queries,1);assert.equal(reads,1);
});

test('plain guide requests search the specific public craft and keep marked project names local',async()=>{
 const requests=[];
 const web={resolveMethod:async q=>{requests.push(q);return null;}};
 for(const topic of ['陶艺拉坯','植物拓染','青雀项目拉坯','项目青雀拓染','星河代号拓染']){
  const goal={text:'给我一份'+topic+'操作指南'};
  const node=basicFlow(goal).nodes.find(n=>n.capability==='method.guide');
  assert.ok(node);
  await resolveMissingCapability(goal,node,web);
 }
 assert.deepEqual(requests.slice(0,2).map(q=>[q.query,q.subjectTerms,q.allowWeb]),[
  ['陶艺拉坯 SKILL.md',['陶艺拉坯'],true],['植物拓染 SKILL.md',['植物拓染'],true]
 ]);
 assert.equal(requests.length,5);
 for(const q of requests.slice(2)){
  assert.equal(q.allowWeb,false);
  assert.doesNotMatch(JSON.stringify(q),/青雀|星河/);
 }
});

test('an unfamiliar proposed executor without a public topic uses bounded vocabulary, respecting source limits',async()=>{
 const node={title:'评估阶段',objective:'处理编号 X0009',capability:'custom.accounting_extension',capabilityProposal:{description:'未注册能力',implementation:'示例命令',tests:'待验证'}};
 const requests=[],web={resolveMethod:async request=>{requests.push(request);return null;}};
 await resolveMissingCapability({text:'处理独立业务事项',flow:{plan:{contract:{}}}},node,web);
 await resolveMissingCapability({text:'禁止联网，按附件中的客户名单处理',flow:{plan:{contract:{decision:{sources:'workspace'}}}}},node,web);
 // Even when the proposal contains identifiers, none enter the search query.
 assert.deepEqual(requests.map(r=>r.query),['business process SKILL.md','business process SKILL.md']);
 assert.deepEqual(requests.map(r=>r.allowWeb),[true,false]);
});
