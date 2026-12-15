import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries,reportSites} from '../src/browser/report-sites.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createReportStore} from '../src/workforce/report-store.js';

// Just past midnight in China, still the preceding date in UTC.
const now=Date.parse('2025-06-16T00:20:00+08:00');
const days=['2025-06-15','2025-06-14','2025-06-13','2025-06-12','2025-06-11'];
const tomorrow=['2025-06-16',...days.slice(0,4)];
const search='从生意参谋读取花洒近5天搜索排行';
const joint='对比达摩盘市场排行、生意参谋搜索排行和边界 BI 竞店上新的花洒近5天数据';
const boards={
 dmp:['市场排行','商品名称','销量',100],
 sycm:['搜索排行','搜索词','搜索人数',200],
 bi:['竞店上新','商品名称','售价',300]
};
const row=(site,day)=>['花洒',day,String(boards[site][3]+Number(day.slice(-2)))];

// Each run uses a new browser and a new store object. Only the on-disk
// database can carry evidence between runs. Control handles never survive.
function workbench(t){
 const dir=mkdtempSync(join(tmpdir(),'report-sync-workflow-'));
 t.after(()=>rmSync(dir,{force:true,recursive:true}));
 return async (goal,time,view,{loginRequired=false}={})=>{
  const visits=[],clicks=[],decisions=[],scrolls=[];
  const api=createAgentReports({
   enabled:site=>!!boards[site],supervised:()=>true,monitored:()=>true,loginRequired:()=>loginRequired,
   openSession:async site=>{
    let handles,selected,offset=0;
    return {
     async open(){visits.push(site);},async blocked(){return false;},async close(){},
     async localSnapshot({ref,supervised,scroll}){
      assert.equal(supervised,true);
      if(scroll){
       assert.equal(scroll,'down');
       scrolls.push(site);
       offset+=24;
      }
      if(ref){
       assert(handles.has(ref));
       selected=handles.get(ref);
       clicks.push([site,selected]);
      }
      const [board,dimension,metric]=boards[site];
      const {dates=[],menu=[],aggregate=false,truncated=false,staticTable}=view(site,selected);
      handles=new Map(menu.map(label=>[randomUUID(),label]));
      const table=staticTable?[staticTable[0],...staticTable.slice(offset+1,offset+25)]:
       aggregate?[[dimension,'统计周期',metric],['花洒','近7天','731']]:
       [[dimension,'统计日期',metric],...dates.map(day=>row(site,day))];
      const digest=staticTable&&!offset?{
       contentHash:createHash('sha256').update(JSON.stringify(staticTable)).digest('hex'),
       contentRows:staticTable.length-1
      }:{};
      const scopeHash=createHash('sha256').update(site+'|'+(selected||'initial')).digest('hex');
      return {condition:'ok',section:[board],scopeHash,
       url:site==='sycm'?reportEntries.sycm+'mc/free/search_rank':reportEntries[site],
       controls:[...handles].map(([ref,label])=>({ref,label})),
       tables:table.length>1?[table]:[],
       scroll:{position:offset*20,up:offset>0,down:!!staticTable&&offset+24<staticTable.length-1,
        report:table.length>1,truncated,...digest}};
     }
    };
   }
  });
  const result=await runBrowserAgent({goal},{...api,reportStore:createReportStore(join(dir,'reports.sqlite')),
   reportNow:time,guidedReports:true,watchReportProgress:true,model:{},
   modelCall:async (_model,messages)=>{
    const {page,phase,siteQuestion}=JSON.parse(messages[1].content);
    assert.equal(phase,'browser_decision');
    decisions.push(siteQuestion);
    const decision=page.tables.length?
     {action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]}:
     {action:'click',ref:page.controls.find(c=>siteQuestion.includes(c.label)).ref};
    return {message:{content:JSON.stringify(decision)}};
   }
  });
  assert.equal(result.status,loginRequired?'needs_input':'succeeded',result.summary);
  return {...result,visits,clicks,scrolls,decisions,coverage:result.trace.filter(e=>e.phase==='report_coverage')};
 };
}

function verifyDays(result,sites,expected,cached){
 assert.deepEqual(result.reportGaps,[]);
 assert.equal(result.coverage.length,sites.length);
 for(const site of sites){
  const {id,name}=reportSites.find(s=>s.site===site);
  const coverage=result.coverage.find(c=>c.siteName===name);
  assert.deepEqual(coverage.days,expected);
  assert.deepEqual(coverage.cachedDays,cached);
  assert.deepEqual(coverage.missingDays,[]);
  const observations=result.artifacts.map(f=>f.browserObservation).filter(o=>o.siteId===id);
  const rows=observations.flatMap(o=>o.tables.flatMap(table=>table.slice(1)));
  assert.deepEqual(rows.sort(),expected.map(day=>row(site,day)).sort());
  for(const o of observations){
   assert(o.citations.length);
   assert.deepEqual(o.quotes,o.citations.map(c=>o.tables[c.table-1][c.row].join('\t')));
  }
 }
}

test('three sites persist five verified days, reuse them without a browser and fetch only the new Beijing day',async t=>{
 const run=workbench(t),sites=['dmp','sycm','bi'];
 const first=await run(joint,now,()=>({dates:days}));
 assert.deepEqual(first.visits,sites);
 assert.deepEqual(first.clicks,[]);
 assert.deepEqual(first.trace.filter(e=>e.phase==='report_sync').map(e=>e.counts.inserted),[5,5,5]);
 verifyDays(first,sites,days,[]);

 const again=await run(joint,now+3600000,()=>assert.fail('cached days must not open a dashboard'));
 assert.deepEqual(again.visits,[]);
 assert.deepEqual(again.decisions,[]);
 verifyDays(again,sites,days,days);
 for(const file of again.artifacts){
  const o=file.browserObservation;
  const source=first.artifacts.find(a=>a.browserObservation.siteId===o.siteId).browserObservation;
  assert.equal(o.snapshotId,source.snapshotId);
  assert.equal(o.observedAt,source.observedAt);
  assert.deepEqual(source.tables[0][o.citations[0].sourceRow],o.tables[0][1]);
 }

 const next=await run(joint,now+86400000,(_site,selected)=>({
  menu:[...tomorrow].reverse(),dates:selected?[selected]:[]
 }));
 assert.deepEqual(next.visits,sites);
 assert.deepEqual(next.clicks,sites.map(site=>[site,tomorrow[0]]));
 assert(next.decisions.every(prompt=>prompt.includes(tomorrow[0])&&!days.some(day=>prompt.includes(day))));
 verifyDays(next,sites,tomorrow,days.slice(0,4));
});

test('the first visible day triggers collection of the other four dated options, without selecting unrelated days',async t=>{
 const run=workbench(t);
 const result=await run(search,now,(_site,selected)=>({
  dates:[selected||days[0]],menu:['2025-06-01',...days.toReversed()]
 }));
 assert.deepEqual(result.visits,['sycm']);
 assert.deepEqual(result.clicks,days.slice(1).map(day=>['sycm',day]));
 verifyDays(result,['sycm'],days,[]);
});

test('a seven-day aggregate never supplies any of the five requested daily records',async t=>{
 const run=workbench(t);
 const result=await run(search,now,()=>({aggregate:true}));
 assert.deepEqual(result.coverage[0].days,[]);
 assert.deepEqual(result.coverage[0].missingDays,days);
 assert(days.every(day=>result.reportGaps.some(gap=>gap.includes(day))));
 assert.equal(result.artifacts.length,1);
 assert.deepEqual(result.artifacts[0].browserObservation.tables[0][1],['花洒','近7天','731']);
 const retry=await run(search,now,()=>({dates:days}));
 assert.deepEqual(retry.visits,['sycm']);
 verifyDays(retry,['sycm'],days,[]);
});

test('a truncated source must be read again even when its visible rows mention every date',async t=>{
 const run=workbench(t);
 const result=await run(search,now,()=>({dates:days,truncated:true}));
 assert.deepEqual(result.coverage[0].missingDays,days);
 assert.equal(result.artifacts[0].browserObservation.sync.complete,false);
 const retry=await run(search,now,()=>({dates:days}));
 assert.deepEqual(retry.visits,['sycm']);
 verifyDays(retry,['sycm'],days,[]);
});

test('a rolling five-day table cannot double count four overlapping days from the store',async t=>{
 const run=workbench(t);
 await run(search,now,()=>({dates:days}));
 const next=await run(search,now+86400000,()=>({dates:tomorrow}));
 assert.deepEqual(next.visits,['sycm']);
 assert.deepEqual(next.clicks,[]);
 verifyDays(next,['sycm'],tomorrow,[]);
 const again=await run(search,now+86400000,()=>assert.fail('the five verified days are already stored'));
 assert.deepEqual(again.visits,[]);
 verifyDays(again,['sycm'],tomorrow,tomorrow);
 assert(again.artifacts.every(f=>f.browserObservation.snapshotId===next.artifacts[0].browserObservation.snapshotId));
});

test('a new login challenge blocks even a complete cache without opening a session or disclosing evidence',async t=>{
 const run=workbench(t);
 await run(search,now,()=>({dates:days}));
 const locked=await run(search,now,()=>assert.fail('an expired session must not be used'),{loginRequired:true});
 assert.deepEqual(locked.visits,[]);
 assert.deepEqual(locked.decisions,[]);
 assert.deepEqual(locked.artifacts,[]);
 assert.deepEqual(locked.coverage,[]);
 assert.match(locked.summary,/登录|授权|变化/);
});

test('only a matching full static-table digest can skip scrolling, including when just the final value changes',async t=>{
 const run=workbench(t),goal='从生意参谋读取花洒搜索排行';
 const staticTable=[['搜索词','搜索人数'],...Array.from({length:72},(_,i)=>['花洒 '+i,String(i+100)])];
 const read=()=>run(goal,now,()=>({staticTable}));
 const first=await read();
 assert.deepEqual(first.scrolls,['sycm','sycm']);
 assert.deepEqual(first.artifacts[0].browserObservation.tables,[staticTable]);
 const match=await read();
 assert.deepEqual(match.visits,['sycm']);
 assert.deepEqual(match.scrolls,[]);
 const cached=match.artifacts[0].browserObservation;
 assert.equal(cached.sync.revalidated,72);
 assert.deepEqual(cached.tables,[staticTable]);
 assert.deepEqual(cached.quotes,[staticTable[1].join('\t')]);

 staticTable.at(-1)[1]='960';
 const changed=await read();
 assert.deepEqual(changed.scrolls,['sycm','sycm']);
 const fresh=changed.artifacts[0].browserObservation;
 assert.equal(fresh.sync.revalidated,0);
 assert.equal(fresh.sync.counts.updated,1);
 assert.equal(fresh.sync.counts.unchanged,71);
 assert.deepEqual(fresh.tables,[staticTable]);
 assert.equal(cached.tables[0].at(-1)[1],'171');
});

test('a default summary with dated choices switches to the actual daily rows before saving',async t=>{
 const run=workbench(t);
 const first=await run(search,now,(_site,selected)=>({aggregate:!selected,dates:selected?[selected]:[],menu:days}));
 verifyDays(first,['sycm'],days,[]);
 assert.deepEqual(first.clicks,days.map(day=>['sycm',day]));
 const next=await run(search,now+86400000,(_site,selected)=>({dates:[selected||days[0]],menu:tomorrow}));
 verifyDays(next,['sycm'],tomorrow,days.slice(0,4));
 assert.deepEqual(next.clicks,[['sycm',tomorrow[0]]]);
});

test('a force refresh overwrites the original dated query without creating a second cache',async t=>{
 const run=workbench(t);
 await run(search,now,()=>({dates:days}));
 const fresh=await run(search+'，强制刷新',now,()=>({dates:days}));
 assert.deepEqual(fresh.visits,['sycm']);
 verifyDays(fresh,['sycm'],days,[]);
 const next=await run(search,now,()=>assert.fail('the refresh should be available to the original query'));
 verifyDays(next,['sycm'],days,days);
 assert(next.artifacts.every(a=>a.browserObservation.snapshotId===fresh.artifacts[0].browserObservation.snapshotId));
});
