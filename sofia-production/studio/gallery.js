// The offline and the authenticated editions use the same catalogue and viewer.
window.sfGallery=function sfGallery(root,book,offline=false,config=null){
 const qs=config?.params||new URLSearchParams(location.search),scope=offline?'./':'/api/sofia/studio/media/v4r1/';
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const el=id=>root.querySelector('#sg-'+id);
 const supplement=!offline&&book.online&&book.supplement?.version==='F1'?book.supplement:null;
 const additions=supplement?.rows||[];
 const made=!offline&&Array.isArray(book.made)?book.made:[];
 const own=!offline&&Array.isArray(book.made);
 const fitPath='/api/sofia/studio/media/fittings/';
 const path=x=>{
  if(own&&/^made\/MAKE-[a-f0-9]{24}\.(glb|svg)$/.test(x))return '/api/sofia/studio/media/'+x;
  if(supplement){
   if(x===supplement.zip)return fitPath+encodeURIComponent(x);
   const fit=additions.find(r=>r.file===x||r.photo===x);
   if(fit)return fitPath+encodeURIComponent(fit.source)+(fit.photo===x?'.jpg':'.glb');
  }
  return scope+x.split('/').map(encodeURIComponent).join('/');
 };
 const link=(name,title,s='')=>`<a class="${s}" href="${path(name)}" download>${esc(title)}</a>`;
 const codes={'NINI':'NINI','ROYAL':'Royal','CALE':'卡乐','NOAH':'诺亚','FAYVEN':'Fayven Master','COMMON':'通用'};
 const castable=book.rows.some(x=>x.casting),sets={all:'全部模型',...(config?{base:'原库'}:{}),...(own?{made:'自主建模'}:{}),...(supplement?{kitchen:'厨房补件'}:{}),...(castable?{dynamic:'可做指定动作'}:{}),new:'V4 新增',motion:'动作场景用件',spaces:'组合场景'};
 const tabs=(list,current)=>Object.entries(list).map(([k,v])=>`<button type="button" data-pick="${k}" aria-pressed="${current===k}">${esc(v)}</button>`).join('');
 let series=Object.hasOwn(codes,qs.get('series'))?qs.get('series'):'all';
 let set=Object.hasOwn(sets,qs.get('set'))?qs.get('set'):'all';
 let selection=[],interact=null,serial=0,mode='3d',last,alive=null;
 const rows=[...book.spaces,...book.rows,...additions,...made];
 const rowsFor=k=>k==='made'?made:k==='base'?book.rows:k==='all'&&config?[...made,...book.rows,...additions]:
  k==='all'&&own?[...made,...book.rows]:k==='kitchen'?additions:k==='spaces'?book.spaces:book.rows.filter(x=>k==='new'?x.new:k==='motion'?x.action:k==='dynamic'?x.casting?.rig!=='still':true);
 const byId=id=>rows.find(x=>x.id===id);
 const card=x=>`<button type="button" class="sg-item" data-card="${esc(x.id)}"><img src="${path(x.photo)}" alt="" loading="lazy" decoding="async"><b>${esc(x.name)}</b><span>${esc(x.id)}<i>${x.made?esc(x.pieces+' 部件'):x.edition==='F1'?esc(x.feature):x.casting?esc(x.casting.motion):x.action?'有场景演示':x.space?'组合 · 6 项':esc(x.kind)}</i></span></button>`;
 const quota=book.online?`${link(book.zip,(supplement?'下载 R1 原库 · ':'下载整库 · ')+(book.size/1e6).toFixed(1)+' MB','sg-main')}`:'';
 root.innerHTML=`<div class="sg"><section class="sg-head">
  <div class="sg-wrap"><div><span class="sg-kicker">SOFIA　/　V4 · 重建版 R1</span><h2>原库 ${book.rows.length} 件${supplement?' · 补件 '+additions.length+' 件':''}${own?' · 自建 '+made.length+' 件':''}</h2>
  ${book.madeUnavailable?'<p class="sg-issue" role="alert">个人目录未能读取，已有模型会保留。<button type="button" id="sg-reload">重新读取</button></p>':''}
  ${book.readOnly?'<p class="sg-mute">当前空间只读，可浏览和下载。</p>':''}
  <p class="sg-mute">${castable?'原库可逐镜选用和运镜，其中 7 件可做指定动作。':'含 3 件通用软装。'}另有两套组合场景、五份 Blender 动作工程。${supplement?'厨房补件单独保存。':''}</p></div><div class="sg-links">${quota}${supplement?link(supplement.zip,'下载厨房补件 · '+(supplement.bytes/1e6).toFixed(1)+' MB'):''}${link('comparison.csv','逐件核对表')}</div></div>
  <div class="sg-rule sg-wrap"><span class="sg-title">沿用历史编号。81 件均为重建示意，原文件待找回。仅供内部预览和动作测试。</span>${link('review.txt','查看对照结论')}</div>
 </section>
 ${!offline&&castable?'<div id="sf-trial"></div>':''}
 <section class="sg-body"><div class="sg-tabs" id="sg-set">${tabs(Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v+' '+rowsFor(k).length])),set)}</div>
 <div class="sg-wrap sg-filter"><div class="sg-tabs" id="sg-family"></div><input type="search" id="sg-query" placeholder="搜索品名、动作或编号" aria-label="搜索品名、动作或编号" maxlength="80"></div>
 <div class="sg-wrap sg-rule"><span id="sg-count" class="sg-title" role="status"></span><a href="#sg-archive">核对旧文件 ↓</a></div>
 <p class="sg-mute" id="sg-hint"></p>
 ${own?`<div class="sg-made" id="sg-workshop" hidden>
 <div class="sg-wrap"><div><b>自主建模</b><p class="sg-mute">这里可快速试装常用物件，不调用付费模型或 GPU。其他静物可直接在视频任务里描述外形和位置，由总控按分镜尝试建模。</p></div>
 <div class="sg-links"><select id="sg-shape" aria-label="选择装配物件">${['花洒','哑黑方形花洒','黄铜花洒','毛巾架','双层毛巾架','台灯','壁灯','墙面置物架','洗手液瓶'].map(v=>'<option>'+v+'</option>').join('')}</select>
 <button class="sg-main" type="button" id="sg-build"${book.readOnly?' disabled':''}>装配并入库</button></div></div>
 <p class="sg-mute" id="sg-feedback" role="status"></p>
 <details ${qs.get('proof')==='1'?'open':''}><summary>查看 Blender 实测图</summary>
 <p class="sg-mute">前四张使用模拟分镜。耳机架由本地 Qwen3 8B 提出五层结构，总控校准朝向并装配。均由 Blender 5.1.2 实际渲染，未写入你的个人目录。</p>
 <p class="sg-mute"><a href="/api/sofia/studio/media/workshop/verified.zip" download>下载实测样件 · GLB 与校验清单</a></p>
 <div class="sg-examples">${['花洒与毛巾架','顶喷细节','玄关钥匙树','台灯','桌面耳机架'].map((n,i)=>`<figure><img loading="lazy" src="/api/sofia/studio/media/workshop/${[1,2,4,5,6][i]}.webp" alt="${n}"><figcaption>${n}</figcaption></figure>`).join('')}</div></details></div>`:''}
 <div id="sg-items" class="sg-grid sg-rule"></div></section>
 <details class="sg-registry" id="sg-archive"><summary>核对旧文件和版本记录</summary>
 <p class="sg-mute">Dot 的目录和私站旧登记逐条一致。选取已解压的文件，可用原始 SHA-256 检查是否找回原件。只在本机比对，不会上传或替换文件。</p>
 <input type="file" multiple id="sg-compare" aria-label="选择解压后的本机模型"><p id="sg-result" role="status"></p>
 <div class="sg-links sg-rule">${link('catalog/v4.csv','历史目录')}${link('components.csv','R1 部件索引')}${link('SHA256SUMS.txt','包内校验清单')}</div>
 ${book.digest?`<p class="sg-mute">R1 整包 SHA-256</p><code>${esc(book.digest)}</code>`:''}
 ${supplement?`<p class="sg-mute">F1 厨房补件 SHA-256</p><code>${esc(supplement.digest)}</code>`:''}
 </details>
 <dialog class="sg-modal" aria-labelledby="sg-name" id="sg-dialog"></dialog></div>`;
 const dialog=el('dialog');
 if(book.madeUnavailable&&config)el('reload').onclick=()=>config.reopen();
 function sync(id){
  if(config){
   const p=new URLSearchParams(qs);
   for(const [k,v] of Object.entries({model:id,series:series==='all'?null:series,set:set==='all'?null:set,photo:id&&mode==='photo'?'1':null}))
    if(v)p.set(k,v);else p.delete(k);
   config.save(p);return;
  }
  const url=new URL(location.href);
  for(const [key,val] of Object.entries({model:id,series:series==='all'?null:series,set:set==='all'?null:set}))
   if(val)url.searchParams.set(key,val);else url.searchParams.delete(key);
  try{history.replaceState(null,'',url)}catch{/* Some file URLs cannot change their query. */}
 }
 if(own&&!book.readOnly&&el('build'))el('build').onclick=async()=>{
  if(config&&!config.current())return;
  const button=el('build'),feedback=el('feedback');
  button.disabled=true;
  feedback.textContent='正在装配并回读校验…';
  try{
   const r=await fetch('/api/sofia/studio/workshop',{method:'POST',mode:'same-origin',redirect:'error',credentials:'same-origin',
    headers:{'X-Workspace-Id':'sofia','Content-Type':'application/json'},
    body:JSON.stringify({name:el('shape').value,confirmed:true})});
   const data=await r.json();
   if(!r.ok||!/^MAKE-[a-f0-9]{24}$/.test(data.id))throw Error(data.error||'未找到新模型。');
   if(config)config.reopen(new URLSearchParams({set:'made',model:data.id}));
   else location.assign('/#ai-config/assets?set=made&model='+encodeURIComponent(data.id));
  }catch(e){feedback.textContent=e.message||'未入库，请稍后再试。';button.disabled=false}
 };
 const updateTabs=(group,key)=>group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pick===key));
 function measure(){
  const needle=el('query').value.toLowerCase().trim();
  const scopeRows=needle&&set==='all'?[...book.rows,...additions,...made]:rowsFor(set);
  selection=scopeRows.filter(x=>(series==='all'||series===x.code)&&[x.id,x.name,x.kind,x.series,x.feature,x.keywords,x.casting?.motion,...(x.casting?.keywords||[])].join(' ').toLowerCase().includes(needle));
  el('count').textContent=(set==='all'&&needle&&supplement?'全部匹配':sets[set])+'　/　'+selection.length+' 项';
  el('hint').textContent=({made:'仅本人可用。数字员工写稿时会优先复用，缺少的静物按分镜设计。原 81 件模型和厨房补件另存。',kitchen:'F1 · 包含独立水槽与三款装配版模型。点开模型可旋转、试选分镜和下载。原库的 81 件保持不变。',dynamic:'含 4 把可拉出的餐椅、联动高柜、抽屉和首饰盘。其他模型可用镜头运动展示。',motion:'这 10 件模型参与了五个动作场景。打开卡片可看起止画面、下载 Blender 工程。',spaces:'组合场景可整体旋转。Royal 默认为正交视图，悬吊架与餐椅可独立隐藏。',new:'沿用 V4 登记的新增组，共 35 项。点开卡片可旋转模型。'})[set]||'点开卡片可旋转查看。动作场景用件包含固定家具及运动部件。';
  el('items').className=(set==='spaces'?'sg-scenes':'sg-grid')+' sg-rule';
  el('items').innerHTML=selection.map(card).join('')||
   (set==='made'&&!made.length&&!needle?'<p class="sg-empty">还没有自建模型。分镜补件或试装通过校验后，模型会保存在这里。</p>':
   '<p class="sg-empty">没有找到匹配项。<button data-clear>清空筛选</button></p>');
  updateTabs(el('set'),set);
  el('family').hidden=set==='spaces'||set==='made';
  if(own&&el('workshop'))el('workshop').hidden=set!=='made';
  const total=scopeRows;
  const families=Object.entries(codes).map(([k,name])=>[k,name,total.filter(x=>x.code===k).length]).filter(([,_,n])=>n);
  el('family').innerHTML=tabs({all:'全部系列',...Object.fromEntries(families.map(([k,v,n])=>[k,v+' '+n]))},series);
 }
 el('set').onclick=e=>{if(e.target.dataset.pick){set=e.target.dataset.pick;series='all';el('query').value='';measure();sync()}};
 el('family').onclick=e=>{if(e.target.dataset.pick){series=e.target.dataset.pick;measure();sync();el('family').querySelector('[aria-pressed=true]')?.focus({preventScroll:true})}};
 el('query').oninput=measure;
 el('items').onclick=e=>{
  if(e.target.hasAttribute('data-clear')){el('query').value='';series='all';measure();sync();return}
  const id=e.target.closest('[data-card]')?.dataset.card;if(id)open(byId(id))
 };
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 el('compare').onchange=async e=>{
  const result=el('result'),input=e.currentTarget,list=[...input.files],found=[],again=[],fitted=[],other=[];
  input.disabled=true;
  try{
   for(let i=0;i<list.length;i++){
    result.textContent='正在本机核对 '+(i+1)+' / '+list.length;
    if(list[i].size>128*1024*1024){other.push(list[i].name+'（超过 128MB）');continue}
    const hash=await digest(await list[i].arrayBuffer()),exact=book.rows.find(x=>x.original===hash),copy=rows.find(x=>x.sha===hash);
    if(exact)found.push(exact.id);else if(copy?.edition==='F1')fitted.push(copy.id);else if(copy)again.push(copy.id);else other.push(list[i].name);
   }
   result.textContent='命中原登记 '+found.length+' 件 '+found.join('、')+'。匹配 R1 '+again.length+' 件 '+again.join('、')+(supplement?'。匹配 F1 '+fitted.length+' 件 '+fitted.join('、'):'')+'。其余 '+other.length+' 件 '+other.slice(0,6).join('、');
  }catch{result.textContent='当前浏览器不支持本地校验。可下载核对表，使用系统工具核对 SHA-256。'}
  finally{input.disabled=false}
 };
 el('archive').previousElementSibling.querySelector('a[href="#sg-archive"]').onclick=e=>{if(config)e.preventDefault();el('archive').open=true;if(config)el('archive').scrollIntoView({block:'start'})};
 const load=url=>new Promise((ok,bad)=>{
  const s=document.createElement('script');s.onload=()=>{s.remove();ok()};s.onerror=()=>{s.remove();bad(Error('查看器文件缺失'))};
  s.src=url;document.head.appendChild(s)
 });
 let engine=null;
 async function bundle(row,signal){
  let buf;
  if(!offline){
   const r=await fetch(path(row.file),{credentials:'same-origin',redirect:'error',mode:'same-origin',signal});
   if(!r.ok)throw Error('模型暂时无法读取，请检查私站登录状态');
   buf=await r.arrayBuffer();
  }else{
   window.sfPacked??=Object.create(null);
   await load('./offline/'+row.id+'.js');
   const raw=window.sfPacked[row.id];delete window.sfPacked[row.id];
   if(!raw)throw Error('离线资源不完整');
   const decoded=atob(raw),bytes=new Uint8Array(decoded.length);
   for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
   buf=bytes.buffer;
  }
  if(!crypto.subtle||await digest(buf)!==row.sha)throw Error('文件校验未通过');
  return buf;
 }
 function stop(){
  serial++;alive?.abort();alive=null;interact?.dispose();interact=null
 }
 function close(){
  stop();dialog.replaceChildren();sync();root.querySelector('[data-card="'+last?.id+'"]')?.focus({preventScroll:true})
 }
 dialog.onclose=close;
 dialog.oncancel=e=>{e.preventDefault();dialog.close()};
 function shift(n){
  const group=selection.includes(last)?selection:rows;
  open(group[(group.indexOf(last)+n+group.length)%group.length]);
 }
 async function open(x,chosen='3d'){
  if(!x)return;
  stop();last=x;mode=chosen;sync(x.id);
  const id=serial,ctrl=new AbortController();alive=ctrl;
  const study=x.action,cam=x.code==='ROYAL',extra=x.edition==='F1';
  const related=extra&&x.base?byId(x.source):additions.find(y=>y.source===x.id&&y!==x);
  const d=x.dims.map(t=>Math.round(t*1000)).join(' × ');
  dialog.innerHTML=`<div class="sg-wrap sg-modal-head"><h2 id="sg-name">${esc(x.name)}</h2><div class="sg-tabs">
   <button data-op="prev" aria-label="上一件">←</button><button data-op="next" aria-label="下一件">→</button><button data-op="close">关闭</button></div></div>
  <div class="sg-panel"><section><div class="sg-canvas" id="sg-canvas"></div>
  <div class="sg-cmd"><button data-op="mode">${mode==='3d'?(x.made?'看结构图':'看渲染图'):'查看三维'}</button>
  <button data-op="rotate" hidden>转 45°</button><button data-op="zoom" hidden>放大</button><button data-op="swap" hidden>${cam?'切到透视':'切到正交'}</button>
  <button data-op="reset" hidden>复位</button></div>
  <div class="sg-cmd" id="sg-parts" hidden><button data-op="shelf" aria-pressed="true">悬吊架</button><button data-op="chairs" aria-pressed="true">餐椅</button></div>
  <span class="sg-foot" id="sg-note" role="status"></span></section><section class="sg-details">
  <span class="sg-kicker">${esc(x.id)}　/　${esc(x.series)}</span>
  <p>${x.made?esc(x.origin+' · '+x.support+' · '+x.pieces+' 个部件。可复用和运镜，仅作静态创作示意。'):x.casting?'可按分镜自动选用。'+esc(x.kind)+' · '+esc(x.casting.support)+' · '+esc(x.casting.motion)+'。'+(x.casting.rig==='still'?'可展示不同机位，不做部件开合。':'仅支持已核验的动作。'):esc(x.note)}</p>
  <div class="sg-links">${link(x.file,'下载 GLB','sg-main')}${link(x.photo,x.made?'结构图':'渲染图')}${x.space?link(x.blend,'场景工程'):''}</div>
  ${extra?`<p class="sg-mute">F1 · ${esc(x.feature)}。模型按分镜设置姿态，GLB 中不含预录动画。</p>`:''}
  ${x.made?'<div class="sg-cmd"><button data-op="trial">试选一镜</button></div>':''}
  ${extra||related?`<div class="sg-cmd sg-fit">${extra?'<button data-op="trial">试选一镜</button>':''}${related?`<button data-op="related">${extra?'对照原模型':'查看厨房补件'}</button>`:''}</div>`:''}
  ${study?`<div class="sg-rule"><h3>${esc(study.name)}</h3><div class="sg-proof">${study.stills.map((f,i)=>`<a href="${path(f)}" target="_blank" rel="noopener"><img alt="${i?'观察状态':'初始状态'}" src="${path(f)}">第 ${i?study.frame:1} 帧</a>`).join('')}</div><p>${esc(study.text)}</p><div class="sg-links">${link(study.blend,'下载动作工程')}${offline?'':`<a href="/sofia-film?source=studio-${study.id}">用这个选题写脚本 →</a>`}</div></div>`:''}
  <p class="sg-mute sg-rule">模型包围盒约 ${d} mm，${x.made?'仅用于构图，不代表实物尺寸。':'按照片估算，不作产品尺寸。'+x.pieces+' 个网格对象。'}</p>
  ${x.space?`<p>使用模型　${esc(x.members.join('、'))}</p>`:''}
  <details><summary>版本与文件校验</summary>
  ${x.original?`<p>V4 原登记 · 待找回</p><code>${x.original}</code>`:''}
  ${x.made?'M1 · 自主建模':extra?'F1 · 厨房补件':'R1 · 重建 GLB'}<code>${x.sha}</code></details>
  </section></div>`;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  const canvas=el('canvas'),note=el('note');
  const image=()=>{canvas.innerHTML=`<img src="${path(x.photo)}" alt="${esc(x.name)} 的重建渲染图">`};
  if(mode!=='3d'){image();note.textContent=x.made?'按模型部件投影的结构图。':'本帧来自重建模型。';return}
  note.textContent='正在核验并载入三维模型…';image();
  try{
   const pending=engine??=(window.sfDisplayGLB?Promise.resolve():load(offline?'./offline/engine.js':'/studio-engine.js').catch(e=>{engine=null;throw e}));
   const [buf]=await Promise.all([bundle(x,ctrl.signal),pending]);
   if(serial!==id)return;
   const current=await window.sfDisplayGLB(canvas,buf,cam);
   if(serial!==id){current?.dispose();return}
   if(!current)throw Error('无法初始化三维模型');
   interact=current;
   for(const op of ['rotate','zoom','swap','reset'])dialog.querySelector('[data-op="'+op+'"]').hidden=false;
   if(x.id==='ROYAL-dining')el('parts').hidden=false;
   note.textContent='拖动旋转，滚轮或双指缩放。'+(cam?'Royal 默认正交视图。':'');
  }catch(e){
   if(id!==serial)return;
   image();note.textContent=(e.message?.includes('校验')?'模型校验未通过。':'暂时无法打开三维视图，请使用支持 WebGL 2 的浏览器。')+'已显示重建渲染图。';
   mode='photo';dialog.querySelector('[data-op="mode"]').textContent='重试三维';
  }
 }
 dialog.onclick=e=>{
  const b=e.target.closest('[data-op]');if(!b)return;
  const op=b.dataset.op;
  if(op==='close')dialog.close();
  if(op==='prev'||op==='next')shift(op==='prev'?-1:1);
  if(op==='related'){
   const related=last.edition==='F1'?byId(last.source):additions.find(y=>y.source===last.id);
   if(related)open(related);
   return;
  }
  if(op==='trial'){
   const trial=root.querySelector('#sf-trial');
   if(typeof trial?.previewFit==='function'){dialog.close();trial.previewFit(last.source,last.made?last.name:'')}
   return;
  }
  if(op==='mode')open(last,mode==='3d'?'photo':'3d');
  if(!interact)return;
  if(op==='rotate')interact.rotate(Math.PI/4);
  if(op==='zoom')interact.zoom(1.22);
  if(op==='reset')interact.reset();
  if(op==='swap')b.textContent=interact.swap()?'切到透视':'切到正交';
  if(op==='shelf'||op==='chairs'){
   const visible=b.getAttribute('aria-pressed')!=='true';
   interact.group(op==='shelf'?'ROYAL.H01':'ROYAL.S01',visible);
   b.setAttribute('aria-pressed',String(visible));
  }
 };
 measure();if(qs.has('model'))open(byId(qs.get('model')),qs.get('photo')==='1'?'photo':'3d');
 window.addEventListener('pagehide',stop,{once:true});
 return ()=>{
  window.removeEventListener('pagehide',stop);
  dialog.onclose=dialog.oncancel=null;
  if(dialog.open)dialog.close();
  stop();
 };
};
