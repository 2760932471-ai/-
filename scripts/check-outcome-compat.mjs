// Compare two trusted source trees using the planner only. No server,
// customer snapshot, network request, saved preferences or model required.
import assert from 'node:assert/strict';
import {realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

if(process.argv.length!==3)throw Error('请指定一份可信的升级前源码目录。');
const before=await realpath(process.argv[2]);
const after=await realpath(fileURLToPath(new URL('..',import.meta.url)));
assert.notEqual(before,after,'请使用不同的基线目录');
const prompts=['给春游通知起标题','写一段志愿者招募文案','寻找高利润五金类目并说明选品判断',
 '给我的产品写三个商品标题','做一条介绍橱柜的视频','比较两份报价并给出推荐',
 '拍两种厨房布局的差异','请整理会议纪要，另附待办清单'];
async function planner(root){
 const load=name=>import(pathToFileURL(join(root,'src','taskflows',name+'.js')).href);
 const {proposeFlow}=await load('planner');
 const {flowDefaults}=await load('catalog');
 return async(id,text)=>{
  const g={text,version:1,messages:[]};
  const p=await proposeFlow(g,{...flowDefaults()},null,null,[],[],[],{id});
  assert(!p.outcomes&&!g.outcomePolicy,'不能为历史委托补写新版本');
  assert(p.nodes?.length||p.question,'历史委托未给出可执行步骤或问题');
  return {name:p.name,question:p.question,kind:p.questionKind,source:p.source,decision:p.contract?.decision,
   requirements:p.contract?.requirements,unresolved:p.contract?.unresolvedRequests,
   nodes:p.nodes?.map(({id,title,capability,objective,acceptance,dependsOn})=>({id,title,capability,objective,acceptance,dependsOn}))};
 };
}
const original=await planner(before),candidate=await planner(after);
for(const scope of ['default','muyaju','sofia']){
 for(const text of prompts)assert.deepEqual(await candidate(scope,text),await original(scope,text),scope+' · '+text);
 console.log('PASS',scope,prompts.length,'份未升级委托的规划、验收和依赖与基线一致');
}

// Exercise the release boundary as well as the legacy plans. Include confusing
// near-matches and make sure a stamp cannot follow a goal into another space.
const {supervisorRuntime}=await import('../src/taskflows/supervisor-runtime.js');
const {outcomeSupervisor}=await import('../src/taskflows/supervisor-core.js');
const {outcomeSpaces}=await import('../config/outcome-spaces.js');
const flags=[true,false];
function* combinations([first,...rest]){
 if(!first){yield [];return;}
 for(const v of first)for(const tail of combinations(rest))yield [v,...tail];
}
const spaces=['default','muyaju','sofia','SOFIA','sofia ','','demo','unknown','sofia-demo','default:sofia'];
let checks=0;
for(const [id,initiative,viewer] of combinations([spaces,flags,['default','muyaju','sofia','unknown']])){
 const goal={initiative};
 supervisorRuntime.enroll(goal,{id},outcomeSpaces);
 assert.equal(supervisorRuntime.enabled(goal,{id:viewer}),id==='sofia'&&id===viewer&&!initiative);
 checks++;
}
console.log('PASS',checks,'组新任务启用、近似名称、跨空间读取与原流程边界');

// No live tools. A verified but unapproved candidate and an unverified one
// always precede the real alternative. Neither may be dispatched.
const denied=['revoked','denied','authorization','permission_denied'];
const kinds=['unavailable','offline','timeout','unknown','evidence','failed',...denied];
const dimensions=[kinds,flags,flags,flags,[0,1],[9,10],flags,flags,flags];
const actions=new Set();
checks=0;
for(const [kind,paid,pending,optional,remaining,now,authorized,verified,tried] of combinations(dimensions)){
 const next={authorized,verified,key:'next'};
 const alternatives=[{authorized:false,verified:true,key:'out-of-scope'},{authorized:true,verified:false,key:'unverified'},next];
 const input={kind,paid,receipt:{pending},remaining,optional,deadline:10,now,alternatives,attempts:tried?[next]:[]};
 const copy=structuredClone(input);
 const result=outcomeSupervisor.diagnose(input);
 assert.deepEqual(input,copy);
 assert.deepEqual(result,outcomeSupervisor.diagnose(copy));
 if(pending||paid&&['timeout','unknown'].includes(kind)){
  assert.equal(result.action,'reconcile');
 }else if(denied.includes(kind)){
  assert.equal(result.action,'hold');
 }else if(!remaining||now>=input.deadline){
  assert.equal(result.action,'stop');
  assert.equal(result.cause,'budget');
 }else if(authorized&&verified&&!tried){
  assert.equal(result.action,'switch');
  assert.equal(result.key,'next');
 }else if(optional){
  assert.equal(result.action,'omit');
 }else assert.ok(['hold','stop'].includes(result.action));
 actions.add(result.action);
 checks++;
}
assert.deepEqual(actions,new Set(['hold','reconcile','switch','omit','stop']));
console.log('PASS',checks,'组回执、授权、预算、时限与备用路径检查');
