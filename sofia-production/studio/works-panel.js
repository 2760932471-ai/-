// Show newly rendered films beside, and separate from, accepted deliverables.
// Source access remains visitor-scoped, including on a workspace change.
export async function sfDisplayWorks(ctx,kind,refresh=false){
 const region=ctx.root.querySelector('[data-studio-shots]');
 if(!region||!['','video','script'].includes(kind)||!ctx.current())return;
 if(!refresh){
  // The existing site cycle owns this callback. It stops on navigation.
  let busy=false,last=Date.now();
  ctx.tick=async()=>{
   if(!ctx.current()||document.hidden||busy||Date.now()-last<16000)return;
   last=Date.now();busy=true;
   try{await sfDisplayWorks(ctx,kind,true)}finally{busy=false}
  };
 }
 const linkAll='<a href="/sofia-film?view=works" class="sv-link">全部制作记录 →</a>';
 const statuses={ready:'已回传 · 待审片',writing:'正在写稿',draft:'分镜待确认',queued:'等待接单',rendering:'正在制作',failed:'待处理'};
 let d;
 try{d=await ctx.call('sofia/studio/events',undefined,{raw:true})}
 catch{
  if(ctx.current()&&(!refresh||!region.innerHTML))region.innerHTML=`<div class="sv-card"><div class="sv-row"><small>暂时无法读取试拍状态。</small>${linkAll}</div></div>`;
  return;
 }
 if(!ctx.current())return;
 const films=d.jobs.filter(x=>x.kind==='film'&&!x.intake&&Object.hasOwn(statuses,x.state)&&(kind!=='video'||x.state!=='draft'));
 const sample=d.example&&Object.hasOwn(statuses,d.example.state)?{...d.example,example:true}:null;
 const visible=films.slice(0,3);
 if(sample)visible.push(sample);
 const running=films.some(j=>['writing','queued','rendering'].includes(j.state));
 if(!visible.length){ctx.tick=undefined;region.innerHTML='';return}
 const lead=visible.find(j=>j.state==='ready');
 const ref=id=>'/sofia-film?job='+encodeURIComponent(id);
 const title=j=>j.awaitingDevice?'等待设备配对':j.accepted?'已验收':j.stage==='preview'&&j.state==='ready'?'动作预演待审':j.stage==='master'&&j.state==='ready'?'正式片待验收':statuses[j.state];
 const row=j=>`<a class="sf8-row" href="${ref(j.id)}">
  <div><strong>${esc(j.title)}</strong><small>${j.example?'独立联调 · 云机 Qwen3-8B':esc(j.skillName)} · ${time(j.created)}</small></div>
  <span>${title(j)}${j.state==='rendering'&&j.progress?' '+Math.trunc(j.progress)+'%':''} ↗</span></a>`;
 const list=visible.map(row).join('')+'<small>点片名查看脚本、分镜和模型回执。试拍仅供内部审片，验收状态以各版本为准。</small>';
 const video=region.querySelector?.('video'),rows=region.querySelector?.('.sf8-list');
 const monitor=lead&&kind!=='script'?[lead.id,lead.stage,lead.revision].filter(Boolean).join('.') :'';
 const same=region.querySelector?.('[data-preview]')?.dataset.preview===monitor;
 if(refresh&&rows&&(same||video&&!video.paused)){
  if(rows.innerHTML!==list)rows.innerHTML=list;
  if(!running&&same)ctx.tick=undefined;
  return;
 }
 if(!running)ctx.tick=undefined;
 region.innerHTML=`<section class="sv-card sf8-films" data-preview="${esc(monitor)}">
 <div class="sv-row"><h2>三维试拍</h2>${linkAll}</div>
 <div class="sf8-reel">${lead&&kind!=='script'?`<div class="sf8-monitor"><video aria-label="${esc(lead.title)}" preload="metadata" controls playsinline src="/api/sofia/studio/media/${encodeURIComponent(lead.id)}.mp4#t=0.3"></video>
 <a class="sv-link" href="${ref(lead.id)}">${lead.example?'查看联调分镜':'查看分镜与原片'} →</a></div>`:''}
 <div class="sf8-list">${list}</div></div></section>`;
}
