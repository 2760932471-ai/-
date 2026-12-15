import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {navigationUrl} from '../src/browser/report-navigation.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {recordFindings} from '../src/taskflows/evidence-chain.js';

function simulate(decide){
 const events=[],choices=new Map();
 let last,allowed=true;
 const api=createAgentReports({enabled:s=>s==='dmp',supervised:()=>allowed,openSession:async()=>({
  async open(){},async blocked(){return false;},async close(){events.push('release');},
  async localSnapshot({supervised,ref}){
   assert.equal(supervised,true);
   if(ref){
    assert(choices.has(ref));
    last=choices.get(ref);
    events.push(last);
   }
   choices.clear();
   const controls=['行业机会','人群画像'].map(label=>{
    const handle=randomUUID();choices.set(handle,label);return {ref:handle,label,actions:['click','fill']};
   });
   return {condition:'ok',controls,portal:!last,section:last?[last]:[],url:'https://dmp.taobao.com/index_new.html?spm=test',
    tables:[[['商品名称','销量','账号'],['花洒',last==='人群画像'?'27':'135','private'],['淋浴花洒','882','private']]]};
  }
 })});
 return {events,api,run:goal=>runBrowserAgent({goal},{...api,model:{},modelCall:async(model,messages)=>{
  const c=JSON.parse(messages[1].content);
  assert.equal(c.phase,'browser_decision');
  assert(!JSON.stringify(c).includes('private'));
  assert(!JSON.stringify(c).includes('spm'));
  assert.deepEqual(c.page.controls[0].actions,['click']);
  if(!last)assert.deepEqual(c.page.tables,[]);
  const decision=decide(c,()=>{allowed=false;});
  return {message:{content:JSON.stringify(decision)}};
 }})};
}

test('the supervisor chooses different visible routes for different questions, then cites the actual row',async()=>{
 for(const [target,value] of [['行业机会','135'],['人群画像','27']]){
  const {run,events}=simulate(({goal,page,moves})=>moves.length?
   {action:'finish',evidence:[{snapshotId:page.snapshotId,quote:page.text.split('\n')[1]}]}:
   {action:'click',ref:page.controls.find(c=>goal.includes(c.label)).ref});
  const result=await run('查达摩盘'+target+'的销量');
  assert.equal(result.status,'succeeded',result.summary);
  assert.deepEqual(events,[target,'release']);
  const [file]=result.artifacts;
  assert.deepEqual(file.browserObservation.quotes,['花洒\t'+value]);
  assert.equal(file.evidence,'https://dmp.taobao.com/index_new.html');
  assert.equal(file.browserObservation.siteId,'agent-browser-dmp');
  assert.deepEqual(result.trace.filter(row=>row.navigation&&row.label).map(row=>row.label),[target]);
 }
});

test('a menu, fake row, stale control, write request or revoked grant cannot yield report evidence',async()=>{
 for(const kind of ['menu','fake','stale','fill','revoke','repeat']){
  const {run,events}=simulate(({page,moves},revoke)=>{
   if(kind==='menu'||kind==='fake'&&moves.length)return {action:'finish',evidence:[{snapshotId:page.snapshotId,quote:kind==='menu'?'行业机会':'花洒\t999'}]};
   if(kind==='revoke')revoke();
   if(kind==='fill')return {action:'fill',ref:page.controls[0].ref,value:'x'};
   return {action:'click',ref:kind==='stale'?randomUUID():page.controls[0].ref};
  });
  const result=await run('读取达摩盘行业机会报表');
  assert.notEqual(result.status,'succeeded',kind);
  assert.deepEqual(result.artifacts||[],[]);
  assert.equal(events.at(-1),'release');
  assert(events.length<=(kind==='repeat'?3:kind==='fake'?2:1));
 }
});

test('navigation never carries authentication, external URLs or write targets into reports',()=>{
 for(const path of ['https://dmp.taobao.com.evil.org/','https://user@dmp.taobao.com/','http://dmp.taobao.com/',
  'https://dmp.taobao.com/login','https://dmp.taobao.com/export','https://dmp.taobao.com/index_new.html?token=test',
  'https://dmp.taobao.com/#/download','https://dmp.taobao.com/#!/account/123'])assert.equal(navigationUrl(reportEntries.dmp,path),'');
})

test('the evidence chain cites the row chosen by the supervisor, even when it is not first',async()=>{
 const {run}=simulate(({page,moves})=>moves.length?
  {action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:2}]}:
  {action:'click',ref:page.controls[0].ref});
 const result=await run('读取达摩盘的销量');
 assert.equal(result.status,'succeeded',result.summary);
 recordFindings({},{capability:'browser.investigate',status:'succeeded'},result);
 const [source]=result.artifacts[0].evidenceItems[0].sources;
 assert.match(source.location,/第 3 行/);
 assert.match(source.quote,/销量 882/);
 assert.doesNotMatch(source.quote,/135|private/);
});

// Each action reveals the next simulated viewport, with fresh handles even
// when the same menu remains visible on successive screens.
function dashboards(screens,decide){
 const actions=[],decisions=[],closed=[];
 const api=createAgentReports({
  enabled:site=>!!screens[site],supervised:()=>true,
  openSession:async site=>{
   let handles=new Map(),index=0;
   return {
    async open(){},async blocked(){return false;},async close(){closed.push(site);},
    async localSnapshot({ref,scroll}){
     if(ref||scroll){
      actions.push(scroll||handles.get(ref));
      index++;
     }
     const {menu=[],section=[],tables=[],position=0,down=false}=screens[site][index];
     handles=new Map(menu.map(label=>[randomUUID(),label]));
     return {condition:'ok',url:reportEntries[site],section,tables,
      controls:[...handles].map(([ref,label])=>({ref,label})),
      scroll:{position,up:position>0,down}};
    }
   };
  }
 });
 return {actions,decisions,closed,run:(goal,options={})=>runBrowserAgent({goal},{...api,...options,model:{},
  modelCall:async(_model,messages)=>{
   const context=JSON.parse(messages[1].content);
   decisions.push(context);
   return {message:{content:JSON.stringify(decide(context))}};
  }
 })};
}

const scenarios=[
 {site:'dmp',name:'达摩盘',menu:'市场',board:'热销新品',metric:'销量',value:'156',role:/市场排行/},
 {site:'sycm',name:'生意参谋',menu:'市场洞察',board:'搜索分析',metric:'搜索人数',value:'415',role:/搜索词/},
 {site:'bi',name:'边界 BI',menu:'商品监控',board:'竞店上新',metric:'售价',value:'179',role:/竞店/}
];
const click=(page,label)=>({action:'click',ref:page.controls.find(c=>c.label===label).ref});
const cite=page=>({action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]});
const boardPage=({site,board,metric,value})=>({section:[board],down:true,
 tables:[[['榜单名称',site==='sycm'?'关键词':'商品名称','统计周期',metric],[board,'花洒','近7天',value]]]});

for(const scenario of scenarios){
 const {site,name,role,menu,board,metric,value}=scenario;
 test(name+' autonomously selects a menu, scrolls past similar screens, checks the requested board and cites its row',async()=>{
  const {run,actions,decisions,closed}=dashboards({[site]:[
   {menu:['人群画像',menu]},
   {menu:['市场总览'],section:[menu],down:true},
   {menu:['市场总览'],section:[menu],down:true,position:480},
   {menu:['其他榜单',board],section:[menu],position:960},
   boardPage(scenario)
  ]},({page,moves,feedback})=>{
   if(!moves.length&&!feedback)return {action:'blocked',reason:'页面有多个候选入口，请手动选择正确的店铺或榜单。'};
   if(!moves.length)return click(page,menu);
   if(page.tables.length)return cite(page);
   if(page.scroll.down)return {action:'scroll',value:'down'};
   return click(page,board);
  });
  const result=await run('查'+name+'花洒'+board+'的'+metric,{maxActions:4});
  assert.equal(result.status,'succeeded',result.summary);
  assert.deepEqual(actions,[menu,'down','down',board]);
  assert.deepEqual(closed,[site]);
  assert.match(decisions[0].siteQuestion,role);
  assert.deepEqual(decisions[1].feedback.untried,['人群画像',menu]);
  assert.deepEqual(decisions.map(d=>d.remaining),[4,4,3,2,1,0]);
  assert.deepEqual(decisions.at(-1).history.map(p=>p.position),[0,480,960]);
  assert(decisions.at(-1).moves.every(m=>m.outcome==='observed'));
  const observation=result.artifacts[0].browserObservation;
  assert.equal(observation.siteId,'agent-browser-'+site);
  assert.deepEqual(observation.quotes,[[board,'花洒','近7天',value].join('\t')]);
 });
}

test('an unchanged click is not repeated, and replanning uses only fresh handles',async()=>{
 const same={menu:['市场','货品']};
 const {run,actions,decisions}=dashboards({dmp:[same,same,boardPage(scenarios[0])]},({page,feedback})=>
  page.tables.length?cite(page):click(page,feedback?'货品':'市场'));
 const result=await run('查达摩盘花洒销量');
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['市场','货品']);
 assert.equal(decisions[1].moves[0].outcome,'unchanged');
 assert.deepEqual(decisions[2].feedback.untried,['货品']);
});

test('a navigation gap can advance a screen, but never clicks a guessed control or scrolls past a visible table',async()=>{
 const {run,actions,decisions}=dashboards({sycm:[
  {menu:['市场洞察'],down:true},boardPage(scenarios[1])
 ]},()=>({action:'blocked',reason:'没看到需要的榜单'}));
 const result=await run('查生意参谋花洒搜索人数');
 assert.notEqual(result.status,'succeeded');
 assert.deepEqual(actions,['down']);
 assert.equal(decisions.length,4);
 assert.match(result.summary,/未找到匹配的可见报表/);
});

test('login, permission, account, and write requests always stop on a scrollable menu',async()=>{
 for(const reason of ['入口需要登录','报表权限不足','需要选择账号','多个店铺可选，请选择报表','候选入口需切换店铺','入口需提交修改']){
  const {run,actions,decisions}=dashboards({bi:[{menu:['竞店上新'],down:true}]},()=>({action:'blocked',reason}));
  const result=await run('查边界 BI 花洒上新');
  assert.notEqual(result.status,'succeeded');
  assert.equal(decisions.length,1);
  assert.deepEqual(actions,[]);
  assert(result.summary.includes(reason),result.summary);
 }
});

test('a three-site investigation charges every action and skips redundant decisions on empty screens',async()=>{
 let calls=0;
 const screens=Object.fromEntries(scenarios.map(s=>[s.site,[
  {menu:[s.menu,'人群画像']},{down:true},{menu:[s.board,'其他榜单'],position:600},boardPage(s)
 ]]));
 const {run,actions,closed}=dashboards(screens,({page,siteQuestion,moves})=>{
  const s=scenarios.find(s=>s.role.test(siteQuestion));
  return page.tables.length?cite(page):click(page,moves.length?s.board:s.menu);
 });
 const result=await run('对比达摩盘、生意参谋和边界 BI 的花洒数据',{reserveCall:async()=>++calls<=21});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts.length,3);
 assert.equal(calls,21);
 assert.deepEqual(closed,scenarios.map(s=>s.site));
 assert.deepEqual(actions,scenarios.flatMap(s=>[s.menu,'down',s.board]));
});

test('the supervisor can verify two periods even when several menus separate the data screens',async()=>{
 const period=(date,units)=>({tables:[[['商品名称','统计周期','销量'],['花洒',date,units]]]});
 const {run,actions}=dashboards({dmp:[
  {...period('2026-11-01','80'),menu:['市场']},{menu:['商品排行']},{menu:['销量趋势']},{menu:['本月']},
  period('2026-12-01','95')
 ]},({page,history})=>{
  if(page.controls.length)return click(page,page.controls[0].label);
  const earlier=history.find(h=>h.headers[0]?.includes('统计周期')&&h.text.includes('2026-11-01'));
  return {action:'finish',evidence:[earlier,page].map(({snapshotId})=>({snapshotId,table:1,row:1}))};
 });
 const result=await run('读取达摩盘花洒销量趋势');
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['市场','商品排行','销量趋势','本月']);
 assert.deepEqual(result.artifacts.flatMap(a=>a.browserObservation.quotes),['花洒\t2026-11-01\t80','花洒\t2026-12-01\t95']);
});

test('no correction or automatic scroll can exceed the shared call budget',async()=>{
 for(const menu of [[],['市场']]){
  let remaining=menu.length?2:1;
  const {run,actions,closed}=dashboards({dmp:[{menu,down:true}]},()=>({action:'blocked',reason:'多个候选入口'}));
  const result=await run('读取达摩盘花洒数据',{reserveCall:async()=>remaining-->0});
  assert.match(result.summary,/预算已用完/);
  assert.deepEqual(actions,[]);
  assert.deepEqual(closed,['dmp']);
 }
});

test('an upward search continues across an empty viewport without snapping back down',async()=>{
 const {run,actions}=dashboards({bi:[
  {menu:['市场概览'],position:900},{position:450,down:true},{menu:['竞店上新'],down:true},boardPage(scenarios[2])
 ]},({page})=>{
  if(page.tables.length)return cite(page);
  return page.scroll.up?{action:'scroll',value:'up'}:click(page,'竞店上新');
 });
 const result=await run('查边界 BI 花洒上新');
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['up','up','竞店上新']);
});
