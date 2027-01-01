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
 }finally{globalThis.fetch=original}
}
