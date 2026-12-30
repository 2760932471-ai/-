// Private build only. In-memory jobs and a synthetic transport. No account,
// paid requests, user records, speech packages, renderer or outbound traffic.
import assert from 'node:assert/strict';
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {fixture} from './runtime.mjs';
import {SF_SKILLS,SF_STORY_FORMS,SF_ANGLES,sfFormula} from '../studio/registry.js';
import {sfAudienceValue,sfTakeOptions,sfUnsupportedInference,sfUnprovenEffect,sfDigressionCost} from '../studio/screenproof.js';

const methods=[...SF_STORY_FORMS,...SF_SKILLS];
assert.equal(SF_SKILLS.length,5);
assert.equal(SF_STORY_FORMS.length,12);
assert.equal(new Set(methods.map(m=>m.id)).size,17);
for(const m of SF_STORY_FORMS){
 assert.ok(!m.actions&&m.skillId==='copy.video'&&m.steps.length>=3&&m.contra&&m.origin.label);
 assert.equal(sfFormula(m.id),null);
 assert.ok(!m.verified);
 assert.doesNotMatch(JSON.stringify(m),/橱柜|沙发|收纳墙|FAYVEN|ROYAL|指定镜头/);
}
assert.equal(SF_ANGLES.length,5);
const basic=['想分清两个方向吗？','沿着正面看的是宽度。','从前往后就是深度。','再看一眼宽度和深度。'];
const useful=['每次出门都要翻包找钥匙？','看包口旁边这层小袋。','拿出常用的钥匙，比一比小袋的开口。'];
assert.ok(sfAudienceValue(basic,'做一个介绍视频')<0);
assert.ok(sfAudienceValue(useful,'介绍背包')>0);
assert.equal(sfAudienceValue(basic,'教新手辨认方向'),0);
assert.equal(sfAudienceValue(useful,'什么是分层结构'),0);


// Causality needs evidence. Neither a hedged claim nor unrelated source
// text establishes it, while pointing out the limits is legitimate.
const effect='这样安装能降低噪声。';
assert.ok(sfUnsupportedInference(effect));
assert.ok(!sfUnsupportedInference(effect,'同一设备。这样安装能降低噪声。'));
assert.ok(sfUnsupportedInference(effect,'只能核实安装方式。'));
assert.ok(sfUnsupportedInference('盖子压得紧，就不会卡住。'));
assert.ok(sfUnsupportedInference('侧面更深，说明内部容量更大。'));
assert.ok(sfUnsupportedInference('开口更宽，可能放不下常用的书本。'));
assert.ok(sfUnsupportedInference('桌面总是杂乱，其实是因为各层没有对齐。'));
assert.ok(!sfUnsupportedInference('外形相近，不代表能提高效率。'));
assert.ok(!sfUnsupportedInference('试试能不能放下常用的书本，再决定换不换。'));
assert.ok(!sfUnsupportedInference('比较两张图，哪张更接近你的习惯？'));
assert.ok(sfUnsupportedInference('单看外形不能判断。用了它就能提升效率。'));
assert.ok(sfUnprovenEffect('顶层太高，一伸手还是够不着。'));
assert.ok(sfUnprovenEffect('这样才算好看。'));
assert.ok(sfUnprovenEffect('真正的美感是两边必须一样长。'));
assert.ok(!sfUnprovenEffect('位置合不合适，试试能不能够到。'));
assert.ok(!sfUnprovenEffect('你更喜欢哪种？我觉得横向摆更好看。'));
assert.ok(!sfUnprovenEffect('如果你够不到，可以先核对安装位置。'));
assert.ok(!sfUnprovenEffect('你觉得一定要对齐才好看吗？'));
const continuous=['出门前钥匙放在哪儿？','先找钥匙袋的小开口。','把钥匙和开口对一对。','再试试平常拿钥匙的动作。'];
const stray=[continuous[0],'转到街角的咖啡馆。',...continuous.slice(2)];
assert.ok(sfDigressionCost(continuous)<sfDigressionCost(stray));
assert.ok(sfDigressionCost(stray)<sfDigressionCost(stray,['a','b','a','a'].map((subject,i)=>({line:i+1,subject}))));
const {json,request}=fixture();
const root='/api/sofia/studio/',api=(path,body)=>json(root+path,body);
const bind='/api/sofia/openai-binding';
await json(bind,{action:'save',confirmed:true,value:'sk-'+randomBytes(34).toString('hex'),revision:(await json(bind)).revision});
const model=await json('/api/models',{name:'test',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
let respond;
const posts=[];
const fetchBefore=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{
 assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
 const messages=JSON.parse(opts.body).messages;
 const prompt=JSON.parse(messages.at(-1).content);
 let result={ok:true};
 if(prompt.request!=='test_model_connection'){
  posts.push({prompt,system:messages[0].content});
  result=respond(prompt);
 }
 return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(result)}}],
  usage:{prompt_tokens:5,completion_tokens:8}},{headers:{'x-request-id':'req_synthetic_'+posts.length}});
};
await json('/api/models/'+model.id+'/test',{revision:model.revision});
await json('/api/site/pump',{});
const {employee}=await api('options');
const platform='视频号',audience='准备搬新家的家庭';
async function draft(text,prefs={}){
 const id=(await json('/api/goals',{text,executionMode:'flow',requestId:uuid()})).id;
 const b=await api('jobs/'+id);
 assert.ok(b.intake);
 const p={source:b.source.id,revision:b.source.revision,id};
 if(!b.answers?.length){
  await api('answer',{...p,field:'platform',message:uuid(),value:platform,version:0});
  await api('answer',{...p,field:'audience',message:uuid(),value:audience,version:1});
 }
 const entry={editorial:15,angle:'auto',source:p.source,revision:p.revision,discussionId:id,answerCount:2,platform,audience,nonce:uuid(),
  model:model.id,modelRevision:model.revision,employeeRevision:employee.revision,formula:'auto',version:1,confirmed:true,automaticAssets:true,budget:1,...prefs};
 const plan=await api('plan',entry);
 return {...entry,skill:plan.formula,research:plan.research.fingerprint};
}
const goal='帮我制作一条介绍橱柜的视频';
const entry=await draft(goal);
const subject='双炉背光收纳墙';
const draftOf=(title,lines,storyId,product=subject)=>({title,idea:'把细节与选择连在一起',storyId,angleId:'detail',
 beats:lines.map(caption=>({caption,subject:product,mode:'shape'}))});
const shallow=draftOf('认识橱柜的宽度和深度',['橱柜的宽度和深度怎么分？',...basic.slice(1)],'acca');
const practical=draftOf('橱柜的餐具抽屉留在哪边',['每次摆餐具，餐具抽屉在哪儿？','看看橱柜上的水槽和餐具抽屉。','记下餐具抽屉的位置，再对照你家摆餐具的习惯。'],'fab');
respond=()=>({candidates:[shallow,practical]});
const first=await api('jobs',entry);
assert.equal(posts.length,1);
const brief=posts[0].prompt;
assert.equal(brief.phase,'write_script');
assert.equal(brief.delivery,'visible_beats_v2');
assert.equal(brief.production.subjectFirst,true);
assert.match(posts[0].system,/一篇只解决一个问题/);
assert.equal(brief.production.stock.length,81);
assert.equal(brief.production.focus.find(r=>r.name===subject)?.action?.mode,'drawer');
assert.ok(brief.production.focus.some(r=>!r.action&&r.source==='库内'));
assert.equal(brief.angles.length,5);
assert.equal(brief.structures.length,17);
assert.ok(brief.structures.every(r=>r.method&&r.summary&&r.contra&&!r.actions));
assert.match(posts[0].system,/名词/);
assert.doesNotMatch(posts[0].system,/橱柜|沙发|收纳墙|FAYVEN|ROYAL/);
assert.equal(first.editorial.phase,'review',first.editorial.message);
assert.equal(first.editorial.structure,'fab');
assert.equal(first.editorial.screen.compared,2);
assert.equal(first.skill.name,'细节有什么用');
assert.equal(first.taskTitle,goal);
assert.equal(first.title,practical.title);
assert.equal((await api('jobs',{...entry,nonce:uuid()})).id,first.id);
assert.equal(posts.length,1);
assert.equal((await api('tasks')).jobs.find(j=>j.id===first.id).title,goal);
assert.equal((await api('events')).jobs.find(j=>j.id===first.id).taskTitle,goal);
respond=p=>({...p.original,title:'只改片名'});
const revised=await api('jobs/'+first.id+'/script',{action:'feedback',confirmed:true,revision:first.revision,hash:first.editorial.hash,
 nonce:uuid(),budget:1,field:'title',note:'标题更短一些'});
assert.equal(posts[1].prompt.phase,'revise_script');
assert.equal(posts[1].prompt.structures.length,17);
assert.equal(revised.taskTitle,goal);
assert.equal(revised.script.title,'只改片名');
assert.equal(revised.editorial.structure,'fab');
assert.deepEqual(revised.script.lines,first.script.lines);
assert.equal(revised.editorial.rounds[0].script.title,first.title);

respond=p=>({shots:p.segments.map(({index})=>({index,subject,phase:'位置',props:[],visual:'双炉背光收纳墙上的水槽和餐具抽屉同框。',view:'wide',move:'hold',motion:'still',pose:'show',seconds:5}))});
const boardJob=await api('jobs/'+revised.id+'/script',{action:'confirm',confirmed:true,nonce:uuid(),revision:revised.revision,budget:1,hash:revised.editorial.hash});
assert.equal(posts.at(-1).prompt.phase,'direct_approved_script');
assert.equal(boardJob.editorial.phase,'previs',boardJob.editorial.message);
assert.equal(boardJob.skill.id,'fab');
assert.equal(boardJob.taskTitle,goal);
assert.equal(boardJob.board.shots.map(r=>r.caption).join(''),revised.script.lines.join(''));
assert.match(boardJob.taskStatus.label,/精渲可选/);
assert.ok(!boardJob.production&&!boardJob.pair);
const specific=await draft('做一条介绍背包的短视频',{storyForm:'scqa',scriptOnly:true});
const count=posts.length;
for(const flag of [{storyForm:'invented'},{storyForm:'scqa',free:true}]){
 const r=await request(root+'jobs',{...specific,...flag,nonce:uuid()});
 assert.equal(r.status,422);
}
assert.equal(posts.length,count);
respond=()=>({candidates:[{title:'别把钥匙埋在包底',idea:'顺着出门时找钥匙的麻烦讲收纳',angleId:'conflict',storyId:'scqa',lines:useful}]});
const bag=await api('jobs',specific);
assert.equal(bag.editorial.phase,'script_done',bag.editorial.message);
assert.equal(bag.editorial.structure,'scqa');
assert.deepEqual(posts.at(-1).prompt.structures.map(s=>s.id),['scqa']);
assert.equal(bag.skill.name,'意外卡在哪');
assert.equal((await request(root+'jobs',{...specific,storyForm:'acca'})).status,409);
assert.equal(posts.length,count+1);
const free=await draft('制作一条介绍台灯的短视频',{free:true,scriptOnly:true});
respond=()=>({candidates:[{title:'灯罩旁的笔记',idea:'观察一页笔记和台灯的位置',lines:['台灯摆在哪儿？','写下笔记之前，先留出翻页的位置。'],angleId:'detail',storyId:'custom'}]});
const notFixed=await api('jobs',free);
assert.equal(notFixed.skill.name,'自由叙事');
assert.deepEqual(posts.at(-1).prompt.structures,[]);
const take={title:'示意',idea:'演示',storyId:'hook',angleId:'detail',shots:useful.map(caption=>({caption,subject:'背包',visual:'正面展示背包'}))};
assert.equal(sfTakeOptions({takes:[take]}).at(0)?.draft.storyId,'hook');
assert.deepEqual(sfTakeOptions({takes:[{...take,extra:true}]}),[]);
assert.deepEqual(sfTakeOptions({takes:[{...take,angleId:42}]}),[]);
// Two unsupported claims must use only the pre-authorized second
// call. This exercises a full rewrite and board on a different subject.
assert.equal(posts.length,count+2);
const oldN=posts.length;
const retry=await draft('帮我制作一条关于照明布置的短视频',{delegate:true,redraft:true,budget:2});
const unverified=draftOf('选灯先看轮廓',['想选一盏灯吗？','底部一圈越宽，就能提高稳定性。','买前先看看底部。'],'pas','台灯');
const wrong=draftOf('节能台灯',['书桌上的灯怎么挑？','换个外形就能降低能耗。','接下来看看台灯外形。'],'fab','台灯');
const usable=draftOf('小桌旁边的灯怎么放？',['先看台灯的底座。','边缘贴近桌面。','看完底座，再留出需要的空间。'],'highlight','台灯');
respond=p=>{
 if(p.phase==='write_script')return {candidates:[unverified,wrong]};
 assert.equal(p.phase,'rewrite_and_direct');
 assert.equal(p.structures.length,17);
 assert.equal(p.angles.length,5);
 assert.match(p.check.reason,/原因或使用效果/);
 assert.doesNotMatch(JSON.stringify(p),/节能台灯|能降低能耗/);
 return {candidates:[usable],shots:usable.beats.map(({subject},i)=>({index:i+1,subject,props:[],
  phase:'位置',visual:'台灯的整体轮廓清楚入镜。',view:'wide',move:'hold',motion:'still',pose:'show',seconds:4}))};
};
const revisedAuto=await api('jobs',retry);
assert.deepEqual(posts.slice(oldN).map(x=>x.prompt.phase),['write_script','rewrite_and_direct']);
assert.equal(revisedAuto.editorial.phase,'previs',revisedAuto.editorial.message);
assert.equal(revisedAuto.editorial.approval.by,'delegated');
assert.equal(revisedAuto.editorial.rounds.length,1);
assert.deepEqual(revisedAuto.script.lines,usable.beats.map(x=>x.caption));
assert.equal(revisedAuto.board.shots.map(x=>x.caption).join(''),revisedAuto.script.lines.join(''));
assert.ok(!revisedAuto.production&&!revisedAuto.pair);
console.log('PASS · ungrounded inferences removed by authorized redraft, original preserved, no third call');
globalThis.fetch=fetchBefore;
console.log('PASS · 12 methods + 5 historical, automatic and explicit, free, rejection, replay, title revision, two product categories');

// Execute the HTML and event handlers shipped inside the built worker.
// This asserts the output of the page modules, not visual browser layout.
const scratch=mkdtempSync(join(tmpdir(),'sf-craft-'));
try{
 const worker=readFileSync('dist/server/index.js','utf8'),start=worker.indexOf('\nconst assets=')+14;
 const files=JSON.parse(worker.slice(start,worker.indexOf(';\n',start)));
 writeFileSync(join(scratch,'package.json'),'{"type":"module"}');
 for(const [f,a] of Object.entries(files))if(/^\/[a-zA-Z0-9/-]+\.js$/.test(f)){
  const p=join(scratch,f);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,gunzipSync(Buffer.from(a[1],'base64')));
 }
 const nodes=new Map(),get=id=>{
  if(!nodes.has(id))nodes.set(id,{querySelectorAll:()=>[],scrollIntoView(){},setAttribute(k,v){this[k]=v},value:'',innerHTML:''});
  return nodes.get(id);
 };
 const controls=['auto','pas','custom','route'].map(s=>({dataset:{s}}));
 get('screen').querySelectorAll=k=>k==='[data-s]'?controls:[];
 globalThis.document={addEventListener(){},querySelector(){return null},getElementById:get,querySelectorAll:()=>[]};
 globalThis.window={addEventListener(){}};
 globalThis.requestAnimationFrame=()=>{};
 globalThis.location={search:'?source=demo-11&story=scqa'};
 globalThis.fetch=async(p,o)=>{assert.equal(o.method,'GET');return request(p)};
 const module=join(scratch,'studio.js');
 writeFileSync(module,readFileSync(module,'utf8').replace('init().catch','await init().catch')+
  '\nexport {board,sfTaskName,nav,sfIdeaContent,taskPlan,sfShowConversation};');
 const ui=await import(pathToFileURL(module));
 assert.ok(!get('alert').textContent,get('alert').textContent);
 const view=()=>get('screen').innerHTML;
 assert.equal(ui.taskPlan().storyForm,'scqa');
 for(const m of methods)assert.ok(view().includes('data-s="'+m.id+'"'),m.id);
 assert.ok(view().includes('Copyhackers')||view().includes('Buffer · SCQA'));
 controls[1].onclick();
 assert.equal(ui.taskPlan().storyForm,'pas');
 assert.equal(ui.taskPlan().formula,'auto');
 controls[2].onclick();
 assert.equal(ui.taskPlan().storyForm,undefined);
 assert.ok(ui.taskPlan().free);
 controls[3].onclick();
 assert.equal(ui.taskPlan().formula,'route');
 assert.equal(ui.taskPlan().storyForm,undefined);
 controls[0].onclick();
 assert.equal(ui.taskPlan().formula,'auto');
 assert.equal(ui.taskPlan().free,false);
 ui.nav('create',ui.sfTaskName(revised),revised.script.title);
 assert.equal(get('head').textContent,goal);
 assert.equal(get('sf-film-title').textContent,'视频标题　'+revised.script.title);
 assert.equal(get('sf-film-title').hidden,false);
 ui.nav('create',goal);
 assert.ok(get('sf-film-title').hidden);
 assert.equal(get('sf-film-title').textContent,'');
 assert.equal(ui.sfTaskName({title:'旧片'}),'旧片');
 assert.equal(ui.sfTaskName({source:{title:'灵感主题'},title:'片名'}),'灵感主题');
 const long='夏'.repeat(120)+'<i>';
 ui.nav('create',long,'<span>片名</span>');
 assert.equal(get('head').textContent,long);
 assert.equal(get('sf-film-title').innerHTML,'');
 assert.match(ui.sfIdeaContent(revised),/创作思路[\s\S]+口播脚本/);
 const lines=['抬头看看 <x>。','接着试试看。'];
 const job={...first,accepted:true,script:{...first.script,lines},board:{version:4,frames:168,fps:24,
  shots:lines.map((caption,i)=>({index:i+1,phase:'一幕',caption,visual:'画面',start:i*84,frames:84,view:'wide',move:'hold'}))}};
 const viewBoard=ui.board(job);
 assert.match(viewBoard,/创作思路[\s\S]+口播脚本[\s\S]+&lt;x&gt;。<\/p>\s*<p>接着试试看。[\s\S]+逐镜画面/);
 assert.ok(!viewBoard.includes('<x>'));
 assert.match(ui.sfShowConversation(job,viewBoard),/视频标题　[\s\S]+口播脚本[\s\S]+逐镜选材/);
 const workforce=readFileSync(join(scratch,'workforce.js'),'utf8');
 for(const m of SF_STORY_FORMS)assert.ok(workforce.includes('/sofia-film?story='+m.id));
 assert.equal(posts.length,oldN+2);
 console.log('PASS · actual built page modules, skill links, custom / auto reset, label ordering, escaped text, legacy and title-only edits');
}finally{
 globalThis.fetch=fetchBefore;
 rmSync(scratch,{recursive:true,force:true});
}
