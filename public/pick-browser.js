import {offerPhoto,offerPhotos} from './offer-photos.js';
import {businessBrief,sourcingIntent,sourcingBasis,sourcingSearch,safeSearchEntry,sourcingURL,decisionOrder,selectedOffer,quoteCoverage} from './sourcing.js';
import {readOfferCards} from './offer-cards.js';

export function createPickBrowser({state,act,esc,render,supplyBrowser,hasDraft=()=>false}){
 const extension='mbbgfpiakdofbpceibocmbbnenocfdeb',jobs=new Map(),bridgeWaits=new Map();
 const estimates=new Map(),lifetime=12*60*60*1000;
 const workspace=()=>sessionStorage.getItem('workspaceId')||'default';
 document.addEventListener('commerce-cloud-result',event=>{
  try{const reply=JSON.parse(event.detail);bridgeWaits.get(reply.id)?.(reply);}catch{}
 });
 // Custom workbench domains use the explicitly paired content-script bridge.
 // Chrome's externally_connectable channel remains the fast path where supported.
 function request(message,callback,timeout=8000){
  let done=false,bridged=false,id;
  const requestWorkspace=workspace();
  const finish=reply=>{if(done)return;done=true;clearTimeout(timer);if(id)bridgeWaits.delete(id);callback(reply);};
  const timer=setTimeout(()=>finish({error:'浏览器连接器未响应，请在当前任务页重新连接扩展。'}),timeout);
  timer.unref?.();
  const bridge=()=>{
   if(done||bridged)return;bridged=true;
   if(requestWorkspace!==workspace()||!document.dispatchEvent||typeof CustomEvent!=='function'){finish(null);return;}
   id=crypto.randomUUID();
   bridgeWaits.set(id,reply=>finish(message.op==='pick1688'&&!reply.error?reply.value:reply));
   document.dispatchEvent(new CustomEvent('commerce-cloud-command',{detail:JSON.stringify({...message,
    op:message.op==='workspaceBrowser'?message.action:message.op,id,workspace:workspace()})}));
  };
  const runtime=globalThis.chrome?.runtime;
  try{
   if(!runtime?.sendMessage){bridge();return;}
   runtime.sendMessage(extension,{...message,workspace:workspace()},reply=>{
    if(runtime.lastError||!reply)bridge();else finish(reply);
   });
  }catch{bridge();}
 }
 const native=g=>g?.supplyBrowser==='chrome';
 const onServer=g=>state.agentBrowser&&!native(g);
 const binding=g=>native(g)?{native:true,goalId:g.id}:{};
 const workspaceOnly=g=>g.flow.plan?.contract?.decision?.sources==='workspace';
 const storageKey=g=>'pick1688-'+g.id+'-'+g.version;
 const attemptKey=g=>storageKey(g)+'-activity-'+workspace();
 // Only remember public phase names and counters. Session keys never enter
 // decision exports. Binding keys are separate and still tied to one search.
 function activity(g){
  try{const data=JSON.parse(sessionStorage.getItem(attemptKey(g)));if(Array.isArray(data))return data;}catch{}
  return [];
 }
 function mark(g,phase,count,version){
  const rows=activity(g),last=rows.at(-1);
  const extension=typeof version==='string'&&/^\d+(?:\.\d+){1,3}$/.test(version)?version:undefined;
  if(last?.phase===phase&&last.count===count&&last.extension===extension)return;
  rows.push({at:new Date().toISOString(),phase,count,extension});
  try{sessionStorage.setItem(attemptKey(g),JSON.stringify(rows.slice(-16)));}catch{}
 }
 const submitted=new Map();
 function arm(g){
  if(onServer(g)||native(g))return;
  for(const [key,until] of submitted)if(until<Date.now())submitted.delete(key);
  if(g.mode==='flow'&&sourcingIntent(businessBrief(g)))submitted.set(workspace()+'/'+storageKey(g),Date.now()+600000);
 }
 function serverAttempt(node){
  const last=node.sourceAttempts?.findLast(x=>x.includes('agent-browser'));
  return node.browserHandoff==='1688'?'1688 需要登录或验证，请接管工作台浏览器。':
   last&&!/Chrome|扩展|插件/.test(last)?last:'可登录工作台浏览器后继续，或直接重试采集。';
 }
 function browserStatus(g){
  const search=waitingSearch(g);
  if(onServer(g)){
   const node=g.flow.nodes.find(row=>row.capability==='sourcing.1688');
   return search?{query:search.query,phase:node?.browserHandoff?'verify':'exhausted',message:serverAttempt(node),activity:[]}:{activity:[]};
  }
  if(!search)return {activity:activity(g)};
  const entry=jobs.get(searchKey(g,search));
  return {query:search.query,phase:entry?.phase||'connecting',message:entry?.message,activity:activity(g)};
 }
 const criteria=g=>sourcingBasis(g,g.flow.plan?.contract?.criteria);
 function searchKey(g,search){
  const base=storageKey(g);
  const key=search.directionId?base+'/'+encodeURIComponent(search.directionId)+'/'+encodeURIComponent(search.query):base;
  if(!native(g))return key;
  const run=g.flow.nodes.find(n=>n.capability==='sourcing.1688')?.runId;
  return key+'/'+encodeURIComponent(workspace())+'/'+encodeURIComponent(run||'')+'/'+encodeURIComponent(search.query);
 }
 function session(g,search=sourcingSearch(g)){
  if(!search)return null;
  try{
   const saved=JSON.parse(sessionStorage.getItem(searchKey(g,search)));
   if(native(g)&&(!saved?.key||saved.workspace!==workspace()||saved.query!==search.query||!Number.isFinite(saved.at)))return null;
   return saved&&(!saved.workspace||saved.workspace===workspace())&&(!saved.query||saved.query===search.query)?saved:null;
  }catch{return null;}
 }
 // The selected goal ID survives navigation to settings and the task list.
 const currentTask=g=>g.id===state.goal&&!state.home&&!state.creating&&(!state.view||state.view==='overview')&&
  (!globalThis.location||location.hash.split('/').slice(0,3).join('/')==='#overview/goal/'+g.id);
 const visibleTask=g=>!document.hidden&&currentTask(g);
 function waitingSearch(g){
  if(!g||g.mode!=='flow'||g.paused||g.stage==='completed'||workspaceOnly(g)||g.flow.calls>=g.flow.policy?.maxCalls)return null;
  const pick=g.flow.nodes.find(n=>n.capability==='sourcing.1688');
  const search=pick?.status==='needs_input'?sourcingSearch(g):null;
  return native(g)&&!safeSearchEntry(search?.query)?null:search;
 }
 function stillWaiting(g,search){
  const live=state.goals.find(row=>row.id===g.id&&row.version===g.version);
  if(!live||onServer(live)||native(g)!==native(live))return false;
  const run=goal=>goal.flow.nodes.find(n=>n.capability==='sourcing.1688')?.runId;
  if(native(g)&&(!currentTask(live)||run(g)!==run(live)))return false;
  const approved=waitingSearch(live);
  return approved?.query===search.query&&approved.directionId===search.directionId;
 }
 function bindSession(g,search,key){
  sessionStorage.setItem(searchKey(g,search),JSON.stringify({key,query:search.query,workspace:workspace(),at:Date.now()}));
 }
 function openSearch(g,automatic=false){
  const search=waitingSearch(g);
  if(onServer(g)||!search||!visibleTask(g))return;
  if(native(g))return reconnect(g.id,true);
  const storage=searchKey(g,search),previous=jobs.get(storage);
  if(previous?.opening)return;
  submitted.delete(workspace()+'/'+storageKey(g));
  const key=crypto.randomUUID();
  let tab;
  try{tab=window.open(sourcingURL(search.query)+'#pick-'+key,'_blank');}catch{}
  if(!tab){
   mark(g,'popup');
   jobs.set(storage,{last:0,phase:'popup',nextOpen:Date.now()+30000,message:'浏览器拦截了新标签页。请先在「AI 基础能力配置 → 连接器」连接 1688，或手动打开。'});
   render(true);return;
  }
  try{tab.opener=null;}catch{}
  mark(g,automatic?'browser_auto':'browser_manual');
  jobs.set(storage,{last:0,phase:'scanning',message:'已打开本任务的搜索页，正在检查能否读回报价。'});
  try{bindSession(g,search,key);}catch{}
  render(true);
 }
 async function readSelected(sku,download=false,g){
  const send=(message,timeout)=>new Promise(resolve=>request(message,resolve,timeout));
  const response=await send({op:'workspaceBrowser',action:'offerDetail',workspace:sessionStorage.getItem('workspaceId')||'default',sku,download},download?47000:9000);
  const detail=response?.value?.sku===sku?response.value:null;
  const search=g&&sourcingSearch(g),saved=search&&session(g,search);
  if(download&&!detail?.base64&&saved){
   const card=await send({op:'pick1688',...binding(g),key:saved.key,query:search.query,photoSku:sku,cardOnly:!!detail},47000);
   if(card?.sku===sku&&(card.base64||!detail))return {...card,facts:detail?.facts||card.facts||[]};
  }
  return detail||{sku,reason:response?.error||'请在当前窗口连接已安装的 1688 浏览器扩展'};
 }
 function scan(g,entry,search){
  const key=searchKey(g,search),s=session(g,search),node=g.flow.nodes.find(n=>n.capability==='sourcing.1688');
  if(!s||!node||node.status!=='needs_input'||g.paused||!entry||entry.busy||entry.opening||Date.now()-entry.last<2500||Date.now()-s.at>lifetime)return;
  entry.last=Date.now();entry.busy=true;const {query,directionId}=search;
  const getReply=()=>new Promise(resolve=>request({op:'pick1688',...binding(g),key:s.key,query},res=>resolve(
   !res||res.error?{phase:'unpaired',message:res?.error||'当前浏览器未连接。请在「AI 基础能力配置 → 连接器」连接 1688。'}:res)));
  getReply().then(async res=>{
   if(jobs.get(key)!==entry||!stillWaiting(g,search)||session(g,search)?.key!==s.key)return;
   if(!res.phase&&Array.isArray(res.rows)&&res.rows.length<2){
    entry.phase='install';entry.message='检测到旧版连接器。更新到 1.13.10 后，工作台会自动向下浏览并读取更多商品。';
    if(!res.rows?.length)return;
   }else entry.phase=res.phase||'scanning';
   const rows=res.rows||[];
   mark(g,entry.phase,rows.length);
   if(!rows.length){
    entry.message=res.message;
    if(res.phase==='unavailable'&&!native(g)&&Date.now()-s.at>12000&&visibleTask(g))autoOpen(g,entry,search,s);
    return;
   }
   if(rows.every(r=>node.offers?.some(o=>o.url===r.url&&o.price===r.price&&o.terms===r.terms&&o.repurchase===r.repurchase&&(!r.supplierName||r.supplierName===o.supplierName)&&(!r.supplierId||r.supplierId===o.supplierId)))){entry.message=res.message||'当前报价已保存，继续检测搜索页。';return;}
   // On delegated tasks the analyst can change the winner after reviewing
   // the quotes. Wait for the server's final SKU before requesting details.
   if(!g.flow.plan?.contract?.decision?.marketStudy&&rows.length+(node.offers?.length||0)>=2&&g.flow.nodes.some(n=>/^(copy|image)\./.test(n.capability))){
    const chosen=selectedOffer([...rows,...(node.offers||[])],criteria(g),businessBrief(g));
    if(chosen){
     entry.message='正在打开所选商品详情，读取属性和参考图。';render(true);
     const detail=await readSelected(chosen.sku);
     if(detail)rows.unshift({...chosen,facts:detail.facts,photo:offerPhoto(detail.photo)||chosen.photo,photos:offerPhotos(detail.photos,chosen.photos)});
    }
   }
   if(jobs.get(key)!==entry||!stillWaiting(g,search)||session(g,search)?.key!==s.key)return;
   await act('browserOffers',{expectedVersion:g.version,...(native(g)?{runId:node.runId}:{}),query,...(directionId?{directionId}:{}),rows},g.id);
   mark(g,'received',rows.length);
   entry.message='已读回商品报价。';
  }).catch(e=>{entry.message=e.message;}).finally(()=>{entry.busy=false;
   if(jobs.get(key)===entry&&entry.shown!==entry.message){entry.shown=entry.message;render(true);}
  });
 }
 function panel(g,manualAction=''){
  const intent=criteria(g),n=g.flow.nodes.find(n=>n.capability==='sourcing.1688');
  if(!intent||!n)return '';
  if(n.status==='succeeded'){
   const research=g.flow.nodes.find(step=>step.capability==='research.compare'&&step.status==='succeeded');
   const selectedSku=(research?.selection||n.selection)?.sku;
   const basis={...intent,...estimates.get(storageKey(g))},sorted=decisionOrder(n.offers||[],basis,businessBrief(g),research?.investigation);
   const prep=g.flow.nodes.find(step=>step.capability.startsWith('image.')&&step.preparation?.candidate)?.preparation;
   return `<section class="pick-results"><h3>${esc(intent.query)} · ${sorted.length} 个候选</h3>${prep?`<p><strong>本次制图商品</strong> · ${esc(prep.productName)}<br>${esc(prep.selectionReason)}</p>`:''}<p>按本目标的比较口径排列。报价规格与起订量可在商品详情页核对。</p><details><summary>按我的售价试算收益</summary><form novalidate data-pick-estimate="${esc(g.id)}"><div class="data-fields"><label>预计售价（元）<input name="retail" type="number" min="0.01" step="0.01" value="${basis.retail??''}"></label><label>每件其他成本（元）<input name="expenses" type="number" min="0" step="0.01" value="${basis.expenses??''}"></label></div><p>其他成本包括运费、平台费等。试算只更新当前页面。</p><button class="secondary">计算单件收益</button><span role="status"></span></form></details>${sorted.map(r=>`<article><div><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${r.sku===selectedSku?'本次首选 · ':''}${esc(r.title)} ↗</a><small>${esc(r.terms)} · ${r.repurchase===null?'回购率未披露':'回购率 '+r.repurchase +'%'}${r.eligibilityReasons.length?' · '+esc((r.eligibility==='excluded'?'已排除：':'待核实：')+r.eligibilityReasons.join('；')):''}</small></div><div><strong>¥${esc(r.price)}</strong><small>${r.margin===null?'利润待算':'估算单件收益 ¥'+r.margin.toFixed(2)}</small></div></article>`).join('')}</section>`;
  }
  if(n.status!=='needs_input'||g.paused)return '';
  if(workspaceOnly(g))return '<section class="pick-import"><h3>等待工作空间报价</h3><p>'+esc(n.error||'请在工作空间补充已授权的报价资料。')+'</p></section>';
  const search=waitingSearch(g);
  if(!search)return '';
  const count=n.offers?.length||0,gap=quoteCoverage(n.offers,intent.minimums);
  const paste=`<details><summary>手动补充报价（可选）</summary><label>粘贴选中的商品卡片<textarea data-pick-paste="${esc(g.id)}" rows="2" placeholder="从 1688 搜索结果复制商品卡片，可逐件粘贴。"></textarea></label></details>`;
  if(onServer(g)){
   return `<section class="pick-import" tabindex="-1"><h3>${n.browserHandoff?'等待登录或验证':'等待补充报价'} · ${esc(search.query)}</h3>
    <p><strong>已保存 ${count} 件</strong> · ${esc(gap||'请核实这些报价是否满足本次采购条件。')}</p>
    ${count?`<p>已保存商品 · ${n.offers.map(r=>esc(r.title)+' · ¥'+esc(r.price)).join('、')}</p>`:''}
    <p role="status">${esc(serverAttempt(n))}</p>
    <div class="action-buttons">${manualAction}${supplyBrowser?.option("task")||""}<button class="secondary" data-flow-retry="${esc(n.id)}" data-goal="${esc(g.id)}">重新采集报价</button></div>
    <p>也可在讨论中发送 1688 商品详情链接，或手动补充报价。</p>${paste}</section>`;
  }
  const key=searchKey(g,search);if(!jobs.has(key))jobs.set(key,{last:0});const entry=jobs.get(key);
  const attached=session(g,search),expired=attached&&Date.now()-attached.at>lifetime;
  const phase=expired?'expired':entry.phase||(attached?'scanning':'connecting');
  const headline=!gap?'正在核对采购条件':{connecting:'正在连接浏览器',syncing:'工作空间已连接，等待任务页同步',unpaired:'浏览器尚未连接',scanning:'正在收集报价',install:'需要连接浏览器',verify:'等待 1688 页面验证',login:'等待 1688 登录',unavailable:'等待 1688 搜索页就绪',popup:'浏览器拦截了新标签页',exhausted:'当前结果中的报价不足',expired:'本次浏览器采集已结束'}[phase]||'正在接收商品报价';
  const install=['install','unpaired','unavailable','popup'].includes(phase);
  return `<section class="pick-import" data-cloud-workspace="${esc(workspace())}" tabindex="-1"><h3>${esc(headline)} · ${esc(search.query)}</h3><p><strong>已保存 ${count} 件</strong> · ${esc(gap||n.error||'请核实这些报价是否满足本次采购条件。')}</p>${count?`<p>已保存：${n.offers.map(r=>esc(r.title)+' · ¥'+esc(r.price)).join('、')}</p>`:''}
  ${n.sourceAttempts?.some(x=>x.includes('agent-browser'))?'<p>'+esc(n.sourceAttempts.filter(x=>x.includes('agent-browser')).at(-1))+'</p>':''}
  <p role="status">${esc(entry.message||(!attached||expired?'正在连接当前窗口，准备打开品类搜索。':'正在检测搜索页与浏览器连接器。'))}</p>
  <button class="secondary" data-pick-open="${esc(g.id)}" ${entry.opening?'disabled':''}>${attached?'重新打开 1688 搜索 ↗':'手动打开 1688 搜索 ↗'}</button>
  ${native(g)&&install&&supplyBrowser?supplyBrowser.option("retry"):""}
  ${install?`<button class="secondary" data-pick-reconnect="${esc(g.id)}">重新检测浏览器连接</button>`:''}
  ${install?`<p><a href="/cloud-browser.zip" download="工作台浏览器连接器.zip">下载 Chrome 连接器 v1.13.10</a></p><p>解压后在 chrome://extensions 开启开发者模式，加载解压后的目录，再刷新工作台。到 <a href="#ai-config/connectors">AI 基础能力配置 → 连接器</a> 点击「连接 1688」并确认一次。也可从扩展选择「允许自动打开 1688」。自定义域名请选「连接商品工作台」。</p>`:''}
  <p>可直接在目标讨论里发 1688 商品详情链接，工作台会尝试读取公开报价。需要使用已登录页面时，在同一 Chrome 窗口连接已安装的扩展。</p>${paste}</section>`;

 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-pick-open]');if(b){const g=state.goals.find(g=>g.id===b.dataset.pickOpen);if(g)openSearch(g);}
  const retry=e.target.closest('[data-pick-reconnect]');if(retry)reconnect(retry.dataset.pickReconnect);
 });
 document.addEventListener('submit',e=>{
  const f=e.target;if(!f.dataset.pickEstimate)return;e.preventDefault();
  const g=state.goals.find(x=>x.id===f.dataset.pickEstimate);if(!g)return;
  const retail=f.elements.retail.valueAsNumber,expenses=f.elements.expenses.valueAsNumber;
  if(!(retail>0)||!(expenses>=0)){f.querySelector('[role=status]').textContent='请填入售价和单件其他成本；确认为零的成本可填 0。';return;}
  estimates.set(storageKey(g),{retail,expenses,fees:undefined});render(true);
 });
 document.addEventListener('paste',async e=>{
  const field=e.target.closest('[data-pick-paste]');if(!field)return;e.preventDefault();
  const g=state.goals.find(x=>x.id===field.dataset.pickPaste),search=waitingSearch(g);if(!search)return;
  const html=e.clipboardData?.getData('text/html')||'';const t=document.createElement('template');
  const notice=field.closest('section').querySelector('[role=status]');
  if(html.length>4000000){notice.textContent='选中的范围太大，请只复制商品卡片。';return;}
  t.innerHTML=html;const rows=readOfferCards(t.content);
  if(!rows.length){notice.textContent='这次粘贴未识别到完整商品。请在搜索结果中选中并复制含商品名、价格和详情链接的整张卡片。';return;}
  const saved=g.flow.nodes.find(n=>n.capability==='sourcing.1688')?.offers||[];
  if(rows.every(r=>saved.some(o=>o.url===r.url&&o.price===r.price&&(!r.supplierName||r.supplierName===o.supplierName)&&(!r.supplierId||r.supplierId===o.supplierId)))){notice.textContent='这件商品的报价已经保存，请复制另一件商品。';return;}
  const runId=g.flow.nodes.find(n=>n.capability==='sourcing.1688')?.runId;
  field.disabled=true;try{await act('browserOffers',{expectedVersion:g.version,...(native(g)?{runId}:{}),query:search.query,...(search.directionId?{directionId:search.directionId}:{}),rows},g.id);}
  catch(error){notice.textContent=error.message;}finally{field.disabled=false;}
 });
 function autoOpen(g,entry,search,existing,foreground=false){
  if(entry.opening||Date.now()<(entry.nextOpen||0))return;
  const {query}=search;
  if(!query)return;
  const key=existing?.key||entry.requestKey||crypto.randomUUID(),storage=searchKey(g,search);
  const scope=workspace();
  entry.requestKey=key;
  if(existing&&entry.restored)return;
  entry.opening=true;
  mark(g,'request');
  const opening={op:'workspaceBrowser',action:'openSearch',goalId:g.id,key,query,...binding(g),...(foreground?{focus:true}:{})};
  const current=()=>scope===workspace()&&jobs.get(storage)===entry&&stillWaiting(g,search)&&session(g,search)?.key===existing?.key;
  function finish(reply,checked=false){
   const ok=reply?.value===true;
   // 1.9.1 reports every open failure as a lost grant. Recheck the same
   // workspace before suggesting authorization. Never retry an ambiguous timeout.
   if(!checked&&current()&&visibleTask(g)&&reply?.version&&(reply.code==='task_mismatch'||reply.requiresGrant)){
    request({op:'workspaceBrowser',action:'status',...binding(g)},status=>{
     if(!current()||!visibleTask(g)){entry.opening=false;return;}
     if(!status?.value?.searchGranted){
      finish(status?.value?.installed?{error:'请先连接当前工作空间。',requiresGrant:true,version:reply.version}:status,true);
      return;
     }
     request(opening,second=>{
      if(second?.code==='task_mismatch'||second?.requiresGrant&&!second.code){
       finish({code:'task_mismatch',error:'工作空间已连接，当前任务页尚未同步。请保存输入后刷新任务页，工作台会自动继续。',version:second.version},true);
      }else finish(second,true);
     });
    });
    return;
   }
   entry.opening=false;entry.nextOpen=Date.now()+30000;
   if(!current())return;
   const ticket=scope+'/'+storageKey(g);
   const retry=entry.pendingReconnect;
   delete entry.pendingReconnect;
   if(ok){
    submitted.delete(ticket);
    bindSession(g,search,key);
    if(existing)entry.restored=true;
    mark(g,'extension_opened',undefined,reply.version);
    entry.phase='scanning';entry.message='搜索页已在当前窗口打开，正在读取报价。';
   }else{
    const timeout=reply?.error?.includes('未响应');
    if(reply?.code==='task_mismatch'){
     mark(g,'task_mismatch',undefined,reply.version);
     entry.phase='syncing';entry.message=reply.error;
     // A restored Chrome document may not expose tabs.get().url to the
     // extension. Rebind the visible task once, without throwing away edits.
     const flag=attemptKey(g)+'-resync';
     if(visibleTask(g)&&state.tab==='discussion'&&globalThis.location?.reload&&!sessionStorage.getItem(flag)&&
        !hasDraft()&&!document.querySelector('dialog[open],.reply-draft,[contenteditable="true"]')&&
        !Array.from(document.querySelectorAll('textarea,input')).some(el=>el.value&&(el.type==='file'||el.getClientRects().length))){
      try{sessionStorage.setItem(flag,'1');location.reload();return;}catch{}
     }
     render(true);return;
    }
    const unpaired=!timeout&&(reply?.requiresGrant||/连接当前工作空间|重新连接当前工作空间|重新连接扩展/.test(reply?.error||''));
    mark(g,timeout?'timeout':unpaired?'unpaired':'unavailable',undefined,reply?.version);
    if(retry&&visibleTask(g)){
     entry.nextOpen=0;autoOpen(g,entry,search,existing);return;
    }
    // A legacy connector can read a goal-bound tab but cannot create it after
    // its tab pairing expires. Try the standard browser API only on a fresh
    // user submission, once, after a definitive refusal (never after timeout).
    if(!native(g)&&unpaired&&!reply?.requiresGrant&&!existing&&visibleTask(g)&&submitted.get(ticket)>Date.now()){
     openSearch(g,true);return;
    }
    entry.phase=entry.phase==='popup'?'popup':unpaired?'unpaired':'unavailable';
    entry.message=timeout?'浏览器连接器未响应。请在「AI 基础能力配置 → 连接器」检查 1688 连接。':unpaired?'请重新连接当前工作空间。在「AI 基础能力配置 → 连接器」连接 1688，之后的任务可复用。':
     reply?.error||'未连接当前浏览器，1688 标签页尚未打开。请在「AI 基础能力配置 → 连接器」查看 1688 连接。';
   }
   render(true);
  }
  request(opening,finish);
 }
 function checkGoals(){
  // The server owns the live tab and its login challenge. Never race it
  // with a saved extension grant, including when a product image is missing.
  for(const g of state.goals){
   if(g.mode!=='flow'||g.paused||workspaceOnly(g)||onServer(g))continue;
   if(native(g)&&(!currentTask(g)||g.stage==='completed'))continue;
   const waiting=state.agentBrowser?[]:g.flow.nodes.filter(n=>n.status==='needs_input'&&(n.error?.includes('所选商品的参考图')||n.detailDeadline)&&n.preparation?.candidate);
   for(const missing of waiting){
    if(g.id!==state.goal&&!session(g))break;
    const sku=missing.preparation.candidate.sku,key=storageKey(g)+'-detail-'+sku;
    const previous=jobs.get(key);
    if(!previous?.busy&&(!previous||previous.attempt!==missing.attempts||Date.now()>=previous.next)){
     const request={attempt:missing.attempts,busy:true,message:previous?.message,failures:previous?.failures||0};jobs.set(key,request);
     const download=g.flow.nodes.some(n=>n.capability.startsWith('image.')&&n.status==='needs_input'&&n.preparation?.candidate?.sku===sku&&n.error?.includes('所选商品的参考图'));
     readSelected(sku,download,g).then(async detail=>{
      if(state.agentBrowser)return;
      const row=g.flow.nodes.find(n=>n.capability==='sourcing.1688')?.offers?.find(o=>o.sku===sku);
      const known=offerPhotos(row?.photo,row?.photos);
      const fresh=offerPhotos(detail?.photo,detail?.photos).some(url=>!known.includes(url));
      if(detail&&(detail.base64||missing.detailDeadline||fresh))await act('offerDetail',{detail,expectedVersion:g.version},g.id);
      else request.message=detail?.reason||'连接器暂未读到商品图，请确认已打开所选商品且工作台已连接。';
     }).catch(e=>{request.message=e.message;}).finally(()=>{
      request.busy=false;request.next=Date.now()+Math.min(120000,15000*2**Math.min(request.failures++,3));
      if(request.message)render(true);
     });
    }
   }
   const search=waitingSearch(g);
   if(!search)continue;
   const key=searchKey(g,search);if(!jobs.has(key))jobs.set(key,{last:0});const entry=jobs.get(key),saved=session(g,search);
   if(saved&&Date.now()-saved.at<=lifetime)scan(g,entry,search);
   else if(visibleTask(g)){if(saved)sessionStorage.removeItem(key);autoOpen(g,entry,search);}
  }
 }
 function reconnect(goalId=state.goal,force=false){
  const g=state.goals.find(row=>row.id===goalId),search=waitingSearch(g);
  if(force&&search&&native(g)&&visibleTask(g)){
   const key=searchKey(g,search);
   const previous=jobs.get(key);
   if(previous?.opening)return;
   let saved=session(g,search);
   if(saved&&Date.now()-saved.at>lifetime){sessionStorage.removeItem(key);saved=null;}
   const entry={last:0,requestKey:previous?.requestKey};
   jobs.set(key,entry);
   return autoOpen(g,entry,search,saved,true);
  }
  if(search){const entry=jobs.get(searchKey(g,search));if(entry){
   entry.nextOpen=0;entry.last=0;
   if(entry.opening)entry.pendingReconnect=true;
  }}
  checkGoals();
 }
 document.addEventListener('commerce-cloud-ready',()=>reconnect());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconnect();});
 window.addEventListener('hashchange',()=>{if(visibleTask({id:state.goal}))reconnect();});
 setInterval(checkGoals,3000);window.addEventListener('focus',()=>{
  for(const key of jobs.keys())if(key.includes('-detail-')&&!jobs.get(key).busy)jobs.delete(key);
  reconnect();
 });

 function photoStatus(g,n){return jobs.get(storageKey(g)+'-detail-'+n.preparation?.candidate?.sku)?.message||'';}
 return {panel,photoStatus,arm,browserStatus,reconnect,pairingAttributes:g=>!onServer(g)&&sourcingIntent(businessBrief(g))?' data-cloud-workspace="'+esc(workspace())+'"':'',hasQuery:g=>workspaceOnly(g)||!!waitingSearch(g)};
}
