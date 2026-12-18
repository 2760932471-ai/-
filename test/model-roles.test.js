import test from 'node:test';
import {testFrame} from './helpers/main-image-png.js';
import {validPNG} from '../src/image-transport.js';
import {sourcingReport} from '../public/sourcing.js';
import {referencePng} from './helpers/image-reference.js';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {generateImage,testImageConnection} from '../src/image-transport.js';
import {checkedModelNeeds,stepNeed,taskNeed} from '../public/model-routing.js';
import {analysisRoute,requireChatModel} from '../src/workforce/model.js';

const astra='gpt-6.3-astra',flare='gpt-image-2.6-flare';
const root='https://gateway.example.com/v1';
const chat={provider:'api',name:'分析',model:astra,endpoint:root+'/chat/completions',secretEnv:'MODEL_SECRET_PRIMARY'};
const profile={provider:'openai',model:flare,enabled:true,endpoint:root,secretEnv:'IMAGE_SECRET_PRIMARY'};
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
async function setup(t,options={}){
 const dir=await mkdtemp('/tmp/workbench-roles-');
 const env={MODEL_SECRET_PRIMARY:'test-chat-key-only',IMAGE_SECRET_PRIMARY:undefined,AGENT_ALLOWED_HOSTS:'gateway.example.com'};
 for(const [name,value] of Object.entries(env)){
  const old=process.env[name];
  if(value===undefined)delete process.env[name];else process.env[name]=value;
  t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
 }
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const p=await createPlatform(dir,{modelCall:async()=>({message:{content:'OK'}}),...options});
 const m=await p.workforce.saveModel(null,chat);
 assert.equal(p.flows.view().modelReady,false);
 await p.workforce.testModel(m.id);
 await p.pump();
 return {dir,p,m};
}

test('an open decision uses the verified analyst and compiles a framework even when the plan omitted exploration',async t=>{
 const models=[];
 const {p,m}=await setup(t,{modelCall:async(model,messages)=>{
  const reply=value=>({message:{content:JSON.stringify(value)}});
  if(messages.length===1)return reply('连接成功');
  models.push(model.model);
  const request=JSON.parse(messages.at(-1).content);
  if(request.phase==='compose_method')return reply({
   name:'核对试销记录',criteria:[{id:'demand',question:'有复购吗？',test:'核对复购订单'}],
   operations:[{id:'probe',capability:'evidence.collect',objective:'核对历史销量',query:'试销台账',satisfies:['demand']}]
  });
  if(request.candidates)return reply({reviews:[]});
  return reply({name:'试销分析',rationale:'对比季节性需求',deliberation:{mode:'direct'},nodes:[
   {id:'evidence',title:'核对资料',objective:'核对已有资料',acceptance:'保留来源',capability:'evidence.collect',dependsOn:[]},
   {id:'analysis',title:'分析方向',objective:'分析本季试销方向',acceptance:'提供有来源的结论',capability:'analysis.reason',dependsOn:['evidence']},
   {id:'summary',title:'汇总',objective:'核验分析结果',acceptance:'实际交付可检查',capability:'result.compile',dependsOn:['analysis']}
  ]});
 }});
 assert.equal(p.flows.view().analysisRoute.id,m.id);
 const goal=await p.create({executionMode:'flow',requestId:crypto.randomUUID(),text:'仅使用工作空间资料，帮我分析哪些产品适合本季试销'});
 const current=()=>p.goals().find(g=>g.id===goal.id).flow;
 for(let i=0;i<6&&!current().exploration?.method;i++)await p.pump();
 const f=current();
 assert.equal(f.analysisRoute.source,'auto');
 assert.equal(f.model.model,astra);
 assert.equal(f.plan.planner,'model');
 assert.equal(f.exploration?.method?.origin,'model');
 assert.equal(f.exploration.method.criteria[0].question,'有复购吗？');
 assert.deepEqual(f.modelCalls.map(c=>c.model),models);
 assert(models.length>=2&&models.every(name=>name===astra));
 assert(f.modelCalls.every(c=>c.status==='returned'&&c.finishedAt&&!c.messages));
 const compose=f.modelCalls.find(c=>c.phase==='构建分析框架');
 assert.equal(p.run(compose.runId).input.model.model,astra);
 await p.flows.saveSettings({...p.flows.view().settings,modelId:''});
 assert.equal(p.flows.view().modelReady,false);
 await p.flows.saveSettings({...p.flows.view().settings,modelId:'@auto'});
 assert.equal(p.flows.view().modelReady,true);
});
test('automatic routing does not choose arbitrary chat models or admit an image alias for reasoning',async t=>{
 const {p,m}=await setup(t);
 const tested={...m,lastTest:{status:'succeeded',revision:m.revision}};
 const other={...tested,model:'other',id:'other'};
 const image={...tested,model:flare,id:'image'};
 assert(!analysisRoute({models:[other,image]}).id);
 assert(!analysisRoute({models:[tested],flowSettings:{modelId:null,revision:2}}).id);
 assert.equal(analysisRoute({models:[other,tested],flowSettings:{modelId:other.id}}).id,other.id);
 assert.throws(()=>requireChatModel({models:[image]},image.id));
 await assert.rejects(p.workforce.saveModel(null,{...chat,model:flare}),/图片模型/);
});
test('primary secret stays on the exact tested API root, image defaults and test generations use the ordinary transport',async t=>{
 const requests=[];
 const transport={resolve:async()=>[{address:'8.8.8.8',family:4}],fetch:async(url,options)=>{
  requests.push({url,auth:options.headers.Authorization,body:options.body&&JSON.parse(options.body)});
  return Response.json({data:options.body?[{b64_json:png}]:[{id:flare}]});
 }};
 const {dir,p}=await setup(t,{imageCall:(c,input)=>generateImage(c,input,transport),imageTest:c=>testImageConnection(c,transport)});
 const sun=await p.images.saveModel(null,{...profile,model:'gpt-image-2.6-sunburst'});
 const img=await p.images.saveModel(null,profile);
 assert.equal(img.credentialSource,'MODEL_SECRET_PRIMARY');
 assert.equal(p.images.view().config.id,sun.id);
 for(const patch of [{endpoint:'https://other.example.com/v1'},{endpoint:root+'-other'},{secretEnv:'IMAGE_SECRET_ISOLATED' }]){
  const model=await p.images.saveModel(null,{...profile,...patch});
  assert.equal(model.ready,false);
 }
 await p.images.test(img.id,img.revision);
 assert.deepEqual(p.images.view().config.recent,{});
 const request={revision:img.revision,requestId:crypto.randomUUID(),confirmed:true};
 await assert.rejects(p.images.trial(img.id,{...request,confirmed:false}),/确认/);
 const job=await p.images.trial(img.id,request);
 assert.equal((await p.images.trial(img.id,request)).id,job.id);
 await assert.rejects(p.images.trial(img.id,{...request,requestId:crypto.randomUUID()}),/已有/);
 await p.images.pump();
 assert.equal(p.images.view().models.find(m=>m.id===img.id).recent.concept.status,'succeeded');
 assert.equal(requests.length,2);
 assert.equal(requests[0].url,root+'/models');
 assert.equal(requests[1].url,root+'/images/generations');
 assert.equal(requests[1].body.model,flare);
 assert.equal(requests[1].auth,'Bearer test-chat-key-only');
 process.env.IMAGE_SECRET_PRIMARY='test-image-key-only';
 await assert.rejects(p.images.setDefault(img.id,{revision:img.revision,defaultId:sun.id}),/创意探索/);
 assert.equal(p.images.view().config.id,sun.id);
 await assert.rejects(p.images.create({requestId:crypto.randomUUID(),description:'自定义陶瓷杯主图',size:'1024x1024',mode:'concept',confirmed:true,expectedModelId:img.id,expectedRevision:img.revision}),/出图模型/);
 await p.images.test(img.id,img.revision);
 assert.equal(requests.at(-1).auth,'Bearer test-image-key-only');
 assert.doesNotMatch(await readFile(dir+'/platform.json','utf8'),/test-(chat|image)-key-only/);
});

test('1688 planning, a narrowed supplier probe and the requested product images use distinct transports',async t=>{
 const sequence=[],query='带柄保温马克杯';
 const sent=[],designs=[];
 const offers=['701','702'].map((sku,i)=>({sku,title:query+' '+(i+1)+'号',price:16+i,terms:'元/件',url:'https://detail.1688.com/offer/'+sku+'.html'}));
 const {p}=await setup(t,{
  modelCall:async(model,messages)=>{
   if(messages.length===1)return {message:{content:'connected'}};
   const input=JSON.parse(messages.at(-1).content);
   sequence.push({id:model.model,phase:input.phase||'plan'});
   if(input.phase==='main_image_design'){
    designs.push(input);
    return {message:{content:JSON.stringify({use:'feed',ratio:'9:16',placement:'top',
     headline:'冬日的第一杯',subtitle:'马克杯',reason:'竖版给杯口和上方文字留出空间',scene:'暖色木桌，冬日窗光从左侧照入'})}};
   }
   if(input.phase==='compose_method')return {message:{content:JSON.stringify({
    name:'冬季杯具选型',criteria:[{id:'supply',question:'保温杯有可比较的供货报价吗？',test:'核查两个不同商品的报价'}],
    operations:[{id:'probe',capability:'sourcing.1688',objective:'核对保温方向的供应',query,satisfies:['supply']}]
   })}};
   return {message:{content:'{}'}};
  },
  offerSearch:async term=>{sequence.push({id:'1688',term});return term===query?offers:[];},
  offerDetail:async sku=>({sku,quote:offers.find(o=>o.sku===sku),photo:'https://cbu01.alicdn.com/img/ibank/'+sku+'.jpg',facts:['容量：500ml']}),
  skillIndexRead:async()=>null,searchCall:async()=>[],webPageRead:async()=>null,
  selectImageSkill:async()=>({name:'场景图',guidance:'日光拍摄'}),
  photoDownload:async()=>referencePng,
  imageCall:(c,input)=>generateImage(c,input,{
   resolve:async()=>[{address:'8.8.8.8',family:4}],
   fetch:async(url,{body,headers})=>{
    assert.equal(url,root+'/images/edits');
    assert.equal(headers.Authorization,'Bearer test-chat-key-only');
    assert(body.get('image').size>0);
    sequence.push({id:body.get('model'),secret:c.secretEnv});
    sent.push({size:body.get('size'),prompt:body.get('prompt')});
    return Response.json({data:[{b64_json:testFrame(1024,1536)}]});
   }
  })
 });
 await p.images.saveModel(null,profile);
 const sun=await p.images.saveModel(null,{...profile,model:'gpt-image-2.6-sunburst'});
 const g=await p.create({executionMode:'flow',requestId:crypto.randomUUID(),text:'在1688选一款适合冬季卖的杯子，并生成商品主图和商品详情页图片'});
 let f;
 for(let i=0;i<25;i++){
  await p.pump();await p.images.pump();
  f=p.goals().find(goal=>goal.id===g.id).flow;
  if(f.nodes.filter(n=>n.imageJobId&&n.status==='succeeded').length===2)break;
 }
 const debug=JSON.stringify([sequence,f.nodes.map(n=>[n.capability,n.status,n.error])]);
 assert.equal(f.plan?.planner,'rules',debug);
 assert.equal(f.modelCalls[0].status,'returned');
 assert.equal(f.exploration?.method?.origin,'model',debug);
 const firstProbe=sequence.findIndex(row=>row.id==='1688');
 assert(firstProbe>0&&sequence.slice(0,firstProbe).some(row=>row.id===astra&&row.phase==='compose_method'),debug);
 assert.equal(sequence[firstProbe].term,query,debug);
 assert(f.modelCalls.every(c=>c.model===astra));
 assert.equal(sequence.filter(row=>row.id===sun.model&&row.secret==='MODEL_SECRET_PRIMARY').length,2,debug);
 assert.equal(f.nodes.filter(n=>n.imageModel===sun.model&&n.status==='succeeded').length,2,debug);
 assert.equal(designs.length,1,debug);
 assert.equal(designs[0].channel,'未指定');
 assert.match(designs[0].productName,/带柄保温马克杯/);
 assert.equal(designs[0].photography,'日光拍摄');
 assert.doesNotMatch(JSON.stringify(designs[0]),/https:|test-chat-key-only/);
 const cover=f.nodes.find(n=>n.capability==='image.main');
 const run=p.run(cover.runId);
 assert.equal(run.input.composition.source,'model');
 assert.match(run.input.objective,/9:16/);
 assert.equal(f.modelCalls.find(c=>c.phase==='设计商品主图').need,'reasoning');
 const request=sent.find(item=>item.prompt.includes('上文下图'));
 assert.equal(request?.size,'1024x1536');
 assert.match(request.prompt,/主标题「冬日的第一杯」/);
 assert.match(request.prompt,/冬日窗光/);
 assert.match(request.prompt,/864×1536/);
 assert.doesNotMatch(request.prompt,/方形电商主图|发布渠道：全渠道/);
 assert.equal(sent.filter(item=>item.prompt.includes('冬日的第一杯')).length,1);
 const bytes=await p.images.image(cover.imageJobId);
 assert.deepEqual(validPNG(bytes.base64),{width:864,height:1536});
 const done=p.goals().find(goal=>goal.id===g.id);
 const main=done.artifacts.find(a=>a.imageJobId===cover.imageJobId);
 assert.match(main.imageReport,/销售渠道未指定.*手机信息流封面/);
 assert.match(main.imageReport,/864×1536.*9:16/);
 assert.match(main.imageReport,/拟用文案.*检查字形/);
 assert(done.messages.some(m=>m.text===main.imageReport));
 assert(sourcingReport(done).text.includes(main.imageReport));
 for(let i=0;i<6;i++){await p.pump();await p.images.pump();}
 const final=p.goals().find(goal=>goal.id===g.id);
 assert(final.messages.some(m=>m.reportVersion&&m.text.includes(main.imageReport)));
 assert.equal(designs.length,1);
 assert.equal(sent.length,2);
});

test('a failed analysis request is visible without persisting gateway error text',async t=>{
 const {p}=await setup(t,{modelCall:async(_model,messages)=>{
  if(messages.length===1)return {message:{content:'connected'}};
  throw Error('模型服务 HTTP 403，网关返回 private-error-here');
 }});
 const g=await p.create({executionMode:'flow',requestId:crypto.randomUUID(),text:'只用工作空间资料，分析本季试销方向'});
 await p.pump();
 const flow=p.goals().find(goal=>goal.id===g.id).flow;
 assert.equal(flow.plan.planner,'rules');
 assert.equal(flow.modelCalls[0].status,'failed');
 assert.equal(flow.modelCalls[0].failure,'HTTP 403');
 assert.doesNotMatch(JSON.stringify(flow.modelCalls),/private-error-here/);
});

test('automatic role order skips stale, disabled and unverified connections, and never plans with mini',async t=>{
 const {p}=await setup(t);
 const connections=['gpt-6.3-astra','gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-4.1-mini']
  .map((model,i)=>({...chat,id:'model-'+i,model,revision:2,lastTest:{revision:2,status:'succeeded'}}));
 const choose=(need,models=connections)=>analysisRoute({models},null,need);
 assert.equal(choose('reasoning').model,astra);
 assert.equal(choose('routine').model,'gpt-6.2-sol');
 assert.equal(choose('extract').model,'gpt-4.1-mini');
 assert.equal(choose('page').model,'gpt-6.1-terra');
 connections[0].revision++;
 assert.equal(choose('reasoning').model,'gpt-6.2-astra');
 connections[1].enabled=false;
 assert.equal(choose('reasoning').model,'gpt-6.2-sol');
 connections[2].lastTest=null;
 assert.equal(choose('reasoning').id,undefined);
 connections[3].enabled=false;
 assert.equal(choose('vision').id,undefined);
 assert.equal(p.flows.view().modelRoutes.routine.model,astra);
 assert.match(p.flows.view().modelRoutes.routine.fallbackReason,/gpt-6.2-sol/);
});

test('模型排序按空间与场景保存，拒绝越权和过期设置，仅选当前已测试且允许的候选',async t=>{
 const {p}=await setup(t);
 const page=[astra,'gpt-6.2-sol','gpt-6.1-terra','gpt-6.2-astra'];
 const {revision}=p.flows.view().settings;
 for(const modelOrder of [null,[],{page:[astra]},{page:[...page,astra]},{page:[...page.slice(1),page[1]]},
  {page:[...page.slice(1),'gpt-4.1-mini']},{page:['https://bad.invalid',...page.slice(1)]},
  {routine:page},{vision:[page[2]]},{constructor:page},JSON.parse('{"__proto__":[]}')]){
  await assert.rejects(p.flows.saveSettings({revision,modelOrder}),/模型顺序无效/);
 }
 const saved=await p.flows.saveSettings({revision,modelOrder:{page}});
 assert.equal(saved.routing,'auto');assert.equal(saved.monitorReports,true);
 await assert.rejects(p.flows.saveSettings({revision,modelOrder:{}}),/已更新/);
 const models=page.map(model=>({...chat,id:model,model,revision:1,lastTest:{revision:1,status:'succeeded'}}));
 const data={flowSettings:saved,models},choose=()=>analysisRoute(data,null,'page');
 assert.equal(choose().model,astra);
 assert.equal(analysisRoute({models},null,'page').model,page[2]);
 assert.equal(analysisRoute(data,page[3],'page').model,page[3]);
 models[0].lastTest.revision=0;
 assert.equal(choose().model,page[1]);assert.match(choose().fallbackReason,/gpt-6.3-astra/);
 data.routingPolicy={mode:'strict',entries:[{id:page[2],revision:1,roles:['page'],scopes:['workspace']}]};
 assert.equal(choose().model,page[2]);
 assert.equal(analysisRoute(data,page[1],'page').id,undefined);
 assert.deepEqual((await p.flows.saveSettings({revision:saved.revision,modelOrder:{}})).modelOrder,{});
});

test('chat chooses per request and an explicit reply selection does not change the task model',async t=>{
 const calls=[];
 const {p,m}=await setup(t,{modelCall:async(model,messages)=>{
  if(messages.length>1)calls.push(model.model);
  return {message:{content:JSON.stringify({intent:'discussion',answer:'已对照当前任务记录。'})}};
 }});
 for(const model of ['gpt-6.2-sol','gpt-4.1-mini']){
  const c=await p.workforce.saveModel(null,{...chat,name:model,model});
  await p.workforce.testModel(c.id);
  await p.pump();
 }
 const {id}=await p.create({executionMode:'flow',text:'帮我分析这个月是否值得扩店',requestId:crypto.randomUUID()});
 for(const [text,chatModelId] of [['总结一下要点'],['帮我提取其中的字段'],['这两个目标有冲突，怎么取舍？'],['再总结一遍',m.id]]){
  await p.action(id,{kind:'message',text,chatModelId,intent:'auto',expectedVersion:1});
 }
 assert.deepEqual(calls,['gpt-6.2-sol','gpt-4.1-mini',astra,astra]);
 const goal=p.goals().find(g=>g.id===id);
 assert.equal(goal.planningModelId,undefined);
 assert.deepEqual(goal.messages.filter(m=>m.role==='coordinator'&&m.chatModelName).map(m=>m.chatModelName),['gpt-6.2-sol','gpt-4.1-mini','分析','分析']);
});

test('a visual analysis sends the selected goal image only to Terra, with no bytes in run history',async t=>{
 const recipients=[];
 const {p}=await setup(t,{modelCall:async(model,messages)=>{
  if(Array.isArray(messages.at(-1).content)){
   recipients.push(model.model);
   assert.equal(messages.at(-1).content[1].image_url.url,'data:image/png;base64,'+png);
   return {message:{content:'图中可见一个像素。'}};
  }
  assert(!JSON.stringify(messages).includes(png));
  return {message:{content:'{}'}};
 }});
 const model='gpt-6.1-terra',m=await p.workforce.saveModel(null,{...chat,name:'看图',model});
 await p.workforce.testModel(m.id);await p.pump();
 const {id}=await p.create({executionMode:'flow',requestId:crypto.randomUUID(),text:'请分析这张图片的内容',attachments:[{name:'样图.png',base64:png}]});
 for(let i=0;i<8;i++)await p.pump();
 const g=p.goals().find(row=>row.id===id);
 assert.deepEqual(recipients,[model],JSON.stringify(g.flow.nodes.map(n=>[n.capability,n.status,n.error])));
 const vision=g.flow.modelCalls.find(c=>c.need==='vision');
 assert.equal(vision.model,model);
 assert.equal(vision.adoption,'adopted');
 assert.equal(g.stage,'review');
 assert(!JSON.stringify([g,p.run(vision.runId)]).includes(png));
});

test('a planner can escalate a writing step but cannot name an endpoint or downgrade a critical decision',()=>{
 const writer={id:'script',capability:'copy.video'},analysis={id:'decision',capability:'analysis.reason'};
 const plan={nodes:[writer,analysis,{id:'photo',capability:'image.main'}],
  contract:{brief:'分析多方证据冲突并写视频脚本',decision:{}}};
 const goal={flow:{plan}};
 assert.equal(stepNeed(goal,writer),'routine');
 plan.modelNeeds=checkedModelNeeds(plan,[
  {nodeId:'absent',need:'routine'},{nodeId:'photo',need:'reasoning'},
  {nodeId:writer.id,need:'reasoning',endpoint:'https://ignored.invalid',modelId:'untrusted'},
  {nodeId:analysis.id,need:'routine'}
 ]);
 assert.deepEqual(plan.modelNeeds,[{nodeId:'script',need:'reasoning'},{nodeId:'decision',need:'routine'}]);
 assert.equal(stepNeed(goal,writer),'reasoning');
 assert.equal(stepNeed(goal,analysis),'reasoning');
 assert.equal(taskNeed('提取发票字段',{},true),'routine');
 assert.equal(taskNeed('提取发票字段'),'extract');
});
