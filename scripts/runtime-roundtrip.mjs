// 独立验收。所有文件仅写入新建的临时目录，不读取用户的工作台数据。
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'.');
const version=JSON.parse(await readFile(join(root,'package.json'),'utf8')).version;
assert.equal(version,'0.57.13');
globalThis.fetch=()=>{throw Error('Offline verification only');};
const load=path=>import(pathToFileURL(join(root,path)));
const {openRuntimeStorage,reportInventory}=await load('src/runtime/storage.js');
const {createReportStore}=await load('src/workforce/report-store.js');
const tmp=await mkdtemp(join(tmpdir(),'runtime-rehearsal-'));
const sha=v=>createHash('sha256').update(v).digest('hex');
const input={version,seed:0x574321,cycles:12,stepsPerCycle:64};
let db,seed=input.seed;
const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296);};
const data={goals:[],runs:[],imageJobs:[],config:{last:0,notes:['中文','a/b','"','\n','✅']}};
const goal=i=>({id:'g-'+i,version:1,stage:'running',execution:{revision:1},
 flow:{nodes:[{id:'n1',status:'running'},{id:'n2',status:'pending'}]},
 messages:[{text:'旧记录无编号'},{id:'legacy',text:'同编号 A'},{id:'legacy',text:'同编号 B'}],
 artifacts:[{id:'a0',body:'保留原行',citations:[{source:'offline',quote:'对照'}]}]});
for(let i=0;i<8;i++)data.goals.push(goal(i));
const stats={version,node:process.version,seed:input.seed,writes:0,reopens:0,modeChanges:0,
 comparisons:0,unchangedReportChecks:0,restoredBackupChecks:0,operations:Array(12).fill(0)};
function change(i){
 const g=data.goals[next(data.goals.length)],c=next(stats.operations.length);
 stats.operations[c]++;
 data.config.last=i;
 switch(c){
 case 0:g.messages.push({id:'msg-'+i,text:'对账 #'+i});break;
 case 1:if(g.messages.length>1)g.messages.splice(next(g.messages.length),1);break;
 case 2:g.artifacts.push({id:'a-'+i,body:'本地核验 '+i,citations:[{quote:'索引#'+i}]});break;
 case 3:if(g.artifacts.length)g.artifacts.splice(next(g.artifacts.length),1);break;
 case 4:data.goals.reverse();g.messages.reverse();break;
 case 5:g.version++;g.execution.revision++;g.flow.nodes[1].status=i%2?'succeeded':'running';break;
 case 6:data.runs.unshift({id:'run-'+i,goalId:g.id,reportCheckpoints:[{observed:i}]});break;
 case 7:data.runs.splice(0,next(3)+1);break;
 case 8:data.imageJobs.unshift({id:'img-'+i,goalId:g.id,status:'pending'});break;
 case 9:data.imageJobs.pop();break;
 case 10:if(data.goals.length<16)data.goals.unshift(goal(i+100));break;
 case 11:if(data.goals.length>3)data.goals.splice(next(data.goals.length),1);break;
 }
}
function reopen(offline=false){
 db?.close();db=openRuntimeStorage(tmp,{offline});stats.reopens++;
}
const compare=()=>{assert.equal(JSON.stringify(db.load()),JSON.stringify(data));stats.comparisons++;};
try{
 const reports=join(tmp,'reports.sqlite'),store=createReportStore(reports);
 for(let i=1;i<=5;i++){
  const day='2026-01-0'+i,key=sha('key'+i),scopeHash=sha('lab');
  const capture={sourceKey:key,scopeHash,day,complete:true,artifacts:[{scopeHash,
   evidence:'https://sycm.taobao.com/mc/free/search_rank?dateRange='+day+'%7C'+day+'&dateType=day',
   browserObservation:{supervised:true,siteId:'agent-browser-sycm',siteRevision:2,
   snapshotId:'isolation-'+i,observedAt:day+'T10:00:00.000Z',tables:[[['搜索关键词','日期','搜索人气'],['对账项'+i,day,String(i)]]]}}]};
  store.save(key,capture);assert.equal(store.saveDay(sha('local'),capture),true);
 }
 const inventory=reportInventory(tmp),digest=sha(await readFile(reports));
 assert.equal(inventory.completeDays,5);
 assert.equal(inventory.counts.report_rows,5);
 const jsonFile=join(tmp,'platform.json');
 reopen();db.save(data);compare();
 let baseline;
 for(let cycle=0;cycle<input.cycles;cycle++){
  reopen(true);
  const mode=cycle%2?'shadow':'sqlite';
  const cut=db.switchMode(mode);
  stats.modeChanges++;
  assert.equal(cut.mode,mode);assert.deepEqual(cut.reports,inventory);compare();
  const backup=openRuntimeStorage(cut.backupDir);
  try{assert.equal(JSON.stringify(backup.load()),JSON.stringify(data));backup.verify();stats.restoredBackupChecks++;}
  finally{backup.close();}
  assert.equal(await readFile(jsonFile,'utf8'),JSON.stringify(data));baseline=sha(await readFile(jsonFile));
  reopen();compare();
  for(let k=1;k<=input.stepsPerCycle;k++){
   change(cycle*input.stepsPerCycle+k);
   assert.equal(await db.save(data,{asyncFile:k%2===1}),true);
   stats.writes++;
   if(k%16===0)reopen();
   compare();
  }
  if(mode==='sqlite')assert.equal(sha(await readFile(jsonFile)),baseline);
  else assert.equal(await readFile(jsonFile,'utf8'),JSON.stringify(data));
  assert.deepEqual(db.verify().reports,inventory);
  assert.equal(sha(await readFile(reports)),digest);
  stats.unchangedReportChecks++;
 }
 assert(stats.operations.every(n=>n>0));
 reopen();compare();
 assert.equal(db.mode(),'shadow');
 assert.equal(await readFile(jsonFile,'utf8'),JSON.stringify(data));
 console.log(JSON.stringify({...stats,finalStateHash:sha(JSON.stringify(data)),passed:true},null,2));
}finally{
 db?.close();await rm(tmp,{recursive:true,force:true});
}
