// Read-only views of the coordinator's approved plan and the director's board.
// Never let a model provide an image URL or an executable camera expression.
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const photo=id=>/^MAKE-[a-f0-9]{24}$/.test(id)?'/api/sofia/studio/media/made/'+id+'.svg':'/api/sofia/studio/media/v4r1/thumb/'+encodeURIComponent(id)+'.jpg';
const group={NOAH:'诺亚',CALE:'卡乐',ROYAL:'Royal 皇家',NINI:'NINI 轻法式',FAYVEN:'Fayven Master',COMMON:'通用软装'};
const motion={still:'静物展示',doors:'双门联动',chair:'拉出餐椅',drawer:'抽屉滑轨',tray:'托盘提放'};
const makeOptions=(items,selected)=>Object.entries(items).map(([v,n])=>`<option value="${esc(v)}" ${selected===v?'selected':''}>${esc(n)}</option>`).join('');
const link=id=>'/sofia-film?view=assets&amp;model='+encodeURIComponent(id);
const $=id=>document.getElementById(id);
const format=t=>new Date(t).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
function cards(rows,compact=false){
 if(!rows?.length)return '';
 return `<div class="sf-cast${compact?' candidates':''}">${rows.map(x=>`<a href="${x.fitted?link(x.id+'-F1')+'&amp;set=kitchen':link(x.id)}" target="_blank" rel="noopener">
 <img src="${x.fitted?'/api/sofia/studio/media/fittings/'+encodeURIComponent(x.id)+'.jpg':photo(x.id)}" width="84" height="68" loading="lazy" decoding="async" alt=""><div><b>${esc(x.name||x.id)}</b><small>${esc(x.id)} · ${esc(x.motion)}</small></div></a>`).join('')}</div>`;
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
 <p class="note pad"><a href="/sofia-film?view=assets" target="_blank" rel="noopener">查看全部 81 件重建资产 ↗</a>　<a href="/sofia-film?view=assets&amp;set=made" target="_blank" rel="noopener">自主建模 ↗</a></p>${sfSourceCard(info)}`;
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
 ${shot.reason?`<p class="note">选材依据　${esc(shot.reason)}</p>`:''}
 ${shot.gap?`<div class="warn pad">${esc(shot.gap)}</div>`:`<p class="note">${esc(motion[shot.motion])}${pose?' · '+pose:''}　${shot.camera?.lens} mm　同侧机位</p>`}
 <button class="sf-jump" type="button" data-previs="${shot.index}">查看第 ${shot.index} 镜 →</button></div>`;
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
 const count=j.board.shots.filter(s=>!s.gap&&s.cast?.length).length;
 const retained=j.taskStatus?.code==='unsupported';
 return `<section class="box sf-previs" id="sf-previs"><div class="flex between wrap"><h2>${retained?'历史预演':'分镜预演'}</h2><span class="chip">${retained?'仅供回看':count+' / '+j.board.shots.length+' 镜已匹配'}</span></div>
 ${retained?'<p class="warn pad">'+esc(j.taskStatus.detail)+'</p>':''}
 <div class="sf-reel pad">
  <div class="sf-viewport"><div id="sf-canvas"></div><img alt="" id="sf-fallback" hidden>
   <span id="sf-mark"></span><div id="sf-status" role="status">正在准备第 1 镜</div>
   <p id="sf-subtitle"></p>
  </div>
  <div class="sf-shotlist"><p class="note">站内三维预演 · 9∶16</p>${j.board.shots.map(s=>{
   const hero=catalogue.find(c=>c.id===s.assets[0]);
   return `<button type="button" data-shot="${s.index}" aria-pressed="false">
    <span>${String(s.index).padStart(2,'0')}</span>
    <div><b>${esc(s.phase)}</b><small>${esc(s.gap?'待处理 · '+s.gap:hero?.name)}${!s.gap&&s.assets.length>1?' 等 '+s.assets.length+' 件':''}</small></div>
    <time>${(s.frames/24).toFixed(1)}s</time></button>`}).join('')}
    <p class="note">仅检查构图、动作和字幕。正式光影以 Blender 回传为准。</p>
   </div>
 </div>
 <div class="sf-transport"><button class="primary" type="button" id="sf-play">播放</button>
 <input type="range" aria-label="分镜进度" id="sf-seek" min="0" max="${j.board.frames-1}" step="1" value="0">
 <output id="sf-time"></output></div><p class="note" id="sf-detail"></p></section>`;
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
export function sfMount(board,root){
 const host=$('sf-canvas'),msg=$('sf-status'),poster=$('sf-fallback'),slider=$('sf-seek'),play=$('sf-play'),time=$('sf-time');
 const choices=[...root.querySelectorAll('[data-shot]')];
 const {shots,frames,fps}=board;
 let player,failed=false,active,serial=0,stopped=false,playing=false,raf=0,offset=0,frame=0,engine;
 const stop=()=>{playing=false;cancelAnimationFrame(raf);play.textContent='播放'};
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
  stop();notice('三维预演不可用，当前为主件参考图。',s.assets[0]);play.disabled=true;
 }
 function show(s){
  try{
   notice('');
   player.draw(s,(frame-s.start)/(s.frames-1));
   const next=shots[s.index];
   if(next&&!next.gap&&s.start+s.frames-frame<=fps*2&&!player.ready(next)&&!navigator.connection?.saveData)
    player.load(next).catch(()=>{});
   return true;
  }catch{fallback(s);return false}
 }
 async function load(s,token){
  try{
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
  if(!next||stopped)return false;
  const changed=active!==next;
  if(changed){
   serial++;active=next;
   $('sf-mark').textContent='镜头 '+String(next.index).padStart(2,'0');
   $('sf-detail').textContent=next.gap||next.visual;
   for(const b of choices)b.setAttribute('aria-pressed',String(+b.dataset.shot===next.index));
  }
  const cue=board.readingTrack?.find(c=>value>=c.start&&value<c.start+c.frames);
  const caption=cue?.text||next.caption;
  if($('sf-subtitle').textContent!==caption)$('sf-subtitle').textContent=caption;
  frame=value;slider.value=String(value);
  time.textContent=(value/fps).toFixed(1)+' / '+(frames/fps).toFixed(1)+' s';
  if(next.gap||!next.cast.length){
   stop();play.disabled=true;notice('本镜待核对，请调整选材或动作。',next.assets[0]);return false;
  }
  if(failed){fallback(next);return false}
  play.disabled=false;
  if(player?.ready(next))return show(next);
  const token=++serial;
  notice('正在读取本镜三维资产…',next.assets[0]);void load(next,token);return false;
 }
 function jump(i){stop();seek(shots[i-1].start)}
 for(const b of choices)b.onclick=()=>jump(+b.dataset.shot);
 for(const b of root.querySelectorAll('[data-previs]'))b.onclick=()=>{
  jump(+b.dataset.previs);$('sf-previs').scrollIntoView({block:'center'});
 };
 play.onclick=()=>{
  if(playing){stop();return}
  play.textContent='暂停';playing=true;
  if(seek(frame>=frames-1?0:frame))arm();
 };
 slider.oninput=()=>{stop();seek(+slider.value)};
 poster.onerror=()=>{poster.hidden=true};
 const hidden=()=>{if(document.hidden)stop()};
 document.addEventListener('visibilitychange',hidden);
 seek(0);
 return ()=>{stopped=true;stop();document.removeEventListener('visibilitychange',hidden);player?.dispose()};
}
