import {randomUUID} from 'node:crypto';
import {lstatSync} from 'node:fs';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import path from 'node:path';
import {selectionOwnerId} from '../public/employee-categories.js';
import {createResourcePool} from './runtime/resources.js';
import {createPlatform} from './platform.js';
export async function createWorkspaceManager(root,{factory=createPlatform,resources=createResourcePool()}={}){
 await mkdir(root,{recursive:true});const file=path.join(root,'workspaces.json');let rows;
 try{rows=JSON.parse(await readFile(file,'utf8'));if(!Array.isArray(rows)||!rows.some(x=>x.id==='default'))throw new Error('工作空间目录格式错误');}catch(e){if(e.code!=='ENOENT')throw e;rows=[{id:'default',name:'我的工作空间',revision:1,createdAt:new Date().toISOString()}];await writeFile(file,JSON.stringify(rows));}
 const platforms=new Map(),moving=new Set();let chain=Promise.resolve();
 const find=id=>{const row=rows.find(w=>w.id===id);if(!row||row.deletedAt||moving.has(id))throw Object.assign(new Error(row?'工作空间已删除':'工作空间不存在'),{status:404});return row;};
 const get=async(id='default')=>{find(id);if(!platforms.has(id)){const loading=factory(id==='default'?root:path.join(root,'workspaces',id),{resources,workspace:()=>structuredClone(find(id))}).catch(e=>{platforms.delete(id);throw e;});platforms.set(id,loading);}return platforms.get(id);};
 // Internal startup path only. Never let a caller choose an arbitrary directory.
 const sofiaName='索菲亚全屋定制';
 function ensureSofia(){return saveRow(null,{name:sofiaName},true);}
 function save(id,input){return saveRow(id,input,false);}
 async function saveRow(id,input,provisionSofia){
  const op=chain.then(async()=>{
   if(provisionSofia){
    const old=rows.find(row=>row.id==='sofia');
    if(old)return old.deletedAt?null:structuredClone(old);
    if(rows.some(row=>row.name?.trim()===sofiaName)||rows.filter(row=>!row.deletedAt).length>=20)return null;
    // A leftover or linked directory is not an invitation to attach its files.
    const base=path.join(root,'workspaces');
    const parent=lstatSync(base,{throwIfNoEntry:false});
    if(parent&&!parent.isDirectory()||lstatSync(path.join(base,'sofia'),{throwIfNoEntry:false}))return null;
   }
   const old=id?find(id):null;
   if(old&&old.revision!==input.revision)throw new Error('工作空间已更新，请重新打开');
   const name=String(input.name||'').trim();
   if(!name||name.length>60)throw new Error('名称需为 1–60 字');
   if(rows.some(w=>!w.deletedAt&&w.id!==id&&w.name===name))throw new Error('已存在同名工作空间');
   if(!old&&rows.filter(w=>!w.deletedAt).length>=20)throw new Error('最多创建 20 个工作空间');
   // The directory is the authority. Neither the display name nor task data grants a role.
   const bindings=input.employeeBindings===undefined?old?.employeeBindings||[]:input.employeeBindings;
   if(!Array.isArray(bindings)||bindings.length>1||bindings.some(key=>key!==selectionOwnerId))
    throw new Error('工作空间专属岗位无效');
   if(bindings.some(key=>rows.some(w=>!w.deletedAt&&w.id!==id&&w.employeeBindings?.includes(key))))
    throw new Error('这位专属员工已绑定其他工作空间，请先在原空间解除绑定');
   const changed=JSON.stringify(old?.employeeBindings||[])!==JSON.stringify(bindings);
   const row={id:provisionSofia?'sofia':old?.id||randomUUID(),name,revision:(old?.revision||0)+1,createdAt:old?.createdAt||new Date().toISOString(),
    employeeBindings:[...bindings],bindingRevision:(old?.bindingRevision||0)+Number(changed)};
   const next=old?rows.map(w=>w.id===id?row:w):[...rows,row];
   await writeFile(file+'.tmp',JSON.stringify(next));await rename(file+'.tmp',file);
   rows=next;return structuredClone(row);
  });
  chain=op.catch(()=>{});return op;
 }
 // A workspace may not be archived midway through a studio read or save.
 function withActiveWorkspace(id,work){
  const op=chain.then(async()=>{await get(id);return work();});
  chain=op.catch(()=>{});
  return op;
 }
 function move(id,input,restore=false){
  const op=chain.then(async()=>{
   if(id==='default')throw Error('默认空间保留，用于恢复其他工作空间。');
   const old=rows.find(w=>w.id===id);
   if(!old||!!old.deletedAt!==restore||old.revision!==input.revision)
    throw Object.assign(Error('工作空间已变化，请重新打开列表。'),{status:409});
   const row={...old,revision:old.revision+1};
   let platform,rollback;
   if(restore){
    const active=rows.filter(w=>!w.deletedAt);
    if(active.length>=20)throw Error('工作空间数量已达上限，请先删除不用的空间。');
    if(active.some(w=>w.name===old.name))throw Error('已有同名工作空间，请先改名。');
    if(old.employeeBindings?.some(key=>active.some(w=>w.employeeBindings?.includes(key))))
     throw Error('该空间的专属员工已绑定其他空间，请先解除绑定。');
    delete row.deletedAt;
   }else{
    platform=await get(id);
    if(platform.suspendForRemoval)rollback=await platform.suspendForRemoval();
    else platform.records?.checkWorkspace();
    moving.add(id);
    row.deletedAt=new Date().toISOString();
   }
   const next=rows.map(w=>w.id===id?row:w);
   try{
    await writeFile(file+'.tmp',JSON.stringify(next));await rename(file+'.tmp',file);
    rows=next;
   }catch(err){rollback?.();throw err;}
   finally{moving.delete(id);}
   if(!restore){
    platforms.delete(id);
    await platform.closeBrowser?.();
    await platform.close?.();
   }else await get(id);
   return structuredClone(row);
  });
  chain=op.catch(()=>{});return op;
 }
 // Serialize with directory changes. A name alone must never grant access.
 function importMuyajuModels(){
  const op=chain.then(async()=>{
   const target=rows.find(w=>!w.deletedAt&&w.id!=='default'&&w.name==='慕雅居'&&w.employeeBindings?.includes(selectionOwnerId));
   if(!target)return {status:'unbound',chat:0,image:0,skipped:0};
   const [source,destination]=await Promise.all([get('default'),get(target.id)]);
   return destination.addModelProfiles(source.modelProfiles());
  });
  chain=op.catch(()=>{});
  return op;
 }
 // Resume persisted jobs in all workspaces; data and configuration stay in separate files.
 for(const row of rows)if(!row.deletedAt)await get(row.id);
 // Schedule each workspace independently. A slow provider in one workspace
 // cannot prevent the next tick in another, nor overlap its own in-flight pump.
 const active=new Map();
 function launch(lane,work){
  const batch=[];
  for(const [id,ready] of platforms){
   const key=lane+'/'+id;
   if(active.has(key)||moving.has(id))continue;
   const p=ready.then(platform=>work(platform)).finally(()=>active.delete(key));
   active.set(key,p);batch.push(p);
  }
  return Promise.allSettled(batch).then(results=>{
   const failure=results.find(r=>r.status==='rejected');
   if(failure)throw failure.reason;
  });
 }
 return {
  list:()=>structuredClone(rows.filter(w=>!w.deletedAt)),deleted:()=>structuredClone(rows.filter(w=>w.deletedAt)),
  remove:(id,input)=>move(id,input),restore:(id,input)=>move(id,input,true),get,save,importMuyajuModels,ensureSofia,withActiveWorkspace,
  pumpImages:()=>launch('image',p=>p.images.pump()),
  pumpInitiatives:()=>launch('initiative',p=>p.initiative.pump()),
  pump:options=>launch('work',p=>p.pump(options)),
  async drain(){await Promise.allSettled([...active.values()]);},
  async close(){
   await Promise.allSettled([...active.values()]);
   await Promise.all([...platforms.values()].map(async ready=>(await ready).close?.()));
  }
 };
}

// Explicit startup option only. Run before accepting requests, using the normal directory checks.
export async function ensureMuyajuWorkspace(manager){
 const name='慕雅居';
 const existing=manager.list().find(w=>w.name===name);
 if(!existing&&manager.deleted?.().some(w=>w.name===name))return null;
 const workspace=existing?.employeeBindings?.includes(selectionOwnerId)
  ?existing
  :await manager.save(existing?.id??null,{name,revision:existing?.revision,employeeBindings:[selectionOwnerId]});
 await manager.get(workspace.id);
 return workspace;
}
