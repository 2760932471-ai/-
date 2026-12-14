import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import path from 'node:path';
import {selectionOwnerId} from '../public/employee-categories.js';
import {createPlatform} from './platform.js';
export async function createWorkspaceManager(root,{factory=createPlatform}={}){
 await mkdir(root,{recursive:true});const file=path.join(root,'workspaces.json');let rows;
 try{rows=JSON.parse(await readFile(file,'utf8'));if(!Array.isArray(rows)||!rows.some(x=>x.id==='default'))throw new Error('工作空间目录格式错误');}catch(e){if(e.code!=='ENOENT')throw e;rows=[{id:'default',name:'我的工作空间',revision:1,createdAt:new Date().toISOString()}];await writeFile(file,JSON.stringify(rows));}
 const platforms=new Map();let chain=Promise.resolve();
 const find=id=>{const row=rows.find(w=>w.id===id);if(!row)throw Object.assign(new Error('工作空间不存在'),{status:404});return row;};
 const get=async(id='default')=>{find(id);if(!platforms.has(id)){const loading=factory(id==='default'?root:path.join(root,'workspaces',id),{workspace:()=>structuredClone(find(id))}).catch(e=>{platforms.delete(id);throw e;});platforms.set(id,loading);}return platforms.get(id);};
 async function save(id,input){
  const op=chain.then(async()=>{
   const old=id?find(id):null;
   if(old&&old.revision!==input.revision)throw new Error('工作空间已更新，请重新打开');
   const name=String(input.name||'').trim();
   if(!name||name.length>60)throw new Error('名称需为 1–60 字');
   if(rows.some(w=>w.id!==id&&w.name===name))throw new Error('已存在同名工作空间');
   if(!old&&rows.length>=20)throw new Error('最多创建 20 个工作空间');
   // The directory is the authority. Neither the display name nor task data grants a role.
   const bindings=input.employeeBindings===undefined?old?.employeeBindings||[]:input.employeeBindings;
   if(!Array.isArray(bindings)||bindings.length>1||bindings.some(key=>key!==selectionOwnerId))
    throw new Error('工作空间专属岗位无效');
   if(bindings.some(key=>rows.some(w=>w.id!==id&&w.employeeBindings?.includes(key))))
    throw new Error('这位专属员工已绑定其他工作空间，请先在原空间解除绑定');
   const changed=JSON.stringify(old?.employeeBindings||[])!==JSON.stringify(bindings);
   const row={id:old?.id||randomUUID(),name,revision:(old?.revision||0)+1,createdAt:old?.createdAt||new Date().toISOString(),
    employeeBindings:[...bindings],bindingRevision:(old?.bindingRevision||0)+Number(changed)};
   const next=old?rows.map(w=>w.id===id?row:w):[...rows,row];
   await writeFile(file+'.tmp',JSON.stringify(next));await rename(file+'.tmp',file);
   rows=next;return structuredClone(row);
  });
  chain=op.catch(()=>{});return op;
 }
 // Serialize with directory changes. A name alone must never grant access.
 function importMuyajuModels(){
  const op=chain.then(async()=>{
   const target=rows.find(w=>w.id!=='default'&&w.name==='慕雅居'&&w.employeeBindings?.includes(selectionOwnerId));
   if(!target)return {status:'unbound',chat:0,image:0,skipped:0};
   const [source,destination]=await Promise.all([get('default'),get(target.id)]);
   return destination.addModelProfiles(source.modelProfiles());
  });
  chain=op.catch(()=>{});
  return op;
 }
 // Resume persisted jobs in all workspaces; data and configuration stay in separate files.
 for(const row of rows)await get(row.id);
 return {
  list:()=>structuredClone(rows),get,save,importMuyajuModels,
  async pumpImages(){await Promise.all([...platforms.values()].map(async p=>(await p).images.pump()));},
  pumpInitiatives:()=>Promise.all([...platforms.values()].map(async p=>(await p).initiative.pump())),
  async pump(options){
   const results=await Promise.allSettled([...platforms.values()].map(async p=>(await p).pump(options)));
   const failure=results.find(r=>r.status==='rejected');
   if(failure)throw failure.reason;
  }
 };
}

// Explicit startup option only. Run before accepting requests, using the normal directory checks.
export async function ensureMuyajuWorkspace(manager){
 const name='慕雅居';
 const existing=manager.list().find(w=>w.name===name);
 const workspace=existing?.employeeBindings?.includes(selectionOwnerId)
  ?existing
  :await manager.save(existing?.id??null,{name,revision:existing?.revision,employeeBindings:[selectionOwnerId]});
 await manager.get(workspace.id);
 return workspace;
}
