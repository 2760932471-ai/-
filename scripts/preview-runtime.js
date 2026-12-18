// Included only in the single-file preview. Production keeps its HTTP API and disk storage.
const previewKey='muyaju-platform-preview-v02';
const previewMemory=new Map();
let previewPersistent=true;
try{localStorage.setItem(previewKey+'-probe','1');localStorage.removeItem(previewKey+'-probe');}catch{previewPersistent=false;}
const previewSession={getItem:k=>{try{return sessionStorage.getItem(k);}catch{return previewMemory.get('session:'+k)??null;}},setItem:(k,v)=>{try{sessionStorage.setItem(k,String(v));}catch{previewMemory.set('session:'+k,String(v));}},removeItem:k=>{try{sessionStorage.removeItem(k);}catch{previewMemory.delete('session:'+k);}}};
const previewStorageKey=file=>file==='/preview/platform.json'?previewKey:previewKey+':'+file;
const previewUUID=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.floor(Math.random()*16);return(c==='x'?r:(r&3)|8).toString(16);});
const previewFS={
 async mkdir(){},
 async readFile(file){const value=previewPersistent?localStorage.getItem(previewStorageKey(file)):previewMemory.get(file);if(value==null)throw Object.assign(new Error('No preview data'),{code:'ENOENT'});return value;},
 async writeFile(file,value){previewMemory.set(file,value);if(previewPersistent&&!file.endsWith('.tmp'))localStorage.setItem(previewStorageKey(file),value);},
 async rename(from,to){const value=previewMemory.get(from);if(previewPersistent){try{localStorage.setItem(previewStorageKey(to),value);}catch{throw new Error('浏览器本地存储已满，未保存本次更改。请导出或清理预览数据后再试。');}}previewMemory.set(to,value);previewMemory.delete(from);}
};
function knowledgeMediaFiles(root){
 async function access(id,mode,value){
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('workbench-knowledge-media',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('files');
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction('files',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('files'),key=root+'/'+id;
   let req;
   if(mode==='deleteMany'){
    for(const fileId of id)store.delete(root+'/'+fileId);
   }else{
    req=mode==='get'?store.get(key):mode==='put'?store.add(value,key):store.delete(key);
   }
   tx.oncomplete=()=>resolve(req?.result);tx.onabort=()=>reject(tx.error||new Error('浏览器无法保存媒体文件'));
  });}finally{db.close();}
 }
 return {put:(id,v)=>access(id,'put',v),get:id=>access(id,'get'),remove:id=>access(id,'delete'),removeMany:ids=>access(ids,'deleteMany')};
}
const previewBar=document.querySelector('#preview-status');
previewBar.textContent=previewPersistent?'V0.57.15 · 本地预览 · 数据仅存于此浏览器，未连接店铺和外部 Agent':'V0.57.15 · 免安装交互预览 · 浏览器禁止存储，本次数据刷新即清空 · 未连接真实店铺';
document.querySelector('#preview-reset').onclick=async event=>{
 if(!confirm('清空当前工作空间的目标、附件、消息和配置？其他工作空间和完整后端不受影响。'))return;
 const button=event.currentTarget;
 button.disabled=true;
 try{
  const workspace=previewSession.getItem('workspaceId')||'default';
  const root=workspace==='default'?'/preview':'/preview/workspaces/'+workspace;
  const file=root+'/platform.json';
  let snapshot=null;
  try{snapshot=JSON.parse(await previewFS.readFile(file));}catch{}
  const attachments=(snapshot?.goals||[]).flatMap(goal=>goal.attachments||[]);
  if(attachments.length){
   const files=knowledgeMediaFiles(root+'/task-files');
   await files.removeMany(attachments.map(item=>item.id));
  }
  if(previewPersistent)localStorage.removeItem(previewStorageKey(file));
  previewMemory.delete(file);
  location.reload();
 }catch{
  previewBar.textContent='清理本地预览时遇到错误，请检查浏览器的站点存储设置后刷新。';
  button.disabled=false;
 }
};

// The offline preview has no provider, database, browser or live queue.
// Keep its existing storage key, quota checks and rollback behaviour.
function openRuntimeStorage(dir){
 const file=dir+'/platform.json';
 return {
  guard(){},close(){},metric(){},
  async load(){
   try{return JSON.parse(await previewFS.readFile(file));}catch(e){if(e.code!=='ENOENT')throw e;}
  },
  async save(value){
   await previewFS.writeFile(file+'.tmp',JSON.stringify(value));
   await previewFS.rename(file+'.tmp',file);
  }
 };
}
function createLeases(){return {run:(_id,_kind,work)=>work({check(){}})};}
function createResourcePool(){return {run:(_kind,_scope,_background,work)=>work(0),stats:()=>({})};}
function createProviderRuntime({invoke}){
 return {modelCall:invoke,forRun:()=>invoke,bind:()=>invoke,
  ledger:{adoption(){},cooling:()=>false,health:()=>[],report:()=>({summary:{},rows:[]})}};
}
