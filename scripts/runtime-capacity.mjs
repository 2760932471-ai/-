// A repeatable single-host load probe. Timers stand in for external latency.
// No application directories, customer files or remote services are used.
import {mkdtemp,mkdir,rm,writeFile,readFile,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as serviceTime} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {openRuntimeStorage} from '../src/runtime/storage.js';
import {createResourcePool} from '../src/runtime/resources.js';
import {trackMission} from '../src/runtime/mission.js';

const types=[
 {id:'report',work:[['browser',14],['model',22],['model',10]],size:64*1024},
 {id:'short',work:[['model',5]],size:512},
 {id:'image',work:[['image',20]],size:512},
 {id:'initiative',work:[['model',8],['browser',10]],size:1024}
];
const round=x=>Math.round(x*1000)/1000;
const pct=(list,p)=>list.length?round(list.toSorted((a,b)=>a-b)[Math.ceil(list.length*p)-1]):null;
export const distribution=list=>({count:list.length,p50:pct(list,.50),p95:pct(list,.95),max:pct(list,1)});
const state=()=>({schemaVersion:1,agents:[],requests:{},runs:[],goals:Array.from({length:10},(_,i)=>({
 id:'prior-'+i,version:1,mode:'flow',stage:'completed',text:'read only',messages:[],
 artifacts:[{id:'archived-'+i,body:'x'.repeat(32*1024)}]}))});

async function open(dir,mode,id){
 await mkdir(dir);
 const file=join(dir,'platform.json');
 let snapshot=state();
 const legacy=mode==='json-0.56.7';
 let runtime;
 if(legacy)await writeFile(file,JSON.stringify(snapshot));
 else{
  for(const g of snapshot.goals)trackMission(g,{id});
  const seed=openRuntimeStorage(dir,{offline:true});
  try{seed.save(snapshot);seed.switchMode(mode);}finally{seed.close();}
  runtime=openRuntimeStorage(dir);
  runtime.db.exec('DELETE FROM metrics');
 }
 const expected=new Set(),elapsed=[];
 let bytes=0,chain=Promise.resolve();
 return {
  commit:(job,spec,index)=>{
   const t=performance.now();
   chain=chain.then(async()=>{
    const copy=structuredClone(snapshot);
    let g=copy.goals.find(g=>g.id===job);
    if(!g){
     g={id:job,version:1,stage:'draft',mode:'flow',text:spec.id,messages:[],artifacts:[],
      flow:{status:'running',nodes:[{id:'work',title:spec.id,capability:'analysis.reason',status:'running',artifactIds:[]}]}};
     copy.goals.push(g);
    }
    const step=g.flow.nodes[0];
    const runId=job+'/'+index;
    step.runId=runId;expected.add(runId);
    copy.runs.push({id:runId,goalId:job,status:'succeeded'});
    g.messages.push({id:runId,role:'agent',text:'receipt'});
    if(index===spec.work.length-1){
     step.status='succeeded';step.artifactIds=[job];g.flow.status='succeeded';g.stage='review';
     g.artifacts.push({id:job,runId,version:1,body:'x'.repeat(spec.size)});
    }
    if(legacy){
     const data=JSON.stringify(copy);
     bytes+=Buffer.byteLength(data);
     await writeFile(file+'.tmp',data,{mode:0o600});
     await rename(file+'.tmp',file);
    }else{
     const prior=new Map(snapshot.goals.map(row=>[row.id,row]));
     for(const row of copy.goals)trackMission(row,{id},prior.get(row.id));
     await runtime.save(copy,{asyncFile:true});
    }
    snapshot=copy;elapsed.push(performance.now()-t);
   });
   return chain;
  },
  async verify(){
   await chain;
   if(runtime){
    bytes=runtime.db.prepare("SELECT sum(value) n FROM metrics WHERE kind='write_bytes'").get().n;
    runtime.verify();
    runtime.close();runtime=openRuntimeStorage(dir);
   }
   const stored=runtime?runtime.load():JSON.parse(await readFile(file,'utf8'));
   if(JSON.stringify(snapshot)!==JSON.stringify(stored)||stored.runs.length!==expected.size||
     !stored.runs.every(r=>expected.delete(r.id))||expected.size)throw Error('压力测试未能逐项对账');
   return {bytes,elapsed};
  },
  close(){runtime?.close();}
 };
}
async function bench(mode,spaces,parallel,cycles){
 const root=await mkdtemp(join(tmpdir(),'runtime-probe-'));
 const pool=createResourcePool(),stores=[],records=[],queues=[];
 try{
  for(let id=0;id<spaces;id++)stores.push(await open(join(root,String(id)),mode,id));
  const start=performance.now();
  await Promise.all(stores.map(async(store,id)=>{
   const entries=Array.from({length:cycles*types.length},(_,i)=>({key:'w'+id+'-'+i,spec:types[i%types.length]}));
   async function advance(){
    while(entries.length){
     const {key,spec}=entries.shift();
     const submitted=performance.now();
     let first;
     for(const [i,[kind,delay]] of spec.work.entries()){
      await pool.run(kind,id,spec.id==='initiative',async wait=>{
       queues.push({id,kind,wait,type:spec.id});
       await serviceTime(delay);
      });
      await store.commit(key,spec,i);
      if(first===undefined&&(spec.id!=='report'||i>0))first=performance.now()-submitted;
     }
     records.push({id,type:spec.id,first,time:performance.now()-submitted});
    }
   }
   await Promise.all(Array.from({length:parallel},advance));
  }));
  const duration=performance.now()-start,verified=await Promise.all(stores.map(s=>s.verify()));
  return {mode,spaces,parallel,jobs:records.length,verified:true,duration:round(duration),
   jobsPerSecond:round(records.length*1000/duration),bytes:verified.reduce((n,r)=>n+r.bytes,0),
   writes:distribution(verified.flatMap(v=>v.elapsed)),queue:distribution(queues.map(q=>q.wait)),
   slowestSpaceP95:Math.max(...stores.map((_,id)=>pct(queues.filter(q=>q.id===id).map(q=>q.wait),.95))),
   perSpace:stores.map((_,id)=>({id,jobsPerSecond:round(records.filter(r=>r.id===id).length*1000/duration),
    queue:distribution(queues.filter(q=>q.id===id).map(q=>q.wait))})),
   resource:Object.fromEntries(['browser','model','image'].map(k=>[k,distribution(queues.filter(q=>q.kind===k).map(q=>q.wait))])),
   profiles:Object.fromEntries(types.map(s=>{
    const rows=records.filter(r=>r.type===s.id);
    return [s.id,{first:distribution(rows.map(x=>x.first)),duration:distribution(rows.map(x=>x.time)),
     queue:distribution(queues.filter(q=>q.type===s.id).map(q=>q.wait))}];
   }))};
 }finally{
  for(const store of stores)store.close();
  await rm(root,{recursive:true,force:true});
 }
}
export async function probe({sets=[[1,1],[4,2],[8,4]],cycles=3}={}){
 const results=[];
 for(const [spaces,parallel] of sets)for(const mode of ['json-0.56.7','shadow','sqlite'])results.push(await bench(mode,spaces,parallel,cycles));
 return {kind:'isolated-storage-and-queue-probe',node:process.version,unit:'ms',cycles,types,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(await probe(process.argv.includes('--smoke')?{sets:[[2,2]],cycles:1}:{}),null,2));
