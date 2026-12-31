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
 // These are display groups only. Never change the casting index or saved identifiers.
 const groups=[
  ['storage','柜架收纳','sideboard wall vanitywall pantry wardrobe showcase coffeewall shelf entry tv wine rack jewel watchcase grid nightstand',/(?:柜|柜体|置物架|收纳架|书架|挂架|搁架|层架|收纳盒|衣帽架|鞋架|收纳格)$/],
  ['seating','沙发座椅','barseat chair easy sofa bench office stool',/(?:椅|沙发|凳|座墩|坐墩)$/],
  ['tables','桌几吧台','table teatable desk endtable vanity bar',/(?:桌|桌子|几|吧台|梳妆台|写字台)$/],
  ['beds','床与床头','headwall bed',/(?:床|床架|床头板|床头墙|床垫)$/],
  ['kitchen','餐厨用品','kitchen appliance fridge coffee pot wineware island',/(?:橱柜|厨柜|冷藏柜|水槽|洗菜盆|龙头|锅|灶|炉|烤箱|冰箱|咖啡机|岛台|餐具|杯|碗|盘子)$/],
  ['decor','灯饰摆件','floorlight light mirror tray scent vase',/(?:灯|镜|装饰画|挂画|摆件|花瓶|花盆|绿植|托盘)$/],
  ['daily','日用配饰','bag hat hatbox watch books',/(?:花洒|喷头|毛巾架|浴巾架|皂盒|洗手盆|面盆|毛巾|水瓶|液瓶|按压瓶|香皂|牙刷|书|包|帽|表)$/],
  ['other','其他','',null]
 ];
 const typeGroup=new Map(groups.flatMap(([k,,types])=>types?types.split(' ').map(t=>[t,k]):[]));
 const items=[...made,...book.rows,...additions];
 const canTrial=!!config&&book.rows.every(x=>x.casting);
 const movable=x=>!!x.casting?.rig&&x.casting.rig!=='still';
 const categoryOf=x=>{
  const core=x.edition==='F1'?byId(x.source):x;
  const type=typeGroup.get(core?.casting?.type);
  if(type)return type;
  if(x.edition==='F1')return 'kitchen';
  const name=String(x.name||'').replace(/[\s（）()]+/g,'');
  // Prefer the most specific suffix, e.g. 橱柜 before 柜, 冷藏柜 before 柜.
  let best='other',length=0;
  for(const [id,,,exp] of groups){
   const n=exp?name.match(exp)?.[0].length:0;
   if(n>length){length=n;best=id}
  }
  return best;
 };
 const categories=new Map(items.map(x=>[x,categoryOf(x)]));
 const present=groups.filter(([k])=>items.some(x=>categories.get(x)===k));
 const titles=Object.fromEntries(groups.map(([k,name])=>[k,name]));
 const sourceOf=x=>x.made?'made':x.edition==='F1'?'kitchen':'base';
 const sources={all:'全部来源',base:'基础模型',...(own||book.madeUnavailable?{made:'我的模型'}:{}),...(supplement?{kitchen:'厨房补件'}:{})};
 const capabilities={all:'全部动作',dynamic:'支持部件动作',still:'静态展示'};
 const option=(list,k)=>Object.entries(list).map(([v,n])=>`<option value="${v}"${k===v?' selected':''}>${esc(n)}</option>`).join('');
 const seriesList={all:'全部系列',...Object.fromEntries(Object.entries(codes).filter(([k])=>items.some(x=>x.code===k)))};
 const familyName=x=>x.made?'我的模型':x.edition==='F1'?'厨房补件':codes[x.code]||x.series;
 const cap=x=>movable(x)?x.casting.motion:x.action?'有演示':'';
 const displayCard=x=>`<button type="button" class="sg-item" data-card="${esc(x.id)}">
 <img src="${path(x.photo)}" alt="" loading="lazy" decoding="async">
 <b>${esc(x.name)}</b><span>${x.space?esc(x.members.length+' 件组合'):esc(familyName(x))}${cap(x)?`<i>${esc(cap(x))}</i>`:''}</span></button>`;
 let sceneView=set==='spaces';
 let category=present.some(([k])=>k===qs.get('category'))?qs.get('category'):'all';
 let capability=set==='dynamic'?'dynamic':Object.hasOwn(capabilities,qs.get('action'))?qs.get('action'):'all';
 let example=set==='motion'||qs.get('example')==='1',edition=set==='new'||qs.get('edition')==='new';
 let origin=Object.hasOwn(sources,qs.get('set'))?qs.get('set'):'all';
 if(config&&!Object.hasOwn(seriesList,series))series='all';
 const filterCount=()=>Number(origin!=='all')+Number(series!=='all')+Number(capability!=='all')+Number(example);
 const viewState=()=>sceneView?{set:'spaces'}:{set:origin!=='all'?origin:null,series:series!=='all'?series:null,
  category:category!=='all'?category:null,action:capability!=='all'?capability:null,example:example?'1':null,edition:edition?'new':null};
 const queryText=x=>[x.id,x.name,x.kind,x.series,x.feature,x.keywords,x.casting?.motion,x.action?.name,x.support,x.space?'组合场景':familyName(x),
  ...(x.casting?.keywords||[]),...(x.members||[]).map(s=>s+' '+(byId(s)?.name||''))].filter(Boolean).join(' ').normalize('NFKC').toLowerCase();
 const card=x=>`<button type="button" class="sg-item" data-card="${esc(x.id)}"><img src="${path(x.photo)}" alt="" loading="lazy" decoding="async"><b>${esc(x.name)}</b><span>${esc(x.id)}<i>${x.made?esc(x.pieces+' 部件'):x.edition==='F1'?esc(x.feature):x.casting?esc(x.casting.motion):x.action?'有场景演示':x.space?'组合 · 6 项':esc(x.kind)}</i></span></button>`;
 const quota=book.online?`${link(book.zip,(supplement?'下载 R1 原库 · ':'下载整库 · ')+(book.size/1e6).toFixed(1)+' MB','sg-main')}`:'';
 const workshop=own?`<div class="sg-made" id="sg-workshop" ${config?'':'hidden'}>
 <div class="sg-wrap"><div><b>${config?'常用物件':'自主建模'}</b><p class="sg-mute">${book.readOnly?'当前空间只读，可查看建模示例。':'创建后保存在「我的模型」，不收取费用。'}</p></div>
 <div class="sg-links"><select id="sg-shape" aria-label="选择装配物件">${['花洒','哑黑方形花洒','黄铜花洒','毛巾架','双层毛巾架','台灯','壁灯','墙面置物架','洗手液瓶'].map(v=>'<option>'+v+'</option>').join('')}</select>
 <button class="sg-main" type="button" id="sg-build"${book.readOnly?' disabled':''}>创建并保存</button></div></div>
 <p class="sg-mute" id="sg-feedback" role="status"></p>
 <details ${qs.get('proof')==='1'?'open':''}><summary>查看 Blender 实测图</summary>
 <p class="sg-mute">以下是建模示例，未添加到你的模型中。</p>
 <p class="sg-mute"><a href="/api/sofia/studio/media/workshop/verified.zip" download>下载实测样件 · GLB 与校验清单</a></p>
 <div class="sg-examples">${['花洒与毛巾架','顶喷细节','玄关钥匙树','台灯','桌面耳机架'].map((n,i)=>`<figure><img loading="lazy" src="/api/sofia/studio/media/workshop/${[1,2,4,5,6][i]}.webp" alt="${n}"><figcaption>${n}</figcaption></figure>`).join('')}</div></details></div>`:'';
 const registry=`<details class="sg-registry" id="sg-archive"><summary>核对旧文件和版本记录</summary>
 <p class="sg-mute">沿用历史编号，原文件尚未找回。选取解压后的文件，可在本机比对历史记录。不会上传或替换文件。</p>
 <input type="file" multiple id="sg-compare" aria-label="选择解压后的本机模型"><p id="sg-result" role="status"></p>
 <div class="sg-links sg-rule">${link('catalog/v4.csv','历史目录')}${link('components.csv','R1 部件索引')}${link('SHA256SUMS.txt','包内校验清单')}</div>
 ${book.digest?`<p class="sg-mute">R1 整包 SHA-256</p><code>${esc(book.digest)}</code>`:''}
 ${supplement?`<p class="sg-mute">F1 厨房补件 SHA-256</p><code>${esc(supplement.digest)}</code>`:''}
 </details>`;
 const legacy=()=>`<section class="sg-head">
  <div class="sg-wrap"><div><span class="sg-kicker">SOFIA　/　V4 · 重建版 R1</span><h2>原库 ${book.rows.length} 件${supplement?' · 补件 '+additions.length+' 件':''}${own?' · 自建 '+made.length+' 件':''}</h2>
  ${book.madeUnavailable?'<p class="sg-issue" role="alert">个人目录未能读取，已有模型会保留。<button type="button" id="sg-reload">重新读取</button></p>':''}
  ${book.readOnly?'<p class="sg-mute">当前空间只读，可浏览和下载。</p>':''}
  <p class="sg-mute">${castable?'原库可逐镜选用和运镜，其中 7 件可做指定动作。':'含 3 件通用软装。'}另有两套组合场景、五份 Blender 动作工程。${supplement?'厨房补件单独保存。':''}</p></div><div class="sg-links">${quota}${supplement?link(supplement.zip,'下载厨房补件 · '+(supplement.bytes/1e6).toFixed(1)+' MB'):''}${link('comparison.csv','逐件核对表')}</div></div>
  <div class="sg-rule sg-wrap"><span class="sg-title">模型为重建示意，仅供内部预览与测试。</span>${link('review.txt','查看对照结论')}</div>
 </section>
 ${!offline&&castable?'<div id="sf-trial"></div>':''}
 <section class="sg-body"><div class="sg-tabs" id="sg-set">${tabs(Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v+' '+rowsFor(k).length])),set)}</div>
 <div class="sg-wrap sg-filter"><div class="sg-tabs" id="sg-family"></div><input type="search" id="sg-query" placeholder="搜索品名、动作或编号" aria-label="搜索品名、动作或编号" maxlength="80"></div>
 <div class="sg-wrap sg-rule"><span id="sg-count" class="sg-title" role="status"></span><a href="#sg-archive">核对旧文件 ↓</a></div>
 <p class="sg-mute" id="sg-hint"></p>
 ${workshop}
 <div id="sg-items" class="sg-grid sg-rule"></div></section>
 ${registry}`;
 const icon=(path)=>`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
 const panel=(id,title,html)=>`<dialog class="sg-modal sg-toolbox" id="sg-${id}" aria-labelledby="sg-${id}-title">
  <div class="sg-modal-head sg-wrap"><h2 id="sg-${id}-title">${title}</h2><button type="button" data-dismiss aria-label="关闭${title}">${icon('M5 5l10 10M15 5 5 15')}</button></div>
  <div class="sg-tool-content">${html}</div></dialog>`;
 const directory=()=>`<section class="sg-body sg-directory" aria-label="三维资产库">
  <div class="sg-toolbar">
   <div class="sg-switch" id="sg-set" role="group" aria-label="浏览内容">
    ${tabs({all:'模型'+(book.madeUnavailable?'':' '+items.length),spaces:'组合场景 '+book.spaces.length},sceneView?'spaces':'all')}
   </div>
   <div class="sg-find">
    <label class="sg-search">${icon('M14 8.5a5.9 5.9 0 1 1-11.8 0 5.9 5.9 0 0 1 11.8 0ZM12.5 12.7 17.3 17.5')}
     <input type="search" id="sg-query" placeholder="搜索名称、动作或编号" aria-label="搜索名称、动作或编号" maxlength="80" autocomplete="off">
    </label>
    <button type="button" id="sg-filter" aria-expanded="${!!filterCount()}" aria-controls="sg-filters">${icon('M2.5 5.5h4m4 0h7M2.5 14.5h7m4 0h4M10.5 5.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0M13.5 14.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0')}<span id="sg-filter-label">筛选</span></button>
   </div>
   <div class="sg-entry">
    ${own&&!book.readOnly?`<button class="sg-main" type="button" id="sg-add">${icon('M10 3v14M3 10h14')}新建模型</button>`:''}
    <details class="sg-tools" id="sg-tools">
     <summary>更多 ${icon('m5 8 5 5 5-5')}</summary>
     <div>${canTrial?'<button type="button" id="sg-try">镜头预览</button>':''}
     <button type="button" id="sg-manage">下载与版本</button></div>
    </details>
   </div>
  </div>
  ${book.madeUnavailable?'<p class="sg-issue" role="alert">暂时无法加载我的模型，已保存的模型不会丢失。<button type="button" id="sg-reload">重新读取</button></p>':''}
  ${book.readOnly?'<p class="sg-mute">当前空间只读，可浏览和下载。</p>':''}
  <div class="sg-categories" id="sg-category" role="group" aria-label="物品类别">${tabs({all:'全部',...Object.fromEntries(present.map(([k,n])=>[k,n]))},category)}</div>
  <div id="sg-filters" class="sg-filters" ${filterCount()?'':'hidden'}>
   <label>来源<select id="sg-source">${option(sources,origin)}</select></label>
   <label>系列<select id="sg-family">${option(seriesList,series)}</select></label>
   <label>模型动作<select id="sg-action">${option(capabilities,capability)}</select></label>
   <label class="sg-example"><input id="sg-example" type="checkbox" ${example?'checked':''}>有演示案例</label>
  </div>
  <div class="sg-results" id="sg-results">
   <span id="sg-count" class="sg-title" role="status" aria-live="polite"></span>
   <button id="sg-clear" type="button">清空筛选</button>
  </div>
  <div id="sg-items" class="sg-grid"></div>
 </section>
 ${own?panel('new','新建模型',workshop):''}
 ${canTrial?panel('audition','镜头预览','<div id="sf-trial"></div>'):''}
 ${panel('manage-panel','下载与版本',`
 <p class="sg-rights">模型按参考图重建，仅供内部预览和动作测试。尺寸请以实物为准。</p>
 <h3>下载模型包</h3>
 <div class="sg-links">${book.online?link(book.zip,'基础模型 · '+(book.size/1e6).toFixed(1)+' MB'):''}
 ${supplement?link(supplement.zip,'厨房补件 · '+(supplement.bytes/1e6).toFixed(1)+' MB'):''}</div>
 <div class="sg-links">${link('comparison.csv','逐件核对表')}${link('review.txt','重建对照说明')}</div>
 ${own&&book.readOnly?'<button id="sg-show-proof" type="button">查看建模示例</button>':''}
 <div class="sg-rule sg-wrap"><h3>版本记录</h3><button id="sg-new-items" type="button">查看 V4 新增模型（${rowsFor('new').length}）</button></div>
 ${registry}`)}`;
 root.innerHTML=`<div class="sg">${config?directory():legacy()}
 <dialog class="sg-modal" aria-labelledby="sg-name" id="sg-dialog"></dialog></div>`;
 const dialog=el('dialog');
 if(book.madeUnavailable&&config)el('reload').onclick=()=>config.reopen();
 function sync(id){
  if(config){
   const p=new URLSearchParams();
   for(const [k,v] of Object.entries({...viewState(),model:id,photo:id&&mode==='photo'?'1':null}))
    if(v)p.set(k,v);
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
  feedback.textContent='正在创建模型…';
  try{
   const r=await fetch('/api/sofia/studio/workshop',{method:'POST',mode:'same-origin',redirect:'error',credentials:'same-origin',
    headers:{'X-Workspace-Id':'sofia','Content-Type':'application/json'},
    body:JSON.stringify({name:el('shape').value,confirmed:true})});
   const data=await r.json();
   if(!r.ok||!/^MAKE-[a-f0-9]{24}$/.test(data.id))throw Error(data.error||'未找到新模型。');
   if(config){if(config.current())config.reopen(new URLSearchParams({set:'made',model:data.id}))}
   else location.assign('/#ai-config/assets?set=made&model='+encodeURIComponent(data.id));
  }catch(e){feedback.textContent=e.message||'未入库，请稍后再试。';button.disabled=false}
 };
 const updateTabs=(group,key)=>group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pick===key));
 let expanded=!!filterCount();
 const available=sceneView=>sceneView?book.spaces:items;
 const indexText=new Map(rows.map(x=>[x,queryText(x)]));
 function renderDirectory(){
  const terms=el('query').value.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const modelFilter=x=>(category==='all'||categories.get(x)===category)&&
   (origin==='all'||sourceOf(x)===origin)&&(series==='all'||x.code===series)&&
   (capability==='all'||movable(x)===(capability==='dynamic'))&&(!example||x.action)&&(!edition||x.new);
  selection=available(sceneView).filter(x=>(sceneView||modelFilter(x))&&terms.every(term=>indexText.get(x).includes(term)));
  updateTabs(el('set'),sceneView?'spaces':'all');updateTabs(el('category'),category);
  el('category').hidden=el('filter').hidden=sceneView;
  el('filter').setAttribute('aria-expanded',String(expanded&&!sceneView));
  el('filters').hidden=sceneView||!expanded;
  el('filter-label').textContent='筛选'+(filterCount()?' '+filterCount():'');
  el('source').value=origin;el('family').value=series;el('action').value=capability;el('example').checked=example;
  const tags=sceneView?[]:[titles[category],origin!=='all'&&sources[origin],series!=='all'&&codes[series],
    capability!=='all'&&capabilities[capability],example&&'有演示案例',edition&&'V4 新增'].filter(Boolean);
  const filtered=!!(tags.length||terms.length);
  el('results').hidden=!filtered;
  const unavailable=!sceneView&&book.madeUnavailable&&origin==='made';
  const noun=sceneView?' 个场景':' 件模型';
  el('count').textContent=unavailable?'我的模型暂时无法加载':[...tags,(book.madeUnavailable&&!sceneView?'已加载 ':'')+selection.length+noun].join(' · ');
  const none=origin==='made'&&!made.length&&!sceneView&&!terms.length?'还没有自己的模型':sceneView?'没有符合条件的场景':'没有符合条件的模型';
  const grid=el('items');
  grid.className=sceneView?'sg-scenes':'sg-grid';
  grid.innerHTML=selection.map(displayCard).join('')||`<div class="sg-empty"><b>${unavailable?'请重新读取我的模型':none}</b>${unavailable?'':origin==='made'&&!made.length&&!book.readOnly?'<p>点击「新建模型」即可添加。</p>':'<p>试试其他关键词，或清空筛选。</p>'}</div>`;
 }
 function measure(){
  if(config)return renderDirectory();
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
 function bindDirectory(){
  const field=el('query'),tools=el('tools'),menu=tools.querySelector('summary');
  const redraw=()=>{measure();sync()};
  const reset=()=>{series=origin=capability=category='all';example=edition=false;field.value=''};
  el('clear').onclick=()=>{reset();redraw();field.focus({preventScroll:true})};
  const terms={all:'',spaces:''};
  el('set').onclick=e=>{
   const id=e.target.closest('button[data-pick]')?.dataset.pick;
   if(!id||sceneView===(id==='spaces'))return;
   terms[sceneView?'spaces':'all']=field.value;
   sceneView=id==='spaces';field.value=terms[id];redraw();
  };
  el('category').onclick=e=>{
   const key=e.target.closest('button[data-pick]')?.dataset.pick;
   if(!key)return;
   category=key;redraw();
  };
  el('filter').onclick=()=>{
   expanded=!expanded;
   el('filter').setAttribute('aria-expanded',String(expanded));el('filters').hidden=!expanded;
  };
  el('filters').onchange=()=>{
   series=el('family').value;origin=el('source').value;capability=el('action').value;example=el('example').checked;redraw();
  };
  const show=(id,trigger)=>{
   const target=el(id);
   if(!target||!config.current())return;
   if(tools.open){tools.open=false;menu.focus({preventScroll:true})}
   target.showModal();
   if(trigger)target.onclose=()=>{if(config.current())trigger.focus({preventScroll:true})};
  };
  const closeMenu=()=>{if(tools.open){tools.open=false;menu.focus({preventScroll:true})}};
  const dismiss=e=>{if(tools.open&&!e.composedPath().includes(tools))tools.open=false};
  root.ownerDocument.addEventListener('pointerdown',dismiss,true);
  root.ownerDocument.addEventListener('focusin',dismiss,true);
  tools.onkeydown=e=>{if(e.key==='Escape'&&tools.open){e.preventDefault();closeMenu()}};
  const panels=[el('audition'),el('new'),el('manage-panel')].filter(Boolean);
  for(const box of panels)box.querySelector('[data-dismiss]').onclick=()=>box.close();
  if(el('try'))el('try').onclick=()=>{closeMenu();root.querySelector('#sf-trial')?.openTrial?.()};
  el('manage').onclick=()=>show('manage-panel',menu);
  el('new-items').onclick=()=>{
   sceneView=false;reset();edition=true;redraw();el('manage-panel').close();
  };
  if(el('add'))el('add').onclick=()=>show('new',el('add'));
  if(el('show-proof'))el('show-proof').onclick=()=>{
   el('manage-panel').close();el('workshop').querySelector('details').open=true;show('new',menu);
  };
  if(own&&qs.get('proof')==='1'&&!qs.get('model')&&qs.get('try')!=='1'){show('new',el('add')||menu);sync()}
  return ()=>{
   root.ownerDocument.removeEventListener('pointerdown',dismiss,true);
   root.ownerDocument.removeEventListener('focusin',dismiss,true);
   for(const box of panels){box.onclose=null;if(box.open)box.close()}
  };
 }
 const disposeDirectory=config?bindDirectory():null;
 if(!config){
  el('set').onclick=e=>{if(e.target.dataset.pick){set=e.target.dataset.pick;series='all';el('query').value='';measure();sync()}};
  el('family').onclick=e=>{if(e.target.dataset.pick){series=e.target.dataset.pick;measure();sync();el('family').querySelector('[aria-pressed=true]')?.focus({preventScroll:true})}};
 }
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
 if(!config)el('archive').previousElementSibling.querySelector('a[href="#sg-archive"]').onclick=()=>{el('archive').open=true};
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
  stop();dialog.replaceChildren();sync();
  if(!el('audition')?.open)root.querySelector('[data-card="'+last?.id+'"]')?.focus({preventScroll:true})
 }
 dialog.onclose=close;
 dialog.oncancel=e=>{e.preventDefault();dialog.close()};
 function shift(n){
  const group=selection.includes(last)?selection:config?available(!!last.space):rows;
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
   <button data-op="prev" aria-label="上一件">上一件</button><button data-op="next" aria-label="下一件">下一件</button><button data-op="close">关闭</button></div></div>
  <div class="sg-panel"><section><div class="sg-canvas" id="sg-canvas"></div>
  <div class="sg-cmd"><button data-op="mode">${mode==='3d'?(x.made?'看结构图':'看渲染图'):'查看三维'}</button>
  <button data-op="rotate" hidden>转 45°</button><button data-op="zoom" hidden>放大</button><button data-op="swap" hidden>${cam?'切到透视':'切到正交'}</button>
  <button data-op="reset" hidden>复位</button></div>
  <div class="sg-cmd" id="sg-parts" hidden><button data-op="shelf" aria-pressed="true">悬吊架</button><button data-op="chairs" aria-pressed="true">餐椅</button></div>
  <span class="sg-foot" id="sg-note" role="status"></span></section><section class="sg-details">
  <span class="sg-kind">${esc(x.space?'组合场景':titles[categories.get(x)])} · ${esc(familyName(x))}</span>
  <p>${x.made?esc([x.origin,x.support,x.pieces+' 个部件'].filter(Boolean).join(' · ')):x.casting?esc([x.casting.support,movable(x)?x.casting.motion:'静态展示'].filter(Boolean).join(' · ')):esc(extra?x.feature:x.note)}</p>
  <p class="sg-mute">${x.made?'自建模型':'重建模型'}仅供内部预览和动作测试，尺寸以实物为准。</p>
  <div class="sg-links">${canTrial&&!x.space?'<button class="sg-main" type="button" data-op="trial">镜头预览</button>':''}${link(x.file,'下载 GLB',canTrial&&!x.space?'':'sg-main')}${link(x.photo,x.made?'结构图':'渲染图')}${x.space?link(x.blend,'场景工程'):''}</div>
  ${extra?'<p class="sg-mute">补件姿态随分镜设置，下载的模型不含预录动画。</p>':''}
  ${related?`<div class="sg-cmd sg-fit"><button data-op="related">${extra?'对照基础模型':'查看厨房补件'}</button></div>`:''}
  ${study?`<div class="sg-rule"><h3>${esc(study.name)}</h3><div class="sg-proof">${study.stills.map((f,i)=>`<a href="${path(f)}" target="_blank" rel="noopener"><img alt="${i?'观察状态':'初始状态'}" src="${path(f)}">第 ${i?study.frame:1} 帧</a>`).join('')}</div><p>${esc(study.text)}</p><div class="sg-links">${link(study.blend,'下载动作工程')}${offline?'':`<a href="/sofia-film?source=studio-${study.id}">用这个选题写脚本 →</a>`}</div></div>`:''}
  <p class="sg-mute sg-rule">模型外形约 ${d} mm</p>
  ${x.space?`<p>使用模型　${esc(x.members.map(id=>byId(id)?.name||id).join('、'))}</p>`:''}
  <details><summary>编号与文件校验</summary><p>模型编号</p><code>${esc(x.id)}</code>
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
   if(related)open(related,mode);
   return;
  }
  if(op==='trial'){
   const trial=root.querySelector('#sf-trial');
   if(typeof trial?.previewFit==='function'){
    dialog.close();trial.previewFit(last.source,last.edition==='F1'?'':last.name,last.edition==='F1'?'':last.id);
   }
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
  disposeDirectory?.();
  dialog.onclose=dialog.oncancel=null;
  if(dialog.open)dialog.close();
  stop();
 };
};
