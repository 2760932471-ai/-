// Read-only views of the coordinator's approved plan and the director's board.
// Never let a model provide an image URL or an executable camera expression.
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const photo=id=>/^MAKE-[a-f0-9]{24}$/.test(id)?'/api/sofia/studio/media/made/'+id+'.svg':'/api/sofia/studio/media/v4r1/thumb/'+encodeURIComponent(id)+'.jpg';
const group={NOAH:'诺亚',CALE:'卡乐',ROYAL:'Royal 皇家',NINI:'NINI 轻法式',FAYVEN:'Fayven Master',COMMON:'通用软装'};
const motion={still:'静物展示',doors:'双门联动',chair:'拉出餐椅',drawer:'抽屉滑轨',tray:'托盘提放'};
const makeOptions=(items,selected)=>Object.entries(items).map(([v,n])=>`<option value="${esc(v)}" ${selected===v?'selected':''}>${esc(n)}</option>`).join('');
const link=id=>'/#ai-config/assets?model='+encodeURIComponent(id);
const $=id=>document.getElementById(id);
const format=t=>new Date(t).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
function cards(rows,compact=false){
 if(!rows?.length)return '';
 return `<div class="sf-cast${compact?' candidates':''}">${rows.map(x=>`<a href="${x.fitted?link(x.id+'-F1')+'&amp;set=kitchen':link(x.id)}" target="_blank" rel="noopener">
 <img src="${x.fitted?'/api/sofia/studio/media/fittings/'+encodeURIComponent(x.id)+'.jpg':photo(x.id)}" width="84" height="68" loading="lazy" decoding="async" alt=""><div><b>${esc(x.name||x.id)}</b><small>${esc([x.made?'我的模型':x.fitted?'厨房补件':group[x.series]||x.series,x.motion].filter(Boolean).join(' · '))}</small></div></a>`).join('')}</div>`;
}
export function sfSourceCard(info){
 if(!info)return '';
 return `<details class="sf-routes pad"><summary>已查渠道与依据 · ${format(info.at)}</summary>
 <p class="note pad">检索词　${esc(info.query)}</p>
 ${info.routes.map(x=>`<p class="note">${esc(x.channel)}　${esc(x.error||x.count+' 条')}</p>`).join('')}
 ${info.evidence.map(e=>`<h4>${esc(e.ref)} · ${esc(e.title)}　${info.usable.includes(e.ref)?'候选原文':'未采信'}</h4><p class="note">${esc(e.text)}</p>`).join('')}
 ${info.ideas.map(e=>`<h4>创意参考 · ${esc(e.title)}</h4><p class="note">${esc(e.excerpt)}</p>`).join('')}
 <p class="note pad">灵感和重建模型仅作创意参考。事实须核对可引用的原文。</p></details>`;
}
export function sfCastingPlan(plan,choice,failed){
 const info=plan?.research;
 if(!info)return failed?'<p class="warn pad">总控计划暂未更新。请检查要求或来源后重试。</p><button class="pad" id="retry-plan">重新检查</button>':'<p class="note pad" role="status">正在核对可用材料与三维资产…</p>';
 const first=info.candidates.slice(0,3);
 const text=info.unresolved?(info.missing?.length?'缺少可核对的'+esc(info.missing.join('、'))+'原文。':'还缺能支撑本次要求的原文。'):info.need.hard?'已有相关原文，分镜引用须逐条核对。':'可以直接写稿，无需等待调查。';
 const name=plan.series?group[plan.series]:'跨系列';
 return `<p class="sf-decision pad${info.unresolved?' pending':''}">${text}</p>${info.suggestion?`<p class="note pad">${esc(info.suggestion)}</p>`:''}
 <p class="note pad">${first.length?'以下为'+esc(name)+'候选。成稿后按每一镜的主体、配件和动作重新选择。':'成稿后逐镜核对主体和配件。缺少静物时，总控会尝试设计、建模、校验并入库。'}</p>
 ${cards(first,true)}
${sfSourceCard(info)}`;
}
export function sfPageOptions(info){
 if(!info?.pages?.length||info.need.local)return '';
 return `<div class="sf-page-options pad"><span class="note">可核对的来源 · 选择后再授权</span>
 ${info.pages.map((p,i)=>`<button type="button" data-page="${i}" aria-pressed="${info.url===p.url}" title="${esc(p.url)}">${esc(p.platform)} · ${esc(p.title)}</button>`).join('')}</div>`;
}
export function sfShotCard(shot,catalogue){
 const rows=shot.assets.map(id=>catalogue.find(x=>x.id===id)).filter(Boolean).map(row=>shot.cast?.find(c=>c.id===row.id)?.fit?{...row,fitted:true,motion:row.feature||'已补件'}:row);
 const pose=({show:'',open:'展开',close:'复位',hold:'保持',cycle:'往返'})[shot.pose];
 return `<div class="sf-shot-pick">${cards(rows)}
 ${shot.gap?`<div class="warn pad">${esc(shot.gap)}</div>`:''}
 ${shot.reason||shot.camera?.lens?`<details class="sf-shot-source"><summary>选材与机位</summary>
 ${shot.reason?`<p class="note">${esc(shot.reason)}</p>`:''}
 ${!shot.gap&&shot.camera?.lens?`<p class="note">${esc(motion[shot.motion])}${pose?' · '+pose:''}　${esc(shot.camera.lens)} mm　同侧机位</p>`:''}</details>`:''}
 <button class="sf-jump" type="button" data-previs="${shot.index}">预览第 ${shot.index} 镜</button></div>`;
}
export function sfEditShot(j,s,catalogue){
 const i=s.index,intent=j.intent[i-1],manual=j.overrides?.[i]||'auto';
 const possible=s.alternatives||[];
 const entry=x=>`<option value="${esc(x.id)}" ${manual===x.id?'selected':''}>${esc(x.name)} · ${esc(x.id)}</option>`;
 const list=(title,rows)=>rows.length?`<optgroup label="${title}">${rows.map(entry).join('')}</optgroup>`:'';
 const pool=catalogue.filter(r=>!j.plan.series||r.series===j.plan.series||r.series==='COMMON');
 return `<div class="sf-edit">
 <label>画面主体<input id="subject-${i}" maxlength="50" value="${esc(intent.subject)}"></label>
 <label>画面与动作<textarea rows="2" id="visual-${i}" maxlength="220">${esc(s.visual)}</textarea></label>
 <label>主件<select id="asset-${i}"><option value="auto">总控按分镜选择</option>
 ${list('同类候选',pool.filter(x=>possible.includes(x.id)))}
 ${Object.entries(group).map(([id,title])=>list(title,pool.filter(x=>x.series===id&&!possible.includes(x.id)))).join('')}</select></label>
 <p class="note">换品类时请同时改写主体和画面。每次保存都会重新检查前后镜的动作。</p>
 <label>同框配件 · 最多两件，顿号分隔<input id="props-${i}" maxlength="101" value="${esc(intent.props.join('、'))}"></label>
 <div class="sf-choice"><label>主体或配件动作<select id="motion-${i}">${makeOptions(motion,intent.motion)}</select></label>
 <label>动作状态<select id="pose-${i}">${makeOptions({show:'展示',open:'展开',hold:'保持',close:'复位',cycle:'往返'},intent.pose)}</select></label></div>
 <div class="sf-choice"><label>景别<select id="view-${i}">${makeOptions({wide:'全景',medium:'中景',detail:'特写'},s.view)}</select></label>
 <label>运镜<select id="move-${i}">${makeOptions({hold:'固定',slide:'横移',push:'推进'},s.move)}</select></label></div></div>`;
}
export function sfReadEdit(i){
 const read=k=>$(k+'-'+i).value.trim();
 return {asset:read('asset'),subject:read('subject'),visual:read('visual'),
  props:read('props').split(/[、，,]/).map(s=>s.trim()).filter(Boolean),motion:read('motion'),pose:read('pose'),view:read('view'),move:read('move')};
}

export function sfPrevis(j,catalogue){
 const study=j.board.version===1&&['study','reading'].includes(j.board.type);
 const label=j.board.type==='reading'?'分段口播':j.references?.items.length?'三维外观与位置示意':'动态示意预演';
 const count=j.board.shots.filter(s=>!s.gap&&(study||s.cast?.length)).length;
 const retained=j.taskStatus?.code==='unsupported'&&!(study&&j.assist?.reading===j.board);
 return `<section class="box sf-previs${study?' sf-study':''}" id="sf-previs"><div class="flex between wrap"><h2>${study?label:retained?'历史预演':'分镜预演'}</h2><span class="chip">${study?count+' 段 · '+(j.board.frames/24)+' 秒':retained?'仅供回看':count+' / '+j.board.shots.length+' 镜已匹配'}</span></div>
 ${retained?'<p class="warn pad">'+esc(j.taskStatus.detail)+'</p>':''}
 <div class="sf-reel pad">
  <div class="sf-viewport"><div id="sf-canvas"></div><img alt="" id="sf-fallback" hidden>
   <span id="sf-mark"></span><div id="sf-status" role="status">正在准备第 1 镜</div>
   <p id="sf-subtitle"></p>
  </div>
  <div class="sf-shotlist"><p class="note">${study?label:'站内三维预演'} · 9∶16</p>${j.board.shots.map(s=>{
   const hero=study?null:catalogue.find(c=>c.id===s.assets[0]);
   const item=study&&j.references?.items?.find(v=>v.index===s.index);
   const usage=j.assetUse?.segments.find(v=>v.index===s.index);
   const credit=item?'外观参考 · '+item.name+'（'+item.source+'）':!study&&usage?
    (j.assetUse.kind==='full'?'三维主画面':'候选')+' · '+[...new Set(usage.items.map(m=>m.source))].join('、'):'';
   return `<button type="button" data-shot="${s.index}" aria-pressed="false">
    <span>${String(s.index).padStart(2,'0')}</span>
    <div><b>${esc(s.phase)}</b><small>${esc(study?s.caption:s.gap?'待处理 · '+s.gap:hero?.name)}${!study&&!s.gap&&s.assets.length>1?' 等 '+s.assets.length+' 件':''}</small>${credit?`<small class="sf-credit">${esc(credit)}<span data-sf-playback="${s.index}"></span></small>`:''}</div>
    <time>${(s.frames/24).toFixed(1)}s</time></button>`}).join('')}
    ${j.board.shots.some(v=>v.guide?.kind==='seated')?'<p class="note sf18-guide">坐姿和伸腿动作仅在站内预演与本机导出的有声预演中显示。空间大小请到现场试坐确认。Blender 版本保留实物模型和机位，不含这层人物示意。</p>':''}
    ${j.board.shots.some(v=>v.guide?.kind==='walking')?'<p class="note sf18-guide">人物走位仅用于站内预演和本机导出，方便你到现场试走。实际通行空间需现场核对，云端渲染不含这层示意。</p>':''}
    <p class="note">${study?(j.board.type==='study'?'动态示意只说明位置关系，不能据此确定尺寸。':'这一版用于核对断句、时长和配音。尚无经核对的场景画面。'):'预演用于核对画面、动作和字幕。'}</p>
   </div>
 </div>
 <div class="sf-transport"><button class="primary" type="button" id="sf-play">播放</button>
 <input type="range" aria-label="分镜进度" id="sf-seek" min="0" max="${j.board.frames-1}" step="1" value="0">
 <output id="sf-time"></output></div><p class="note" id="sf-detail"></p>
 ${!retained&&count===j.board.shots.length&&j.board.shots.every(s=>s.caption?.trim())&&(study||j.plan?.canFilm)?`
 <div data-sf-voice class="sf-voice">
  <div class="flex between wrap"><b>普通话旁白</b><button type="button" data-speak aria-label="播放预演时使用旁白" aria-pressed="true">旁白已开</button></div>
  <div class="flex wrap sf-pace"><label>旁白节奏 <select data-tempo aria-label="旁白节奏">
   <option value="natural">自然讲述</option><option value="calm">舒缓</option><option value="brisk">轻快</option>
  </select></label><button type="button" data-listen>试听旁白</button><button data-produce class="primary" type="button">生成有声版</button>
   <button type="button" data-cancel hidden>取消合成</button>
   <a class="btn primary" data-save hidden download>下载有声 MP4</a>
  </div>
  <p class="note" role="status" data-progress></p>
  <details><summary>配音与下载说明</summary>
   <p class="note">试听、预演和导出使用同一条旁白。配音在本机完成，首次需下载约 62 MB，请保持页面打开。${study?'导出的'+label+'保留示意标识。':j.state==='ready'?'下载有声版后仍会保留原片。':'可直接导出 540 × 960 有声预演，无需连接云端。'}<a href="/sofia-media/v1/licenses.txt" target="_blank" rel="noopener">配音组件许可</a></p>
  </details>
  <video data-watch hidden playsinline controls aria-label="含普通话旁白的视频"></video>
 </div>`:''}</section>`;
}
// Assign each semantic cue to exactly one panel. The player switches it
// by frame even when the text spans two camera cuts.
export function sfPanelVoice(board,shot){
 if(!board.readingTrack)return shot.caption;
 return board.readingTrack.filter(c=>{
  const mid=c.start+c.frames/2;
  return mid>=shot.start&&mid<shot.start+shot.frames;
 }).map(c=>c.text).join('')||'延续相邻镜头的口播';
}
// Preview, listen and export share one take for the mounted board. An OS
// screen reader cannot supply the audio used by the encoder. Never switch
// speakers or restart a sentence on a subtitle or camera boundary.
function sfNarration(board,root,original,controller){
 const area=root.querySelector?.('[data-sf-voice]');
 if(!area||!area.querySelector)return;
 const el=key=>area.querySelector('[data-'+key+']');
 const button=el('speak'),make=el('produce'),notice=el('progress'),save=el('save'),watch=el('watch'),cancel=el('cancel');
 const tempo=el('tempo'),listen=el('listen'),player=$('player');
 let ctx,node,sourceAt,closed=false,url,abort,pcm,enabled=!globalThis.navigator?.connection?.saveData;
 let waiting=false,parts=[],listening=false,cursor=0,bound=0,whole,token=0,stage='';
 const rate=44100;
 const progress=msg=>{if(!closed)notice.textContent=msg};
 function paint(){
  button.setAttribute('aria-pressed',String(enabled));
  button.textContent=enabled?'旁白已开':'旁白已关';
  listen.textContent=listening?(node?'暂停试听':'取消试听'):cursor?'继续试听':'试听旁白';
  cancel.hidden=!abort;make.disabled=!!abort;make.hidden=!!abort||!save.hidden;tempo.disabled=!!abort;
  button.disabled=listen.disabled=stage==='movie';
 }
 function silence(){
  if(node){node.onended=null;node.stop();node.disconnect();node=null}
  sourceAt=undefined;
 }
 function pause(keep=false){
  if(keep===true&&listening){
   if(node)cursor=Math.max(0,Math.min(bound,ctx.currentTime-sourceAt));
  }else cursor=0;
  waiting=false;silence();
  if(listening){listening=false;paint()}
 }
 function context(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)throw Error('设备不支持实时放音。仍可关闭旁白预演或生成有声版。');
  ctx||=new Audio();
  if(ctx.state!=='running')ctx.resume().catch(()=>progress('浏览器暂停了声音，请再次点播放。'));
 }
 function chunk(samples,start){
  const buffer=ctx.createBuffer(1,samples.length,rate);
  buffer.copyToChannel(samples,0);
  return {start,end:start+buffer.duration,buffer};
 }
 function play(part,sec,solo=false){
  if(!solo&&node&&sec<bound&&Math.abs((ctx.currentTime-sourceAt)-sec)<.145)return;
  silence();
  const clip=node=ctx.createBufferSource();
  clip.buffer=part.buffer;clip.connect(ctx.destination);
  sourceAt=ctx.currentTime-sec;bound=part.end;
  clip.onended=()=>{
   if(node!==clip)return;
   clip.disconnect();node=null;
   if(solo&&listening){
    cursor=part.end;
    if(cursor+1/rate>=board.frames/board.fps){cursor=0;listening=false}
    else advance();
    paint();
   }
  };
  clip.start(0,Math.max(0,sec-part.start));
 }
 function available(sec){
  if(pcm)return whole||=chunk(pcm,0);
  return parts.find(c=>sec+0.25/rate>=c.start&&sec+0.25/rate<c.end);
 }
 function advance(){
  if(closed||!listening||node)return;
  const part=available(cursor);
  if(part)play(part,cursor,true);
  paint();
 }
 function move(frame){
  if(!enabled||closed||stage==='movie'||listening)return;
  const sec=frame/board.fps;
  const part=available(sec);
  if(!part){
   if(!abort)void build('preview');
   silence();waiting=true;
   return false;
  }
  waiting=false;play(part,sec);
 }
 function begin(){
  if(closed||stage==='movie')return false;
  if(listening||cursor)pause();
  watch.pause();player?.pause?.();
  if(enabled){
   try{context()}catch(e){progress(e.message);enabled=false;paint()}
  }
  return true;
 }
 button.onclick=()=>{
  const resume=waiting;
  enabled=!enabled;
  if(!enabled)pause();
  else try{context()}catch(e){enabled=false;progress(e.message)}
  paint();
  if(resume)controller.resume();
 };
 function clearTake(){
  pause();pcm=whole=null;parts=[];
  watch.pause();watch.removeAttribute('src');watch.load();
  if(url){URL.revokeObjectURL(url);url=null}
  watch.hidden=save.hidden=true;save.removeAttribute('href');make.hidden=false;
 }
 tempo.onchange=()=>{
  if(abort||closed)return;
  controller.stop();clearTake();
  progress('节奏已更新，下次播放或导出时会重新配音。');
 };
 listen.onclick=()=>{
  if(closed||stage==='movie')return;
  if(listening){pause(true);return}
  const resumeAt=cursor;
  controller.stop();watch.pause();player?.pause?.();
  try{context()}catch(e){progress(e.message);return}
  listening=true;cursor=resumeAt;advance();
  if(!pcm&&!abort)void build('listen');
 };
 cancel.onclick=()=>abort?.abort();
 watch.onplay=()=>{player?.pause?.();controller.lock(true)};
 watch.onpause=watch.onended=()=>{if(stage!=='movie')controller.lock(false)};
 // The separately downloadable master remains unmodified. If a track has
 // been prepared, play that same take on the original transport as well.
 const events=new AbortController();
 if(player&&original){
  const on=(name,fn)=>player.addEventListener(name,fn,{signal:events.signal});
  const follow=()=>{
   if(player.paused||player.muted||!enabled||!pcm||closed||stage==='movie'||player.playbackRate!==1)return;
   try{context();play(whole||=chunk(pcm,0),player.currentTime)}catch(e){progress(e.message)}
  };
  on('play',()=>{watch.pause();controller.stop();follow()});
  on('timeupdate',follow);
  for(const ev of ['seeking','pause','ended','volumechange','ratechange'])on(ev,pause);
 }
 make.onclick=()=>build('movie');
 async function build(kind){
  if(abort||closed)return;
  const movie=kind==='movie',serial=++token;
  stage=kind;
  if(movie){watch.pause();player?.pause?.();controller.lock(true)}
  abort=new AbortController();
  const {signal}=abort;
  paint();
  let unstick,timedOut=false,step='准备旁白';
  const timeout=()=>{clearTimeout(unstick);unstick=setTimeout(()=>{timedOut=true;abort?.abort()},180000)};
  const report=t=>{if(!signal.aborted&&serial===token){step=t;timeout();progress(t+(movie?'':' 可关闭旁白先看画面。'))}};
  let finish;
  const cancelled=new Promise((_,reject)=>{finish=()=>reject(Error('已取消本机配音。'));signal.addEventListener('abort',finish,{once:true})});
  const part=({start,samples})=>{
   if(closed||signal.aborted||serial!==token||!ctx||movie)return;
   parts.push(chunk(samples,start/rate));
   if(listening)advance();
   else if(waiting)controller.resume();
  };
  const run=async()=>{
   report('正在按本版定稿准备旁白…');
   const {renderSpeech}=await import('./studio-voice.js');
   if(signal.aborted)return;
   if(!pcm){
    const take=await renderSpeech(board,report,signal,tempo.value,part);
    if(signal.aborted||closed||serial!==token)return;
    pcm=take;parts=[];
   }
   if(!movie){
    progress('旁白已就绪，可以播放或导出。');
    if(listening)advance();
    else if(waiting)controller.resume();
    return;
   }
   const {videoWithVoice}=await import('./studio-voice-film.js');
   if(!original&&!controller.view().stage){
    report('正在等待本镜三维画面…');
    const end=Date.now()+15000;
    while(!controller.view().stage&&!signal.aborted&&!closed&&Date.now()<end)await new Promise(r=>setTimeout(r,100));
   }
   if(closed||signal.aborted)return;
   let pictures;
   const blob=await videoWithVoice({board,pcm,original,...controller.view(),progress:report,signal,onPictureCheck:r=>{pictures=r}});
   if(signal.aborted||closed)return;
   if(url)URL.revokeObjectURL(url);
   url=URL.createObjectURL(blob);
   watch.src=save.href=url;
   watch.hidden=save.hidden=false;make.hidden=true;
   save.download=(original?'成片':board.type==='study'?'动态示意':board.type==='reading'?'分段口播':'三维预演')+'-普通话配音.mp4';
   const audit=pictures?.sampled?'已抽查 '+pictures.sampled+' 帧画面'+(pictures.recovered?'，其中 '+pictures.recovered+' 帧重绘后通过':'')+'。':'';
   progress('有声版已生成。'+audit+'请在离开页面前下载保存。');
  };
  try{await Promise.race([run(),cancelled])}catch(e){
   if(!pcm){parts=[];cursor=0}
   if(!closed&&(waiting||listening||enabled&&!movie))controller.stop();
   progress(timedOut?'本机合成超过 3 分钟没有进度，已停在「'+step+'」。可重试配音，无需重新写稿。':
    signal.aborted?'本机合成已停止，原稿和分镜都在。':
    /^[\u4e00-\u9fa5]/.test(e.message)?e.message:'当前浏览器未能完成合成。请保持页面打开，使用新版 Chrome 或 Edge。');
  }finally{
   clearTimeout(unstick);
   signal.removeEventListener('abort',finish);
   abort=null;stage='';
   if(!closed){if(movie)controller.lock(false);paint()}
  }
 }
 paint();
 return {begin,move,pause,dispose(){
  closed=true;token++;abort?.abort();events.abort();pause();
  watch.onplay=watch.onpause=watch.onended=null;
  watch.pause();ctx?.close().catch(()=>{});
  if(url)URL.revokeObjectURL(url);
 }};
}
export function sfMount(board,root,original=null,catalogue=[],usage={}){
 const report=(i,state)=>{if(!stopped)usage.report?.(i,state)};
 // In the configuration page the trial is in a shadow root. In a film
 // the existing controls are part of the page document.
 const scope=root.getRootNode?.()||document;
 const $=id=>scope.getElementById(id);
 const host=$('sf-canvas'),msg=$('sf-status'),poster=$('sf-fallback'),slider=$('sf-seek'),play=$('sf-play'),time=$('sf-time');
 const choices=[...root.querySelectorAll('[data-shot]')];
 const {shots,frames,fps}=board;
 const study=board.version===1&&['study','reading'].includes(board.type);
 let player,failed=false,active,serial=0,stopped=false,playing=false,raf=0,offset=0,frame=0,engine;
 let narration,locked=false;
 const stop=()=>{playing=false;cancelAnimationFrame(raf);play.textContent='播放';narration?.pause()};
 narration=sfNarration(board,root,original,{
  stop,resume(){if(playing&&!locked&&!stopped&&player?.ready(active)&&show(active))arm()},view:()=>({stage:player,screen:host.querySelector('canvas'),catalogue}),
  lock(state){
   if(stopped)return;
   if(state)stop();
   locked=state;
   play.disabled=state||failed;slider.disabled=state;
   for(const b of choices)b.disabled=state;
   if(!state&&!failed)seek(frame);
  }
 });
 function notice(text,hero){
  host.hidden=!!text;
  msg.hidden=!text;msg.textContent=text||'';
  poster.hidden=!hero;
  if(hero)poster.src=photo(hero);
 }
 function arm(){
  if(!playing||stopped)return;
  offset=performance.now()-1000*frame/fps;
  cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
 }
 function tick(now){
  if(stopped||!playing)return;
  const n=Math.min(frames-1,Math.max(frame,Math.floor((now-offset)*fps/1000)));
  if(n!==frame&&!seek(n))return;
  if(n>=frames-1){stop();return}
  raf=requestAnimationFrame(tick);
 }
 function fallback(s){
  if(!study)report(s.index,'poster');
  stop();notice(study?'浏览器无法绘制示意，请查看分段。':'三维预演不可用，当前为主件参考图。',s.assets?.[0]);play.disabled=true;
 }
 function show(s){
  try{
   notice('');
   player.draw(s,(frame-s.start)/Math.max(1,s.frames-1));
   if(!study)report(s.index,'drawn');
   if(playing&&narration?.move(frame)===false)return false;
   const next=shots[s.index];
   if(next&&!next.gap&&s.start+s.frames-frame<=fps*2&&!player.ready(next)&&!navigator.connection?.saveData)
    player.load(next).catch(()=>{});
   return true;
  }catch{fallback(s);return false}
 }
 async function load(s,token){
  try{
   if(study){
    if(!player)player=sfStudyStage(host,board,usage.references,report);
    await player.load(s);
    if(!stopped&&serial===token&&show(s))arm();
    return;
   }
   if(!engine)engine=import('./studio-engine.js');
   await engine;
   if(stopped||serial!==token)return;
   if(!player)player=window.sfStage(host);
   await player.load(s);
   if(!stopped&&serial===token&&show(s))arm();
  }catch{
   if(!stopped&&serial===token){failed=!player;fallback(s)}
  }
 }
 function seek(value){
  const next=shots.find(s=>value>=s.start&&value<s.start+s.frames);
  if(!next||stopped||locked)return false;
  const changed=active!==next;
  if(changed){
   serial++;active=next;
   $('sf-mark').textContent='镜头 '+String(next.index).padStart(2,'0')+(next.guide?'　'+next.guide.label:'');
   $('sf-detail').textContent=next.gap||(next.guide?next.guide.label+'。':'')+next.visual;
   for(const b of choices)b.setAttribute('aria-pressed',String(+b.dataset.shot===next.index));
  }
  const cue=board.readingTrack?.find(c=>value>=c.start&&value<c.start+c.frames);
  const caption=cue?.text||next.caption;
  if($('sf-subtitle').textContent!==caption)$('sf-subtitle').textContent=caption;
  frame=value;slider.value=String(value);
  time.textContent=(value/fps).toFixed(1)+' / '+(frames/fps).toFixed(1)+' s';
  if(next.gap||!study&&!next.cast.length){
   stop();play.disabled=true;notice('本镜待核对，请调整选材或动作。',next.assets[0]);return false;
  }
  if(failed){fallback(next);return false}
  play.disabled=false;
  if(player?.ready(next))return show(next);
  const token=++serial;
  narration?.pause();notice(study?'正在准备时间轴…':'正在读取本镜三维资产…',next.assets?.[0]);void load(next,token);return false;
 }
 function jump(i){stop();seek(shots[i-1].start)}
 for(const b of choices)b.onclick=()=>jump(+b.dataset.shot);
 for(const b of root.querySelectorAll('[data-previs]'))b.onclick=()=>{
  jump(+b.dataset.previs);$('sf-previs').scrollIntoView({block:'center'});
 };
 play.onclick=()=>{
  if(locked)return;
  if(playing){stop();return}
  if(narration?.begin()===false)return;
  if(original)$('player')?.pause?.();
  play.textContent='暂停';playing=true;
  if(seek(frame>=frames-1?0:frame))arm();
 };
 slider.oninput=()=>{stop();seek(+slider.value)};
 poster.onerror=()=>{poster.hidden=true};
 const hidden=()=>{if(document.hidden)stop()};
 document.addEventListener('visibilitychange',hidden);
 seek(0);
 return ()=>{stopped=true;stop();narration?.dispose();document.removeEventListener('visibilitychange',hidden);player?.dispose()};
}
