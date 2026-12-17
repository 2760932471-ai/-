// Offline copy into a fresh, already unpacked Codespaces release. Never
// import the old application or open the original databases for writing.
import {constants,createReadStream,existsSync,lstatSync,readlinkSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {chmod,copyFile,mkdir,mkdtemp,rename,writeFile} from 'node:fs/promises';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {openRuntimeStorage} from '../src/runtime/storage.js';

const app=fileURLToPath(new URL('..',import.meta.url));
const check=(ok,message)=>{if(!ok)throw Error(message);};
const inside=(path,folder)=>path===folder||path.startsWith(folder+sep);
function regular(path){
 const stat=lstatSync(path,{throwIfNoEntry:false});
 check(!stat||stat.isFile(),'检测到链接或特殊文件，请先核对本地存储。');
 return Boolean(stat);
}
const read=path=>{
 check(regular(path),'找不到原工作台配置或工作空间清单，已停止，未初始化新数据。');
 return JSON.parse(readFileSync(path,'utf8'));
};
const hash=async file=>{
 const digest=createHash('sha256');
 for await(const chunk of createReadStream(file))digest.update(chunk);
 return digest.digest('hex');
};
function stopped(source,data){
 check(process.platform==='linux'&&existsSync('/proc/self'),'此迁移工具仅适用于 Linux Codespaces。');
 for(const id of readdirSync('/proc')){
  if(!/^\d+$/.test(id))continue;
  let args,cwd,files=[];
  try{
   args=readFileSync('/proc/'+id+'/cmdline','utf8').split('\0');
   if(!/(^|\/)node(?:js)?$/.test(args[0]))continue;
   cwd=readlinkSync('/proc/'+id+'/cwd');
  }catch{continue;}
  try{
   files=readdirSync('/proc/'+id+'/fd').map(fd=>{
    try{return readlinkSync('/proc/'+id+'/fd/'+fd);}catch{return '';}
   });
  }catch{}
  check(!args.some(arg=>['src/server.js','scripts/start-muyaju.mjs'].some(p=>resolve(cwd,arg)===join(source,p)))&&
   !files.some(file=>inside(file,data)),'原服务仍在运行。请先回原终端按 Ctrl+C 停服。');
 }
}
function list(root){
 const files=[];
 function collect(sub){
  for(const name of readdirSync(join(root,sub)).sort()){
   const rel=join(sub,name),path=join(root,rel);
   if(lstatSync(path).isDirectory())collect(rel);
   else if(regular(path))files.push(rel);
  }
 }
 collect('');
 return files;
}
async function copy(source,dest){
 await mkdir(dirname(dest),{recursive:true,mode:0o700});
 await copyFile(source,dest,constants.COPYFILE_EXCL);
 await chmod(dest,0o600);
}
function integrity(dir,files){
 for(const name of files.filter(name=>name.endsWith('.sqlite'))){
  const db=new DatabaseSync(join(dir,name),{readOnly:true});
  try{
   const result=db.prepare('PRAGMA quick_check').all();
   check(result.length===1&&result[0].quick_check==='ok','数据库完整性检查未通过，已停止。');
  }finally{db.close();}
 }
}

export async function copyMuyaju(previous,destination=app,override=process.env.DATA_DIR){
 check(previous,'请指定之前运行 V0.57.7 的目录。');
 const source=realpathSync(previous),target=realpathSync(destination);
 const before=read(join(source,'package.json')),after=read(join(target,'package.json'));
 check(before.name==='muyaju-digital-employee'&&before.version==='0.57.7'&&after.name===before.name&&after.version==='0.57.8',
  '请在上次启动 V0.57.7 的工作台目录操作。此工具只迁移 V0.57.7 到全新的 V0.57.8 目录。');
 check(!inside(target,source)&&!inside(source,target),'请把新旧工作台放在不同的独立目录。');
 const envFile=join(source,'.env'),hasEnv=regular(envFile);
 const config=hasEnv?readFileSync(envFile,'utf8'):'',from=parseEnv(config);
 const data=resolve(source,override||from.DATA_DIR||'.data');
 check(data!==dirname(data)&&!inside(source,data)&&!inside(target,data)&&!inside(data,target)&&
  realpathSync(data)===data,'数据目录与程序冲突或经过软链接，请核对原 DATA_DIR。');
 const out=join(target,'.data'),outEnv=join(target,'.env');
 const unused=()=>check(!lstatSync(out,{throwIfNoEntry:false})&&!lstatSync(outEnv,{throwIfNoEntry:false}),
  '新目录已存在 .data 或 .env，禁止覆盖。请在未启动过的解压目录迁移。');
 unused();stopped(source,data);
 const workspaces=read(join(data,'workspaces.json'));
 const space=Array.isArray(workspaces)&&workspaces.find(w=>!w.deletedAt&&w.employeeBindings?.includes('flow-muyaju-selection'));
 check(space&&/^[a-f0-9-]{36}$/i.test(space.id),'未找到已绑定选品负责人的慕雅居空间，已停止。请核对原工作台路径和 DATA_DIR。');
 const files=list(data);
 const base=join('workspaces',space.id);
 check(files.includes(join(base,'platform.json'))||files.includes(join(base,'runtime.sqlite')),
  '原空间缺少任务存储，已停止，未创建空白空间。');
 // Keep the original, a separate recovery snapshot, and the active copy.
 // WAL and associated runtime files remain together. Verify every byte
 // before making .data visible to the new server.
 const backup=await mkdtemp(join(dirname(target),'muyaju-backup-'));
 const staged=await mkdtemp(join(dirname(target),'muyaju-staging-'));
 const digests=new Map();
 for(const name of files){
  const saved=join(backup,'.data',name);
  await copy(join(data,name),saved);
  const sum=await hash(saved);
  await copy(saved,join(staged,name));
  check(await hash(join(staged,name))===sum,'工作副本校验失败，已停止。');
  digests.set(name,sum);
 }
 let newConfig;
 if(hasEnv){
  await copy(envFile,join(backup,'.env'));
  const text=Object.hasOwn(from,'DATA_DIR')?config+'\nDATA_DIR=.data\n':config;
  check(!Object.hasOwn(from,'DATA_DIR')||parseEnv(text).DATA_DIR==='.data','配置中的 DATA_DIR 无法安全切换。');
  newConfig=text;
 }
 integrity(staged,files);
 const runtime=openRuntimeStorage(join(staged,base),{offline:true});
 let audit;
 try{audit=runtime.verify();}finally{runtime.close();}
 check(audit.goals>0,'慕雅居源空间没有已保存的任务。请核对原来的 DATA_DIR，或在全新安装时直接启动服务。');
 check(JSON.stringify(files)===JSON.stringify(list(data))&&regular(envFile)===hasEnv&&
  (!hasEnv||readFileSync(envFile,'utf8')===config&&readFileSync(join(backup,'.env'),'utf8')===config),
  '复制期间源目录或配置发生变化，已停止。');
 for(const [name,sum] of digests)check(regular(join(data,name))&&await hash(join(data,name))===sum,'原数据已变化，请停止所有服务后重试。');
 stopped(source,data);unused();
 if(hasEnv)await writeFile(outEnv,newConfig,{flag:'wx',mode:0o600});
 await rename(staged,out);
 return {backup,data,goals:audit.goals,artifacts:audit.artifacts,files:files.length,spaces:workspaces.filter(w=>!w.deletedAt).length};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const result=await copyMuyaju(process.argv[2]);
  console.log('原数据仍保留在',result.data);
  console.log('慕雅居已核对',result.goals,'个任务，',result.artifacts,'份交付文件。');
  console.log('已校验',result.files,'个数据文件，共',result.spaces,'个工作空间。独立备份在',result.backup);
 }catch(error){
  console.error('迁移已停止，原目录未修改。',error instanceof SyntaxError?'源配置或任务数据无法解析。':error.code||error.message);
  process.exitCode=1;
 }
}
