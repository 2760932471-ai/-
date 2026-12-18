import {selectionDocument,readingPages,currentSelection,selectionDelivery,deliveryDownload} from './selection-report.js';
import {readableSelection} from './selection-design.js';
import {canvasPdf} from './selection-pdf.js';

// Keep discussion and scroll position intact. All report HTML comes from
// the escaped internal exporter. Static styles and anchors are scoped to
// the report so a citation cannot change the workbench route.
export function installSelectionReader({state,currentWorkspace,api,toast}){
 let active;
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-read-selection]');
  if(!button||button.disabled||active)return;
  const {readSelection:id,card,version}=button.dataset;
  const workspace=currentWorkspace(),plan=button.dataset.reportKind==='plan';
  const current=()=>{
   if(state.goal!==id||workspace!==currentWorkspace())return;
   const goal=state.goals.find(g=>g.id===id&&String(g.version)===version);
   if(!goal||!['review','completed'].includes(goal.stage))return;
   const report=readableSelection(goal)||currentSelection(goal);
   if(report?.id===card&&['draft','accepted'].includes(report.status)&&(!plan||selectionDelivery(goal)?.plan))return goal;
  };
  if(!current())return toast('选品结果已变化，请打开当前版本。');
  const dialog=document.createElement('dialog');
  dialog.className='selection-reader';
  dialog.setAttribute('aria-labelledby','selection-reader-name');
  dialog.innerHTML=`<header><h2 id="selection-reader-name">${plan?'形成内容方案':'选品决策报告'}</h2>
   <div class="reader-switch" hidden>
    <button type="button" data-sheet="pages">图文报告</button>
    <button type="button" data-sheet="text">完整分析与原文</button>
   </div>
   <button type="button" class="text-button" data-reader-pdf hidden>下载内部版 PDF</button>
   <button type="button" class="icon-btn" aria-label="关闭报告" autofocus>×</button></header>
   <div class="reader-status" role="status">正在读取本轮报告…</div>
   <div class="reader-pages" tabindex="0" aria-label="三页图文报告" hidden></div>
   <div class="reader-text" tabindex="0" aria-label="${plan?'完整内容方案':'完整选品分析'}" hidden></div>`;
  const one=selector=>dialog.querySelector(selector);
  const pages=one('.reader-pages'),paper=one('.reader-text'),status=one('.reader-status');
  const toggle=one('.reader-switch'),pdf=one('[data-reader-pdf]');
  const root=paper.attachShadow({mode:'open'});
  const close=()=>dialog.close();
  let mode=window.matchMedia('(max-width:700px)').matches?'text':'pages';
  function show(){
   pages.hidden=!pages.childElementCount||mode==='text';
   paper.hidden=!pages.hidden;
   for(const el of toggle.children)el.setAttribute('aria-pressed',String(el.dataset.sheet===mode));
  }
  toggle.addEventListener('click',e=>{
   if(e.target.dataset.sheet){mode=e.target.dataset.sheet;show();}
  });
  root.addEventListener('click',e=>{
   const link=e.target.closest('a[href^="#"]');
   if(!link)return;
   e.preventDefault();
   const target=root.getElementById(link.getAttribute('href').slice(1));
   if(!target)return;
   target.tabIndex=-1;
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'start'});
  });
  let generation=0,seen;
  const stamp=g=>JSON.stringify([g.updatedAt,g.stage,g.flow.supervision?.verdict?.state,
   ...[g.flow.selectionExample,g.flow.selectionDetail].map(x=>[x?.jobId,x?.status,x?.visualReview])]);
  const valid=token=>dialog.open&&token===generation&&current()&&stamp(current())===seen;
  async function sync(){
   const g=current();
   if(!g)return close();
   if(seen===stamp(g))return;
   seen=stamp(g);
   const token=++generation;
   const top=pages.scrollTop,offset=paper.scrollTop;
   const expanded=[...root.querySelectorAll('details')].map(d=>d.open);
   status.hidden=false;status.textContent='正在读取本轮报告…';
   pdf.hidden=true;toggle.hidden=true;
   pages.replaceChildren();root.replaceChildren();
   try{
    if(plan){
     // Reuse exactly the escaped, self-contained export. Only its body and
     // stylesheet enter the isolated reader; no nested browsing context.
     const html=await (await deliveryDownload(g,'plan',api)).text();
     if(!valid(token))return;
     const doc=new DOMParser().parseFromString(html,'text/html');
     const sheet=new CSSStyleSheet();
     sheet.replaceSync(doc.querySelector('style').textContent.replace(/\bbody(?=\s*\{)/g,':host'));
     root.adoptedStyleSheets=[sheet];
     root.replaceChildren(doc.querySelector('main'));
     status.hidden=true;show();paper.scrollTop=offset;
     return;
    }
    const result=await selectionDocument(g,{api,reading:true,includeConcepts:true});
    if(!valid(token))return;
    const sheet=new CSSStyleSheet();
    sheet.replaceSync(result.css);
    root.adoptedStyleSheets=[sheet];
    root.innerHTML=result.body;
    root.querySelectorAll('details').forEach((d,i)=>{if(expanded[i])d.open=true;});
    status.hidden=true;
    show();paper.scrollTop=offset;
    const book=await readingPages(g,result);
    if(!valid(token)||!book)return;
    for(const [i,page] of book.pages.entries()){
     page.setAttribute('role','img');
     page.setAttribute('aria-label',book.textPages[i].map(v=>v.text).join(' '));
    }
    pages.replaceChildren(...book.pages);
    pdf.hidden=false;toggle.hidden=false;
    show();pages.scrollTop=top;
   }catch{
    if(!valid(token))return;
    status.hidden=false;
    status.textContent=root.childElementCount?'图文排版暂不可用，已打开完整文字和依据。':'未能读取本轮报告，请核对当前任务版本和连接。';
   }
  }
  pdf.addEventListener('click',async()=>{
   const token=generation;
   if(!valid(token)||pdf.disabled)return;
   pdf.disabled=true;
   try{
    // Reauthorize at export time even if the reader already has a preview.
    const book=await readingPages(current(),{api});
    if(!book||!valid(token))return;
    const blob=await canvasPdf(book.pages,book.textPages);
    if(!valid(token))return;
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    try{
     link.download='慕雅居-选品报告-内部评审-v'+version+'.pdf';
     link.href=url;dialog.append(link);link.click();
    }finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
   }catch{
    if(valid(token)){status.hidden=false;status.textContent='暂时无法导出 PDF，仍可在这里阅读完整报告。';}
   }finally{pdf.disabled=false;}
  });
  one('.icon-btn').addEventListener('click',close);
  window.addEventListener('hashchange',close);
  dialog.addEventListener('close',()=>{
   window.removeEventListener('hashchange',close);
   active=null;dialog.remove();
   if(button.isConnected)button.focus({preventScroll:true});
  },{once:true});
  document.body.append(dialog);dialog.showModal();
  active=sync;
  sync();
 });
 return ()=>active?.();
}
