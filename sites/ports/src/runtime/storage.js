// Sites adapter. The outer Worker commits all changed virtual files in one
// fenced transaction. Never initialize over SQLite files or a missing snapshot.
import {createHash, randomUUID} from 'node:crypto';
import {lstatSync, readFileSync, existsSync, writeFileSync, renameSync} from 'node:fs';
import {join} from 'node:path';

const digest=text=>createHash('sha256').update(text).digest('hex');
const conflict=message=>Object.assign(Error(message),{status:409,code:'RUNTIME_CONFLICT'});
const mode=()=> '站点云存储';
function read(file){
 if(!existsSync(file))return null;
 if(!lstatSync(file).isFile())throw conflict('运行库路径无效');
 return readFileSync(file,'utf8');
}
function atomic(file,text) {
 const tmp=file+'.'+randomUUID()+'.tmp';
 writeFileSync(tmp,text,{mode:0o600,flag:'wx'});
 renameSync(tmp,file);
}

export function reportInventory(directory){
 const text=read(join(directory,'reports.sqlite.json'));
 if(text===null)return {present:false};
 const {rows,captures,days,paths}=JSON.parse(text);
 return {present:true,counts:{report_rows:rows.length,report_captures:captures.length,
  daily_reports:days.length,report_paths:Object.keys(paths).length},
  completeDays:days.filter(day=>day.complete).length,hash:digest(text)};
}

export function openRuntimeStorage(directory,{clock=Date.now}={}){
 const file=join(directory,'platform.json'),metaFile=join(directory,'site-runtime.json');
 if(['runtime-primary.json','runtime.sqlite'].some(name=>existsSync(join(directory,name))))
  throw conflict('请先核对旧版运行库，站点不自动覆盖本地工作空间');
 let snapshot=read(file),metadata=read(metaFile);
 const owner=randomUUID();
 let closed=false;
 const initial=metadata===null?{format:1,seq:0,hash:null,metrics:[],leases:[],usage:{rows:[],events:[],health:[]}}:JSON.parse(metadata);
 if(initial?.format!==1||!Number.isSafeInteger(initial.seq)||!Array.isArray(initial.metrics)||
    !Array.isArray(initial.leases)||!Array.isArray(initial.usage?.rows)||!Array.isArray(initial.usage?.events)||
    !Array.isArray(initial.usage?.health))throw conflict('站点运行库格式无效');
 if(initial.seq>0&&(snapshot===null||digest(snapshot)!==initial.hash))throw conflict('平台快照缺失或校验失败，请先核对备份');
 if(snapshot!==null&&(!initial.seq||!initial.hash))throw conflict('平台快照缺少站点对账信息，已阻止自动覆盖');
 const guard=()=>{if(closed)throw conflict('工作空间已关闭，请重新打开');};
 function fence(){
  guard();
  if(read(metaFile)!==metadata||read(file)!==snapshot)throw conflict('工作空间已更新，请刷新后重试');
 }
 function persist(){
  const next=JSON.stringify(initial);
  if(next===metadata)return;
  atomic(metaFile,next);metadata=next;
 }
 function transaction(key,fn){
  fence();
  const data=structuredClone(initial[key]);
  const out=fn(data);
  const original=initial[key];
  initial[key]=data;
  try{persist();}catch(error){initial[key]=original;throw error;}
  return out;
 }
 const inspect=(key,fn)=>{guard();return fn(initial[key]);};
 function load(){
  guard();
  if(snapshot===null)return;
  const value=JSON.parse(snapshot);
  if(!value||typeof value!=='object'||Array.isArray(value))throw conflict('运行库格式错误');
  return value;
 }
 function metric(kind,value,goalId=null){
  if(!Number.isFinite(value)||value<0)return;
  initial.metrics.push({kind,value,goalId,at:clock()});
  if(initial.metrics.length>1024)initial.metrics.splice(0,initial.metrics.length-1024);
 }
 function stats(){
  guard();
  const groups=new Map();
  for(const {kind,value} of initial.metrics){
   if(!groups.has(kind))groups.set(kind,[]);
   groups.get(kind).push(value);
  }
  const samples=Object.fromEntries([...groups].map(([kind,values])=>{
   values.sort((a,b)=>a-b);
   const pct=ratio=>Math.round(values[Math.ceil(ratio*values.length)-1]*100)/100;
   return [kind,{count:values.length,p50:pct(.5),p95:pct(.95),max:pct(1)}];
  }));
  return {samples,first:initial.metrics[0]?.at??null,last:initial.metrics.at(-1)?.at??null,
   allocatedBytes:Buffer.byteLength(snapshot||'')+Buffer.byteLength(metadata||'')};
 }
 function save(state,{waited}={}){
  guard();
  const started=clock(),text=JSON.stringify(state);
  if(text===snapshot)return false;
  fence();
  const previous={seq:initial.seq,hash:initial.hash};
  initial.seq++;
  initial.hash=digest(text);
  metric('transaction_wait_ms',waited);
  metric('write_bytes',Buffer.byteLength(text));
  metric('write_ms',clock()-started);
  try{
   atomic(file,text);
   persist();
   snapshot=text;
  }catch(error){
   Object.assign(initial,previous);
   closed=true;
   throw error;
  }
  return true;
 }
 function verify(){
  fence();
  if(!snapshot||digest(snapshot)!==initial.hash)throw conflict('运行库快照未建立或校验失败');
  const data=load(),goals=data.goals||[];
  return {mode:mode(),seq:initial.seq,hash:initial.hash,goals:goals.length,
   pending:goals.filter(g=>!['completed','cancelled'].includes(g.stage)).length,
   citations:goals.reduce((total,g)=>total+(g.artifacts||[]).reduce((n,a)=>n+(a.citations?.length||0),0),0),
   reports:reportInventory(directory),runs:data.runs?.length||0,
   artifacts:goals.reduce((sum,g)=>sum+(g.artifacts?.length||0),0)};
 }
 return {clock,owner,guard,load,save,inspect,transaction,metric,stats,verify,mode,close:()=>{closed=true;}};
}
