import test from 'node:test';
import assert from 'node:assert/strict';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {browserTools} from '../src/browser/protocol.js';
import {validateToolOutput} from '../src/connectors-mcp.js';

const definitions=browserTools.map(tool=>({id:tool.name,type:'connector',connectorId:'mainland',toolName:tool.name,revision:1,readOnly:true}));
const page=(id='a',text='查询范围 近30天')=>({sessionId:'task',snapshotId:id,url:'https://bi.example.com/report',title:'报表',text,
 observedAt:'2026-12-11T00:00:00.000Z',blocked:'',controls:[{ref:'r0',label:'查询',actions:['click']}],tables:[]});
const reply=decision=>({message:{content:JSON.stringify(decision)}});

test('browser agent observes real page changes, chooses actions and releases its session',async()=>{
 const calls=[],phases=[];let seen=0;
 const result=await runBrowserAgent({goal:'浏览器采集近期交易数据'}, {definitions,model:{id:'model'},executionKey:'task',
  modelCall:async(_model,messages)=>{
   const context=JSON.parse(messages[1].content);phases.push(context.phase);
   assert.equal(context.page.snapshotId,seen++?'b':'a');
   return reply(seen===1?{action:'click',ref:'r0',reason:'读取当前查询结果'}:{action:'finish',evidence:[{snapshotId:'b',quote:'成交量 120'}]});
  },invoke:async(id,args)=>{
   calls.push({id,args});if(id.endsWith('release'))return {status:'succeeded'};
   return {status:'succeeded',structuredContent:id.endsWith('action')?page('b','成交量 120'):page()};
  }});
 assert.equal(result.status,'succeeded');assert.equal(result.artifacts[0].body,'成交量 120');
 assert.deepEqual(phases,['browser_decision','browser_decision']);assert.equal(calls[1].args.snapshotId,'a');
 assert.equal(calls.at(-1).id,'workbench_browser_release');
 validateToolOutput(page(),browserTools[0].outputSchema);
});

test('browser stops on false citations, unknown controls, login walls and exhausted budget',async()=>{
 for(const decision of [{action:'finish',evidence:[{snapshotId:'a',quote:'虚构成交量'}]},{action:'click',ref:'invented'}]){
  let actions=0;
  const result=await runBrowserAgent({goal:'浏览器采集报表'},{definitions,model:{},executionKey:'task',modelCall:async()=>reply(decision),
   invoke:async(id)=>{if(id.endsWith('action'))actions++;return {status:'succeeded',structuredContent:page()};}});
  assert.equal(result.status,'needs_input');assert.equal(actions,0);assert(result.artifacts.every(a=>a.partial));
 }
 let decisions=0;
 const result=await runBrowserAgent({goal:'浏览器采集报表'},{definitions,model:{},executionKey:'task',
  modelCall:async()=>{decisions++;},invoke:async()=>({status:'succeeded',structuredContent:{...page(),blocked:'需要登录'}})});
 assert.equal(decisions,0);assert.equal(result.status,'needs_input');assert.equal(result.artifacts.length,0);
 let invoked=0;
 const limited=await runBrowserAgent({goal:'浏览器采集报表'},{definitions,model:{},executionKey:'task',reserveCall:async()=>false,
  modelCall:async()=>assert.fail(),invoke:async()=>{invoked++;}});
 assert.match(limited.summary,/预算/);assert.equal(invoked,1,'only resource cleanup may bypass the execution budget');
});

test('workspace-only scope never opens the browser and ambiguous nodes do not pick an arbitrary account',async()=>{
 const denied=await runBrowserAgent({goal:'只用工作空间资料做浏览器调查'},{definitions,model:{},modelCall:async()=>assert.fail(),invoke:async()=>assert.fail()});
 assert.equal(denied.status,'needs_input');
 const ambiguous=await runBrowserAgent({goal:'浏览器调查'},{definitions:[...definitions,...definitions.map(d=>({...d,connectorId:'other'}))],model:{},modelCall:async()=>assert.fail()});
 assert.match(ambiguous.summary,/多个浏览器/);
});

const sites=[
 {id:'site-bi',name:'边界 BI',description:'店铺经营报表',endpoint:'https://bi.example.com/report',executorId:'mainland',revision:1,executorRevision:1,ready:true,blockers:[]},
 {id:'site-dmp',name:'达摩盘',description:'市场排行榜和类目表现',endpoint:'https://dmp.taobao.com/index_new.html#!/compete/market-rank',executorId:'other',revision:1,executorRevision:1,ready:true,blockers:[]}
];
const multiDefinitions=[...definitions,...definitions.map(d=>({...d,id:d.id+'-other',connectorId:'other'}))];

test('a task without a website name selects only a registered purpose and uses its exact bound executor',async()=>{
 const phases=[],calls=[];
 const result=await runBrowserAgent({goal:'用浏览器调查市场排行榜'}, {definitions:multiDefinitions,sites,model:{},executionKey:'task',
  modelCall:async(_model,messages)=>{
   const context=JSON.parse(messages[1].content);phases.push(context.phase);
   if(context.phase==='browser_site_selection'){
    assert.equal(context.sites[1].description,'市场排行榜和类目表现');
    return reply({siteId:'site-dmp'});
   }
   return reply({action:'finish',evidence:[{snapshotId:'a',quote:'查询范围 近30天'}]});
  },invoke:async(id,args)=>{
   calls.push({id,args});return {status:'succeeded',structuredContent:{...page(),url:sites[1].endpoint}};
  }});
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(phases,['browser_site_selection','browser_decision']);
 assert.equal(calls[0].id,'workbench_browser_snapshot-other');assert.equal(calls[0].args.entryUrl,sites[1].endpoint);
 assert(result.trace.some(row=>row.siteId==='site-dmp'));
});

test('unknown, unavailable and ambiguous websites cannot silently fall back to another account',async()=>{
 for(const [input,registry,choose] of [
  [{goal:'浏览器调查',browserSiteId:'invented'},sites,null],
  [{goal:'浏览器调查达摩盘'},sites.map(row=>({...row,ready:false,blockers:['请关联执行浏览器']})),null],
  [{goal:'浏览器调查达摩盘'},[...sites,{...sites[1],id:'another-account'}],null],
  [{goal:'浏览器调查达摩盘',browserConnectionId:'mainland'},sites,null],
  [{goal:'浏览器调查'},sites,'invented'],
  [{goal:'浏览器调查'},[...sites,{...sites[0],id:'other-bi',executorId:'other'}],'site-bi'],
  [{goal:'浏览器调查'},sites,null]
 ]){
  const result=await runBrowserAgent(input,{definitions:multiDefinitions,sites:registry,model:{},
   modelCall:async()=>reply({siteId:choose}),invoke:async()=>assert.fail('must not open a different website')});
  assert.equal(result.status,'needs_input');
 }
});
