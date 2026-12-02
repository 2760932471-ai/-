import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createPlatform} from '../src/platform.js';
import {basicFlow,reconcileFlow} from '../src/taskflows/planner.js';
import {analyzeDecision} from '../src/taskflows/decision.js';
import {evaluatePlanChecks} from '../src/taskflows/acceptance.js';

const a='https://research.example.org/a?q=1&v=2',b='https://research.example.org/b';
const text='完整阅读这两个网页 '+a+' 和 '+b;
test('ordinary article summaries bind both sources without asking for another document',()=>{
 const p=basicFlow({text:'归纳这两篇文章的观点 '+a+' 和 '+b+'，可参考 https://research.example.org/optional'});
 assert.deepEqual(p.contract.requiredReadUrls,[a,b]);
 assert.ok(p.contract.synthesizeReadings);
 assert.ok(!p.nodes.some(n=>n.capability==='document.outline'));
 const research=basicFlow({text:'研究，看看我们的总控要不要调整，先给我结论，我们讨论完再改代码：'+a+' '+b});
 assert.deepEqual(research.contract.requiredReadUrls,[a,b]);
 assert.ok(research.contract.synthesizeReadings);
 const offline=basicFlow({text:'不要联网，只从知识库归纳这两篇文章 '+a+' 和 '+b});
 assert.ok(!offline.nodes.some(n=>n.capability==='web.read'));
});

test('named pages survive planning, a failed branch retries alone, and acceptance rechecks the full saved body',async t=>{
 const dir=await mkdtemp('/tmp/task-read-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const visits=[];
 let restored=false;
 const p=await createPlatform(dir,{webPageRead:async url=>{
  visits.push(url);
  if(url===b&&!restored)throw Error('网页暂时不可用');
  return {type:'text/plain',url:url===a?'https://research.example.org/redirected':url,text:'正文'.repeat(8500)+'文末标记'};
 }});
 const g=await p.create({executionMode:'flow',text,requestId:randomUUID()});
 const advance=async()=>{for(let i=0;i<7;i++)await p.pump();return p.goals().find(goal=>goal.id===g.id);};
 let current=await advance();
 const failed=current.flow.nodes.find(n=>n.readUrl===b);
 assert.equal(failed.status,'needs_input');assert.match(failed.error,/example.org\/b/);
 assert.ok(current.artifacts.some(file=>file.reading?.requestedUrl===a&&file.body.endsWith('文末标记')));
 await assert.rejects(()=>p.action(g.id,{kind:'complete',expectedVersion:g.version}));
 restored=true;
 await p.action(g.id,{kind:'retry',expectedVersion:g.version,nodeId:failed.id});
 current=await advance();
 assert.deepEqual(visits.sort(),[a,b,b].sort());
 assert.equal(current.stage,'review');
 const copy=structuredClone(current);
 copy.artifacts.find(file=>file.reading?.requestedUrl===a).body='已截断';
 assert.ok(evaluatePlanChecks(copy,copy.flow.plan,copy.flow.nodes).failures.some(msg=>msg.includes(a)));
 await acceptRequiredArtifacts(p,g);await p.action(g.id,{kind:'complete',expectedVersion:g.version});
});

test('source synthesis reads the tail and requires a verifiable quote from each source',async()=>{
 const plan=basicFlow({text:text+'，归纳后给我结论'});
 const analysis=plan.nodes.find(n=>n.capability==='analysis.reason');
 assert.equal(analysis.dependsOn.filter(id=>plan.nodes.find(n=>n.id===id)?.readUrl).length,2);
 const incomplete={...plan,nodes:plan.nodes.filter(n=>n.readUrl!==b).map(n=>({...n,dependsOn:n.dependsOn.filter(id=>id!=='web_read_2')}))};
 assert.deepEqual(reconcileFlow(plan.contract,incomplete).nodes.filter(n=>n.readUrl).map(n=>n.readUrl),[a,b]);
 const chained=structuredClone(plan);
 const [first,second]=chained.nodes.filter(n=>n.readUrl);
 second.dependsOn.push(first.id);
 assert.ok(!reconcileFlow(plan.contract,chained).nodes.find(n=>n.readUrl===b).dependsOn.includes(first.id));
 const bodies=['甲'.repeat(16000)+'尾部事实','乙资料'];
 const pages=[a,b].map((url,i)=>({id:'doc'+i,body:bodies[i],reading:{requestedUrl:url,characters:bodies[i].length}}));
 const goal={text,flow:{plan,model:{}}},node={...analysis},input={observations:pages};
 const seen=[];let wrong=false;
 const modelCall=async(_,messages)=>{
  const {material}=JSON.parse(messages[1].content);
  if(material.length===1){seen.push(material[0].text);return {message:{content:material[0].text.slice(-6)}};}
  return {message:{content:JSON.stringify({conclusion:'综合判断',basis:[{source:1,quote:'尾部事实'},{source:2,quote:wrong?'捏造的引文':'乙资料'}]})}};
 };
 let result;
 for(let i=0;i<4;i++){
  result=await analyzeDecision({goal,node,input,modelCall});
  node.investigation=result.investigation||node.investigation;
 }
 assert.equal(seen.join(''),bodies.join(''));
 assert.deepEqual(result.artifacts[0].readingSources,['doc0','doc1']);
 wrong=true;
 await assert.rejects(()=>analyzeDecision({goal,node,input,modelCall}),/引文/);
});

test('the scheduler holds the report for a mismatched citation and retries analysis with the saved pages',async t=>{
 const dir=await mkdtemp('/tmp/task-reading-review-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const visits=[];
 let correct=false;
 const p=await createPlatform(dir,{
  webPageRead:async url=>{
   visits.push(url);
   return {url,type:'text/plain',text:url===a?'甲方支持本地导入。':'乙方支持在线查询。'};
  },
  modelCall:async (_,messages)=>{
   if(messages.length===1)return {message:{content:'连接正常'}};
   const {material}=JSON.parse(messages[1].content);
   assert.equal(material.length,2);
   const basis=[{source:1,quote:'本地导入'},{source:2,quote:correct?'在线查询':'离线查询'}];
   return {message:{content:JSON.stringify({conclusion:'按使用场景选择。',basis})}};
  }
 });
 const g=await p.create({executionMode:'flow',text:text+'，归纳后给我结论',requestId:randomUUID()});
 const get=()=>p.goals().find(goal=>goal.id===g.id);
 const analysis=()=>get().flow.nodes.find(n=>n.capability==='analysis.reason');
 for(let i=0;i<6;i++)await p.pump();
 assert.match(analysis().error,/总控模型/);
 const key='MODEL_SECRET_READING_TEST',old=process.env[key];
 process.env[key]='test-only';
 t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 const m=await p.workforce.saveModel(null,{name:'阅读测试',provider:'api',model:'mock',endpoint:'https://api.example.com/chat',secretEnv:key,timeoutMs:1000});
 await p.workforce.testModel(m.id);
 await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:m.id});
 await p.action(g.id,{kind:'message',text:'继续',expectedVersion:g.version});
 for(let i=0;i<4;i++)await p.pump();
 assert.match(analysis().error,/引文/);
 assert.ok(!get().artifacts.some(file=>file.title==='目标交付汇总'));
 await assert.rejects(()=>p.action(g.id,{kind:'complete',expectedVersion:g.version}));
 correct=true;
 await p.action(g.id,{kind:'retry',nodeId:analysis().id,expectedVersion:g.version});
 for(let i=0;i<4;i++)await p.pump();
 assert.equal(get().stage,'review');
 const report=get().artifacts.find(file=>file.title==='目标交付汇总');
 assert.match(report.body,/本地导入/);
 assert.match(report.body,/在线查询/);
 const edited=structuredClone(get());
 const page=edited.artifacts.find(file=>file.reading?.requestedUrl===b);
 page.body=page.body.replace('在线','离线');
 assert.ok(evaluatePlanChecks(edited,edited.flow.plan,edited.flow.nodes).failures.some(note=>note.includes('引文')));
 assert.deepEqual(visits.sort(),[a,b].sort());
 await acceptRequiredArtifacts(p,g);await p.action(g.id,{kind:'complete',expectedVersion:g.version});
});
