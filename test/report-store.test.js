import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createReportSync,recentReportDays} from '../src/workforce/report-sync.js';
import {reportSites} from '../src/browser/report-sites.js';
import {createReportStore,reportRowDay} from '../src/workforce/report-store.js';

const key='a'.repeat(64),other='b'.repeat(64),scope='c'.repeat(64),second='d'.repeat(64);
const first='2026-02-01T01:00:00.000Z',later='2026-02-01T02:00:00.000Z';
const route=[{signature:key,label:'搜索排行'},{signature:second,label:'向下滚动',value:'down'}];
const base='https://sycm.taobao.com/mc/free/search_rank';
const header=['搜索关键词','日期','搜索人气'];
const line=(metric,term='花洒',date='2026-02-01')=>[term,date,String(metric)];
const file=(rows,observedAt=first,scopeHash=scope)=>({
 scopeHash,evidence:base+'?dateRange=2026-02-01%7C2026-02-01&dateType=day&parentCateId=1029&cateId=62001822',
 browserObservation:{supervised:true,snapshotId:'page-1',siteId:'agent-browser-sycm',siteRevision:2,
  observedAt,tables:[[header,...rows]]}
});
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'report-sqlite-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'data.sqlite');
 return {path,db:createReportStore(path)};
}

test('SQLite retains historical evidence, matching identical rows before changing a same-name sibling',t=>{
 const {db,path}=fixture(t);
 assert.equal(db.lookup(key),null);
 assert.equal(db.read(key,scope),null);
 assert(!existsSync(path));
 const original=file([line(12),line(15),line(17,'花洒','2026-01-31'),line(12)]);
 assert.deepEqual(db.save(key,{route,artifacts:[original],complete:true}),{inserted:3,updated:0,unchanged:0,removed:0});
 assert.equal(statSync(path).mode&0o777,0o600);
 const reopened=createReportStore(path);
 assert.deepEqual(reopened.lookup(key),{complete:true,observedAt:first,route});
 assert.deepEqual(reopened.read(key,scope).rows.map(r=>r.cells),[line(12),line(15),line(17,'花洒','2026-01-31')]);
 const changed=file([line(15),line(20,'手持花洒'),line(13)],later);
 const result=reopened.save(key,{route,artifacts:[changed],complete:true});
 assert.deepEqual(result,{inserted:1,updated:1,unchanged:1,removed:1});
 assert.deepEqual(db.save(key,{route,artifacts:[changed],complete:true}),{inserted:0,updated:0,unchanged:3,removed:0});
 assert.deepEqual(db.read(key,scope).rows.map(row=>row.cells),[line(15),line(20,'手持花洒'),line(13)]);
 const history=db.read(key,scope,{history:true});
 assert.equal(history.length,2);
 assert.equal(history[1].rows[0].cells[2],'12');
 assert.equal(history[1].rows[0].observedAt,first);
 const sql=new DatabaseSync(path);
 try{assert.equal(sql.prepare('SELECT count(*) AS n FROM report_rows').get().n,5);}
 finally{sql.close();}
});

test('partial, out of order, different grants and different filters do not replace complete evidence',t=>{
 const {db}=fixture(t);
 db.save(key,{route,artifacts:[file([line(20),line(30)],later),file([line(50)],later,second)],complete:true});
 db.save(key,{route:[],artifacts:[file([line(1)])],complete:true});
 const newest='2026-02-01T03:00:00.000Z';
 assert.deepEqual(db.save(key,{route:[],artifacts:[file([line(20)],newest)],complete:false}),
  {inserted:0,updated:0,unchanged:1,removed:0});
 assert.equal(db.lookup(other),null);
 assert.equal(db.read(other,scope),null);
 db.save(other,{route:[],artifacts:[file([line(999)])],complete:false});
 assert.equal(db.read(other,scope).complete,false);
 assert.equal(db.read(other,scope).rows.length,1);
 assert.equal(db.read(key,second).rows[0].cells[2],'50');
 assert.deepEqual(db.lookup(key),{route,observedAt:later,complete:true});
 assert.deepEqual(db.read(key,scope).rows.map(row=>row.cells),[line(20),line(30)]);
 assert.equal(db.read(key,scope,{history:true})[0].complete,false);
 db.clear();
 assert.equal(db.lookup(key),null);
 assert.equal(db.read(key,scope),null);
 assert.deepEqual(db.read(other,scope,{history:true}),[]);
});

test('overlapping scroll batches preserve snapshot and source row while page secrets are never saved',t=>{
 const {db,path}=fixture(t);
 const a=file([line(10)]);
 a.body='DO_NOT_SAVE_RAW';
 a.browserObservation.sessionId='DO_NOT_SAVE_SESSION';
 a.browserObservation.tables=[[['搜索词','搜索次数','手机号'],['花洒','22','13812345678'],['淋浴','12','13812345678'],['挂架','3','13812345678']]];
 a.browserObservation.batches=[
  {snapshotId:'top',observedAt:first,table:2,rows:[1,2]},
  {snapshotId:'tail',observedAt:later,table:1,rows:[2,3]}
 ];
 const stats=db.save(key,{route:[{...route[0],href:'DO_NOT_SAVE_URL'}],artifacts:[a],complete:true});
 assert.equal(stats.inserted,3);
 const fresh=db.read(key,scope);
 assert.equal(fresh.observedAt,later);
 assert.equal(fresh.rows.length,3);
 assert.deepEqual(fresh.rows[2],{url:base,table:1,row:2,cells:['挂架','3'],header:['搜索词','搜索次数'],snapshotId:'tail',observedAt:later});
 assert.equal(fresh.rows[1].snapshotId,'top');
 assert.doesNotMatch(readFileSync(path,'utf8'),/13812345678|DO_NOT_SAVE|dateRange|62001822/);
});

test('an invalid batch or conflicting site aborts the entire refresh before metadata is advanced',t=>{
 const {db}=fixture(t);
 db.save(key,{route,artifacts:[file([line(22)])],complete:true});
 for(const mutate of [
  a=>a.browserObservation.supervised=false,
  a=>a.browserObservation.siteId='agent-browser-dmp',
  a=>a.browserObservation.siteRevision++,
  a=>a.browserObservation.tables=[[]],
  a=>a.scopeHash='raw',
  a=>a.evidence='https://sycm.taobao.com/mc/free/search_rank?token=bad',
  a=>a.evidence='https://sycm.taobao.com.evil.com/mc/free/search_rank',
  a=>a.browserObservation.batches=[{table:1,snapshotId:'oops',observedAt:first,rows:[30]}]
 ]){
  const bad=file([line(60)],later);
  mutate(bad);
  assert.throws(()=>db.save(key,{route:[],artifacts:[file([line(50)],later),bad],complete:true}));
 }
 assert.throws(()=>db.save(key,{route:[{signature:key,label:'删除商品'}],artifacts:[file([line(1)])]}));
 assert.equal(db.read(key,scope,{history:true}).length,1);
 assert.equal(db.read(key,scope).rows[0].cells[2],'22');
 assert.equal(db.lookup(key).observedAt,first);
});

test('store rejects symlinks and cannot mix workspace paths',t=>{
 const {db,path}=fixture(t),second=fixture(t);
 second.db.save(key,{route,artifacts:[file([line(1)])],complete:true});
 assert.equal(db.lookup(key),null);
 if(process.platform==='win32')return;
 writeFileSync(path+'.other','private');
 symlinkSync(path+'.other',path);
 assert.throws(()=>db.lookup(key));
 assert.equal(readFileSync(path+'.other','utf8'),'private');
});

test('the first rejected capture leaves an empty reusable database, with no orphaned cells or path',t=>{
 const {db}=fixture(t);
 const bad=file([line(1),line(2)]);
 bad.browserObservation.batches=[{table:1,rows:[1],snapshotId:'partial',observedAt:first}];
 assert.throws(()=>db.save(key,{route,artifacts:[bad],complete:true}));
 assert.equal(db.lookup(key),null);
 assert.equal(db.read(key,scope),null);
 assert.equal(db.save(key,{route,artifacts:[file([line(10)])],complete:true}).inserted,1);
});

test('daily coverage requires a real single business date and never a capture time or rolling total',()=>{
 const day='2026-02-01';
 for(const value of [day,'2026年2月1日','2026.02.01','2026/02/01','2026-2-1 至 2026-02-01']){
  assert.equal(reportRowDay(['统计日期'],[value],'agent-browser-sycm'),day);
 }
 for(const value of ['2026-02-29','2026-02-01 ~ 2026-02-03','近7天','上个月',''])
  assert.equal(reportRowDay(['统计周期'],[value],'agent-browser-sycm'),'');
 assert.equal(reportRowDay(['上架日期'],[day],'agent-browser-bi'),day);
 assert.equal(reportRowDay(['上架日期'],[day],'agent-browser-dmp'),'');
 assert.equal(reportRowDay(['上新日期','统计窗口'],[day,'近7天'],'agent-browser-bi'),'');
 assert.equal(reportRowDay(['采集日期','快照日期'],[day,day],'agent-browser-sycm'),'');
 assert.equal(reportRowDay(['统计日期','数据日期'],[day,'2026-01-31'],'agent-browser-sycm'),'');
});

test('five daily records reference existing rows, keep source coordinates and cannot mix dates or scopes',t=>{
 const {path,db}=fixture(t);
 const days=['2026-01-28','2026-01-29','2026-01-30','2026-01-31','2026-02-01'];
 const a=file(days.map((day,i)=>line(50+i,'花洒',day)).concat([line(99,'增压花洒',days[4]),line(1,'花洒','近7天')]));
 a.browserObservation.batches=[
  {snapshotId:'top',observedAt:first,table:1,rows:[1,2,3,4,5]},
  {snapshotId:'tail',observedAt:later,table:2,rows:[5,6,7]}
 ];
 a.browserObservation.citations=[{table:1,row:6,sourceTable:2,sourceRow:2}];
 const artifacts=[a,file([line(200)],later,second)];
 const capture={sourceKey:key,scopeHash:scope,artifacts,complete:true};
 assert.deepEqual(db.days(other,days),[]);
 assert.equal(db.saveDay(other,{...capture,day:days[0]}),false);
 db.save(key,{artifacts,complete:true});
 for(const day of days)assert.equal(db.saveDay(other,{...capture,day}),true);
 assert.equal(db.saveDay(other,{...capture,day:'2026-02-02'}),false);
 assert.equal(db.saveDay(other,{...capture,day:days[2],sourceKey:second}),false);
 assert.deepEqual(db.days(key,days),[]);
 const saved=createReportStore(path).days(other,[...days,'2026-02-02',days[0]]);
 assert.deepEqual(saved.map(d=>d.day),days);
 assert(saved.every(d=>d.complete));
 assert.equal(saved[3].artifacts[0].browserObservation.tables[0].length,2);
 assert.deepEqual(saved[3].artifacts[0].browserObservation.citations[0],
  {table:1,row:1,snapshotId:'top',sourceTable:1,sourceRow:4,observedAt:first,sample:true});
 const last=saved[4].artifacts[0],o=last.browserObservation;
 assert.equal(last.evidence,base);
 assert.deepEqual(o.tables,[[header,line(54),line(99,'增压花洒')]]);
 assert.deepEqual(o.quotes,[line(99,'增压花洒').join('\t')]);
 assert.deepEqual(o.citations,[{table:1,row:2,snapshotId:'tail',sourceTable:2,sourceRow:2,observedAt:later}]);
 assert.deepEqual(o.batches.map(b=>b.sourceRows),[[5],[1,2]]);
 assert.doesNotMatch(JSON.stringify(saved),/近7天|62001822|200"/);
 const sql=new DatabaseSync(path);
 try{
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM report_rows').get().n,8);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM daily_reports').get().n,5);
  assert(!sql.prepare('SELECT refs FROM daily_reports').all().some(r=>/花洒|搜索人气/.test(r.refs)));
 }finally{sql.close();}
 db.clear();
 assert.deepEqual(db.days(other,days),[]);
});

test('a failed or partial recrawl cannot invent a complete day or evict a previously completed day',t=>{
 const {db}=fixture(t);
 const day='2026-02-01',capture={day,scopeHash:scope,complete:true};
 const artifacts=[file([line(12)])];
 db.save(key,{artifacts,complete:false});
 assert(db.saveDay(key,{...capture,artifacts}));
 assert.equal(db.days(key,[day])[0].complete,false);
 db.save(key,{artifacts,complete:true});
 assert(db.saveDay(key,{...capture,artifacts}));
 const laterRows=[file([line(36)],later)];
 db.save(key,{artifacts:laterRows,complete:false});
 assert.equal(db.saveDay(key,{...capture,artifacts:laterRows}),false);
 const [saved]=db.days(key,[day]);
 assert.equal(saved.complete,true);
 assert.deepEqual(saved.artifacts[0].browserObservation.tables,[[header,line(12)]]);
 assert.throws(()=>db.days(key,['2026-04-31']));
 assert.equal(db.saveDay(key,{...capture,artifacts:[file([line(36)],'2026-02-01T12:00:00Z')]}),false);
});

test('all three sites reuse four dates and fetch only the missing day when Shanghai crosses midnight',t=>{
 const {db}=fixture(t);
 const now=Date.parse('2026-03-01T15:59:59.999Z');
 const before=recentReportDays(now),after=recentReportDays(now+1);
 assert.deepEqual(before,['2026-02-28','2026-02-27','2026-02-26','2026-02-25','2026-02-24']);
 assert.deepEqual(after,['2026-03-01',...before.slice(0,4)]);
 for(const base of reportSites){
  const site={...base,revision:2,executorId:base.id,executorRevision:2};
  const sync=(days,category='花洒')=>createReportSync(db,site,'花洒市场调研',category,days);
  const daily=day=>({
   scopeHash:day.replaceAll('-','').padStart(64,'0'),evidence:base.endpoint,
   browserObservation:{siteId:site.id,siteRevision:2,supervised:true,snapshotId:'batch-'+day,observedAt:new Date(now).toISOString(),
    tables:[[['商品名称','统计日期','销量'],line(20,'花洒',day)]],citations:[{table:1,row:1}]}
  });
  assert.deepEqual(sync(before).missing(),before);
  assert.equal(sync(before).commit(before.map(daily),true).counts.inserted,5);
  assert.deepEqual(sync(before).missing(),[]);
  const next=sync(after);
  assert.equal(next.priorArtifacts().length,4);
  assert.deepEqual(next.missing(),['2026-03-01']);
  assert.equal(next.commit(next.missing().map(daily),true).counts.inserted,1);
  assert.deepEqual(sync(after).priorArtifacts().map(f=>f.browserObservation.tables[0][1][1]),after);
  assert.deepEqual(sync(after,'水龙头').missing(),after);
 }
});
