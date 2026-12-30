// Local editorial checks. Only a small, authorized synopsis of prior work may
// be provided to the writer. Signatures are never a global or cross-user cache.
export const sfCreative=(()=>{
 const line=(t,n)=>typeof t==='string'?t.trim().slice(0,n):'';
 const list=(a,n=8)=>Array.isArray(a)?a.map(s=>line(s,20)).filter(Boolean).slice(0,n):[];
 const voice=s=>(s.lines||[]).join('');
 const canon=t=>String(t||'').normalize('NFKC').toLowerCase()
  .replace(/冷藏柜|冷柜|电冰箱/g,'冰箱').replace(/洗菜池|洗涤区|洗菜区|清洗区|洗菜盆/g,'水槽')
  .replace(/中岛|备菜台|切配台/g,'岛台').replace(/灶台|炉灶|炉头|灶具/g,'灶台')
  .replace(/拉开|打开|开启/g,'开启').replace(/走一遍|走一趟|走一圈/g,'走一遍')
  .replace(/[^\p{L}\p{N}]/gu,'');
 function signature(s){
  const parts=s.lines||[],v=voice(s),d=s.theme||{};
  return {conflict:line(d.conflict||s.idea,54),open:line(parts[0]||v,30),end:line(parts.at(-1)||v.slice(-30),30),
   person:line(d.person,12)||(/我|咱/.test(v)?'第一人称':/你/.test(v)?'第二人称':'旁述'),items:list(d.items),events:list(d.events)};
 }
 function sim(a,b){
  if(!a||!b)return 0;
  if(a===b)return 1;
  const grams=s=>new Set(Array.from(s.slice(1),(_,i)=>s.slice(i,i+2)));
  const x=grams(a),y=grams(b);
  return 2*[...x].filter(v=>y.has(v)).length/Math.max(1,x.size+y.size);
 }
 function ordered(v){
  return [...new Set(canon(v).match(/冰箱|岛台|灶台|水槽|抽屉|碗架|刀架|锅盖|吊柜|台面|餐桌|洗手盆|衣架|衣柜|床头柜/g)||[])];
 }
 function duplicate(a,b,series=false){
  const body=canon(voice(a)),prior=canon(voice(b));
  if(!body||!prior)return false;
  if(body===prior||sim(body,prior)>.77)return true;
  const x=signature(a),y=signature(b);
  const alike=(l,r)=>sim(canon(l),canon(r));
  const sameStory=alike(x.events.join(' '),y.events.join(' '))>.73&&alike(x.items.join(' '),y.items.join(' '))>.66;
  const objects=ordered(body),other=ordered(prior);
  const sameFlow=objects.length>=3&&objects.join()===other.join();
  const reuse=[alike(x.conflict,y.conflict)>.55,alike(x.open,y.open)>.54,alike(x.end,y.end)>.58,x.person===y.person].filter(Boolean).length;
  return series?(sameStory||sameFlow)&&reuse>=3:sameStory||sameFlow||reuse>=3&&sim(body,prior)>.36;
 }
 // A subtitle is a time slice of the approved voice, not an independent
 // sentence. Minimize disruption over the complete line, never a greedy
 // prefix that leaves an impossible final slice. Keep the worker wire limits.
 const han=/\p{Script=Han}/u;
 const hanging=/[，、：；,;:…]$/u;
 const unfinished=/(?:随(?:着)?(?:滑轨|托板)拉|再把|还要把|才可以把|需要将)[。！]?$/u;
 function terminal(value){
  return typeof value==='string'&&!!value.trim()&&!/[<>{}\\\u0000-\u001f]/.test(value)&&
   !hanging.test(value.trim())&&!unfinished.test(value.trim());
 }
 function split(s,target,limit,wire){
  const full=voice(s),length=full.length;
  if(!length||!Number.isInteger(target)||target<1||length>target*limit||target>length)return null;
  const cuts=new Set();let cursor=0;
  for(const line of s.lines){cursor+=line.length;cuts.add(cursor)}
  const allowed=new Set([0,length]);
  for(let i=1;i<length;i++){
   const a=full[i-1],b=full[i];
   if(/[\ud800-\udbff“‘（(《【「『\u200d]/u.test(a)||/^[，。？！…；：、,.!?;:’”）)》】」』\u200d]/u.test(b)||
    /[\ufe00-\ufe0f\p{M}]/u.test(b)||/\s/u.test(a+b)||/\d/.test(a)&&/\d/.test(b)||
    /\d[.,]/.test(a+b)&&/\d/.test(full[i+1]||'')||/[.,]\d/.test(a+b)&&/\d/.test(full[i-2]||''))continue;
   allowed.add(i);
  }
  const ok=t=>!!t&&t===t.trim()&&t.length<=limit&&(!wire||han.test(t));
  if(wire&&target===s.lines.length&&s.lines.every(ok)&&new Set(s.lines).size===target&&
    [...cuts].every(i=>allowed.has(i)))return s.lines.slice();
  let paths=new Map([[0,{cost:0,segments:[]}]]);
  const average=length/target;
  for(let turn=1;turn<=target;turn++){
   const next=new Map(),left=target-turn;
   for(const [start,state] of paths){
    for(let end=Math.max(start+1,length-left*limit);end<=Math.min(start+limit,length-left);end++){
     if(!allowed.has(end))continue;
     const word=full.slice(start,end);
     if(!ok(word)||wire&&state.segments.includes(word))continue;
     const penalty=cuts.has(end)||/[。？！.!?”’」』]$/u.test(word)?0:
      hanging.test(word)?(wire?12:1):/[\da-z]$/i.test(word)&&/[a-z]/i.test(full[end]||'')?55:25;
     const cost=state.cost+penalty+Math.pow((word.length-average)/Math.max(3,average*.45),2);
     if(next.has(end)&&next.get(end).cost<=cost)continue;
     next.set(end,{cost,segments:[...state.segments,word]});
    }
   }
   if(!next.size)return null;
   paths=next;
  }
  return paths.get(length)?.segments||null;
 }
 function segment(s,target){
  if(!Number.isInteger(target)||target<2||target>16)return null;
  return split(s,target,32,true);
 }
 function linked(script,shots,i){
  // Only an internal boundary can continue. Every character, including
  // punctuation, must belong to the same locked script in the same order.
  const full=voice(script);
  return Number.isInteger(i)&&i>=0&&i+1<shots.length&&terminal(full)&&
   shots.every((s,n)=>s&&s.index===n+1&&typeof s.caption==='string'&&s.caption.length<=32&&
    s.caption.trim()===s.caption&&han.test(s.caption))&&shots.map(s=>s.caption).join('')===full;
 }
 // Let the viewer read by phrase, independently of camera cuts. The
 // validated per-shot captions remain unmodified for older render clients.
 function readingTrack(script,board){
  const full=voice(script),shots=board.shots;
  if(!full||full.length>512||!shots?.length||shots.map(s=>s.caption).join('')!==full)return null;
  if(!shots.some(s=>s.caption.length>24||!terminal(s.caption)))return null;
  let cues;
  for(let count=Math.max(2,Math.ceil(full.length/16));count<=Math.min(48,full.length);count++){
   cues=split(script,count,21,false);
   if(cues)break;
  }
  if(!cues)return null;
  let end=0;
  const rows=shots.map(s=>({s,from:end,until:end+=s.caption.length}));
  let at=0,past=0;
  return cues.map(text=>{
   at+=text.length;
   const {s,from,until}=rows.find(row=>row.until>=at),start=past;
   past=s.start+Math.round((at-from)*s.frames/(until-from));
   return {text,start,frames:past-start};
  });
 }
 function normalize(s){
  if(!s||typeof s!=='object')return null;
  const clean=(value,max)=>typeof value==='string'&&value.trim().length<=max&&value.trim()?
   value.trim().normalize('NFC').replace(/\s+/g,' '):'';
  const raw=s.lines||s.narration||s.voice;
  const lines=(typeof raw==='string'?raw.split(/\n+/):Array.isArray(raw)?raw:[]).map(t=>clean(t,512));
  const title=clean(s.title,65),idea=clean(s.idea,360);
  if(!title||!idea||!lines.length||lines.length>32||lines.some(t=>!t)||!/\p{Script=Han}/u.test(lines.join(''))||
    lines.join('').length>1200)return null;
  const meta=s.theme||{};
  return {title,idea,lines,theme:{conflict:clean(meta.conflict,100),person:clean(meta.person,16),items:list(meta.items),events:list(meta.events)}};
 }
 function difference(original,script){
  const before=original.lines,after=script.lines;
  return {title:original.title!==script.title,idea:original.idea!==script.idea,
   changed:Array.from({length:Math.max(before.length,after.length)},(_,k)=>k).filter(k=>before[k]!==after[k]).map(i=>i+1)};
 }
 // An assembled prop has a mesh but no physical simulation or measured
 // dimensions. Scope to the current on-screen request, not source metadata.
 function representation(goal,visual,motion='still'){
  const positive=s=>String(s||'').split(/[，。；,;！\n]/).filter(q=>!/(?:不(?:要|用|需|做|演示|展现|表现|含|涉及|展示|必|宣称|要求|考虑)?|无须|无需|禁止|避免|没有)(?:再|模拟|实际|展示|演示)?(?:实物|尺寸|精确|真实|准确|按|出水|喷水|流水|水流|通电|点亮|动效)/.test(q)).join(' ');
  const text=positive(goal)+' '+positive(visual);
  if(/(?:照|按|使用|指定|还原|展示|给出|提供|核对|核实|符合|标注).{0,14}(?:安装尺寸|实物尺寸|真实尺寸|准确尺寸|精确尺寸|工程尺寸|具体型号|实测数据|实际型号|原厂图纸|真实产品|实物原型|实物结构|真实结构)|原厂(?:型号|尺寸)|(?:真实|指定|准确|精确|实际)(?:型号|安装尺寸|产品尺寸)|(?:型号|款号)[：:\s]*[A-Za-z0-9-]{3,}|(?:尺寸|孔距|间距|高度).{0,8}\d+(?:\.\d+)?\s*(?:mm|cm|毫米|厘米)/i.test(text))
   return {kind:'source',why:'缺少指定型号或尺寸的可核验原件。示意模型不能证明实物规格。',suggest:'建议提供对应原件，或同意只展示示意外观。'};
  if(/喷水|喷出水|水流|出水|水花|水柱|流体模拟|流水演示|流下.{0,4}水|点亮|亮起|通电|烟雾|蒸汽|火焰/.test(text))
   return {kind:'effect',why:'当前部件只支持静态示意，所需动效尚未验证。',suggest:'建议保留外观和运镜，省去未经验证的动效。'};
  if(motion!=='still')return {kind:'rig',why:'自建物件没有经过验证的活动部件。',suggest:'建议改用静态展示，或补充有该动作的模型。'};
  return null;
 }
 // Only a secondary decoration explicitly marked as such by the director
 // can be omitted. Never substitute for a stated effect, an action, an
 // unknown limitation, a material specification or a committed camera move.
 function playableVisual(shot,commitments){
  const v=shot?.visual;
  if(typeof v!=='string'||v.length>220||shot.motion&&shot.motion!=='still'||shot.pose&&shot.pose!=='show'||
    shot.missing&&String(shot.missing).trim()!=='无'||representation('',v)?.kind!=='effect')return v;
  if(commitments.some(c=>representation(c,'')||/动效|特效|装饰动画|动态演示/.test(String(c))))return v;
  // Keep the original composition verbatim. Permit removal of a single
  // visual overlay only, never a compound clause or performer action.
  const end=/(?:[，,；;。])\s*(?:背景|画面|前景)?(?:额外|可选)?(?:叠加|添加|点缀)(?:一层|少量|轻微的?)?(?:装饰性)?[\u4e00-\u9fff]{2,5}(?:特效|装饰动画|装饰动效)\s*[。.]?$/u.exec(v);
  if(!end||representation('',end[0])?.kind!=='effect')return v;
  const kept=v.slice(0,end.index).trim();
  if(!shot.subject||!kept.includes(shot.subject)||kept.length<6||representation('',kept)||representation('',shot.phase))return v;
  return kept+'。';
 }
 // Locate the promise, not just the noun. A reference to an effect in the
 // overall brief does not turn all establishing shots into effect shots.
 function scopeLimits(goal,shots,intents=[]){
  const byShot=new Map(),outstanding=[];
  for(const s of shots){
   const problem=representation('',[s.visual,s.caption].filter(Boolean).join('，'));
   if(problem)byShot.set(s.index,problem);
  }
  for(const part of String(goal||'').split(/[，。；,;！\n]/)){
   const problem=representation(part,'');
   if(!problem||[...byShot.values(),...outstanding].some(v=>v.kind===problem.kind))continue;
   const named=part.match(/第\s*([一二两三四五六\d])\s*镜/);
   const number=Number(named?.[1])||'零一二三四五六'.indexOf(named?.[1]?.replace('两','二'));
   const matches=shots.filter(s=>{
    if(number>0)return s.index===number;
    const intent=intents[s.index-1]||{};
    return [intent.subject,...(intent.props||[])].some(name=>name?.length>=2&&part.includes(name));
   });
   if(matches.length===1&&!byShot.has(matches[0].index))byShot.set(matches[0].index,problem);
   else outstanding.push(problem);
  }
  return {byShot,outstanding};
 }
 return {signature,duplicate,normalize,segment,terminal,linked,readingTrack,difference,voice,representation,playableVisual,scopeLimits};
})();
