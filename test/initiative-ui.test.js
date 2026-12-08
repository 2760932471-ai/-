import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleInitiativeRoute} from '../src/initiative/routes.js';
import {createInitiativeUI} from '../public/initiative.js';

const flush = () => new Promise(resolve=>setImmediate(resolve));
const escape = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

test('discovery decision uses the server operator and active workspace and leaves other routes alone',async()=>{
  const calls=[];
  const service={act(...args){calls.push(args);return {ok:true};}};
  const route={url:new URL('https://app/api/operations/initiative/finding-1/decision'),req:{method:'POST'},platform:{initiative:service},json(){},body:async()=>({action:'implemented',revision:3,actor:{name:'forged'},workspaceId:'other'})};
  await assert.rejects(handleInitiativeRoute({...route,operator:()=>null}),{status:403});
  assert.equal(calls.length,0);
  assert.equal(await handleInitiativeRoute({...route,operator:()=>({role:'operator',id:'me',name:'负责人'})}),true);
  assert.deepEqual(calls,[['finding-1',{action:'implemented',revision:3,note:undefined},{id:'me',name:'负责人'}]]);
  assert.equal(await handleInitiativeRoute({...route,url:new URL('https://app/api/other')}),false);
});

test('a workspace switch drops outdated findings, links checked evidence and sends versioned decisions',async t=>{
  const events=new Map(), badge={hidden:false,setAttribute(){},getAttribute(){return '';}};
  let workspace='old';
  const globals={document:{addEventListener:(type,fn)=>events.set(type,fn),querySelectorAll:selector=>selector==='[data-initiative-count]'?[badge]:[],querySelector:()=>null},sessionStorage:{getItem:()=>workspace}};
  for (const [key,value] of Object.entries(globals)) {
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key]);
  }
  const state={view:'operations',operationsTab:'initiative'};
  const result = title => ({canReview:true,mode:'active',ready:true,agenda:[],findings:[{id:'found',revision:7,title,goalId:'goal',status:'pending',summary:'依据原文',artifacts:[{id:'file',title:'检查稿'}],evidence:[{title:'资料',excerpt:'<script>test</script>',documentId:'doc',revision:9}]}]});
  const fresh=result('新工作空间');
  fresh.agenda=[{id:'blocked',topic:'定位问题',status:'running',goalId:'goal',goalPhase:'awaiting_context',nextAction:'需补充换版后的正式说明书'}];
  const requests=[];
  let finishOld;
  const ui=createInitiativeUI({state,render(){},esc:escape,goalPhaseLabel:phase=>phase==='awaiting_context'?'等你补充任务信息':phase,api:async(path,options)=>{
    if (workspace==='old') return new Promise(resolve=>{finishOld=resolve;});
    if (options) {requests.push([path,JSON.parse(options.body)]);fresh.findings[0].status='adopted';fresh.findings[0].revision++;return {};}
    return structuredClone(fresh);
  }});
  ui.page();
  workspace='new';ui.route();ui.page();await flush();finishOld(result('旧资料'));await flush();
  assert.match(ui.page(),/新工作空间/);assert.doesNotMatch(ui.page(),/旧资料/);assert.equal(ui.count(),1);
  const click = dataset =>events.get('click')({target:{closest:()=>({dataset,hasAttribute:()=>false})}});
  click({initiativeToggle:'o/blocked'});
  assert.match(ui.page(),/待处理事项[\s\S]*需补充换版后的正式说明书/);
  assert.match(ui.page(),/关联任务状态[\s\S]*等你补充任务信息/);assert.doesNotMatch(ui.page(),/任务执行中/);
  click({initiativeToggle:'f/found'});
  const expanded=ui.page();
  assert.match(expanded,/#knowledge\/document\/doc/);assert.match(expanded,/#overview\/goal\/goal\/artifacts\/file/);
  assert.match(expanded,/&lt;script&gt;test/);assert.doesNotMatch(expanded,/<script>test/);
  click({initiativeAction:'adopt',initiativeId:'found',revision:'7'});await flush();
  assert.deepEqual(requests,[['operations/initiative/found/decision',{action:'adopt',revision:7}]]);
  assert.match(ui.page(),/标记已实施/);assert.doesNotMatch(ui.page(),/data-initiative-action="adopt"/);
  assert.equal(ui.count(),0);
});
