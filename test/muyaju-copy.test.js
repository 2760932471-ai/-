import {strict as assert} from 'node:assert';
import test from 'node:test';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseEnv} from 'node:util';
import {copyMuyaju} from '../scripts/copy-muyaju.mjs';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {openRuntimeStorage} from '../src/runtime/storage.js';

const linux={skip:process.platform!=='linux'};
async function fixture(t,{custom=false,empty=false}={}){
 const root=await mkdtemp(join(tmpdir(),'copy-muyaju-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const from=join(root,'原工作台'),to=join(root,'新版 工作台');
 const data=custom?join(root,'原 数据'):join(from,'.data');
 for(const [folder,version] of [[from,'0.57.7'],[to,'0.57.8']]){
  await mkdir(folder);
  await writeFile(join(folder,'package.json'),JSON.stringify({version,name:'muyaju-digital-employee'}));
 }
 const env='IMAGE_SECRET_EXAMPLE=local-stub\n'+(custom?'DATA_DIR="'+data+'"\n':'');
 await writeFile(join(from,'.env'),env);
 const manager=await createWorkspaceManager(data);
 t.after(()=>manager.close());
 const {id}=await ensureMuyajuWorkspace(manager),app=await manager.get(id);
 const goal=empty?null:await app.create({requestId:'offline-only',text:'整理已有记录，不检索。',executionMode:'flow'});
 const base=join('workspaces',id);
 const note=join(base,'历史附件.png');
 await writeFile(join(data,note),Buffer.of(7,3,1));
 return {from,to,data,manager,base,id,goal,env,note};
}

for(const custom of [true,false])test('Codespaces 独立升级完整保留空间、任务 ID、模型配置和附件，拒绝覆盖 '+(custom?'SQLite 主库':'JSON 主库'),linux,async t=>{
 const f=await fixture(t,{custom});
 const {manager,from,to,data,base,note,env,id,goal}=f;
 await assert.rejects(copyMuyaju(from,to,''),/仍在运行/);
 await manager.close();
 if(custom){
  const db=openRuntimeStorage(join(data,base),{offline:true});
  try{db.switchMode('sqlite');}finally{db.close();}
 }
 const file=join(base,'runtime.sqlite');
 const original=await readFile(join(data,file));
 const info=await copyMuyaju(from,to,'');
 assert.equal(info.data,data);
 assert.equal(info.goals,1);
 assert.equal(info.spaces,2);
 assert.deepEqual(await readFile(join(data,file)),original);
 assert.deepEqual(await readFile(join(info.backup,'.data',file)),original);
 assert.equal(await readFile(join(info.backup,'.env'),'utf8'),env);
 const config=parseEnv(await readFile(join(to,'.env'),'utf8'));
 assert.equal(config.IMAGE_SECRET_EXAMPLE,'local-stub');
 assert.equal(config.DATA_DIR||'.data','.data');
 assert.equal((await stat(join(to,'.env'))).mode&0o777,0o600);
 assert.deepEqual(await readFile(join(to,'.data',note)),Buffer.of(7,3,1));
 const next=await createWorkspaceManager(join(to,'.data'));
 try{
  assert.equal((await next.get(id)).goals()[0].id,goal.id);
  await assert.rejects(copyMuyaju(from,to,''),/禁止覆盖/);
 }finally{await next.close();}
 assert.equal(await readFile(join(from,'.env'),'utf8'),env);
 assert.deepEqual(await readFile(join(data,file)),original);
});

test('空空间、特殊链接和错误源目录均不会启动新服务或覆盖旧数据',linux,async t=>{
 const {from,to,manager,data}=await fixture(t,{empty:true});
 await manager.close();
 await assert.rejects(copyMuyaju(from,to,''),/没有已保存的任务/);
 await symlink(join(from,'.env'),join(data,'link'));
 await assert.rejects(copyMuyaju(from,to,''),/链接/);
 await assert.rejects(copyMuyaju(to,from,''),/只迁移/);
 await assert.rejects(stat(join(to,'.data')),{code:'ENOENT'});
 await assert.rejects(stat(join(to,'.env')),{code:'ENOENT'});
});
