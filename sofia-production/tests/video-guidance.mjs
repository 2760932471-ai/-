// Synthetic commissions only. Run the first cases with --unit in a clean checkout.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as uuid} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import * as catalog from '../studio/shot-library.js';
import * as forms from '../studio/registry.js';
import * as proof from '../studio/screenproof.js';

const sample=[
 ['NINI','环形餐椅'],['NINI','木制单人椅'],['ROYAL','滑门餐边柜'],['CALE','无框收纳架'],
 ['COMMON','桌上盆栽'],['NOVA','云朵书架'],['NOVE','旋转书架']
].map(([series,name],i)=>({series,name,id:series+'.X0'+i}));
const authored={id:'MAKE-'+'8'.repeat(24),series:'COMMON',name:'小云书桌',made:true};
function range(goal,selection,rows=sample){return catalog.sfProductRange(goal,rows,selection)}
if(!process.argv.includes('--workflow')){
{
 assert.equal(proof.sfClearanceClaim('要是经过还得侧身，就换个位置再试。'),false);
 assert.equal(proof.sfClearanceClaim('如果经过必须绕行，回家再量一量。'),false);
 assert.equal(proof.sfClearanceClaim('经过还得侧身。'),true);
 assert.equal(proof.sfClearanceClaim('要是经过还得侧身，换了就能轻松通行。'),true);
 assert.equal(proof.sfClearanceClaim('如果这样摆就能顺利通行，先试试。'),true);
 // A model created from an earlier generic request must not reserve an entire category.
 const shared=[...sample,{...authored,name:'木盒'},{...authored,name:'白色木盒',id:'MAKE-'+'9'.repeat(24)}];
 assert.equal(range('做一条介绍家里木盒和其他小物件的短视频',null,shared),null);
 assert.equal(range('用我的模型「木盒」拍一条短视频',null,shared).products[0].id,authored.id);
 assert.equal(range('用白色木盒拍一条短视频',null,shared).products[0].name,'白色木盒');
 const goal='给刚搬家的年轻人做个家装避坑指南';
 const intent=forms.sfGuideIntent;
 assert.equal(intent(goal).preferred,'remodel');
 assert.equal(intent('卫浴装修防踩雷').preferred,'remodel');
 assert.equal(intent('避坑视频，别用改造六步').exclude,'remodel');
 assert.equal(intent('家具选购避坑').preferred,'check');
 assert.equal(intent('家装避坑，只讲静态外形').preferred,'check');
 assert.equal(intent('家装避坑，不做演示，只要静态展示').preferred,'check');
 assert.equal(intent('家装避坑，不用演示').preferred,'check');
 assert.equal(intent('装修避坑，按家居改造六步来写').explicit,true);
 assert.equal(intent('装修避坑，按双方案对比写'),null);
 assert.equal(intent(goal,{},false).preferred,'check');
 assert.equal(intent(goal,{lengthSeconds:6}).preferred,'check');
 assert.equal(intent('给一个书架拍一段沉浸体验'),null);
 assert.equal(intent('装修介绍，别做成避坑指南'),null);
 assert.equal(intent(goal,{formula:'result'}),null);
 assert.equal(intent(goal,{free:true}),null);
 assert.equal(intent(goal,{storyForm:'aida'}),null);
 assert.equal(intent(goal,{angle:'experience'}),null);
 const strong=['你把书包放在门后。','门一推就被书包挡住了。','别再把书包塞在门后。','把挂钩挪到另一面墙上。','再推一次门，看看门边碰不碰书包。','要是还会碰，就换个位置再试。'];
 const structure=proof.sfGuideReview;
 const ok=structure(strong);
 assert.equal(ok.level,3);
 assert.equal(ok.trace.length,6);
 assert.ok(ok.trace.every((p,i)=>strong[p.line-1].includes(p.words)&&(!i||p.line>=ok.trace[i-1].line)));
 assert.equal(structure([strong[0]+strong[1],strong[2]+strong[3],strong[4],strong[5]]).level,3);
 assert.notEqual(structure([strong[0],strong[3],strong[5]]).level,3);
 assert.notEqual(structure(strong.toReversed()).level,3);
 const weak=['你喜欢这样的颜色吗？','正面看一遍。','换个角度看一遍。','喜欢就好。'];
 const label=['传统方案。','暴露痛点。','拆除旧方案。','搭建新方案。','验证功能。','最后展示效果。'];
 for(const a of [weak,label]){
  const f=structure(a,[],strong);
  assert.ok(f.level<2);
  assert.equal(f.trace.length,0);
 }
 console.log('PASS · explicit choices protected, six functions supported by actual words even when captions merge');
}
 assert.equal(range('这条用ｎｉｎＩ系列拍。').series,'NINI');
 assert.equal(range('这条用nInL系列拍。').match,'near');
 assert.equal(range('这条用nInL系列拍。').series,'NINI');
 assert.equal(range('请用RoIaL系列').series,'ROYAL');
 assert.equal(range('用novr系列').problem,'ambiguous');
 assert.equal(range('用QAZZ系列').problem,'unknown');
 assert.equal(range('用NINL系列，必须完全一致').problem,'unknown');
 assert.equal(range('请用novr系列','NOVA').series,'NOVA');
 assert.equal(range('用nInL系列','ROYAL').match,'manual');
 assert.equal(range('用环形餐椅').products[0].id,'NINI.X00');
 assert.equal(range('拍一条 NINI.X00 的短视频').products[0].name,'环形餐椅');
 assert.equal(range('拍NINI.X99').problem,'unknown');
 assert.equal(range('用NINI系列的滑门餐边柜').problem,'conflict');
 assert.equal(range('用小云书桌拍片',null,[...sample,authored]).products[0].id,authored.id);
 assert.equal(range('用NinL系列拍片',null,[...sample,{...authored,name:'NinL'}]).products[0].id,authored.id);
 assert.equal(range('用NINI系列，不用ROYAL系列').series,'NINI');
 assert.equal(range('不要用NINL系列，请用ROYAL系列').series,'ROYAL');
 assert.equal(range('用 NINL 系列，不要用 NINI 系列').problem,'unknown');
 assert.equal(range('轻法式风格怎么搭配'),null);
 assert.equal(range('拍一条轻法式系列的介绍').series,'NINI');
 assert.equal(range('用 NinL 拍一条产品介绍').series,'NINI');
 assert.equal(range('用 NINL 而不是 ROYAL 系列').series,'NINI');
 assert.equal(range('请用「流云」系列').problem,'unknown');
 assert.equal(range('介绍餐椅，连续做个系列'),null);
 const scope=range('介绍NINI系列');
 assert.match(catalog.sfProductProblem(scope,sample,{ids:['ROYAL.X02']}),/范围/);
 assert.equal(catalog.sfProductProblem(scope,sample,{ids:['NINI.X00','COMMON.X04']}),'');
 assert.match(catalog.sfProductProblem(scope,sample,{ids:['COMMON.X04']}),/主体/);
 assert.match(catalog.sfProductProblem(scope,sample,{text:'使用ROYAL系列的主体',subjects:['环形餐椅']}),/系列/);
 assert.match(catalog.sfProductProblem(scope,sample,{subjects:['环形餐椅','滑门餐边柜']}),/范围/);
 assert.match(catalog.sfProductProblem(scope,sample,{subjects:['环形餐椅','ROYAL.X02']}),/范围/);
 assert.match(catalog.sfProductProblem(range('用环形餐椅'),sample,{subjects:['木制单人椅']}),/指定产品/);
 assert.equal(range('介绍家庭布置，采用 mini 风格'),null);
 assert.equal(range('介绍一把儿童餐椅'),null);
 assert.equal(range('沿用上一集的系列风格'),null);
 assert.equal(range('讲讲 CloudNine 这个新概念'),null);
 console.log('PASS · exact names, item codes, private items, exclusions, one unique neighbour and no silent fallback');
}

if(!process.argv.includes('--unit')){
 const {fixture}=await import('./runtime.mjs'),live=(await import('../dist/server/index.js')).default;
 const root='/api/sofia/studio/',bind='/api/sofia/openai-binding',original=globalThis.fetch;
 const name='粉杏弧背餐椅',alien='黑陶石纹餐桌';
 const request='用 NinL 系列拍一条家庭装修避坑指南短视频';
 const voice=['餐椅推回桌下时，这条路看着挺宽。','开饭把椅子一拉，椅背就往过道里退。','别照着空桌旁的空地方定位置。','把常坐的那把餐椅拉到吃饭的位置。','再从椅背后面走一趟，看看要不要侧身。','如果得让路，就挪挪桌子，再走一次。'];
 const draft=(product=name,storyId='remodel',lines=voice,title='吃饭时，椅背后面还能过人吗？')=>({
  title,angleId:'conflict',idea:'同一把椅子收拢和后移，观察椅背的位置，请观众在现场再走一次。',storyId,lines,
  logic:{opening:lines[0].slice(0,4),proof:lines[1].slice(0,4),answer:lines.at(-1).slice(0,4)},
  show:lines.map((caption,i)=>({line:i+1,subject:product,anchor:caption.slice(0,6),mode:'shape'}))
 });
 const director=(lines,product=name)=>({shots:lines.map((caption,i)=>({
  index:i+1,phase:'对照位置',subject:product,props:[],visual:product+'。完整展示外形。',view:'wide',move:'hold',motion:'still',pose:'show',seconds:5
 }))});
 async function prepare(text,options={},prior=live){
  let worker=prior;
  const {json,env}=fixture({fetch:(...args)=>worker.fetch(...args)}),api=(name,b)=>json(root+name,b);
  const posts=[];
  let reply;
  globalThis.fetch=async(url,o)=>{
   assert.equal(String(url),'https://api.openai.com/v1/chat/completions');
   const messages=JSON.parse(o.body).messages,prompt=JSON.parse(messages.at(-1).content);
   let result={ok:true};
   if(prompt.request!=='test_model_connection'){
    posts.push({...prompt,system:messages[0].content});
    result=reply(prompt,posts.length);
   }
   return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(result)}}],
    usage:{prompt_tokens:5,completion_tokens:8}},{headers:{'x-request-id':'req_synthetic_'+posts.length}});
  };
  await json(bind,{action:'save',confirmed:true,value:'sk-'+randomBytes(33).toString('hex'),revision:(await json(bind)).revision});
  const model=await json('/api/models',{name:'local',provider:'api',connection:'site-openai',timeoutMs:120000,model:'gpt-synthetic-test'});
  await json('/api/models/'+model.id+'/test',{revision:model.revision});
  await json('/api/site/pump',{});
  const {employee}=await api('options'),id=(await json('/api/goals',{text,executionMode:'flow',requestId:uuid()})).id;
  const b=await api('jobs/'+id),p={source:b.source.id,revision:b.source.revision,id};
  const input={platform:'视频号',audience:'准备搬家的家庭',duration:'由总控决定'};
  for(const [version,field] of Object.keys(input).entries())await api('answer',{...p,field,message:uuid(),value:input[field],version});
  const entry={editorial:15,angle:'auto',source:p.source,revision:p.revision,discussionId:id,answerCount:3,...input,nonce:uuid(),timingVersion:1,
   model:model.id,modelRevision:model.revision,employeeRevision:employee.revision,formula:'auto',version:1,confirmed:true,automaticAssets:true,
   delegate:true,redraft:true,budget:2,...options};
  const plan=await api('plan',entry);
  const order={...entry,skill:plan.formula,research:plan.research.fingerprint};
  return {api,env,entry,plan,posts,order,upgrade(){worker=live},
   run(fn,extra={}){reply=fn;return api('jobs',{...order,...extra})}};
 }
 try{
  const t=await prepare(request);
  assert.equal(t.plan.series,'NINI');
  assert.equal(t.plan.selection.match,'near');
  assert.ok(t.plan.research.candidates.length>0&&t.plan.research.candidates.every(c=>c.id.startsWith('NINI.')));
  const missing=await prepare('请用 HELLOX 系列拍一个装修避坑短视频');
  assert.equal(missing.plan.selection.problem,'unknown');
  await assert.rejects(missing.run(()=>({})),/系列|产品/);
  assert.equal(missing.posts.length,0);
  await assert.rejects(t.run(()=>({}),{series:'ROYAL'}),/资料|选材/);
  assert.equal(t.posts.length,0);
  console.log('PASS · current catalogue scoped before billing, stale or unknown selections stop before first request');
  const lines=['选餐椅时，记得看看椅背的位置。','从侧面看，找到椅背的外沿。','到店拉开餐椅，再核对椅背到墙边的距离。'];
  const fitting=draft(name,'check',lines,'餐椅背后留了多远？');
  const wrong=draft(alien,'check',lines,'看一眼餐椅后面');
  const solo={delegate:false,redraft:false,budget:1};
  const choices=await prepare('给 NinL 系列拍一条产品说明短视频',solo);
  const pick=await choices.run(()=>({candidates:[wrong,fitting]}));
  assert.equal(pick.editorial.phase,'review');
  assert.equal(pick.editorial.screen.compared,1);
  assert.equal(pick.script.title,fitting.title);
  assert.equal(choices.posts[0].product.series,'NINI');
  assert.ok(choices.posts[0].production.focus.some(r=>r.name===name&&r.action?.mode==='chair'));
  assert.ok(!JSON.stringify(choices.posts[0].production).includes(alien));
  const exact=await prepare('做一条介绍'+name+'的短视频',solo);
  const sameGroup=draft('圆端餐桌与双层托盘','check',lines,'这组里的另一件');
  const named=await exact.run(()=>({candidates:[sameGroup,fitting]}));
  assert.equal(named.script.title,fitting.title);
  assert.equal(named.editorial.screen.compared,1);
  assert.deepEqual(exact.posts[0].product.products,[name]);
  const mix=await prepare('用 NINI 系列做一条产品说明短视频',solo);
  const interloper={...fitting,idea:'看另一件'+alien+'的外形。'};
  const mixed=await mix.run(()=>({candidates:[interloper,fitting]}));
  assert.equal(mixed.script.idea,fitting.idea);
  assert.equal(mixed.editorial.screen.compared,1);
  console.log('PASS · a different product, a different group and off-brief creative text lose before script lock');
  const clip=await prepare('给 NINI 系列拍一条产品说明短视频');
  const cross=await clip.run((p,n)=>n===1?{candidates:[fitting]}:director(p.segments,alien));
  assert.deepEqual(clip.posts.map(p=>p.phase),['write_script','direct_approved_script']);
  assert.deepEqual(clip.posts[1].product,clip.posts[0].product);
  assert.equal(cross.plan.canFilm,true,JSON.stringify([cross.editorial.message,cross.board?.shots.map(s=>s.gap),cross.editorial.replan]));
  assert.ok(cross.board.shots.every(s=>s.assets[0]?.startsWith('NINI.')&&!s.visual.includes(alien)));
  assert.deepEqual(cross.script.lines,lines);
  console.log('PASS · invalid director choice is rebuilt locally from the approved named product without another call');
  const weak=draft(name,'remodel',['喜欢这种颜色吗？','正面看看餐椅。','换个角度再看一次。','喜欢就好。'],'喜欢就选这把餐椅？');
  weak.arc=voice;
  const stronger=draft();
  const guided=await prepare(request,solo);
  assert.equal(guided.plan.guidance.preferred,'remodel');
  assert.equal(guided.plan.formula,'remodel');
  assert.ok(!guided.plan.manual);
  const chosen=await guided.run(()=>({candidates:[weak,stronger]}));
  assert.deepEqual(chosen.script.lines,voice);
  assert.equal(chosen.editorial.structure,'remodel');
  assert.equal(chosen.editorial.method.trace.length,6);
  assert.equal(guided.posts[0].guide.steps.length,6);
  assert.match(guided.posts[0].system,/同一个动作/);
  assert.match(chosen.plan.reason,/原|调整|改/);
  const single=await prepare(request,solo);
  const rejected=await single.run(()=>({candidates:[weak]}));
  assert.notEqual(rejected.editorial.structure,'remodel');
  assert.match(rejected.plan.reason,/核对|没有|依据|不足/);
  const explicit=await prepare(request,{...solo,formula:'compare'});
  assert.equal(explicit.plan.formula,'compare');
  assert.equal(explicit.plan.guidance,undefined);
  const skip=await prepare(request,{...solo,free:true});
  assert.equal(skip.plan.guidance,undefined);
  const only=await prepare('做一条选购餐椅的避坑视频，只讲静态外形',solo);
  assert.equal(only.plan.guidance.preferred,'check');
  const general=await prepare('做一条家装避坑指南视频',solo);
  assert.equal(general.plan.guidance.preferred,'remodel');
  const noEvidence=await general.run(()=>({candidates:[{...stronger,show:[]}]}));
  assert.ok(general.posts[0].production.focus.some(v=>v.action?.mode));
  assert.notEqual(noEvidence.editorial.structure,'remodel');
  assert.ok(noEvidence.editorial.method.level<3);
  console.log('PASS · recommendation, six steps in actual narration, label-only and user-selected alternatives');
  const demo=['餐椅收好时，椅背后面还挺宽。','吃饭一拉开餐椅，椅背就往后移了。','别只量餐椅推回去时的位置。','把椅背后移的距离也算进去。','在家再拉开餐椅，量量椅背离墙有多远。','要是经过还得侧身，就换个位置再试。'];
  const shots=director(demo);
  const staged=draft(name,'remodel',demo,'给餐椅留位置，量到哪里才算数？');
  const pose=['show','open','close','show','open','show'];
  pose.forEach((p,i)=>{
   if(p==='show')return;
   Object.assign(staged.show[i],{mode:'chair',witness:'process'});
   Object.assign(shots.shots[i],{motion:'chair',pose:p,visual:name+(p==='open'?'向后拉出。':'平移回到原位。')});
  });
  const viaSelection=await prepare(request,{formula:'remodel'});
  assert.equal(viaSelection.plan.guidance.explicit,true);
  const {title,idea,angleId,storyId}=staged;
  const beats=demo.map((caption,i)=>({subject:name,caption,mode:staged.show[i].mode,witness:pose[i]==='show'?'appearance':'process'}));
  const prepared=await viaSelection.run((p,i)=>i===1?{candidates:[
   {...weak,arc:demo},{title,idea,angleId,storyId,beats,arc:demo}]}:shots);
  assert.equal(viaSelection.posts[0].delivery,'guided_beats_v1');
  assert.deepEqual(viaSelection.posts.map(p=>p.phase),['write_script','direct_approved_script']);
  assert.equal(prepared.editorial.method.level,3,prepared.editorial.message);
  assert.equal(prepared.editorial.structure,'remodel');
  assert.equal(prepared.editorial.phase,'previs',prepared.editorial.message);
  assert.deepEqual(prepared.script.lines,demo);
  assert.equal(prepared.editorial.method.trace.length,6);
  assert(prepared.board.shots.some(s=>s.actor&&s.pose==='open'));
  assert(prepared.board.shots.every(s=>s.cast.every(x=>x.id.startsWith('NINI.'))));
  const demanded=await prepare(request,{formula:'remodel'});
  const stopped=await demanded.run(()=>({candidates:[weak],...director(weak.lines)}));
  assert.equal(stopped.editorial.phase,'unsupported');
  assert.notEqual(stopped.editorial.method?.level,3);
  assert(!stopped.board&& !stopped.plan.canFilm);
  console.log('PASS · explicit six-step assignment, shot assembly, weak fallback cannot claim completion');
  const retake=async(first)=>{
   const run=await prepare(request);
   const done=await run.run((p,i)=>i===1?{candidates:[first]}:{candidates:[staged],...shots,designs:[]});
   assert.deepEqual(run.posts.map(p=>p.phase),['write_script','rewrite_and_direct']);
   assert.deepEqual(run.posts[0].guide,run.posts[1].guide);
   assert.deepEqual(run.posts[0].product,run.posts[1].product);
   assert.equal(done.editorial.structure,'remodel',JSON.stringify([done.editorial.method,done.editorial.message,done.editorial.screen?.pending]));
   assert.equal(done.plan.canFilm,true,JSON.stringify([done.editorial.message,done.board?.shots.map(s=>s.gap),done.editorial.replan]));
   assert.deepEqual(done.script.lines,demo);
   assert.equal(done.editorial.receipts.length,2);
   assert.equal(done.editorial.phase,'previs');
   assert.ok(done.board.shots.every(s=>s.assets[0].startsWith('NINI.')));
   assert.ok(done.board.shots.some(s=>s.motion==='chair'));
   return done;
  };
  assert.ok((await retake(wrong)).editorial.combined.initialRejected);
  assert.equal((await retake(weak)).editorial.rounds.length,1);
  console.log('PASS · off-range or empty advice is replaced and staged inside the two existing requests');
  if(process.env.SF_V40_WORKER){
   const older=(await import(pathToFileURL(process.env.SF_V40_WORKER))).default;
   const former=await prepare(request,{},older);
   assert.equal(former.plan.series,null);
   const previous=draft(alien,'aida',['一张餐桌，该从哪边看？','从侧边找到桌面的边沿。','再沿着边沿看看桌面的外形。'],'看桌面边沿的形状');
   previous.idea='从局部观察餐桌的边沿。';
   const before=await former.run((p,n)=>{
    if(n===1)return {candidates:[previous]};
    const board=director(p.segments,alien);
    board.shots[0].missing='原委托中的系列不在库内，缺少参考样板。';
    return board;
   });
   assert.equal(before.editorial.phase,'unsupported',JSON.stringify([before.editorial.message,before.board?.shots.map(v=>v.assets)]));
   assert.ok(before.board.shots.some(v=>v.assets.includes('ROYAL.X09')));
   const count=former.posts.length,path='jobs/'+before.id;
   const read=async()=>JSON.parse((await former.env.DB.prepare('SELECT data FROM sf8_jobs WHERE id=?').bind(before.id).first()).data);
   const archived=await read();
   former.upgrade();
   const view=await former.api(path);
   assert.equal(view.taskStatus.code,'unsupported');
   assert.equal(view.correction.available,true);
   assert.equal(view.correction.selection.series,'NINI');
   assert.equal(view.correction.used[0].name,alien);
   assert.equal(view.taskStatus.canRebuild||false,false);
   assert.equal(view.correction.used[0].series,'ROYAL');
   assert.match(forms.sfReviewNote(view),/NINI/);
   assert.match(forms.sfReviewNote(view),/黑陶石纹餐桌/);
   assert.deepEqual(view.editorial.receipts,before.editorial.receipts);
   assert.deepEqual(view.script,before.script);
   assert.equal(view.plan.canFilm,false);
   const intake=await former.api('jobs/'+view.briefId);
   assert.ok(intake.intake);
   assert.deepEqual(intake.answers.map(v=>v.value),['视频号','准备搬家的家庭','由总控决定']);
   const resumed=await former.api('plan',former.entry);
   assert.equal(resumed.selection.series,'NINI');
   assert.equal(resumed.guidance.preferred,'remodel');
   assert.notEqual(resumed.research.fingerprint,former.plan.research.fingerprint);
   assert.equal(former.posts.length,count);
   assert.deepEqual(await read(),archived);
   console.log('PASS · V40 real worker record reopened without changing answers, approved script, receipts or charges');
   // Only an explicit new submission can use the corrected plan.
   const restarted=await former.run(p=>p.phase==='write_script'?{candidates:[staged]}:shots,
    {nonce:uuid(),skill:resumed.formula,research:resumed.research.fingerprint});
   assert.notEqual(restarted.id,before.id);
   assert.equal(restarted.editorial.phase,'previs',restarted.editorial.message);
   assert.ok(restarted.board.shots.every(s=>s.assets[0].startsWith('NINI.')));
   assert.equal(former.posts.length,count+2);
   assert.deepEqual(await read(),archived);
   console.log('PASS · fresh approval reuses the old brief in a separate production and protects the old job');
  }
 }finally{globalThis.fetch=original}
}
