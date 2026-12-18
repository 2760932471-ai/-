// The same source is embedded in the standalone updater. Run from the
// project root with the service stopped. No server or browser is imported.
import {createReadStream,existsSync,lstatSync,mkdirSync,mkdtempSync,realpathSync,readdirSync,readFileSync,
 readlinkSync,renameSync,writeFileSync,symlinkSync,copyFileSync,chmodSync,openSync,closeSync,fsyncSync,rmSync,constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join,relative,isAbsolute,resolve,sep,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';

const target='0.57.12';
const roots=['src','config','public','scripts','test','browser-connector','design-system','docs'];
const excluded=new Set(['.git','node_modules','.agent-browser-tools','.browser-profile','browser-sessions',
 'runtime-backups','report-backups','upgrade-backups','__pycache__','test-results']);
const requireSafe=(ok,why)=>{if(!ok)throw Error(why);};
function isDirectory(path){
 if(!existsSync(path))return false;
 requireSafe(lstatSync(path).isDirectory(),'目录存在链接或类型异常，请先核对路径。');
 return true;
}
function relativeTo(root,path){
 const name=relative(root,path);
 requireSafe(name&&name!=='..'&&!name.startsWith('..'+sep)&&!isAbsolute(name),'路径超出工作台目录。');
 return name;
}
function syncFile(path){
 const fd=openSync(path,'r');
 try{fsyncSync(fd);}finally{closeSync(fd);}
}
function save(path,body){
 writeFileSync(path+'.tmp',JSON.stringify(body,null,2)+'\n',{mode:0o600,flag:'wx'});
 syncFile(path+'.tmp');renameSync(path+'.tmp',path);syncFile(dirname(path));
}
async function digest(file){
 const hash=createHash('sha256');
 for await(const chunk of createReadStream(file))hash.update(chunk);
 return hash.digest('hex');
}
function stopped(root){
 if(process.platform!=='linux')return;
 for(const id of readdirSync('/proc').filter(s=>/^\d+$/.test(s)&&Number(s)!==process.pid)){
  let args,cwd;
  try{
   args=readFileSync('/proc/'+id+'/cmdline','utf8').split('\0');
   if(!/(^|\/)node(?:js)?$/.test(args[0]))continue;
   cwd=readlinkSync('/proc/'+id+'/cwd');
  }catch{continue;}
  if(args.some(arg=>['src/server.js','scripts/start-muyaju.mjs'].some(file=>resolve(cwd,arg)===join(root,file))))
   throw Error('工作台仍在运行，请先在原终端按 Ctrl+C 停服后再试。');
 }
}
function locations(){
 const root=realpathSync('.');
 if(existsSync('.env'))process.loadEnvFile('.env');
 const data=resolve(process.env.DATA_DIR||'.data');
 requireSafe(data!==dirname(data)&&data!==root&&!root.startsWith(data+sep)&&
  data!==join(root,'.git')&&!data.startsWith(join(root,'.git')+sep)&&
  data!==join(root,'.data','upgrade-backups')&&!data.startsWith(join(root,'.data','upgrade-backups')+sep)&&
  !roots.some(name=>data===join(root,name)||data.startsWith(join(root,name)+sep)),
  'DATA_DIR 与程序源码目录重叠，请核对原始配置。');
 if(isDirectory(data))requireSafe(realpathSync(data)===data,'DATA_DIR 存在间接链接，请核对原始配置。');
 const store=join(root,'.data'),dir=join(store,'upgrade-backups');
 isDirectory(store);isDirectory(dir);
 stopped(root);
 return {root,data,dir};
}
function listFiles(root,program,data){
 const files=[];
 function visit(folder){
  for(const name of readdirSync(folder)){
   const path=join(folder,name);
   if(excluded.has(name)||name==='.env'||name.startsWith('.env.')&&name!=='.env.example')continue;
   const stat=lstatSync(path);
   if(program&&(path===data||folder===root&&(name==='.data'||name==='deliverables'||stat.isDirectory()&&!roots.includes(name))))continue;
   if(!program&&/(?:\.sqlite-(?:wal|shm|journal)|\.tmp|\.partial)$/.test(name))continue;
   if(stat.isDirectory()){visit(path);continue;}
   if(stat.isSymbolicLink()){
    requireSafe(program&&!isAbsolute(readlinkSync(path)),'业务目录或程序中存在无法归档的链接，请先核对。');
    relativeTo(root,realpathSync(path));
   }else requireSafe(stat.isFile()&&(program||stat.nlink===1),'发现特殊文件或共享硬链接，未作更改。');
   files.push(relativeTo(root,path));
  }
 }
 if(isDirectory(root))visit(root);
 return files.sort();
}
async function copyOne(src,dst,db){
 mkdirSync(dirname(dst),{recursive:true,mode:0o700});
 const stat=lstatSync(src);
 if(stat.isSymbolicLink()){
  const link=readlinkSync(src);symlinkSync(link,dst);return {link};
 }
 const mode=stat.mode&0o777;
 if(db){
  const sqlite=await import('node:sqlite');
  const d=new sqlite.DatabaseSync(src,{readOnly:true});
  try{
   if(sqlite.backup)await sqlite.backup(d,dst);
   else d.prepare('VACUUM INTO ?').run(dst);
  }finally{d.close();}
  const replica=new sqlite.DatabaseSync(dst);
  try{requireSafe(replica.prepare('PRAGMA integrity_check').get().integrity_check==='ok','备份数据库完整性校验失败。');}
  finally{replica.close();}
 }else{
  copyFileSync(src,dst,constants.COPYFILE_EXCL);
  requireSafe((await digest(src))===(await digest(dst)),'文件在备份期间发生了变化。');
 }
 chmodSync(dst,mode&0o100?0o700:0o600);syncFile(dst);
 return {mode,sha256:await digest(dst)};
}
function patchPaths(root,patch){
 const rows=execFileSync('git',['apply','--numstat','-z',patch],{encoding:'utf8'}).split('\0').filter(Boolean);
 requireSafe(rows.length>0,'补丁没有文件。');
 return rows.map(row=>{
  const name=row.split('\t').slice(2).join('\t');
  requireSafe(name===relativeTo(root,join(root,name))&&!name.startsWith('.')&&
   (roots.includes(name.split('/')[0])||['README.md','PROJECT_CONTEXT.md','package.json'].includes(name)),'补丁包含未预期的文件。');
  let dir=dirname(join(root,name));
  while(dir!==root){isDirectory(dir);dir=dirname(dir);}
  return name;
 });
}
async function checkFiles(root,paths){
 const hashes={};
 for(const name of paths){
  const path=join(root,name);
  requireSafe(relativeTo(root,path)===name,'备份文件路径异常。');
  if(!existsSync(path)){hashes[name]=null;continue;}
  requireSafe(lstatSync(path).isFile()&&realpathSync(path)===path,'补丁文件或路径的类型已改变。');
  hashes[name]=await digest(path);
 }
 return hashes;
}
function read(path){
 requireSafe(lstatSync(path).isFile(),'升级记录不完整。');
 return JSON.parse(readFileSync(path,'utf8'));
}
// Persist the *expected* post-patch hashes before touching live code. A
// process killed between git apply and seal must still be able to roll back.
// Rehearse in a fresh directory with Git discovery fenced below the project.
async function rehearse(stage,patch,paths,before){
 const work=mkdtempSync(join(stage,'check-'));
 try{
  for(const name of paths)if(before[name]!==null){
   const file=join(work,name);
   mkdirSync(dirname(file),{recursive:true,mode:0o700});
   copyFileSync(join(stage,'code',name),file,constants.COPYFILE_EXCL);
  }
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith('GIT_')));
  env.GIT_CEILING_DIRECTORIES=stage;
  env.GIT_CONFIG_NOSYSTEM='1';
  env.GIT_CONFIG_GLOBAL='/dev/null';
  execFileSync('git',['apply','--no-index','--whitespace=nowarn',resolve(patch)],{cwd:work,env,stdio:['ignore','pipe','pipe']});
  const files=await checkFiles(work,paths);
  requireSafe(JSON.stringify(before)!==JSON.stringify(files),'补丁预演没有产生预期的变更，未升级。');
  return files;
 }finally{rmSync(work,{force:true,recursive:true});}
}
function last({dir,root,data}){
 requireSafe(isDirectory(dir),'本项目还没有可用的升级备份。');
 for(const folder of readdirSync(dir).sort().reverse()){
  if(!folder.endsWith('-upgrade'))continue;
  const path=join(dir,folder);
  if(!isDirectory(path)||existsSync(join(path,'rolled-back.json')))continue;
  const file=existsSync(join(path,'installed.json'))?'installed.json':'prepared.json';
  if(!existsSync(join(path,file)))continue;
  const receipt=read(join(path,file));
  if(receipt.target!==target||receipt.root!==root||receipt.data!==data)continue;
  return {path,receipt};
 }
 throw Error('当前项目和 DATA_DIR 下没有匹配的升级记录，请核对目录。');
}
export async function backup(action,previous,patch){
 const {root,data,dir}=locations();
 const paths=patchPaths(root,patch),patchHash=await digest(patch);
 const before=await checkFiles(root,paths);
 if(action==='rollback'){
  const {path,receipt}=last({root,data,dir});
  requireSafe(receipt.patchHash===patchHash&&JSON.stringify(before)===JSON.stringify(receipt.files),
   '升级后本地源码已有改动，已停止回退，未覆盖改动。');
  requireSafe((await digest(join(path,'manifest.json')))===receipt.manifestHash,'原始备份清单已变化。');
 }
 mkdirSync(dir,{recursive:true,mode:0o700});chmodSync(dir,0o700);
 const stage=mkdtempSync(join(dir,new Date().toISOString().replaceAll(':','-')+'-'));
 const manifest={root,data,previous,action,target,patchHash,before,code:[],business:[]};
 for(const [type,from] of [['code',root],['business',data]]){
  const list=listFiles(from,type==='code',data);
  for(const name of list){
   const db=type==='business'&&name.endsWith('.sqlite');
   const meta=await copyOne(join(from,name),join(stage,type,name),db);
   manifest[type].push({name,...meta});
  }
  requireSafe(JSON.stringify(list)===JSON.stringify(listFiles(from,type==='code',data)),'备份时文件清单已变化，请确认服务已停止。');
 }
 stopped(root);
 requireSafe(JSON.stringify(before)===JSON.stringify(await checkFiles(root,paths)),'备份时源码已变化。');
 save(join(stage,'manifest.json'),manifest);
 if(action==='upgrade'){
  const files=await rehearse(stage,patch,paths,before);
  requireSafe((await digest(patch))===patchHash,'预演时补丁已变化。');
  save(join(stage,'prepared.json'),{root,data,previous,target,patchHash,
   manifestHash:await digest(join(stage,'manifest.json')),files});
 }
 const path=stage+'-'+action;
 renameSync(stage,path);syncFile(dir);
 return path;
}
async function exportChanges(data){
 const folders=[data];
 const spaces=join(data,'workspaces');
 if(isDirectory(spaces))for(const id of readdirSync(spaces)){
  const dir=join(spaces,id);
  if(lstatSync(dir).isDirectory())folders.push(dir);
 }
 const {openRuntimeStorage}=await import(pathToFileURL(resolve('src/runtime/storage.js')));
 for(const dir of folders){
  if(!existsSync(join(dir,'runtime-primary.json'))&&!existsSync(join(dir,'runtime.sqlite')))continue;
  const db=openRuntimeStorage(dir,{offline:true});
  try{
   if(db.mode()==='sqlite')db.switchMode('shadow');
   if(existsSync(join(dir,'platform.json')))db.verify();
  }finally{db.close();}
 }
}
async function run([action,arg,patch]){
 process.umask(0o077);
 const ctx=locations();
 if(action==='previous')return console.log(last(ctx).receipt.previous);
 if(action==='upgrade'||action==='rollback')return console.log(await backup(action,arg,patch));
 if(action==='export')return exportChanges(ctx.data);
 if(action==='stopped')return;
 if(action==='restored'){
  const {path}=last(ctx),manifest=read(join(path,'manifest.json'));
  const files=await checkFiles(ctx.root,Object.keys(manifest.before));
  requireSafe(JSON.stringify(files)===JSON.stringify(manifest.before),'回退后的源码与安装前不一致，请核对快照。');
  return save(join(path,'rolled-back.json'),{at:new Date().toISOString()});
 }
 requireSafe(action==='seal'&&dirname(arg)===ctx.dir&&isDirectory(arg),'升级操作或目录错误。');
 const file=join(arg,'manifest.json'),manifest=read(file);
 requireSafe(manifest.root===ctx.root&&manifest.data===ctx.data&&manifest.action==='upgrade','本地备份与项目不一致。');
 const receipt=read(join(arg,'prepared.json'));
 requireSafe(receipt.root===ctx.root&&receipt.data===ctx.data&&receipt.target===target&&
  receipt.manifestHash===await digest(file)&&receipt.patchHash===manifest.patchHash&&
  receipt.previous===manifest.previous&&
  JSON.stringify(receipt.files)===JSON.stringify(await checkFiles(ctx.root,Object.keys(manifest.before))),
  '安装后源码与预演结果不一致，未确认升级。');
 save(join(arg,'installed.json'),receipt);
}
if(process.argv[1]==='-'||process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{await run(process.argv.slice(2));}
 catch(e){
  console.error(e.code?'本地快照校验失败，请核对磁盘空间、数据目录和数据库完整性。'+e.code:e.message);
  process.exitCode=1;
 }
}
