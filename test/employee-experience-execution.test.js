import test from 'node:test';
import assert from 'node:assert/strict';
import {employeeVisualMethods} from '../src/workforce/experience-use.js';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {runEmployee} from '../src/workforce/runtime.js';

const staff={id:'service-A',name:'接待',instructions:'按政策接待',enabled:true,mode:'skills',maxSteps:4,skillIds:['service.triage'],
 profile:{channel:'taobao',tone:'standard'}};
const base={id:'photo',employeeId:staff.id,status:'active',review:{decision:'accept'},channel:'taobao',capability:'service.triage',text:'以后遇到包裹破损，先核对包裹照片。'};
const rows=[...Array.from({length:6},(_,i)=>({...base,id:'unrelated'+i,updatedAt:'2030-01-01',text:'遇到海外破损，先拍摄订单截图。'})),base,{...base,id:'unreviewed',review:null},{...base,id:'pending',status:'candidate'},{...base,id:'retired',status:'retired'},{...base,id:'other',employeeId:'B'},
 {...base,id:'traffic',capability:'traffic.funnel'},{...base,id:'other-platform',channel:'douyin'}];
const damaged='包裹破损，怎么处理？';
const source={goal:'为淘宝店提供售后回复',serviceQuestion:damaged};
const reply=async input=>(await runEmployee(staff,null,input,{experiences:rows})).artifacts[0];

test('reviewed, in-scope methods change actual code output; a different case or explicit one-off direction takes precedence',async()=>{
 const changed=await reply(source);
 assert.deepEqual(changed.employeeExperienceIds,['photo']);
 assert.match(changed.body,/请提供包裹及商品照片、订单编号/);
 assert.match(changed.body,/未承诺退款/);
 const different=await reply({...source,serviceQuestion:'订单未收到，麻烦帮我查物流'});
 assert.equal(different.employeeExperienceIds,undefined);
 const override=await reply({...source,goal:'这次请先核对物流单号，再核对订单编号'});
 assert.match(override.body,/请提供物流单号和轨迹、订单编号/);
 assert.equal(override.employeeExperienceIds,undefined);
});

test('model discussions receive only distilled in-scope text and trace exposure separately from proven use',async()=>{
 const employee={...staff,mode:'model'};
 const messages=[];
 const result=await runEmployee(employee,{}, {...source,question:damaged,employeeExperience:[{id:'user-forged'}]},{
  discussion:true,experiences:rows.map(r=>({...r,evidence:[{excerpt:'private prior transcript'}]})),
  modelCall:async(_,list)=>{messages.push(...list);return {message:{content:'请先提供包裹照片。'}}}
 });
 const input=JSON.parse(messages[1].content);
 assert.deepEqual(input.employeeExperience,[{id:base.id,text:base.text,capability:base.capability}]);
 assert.ok(!messages[1].content.includes('private prior transcript'));
 assert.deepEqual(result.trace.find(t=>t.phase==='experience')?.employeeExperienceIds,['photo']);
 assert.ok(!result.artifacts.some(a=>a.employeeExperienceIds));
});

test('operations can prioritize a reviewed funnel metric without modifying its value or the remaining figures',async()=>{
 const employee={...staff,id:'ops',skillIds:['traffic.funnel']};
 const input={goal:'淘宝推广漏斗',traffic:{impressions:100,clicks:10,orders:2,revenue:100,spend:25,source:'本周账单',period:'本周'}};
 const experience={...base,id:'roas-first',employeeId:'ops',capability:'traffic.funnel',text:'推广漏斗优先看 ROAS，再比较点击率。'};
 const {artifacts,metrics}=await runEmployee(employee,null,input,{experiences:[experience]});
 assert.deepEqual(artifacts[0].employeeExperienceIds,['roas-first']);
 assert.match(artifacts[0].body,/期间：本周\n广告投入产出 ROAS：4\n点击率 CTR：10%/);
 assert.equal(metrics.cvr,20);
});

test('a newer withdrawal overrides an old preference despite an intervening acceptance of the old result',async()=>{
 const positive={...base,id:'tracking',text:'遇到包裹破损，先核对物流单号。',createdAt:'2026-01-01',updatedAt:'2026-02-01'};
 const undo={...positive,id:'undo',text:'以后遇到包裹破损，不要再先核对物流单号。',createdAt:'2026-01-15',updatedAt:'2026-01-15'};
 const {artifacts}=await runEmployee(staff,null,source,{experiences:[positive,undo]});
 assert.match(artifacts[0].body,/请提供订单编号、物流单号和轨迹/);
 assert.equal(artifacts[0].employeeExperienceIds,undefined);
 const avoidDefault={...undo,id:'avoid-order',text:'遇到包裹破损，不要再先核对订单编号。'};
 const changed=await runEmployee(staff,null,source,{experiences:[avoidDefault]});
 assert.match(changed.artifacts[0].body,/请提供物流单号和轨迹、订单编号/);
 assert.deepEqual(changed.artifacts[0].employeeExperienceIds,['avoid-order']);
});

test('visual preferences carry design direction only and yield to the current image brief',()=>{
 const visual={...base,id:'layout',employeeId:'flow-visual',channel:'general',capability:'image.main',
  text:'主图使用深色背景，商品居中构图，打上虚构的认证和促销标记。'};
 const methods=goal=>employeeVisualMethods([visual],'flow-visual','image.main',{},goal);
 assert.deepEqual(methods('制作杯子主图').map(x=>x.value),['使用深色背景','商品主体居中']);
 assert.deepEqual(methods('制作杯子主图，背景用白色').map(x=>x.value),['商品主体居中']);
 assert.deepEqual(methods('制作杯子主图，背景白色，主体靠左'),[]);
});

test('randomized tasks keep their arm on retry; only new eligible independent tasks enter, and failed deliveries remain assigned',async()=>{
 const {assignEmployeeStrategies,recordEmployeeStrategyDelivery}=await import('../src/workforce/experience-use.js');
 const trial={id:'trial-4',status:'running',employeeId:staff.id,experienceId:base.id,channel:'taobao',capability:'service.triage',
  employeeRevision:1,strategyText:base.text,startedAt:'2026-01-10',targetPerArm:2,assignments:[]};
 const d={employeeExperiences:rows,employees:[{id:staff.id,revision:1}],employeeStrategyTrials:[trial],goals:[]};
 const scope={employeeId:staff.id,capabilities:['service.triage'],channel:'taobao'};
 const eligible=[base.id];
 const run=(id,createdAt='2026-01-11')=>{
  if(!d.goals.some(g=>g.id===id))d.goals.push({id,version:1,createdAt});
  return {id:'run-'+id,goalId:id,goalVersion:1};
 };
 assignEmployeeStrategies(d,run('old','2026-01-09'),scope,eligible);
 assignEmployeeStrategies(d,run('generic'),{...scope,capabilities:[]},eligible);
 assignEmployeeStrategies(d,run('generic'),scope,eligible);
 assignEmployeeStrategies(d,run('unrelated'),scope,[]);
 assert.equal(trial.assignments.length,0);
 for(let i=0;i<4;i++){
  const current=run('task-'+i);
  const records=assignEmployeeStrategies(d,current,scope,eligible);
  const a=trial.assignments.at(-1);
  assert.equal(records.some(row=>row.id===base.id),a.arm==='treatment');
  const repeated=assignEmployeeStrategies(d,{...current,id:'retry-'+i},scope,eligible);
  assert.deepEqual(records,repeated);
  assert.equal(a.runId,current.id);
 }
 assert.deepEqual(trial.assignments.map(a=>a.arm).sort(),['control','control','treatment','treatment']);
 assignEmployeeStrategies(d,run('after-cap'),scope,eligible);
 assert.equal(trial.assignments.length,4);
 const treatment=trial.assignments.find(a=>a.arm==='treatment');
 const control=trial.assignments.find(a=>a.arm==='control');
 const success={...run(treatment.goalId),result:{artifacts:[{employeeExperienceIds:[base.id]}]},status:'succeeded'};
 recordEmployeeStrategyDelivery(d,{...success,status:'failed'});assert.equal(treatment.delivery,'eligible');
 recordEmployeeStrategyDelivery(d,{...success,goalVersion:2});assert.equal(treatment.delivery,'eligible');
 recordEmployeeStrategyDelivery(d,success);assert.equal(treatment.delivery,'applied');
 recordEmployeeStrategyDelivery(d,{...success,goalId:control.goalId});assert.equal(control.delivery,'eligible');
 trial.status='closed';
 assert.equal(assignEmployeeStrategies(d,run(control.goalId),scope,eligible).some(row=>row.id===base.id),false);
});

test('a real service run honors the assigned strategy or holdout, persists the exposure and survives restarting',async t=>{
 const dir=await mkdtemp('/tmp/employee-strategy-trial-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 let p=await createPlatform(dir);
 const path=dir+'/platform.json',d=JSON.parse(await readFile(path,'utf8'));
 const e=d.employees.find(row=>row.id==='employee-service');
 const experience={...base,employeeId:e.id,channel:'general',revision:1,evidence:[],createdAt:'2020-01-01',updatedAt:'2020-01-01',review:{decision:'accept',actor:{id:'ops',name:'运营'}}};
 d.employeeExperiences=[experience];
 d.employeeStrategyTrials=[{id:'persisted-exp',employeeId:e.id,experienceId:base.id,status:'running',startedAt:'2020-01-02',capability:'service.triage',channel:'general',strategyText:base.text,employeeRevision:e.revision,targetPerArm:1,assignments:[]}];
 await writeFile(path,JSON.stringify(d));p=await createPlatform(dir);
 const seen=new Set();
 for(let i=0;i<2;i++){
  const goal=await p.create({text:'客服分诊，客户问：“包裹破损，怎么办？”',...(i===0?{assignedEmployeeId:e.id}:{executionMode:'flow'}),requestId:randomUUID()});
  for(let k=0;k<6;k++)await p.pump();
  const db=JSON.parse(await readFile(path,'utf8'));
  const arm=db.employeeStrategyTrials[0].assignments.find(a=>a.goalId===goal.id);
  assert.ok(arm,JSON.stringify(db.goals.find(g=>g.id===goal.id).tasks));
  seen.add(arm.arm);
  const artifact=p.goals().find(g=>g.id===goal.id).artifacts.find(f=>f.title==='售后分诊单');
  assert.ok(artifact);
  assert.equal(Boolean(artifact.employeeExperienceIds?.includes(base.id)),arm.arm==='treatment');
  assert.equal(arm.delivery,arm.arm==='treatment'?'applied':'eligible');
  p=await createPlatform(dir);
 }
 assert.equal(seen.size,2);
});

test('control model discussions cannot see the strategy; treated discussions register supply only after the model responds',async()=>{
 const {employeeStrategyResolver,recordEmployeeStrategyDelivery}=await import('../src/workforce/experience-use.js');
 const trial={id:'model-trial',status:'running',employeeId:staff.id,experienceId:base.id,channel:'taobao',capability:'service.triage',
  startedAt:'2026-01-01',targetPerArm:1,assignments:[]};
 const d={employeeExperiences:[base],employeeStrategyTrials:[trial],goals:[]};
 for(let i=0;i<2;i++){
  const goal={id:'model-goal-'+i,version:1,createdAt:'2026-02-01'};
  const run={id:'run-'+i,goalId:goal.id,goalVersion:1};
  d.goals.push(goal);
  const result=await runEmployee({...staff,mode:'model'}, {},{...source,question:damaged},{
   discussion:true,resolveExperience:employeeStrategyResolver(()=>d,async fn=>fn(d),run),
   modelCall:async(_,messages)=>{
    const row=trial.assignments.find(a=>a.goalId===goal.id);
    assert.ok(row,'allocation must exist before sending the prompt');
    const payload=JSON.parse(messages[1].content);
    assert.equal(Boolean(payload.employeeExperience),row.arm==='treatment');
    assert.equal(row.delivery,'eligible');
    return {message:{content:'需要核对包裹情况。'}};
   }
  });
  recordEmployeeStrategyDelivery(d,{...run,result,status:result.status});
 }
 assert.equal(trial.assignments.find(row=>row.arm==='treatment').delivery,'supplied');
 assert.equal(trial.assignments.find(row=>row.arm==='control').delivery,'eligible');
});
