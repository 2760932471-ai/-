// Single-writer workspace store. reports.sqlite has a separate lifecycle.
// JSON remains authoritative until an offline, verified per-workspace cutover.
import {DatabaseSync} from 'node:sqlite';
import {sqliteRows} from '../sqlite-rows.js';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,constants,existsSync,lstatSync,fchmodSync,fsyncSync,fstatSync,openSync,readFileSync,
 renameSync,unlinkSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {open} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';

const json=value=>JSON.stringify(value);
const digest=text=>createHash('sha256').update(text).digest('hex');
const conflict=message=>Object.assign(Error(message),{status:409,code:'RUNTIME_CONFLICT'});
const schema=`
 CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS state_parts(key TEXT PRIMARY KEY, value TEXT NOT NULL, sha TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS changes(seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL,
  state_hash TEXT NOT NULL, changed INTEGER NOT NULL, bytes INTEGER NOT NULL, patch TEXT);
 CREATE TABLE IF NOT EXISTS goal_versions(goal_id TEXT, version INTEGER, revision INTEGER,
  seq INTEGER NOT NULL, stage TEXT NOT NULL, PRIMARY KEY(goal_id,version,revision));
 CREATE TABLE IF NOT EXISTS nodes(goal_id TEXT,node_id TEXT, version INTEGER, revision INTEGER,
  run_id TEXT,status TEXT NOT NULL,checkpoint TEXT, PRIMARY KEY(goal_id,node_id));
 CREATE TABLE IF NOT EXISTS leases(id TEXT PRIMARY KEY,owner TEXT NOT NULL,claim TEXT NOT NULL,
  expires INTEGER NOT NULL,attempt INTEGER NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS metrics(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,kind TEXT NOT NULL,
  value REAL NOT NULL,goal_id TEXT);
 CREATE INDEX IF NOT EXISTS metrics_type ON metrics(kind,at);
`;

function secureFile(path){
 const fd=openSync(path,constants.O_RDWR|constants.O_CREAT|(constants.O_NOFOLLOW||0),0o600);
 try{
  const stat=fstatSync(fd);
  if(!stat.isFile()||stat.nlink!==1)throw Error('运行库路径必须为独立普通文件');
  fchmodSync(fd,0o600);
 }finally{closeSync(fd);}
}
function syncDir(dir){
 if(process.platform==='win32')return;
 const fd=openSync(dir,'r');
 try{fsyncSync(fd);}finally{closeSync(fd);}
}
function atomic(path,text,dir){
 const tmp=path+'.'+randomUUID()+'.tmp';
 const fd=openSync(tmp,'wx',0o600);
 try{
  try{writeFileSync(fd,text);fsyncSync(fd);}finally{closeSync(fd);}
  renameSync(tmp,path);
  syncDir(dir);
 }catch(e){if(existsSync(tmp))unlinkSync(tmp);throw e;}
}

// Arrays keep their exact order, but a new message does not require a rewrite
// of every other goal, run or delivered file. Legacy rows without IDs are kept.
const partitioned=new Set(['goals','runs','imageJobs']);
function partition(state){
 const parts=new Map();
 const root={...state},lists=[];
 function save(key,value){parts.set(key,json(value));}
 function rows(key,values,goals=false){
  return values.map((item,i)=>{
   const name=json([key,i===0&&!item?.id?0:item?.id??i]);
   const part=parts.has(name)?json([key,item?.id,i]):name;
   let value=item;
   if(goals&&item){
    value={...item};
    for(const field of ['artifacts','messages'])if(Array.isArray(item[field])){
     value[field]=rows(part+'/'+field,item[field]);
    }
   }
   save(part,value);
   return part;
  });
 }
 for(const key of partitioned)if(Array.isArray(root[key])){
  lists.push(key);root[key]=rows(key,root[key],key==='goals');
 }
 save('root',{root,lists});
 return parts;
}
function assemble(parts){
 function read(key){
  const raw=parts.get(key);
  if(typeof raw!=='string')throw Error('运行库状态片段缺失，请从备份核对');
  return JSON.parse(raw);
 }
 const {root,lists}=read('root');
 for(const k of lists){
  root[k]=root[k].map(read);
  if(k==='goals')for(const g of root[k])for(const field of ['artifacts','messages'])
   if(Array.isArray(g?.[field]))g[field]=g[field].map(read);
 }
 return root;
}
function stateHash(hashes){
 const hash=createHash('sha256');
 for(const key of [...hashes.keys()].sort())hash.update(json([key,hashes.get(key)]));
 return hash.digest('hex');
}
function diff(before,after,oldHashes){
 const operations=[],hashes=new Map();
 let bytes=0;
 for(const [key,value] of after){
  if(before.get(key)===value){hashes.set(key,oldHashes.get(key));continue;}
  const sha=digest(value);
  hashes.set(key,sha);
  operations.push([key,value,sha]);bytes+=Buffer.byteLength(value);
 }
 for(const key of before.keys())if(!after.has(key))operations.push([key]);
 return {operations,hashes,bytes};
}

// The business report database is never opened for writing during migration.
// A sorted content checksum detects changed rows even when totals are equal.
export function reportInventory(directory){
 const filename=join(directory,'reports.sqlite');
 if(!existsSync(filename))return {present:false};
 const file=lstatSync(filename);
 if(!file.isFile()||file.nlink!==1)throw conflict('报表库路径不安全');
 const source=new DatabaseSync(filename,{readOnly:true});
 try{
  source.exec('PRAGMA query_only=ON;BEGIN');
  if(source.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw conflict('报表库完整性检查未通过');
  const names=new Set(source.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(t=>t.name));
  const hash=createHash('sha256'),counts={};
  let completeDays=0;
  for(const [name,order] of [['report_rows','id'],['report_captures','id'],['daily_reports','source,day'],['report_paths','source']]){
   if(!names.has(name))continue;
   hash.update(name);counts[name]=0;
   for(const row of sqliteRows(source.prepare('SELECT * FROM '+name+' ORDER BY '+order))){
    hash.update(json(row)+'\n');counts[name]++;
    if(name==='daily_reports'&&row.complete===1)completeDays++;
   }
  }
  return {present:true,counts,completeDays,hash:hash.digest('hex')};
 }finally{source.close();}
}

export function openRuntimeStorage(directory,{clock=Date.now,offline=false}={}){
 const file=join(directory,'platform.json'),database=join(directory,'runtime.sqlite');
 const marker=join(directory,'runtime-primary.json');
 if(existsSync(marker)&&!existsSync(database))throw conflict('运行库已切换为主库且文件缺失，请先恢复备份');
 secureFile(database);
 const db=new DatabaseSync(database);
 db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
 db.exec(schema);
 const readMeta=db.prepare('SELECT value FROM metadata WHERE key=?');
 const writeMeta=db.prepare('INSERT OR REPLACE INTO metadata VALUES(?,?)');
 const get=k=>readMeta.get(k)?.value;
 const set=(k,v)=>writeMeta.run(k,String(v));
 if(get('format')&&get('format')!=='1'){db.close();throw Error('运行库存储版本不兼容');}
 set('format',1);
 const owner=randomUUID();
 const active=()=>get('owner')===owner;
 const guard=()=>{if(!active())throw conflict('此空间已由另一个运行实例接管，请重新打开服务');};
 function exclusive(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
 }
 // An offline switch refuses a live owner. Within one process a newly
 // constructed platform supersedes a previous instance after a restart.
 // A host can recycle a PID after a crash. A Linux boot ID and the
 // process start tick prevent an unrelated live process taking its place.
 function processStart(pid){
  if(process.platform!=='linux')return '';
  try{
   const stat=readFileSync('/proc/'+pid+'/stat','utf8');
   const sinceBoot=stat.slice(stat.lastIndexOf(')')+2).split(' ')[19];
   return readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim()+'/'+sinceBoot;
  }catch{return '';}
 }
 function alive(){
  const pid=Number(get('pid'));
  if(!get('owner')||!Number.isSafeInteger(pid)||pid<1)return false;
  try{process.kill(pid,0);}catch(e){return e.code!=='ESRCH';}
  const start=processStart(pid);
  return !start||!get('processStart')||get('processStart')===start;
 }
 try{
  exclusive(()=>{
   if(alive()&&(offline||Number(get('pid'))!==process.pid))throw conflict('空间正在使用，请先停止该空间的工作台服务');
   set('owner',owner);set('pid',process.pid);set('processStart',processStart(process.pid));
  });
 }catch(e){db.close();throw e;}
 let closed=false,primary=existsSync(marker);
 function close(){
  if(closed)return;
  try{exclusive(()=>{if(active()){set('owner','');set('pid','');}});}
  finally{closed=true;db.close();}
 }
 function readParts(){
  const parts=new Map(),hashes=new Map();
  for(const row of sqliteRows(db.prepare('SELECT * FROM state_parts'))){
   if(digest(row.value)!==row.sha)throw Error('运行库片段校验失败，请从备份核对');
   parts.set(row.key,row.value);hashes.set(row.key,row.sha);
  }
  if((get('hash')||parts.size)&&get('hash')!==stateHash(hashes))throw Error('运行库摘要校验失败，请从备份核对');
  return {parts,hashes};
 }
 let cache;
 try{
  cache=readParts();
  // If power failed between exporting JSON, deleting the mode marker and
  // committing the SQLite journal, finish only a fully validated export.
  const recovering=get('exportHash');
  if(recovering&&existsSync(file)&&digest(readFileSync(file))===recovering&&
    digest(json(assemble(cache.parts)))===recovering){
   if(primary){unlinkSync(marker);syncDir(directory);primary=false;}
   finishExport();
  }
  if(!primary&&get('generation')){
   if(Number(get('seq'))!==Number(get('baseSeq')))throw conflict('缺少主库切换标记，存在未导出的增量，已阻止读取旧版状态');
   // A crash between recording intent and publishing the marker never
   // made SQLite authoritative. Cancel that intent only on exact equality.
   if(!existsSync(file)||digest(readFileSync(file))!==get('baseHash')||digest(json(assemble(cache.parts)))!==get('baseHash'))
    throw conflict('缺少主库切换标记且状态不一致，请先核对切换备份');
   finishExport();
  }
  if(primary){
   const m=JSON.parse(readFileSync(marker,'utf8'));
   if(!cache.parts.size||!m.generation||m.generation!==get('generation')||m.seq!==Number(get('baseSeq')))throw Error('运行库与切换记录不一致，请恢复同一批次的备份');
  }
 }catch(e){close();throw e;}
 function load(){
  guard();
  if(primary)return assemble(cache.parts);
  if(!existsSync(file)){
   if(cache.parts.size)throw conflict('原平台状态文件缺失，请先核对备份，已阻止重新初始化');
   return;
  }
  return JSON.parse(readFileSync(file,'utf8'));
 }
 const insert=db.prepare('INSERT OR REPLACE INTO state_parts VALUES(?,?,?)');
 const remove=db.prepare('DELETE FROM state_parts WHERE key=?');
 const saveVersion=db.prepare('INSERT OR REPLACE INTO goal_versions VALUES(?,?,?,?,?)');
 const saveNode=db.prepare('INSERT OR REPLACE INTO nodes VALUES(?,?,?,?,?,?,?)');
 const removeNodes=db.prepare('DELETE FROM nodes WHERE goal_id=?');
 function indexGoals(state,seq,operations){
  const changed=new Set(operations.map(op=>op[0]));
  const goalIds=new Set((state.goals||[]).map(g=>g.id));
  for(const g of state.goals||[]){
   if(!changed.has(json(['goals',g.id])))continue;
   const version=g.version||1,rev=g.execution?.revision||1;
   saveVersion.run(g.id,version,rev,seq,g.stage||'unknown');
   removeNodes.run(g.id);
   for(const node of g.flow?.nodes||g.tasks||[]){
    if(!node?.id)continue;
    saveNode.run(g.id,node.id,version,rev,node.runId||null,node.status||'pending',
     json({artifacts:node.artifactIds||[],resume:node.reportResumeRunId,attempts:node.attempts}));
   }
  }
  for(const [key,value] of operations)if(!value&&key!=='root'){
   const [type,id]=JSON.parse(key);
   if(type==='goals'&&!goalIds.has(id))removeNodes.run(id);
  }
 }
 const metricStmt=db.prepare('INSERT INTO metrics(at,kind,value,goal_id) VALUES(?,?,?,?)');
 function metric(kind,value,goalId=null){
  if(!Number.isFinite(value)||value<0)return;
  const r=metricStmt.run(clock(),kind,value,goalId);
  if(Number(r.lastInsertRowid)%1024===0)db.exec('DELETE FROM metrics WHERE id <= (SELECT max(id)-20000 FROM metrics)');
 }
 function stats(){
  guard();
  const groups=new Map();
  let first=null,last=null;
  for(const {kind,value,at} of sqliteRows(db.prepare('SELECT kind,value,at FROM metrics ORDER BY id DESC LIMIT 20000'))){
   if(!groups.has(kind))groups.set(kind,[]);
   groups.get(kind).push(value);first=at;last??=at;
  }
  const samples=Object.fromEntries([...groups].map(([kind,values])=>{
   values.sort((a,b)=>a-b);
   const pct=ratio=>Math.round(values[Math.ceil(ratio*values.length)-1]*100)/100;
   return [kind,{count:values.length,p50:pct(.5),p95:pct(.95),max:pct(1)}];
  }));
  const pages=db.prepare('PRAGMA page_count').get().page_count;
  const bytes=pages*db.prepare('PRAGMA page_size').get().page_size;
  return {samples,first,last,allocatedBytes:bytes};
 }
 function save(state,{asyncFile=false,waited}={}){
  guard();
  const start=performance.now();
  const parts=partition(state);
  const {operations,hashes,bytes}=diff(cache.parts,parts,cache.hashes);
  if(!operations.length&&existsSync(file))return false;
  const hash=stateHash(hashes);
  const shadow=primary?null:json(state);
  const initial=cache;
  const commit=tmp=>{
   exclusive(()=>{
    guard();
    if(cache!==initial)throw conflict('保存期间状态已更新，请重新提交');
    const seq=Number(get('seq')||0)+1;
    for(const op of operations)op.length===1?remove.run(op[0]):insert.run(...op);
    indexGoals(state,seq,operations);
    db.prepare('INSERT INTO changes VALUES(?,?,?,?,?,?,?)')
     .run(seq,clock(),primary?'primary':'shadow',hash,operations.length,bytes,primary?json(operations):null);
    set('hash',hash);set('seq',seq);
    metric('transaction_wait_ms',waited);
    metric('write_bytes',bytes+(shadow?Buffer.byteLength(shadow):0));
    // Rename only inside the writer fence. If the process exits before
    // COMMIT, next startup reconciles the shadow from authoritative JSON.
    if(tmp){renameSync(tmp,file);syncDir(directory);}
    else if(shadow)atomic(file,shadow,directory);
    metric('write_ms',performance.now()-start);
   });
   cache={parts,hashes};
   return true;
  };
  if(!shadow||!asyncFile)return commit();
  // Never await with a database transaction open. Independent spaces can
  // write and flush the larger JSON snapshots concurrently.
  return (async()=>{
   const tmp=file+'.'+randomUUID()+'.tmp';
   const fd=await open(tmp,'wx',0o600);
   try{
    try{await fd.writeFile(shadow);await fd.sync();}finally{await fd.close();}
    return commit(tmp);
   }finally{if(existsSync(tmp))unlinkSync(tmp);}
  })();
 }
 function verify(){
  guard();
  const {parts}=readParts();
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('运行库完整性检查未通过');
  if(!parts.size)throw Error('运行库尚未建立快照');
  const reconstructed=assemble(parts);
  const same=json(reconstructed)===json(load());
  if(!same)throw conflict('状态对账不符，请先用原模式启动并核对');
  const goals=reconstructed.goals||[];
  return {mode:primary?'sqlite':'shadow',seq:Number(get('seq')),hash:get('hash'),goals:goals.length,
   pending:goals.filter(g=>!['completed','cancelled'].includes(g.stage)).length,
   citations:goals.reduce((total,g)=>total+(g.artifacts||[]).reduce((n,a)=>n+(a.citations?.length||0),0),0),
   reports:reportInventory(directory),
   runs:reconstructed.runs?.length||0,artifacts:reconstructed.goals?.reduce((s,g)=>s+(g.artifacts?.length||0),0)||0};
 }
 function backup(){
  const dir=join(directory,'runtime-backups',clock()+'-'+randomUUID());
  mkdirSync(dir,{recursive:true,mode:0o700});
  if(existsSync(file))atomic(join(dir,'platform.json'),readFileSync(file),dir);
  if(existsSync(marker))atomic(join(dir,'runtime-primary.json'),readFileSync(marker),dir);
  db.exec("VACUUM INTO '"+join(dir,'runtime.sqlite').replaceAll("'","''")+"'");
  const backupDb=new DatabaseSync(join(dir,'runtime.sqlite'),{readOnly:true});
  try{if(backupDb.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('备份校验失败');}
  finally{backupDb.close();}
  return dir;
 }
 function replay(){
  const base=readFileSync(file,'utf8');
  if(digest(base)!==get('baseHash'))throw conflict('切换后原平台文件被改动，请先核对差异');
  const parts=partition(JSON.parse(base));
  let seq=Number(get('baseSeq'));
  for(const row of sqliteRows(db.prepare('SELECT seq,patch FROM changes WHERE seq>? ORDER BY seq'),seq)){
   if(row.seq!==++seq||!row.patch)throw Error('增量事件不完整，禁止回退');
   for(const [key,value,sha] of JSON.parse(row.patch)){
    if(value===undefined)parts.delete(key);
    else{if(digest(value)!==sha)throw Error('增量事件校验失败');parts.set(key,value);}
   }
  }
  const rebuilt=json(assemble(parts));
  if(seq!==Number(get('seq'))||rebuilt!==json(assemble(readParts().parts)))throw Error('回退重建结果与当前状态不一致');
  return rebuilt;
 }
 function finishExport(){
  exclusive(()=>{
   guard();db.exec('UPDATE changes SET patch=NULL WHERE patch IS NOT NULL');
   set('generation','');set('exportHash','');
  });
 }
 function switchMode(mode){
  if(!offline||!['shadow','sqlite'].includes(mode))throw Error('请使用停服迁移工具');
  const report=verify();
  if(mode===report.mode)return report;
  const backupDir=backup();
  if(mode==='sqlite'){
   const base=readFileSync(file,'utf8'),generation=randomUUID();
   exclusive(()=>{guard();set('baseSeq',report.seq);set('baseHash',digest(base));set('generation',generation);set('exportHash','');});
   atomic(marker,json({generation,seq:report.seq}),directory);
   primary=true;
  }else{
   const rebuilt=replay();
   // Keep the marker until both the rebuilt file and its directory entry are durable.
   set('exportHash',digest(rebuilt));
   atomic(file,rebuilt,directory);
   unlinkSync(marker);syncDir(directory);primary=false;
   finishExport();
  }
  const after=verify();
  if(json({...after,mode:report.mode})!==json(report))throw conflict('切换前后数据不一致，请保留备份并停止写入');
  return {...after,backupDir};
 }
 return {db,owner,clock,guard,load,save,metric,stats,verify,switchMode,close,mode:()=>primary?'sqlite':'shadow'};
}
