// Runs in the workbench. Only the selected, enabled workspace may open
// the gallery. Never put model filters or a task nonce in a service query.
let sfDirectorySession;
function sfLibrarySuffix(route){
 if(!route.startsWith('ai-config/assets?'))return '';
 const values=new URLSearchParams(route.slice(route.indexOf('?')+1)),out=new URLSearchParams();
 for(const k of ['set','series','model','proof','try','photo','category','action','example','edition']){
  const v=values.get(k);
  if(v&&/^[\w.-]{1,80}$/.test(v))out.set(k,v);
 }
 return out.size?'?'+out:'';
}
function sfInDirectory(){
 return state.view==='ai-config'&&state.configTab==='assets'&&sofiaVideoHere();
}
function sfKeepDirectory(videoPage){
 const old=sfDirectorySession;
 if(!old)return false;
 if(!videoPage&&sfInDirectory()&&old.host.isConnected&&old.hash===location.hash)return true;
 sfDirectorySession=null;
 old.cancel.abort();old.dispose?.();
 old.host.shadowRoot?.replaceChildren();
 return false;
}
async function sfOpenDirectory(){
 const host=document.querySelector('#main [data-sf-library]');
 if(!host||!sfInDirectory()||sfDirectorySession)return;
 const session=sfDirectorySession={host,hash:location.hash,cancel:new AbortController()};
 const current=()=>sfDirectorySession===session&&host.isConnected&&sfInDirectory()&&!session.cancel.signal.aborted;
 const params=new URLSearchParams(sfLibrarySuffix(location.hash.slice(1)));
 const view=host.shadowRoot||host.attachShadow({mode:'open'});
 const status=document.createElement('p');
 status.setAttribute('role','status');status.textContent='正在核对三维资产…';
 const link=document.createElement('link');
 link.rel='stylesheet';link.href='/studio.css';
 const screen=document.createElement('div');
 screen.className='sf-config-gallery';
 view.replaceChildren(link,status,screen);
 function save(q){
  if(!current())return;
  const hash='#ai-config/assets'+sfLibrarySuffix('ai-config/assets?'+q);
  history.replaceState(history.state,'',hash);session.hash=hash;
 }
 function reopen(q){
  if(!current())return;
  if(q)save(q);
  session.cancel.abort();session.dispose?.();sfDirectorySession=null;void sfOpenDirectory();
 }
 try{
  const [res,,trial]=await Promise.all([
   fetch('/api/sofia/studio/archive',{mode:'same-origin',credentials:'same-origin',cache:'no-store',
    signal:session.cancel.signal,redirect:'error',headers:{'X-Workspace-Id':'sofia'}}),
   import('/studio-gallery.js'),import('/studio-try.js')]);
  if(!current())return;
  if(!res.ok)throw Error('directory');
  const book=await res.json();
  if(!current())return;
  if(!book.online||!Array.isArray(book.rows)||!book.rows.length||!Array.isArray(book.spaces))throw Error('manifest');
  status.remove();
  let releaseTrial;
  const releaseGallery=window.sfGallery(screen,book,false,{params,save,reopen,current,signal:session.cancel.signal});
  session.dispose=()=>{releaseTrial?.();releaseGallery?.()};
  if(book.rows.every(x=>x.casting)){
   const trialLink=params.get('try')==='1';
   releaseTrial=trial.connectTrial(screen,book,trialLink);
   if(trialLink&&!params.has('model')){params.delete('try');params.delete('proof');save(params)}
  }
 }catch{
  if(!current())return;
  session.dispose?.();screen.replaceChildren();
  status.textContent='暂时无法读取三维资产。请检查登录和网络后重试，已有模型会保留。';
  const retry=document.createElement('button');retry.type='button';retry.textContent='重新读取';
  retry.onclick=()=>reopen();
  view.replaceChildren(link,status,retry);
 }
}
