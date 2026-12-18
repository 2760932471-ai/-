import {strict as assert} from 'node:assert';
import test from 'node:test';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseEnv} from 'node:util';
import {copyMuyaju,locatePrevious} from '../scripts/copy-muyaju.mjs';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {openRuntimeStorage} from '../src/runtime/storage.js';

const pageOrder=['gpt-6.3-astra','gpt-6.1-terra','gpt-6.2-astra','gpt-6.2-sol'];
const linux={skip:process.platform!=='linux'};
async function install(folder,version,withData=false){
 await mkdir(folder,{recursive:true});
 await writeFile(join(folder,'package.json'),JSON.stringify({version,name:'muyaju-digital-employee'}));
 if(withData){
  await mkdir(join(folder,'.data'));
  await writeFile(join(folder,'.data','workspaces.json'),'[]');
 }
}
async function fixture(t,{custom=false,empty=false,version='0.57.14'}={}){
 const root=await mkdtemp(join(tmpdir(),'copy-muyaju-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const from=join(root,'上次 安装','AI数字员工协作工作台'),to=join(root,'新版 工作台'),repo=join(root,'-');
 const data=custom?join(root,'原 数据'):join(from,'.data');
 await install(from,version);
 await install(to,'0.57.15');
 await install(repo,'0.57.5',true);
 const env='IMAGE_SECRET_EXAMPLE=local-stub\nAGENT_ALLOWED_HOSTS=api.openai.com,generativelanguage.googleapis.com\n'+(custom?'DATA_DIR="'+data+'"\n':'');
 await writeFile(join(from,'.env'),env);
 const manager=await createWorkspaceManager(data);
 t.after(()=>manager.close());
 const {id}=await ensureMuyajuWorkspace(manager),app=await manager.get(id);
 if(['0.57.9','0.57.10','0.57.11','0.57.12','0.57.13','0.57.14'].includes(version))await app.flows.saveSettings({revision:app.flows.view().settings.revision,modelOrder:{page:pageOrder}});
 const goal=empty?null:await app.create({requestId:'offline-only',text:'整理已有记录，不检索。',executionMode:'flow'});
 const base=join('workspaces',id);
 const note=join(base,'历史附件.png');
 await writeFile(join(data,note),Buffer.of(7,3,1));
 return {root,repo,from,to,data,manager,base,id,goal,env,note};
}

for(const version of ['0.57.7','0.57.8','0.57.9','0.57.10','0.57.11','0.57.12','0.57.13','0.57.14'])for(const custom of [true,false])test('Codespaces 从 '+version+' 独立升级保留任务、配置和附件，拒绝覆盖 '+(custom?'SQLite 主库':'JSON 主库'),linux,async t=>{
 const f=await fixture(t,{custom,version});
 const {manager,repo,from,to,data,base,note,env,id,goal,root}=f;
 await install(join(root,'旧解压包','AI数字员工协作工作台'),'0.57.8');
 await symlink(from,join(root,'旧链接'));
 assert.equal(locatePrevious(repo,repo,undefined,''),from);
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
 assert.equal(config.AGENT_ALLOWED_HOSTS,'api.openai.com,generativelanguage.googleapis.com');
 assert.equal(config.DATA_DIR||'.data','.data');
 assert.equal((await stat(join(to,'.env'))).mode&0o777,0o600);
 assert.deepEqual(await readFile(join(to,'.data',note)),Buffer.of(7,3,1));
 const next=await createWorkspaceManager(join(to,'.data'));
 try{
  const upgraded=await next.get(id);
  assert.equal(upgraded.goals()[0].id,goal.id);
  if(['0.57.9','0.57.10','0.57.11','0.57.12','0.57.13','0.57.14'].includes(version))assert.deepEqual(upgraded.flows.view().settings.modelOrder.page,pageOrder);
  await assert.rejects(copyMuyaju(from,to,''),/禁止覆盖/);
 }finally{await next.close();}
 assert.equal(await readFile(join(from,'.env'),'utf8'),env);
 assert.deepEqual(await readFile(join(data,file)),original);
 assert.throws(()=>locatePrevious(repo,repo,undefined,''),/发现多份工作台数据/);
 assert.throws(()=>locatePrevious(repo,to,undefined,''),/直接重启|目录重启/);
});

test('同时有两份旧数据时列出路径，优先明确指定的目录，其次沿用当前应用目录',linux,async t=>{
 const {root,repo,from,to,manager}=await fixture(t);
 await manager.close();
 const alternate=join(root,'原 V0.57.7','AI数字员工协作工作台');
 await install(alternate,'0.57.7',true);
 assert.throws(()=>locatePrevious(repo,repo,undefined,''),error=>
  error.message.includes('未自动选择')&&error.message.includes(from)&&error.message.includes(alternate)&&!error.message.includes(to));
 assert.equal(locatePrevious(repo,from,undefined,''),from);
 assert.equal(locatePrevious(repo,alternate,undefined,''),alternate);
 assert.equal(locatePrevious(repo,from,alternate,''),alternate);
 assert.equal(locatePrevious(repo,repo,'../上次 安装/AI数字员工协作工作台',''),from);
 assert.throws(()=>locatePrevious(repo,repo,'不存在的目录',''),{code:'ENOENT'});
 await assert.rejects(stat(join(to,'.data')),{code:'ENOENT'});
});

test('指定升级源只匹配已保存数据的对应版本，重复版本需明确路径，已有新版不再迁移',linux,async t=>{
 const {root,repo,from,to,manager}=await fixture(t);
 await manager.close();
 const select=path=>locatePrevious(repo,repo,path,'','0.57.14');
 const other=join(root,'另一份 05714');
 await install(other,'0.57.14');
 const older=[];
 for(const version of ['0.57.7','0.57.8','0.57.9','0.57.10','0.57.11','0.57.12','0.57.13']){
  const folder=join(root,'旧版 '+version);
  await install(folder,version,true);
  older.push(folder);
  assert.equal(locatePrevious(repo,repo,undefined,'',version),folder);
  assert.throws(()=>select(folder),/不符合要求/);
 }
 assert.equal(select(),from);
 await install(other,'0.57.14',true);
 assert.throws(()=>select(),error=>error.message.includes('未自动选择')&&
  error.message.includes(from)&&error.message.includes(other)&&older.every(folder=>!error.message.includes(folder)));
 assert.throws(()=>locatePrevious(repo,from,undefined,'','0.57.14'),/未自动选择/);
 assert.equal(select(other),other);
 await install(to,'0.57.15',true);
 assert.throws(()=>select(),error=>error.message.includes('重启')&&error.message.includes(to));
 assert.throws(()=>select(from),/重启/);
});

test('指定升级源无匹配时不会自动降到更老的版本',linux,async t=>{
 const {repo,manager}=await fixture(t,{version:'0.57.8'});
 await manager.close();
 assert.throws(()=>locatePrevious(repo,repo,undefined,'','0.57.9'),/未找到.*0\.57\.9/);
 assert.throws(()=>locatePrevious(repo,repo,undefined,'','0.57.10'),/未找到.*0\.57\.10/);
 assert.throws(()=>locatePrevious(repo,repo,undefined,'','0.57.11'),/未找到.*0\.57\.11/);
 assert.throws(()=>locatePrevious(repo,repo,undefined,'','0.57.12'),/未找到.*0\.57\.12/);
 assert.throws(()=>locatePrevious(repo,repo,undefined,'','0.57.13'),/未找到.*0\.57\.13/);
 assert.throws(()=>locatePrevious(repo,repo,undefined,'','0.57.14'),/未找到.*0\.57\.14/);
 for(const version of ['0.57.1','0.57.10-rc','0.57.11-rc','0.57.12-rc','0.57.13-rc','0.57.14-rc','0.57.15','0.58.0'])
  assert.throws(()=>locatePrevious(repo,repo,undefined,'',version),/版本无效/);
});

test('新解压包不继承导出的旧 DATA_DIR，空目录、其他版本或无数据时不迁移',linux,async t=>{
 const {repo,from,to,manager,data}=await fixture(t,{custom:true});
 await manager.close();
 await writeFile(join(from,'.env'),'');
 assert.throws(()=>locatePrevious(repo,repo,undefined,''),/未找到含工作空间数据/);
 assert.equal(locatePrevious(repo,repo,undefined,data),from);
 assert.equal(locatePrevious(repo,from,undefined,''),from);
 await assert.rejects(copyMuyaju(from,to,''),/原工作空间清单/);
 await assert.rejects(copyMuyaju(repo,to,''),/只迁移/);
 await assert.rejects(stat(join(to,'.data')),{code:'ENOENT'});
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
