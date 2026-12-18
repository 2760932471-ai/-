// Use temporary workspaces and block model or browser network requests.
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const source=resolve(process.argv[2]||'.');
const version=JSON.parse(await readFile(join(source,'package.json'),'utf8')).version;
assert.equal(version,'0.57.13');
let network=0;
globalThis.fetch=async()=>{network++;throw Error('No network allowed for the offline rehearsal');};
const {createWorkspaceManager}=await import(pathToFileURL(join(source,'src/workspaces.js')));
const {openRuntimeStorage}=await import(pathToFileURL(join(source,'src/runtime/storage.js')));
const root=await mkdtemp(join(tmpdir(),'restore-spaces-'));
const start=performance.now(),count=8,jobs=4;
let mgr,workspaces;
const probe={version,node:process.version,spaces:count,uniqueGoals:count*jobs,goalSubmissions:0,discussionSubmissions:0,openChecks:0,blockedForeignReads:0,restoredMessages:0,modeChanges:0};
const requests=Array.from({length:jobs},(_,index)=>({requestId:'offline-goal-'+index,executionMode:'flow',text:'整理交接清单的目录，仅保留文本，不检索。编号 '+index}));
const memory=[];
const post=(item,round)=>({kind:'message',requestId:'repeat-message-'+round,text:'只记录交接备注 '+round+' / '+item.mark,intent:'discuss'});
async function check(){
 for(let i=0;i<count;i++){
  const p=await mgr.get(workspaces[i].id);
  const actual=p.goals();
  assert.equal(actual.length,jobs);
  assert.deepEqual(actual.map(g=>g.id).sort(),memory[i].map(g=>g.id).sort());
  for(const ref of memory[i]){
   const g=actual.find(g=>g.id===ref.id);
   assert.equal(g.version,1);
   const repeated=g.messages.filter(m=>m.role==='human'&&m.requestId?.startsWith('repeat-message-'));
   assert.deepEqual(repeated.map(m=>m.text),ref.notes);
   assert.equal(p.usage(g.id).summary.attempts,0);
   probe.openChecks++;
  }
  assert.throws(()=>p.usage(memory[(i+1)%count][0].id));
  probe.blockedForeignReads++;
 }
}
async function comments(round){
 await Promise.all(workspaces.map(async(w,i)=>{
  const p=await mgr.get(w.id);
  await Promise.all(memory[i].map(async ref=>{
   const message=post(ref,round);
   probe.discussionSubmissions+=3;
   await Promise.all([p.action(ref.id,message),p.action(ref.id,{...message})]);
   const result=await p.action(ref.id,{...message});
   assert.equal(result.messages.filter(m=>m.requestId===message.requestId).length,1);
   ref.notes.push(message.text);
  }));
 }));
}
async function switchMode(mode){
 for(let i=0;i<count;i++){
  const w=workspaces[i];
  const s=openRuntimeStorage(w.id==='default'?root:join(root,'workspaces',w.id),{offline:true});
  try{
   const before=s.verify();
   assert.equal(before.goals,jobs);
   if(i%2===1){
    s.switchMode(mode);
    probe.modeChanges++;
   }
   const after=s.verify();
   assert.equal(after.mode,i%2===1?mode:'shadow');
   assert.equal(before.hash,after.hash);
  }finally{s.close();}
 }
}
try{
 mgr=await createWorkspaceManager(root);
 for(let i=1;i<count;i++)await mgr.save(null,{name:'独立恢复核对 '+i});
 workspaces=mgr.list();
 assert.equal(workspaces.length,count);
 await Promise.all(workspaces.map(async(w,i)=>{
  const p=await mgr.get(w.id);
  memory[i]=await Promise.all(requests.map(async(req,j)=>{
   const record={...req,text:req.text+' / 工作空间 '+i};
   const [a,b]=await Promise.all([p.create(record),p.create(record)]);
   probe.goalSubmissions+=2;
   assert.equal(a.id,b.id);
   return {id:a.id,notes:[],mark:i+'-'+j};
  }));
 }));
 assert.equal(new Set(memory.flatMap(r=>r.map(t=>t.id))).size,jobs*count);
 await comments(1);
 await check(); await mgr.close();mgr=null;
 await switchMode('sqlite');
 mgr=await createWorkspaceManager(root);
 await check(); await comments(2);await check();
 await mgr.close();mgr=null;
 await switchMode('shadow');
 mgr=await createWorkspaceManager(root);await check();
 probe.restoredMessages=memory.flatMap(m=>m).flatMap(x=>x.notes).length;
 assert.equal(network,0);
 console.log(JSON.stringify({...probe,network,elapsedMs:Math.round(performance.now()-start),passed:true},null,2));
}finally{
 await mgr?.close();
 await rm(root,{force:true,recursive:true});
}
