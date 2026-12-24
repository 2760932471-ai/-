import {lstatSync} from 'node:fs';
import {readFile,writeFile,rename,rm} from 'node:fs/promises';
import path from 'node:path';

const maxBytes=5*1024*1024;
const fields=['favorites','drafts','extra','reports','watched'];
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const id=n=>Number.isSafeInteger(n)&&n>=0;
const text=(s,limit)=>typeof s==='string'&&s.length<=limit;
const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const shape=(o,keys)=>record(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const unique=list=>new Set(list).size===list.length;
const badArchive='索菲亚素材存档异常，已停止写入，请先核对原文件。';
const stale='素材已在其他页面更新，请先保存草稿后刷新。';
const validImage=s=>s===''||(text(s,maxBytes)&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s));

// Imported records may contain the template copied by older studio clients.
// The editor always rebuilds the display from seedId and these user fields.
const imported=['id','seedId','platform','b','title','original','hook','img'];
const template=['pain','angle','noteTitle','topic','length','author','cover'];
function validImport(x){
 if(!record(x)||!id(x.id)||!id(x.seedId)||x.seedId>=12||!id(x.b)||x.b>4||
    !['抖音','小红书'].includes(x.platform)||!text(x.title,40)||!text(x.original,1200)||
    !text(x.hook,32)||!validImage(x.img))return false;
 return Object.entries(x).every(([k,v])=>{
  if(imported.includes(k))return true;
  if(template.includes(k))return text(v,1200);
  if(k==='local')return v===true;
  if(k==='likes'||k==='comments')return v===null;
  if(k==='days')return v===0;
  if(k==='note'||k==='tags')return Array.isArray(v)&&v.every(s=>text(s,1200));
  if(k==='shots')return Array.isArray(v)&&v.every(s=>shape(s,['visual','line'])&&text(s.visual,1200)&&text(s.line,1200));
  return false;
 });
}
function validMemory(m){
 if(!shape(m,fields)||!fields.every(k=>Array.isArray(m[k])))return false;
 const {favorites,drafts,extra,reports,watched}=m;
 if(!favorites.every(id)||!unique(favorites)||!watched.every(n=>id(n)&&n<4)||!unique(watched))return false;
 if(!drafts.every(d=>shape(d,['id','ref','p','name','body','updated'])&&id(d.id)&&id(d.ref)&&
     (d.p===0||d.p===1)&&text(d.name,80)&&text(d.body,maxBytes)&&text(d.updated,64)))return false;
 if(!reports.every(r=>shape(r,['id','title','cost','leads','valid'])&&id(r.id)&&text(r.title,75)&&
    Number.isFinite(r.cost)&&r.cost>=0&&r.cost<=99999999&&id(r.leads)&&r.leads<=99999999&&id(r.valid)&&r.valid<=r.leads))return false;
 return extra.every(validImport)&&[drafts,extra,reports].every(items=>unique(items.map(item=>item.id)));
}
async function readCurrent(file){
 const stat=lstatSync(file,{throwIfNoEntry:false});
 if(!stat)return {version:0,memory:null};
 if(!stat.isFile()||stat.nlink>1||stat.size>maxBytes)fail(409,badArchive);
 let current;
 try{current=JSON.parse(await readFile(file,'utf8'));}
 catch{fail(409,badArchive);}
 if(!shape(current,['version','memory'])||!id(current.version)||
    !(current.version===0?current.memory===null:validMemory(current.memory)))fail(409,badArchive);
 return current;
}

// The exclusive staging file keeps the version check and replacement together
// even if a second process tries to save the same revision. Never take over
// a pending write after a crash. A previous writer may still own the file.
async function writeNext(file,input){
 if(!shape(input,['version','memory'])||!id(input.version)||!id(input.version+1)||!validMemory(input.memory))
  fail(400,'素材格式无效。');
 const version=input.version+1,raw=JSON.stringify({version,memory:input.memory});
 if(Buffer.byteLength(raw)>maxBytes)fail(413,'素材库超过 5 MB，暂时无法同步。');
 const pending=file+'.pending';
 try{await writeFile(pending,raw,{flag:'wx',mode:0o600});}
 catch(error){
  if(error.code==='EEXIST')fail(409,'素材正在保存或上次写入尚未完成，请先保留本地草稿。');
  fail(503,'素材暂时无法写入，请先保留本地草稿。');
 }
 try{
  if((await readCurrent(file)).version!==input.version)fail(409,stale);
  await rename(pending,file);
 }catch(error){
  await rm(pending,{force:true}).catch(()=>{});
  if(error.status===409)throw error;
  fail(503,'素材未保存，请先保留本地草稿。');
 }
 return {version};
}

export async function sofiaStudioRequest(root,workspaces,req,body){
 const {method,headers}=req;
 if(headers['x-workspace-id']!=='sofia'||headers['sec-fetch-site']&&headers['sec-fetch-site']!=='same-origin')
  fail(403,'请先进入索菲亚空间。');
 if(method!=='GET'&&method!=='PUT')fail(405,'不支持的操作。');
 if(method==='PUT'&&!/^application\/json(?:;|$)/i.test(headers['content-type']||''))fail(415,'请使用 JSON 提交素材。');
 const input=method==='PUT'?await body(req,maxBytes):null;
 const perform=async()=>{
  const parent=path.join(root,'workspaces'),dir=path.join(parent,'sofia');
  if(!lstatSync(parent,{throwIfNoEntry:false})?.isDirectory()||!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())
   fail(409,badArchive);
  const file=path.join(dir,'studio.json');
  return method==='GET'?readCurrent(file):writeNext(file,input);
 };
 // The Node directory queue fences archive/restore. Sites already serializes
 // the whole request, including the check against the current workspace.
 if(workspaces.withActiveWorkspace)return workspaces.withActiveWorkspace('sofia',perform);
 await workspaces.get('sofia');
 return perform();
}
