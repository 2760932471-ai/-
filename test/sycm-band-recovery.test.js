import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {createSelectionGuide} from '../src/workforce/selection-guide.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

const first='45-145',second='145-360';
const price=band=>'价格带 · '+band;
const role={category:'卫浴五金',scopeSource:'employee',channelGuide:'muyaju',kitchenSinks:true,qualitative:true};
const mission={id:'agent-browser-sycm',subject:'product',category:'水槽单品',question:'按价格带查看交易总量',sweep:true,
 signals:['支付买家数'],why:'查找候选',enoughWhen:'对照同类商品'};
const goal='生意参谋近期有哪些产品值得打样';
const guide=()=>createSelectionGuide('sycm',role,mission,goal);
const frame=(band=first,no=1)=>({
 condition:'ok',url:reportEntries.sycm,scopeHash:(band===first?'a':'b').repeat(64),text:'',
 section:['市场排行','商品','分析类目 · 水槽单品','交易总量',price(band),'第'+no+'页','共2页'],
 controls:[price(band===first?second:first),...(no===1?['下一页']:[])].map(label=>({label,ref:randomUUID(),actions:['click']})),
 tables:[[['商品','支付买家数','价格带'],[(band===first?'手工':'拉丝')+'不锈钢单槽水槽'+no,'10~50',band]]],
 scroll:{position:0,up:false,down:false,report:true,more:no===1}
});

test('生意参谋翻页受阻后保留本档缺口，下一档已核实的商品仍可逐页读取',()=>{
 const reader=guide();
 assert.equal(reader.inspect(frame()).label,'下一页');
 const snapshot=frame();
 assert.equal(reader.inspect(snapshot).label,price(second));
 assert.equal(snapshot.scanInterrupted,true);
 assert.deepEqual(snapshot.tables,[]);
 assert.deepEqual(reader.position().finished,[]);
 const next=frame(second);
 assert.equal(reader.inspect(next)?.label,'下一页');
 assert.equal(next.tables.length,1);
 assert.equal(next.scanInterrupted,undefined);
 assert.match(reader.note(),/45-145.*未核实/);
 const last=frame(second,2);
 assert.equal(reader.inspect(last),undefined);
 assert.equal(last.tables.length,1);
 assert.deepEqual(reader.position().finished,['价格带·'+second]);
 assert.match(reader.note(),/45-145.*未核实/);
});

test('遮挡后同一页没有换档时不重复派发，也不补记本档已读完',()=>{
 const reader=guide();
 assert.equal(reader.inspect(frame()).label,'下一页');
 assert.equal(reader.inspect(frame()).label,price(second));
 const unchanged=frame();
 assert.equal(reader.inspect(unchanged),undefined);
 assert.equal(unchanged.scanInterrupted,true);
 assert.deepEqual(unchanged.tables,[]);
 assert.deepEqual(reader.position().finished,[]);
 assert.match(reader.finish(),/未确认/);
});

test('生意参谋意外改档、表头变化或多选中标记都不能把受阻前后的记录合并',()=>{
 for(const change of [
  null,
  page=>page.tables[0][0][1]='访客数',
  page=>page.section.push(price(first)),
  page=>{page.url=new URL('/other',page.url).href;}
 ]){
  const reader=guide(),different=frame(second);
  change?.(different);
  assert.equal(reader.inspect(frame()).label,'下一页');
  if(change)assert.equal(reader.inspect(frame()).label,price(second));
  assert.equal(reader.inspect(different),undefined);
  assert.deepEqual(different.tables,[]);
  assert.deepEqual(reader.position().finished,[]);
 }
});

test('生意参谋换页遇到页面变化后只复查一次，新档与旧档的可核查行一并送审',async()=>{
 const frames=[frame(),frame(),frame(second),frame(second,2)];
 let index=0;
 const actions=[],snapshots=[];
 const api=createAgentReports({enabled:id=>id==='sycm',supervised:()=>true,monitored:()=>true,openSession:async()=>({
  async open(){},async close(){},async handoff(){},async blocked(){return false;},
  async localSnapshot({ref,reobserve}){
   if(ref){
    const button=frames[index].controls.find(c=>c.ref===ref);
    actions.push(button.label);
    index++;
    if(index===1)return {condition:'handoff',extensionIssue:'changed'};
   }
   assert.equal(!!reobserve,index===1);
   return structuredClone(frames[index]);
  }
 })});
 const muyajuProcess={...role,research:{sweep:true,qualitative:true,decision:'判断哪些值得打样',sources:[mission]}};
 const result=await runBrowserAgent({goal,muyajuProcess},{
  ...api,guidedReports:true,watchReportProgress:true,model:{},reportSites:api.sites(),
  reportScope:{goalId:'test',version:1,nodeId:'read'},saveReportCheckpoint:async entry=>snapshots.push(entry),
  modelCall:async(_,messages)=>{
   const input=JSON.parse(messages[1].content);
   const evidence=[...input.history,input.page].filter(p=>p.tables?.length).map(({snapshotId})=>({snapshotId,table:1,row:1}));
   return {message:{content:JSON.stringify({action:'finish',evidence})}};
  }});
 assert.deepEqual(actions,['下一页',price(second),'下一页']);
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.summary,/45-145.*未核实/);
 assert.ok(snapshots.some(entry=>entry.inProgress));
 const rows=result.artifacts.flatMap(a=>a.browserObservation.tables.flatMap(t=>t.slice(1)));
 assert.deepEqual(rows.map(r=>r[0]),frames.filter((_,i)=>i!==1).map(f=>f.tables[0][1][0]));
});

for(const delayed of [true,false])test('生意参谋商品排行首屏无入口只重新读取一次，'+(delayed?'继续翻页保存原始商品行':'空白仍无依据'),async()=>{
 const frames=[frame(),frame(first,2),frame(second),frame(second,2)];
 const events=[];
 let index=0;
 const api=createAgentReports({enabled:id=>id==='sycm',supervised:()=>true,monitored:()=>true,openSession:async()=>({
  async open(){},async close(){},async handoff(){assert.fail('empty is not a login or notice');},async blocked(){return false;},
  async localSnapshot({ref,reobserve}){
   if(ref){
    const button=frames[index].controls.find(c=>c.ref===ref);
    events.push(button.label);index++;
   }else events.push(reobserve?'重读':'首屏');
   if(events.length===1||!delayed)return {condition:'ok',url:reportEntries.sycm,section:[],controls:[],tables:[]};
   return structuredClone(frames[index]);
  }
 })});
 const muyajuProcess={...role,research:{sweep:true,qualitative:true,decision:'判断哪些值得打样',sources:[mission]}};
 const result=await runBrowserAgent({goal,muyajuProcess},{
  ...api,guidedReports:true,watchReportProgress:true,model:{},reportSites:api.sites(),
  reportScope:{goalId:'test',version:1,nodeId:'read'},
  modelCall:async(_,messages)=>{
   const input=JSON.parse(messages[1].content);
   const evidence=[...input.history,input.page].filter(p=>p.tables?.length).map(({snapshotId})=>({snapshotId,table:1,row:1}));
   return {message:{content:JSON.stringify({action:'finish',evidence})}};
  }});
 const screens=result.trace.filter(e=>e.phase==='browser_observation'&&e.screen);
 assert.equal(screens[0].screen.reread,true);
 assert.equal(screens[0].screen.sourceRows,delayed?1:0);
 assert.deepEqual(events,delayed?['首屏','重读','下一页',price(second),'下一页']:['首屏','重读']);
 if(delayed){
  assert.equal(result.status,'succeeded',result.summary);
  const rows=result.artifacts.flatMap(a=>a.browserObservation.tables.flatMap(t=>t.slice(1)));
  assert.deepEqual(rows.map(r=>r[0]),frames.map(f=>f.tables[0][1][0]));
 }else assert.equal(result.artifacts?.length||0,0);
});
