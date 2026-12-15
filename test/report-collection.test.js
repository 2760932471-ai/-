import assert from 'node:assert/strict';
import test from 'node:test';
import {collectReportArtifacts} from '../src/workforce/report-collection.js';
import {analysisEvidence} from '../src/workforce/selection-analysis.js';

const site={id:'agent-browser-sycm',name:'生意参谋',endpoint:'https://sycm.taobao.com/',revision:2};
const sessionId='session',url=site.endpoint+'mc/free/search_rank',title='生意参谋 · 搜索排行';
const header=['搜索词','搜索人数'],row=n=>['花洒 '+n,String(480+n)];
function batch(i,numbers,options={}){
 const tables=[[header,...numbers.map(row)]];
 return {sessionId,scanId:1,snapshotId:'s'+i,observedAt:new Date(1700000000000+i*1000).toISOString(),
  url,title,tables,controls:[],blocked:'',text:tables[0].map(c=>c.join('\t')).join('\n'),
  monitor:{atEnd:i>=2},scroll:{report:true,up:i>0,down:i<2,position:i*600},...options};
}
const cite=(p,t=1,r=1)=>[p,[{table:t,row:r,quote:p.tables[t-1][r].join('\t')}]];
const collect=(pages,refs,stop)=>collectReportArtifacts({pages,used:new Map(refs),sessionId,site,stop});

test('scrolling retains overlapping batches, original row locations and only the verified citations',()=>{
 const first=batch(0,[1,2,3]),second=batch(1,[3,4]),last=batch(2,[4,5]);
 second.tables.unshift([['商品','销量'],['另一张表','100']]);
 const {artifacts,gap}=collect([first,second,last],[cite(last,1,2),cite(second,2)]);
 assert.equal(gap,'');
 assert.equal(artifacts.length,1);
 const file=artifacts[0],data=file.browserObservation;
 assert.deepEqual(data.tables,[[header,...[1,2,3,4,5].map(row)]]);
 assert.equal(file.body,data.tables[0].map(r=>r.join('\t')).join('\n'));
 assert.deepEqual(data.batches.map(b=>b.rows),[[1,2,3],[3,4],[4,5]]);
 assert.deepEqual(data.batches.map(b=>b.snapshotId),['s0','s1','s2']);
 assert.deepEqual(data.citations,[
  {table:1,row:3,snapshotId:'s1',observedAt:second.observedAt,sourceTable:2,sourceRow:1},
  {table:1,row:5,snapshotId:'s2',observedAt:last.observedAt,sourceTable:1,sourceRow:2}
 ]);
 assert.deepEqual(data.quotes,[row(3).join('\t'),row(5).join('\t')]);
 for(const b of data.batches){
  const page=[first,second,last].find(p=>p.snapshotId===b.snapshotId);
  assert.equal(b.observedAt,page.observedAt);
  assert.deepEqual(b.rows.map(i=>data.tables[0][i]),page.tables[b.table-1].slice(1));
 }
 assert.doesNotMatch(JSON.stringify(file),/另一张表/);
});

test('identity and continuity are required even when the original route reappears',()=>{
 for(const change of [{sessionId:'other'},{scanId:2},{title:'市场排行'},{url:site.endpoint+'mc/mq/search_analyze.htm'},
  {url:'https://other.test/mc/free/search_rank'},{tables:[[['关键词','销量'],row(99)]]},{blocked:'登录'}]){
  const first=batch(0,[1]),other=batch(1,[99],change),last=batch(2,[3]);
  const {artifacts,gap}=collect([first,other,last],[cite(first)]);
  assert.deepEqual(artifacts[0].browserObservation.tables,[[header,row(1)]]);
  assert.match(gap,/末尾/);
 }
 const foreign=batch(0,[1],{url:'https://other.test/'});
 assert.throws(()=>collect([foreign],[cite(foreign)]),/不匹配/);
});

test('a separate table with identical columns cannot become evidence for its neighbour',()=>{
 const pages=[0,1,2].map(i=>batch(i,[i+1]));
 for(const p of pages)p.tables.push([header,row(99)]);
 const {artifacts}=collect(pages,[cite(pages[1])]);
 assert.deepEqual(artifacts[0].browserObservation.tables,[[header,row(1),row(2),row(3)]]);
});

test('the same canonical URL cannot merge two filter scopes',()=>{
 const a=batch(0,[1],{scopeHash:'a'}),b=batch(1,[2],{scopeHash:'b'}),c=batch(2,[3],{scopeHash:'b'});
 const {artifacts}=collect([a,b,c],[cite(a),cite(c)]);
 assert.deepEqual(artifacts.map(a=>a.scopeHash),['a','b']);
 assert.deepEqual(artifacts.map(a=>a.browserObservation.tables[0]),[[header,row(1)],[header,row(2),row(3)]]);
});

test('a short table keeps the original artifact and a menu scroll cannot merge unrelated data',()=>{
 const page=batch(0,[1,2],{scroll:{report:true,up:false,down:false,position:0},monitor:{atEnd:true}});
 const {artifacts,gap}=collect([page],[cite(page,1,2)]);
 assert.equal(gap,'');
 assert.deepEqual(artifacts,[{title,evidence:url,body:page.text,scope:'仅本次页面可见的业务表格',
  browserObservation:{sessionId,snapshotId:page.snapshotId,observedAt:page.observedAt,supervised:true,
   siteId:site.id,siteName:site.name,siteRevision:2,tables:page.tables,citations:[{table:1,row:2}],quotes:[row(2).join('\t')]}}]);
 const menu=batch(1,[99],{scroll:{up:true,down:true,position:600}});
 delete page.scroll;
 assert.deepEqual(collect([page,menu],[cite(page,1,2)]).artifacts,artifacts);
});

test('a missing scrollbar alone cannot prove that the report was read to its end',()=>{
 const a=batch(0,[1]),b=batch(1,[2],{scroll:{report:true,down:false,up:true},monitor:{atEnd:false,coverage:'尚未核对分页。'}});
 assert.match(collect([a,b],[cite(a)]).gap,/尚未核对分页/);
 delete b.monitor;
 assert.match(collect([a,b],[cite(a)]).gap,/末尾/);
 b.monitor={atEnd:true,coverage:'已到本次可见表末尾。'};
 b.scroll.more=true;
 assert.match(collect([a,b],[cite(a)]).gap,/更多/);
 b.scroll.more=false;
 const {artifacts,gap}=collect([a,b],[cite(a)]);
 assert.equal(gap,'');
 assert.match(artifacts[0].scope,/已到本次可见表末尾/);
});

test('a current connector with an unconfirmed report pane cannot infer coverage from menu scrolls',()=>{
 const sample={scopeHash:'scope',scroll:{up:true,down:false},monitor:{atEnd:false,coverage:'未确认报表区域。'}};
 const a=batch(0,[1],sample),b=batch(1,[2],sample);
 const {artifacts,gap}=collect([a,b],[cite(a)]);
 assert.match(gap,/未确认报表区域/);
 assert.deepEqual(artifacts[0].browserObservation.tables,[[header,row(1)]]);
});

test('stops, clipping and unread pagination remain explicit even with usable rows',()=>{
 const page=batch(0,[1],{scroll:{report:true,truncated:true,down:false,up:false},controls:[{label:'下一页'}]});
 const {artifacts,gap}=collect([page],[cite(page)],'已达到时长上限。');
 for(const message of [gap,artifacts[0].scope]){
  assert.match(message,/时长上限/);
  assert.match(message,/截断/);
  assert.match(message,/末尾/);
 }
 assert.equal(analysisEvidence({observations:artifacts}).length,1);
});

test('selection input clips quoted CSV without dropping the last observed rows from the saved table',()=>{
 const pages=Array.from({length:40},(_,i)=>batch(i,Array.from({length:24},(_,n)=>24*i+n+1)));
 const {artifacts,gap}=collect(pages,[cite(pages[0])]);
 const [source]=analysisEvidence({observations:artifacts});
 assert.equal(source.truncated,true);
 assert.doesNotMatch(source.text,/花洒 960/);
 assert.match(artifacts[0].body,/花洒 960/);
 assert.equal(artifacts[0].browserObservation.tables[0].length,961);
 assert.match(gap,/12000/);
 assert.match(artifacts[0].scope,/保存 960 行/);
});

test('a visible bottom cannot certify a table that opened midway down',()=>{
 const last=batch(2,[25,26]);
 const {artifacts,gap,readGap}=collect([last],[cite(last)]);
 assert.match(gap,/未核实上方/);
 assert.equal(gap,readGap);
 assert.equal(artifacts[0].browserObservation.tables[0].length,3);
});
