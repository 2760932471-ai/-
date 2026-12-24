import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,rm,readFile,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {sofiaStudioRequest} from '../src/sofia-studio.js';
import {IDEAS} from '../public/sofia-assets.js';

const name='索菲亚全屋定制';
const headers={'x-workspace-id':'sofia','content-type':'application/json'};
const memory={
 favorites:[0,333],watched:[0,1,2,3],
 drafts:[{id:1,ref:333,p:1,name:'收纳',body:'参考文案',updated:'2026/12/18'}],
 reports:[{id:2,title:'客厅',cost:5.2,leads:2,valid:1}],
 extra:[{...IDEAS[0],id:333,seedId:0,b:0,platform:'小红书',title:'导入',original:'测试',
  hook:'导入',img:'',author:'手动导入',local:true,cover:'',likes:null,comments:null,days:0,topic:'设计灵感',length:'9'}]
};
async function temporary(t){
 const dir=await mkdtemp(join(tmpdir(),'sofia-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
}
const defaultRow={id:'default',name:'原空间',revision:4};
const factory=async dir=>{await mkdir(dir,{recursive:true});return {};};
async function setup(t,seed=[defaultRow]){
 const dir=await temporary(t);
 const index=join(dir,'workspaces.json');
 await writeFile(index,JSON.stringify(seed));
 const manager=await createWorkspaceManager(dir,{factory});
 const file=join(dir,'workspaces','sofia','studio.json');
 const call=(method,input,h=headers)=>sofiaStudioRequest(dir,manager,{headers:h,method},async()=>input);
 const get=()=>call('GET');
 const put=(version,m=memory)=>call('PUT',{version,memory:m});
 return {dir,index,manager,file,call,get,put};
}

test('provision Sofia only once alongside an unchanged default and bound Muyaju',async t=>{
 const {manager,dir}=await setup(t);
 const muyaju=await ensureMuyajuWorkspace(manager);
 const [a,b]=await Promise.all([manager.ensureSofia(),manager.ensureSofia()]);
 assert.equal(a.id,'sofia');assert.equal(a.name,name);assert.deepEqual(a,b);
 assert.deepEqual(manager.list(),[defaultRow,muyaju,a]);
 const updated=await manager.save(a.id,{...a,name:'我的创意空间'});
 const reopened=await createWorkspaceManager(dir,{factory});
 assert.deepEqual(await reopened.ensureSofia(),updated);
 assert.deepEqual(await ensureMuyajuWorkspace(reopened),muyaju);
 assert.deepEqual(reopened.list(),[defaultRow,muyaju,updated]);
});
test('same name, archived entry, orphan directory and full directory are untouched',async t=>{
 for(const rows of [[{id:'user-owned',name}],[{id:'old',name,deletedAt:'earlier'}],
  [{id:'sofia',name:'已归档',deletedAt:'earlier'}],
  Array.from({length:19},(_,i)=>({id:'workspace-'+i,name:'已有空间'+i}))]){
  const {manager,index}=await setup(t,[defaultRow,...rows]);
  const before=await readFile(index,'utf8');
  assert.equal(await manager.ensureSofia(),null);
  assert.equal(await readFile(index,'utf8'),before);
 }
 const {manager,dir}=await setup(t);
 await mkdir(join(dir,'workspaces','sofia'),{recursive:true});
 assert.equal(await manager.ensureSofia(),null);
});
test('GET and PUT need the active space and same-origin JSON writes',async t=>{
 const {manager,call,get,put}=await setup(t);
 await assert.rejects(get,{status:404});
 const row=await manager.ensureSofia();
 assert.deepEqual(await get(),{version:0,memory:null});
 await assert.rejects(call('GET',null,{}),{status:403});
 await assert.rejects(call('GET',null,{'x-workspace-id':'default'}),{status:403});
 await assert.rejects(call('PUT',null,{...headers,'sec-fetch-site':'cross-site'}),{status:403});
 await assert.rejects(call('PUT',null,{'x-workspace-id':'sofia'}),{status:415});
 await assert.rejects(call('POST'),{status:405});
 await put(0);
 const removed=await manager.remove(row.id,row);
 assert.equal(await manager.ensureSofia(),null);
 await assert.rejects(get,{status:404});
 await assert.rejects(put(1),{status:404});
 await manager.restore(row.id,removed);
 assert.deepEqual(await get(),{version:1,memory});
});
test('concurrent PUT accepts one writer, preserves the winner and recovers from stale writes',async t=>{
 const {manager,put,get,file}=await setup(t);
 await manager.ensureSofia();
 const result=await Promise.allSettled([put(0),put(0,{...memory,reports:[]})]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(result.find(r=>r.status==='rejected').reason.status,409);
 assert.deepEqual(await get(),{version:1,memory});
 await assert.rejects(put(0),{status:409});
 assert.deepEqual(await put(1),{version:2});
 assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{version:2,memory});
 assert.deepEqual(await readdir(join(file,'..')),['studio.json']);
 await writeFile(file+'.pending','earlier transaction');
 await assert.rejects(put(2),{status:409});
 assert.equal(await readFile(file+'.pending','utf8'),'earlier transaction');
});
test('invalid studio payloads never replace a previous valid revision',async t=>{
 const {manager,get,put}=await setup(t);
 await manager.ensureSofia();
 await put(0);
 for(const change of [{watched:undefined},{watched:[4]},{favorites:[-1]},{unrecognized:1},
  {drafts:[{...memory.drafts[0],body:null}]},{extra:[{...memory.extra[0],seedId:12}]},
  {extra:[{...memory.extra[0],img:'https://example.invalid/image'}]},
  {reports:[{...memory.reports[0],valid:4}]},{reports:[{...memory.reports[0],leads:1.5}]}]){
  await assert.rejects(put(1,{...memory,...change}),{status:400});
 }
 await assert.rejects(put(1,{...memory,drafts:[{...memory.drafts[0],body:'字'.repeat(1800000)}]}),{status:413});
 assert.deepEqual(await get(),{version:1,memory});
});
test('corruption and unknown file versions remain available for manual recovery',async t=>{
 const {manager,get,put,file}=await setup(t);
 await manager.ensureSofia();
 await get();
 for(const raw of ['{','{}',JSON.stringify({version:2,memory:null}),JSON.stringify({version:1,memory,schema:2})]){
  await writeFile(file,raw);
  await assert.rejects(get,{status:409});
  await assert.rejects(put(1),{status:409});
  assert.equal(await readFile(file,'utf8'),raw);
 }
});
test('Node serves the studio and offline kit, persists studio content across restart',async t=>{
 const dir=await temporary(t);
 async function start(){
  const child=spawn(process.execPath,[fileURLToPath(new URL('../src/server.js',import.meta.url)),'--no-agent-browser','--init-muyaju'],
   {env:{...process.env,PORT:'0',DATA_DIR:dir,CODESPACES:'false',RENDER:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''},stdio:['ignore','pipe','pipe']});
  const stopped=new Promise(resolve=>child.once('exit',resolve));
  const stop=async()=>{if(child.exitCode===null&&!child.killed)child.kill();await stopped;};
  t.after(stop);
  const origin=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('工作台启动超时')),15000);
   child.once('error',reject);
   child.once('exit',()=>{clearTimeout(timer);reject(Error('工作台意外退出'));});
   child.stdout.on('data',b=>{
    const port=b.toString().match(/port (\d+)/)?.[1];
    if(port){clearTimeout(timer);resolve('http://127.0.0.1:'+port);}
   });
  });
  return {stop,request:(path,opts)=>fetch(origin+path,opts)};
 }
 const first=await start();
 const list=await (await first.request('/api/workspaces')).json();
 assert.equal(list.filter(w=>w.id==='sofia').length,1);
 assert.deepEqual(list.find(w=>w.name==='慕雅居').employeeBindings,['flow-muyaju-selection']);
 for(const [file,type] of [['sofia.html','text/html'],['sofia.css','text/css'],['sofia.js','text/javascript'],
   ['sofia-assets.js','text/javascript'],['sofia-offline.zip','application/zip']]){
  const response=await first.request('/'+file);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type').split(';')[0],type);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert(bytes.length>0);
  if(file.endsWith('.zip'))assert.equal(bytes.toString('ascii',0,2),'PK');
 }
 const path='/api/sofia/studio';
 assert.equal((await first.request(path)).status,403);
 const save=await first.request(path,{method:'PUT',headers,body:JSON.stringify({version:0,memory})});
 assert.equal(save.status,200);
 assert.deepEqual(await save.json(),{version:1});
 await first.stop();
 const next=await start();
 assert.deepEqual(await (await next.request(path,{headers})).json(),{version:1,memory});
 assert.deepEqual(await (await next.request('/api/workspaces')).json(),list);
 await next.stop();
});
