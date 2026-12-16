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
function dashboards(screens,decide,{monitored=false}={}){
 const actions=[],decisions=[],closed=[];
 const api=createAgentReports({
  enabled:site=>!!screens[site],supervised:()=>true,monitored:()=>monitored,
  openSession:async site=>{
   let handles=new Map(),index=0;
   return {
    async open(){},async blocked(){return false;},async handoff(){},async close(){closed.push(site);},
    async localSnapshot({ref,scroll,reobserve}){
     if(reobserve)index++;
     if(ref||scroll){
      actions.push(scroll||handles.get(ref));
      index++;
     }
     const {condition='ok',extensionIssue,url=reportEntries[site],menu=[],section=[],tables=[],position=0,down=false,
      report=false,more=false,truncated=false,scopeHash}=screens[site][index];
     handles=new Map(menu.map(label=>[randomUUID(),label]));
     return {condition,extensionIssue,url,section,tables,scopeHash,
      controls:[...handles].map(([ref,label])=>({ref,label})),
      scroll:{position,up:position>0,down,report,more,truncated}};
    }
   };
  }
 });
 return {api,actions,decisions,closed,run:(goal,options={})=>runBrowserAgent({goal,muyajuProcess:options.muyajuProcess},{...api,...options,model:{},
  modelCall:async(_model,messages)=>{
   const context=JSON.parse(messages[1].content);
   decisions.push(context);
   const decision=decide(context);
   return decision?.message?decision:{message:{content:JSON.stringify(decision)}};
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

const compare='对比达摩盘、生意参谋和边界 BI 的花洒数据';
test('guided sites have separate local action limits, and every decision including a retry is charged',async()=>{
 const screens=Object.fromEntries(scenarios.map(s=>[s.site,[
  ...Array.from({length:11},(_,i)=>({down:true,position:i*500})),
  {menu:[s.board,'其他榜单']},boardPage(s)
 ]]));
 let charged=0;
 const {run,decisions,actions}=dashboards(screens,({page,feedback})=>{
  if(page.tables.length)return cite(page);
  return feedback?click(page,page.controls[0].label):{action:'blocked',reason:'多个榜单'};
 });
 const result=await run(compare,{guidedReports:true,modelAllowance:9,reserveCall:async()=>++charged<=9});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts.length,3);
 assert.equal(actions.length,36);
 assert.equal(charged,9);
 assert.deepEqual(decisions.map(d=>d.modelRemaining),[2,1,0,2,1,0,2,1,0]);
});

test('three ineffective clicks separated by a scroll leave a gap, not a blocker for later sites',async()=>{
 const same={menu:['销量明星','商品排行','市场趋势'],down:true};
 const scrolled={...same,position:550};
 const {run,actions,closed}=dashboards({
  dmp:[same,same,scrolled,scrolled,scrolled],
  sycm:[boardPage(scenarios[1])],bi:[boardPage(scenarios[2])]
 },({page,moves})=>{
  if(page.tables.length)return cite(page);
  if(moves.length===1)return {action:'scroll',value:'down'};
  return click(page,page.controls[[0,null,1,2][moves.length]].label);
 });
 const result=await run(compare,{guidedReports:true,modelAllowance:18});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['销量明星','down','商品排行','市场趋势']);
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.match(result.reportGaps[0],/达摩盘.*连续三次/);
 assert.deepEqual(result.artifacts.map(a=>a.browserObservation.siteId),['agent-browser-sycm','agent-browser-bi']);
});

test('a difficult site cannot exhaust the allowance reserved for subsequent evidence',async()=>{
 const {run,decisions,closed}=dashboards({
  dmp:[{menu:['市场']},{menu:['市场排行']},{menu:['销量明星']}],
  sycm:[{menu:['市场洞察']},boardPage(scenarios[1])],
  bi:[{menu:['竞店上新']},boardPage(scenarios[2])]
 },({page})=>page.tables.length?cite(page):click(page,page.controls[0].label));
 let charges=0;
 const result=await run(compare,{guidedReports:true,modelAllowance:6,reserveCall:async()=>++charges<=6});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.deepEqual(decisions.map(d=>d.modelRemaining),[1,0,1,0,1,0]);
 assert.equal(charges,6);
 assert.match(result.reportGaps[0],/达摩盘.*模型判断/);
 assert.equal(result.artifacts.length,2);
});

test('unused allowance passes to later sites, and an empty final dashboard cannot erase earlier evidence',async()=>{
 const {run,decisions}=dashboards({
  dmp:[boardPage(scenarios[0])],
  sycm:[{menu:['市场洞察']},{menu:['搜索分析']},boardPage(scenarios[1])],
  bi:[{}]
 },({page})=>page.tables.length?cite(page):click(page,page.controls[0].label));
 const result=await run(compare,{guidedReports:true,modelAllowance:6});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(decisions.map(d=>d.modelRemaining),[1,2,1,0]);
 assert.equal(result.artifacts.length,2);
 assert.match(result.reportGaps[0],/边界 BI.*未读到/);
});

test('an action cap or missing data across all sites reports the gaps and produces no evidence',async()=>{
 const {run,actions,closed}=dashboards({
  dmp:Array.from({length:13},(_,i)=>({position:i*300,down:true})),
  sycm:[{}],bi:[{}]
 },()=>assert.fail('no decisions expected'));
 const result=await run(compare,{guidedReports:true,modelAllowance:9,maxActions:24});
 assert.equal(result.status,'needs_input');
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.equal(actions.length,12);
 assert.equal(result.reportGaps.length,3);
 assert.match(result.reportGaps[0],/动作上限/);
 assert.deepEqual(result.artifacts,[]);
});

test('authentication and grant failures stop immediately even with optional dashboards',async()=>{
 for(const condition of ['login','ok']){
  const {run,closed}=dashboards({
   dmp:[boardPage(scenarios[0])],sycm:[{menu:['搜索分析'],condition}],bi:[boardPage(scenarios[2])]
  },({page})=>page.tables.length?cite(page):{action:'blocked',reason:'未找到匹配的可见报表，权限不足'});
  const result=await run(compare,{guidedReports:true,allowReportGaps:true,modelAllowance:9});
  assert.equal(result.status,'needs_input');
  assert.match(result.summary,/登录|权限/);
  assert.deepEqual(closed,['dmp','sycm']);
  assert.deepEqual(result.reportGaps,[]);
  assert.equal(result.artifacts.length,1);
  assert.equal(result.artifacts[0].partial,true);
 }
});

test('an explicit shared budget still charges local actions and stops when denied',async()=>{
 const {run,actions,closed}=dashboards({
  dmp:[{menu:['市场排行']},boardPage(scenarios[0])],
  sycm:[boardPage(scenarios[1])],bi:[boardPage(scenarios[2])]
 },({page})=>page.tables.length?cite(page):click(page,'市场排行'));
 let calls=0;
 const result=await run(compare,{guidedReports:false,modelAllowance:12,reserveCall:async()=>++calls<=2});
 assert.equal(result.status,'needs_input');
 assert.match(result.summary,/预算已用完/);
 assert.deepEqual(actions,[]);
 assert.deepEqual(closed,['dmp']);
 assert.equal(calls,3);
});

test('zero-row completion cannot become evidence and an explicit smaller local limit is respected',async()=>{
 const {run,actions}=dashboards({
  dmp:[{menu:['市场排行']}],
  sycm:[{menu:['市场洞察']},{menu:['搜索分析']}],
  bi:[boardPage(scenarios[2])]
 },({page})=>page.controls[0]?.label==='市场洞察'?click(page,'市场洞察'):cite(page));
 const result=await run(compare,{guidedReports:true,modelAllowance:9,maxActions:1});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['市场洞察']);
 assert.equal(result.reportGaps.length,2);
 assert.equal(result.artifacts.length,1);
 assert.equal(result.artifacts[0].browserObservation.siteId,'agent-browser-bi');
});

test('legacy help links are excluded and a lost supervised grant cannot downgrade to a fixed read',async()=>{
 const {api,run,actions,decisions,closed}=dashboards({
  dmp:[{menu:['市场排行']},boardPage(scenarios[0])],sycm:[boardPage(scenarios[1])],bi:[boardPage(scenarios[2])]
 },({page})=>page.tables.length?cite(page):click(page,page.controls[0].label));
 const reportSites=['dmp','sycm'].map(site=>api.sites().find(s=>s.id==='agent-browser-'+site)).map(({id,revision,executorRevision,executorId,name})=>
  ({id,revision,executorRevision,executorId,name}));
 const result=await run(compare,{
  guidedReports:true,modelAllowance:8,reportSites,
  sites:()=>api.sites().map(s=>s.id.endsWith('-sycm')?{...s,supervised:false}:s),
  invoke:async(...args)=>{
   const response=await api.invoke(...args);
   response.structuredContent.controls?.unshift({ref:randomUUID(),label:'品牌与单品榜单差异',actions:['click']});
   return response;
  }
 });
 assert.equal(result.status,'needs_input');
 assert.match(result.summary,/授权/);
 assert.deepEqual(actions,['市场排行']);
 assert.deepEqual(decisions[0].page.controls.map(c=>c.label),['市场排行']);
 assert.deepEqual(closed,['dmp']);
 assert.equal(result.artifacts[0].partial,true);
});

const watched={guidedReports:true,watchReportProgress:true};
const watchedDashboards=(screens,decide)=>dashboards(screens,decide,{monitored:true});
const lastPage=s=>({...boardPage(s),report:true,down:false});
const reportScreen=(s,i)=>({
 section:[s.board],report:true,scopeHash:'a'.repeat(64),
 tables:[[[s.site==='sycm'?'搜索词':'商品名称',s.metric],['花洒 '+i,String(i+10)]]]
});

test('the supervised loop reads 121 overlapping batches from 120 scrolls per site and verifies the final row',async()=>{
 const screens=Object.fromEntries(scenarios.map(s=>[s.site,Array.from({length:121},(_,i)=>{
  const frame=reportScreen(s,i);
  frame.tables[0].push(reportScreen(s,i+1).tables[0][1]);
  // A virtual table can expose new rows without moving its physical scrollbar.
  return {...frame,position:i?480:0,down:i<120};
 })]));
 const {run,actions,decisions,closed}=watchedDashboards(screens,({page})=>({
  action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:2}]
 }));
 let charges=0;
 const result=await run(compare,{...watched,reserveCall:async()=>++charges<=3});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(result.reportGaps,[]);
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.equal(actions.length,360);
 assert(actions.every(a=>a==='down'));
 assert.equal(charges,3);
 assert.equal(result.artifacts.length,3);
 for(const [i,artifact] of result.artifacts.entries()){
  const {page}=decisions[i];
  assert.equal(page.scopeHash,undefined);
  assert.equal(page.monitor.atEnd,true);
  assert.equal(page.monitor.rows,122);
  assert.equal(page.monitor.scrolls,120);
  const observation=artifact.browserObservation;
  assert.equal(observation.tables[0].length,123);
  assert.equal(observation.batches.length,121);
  assert.deepEqual(observation.batches.at(-1).rows,[121,122]);
  const actual=result.trace.findLast(e=>e.phase==='browser_observation'&&e.siteName===scenarios[i].name);
  assert.equal(page.snapshotId,['D121','S121','B121'][i]);
  assert.notEqual(actual.snapshotId,page.snapshotId);
  assert.equal(observation.citations[0].snapshotId,actual.snapshotId);
  assert.equal(observation.citations[0].row,122);
  assert.equal(observation.citations[0].sourceRow,2);
  assert.deepEqual(observation.quotes,['花洒 121\t131']);
  assert.equal(observation.sync.complete,true);
 }
});

test('new verified rows on each next page keep the supervisor running past 500 model decisions',async()=>{
 const pages=Array.from({length:502},(_,i)=>({...reportScreen(scenarios[1],i),
  menu:i<501?['下一页']:[],more:i<501}));
 const {run,actions,decisions}=watchedDashboards({sycm:pages},({page})=>
  page.monitor.atEnd?cite(page):click(page,'下一页'));
 let charges=0;
 const result=await run('查看生意参谋花洒搜索需求',{...watched,reserveCall:async()=>{charges++;return true;}});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(charges,502);
 assert.equal(actions.length,501);
 assert(actions.every(a=>a==='下一页'));
 assert.equal(decisions[500].page.monitor.atEnd,false);
 assert.equal(decisions.at(-1).page.monitor.atEnd,true);
 assert.equal(decisions.at(-1).page.monitor.clicks,501);
 assert.equal(decisions.at(-1).page.monitor.rows,502);
 const observation=result.artifacts[0].browserObservation;
 assert.equal(observation.tables[0].length,503);
 assert.equal(observation.batches.length,502);
 assert.deepEqual(observation.quotes,['花洒 501\t511']);
});

test('stalled scrolling triggers final verification, marks a partial source and still reads later sites',async()=>{
 const {run,actions,decisions}=watchedDashboards({
  dmp:Array.from({length:7},(_,i)=>({...reportScreen(scenarios[0],0),menu:['查看商品 '+i],position:i*450,down:true})),
  sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]
 },({page})=>cite(page));
 const result=await run(compare,watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(actions.length,6);
 assert.equal(decisions.length,3);
 assert.equal(decisions[0].remaining,0);
 assert.match(decisions[0].feedback.message,/核对/);
 assert.equal(decisions[0].page.monitor.atEnd,false);
 assert.match(decisions[0].page.monitor.stop,/滚动/);
 assert.equal(result.artifacts.length,3);
 assert.equal(result.artifacts[0].browserObservation.tables[0].length,2);
 assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
 assert.match(result.reportGaps[0],/达摩盘.*滚动/);
});

test('empty scroll loops yield no evidence, and truncation or a remaining page prevents completion',async()=>{
 const {run,actions,decisions}=watchedDashboards({
  dmp:Array.from({length:7},(_,i)=>({position:i*300,report:true,down:true})),
  sycm:[{...reportScreen(scenarios[1],0),truncated:true}],
  bi:[{...reportScreen(scenarios[2],0),more:true}]
 },({page})=>cite(page));
 const result=await run(compare,watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(actions.length,6);
 assert.equal(decisions.length,2);
 assert.equal(result.artifacts.length,2);
 assert(result.artifacts.every(a=>a.browserObservation.sync.complete===false));
 assert.match(result.reportGaps[0],/达摩盘.*滚动/);
 assert.match(result.reportGaps[1],/生意参谋.*截断/);
 assert.match(result.reportGaps[2],/边界 BI.*更多/);
});

test('returning to the same two screens with slight position drift stops the bounce but permits a different entry',async()=>{
 for(const alternative of [false,true]){
  const top={menu:['市场排行','销量明星'],position:8,down:true};
  const {run,actions}=watchedDashboards({
   dmp:[top,{menu:['市场概览'],position:650},{...top,position:10},lastPage(scenarios[0])],
   sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]
  },({page,feedback,moves})=>{
   if(page.tables.length)return cite(page);
   if(feedback&&alternative)return click(page,'市场排行');
   return {action:'scroll',value:moves.length===1?'up':'down'};
  });
  const result=await run(compare,watched);
  assert.equal(result.status,'succeeded',result.summary);
  assert.deepEqual(actions,alternative?['down','up','市场排行']:['down','up']);
  assert.equal(result.artifacts.length,alternative?3:2);
 }
});

test('a regenerated handle and small scroll change cannot cause a loop of identical empty menu clicks',async()=>{
 const {run,actions}=watchedDashboards({dmp:[
  {menu:['市场','市场排行'],position:50},{menu:['市场排行','市场'],position:53},lastPage(scenarios[0])
 ]},({page,feedback})=>page.tables.length?cite(page):click(page,feedback?'市场排行':'市场'));
 const result=await run('查达摩盘花洒销量',watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['市场','市场排行']);
});

test('revoking the grant or monitoring capability during a long scroll stops before further reads',async()=>{
 for(const flag of ['supervised','monitored']){
  const {api,run,actions,decisions,closed}=watchedDashboards({
   dmp:Array.from({length:14},(_,i)=>({...reportScreen(scenarios[0],i),position:i*450,down:true})),
   sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]
  },({page})=>cite(page));
  const result=await run(compare,{...watched,sites:()=>api.sites().map(s=>({...s,[flag]:actions.length<13}))});
  assert.equal(result.status,'needs_input');
  assert.match(result.summary,/配置已变化|授权已变化/);
  assert.deepEqual(closed,['dmp']);
  assert.equal(actions.length,13);
  assert.equal(decisions.length,0);
  assert.deepEqual(result.artifacts,[]);
 }
});

test('SYCM keyword ranking and DMP product ranking retain separate observed metrics and dates',async()=>{
 const {run,actions,decisions}=watchedDashboards({
  dmp:[{menu:['搜索热门','市场排行']},{section:['市场排行'],report:true,
   tables:[[['商品名称','统计日期','排名','销量'],['手持花洒','2025-06-13','3','125']]]}],
  sycm:[{menu:['市场排行','搜索排行']},{section:['搜索排行'],report:true,
   url:'https://sycm.taobao.com/mc/free/search_rank?dateRange=2025-06-13%7C2025-06-13&dateType=day&parentCateId=4186&cateId=58903412',
   tables:[[['搜索词','统计日期','排名','搜索人数'],['花洒增压','2025-06-13','2','935']]]}]
 },({page,siteQuestion})=>page.tables.length?cite(page):click(page,siteQuestion.includes('搜索排行')?'搜索排行':'市场排行'));
 const result=await run('从生意参谋搜索排行查花洒搜索需求，和达摩盘市场排行交叉核对',watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['市场排行','搜索排行']);
 assert.deepEqual(result.artifacts.map(a=>a.browserObservation.quotes[0]),['手持花洒\t2025-06-13\t3\t125','花洒增压\t2025-06-13\t2\t935']);
 assert.equal(result.artifacts[1].evidence,'https://sycm.taobao.com/mc/free/search_rank');
 assert(!JSON.stringify(decisions).includes('cateId='));
});

test('monitoring requires an explicitly capable plugin before opening any site',async()=>{
 const {run,actions,closed}=dashboards({dmp:[lastPage(scenarios[0])]},({page})=>cite(page));
 const result=await run('读取达摩盘花洒销量',watched);
 assert.equal(result.status,'needs_input');
 assert.match(result.summary,/插件版本|授权已变化/);
 assert.deepEqual(actions,[]);
 assert.deepEqual(closed,[]);
});

test('the monitor continues a cited single table when a unique next page is still visible',async()=>{
 const {run,actions}=watchedDashboards({sycm:[
  {...reportScreen(scenarios[1],0),menu:['下一页'],more:true},reportScreen(scenarios[1],1)
 ]},({page})=>cite(page));
 const result=await run('查看生意参谋花洒搜索需求',watched);
 assert.deepEqual(actions,['下一页']);
 assert.deepEqual(result.reportGaps,[]);
 assert.equal(result.artifacts[0].browserObservation.tables[0].length,3);
});

test('an empty five-day investigation records each site and never infers a grant from a model disclaimer',async()=>{
 const {run,closed}=watchedDashboards(Object.fromEntries(scenarios.map(s=>[s.site,[{menu:[s.menu]}]])),
  ({siteQuestion})=>siteQuestion.includes('搜索词')?
   {action:'blocked',reason:'搜索排行的搜索词均为空，无法核实相关数据行。达摩盘及边界BI不在本次授权访问范围内。'}:
   {action:'no_data'});
 const result=await run(compare+'，近5天逐日入库',{...watched,reportNow:Date.parse('2026-12-15T08:00Z')});
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.equal(result.status,'needs_input');
 assert.deepEqual(result.artifacts,[]);
 assert.deepEqual(result.trace.filter(t=>t.phase==='report_coverage').map(t=>[t.siteName,t.days,t.missingDays]),
  scenarios.map(s=>[s.name,[],['2026-12-14','2026-12-13','2026-12-12','2026-12-11','2026-12-10']]));
 assert.equal(result.reportGaps.length,3);
 assert.doesNotMatch(result.summary,/不在本次授权/);
});

test('a real current-site permission problem still stops even alongside a cross-site disclaimer',async()=>{
 const {run,closed}=watchedDashboards(Object.fromEntries(scenarios.map(s=>[s.site,[{menu:[s.menu]}]])),
  ({siteQuestion})=>siteQuestion.includes('搜索词')?
   {action:'blocked',reason:'未找到搜索排行，生意参谋权限不足。达摩盘及边界BI不在本次授权访问范围内。'}:
   {action:'no_data'});
 const result=await run(compare+'，近5天逐日入库',watched);
 assert.deepEqual(closed,['dmp','sycm']);
 assert.equal(result.status,'needs_input');
 assert.match(result.summary,/权限不足/);
 assert.equal(result.reportGaps.length,1);
});

test('the fourth distinct dashboard choice can reach data after three unchanged views',async()=>{
 const menu=['销量明星','2026-12-13','市场榜单NEW','热销新品'];
 const {run,actions}=watchedDashboards({dmp:[...menu.map(()=>({menu})),lastPage(scenarios[0])]},
  ({page,moves})=>page.tables.length?cite(page):click(page,menu[moves.length]));
 const result=await run('查达摩盘花洒市场排行',watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,menu);
 assert.equal(result.artifacts.length,1);
});

test('after entering DMP and expanding 市场 a stale model reference is corrected without replaying either click',async()=>{
 let previous;
 const {run,actions,closed,decisions}=watchedDashboards({
  dmp:[{menu:['进入后台']},{menu:['市场','货品']},{menu:['销量明星','市场榜单NEW']},lastPage(scenarios[0])],
  sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]
 },({page,moves,feedback})=>{
  if(page.tables.length)return cite(page);
  if(!moves.length)return click(page,'进入后台');
  if(moves.length===1){previous=page.controls[0].ref;return click(page,'市场');}
  if(!feedback)return {action:'click',ref:previous};
  assert.deepEqual(feedback.untried,['销量明星','市场榜单NEW']);
  return click(page,'市场榜单NEW');
 });
 const result=await run(compare,watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['进入后台','市场','市场榜单NEW']);
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.equal(result.artifacts.length,3);
 assert.deepEqual(result.reportGaps,[]);
 assert.equal(decisions[2].page.snapshotId,decisions[3].page.snapshotId);
 assert.equal(result.trace.filter(t=>t.phase==='browser_recovery').length,1);
});

test('bad model replies cannot issue a browser operation or disclose handles, and corrections work on every site',async()=>{
 const invalid=[
  ()=>({message:{content:'{"action":"click"'}}),
  page=>({message:{content:JSON.stringify(click(page,page.controls[0].label)),tool_calls:[{name:'write'}]}}),
  page=>({...click(page,page.controls[0].label),url:'https://invalid.test'}),
  page=>({...click(page,page.controls[0].label),label:'另一张表'}),
  page=>({...click(page,page.controls[0].label),snapshotId:'D20'}),
  page=>({action:'fill',ref:page.controls[0].ref,value:'不可填写'}),
  ()=>({action:'scroll',value:'down'}),
  ()=>({action:'click',ref:randomUUID()}),
  ()=>({action:'click',ref:1}),
  ()=>null
 ];
 for(const bad of invalid){
  const {run,actions,decisions}=watchedDashboards(Object.fromEntries(scenarios.map(s=>
   [s.site,[{menu:[s.menu]},lastPage(s)]])),({page,feedback})=>{
    if(page.tables.length)return cite(page);
    return feedback?click(page,page.controls[0].label):bad(page);
   });
  let calls=0;
  const result=await run(compare,{...watched,reserveCall:async()=>++calls<=9});
  assert.equal(result.status,'succeeded',result.summary);
  assert.equal(calls,9);
  assert.equal(result.artifacts.length,3);
  assert.equal(result.trace.filter(t=>t.phase==='browser_recovery').length,3);
  assert.deepEqual(actions,scenarios.map(s=>s.menu));
  assert.doesNotMatch(JSON.stringify(decisions),/[a-f0-9]{8}-[a-f0-9]{4}-|不可填写|invalid\.test/);
  assert.deepEqual(decisions.filter(d=>d.feedback).map(d=>d.page.controls[0].ref),['D1-1','S1-1','B1-1']);
 }
});

test('a second invalid decision records a site gap and does not lose later verified sources',async()=>{
 const {run,actions,decisions,closed}=watchedDashboards({dmp:[{menu:['市场']}],
  sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]},
  ({page})=>page.tables.length?cite(page):{action:'click',ref:'S1-1'});
 const result=await run(compare,watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,[]);
 assert.equal(decisions.length,4);
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.equal(result.reportGaps.length,1);
 assert.match(result.reportGaps[0],/达摩盘.*未执行点击/);
 assert.deepEqual(result.artifacts.map(a=>a.browserObservation.siteName),['生意参谋','边界 BI']);
});

test('invalid citations recheck real rows, never mix reports or advance a page before verification',async()=>{
 const {run,actions,decisions}=watchedDashboards(Object.fromEntries(scenarios.map(s=>[s.site,[lastPage(s)]])),
  ({page,feedback})=>{
   if(feedback)return cite(page);
   const reply=cite(page);
   reply.evidence.push({snapshotId:page.snapshotId.startsWith('S')?'D1':page.snapshotId,
    table:1,row:page.snapshotId.startsWith('D')?2:1,quote:page.snapshotId.startsWith('B')?'虚构值':undefined});
   return reply;
  });
 const result=await run(compare,watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(decisions.length,6);
 assert.deepEqual(actions,[]);
 assert.equal(result.trace.filter(t=>t.issue==='evidence').length,3);
 for(const [i,file] of result.artifacts.entries()){
  assert.deepEqual(file.browserObservation.quotes,[lastPage(scenarios[i]).tables[0][1].join('\t')]);
 }
 const unsafe=watchedDashboards({dmp:[{...lastPage(scenarios[0]),menu:['下一页'],more:true}]},
  ({page})=>({action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:8}]}));
 const blocked=await unsafe.run('查达摩盘市场排行',watched);
 assert.equal(blocked.status,'needs_input');
 assert.deepEqual(blocked.artifacts,[]);
 assert.deepEqual(unsafe.actions,[]);
 assert.equal(unsafe.decisions.length,2);
});

test('all three unresolved sites have individual zero-day coverage with no invented evidence',async()=>{
 const {run,actions,decisions,closed}=watchedDashboards(Object.fromEntries(scenarios.map(s=>[s.site,[{menu:[s.menu]}]])),
  ()=>({action:'click',ref:'x'}));
 const result=await run(compare+'，最近5天逐日入库',watched);
 assert.equal(result.status,'needs_input');
 assert.deepEqual(actions,[]);
 assert.deepEqual(closed,['dmp','sycm','bi']);
 assert.equal(decisions.length,6);
 assert.equal(result.reportGaps.length,3);
 assert.deepEqual(result.trace.filter(t=>t.phase==='report_coverage').map(t=>[t.days.length,t.missingDays.length]),[[0,5],[0,5],[0,5]]);
 assert.deepEqual(result.artifacts,[]);
});

test('no corrective call bypasses a denied model budget, a revocation or an actual login challenge',async()=>{
 for(const stop of ['limit','revoked','login']){
  const {api,run,actions,decisions,closed}=watchedDashboards({dmp:[{menu:['市场']}],sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]},
   ({feedback})=>feedback?{action:'blocked',reason:'需要登录才能读取榜单'}:{action:'click',ref:'stale'});
  const result=await run(compare,{...watched,reserveCall:async()=>stop!=='limit'||!decisions.length,
   sites:()=>api.sites().map(s=>({...s,monitored:stop!=='revoked'||!decisions.length}))});
  assert.equal(result.status,'needs_input');
  assert.match(result.summary,stop==='limit'?/预算/:stop==='revoked'?/已变化/:/登录/);
  assert.equal(decisions.length,stop==='login'?2:1);
  assert.deepEqual(actions,[]);
  assert.deepEqual(closed,['dmp']);
  assert.deepEqual(result.reportGaps,[]);
 }
});

const changedPage=extensionIssue=>({condition:'handoff',extensionIssue});
test('a remounted menu is reobserved once, without replay or saving an uncertain navigation route',async()=>{
 const {run,actions,decisions}=watchedDashboards({dmp:[{menu:['市场']},changedPage('changed'),
  {menu:['市场榜单NEW']},reportScreen(scenarios[0],1)]},
  ({page})=>page.tables.length?cite(page):click(page,page.controls[0].label));
 const saves=[];
 const result=await run('查达摩盘市场排行',{...watched,reportStore:{save:(_key,value)=>saves.push(value)}});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['市场','市场榜单NEW']);
 assert.equal(decisions[1].moves[0].outcome,'reobserved');
 assert.deepEqual(saves.map(s=>s.route),[[]]);
 assert.deepEqual(result.trace.filter(t=>t.phase==='browser_recovery').map(t=>t.issue),['changed']);
});

test('a disrupted scroll cannot join the earlier rows, certify completion or save complete daily coverage',async()=>{
 const first={...reportScreen(scenarios[0],1),down:true},last={...reportScreen(scenarios[0],4),position:240};
 const {run,actions}=watchedDashboards({dmp:[first,changedPage('loading'),last]},({page})=>cite(page));
 const result=await run('查达摩盘花洒市场排行',watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['down']);
 assert.equal(result.artifacts.length,1);
 assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
 assert.deepEqual(result.artifacts[0].browserObservation.tables,last.tables);
 assert.match(result.reportGaps[0],/未核实前后数据是否连续/);
});

test('a persistently loading page leaves a gap, but actual access challenges during re-observation stop the task',async()=>{
 for(const condition of ['loading','changed','accountChoice','region','permission','unapproved','multipleTabs','login']){
  const {run,decisions,actions,closed}=watchedDashboards({
   dmp:[changedPage('loading'),changedPage(condition)],sycm:[lastPage(scenarios[1])],bi:[lastPage(scenarios[2])]
  },({page})=>cite(page));
  const result=await run(compare,watched);
  const gap=['loading','changed'].includes(condition);
  assert.equal(result.status,gap?'succeeded':'needs_input',condition);
  assert.equal(result.reportGaps.length,gap?1:0);
  assert.deepEqual(actions,[]);
  assert.equal(decisions.length,gap?2:0);
  assert.deepEqual(closed,gap?['dmp','sycm','bi']:['dmp']);
 }
});

test('an early no_data at a menu is reconsidered once using the actual available choices',async()=>{
 const {run,decisions,actions}=watchedDashboards({dmp:[{menu:['市场']},lastPage(scenarios[0])],
  sycm:[{menu:['市场洞察']}],bi:[lastPage(scenarios[2])]},
  ({page,feedback})=>page.tables.length?cite(page):feedback?.untried.includes('市场')?click(page,'市场'):{action:'no_data'});
 const result=await run(compare,watched);
 assert.equal(result.status,'succeeded');
 assert.deepEqual(actions,['市场']);
 assert.equal(decisions.length,6);
 assert.equal(result.reportGaps.length,1);
 assert.match(result.reportGaps[0],/^生意参谋/);
 assert.equal(result.trace.filter(t=>t.phase==='browser_recovery'&&t.issue==='untried').length,2);
});

test('a pause during a re-observation notification prevents even the fresh read',async()=>{
 let allowed=true;
 const {run,api,closed,decisions}=watchedDashboards({sycm:[changedPage('loading'),lastPage(scenarios[1])]},({page})=>cite(page));
 const result=await run('核对生意参谋花洒市场报表',{...watched,
  sites:()=>api.sites().map(s=>({...s,monitored:allowed})),
  record:async e=>{if(e.phase==='browser_recovery')allowed=false;}});
 assert.equal(allowed,false);
 assert.equal(result.status,'needs_input');
 assert.deepEqual(closed,['sycm']);
 assert.equal(decisions.length,0);
 assert.deepEqual(result.artifacts,[]);
});

test('a capable extension cannot opt a capped task into additional observation requests',async()=>{
 const {run,decisions,closed}=watchedDashboards({sycm:[changedPage('loading'),lastPage(scenarios[1])]},({page})=>cite(page));
 const result=await run('核对生意参谋花洒市场报表',{guidedReports:true,modelAllowance:4});
 assert.equal(result.status,'needs_input');
 assert.deepEqual(closed,['sycm']);
 assert.equal(decisions.length,0);
 assert.deepEqual(result.artifacts,[]);
 assert(!result.trace.some(e=>e.phase==='browser_recovery'));
});

const pairs=page=>({action:'finish',evidence:[1,2].map(row=>({snapshotId:page.snapshotId,table:1,row}))});
const studyPage=(head,...rows)=>({tables:[[head,...rows]],report:true,down:true,more:true,menu:['下一页'],scopeHash:'a'.repeat(64)});
const studyDays=['2026-12-14','2026-12-13'];
const studyMetric=['商品名称','统计日期','上架天数','销量'];
const comparison=studyPage(studyMetric,['恒温花洒',studyDays[0],'10','60'],['增压花洒',studyDays[0],'12','75']);
test('candidate evidence returns the choice to the supervisor before scrolling or pagination and never certifies the unseen rows',async()=>{
 const context=watchedDashboards({dmp:[comparison]},({page})=>pairs(page));
 const result=await context.run('调研达摩盘有哪些花洒新品值得跟进，推荐1款',watched);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(context.actions,[]);
 assert.equal(context.decisions[0].research.ready,true);
 assert.equal(context.decisions[0].research.mode,'study');
 assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
 assert.match(result.reportGaps.join(''),/未核实整表/);
 const end=result.trace.filter(t=>t.phase==='report_research').at(-1).progress;
 assert.deepEqual([end.status,end.rows,end.subjects],['sample',2,2]);
 assert.match(end.criterion,/含 1 个对照/);
 assert.doesNotMatch(JSON.stringify(end),/恒温|增压/);
});
test('on three sites enough data must match the question, and a recent study need not initialize five complete days',async()=>{
 const day=studyDays[0];
 const screens={dmp:[comparison],sycm:[studyPage(['搜索词','统计日期','搜索人数'],['恒温花洒',day,'65'],['手持花洒',day,'12'])],
  bi:[studyPage(['店铺名称','商品名称','上新日期','价格'],['甲店','恒温花洒',day,'120'],['乙店','增压花洒',studyDays[1],'135'])]};
 const {run,actions,decisions}=watchedDashboards(screens,({page})=>pairs(page));
 const result=await run('调研最近值得推荐的花洒新品，结合达摩盘市场排行、生意参谋搜索需求和边界BI竞店上新交叉分析',{...watched,reportNow:Date.parse('2026-12-15T08:00Z')});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,[]);
 assert.equal(decisions.length,3);
 assert(decisions.every(d=>d.research.ready&&!d.siteQuestion.includes('只补采')));
 assert.equal(result.artifacts.length,3);
 assert.doesNotMatch(result.summary,/尚未核实逐日/);
});
test('an exploratory scan stops adding rows without new decision evidence, whereas a full read goes to the last batch',async()=>{
 const pages=Array.from({length:6},(_,i)=>({...studyPage(['商品名称','销量'],['花洒 '+i,String(i+1)]),menu:[],more:false,position:i,down:i<5}));
 for(const full of [false,true]){
  const {run,actions,decisions}=watchedDashboards({dmp:pages},({page})=>cite(page));
  const result=await run('调研达摩盘花洒新品'+(full?'，全量读取':'看看是否值得跟进'),watched);
  assert.equal(result.status,'succeeded',result.summary);
  assert.equal(actions.length,full?5:2);
  assert.equal(decisions.at(-1).research.exhausted,!full);
  assert.equal(result.artifacts[0].browserObservation.sync.complete,full);
  if(!full)assert.match(result.summary,/连续两批/);
 }
});
test('an explicit five-day ingest keeps scanning even after a comparable sample is available',async()=>{
 const screens={dmp:[comparison,{...comparison,position:1,menu:[],down:false,more:false,tables:[[studyMetric,['新花洒',studyDays[0],'3','44']]]}]};
 const {run,actions,decisions}=watchedDashboards(screens,({page})=>cite(page));
 const result=await run('初始化达摩盘花洒新品近5天逐日数据并推荐1款',{...watched,reportNow:Date.parse('2026-12-15T08:00Z')});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,['down']);
 assert.equal(decisions[0].research.mode,'daily');
 assert.equal(decisions[0].research.ready,false);
 assert.match(result.summary,/尚未核实逐日/);
});

test('the last page can be fully read while its citations still lack a comparison',async()=>{
 const {run}=watchedDashboards({dmp:[{...comparison,down:false,more:false,menu:[]}]},({page})=>cite(page));
 const result=await run('调研达摩盘花洒新品，推荐1款',watched);
 const end=result.trace.filter(t=>t.phase==='report_research').at(-1).progress;
 assert.equal(result.artifacts[0].browserObservation.sync.complete,true);
 assert.equal(end.status,'gap');
 assert.match(end.summary,/引用未覆盖完整对照/);
});

const mission=(site,question,signals,extra={})=>({
 id:'agent-browser-'+site,question,why:'核验能改变建议的证据',signals,enoughWhen:'直接核实委托要求的指标和统计范围',subject:'product',...extra
});
const studyWith=(...sources)=>({...watched,muyajuProcess:{category:'花洒',research:{
 decision:'要不要继续跟进该款',hypothesis:'市场反馈能支撑继续跟进',counterexample:'如果同款退货集中则暂缓',finishWhen:'能判断是否值得跟进并列出未知风险',sources
}}});
const salesQuery=mission('dmp','核对花洒实际成交',['销量']);
const returnQuery=mission('bi','检查同款退货率',['退货率'],{ifNeeded:'销量很高时检查质量风险'});
const demandQuery=mission('sycm','查询购买意向',['加购人数']);
const frame=(header,values,extra={})=>({tables:[[header,...values]],report:true,down:false,...extra});

test('a cited qualitative signal can retire optional work without claiming a whole table or a measured comparison',async()=>{
 for(const [taskFlag,planFlag,required] of [[true,true,false],[true,true,true],[true,false,false],[false,true,false]]){
  const screens={sycm:[frame(['商品名称','支付买家数'],[['恒温花洒','10~50']],{down:true,more:true})],
   bi:[frame(['商品名称','退货率'],[['恒温花洒','8%']])]};
  const {run,closed,actions,decisions}=watchedDashboards(screens,c=>c.phase==='selection_research_review'?
   {state:'enough',reason:'可先验证恒温使用场景，趋势和具体价格仍待查。',refs:[c.evidence[0].ref],next:null}:cite(c.page));
  const options=studyWith(mission('sycm','查找值得验证的功能',['支付买家数','统计日期','价格'],{comparison:'periods'}),
   {...returnQuery,required});
  options.muyajuProcess.qualitative=taskFlag;
  options.muyajuProcess.research.qualitative=planFlag;
  const result=await run('在生意参谋和边界 BI 调研花洒',options);
  assert.equal(result.status,'succeeded',result.summary);
  const directional=taskFlag&&planFlag;
  assert.deepEqual(actions,[]);
  assert.deepEqual(closed,directional&&!required?['sycm']:['sycm','bi']);
  assert.equal(decisions.find(c=>c.phase==='selection_research_review').canFinish,directional);
  if(directional)assert.equal(decisions[0].remaining,0);
  assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
  assert.match(result.artifacts[0].scope,/统计日期/);
  assert.match(result.artifacts[0].scope,/未核实整表|未确认/);
 }
});

test('a goal-specific supervisor can stop on an exact lookup without a universal comparator or site-specific fields',async()=>{
 const request=mission('dmp','核查这款的退货率',['退货率']);
 const screens={dmp:[frame(['商品名称','退货率'],[['恒温花洒','4%']],{down:true,more:true})]};
 const {run,actions,decisions}=watchedDashboards(screens,({page})=>cite(page));
 const result=await run('在达摩盘调研花洒售后风险',studyWith(request));
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(actions,[]);
 assert.equal(decisions[0].siteQuestion,request.question);
 assert.equal(decisions[0].research.mission.enoughWhen,request.enoughWhen);
 assert.deepEqual(decisions[0].research.matched,['退货率']);
 assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
 assert.match(result.artifacts[0].scope,/未核实整表/);
 assert.deepEqual(result.reportGaps,[]);
});

test('the independent evidence check stops endless additions of fresh products, changes source and preserves original evidence',async()=>{
 const screens={dmp:Array.from({length:12},(_,i)=>frame(['商品名称','销量'],[['花洒'+i,String(100+i)]],
   {down:true,more:true,position:600*i,scopeHash:String(i).padStart(64,'0')})),
   bi:[frame(['商品名称','退货率'],[['恒温花洒','4%']])]};
 const request=mission('dmp','核查成交和退款风险',['销量','退货率']);
 const {run,actions,closed,decisions}=watchedDashboards(screens,c=>{
  if(c.phase==='selection_research_review')return {state:'missing',refs:[],reason:'销量无法说明售后风险。',next:returnQuery.id,focus:'补查退货率'};
  if(c.page.scroll.down&&c.remaining!==0)return {action:'scroll',value:'down'};
  return cite(c.page);
 });
 const result=await run('结合达摩盘和边界 BI 调研花洒',studyWith(request,returnQuery));
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(closed,['dmp','bi']);
 assert(actions.length>0&&actions.length<screens.dmp.length-1);
 const exit=decisions.find(c=>c.remaining===0);
 assert(exit.research.exhausted);
 assert.equal(exit.page.monitor.added,1);
 assert.equal(decisions.at(-1).research.mission.focus,'补查退货率');
 assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
 assert.match(result.artifacts[0].scope,/结束抽样/);
 assert.equal(result.artifacts[1].browserObservation.quotes[0],'恒温花洒\t4%');
});

test('the first useful batch and a later counterexample are both considered, even on the same site',async()=>{
 const screens={dmp:[
  frame(['商品名称','销量','退货率'],[['花洒 A','100','']],{down:true}),
  frame(['商品名称','销量','退货率'],[['花洒 B','150','']],{down:true,position:100}),
  frame(['商品名称','销量','退货率'],[['花洒 C','300','32%']],{down:true,position:200})
 ]};
 const request=mission('dmp','查看退货风险',['销量','退货率']);
 const {run,decisions}=watchedDashboards(screens,c=>c.research.matched.includes('退货率')?cite(c.page):{action:'scroll',value:'down'});
 const result=await run('达摩盘调研花洒退货率',studyWith(request));
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(decisions.length,3);
 assert(decisions[1].research.testing);
 assert(!decisions[2].research.exhausted&&!decisions[2].research.testing);
 assert.match(result.artifacts[0].browserObservation.quotes[0],/32%/);
});

test('post-source review may change which evidence to check next, then stop, but cannot drop a user obligation',async()=>{
 for(const required of [false,true]){
  const screens={dmp:[frame(['商品名称','销量'],[['恒温花洒','101']])],
   sycm:[frame(['商品名称','加购人数'],[['恒温花洒','7']])],
   bi:[frame(['商品名称','退货率'],[['恒温花洒','8%']])]};
  const {run,closed,decisions}=watchedDashboards(screens,c=>{
   if(c.phase!=='selection_research_review')return cite(c.page);
   const refs=c.evidence.map(r=>r.ref);
   return c.latest.source===salesQuery.id?
    {state:'conflict',reason:'需排查高销量伴随的质量风险',refs,next:returnQuery.id,focus:'核对相同规格的售后风险'}:
    {state:'enough',reason:'已能判断是否优先排查退货。',refs,next:null};
  });
  const result=await run('从达摩盘、生意参谋和边界 BI 调研花洒',
   studyWith(salesQuery,{...demandQuery,required},returnQuery));
  assert.equal(result.status,'succeeded',result.summary);
  assert.deepEqual(closed,required?['dmp','bi','sycm']:['dmp','bi']);
  const checkpoint=decisions.find(c=>c.phase==='selection_research_review');
  assert.deepEqual(checkpoint.evidence[0].fields,[['商品名称','恒温花洒'],['销量','101']]);
  assert.deepEqual(result.researchReviews.at(-1).skipped,required?[]:[demandQuery.id]);
  assert.equal(result.trace.some(e=>e.progress?.status==='skipped'),!required);
  assert.equal(result.reportGaps.length,0);
 }
});

test('a supervisor that keeps requesting fresh rows after the evidence check cannot scroll forever or prevent another source',async()=>{
 const screens={dmp:Array.from({length:16},(_,i)=>frame(['商品名称','销量'],[['花洒'+i,String(50+i)]],
  {down:true,more:true,position:500*i})),bi:[frame(['商品名称','退货率'],[['恒温花洒','3%']])]};
 const {run,actions,decisions,closed}=watchedDashboards(screens,c=>{
  if(c.phase==='selection_research_review')return {state:'missing',reason:'成交记录未核实，另查退货风险',refs:[],next:returnQuery.id,focus:'退货风险'};
  return c.page.scroll.down?{action:'scroll',value:'down'}:cite(c.page);
 });
 const result=await run('调研达摩盘和边界 BI 的成交与退货风险',studyWith(salesQuery,returnQuery));
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(closed,['dmp','bi']);
 assert(decisions.some(c=>c.remaining===0));
 assert.deepEqual(actions,['down','down']);
 assert.equal(result.artifacts.length,1);
 assert.match(result.reportGaps.join(''),/停止扩读|核对结束|未能核实|无法确认/);
 assert.equal(result.artifacts[0].browserObservation.siteId,returnQuery.id);
});

test('a reviewer pointing only to one side of a price comparison cannot cancel the next planned source',async()=>{
 const screens={dmp:[frame(['商品名称','价格'],[['花洒甲','129'],['花洒乙','179']])],
  bi:[frame(['商品名称','退货率'],[['花洒甲','4%']])]};
 const {run,closed,decisions}=watchedDashboards(screens,c=>{
  if(c.phase==='selection_research_review'){
   return {state:'enough',refs:[c.evidence[0].ref],reason:'从一条记录判断价格差异',next:null};
  }
  return {action:'finish',evidence:c.page.tables[0].slice(1).map((_,i)=>({snapshotId:c.page.snapshotId,table:1,row:i+1}))};
 });
 const result=await run('用达摩盘和边界 BI 比较花洒价格，核对退货风险',studyWith(
  mission('dmp','两款花洒价差',['价格'],{comparison:'peers'}),{...returnQuery,ifNeeded:undefined}));
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(closed,['dmp','bi']);
 assert.equal(decisions.find(c=>c.phase==='selection_research_review').canFinish,true);
 assert(!result.researchReviews?.length);
});

test('explicitly unanswerable questions stop unnecessary acquisition with a gap instead of a successful completion claim',async()=>{
 const screens={dmp:[frame(['商品名称','销量'],[['花洒 A','80']])],sycm:[frame(['商品名称','加购人数'],[['花洒 A','27']])]};
 const {run,closed}=watchedDashboards(screens,c=>c.phase==='selection_research_review'?
  {state:'missing',reason:'销量和加购均无法核实供应商的实际成本。',next:null,refs:[c.evidence[0].ref]}:cite(c.page));
 const result=await run('参考达摩盘和生意参谋调研花洒成本',studyWith(salesQuery,demandQuery));
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(closed,['dmp']);
 assert.match(result.reportGaps.join(''),/实际成本/);
 assert.equal(result.researchReviews.at(-1).state,'missing');
});
