// Optional, one-shot local backup. This never starts the service, opens a
// merchant tab or creates a missing source database.
import '../src/environment.js';
import * as sqlite from 'node:sqlite';
import {lstat,readFile,mkdir,mkdtemp,rename,chmod} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

process.umask(0o077);
const root=resolve(process.env.DATA_DIR||fileURLToPath(new URL('../.data',import.meta.url)));
const stat=path=>lstat(path).catch(error=>{if(error.code!=='ENOENT')throw error;});
async function directory(path){
 const info=await stat(path);
 if(info&&!info.isDirectory())throw Error('目录或链接异常，未继续备份。');
 return !!info;
}

const workspaces=join(root,'workspaces');
const sources=[{id:'default',dir:root}];
if(await directory(workspaces)){
 const catalog=join(root,'workspaces.json');
 if(!(await stat(catalog))?.isFile())throw Error('请核对工作空间目录和 DATA_DIR。');
 const list=JSON.parse(await readFile(catalog,'utf8'));
 for(const {id,deletedAt} of list){
  if(id==='default'||deletedAt)continue;
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(id))throw Error('工作空间标识格式异常。');
  const dir=join(workspaces,id);
  if(await directory(dir))sources.push({id,dir});
 }
}
let dest,count=0;
for(const {dir,id} of sources){
 const file=join(dir,'reports.sqlite');
 const info=await stat(file);
 if(!info)continue;
 if(!info.isFile()||info.nlink!==1)throw Error('报表库文件或链接异常，未继续备份。');
 const source=new sqlite.DatabaseSync(file,{readOnly:true});
 try{
  if(!dest){
   const folder=join(root,'report-backups');
   if(!await directory(folder))await mkdir(folder,{mode:0o700});
   dest=await mkdtemp(join(folder,new Date().toISOString().replaceAll(':','-')+'-'));
  }
  const name=id==='default'?'default.sqlite':id+'.sqlite';
  const temp=join(dest,name+'.partial');
  if(sqlite.backup)await sqlite.backup(source,temp);
  else source.prepare('VACUUM INTO ?').run(temp);
  await chmod(temp,0o600);
  // Only the copy is writable. SQLite removes its temporary WAL/SHM when closed.
  const copy=new sqlite.DatabaseSync(temp);
  let rows,days;
  try{
   if(copy.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok')throw Error('备份未通过完整性检查。');
   rows=copy.prepare('SELECT count(*) AS n FROM report_rows').get().n;
   days=copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='daily_reports'").get()?
    copy.prepare('SELECT count(*) AS n FROM daily_reports WHERE complete=1').get().n:0;
  }finally{copy.close();}
  await rename(temp,join(dest,name));
  count++;
  console.log(name+' 已备份并校验，保存 '+rows+' 行，已核实的逐日索引 '+days+' 条。');
 }finally{source.close();}
}
console.log(count?'备份保存在 '+dest:'当前数据目录下未找到活动空间的报表库，未创建任何数据库。');
