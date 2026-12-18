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
const product='muyaju-digital-employee',targetVersion='0.57.15',previousVersions=['0.57.7','0.57.8','0.57.9','0.57.10','0.57.11','0.57.12','0.57.13','0.57.14'];
const supported=previousVersions.map(version=>'V'+version).join('、');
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
function settings(folder,override){
 const envFile=join(folder,'.env'),hasEnv=regular(envFile);
 const config=hasEnv?readFileSync(envFile,'utf8'):'',from=parseEnv(config);
 return {envFile,hasEnv,config,from,data:resolve(folder,override||from.DATA_DIR||'.data')};
}
function appVersion(folder){
 const file=join(folder,'package.json');
 if(!lstatSync(file,{throwIfNoEntry:false})?.isFile())return;
 try{
  const pkg=read(file);
  if(pkg?.name===product)return pkg.version;
 }catch(error){if(!(error instanceof SyntaxError))throw error;}
}

// A Codespace terminal usually opens at the stale checkout. Never select by
// modification time or version number. A newer copy may be an unused unzip.
export function locatePrevious(repo,working,explicit,override=process.env.DATA_DIR,from){
 const cwd=realpathSync(working),checkout=realpathSync(repo),root=dirname(checkout);
 const restart='已有 V'+targetVersion+' 工作台。请按上次打印的命令在新版目录重启，避免再次迁移旧数据。';
 check(from===undefined||previousVersions.includes(from),'升级源版本无效。');
 let selected;
 if(explicit!==undefined){
  check(explicit,'请指定实际使用的旧工作台目录。');
  selected=realpathSync(resolve(cwd,explicit));
  if(!from)return selected;
  check(appVersion(selected)===from,'指定的工作台不符合要求的 V'+from+' 版本。');
 }
 const current=appVersion(cwd);
 // When operating inside a chosen installation, a bad path or missing
 // database must stop the upgrade rather than redirect it to a different one.
 if(!from&&cwd!==checkout&&current){
  check(current!==targetVersion,restart);
  return cwd;
 }
 check(root!==dirname(root),'无法识别 Codespaces 工作目录，请明确指定旧工作台路径。');
 const matches=[];
 function visit(folder,depth){
  const version=depth&&appVersion(folder);
  if(version){
   if(!previousVersions.includes(version)&&version!==targetVersion)return;
   if(from&&version!==from&&version!==targetVersion)return;
   // The just-unpacked release is also in this tree. It cannot inherit
   // the old process's DATA_DIR during installation discovery.
   const {data}=settings(folder,version===targetVersion?'':override);
   if(regular(join(data,'workspaces.json')))matches.push({folder,version});
   return;
  }
  if(depth>=3||folder===checkout)return;
  for(const child of readdirSync(folder,{withFileTypes:true})){
   if(!child.isDirectory()||child.name.startsWith('.')||child.name==='node_modules'||
      /^muyaju-(?:backup|staging)-/.test(child.name))continue;
   visit(join(folder,child.name),depth+1);
  }
 }
 visit(root,0);
 if(from){
  const upgraded=matches.filter(item=>item.version===targetVersion);
  if(upgraded.length)throw Error(restart+'\n'+upgraded.map(item=>item.folder).sort().join('\n'));
  if(selected)return selected;
 }
 check(matches.length,'未找到含工作空间数据的 '+(from?'V'+from:supported)+' 工作台。请核对原 DATA_DIR，或在升级命令末尾指定原工作台路径。');
 if(matches.length>1){
  const paths=matches.map(({folder,version})=>'  V'+version+'  '+JSON.stringify(folder)).sort();
  throw Error('发现多份工作台数据，未自动选择。请在升级命令末尾指定上一版实际使用的目录。已升级的工作台请直接重启。\n'+paths.join('\n'));
 }
 check(matches[0].version!==targetVersion,restart+'\n'+matches[0].folder);
 return matches[0].folder;
}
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
 check(previous,'请指定之前运行 '+supported+' 的目录。');
 const source=realpathSync(previous),target=realpathSync(destination);
 const before=read(join(source,'package.json')),after=read(join(target,'package.json'));
 check(before.name===product&&previousVersions.includes(before.version)&&after.name===product&&after.version===targetVersion,
  '此工具只迁移 '+supported+' 到全新的 V'+targetVersion+' 目录。请核对原工作台路径。');
 check(!inside(target,source)&&!inside(source,target),'请把新旧工作台放在不同的独立目录。');
 const {envFile,hasEnv,config,from,data}=settings(source,override);
 check(existsSync(join(data,'workspaces.json')),'找不到原工作空间清单，请核对原工作台路径和 DATA_DIR。');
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
  const args=process.argv.slice(5);
  const from=args[0]?.startsWith('--from=')?args.shift().slice(7):undefined;
  const previous=process.argv[2]==='--discover'?locatePrevious(process.argv[3],process.argv[4],args[0],process.env.DATA_DIR,from):process.argv[2];
  console.log('正在核对原工作台',previous);
  const result=await copyMuyaju(previous);
  console.log('原数据仍保留在',result.data);
  console.log('慕雅居已核对',result.goals,'个任务，',result.artifacts,'份交付文件。');
  console.log('已校验',result.files,'个数据文件，共',result.spaces,'个工作空间。独立备份在',result.backup);
 }catch(error){
  console.error('迁移已停止，原目录未修改。',error instanceof SyntaxError?'源配置或任务数据无法解析。':error.code||error.message);
  process.exitCode=1;
 }
}
