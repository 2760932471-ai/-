// Internal explanatory media, carried separately from a production board.
// Resolve roles, comparisons and reading order from the approved text only.
// Labels describe the objects in the narration. Coordinates are illustrative
// and must never be exported as measurements or a furniture fit.
function sfNeedsDiagram(t){
 return /示意图|立面图|正视图|标线图|线稿|画在.{0,6}图上|图上.{0,8}画|两张图/.test(
  [t.plan.goal,t.script.idea,...t.script.lines].join('。'));
}
function sfRelationSpec(t,parts){
 if(!sfNeedsDiagram(t)||t.plan.series||t.plan.research?.need?.hard||t.plan.research?.restricted||
  t.editorial.citations?.length||sfDraftRisk(t.editorial)||t.invalidSources?.length)return;
 const request=[t.plan.goal,...t.editorial.rounds.map(r=>r.feedback)].join('。');
 const text=[request,t.script.title,t.script.idea,...t.script.lines].join('。');
 if(sfCreative.representation(request,'')||sfScreen.actor(request)||
  /真人|实拍|必须.{0,6}(实景|三维|精确|动态)|(?:不要|不能|不允许|禁止).{0,4}示意|型号|实测|保证|百分之|通电演示|安全距离|(?<!会)不会碰到|一定能|[0-9]\s*(?:mm|cm|厘米|毫米|米)/iu.test(text))return;
 const match=pattern=>text.match(pattern)?.[0];
 const fixture=match(/插座(?:面板)?|开关(?:面板)?|控制面板|壁灯|电视(?:机)?(?!柜)|装饰画|画框|挂画|相框|镜框|挂镜|壁镜|显示器|画板|置物板|壁挂屏|墙贴|壁挂板|窗框/)||match(/面板/);
 const base=match(/(?:床头|玄关|电视|餐边|浴室|洗手|洗漱|矮|地|鞋|收纳|储物|展示|边|斗|书|梳妆|置物|吊)柜|工作台|料理台|操作台|梳妆台|书桌|写字台|洗手台|边桌|边几|餐桌|茶几|置物架|搁板/)||match(/柜面|桌面|台面/);
 if(!fixture||!base||!/下沿|下边|下缘|柜面|台面|上方|上边|底边|顶边|重叠|遮挡/.test(text))return;
 const prop=match(/台灯|灯座|花瓶|盆栽|摆件|花盆|音箱|闹钟|相片架/);
 const boundary=base.includes('柜')?'柜面':/桌|几/.test(base)?'桌面':/架|板/.test(base)?'板面':'台面';
 const shape=/插座/.test(fixture)?'outlet':/开关/.test(fixture)?'switch':/画|相框/.test(fixture)?'picture':
  /镜/.test(fixture)?'mirror':/屏|电视|显示器/.test(fixture)?'screen':'panel';
 const style=/台灯|灯座/.test(prop)?'lamp':/花瓶|盆栽|花盆/.test(prop)?'vase':'block';
 // Resolve "which side" before drawing either half. With no assigned
 // direction, show both options as examples, never a recommended height.
 const overlap=/重叠|压住|挡住|压到|叠在|遮住|被挡|碰到|遮挡|低于|一半.{0,6}(?:后面|下方)/;
 const clear=/上方|上边|上面|高于|留出|没(?:有)?(?:挡住|重叠)|不(?:会)?(?:重叠|挡住)|错开|空隙/;
 const compare=/两张|两幅|两种|并排|对比|对照|分别|左右图|左图|右图|两边/;
 if(!overlap.test(text)||!clear.test(text))return;
 const left=/左(?:图|边|面|侧|手|起|边这张)|第一张|左半|左边那张/,right=/右(?:图|边|面|侧|手|起|边这张)|第二张|右半|右边那张/;
 let reversed,active=0;
 const frames=parts.map(({caption:c})=>{
  const both=compare.test(c)&&!/(?:只看|先看|再看).{0,4}(?:左|右)/.test(c);
  const side=both?0:left.test(c)&&!right.test(c)?-1:right.test(c)&&!left.test(c)?1:0;
  if(side)active=side;else if(both)active=0;
  const relation=clear.test(c)?'above':overlap.test(c)?'overlap':'';
  if(active&&relation&&reversed===undefined)reversed=active===(relation==='above'?-1:1);
  return {side:active,relation,both};
 });
 const a=reversed?'above':'overlap',b=reversed?'overlap':'above';
 let placed=false;
 const shots=frames.map(({side,relation,both},i)=>{
  const c=parts[i].caption;
  const mark=prop&&(/台灯|灯座|花瓶|盆栽|摆件|花盆|音箱|闹钟|相片架/.test(c));
  if(mark)placed=true;
  const check=/(?:现场|实地|核对|两边|分别|复查|确认|拿着图|再量|对照)/.test(c);
  const lateral=/侧边|靠边|外沿|边缘|横向|左右两侧/.test(c);
  const mode=mark?'prop':both||check?'compare':relation?'single':lateral?'edge':
   /画(?:一|出|条|上|在)|标|勾|尺寸|线|走向/.test(c)?'mark':side?'single':'context';
  const view=mode==='compare'?'both':relation||(side<0?a:side>0?b:placed?'above':'neutral');
  const stage=mode==='prop'?'一并标出'+prop:mode==='compare'?'对照两侧的位置':
   mode==='single'?(view==='overlap'?'查看重叠区域':'检查上方留空'):mode==='edge'?'留意侧边':
   mode==='mark'?'标出'+boundary+'位置':fixture+'与'+base;
  const visual=view==='both'?'并排对照下沿与'+boundary+'的位置。':mark?
   '在'+boundary+'上标出'+prop+'，核对它和'+fixture+'的相对位置。':
   view==='overlap'?'标出'+fixture+'与'+base+'示意轮廓的重叠处。':
   view==='above'?'对照'+fixture+'下沿与'+boundary+'之间的留空。':'从正面标出'+fixture+'和'+base+'的轮廓。';
  return {phase:stage,visual,view,mode,lateral,prop:!!mark||placed&&check};
 });
 return {fixture,base,boundary,prop:prop||'',shape,style,left:a,right:b,shots};
}
function sfReadingStudy(t,fragments,spec,fixedFrames){
 const d=t.editorial,kind=spec?'study':'reading';
 const shots=fragments.map(({index,caption},i)=>({index,caption,frames:Math.max(48,Math.round(24*caption.length/4.5)),
  ...(spec?.shots[i]||{phase:'第 '+index+' 段口播',visual:'按这版文稿检查断句、配音和时长。'})}));
 const study={type:kind,version:1,fps:24,shots};
 if(spec){const {shots:_,...layout}=spec;study.layout=layout}
 const timing={plan:{lengthSeconds:t.plan.lengthSeconds},editorial:{fixedFrames},weights:shots.map(s=>s.frames)};
 sfShotTiming(timing,study);
 if(timing.plan.timingGap||!study.frames||study.frames>2160||shots.map(x=>x.caption).join('')!==sfCreative.voice(t.script))return;
 const track=sfCreative.readingTrack(t.script,study);
 if(track&&track.every((c,i)=>c.frames>0&&c.start===(i?track[i-1].start+track[i-1].frames:0)))study.readingTrack=track;
 t.study=study;t.plan.canFilm=false;
 d.phase=kind;
 d.message=(spec?'已按原稿排成 '+shots.length+' 段动态示意，展示相对位置。实际距离请到现场核对。':
  '现有画面不能可靠说明全部口播。先排好 '+shots.length+' 段字幕和配音时间，供检查文稿，不作为画面成片。')+
  '共 '+study.frames/24+' 秒，可在本机试听普通话旁白。';
 return kind;
}

// A projection relates two independent objects. Resolve them from the
// approved words (never from a job ID, library key or a step number).
function sfScenePairs(t){
 const pairs=new Map(),voice=sfNormalize([t.script.title,t.script.idea,...t.script.lines].join('。'));
 const consider=names=>{
  if(names?.length!==2||!names.every(n=>sfEntityName(n)&&voice.includes(sfNormalize(n))))return;
  if(names[0]!==names[1])pairs.set(names.join('|'),names);
 };
 for(const cue of t.intent||[])for(const value of [cue.subject,...cue.props||[]])consider(sfViewParts(value));
 for(const e of t.workshop?.events||[])consider(sfViewParts(e.name));
 for(const l of t.editorial.screen?.links||[]){consider(l.entities);consider(sfViewParts(l.subject));consider(sfViewParts(l.anchor))}
 // A director may already have decomposed a view into named objects.
 const labels=new Set((t.intent||[]).flatMap(i=>[i.subject,...i.props||[]]).filter(sfEntityName));
 for(const a of labels)for(const b of labels)if(a!==b&&['和','与','、','跟'].some(sep=>
  voice.includes(sfNormalize(a+sep+b))))consider([a,b]);
 return [...pairs.values()];
}
function sfAxisCue(text){
 const offset=/一宽一窄|一窄一宽|宽窄不[同一]|(?:不等|不一样|不同)宽|偏向|偏[到至在了左右]|错开|不(?:在(?:中间|正中|中心)|对准|经过|正对|再对着|重合)|移到一边/.test(text);
 const even=/(?:等宽|一样宽|同样宽|宽度相同|均分|平分|对半|正对|正好对|正下方|对齐|重合|两边同宽|宽度一样)/.test(text.replace(/不(?:再)?(?:等宽|一样宽|同样宽|对齐|正对|重合)/g,''));
 const both=/两(?:种|张|幅|个方案|套)|并排|对照|对比|分别|哪[种张]|两种分法|不同方案|放在一起|正面图|立面图|选哪|比较一下/.test(text);
 const seam=/(?:接缝|分缝|门缝|拼缝|中缝|缝隙|那条缝|分界线)/.test(text);
 const center=/中心|中线|正中|中间|中点/.test(text);
 return {offset,even,both,seam,center};
}
function sfOffsetSide(text){
 // A wider first panel puts the break to the right of the axis.
 const left=/左窄右宽|左(?:边|侧|扇)?(?:更|较)?窄|右(?:边|侧|扇)?(?:更|较)?宽|(?:偏|靠|移到|落在|往)左/.test(text);
 const right=/左宽右窄|左(?:边|侧|扇)?(?:更|较)?宽|右(?:边|侧|扇)?(?:更|较)?窄|(?:偏|靠|移到|落在|往)右/.test(text);
 return left&&right?null:left?-1:right?1:0;
}
function sfAxisSpec(t,parts){
 const text=[t.script.title,t.script.idea,...t.script.lines].join('。');
 const all=sfAxisCue(text),voice=sfAxisCue(sfCreative.voice(t.script));
 if(!all.center||!voice.seam||!voice.even||!voice.offset||
    !/等宽|一样宽|同样宽|宽度相同|均分|平分|对半|两边同宽|宽度一样/.test(text)||
    !/一宽一窄|一窄一宽|宽窄不[同一]|(?:不等|不一样|不同)宽/.test(text)||
    /三扇|四扇|三等分|四等分|上下两|横缝|横向分|侧视|俯视|前后距离|剖面|开合|推拉|打开|关上|拉开|旋转|转动|移动过程|开门时/.test(text))return;
 const pairs=sfScenePairs(t);
 const anchored=n=>[n+'的中心',n+'中心',n+'的中线',n+'中线',n+'正中',n+'的正中',n+'中间',n+'中点'].some(a=>text.includes(a));
 const choices=new Map();
 for(const pair of pairs){
  const base=pair.find(anchored),fixture=pair.find(n=>!anchored(n));
  if(!base||!fixture||!sfCreative.voice(t.script).includes(base))continue;
  choices.set(fixture+'|'+base,{fixture,base});
 }
 if(choices.size!==1)return;
 const {fixture,base}=choices.values().next().value;
 const boundary=sfCreative.voice(t.script).match(/门缝|接缝|分缝|拼缝|中缝|分界线/)?.[0]||'接缝';
 const side=sfOffsetSide(text);
 if(side===null)return;
 // Unitless coordinates, used both in the canvas and in the independent
 // geometry check. They are not a measurement of an actual installation.
 const mid=150,split=side<0?103:197;
 const profile=at=>({edges:[0,at,300],reference:[30,270],axis:mid});
 const examples={even:profile(mid),offset:profile(split)};
 const shape=/镜/.test(fixture)?'reflective':'panels';
 const style=/盆|池|槽/.test(base)?'bowl':/桌|台|几/.test(base)?'desk':'surface';
 let current='both';
 const shots=parts.map(({caption})=>{
  const {offset,even,both,center}=sfAxisCue(caption);
  if(offset)current='offset';else if(even)current='even';
  if(both&&!/先看|只看|再看/.test(caption)||offset&&even&&!/不等宽|不一样宽|不是一样宽|不再对齐|不重合/.test(caption))current='both';
  const project=/往下|垂直|延长|正对|对准|对齐|偏到|错开|中心|重合|偏离|偏向/.test(caption);
  const mode=current==='both'?(center&&!both?'reference':'compare'):project?'project':'split';
  const phase=mode==='reference'?'找准'+base+'中心':mode==='compare'?'对照两种分法':
   mode==='split'?current==='even'?'左右等宽':'左右宽度不同':
   current==='even'?boundary+'对着中心':boundary+'偏离中心';
  const visual='正面示意'+fixture+'与'+base+'。'+(mode==='reference'?'标出下方中心，作为观察基准。':current==='both'?
   '并排对照等宽和不等宽的分法。':current==='even'?'等宽分隔，'+boundary+'对准下方中心。':'不等宽分隔，'+boundary+'偏向一侧。');
  return {phase,visual,mode,view:current};
 });
 return {kind:'axis',fixture,base,boundary,shape,style,examples,shots};
}
function sfSceneAllowed(t){
 const d=t.editorial,p=t.plan,b=t.board||t.reading;
 if(!d?.approval||d.hash!==d.approval.hash||d.revision!==d.approval.revision||d.approval.scope!=='script'||
    t.study||t.textOnly||t.preview||t.pair||t.production||t.acceptedAt||t.pendingAssembly||t.unsavedShapes||
    t.intake||t.commission||t.invalidSources?.length||Object.keys(t.overrides||{}).length||
    !p?.automaticAssets||p.series||p.timingGap||p.research?.need?.hard||p.research?.restricted||p.research?.unresolved||
    d.citations?.length||d.screen?.links?.some(x=>['performance','effect','route','drawer','doors','tray','chair'].includes(x.mode))||d.interruption||d.changed||sfDraftRisk(d)||!t.script?.lines?.length||
    (t.board?b.version!==4||b.library!==SF_LIBRARY.digest||b.shots?.length!==t.intent?.length||!t.digest:
      b?.type!=='reading'||t.digest)||b.fps!==24||!b.shots?.length||b.shots.length>32||
    !b.frames||b.frames>2160||p.lengthSeconds&&p.lengthSeconds*24!==b.frames||
    t.designStatus&&!t.designReceipt?.sha256||t.changes?.length>=48)return false;
 const request=[p.goal,...(d.rounds||[]).map(r=>r.feedback)].join('。');
 const text=[request,t.script.title,t.script.idea,...t.script.lines].join('。');
 return !sfCreative.representation(text,'')&&!sfScreen.actor(request)&&!sfLegacyIssue(t.script.lines)&&
  !/实拍|真人|现场照片|原厂|实测|实景|照片为准|品牌|型号|保证|百分之|安全距离|肯定能|实物图|[0-9一二三四五六七八九十百半]\s*(?:毫米|厘米|公分|mm|cm|米|寸|英寸|比|%)|(?:必须|一定要|只能|要求).{0,8}(?:真实|原图|三维|精确|动态|尺寸|原样)|(?:不要|不能|不许|禁止|拒绝|不用|不允许).{0,8}(?:示意|图解|动画|简化|代替|替代)/iu.test(text)&&
  !/三维|3D|渲染|原片|原样|必须.{0,6}动画|必须.{0,6}演示/iu.test(request)&&
  !b.shots.some((s,i)=>s.index!==i+1||s.quote||t.board&&(s.motion!=='still'||t.intent[i]?.motion!=='still')||!s.caption||
   !Number.isInteger(s.frames)||s.frames<1||s.start!==(i?b.shots[i-1].start+b.shots[i-1].frames:0))&&
  b.frames===b.shots.at(-1).start+b.shots.at(-1).frames&&b.shots.map(s=>s.caption).join('')===sfCreative.voice(t.script);
}

// Bind a qualitative location to a literal clause of the locked caption.
// There is no model-written code, numeric coordinate, SKU or product table.
// Both terms and the relation must be recoverable from the caption itself.
function sfLiteralPosition(caption){
 const clauses=caption.split(/[。；，、！：？,.!:;?]/u).map(x=>x.trim()).filter(Boolean);
 const result=[];
 for(const clause of clauses){
  if(/没有|未必|不在|别|不要|勿|不应|不能|必须|不许|禁止|其实|并非|并不|假如|如果|还是|是否|应当|才能|移到|推向|打开|拉开|转到/.test(clause))return;
  const phrase=clause.match(/^(?:先看|再看|图中|左图中|右图中|第一种|第二种)?([\p{Script=Han}]{2,10}?)(?:位于|摆在|放在|处于|在)([\p{Script=Han}]{2,10}?)(?:的)?(左侧|左边|左方|右侧|右边|右方|正上方|上方|正下方|下方)$/u);
  if(!phrase){
   if(!/^(?:(?:先|再)?看|请看|对照|比较|这是)?(?:[一二两三四]种(?:布局|方案|位置|摆法)|第[一二三四]种(?:摆法|方案)?|第一张图|第二张图|左图|右图|示意图|换个位置|图中)$/.test(clause))return;
   continue;
  }
  const [,a,b,where]=phrase;
  if(!sfEntityName(a)||!sfEntityName(b)||a.includes(b)||b.includes(a)||
   /[在把给让比应要得可放位与和的哪谁]|因果|必须|身边|实际|左侧|右侧|左边|右边/.test(a+b))return;
  result.push({a,b,where,dir:where.replace('正','')[0]});
 }
 return result.length===1?result[0]:null;
}
function sfPositionSpec(t,parts){
 const rows=parts.map(p=>sfLiteralPosition(p.caption));
 if(rows.some(x=>!x)||rows.length<2)return;
 const labels=[...new Set(rows.flatMap(r=>[r.a,r.b]))];
 if(labels.length>12)return;
 const shots=rows.map(({a,b,where,dir})=>{
  const dx=dir==='左'?-1:dir==='右'?1:0,dy=dir==='上'?-1:dir==='下'?1:0;
  return {phase:'相对位置 · '+where,visual:'位置示意图中，'+a+'在'+b+'的'+where+'。',
   mode:'pair',view:'map',terms:[a,b],points:[[dx,dy],[-dx,-dy]]};
 });
 return {kind:'positions',fixture:rows[0].a,base:rows[0].b,labels,shots};
}
function sfCheckPosition(s){
 const expected=sfLiteralPosition(s.caption),points=s.points;
 if(!expected||s.terms?.length!==2||s.terms[0]!==expected.a||s.terms[1]!==expected.b||
    s.mode!=='pair'||s.view!=='map'||!s.visual.includes(expected.where)||!Array.isArray(points)||
    points.length!==2||!points.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>[-1,0,1].includes(v))))return false;
 const [[x,y],[u,v]]=points;
 if(x!==-u||y!==-v||Math.abs(x-u)+Math.abs(y-v)!==2)return false;
 return (x<u?'左':x>u?'右':y<v?'上':'下')===expected.dir;
}

function sfStudyInput(t){
 if(t.board)return t;
 // A failed formatting pass may leave only the locked script and two
 // complete receipts. Derive a reading timeline without inventing a 3D take.
 if(t.digest||!t.script?.lines?.length||!t.editorial?.approval||!t.editorial.screen||
    (!t.editorial.replan?.gaps?.length&&!t.editorial.boardFormat))return;
 const pieces=sfProductionPlan(t);
 if(!pieces?.length)return;
 const media={editorial:{},plan:{lengthSeconds:t.plan.lengthSeconds},script:t.script};
 if(!sfReadingStudy(media,pieces,null))return;
 return {...t,reading:media.study};
}
function sfSceneOptions(t){
 const input=sfStudyInput(t);
 if(!input||!sfSceneAllowed(input))return [];
 const parts=(input.board||input.reading).shots;
 const axis=sfAxisSpec(input,parts),level=sfRelationSpec(input,parts),positions=sfPositionSpec(input,parts);
 return [axis,level,positions].filter(Boolean);
}
function sfSceneSignals(task,observations){
 const signals=[],dependencies=new Map(),at=(step,code,assumption,key)=>{
  if(!dependencies.has(key))dependencies.set(key,'source_'+(dependencies.size+1));
  signals.push({step,code,assumption,dependency:dependencies.get(key)});
 };
 if(!task.board){
  for(const item of task.editorial.replan?.gaps||[])if(task.reading.shots[item.index-1])at(item.index,'layout','mesh_only','direction');
  if(!signals.length)for(const s of task.reading.shots)at(s.index,'layout','mesh_only','direction');
  return signals;
 }
 for(const [i,s] of task.board.shots.entries()){
  const cue=task.intent[i],check=observations?.[i];
  const event=task.workshop?.events?.find(e=>e.reason&&e.shots?.includes(s.index)&&sfViewParts(e.name));
  const frame=event?.name||[cue.subject,...cue.props||[]].find(sfViewParts);
  const issue=check?.reason||s.gap;
  if(frame&&(issue||event))at(s.index,'composition','one_object',frame);
  else if(issue)at(s.index,'layout','mesh_only',cue.subject);
  if(check?.reason&&check.reason!==s.gap)at(s.index,'focus','cast_only',check.anchor);
 }
 return signals;
}

// Each validator reads the same normalized coordinates as the renderer and
// replays the entire locked timeline. Construction alone is not evidence.
function sfCheckStudy(t,candidate){
 const shots=candidate?.shots,layout=candidate?.layout,source=t.board||t.reading,original=source?.shots;
 const bad=step=>({ok:false,issues:[{step,code:'projection'}]});
 if(!layout||!Array.isArray(original)||!Array.isArray(shots)||!shots.length||candidate.type!=='study'||
    candidate.version!==1||shots.some(s=>!s||typeof s.caption!=='string'||typeof s.visual!=='string')||
    shots.length!==original.length||candidate.fps!==24||!Number.isSafeInteger(candidate.frames)||
    candidate.frames!==source.frames||shots.map(s=>s.caption).join('')!==sfCreative.voice(t.script)||
    ![layout.fixture,layout.base].every(x=>x&&[t.script.title,t.script.idea,...t.script.lines].join('。').includes(x)))return bad(1);
 const cues=candidate.readingTrack;
 if(cues&&(!Array.isArray(cues)||!cues.length||cues.some(c=>!c||!c.text||!Number.isSafeInteger(c.frames))||cues.map(c=>c.text).join('')!==sfCreative.voice(t.script)||cues.some((c,i)=>
   c.frames<1||c.start!==(i?cues[i-1].start+cues[i-1].frames:0))||cues.at(-1).start+cues.at(-1).frames!==candidate.frames))return bad(1);
 const axis=layout.kind==='axis',map=layout.kind==='positions',seen=new Set(),covered=[];
 if(layout.kind&&!axis&&!map||layout.fixture===layout.base||map&&!Array.isArray(layout.labels))return bad(1);
 if(axis){
  const {even,offset}=layout.examples||{};
  for(const sample of [even,offset]){
   if(!Array.isArray(sample?.edges)||sample.edges.length!==3||!Array.isArray(sample.reference)||sample.reference.length!==2)return bad(1);
   const [a,b,c]=sample.edges,[l,r]=sample.reference;
   if(![a,b,c,l,r,sample.axis].every(Number.isFinite)||a!==0||c!==300||b<60||b>240||l>=r||l<0||r>c||
    (l+r)/2!==sample.axis||sample.axis!==(a+c)/2||
    (sample===even?b!==sample.axis||b-a!==c-b:Math.abs(b-sample.axis)<30||b-a===c-b))return bad(1);
  }
  const side=sfOffsetSide([t.script.title,t.script.idea,...t.script.lines].join('。'));
  if(side===null||side&&Math.sign(offset.edges[1]-offset.axis)!==side||
    even===offset||even.reference.join()!==offset.reference.join())return bad(1);
 }else if(!map&&(new Set([layout.left,layout.right]).size!==2||![layout.left,layout.right].every(v=>['above','overlap'].includes(v))))return bad(1);
 for(const [i,s] of shots.entries()){
  const before=original[i];
  if(s.index!==i+1||!Number.isSafeInteger(s.frames)||s.frames<1||
     s.start!==(i?shots[i-1].start+shots[i-1].frames:0)||s.index!==before.index||s.caption!==before.caption||s.frames!==before.frames||s.start!==before.start||!s.phase||!s.visual)return bad(i+1);
  if(map){
   if(!sfCheckPosition(s)||!s.terms.every(n=>layout.labels.includes(n)))return bad(i+1);
  }else if(axis){
   if(!['both','even','offset'].includes(s.view)||!s.visual.includes(layout.base)||!s.visual.includes(layout.fixture))return bad(i+1);
   const {offset,even,both,center,seam}=sfAxisCue(before.caption);
   if(!offset&&!even&&!both&&!seam&&!center&&![layout.base,layout.fixture].some(n=>s.caption.includes(n)))return bad(i+1);
   if(offset&&s.view==='even'||even&&!offset&&s.view==='offset'||
      s.view==='both'&&(s.mode!=='compare'&&s.mode!=='reference'||(offset!==even&&!both))||
      s.view!=='both'&&!['project','split'].includes(s.mode)||
      s.mode==='reference'&&(!center||offset||even))return bad(i+1);
   if(s.view==='both'){seen.add('even');seen.add('offset')}else seen.add(s.view);
  }else{
   if(!['above','overlap','neutral','both'].includes(s.view))return bad(i+1);
   if(s.view==='both'){seen.add('above');seen.add('overlap')}else if(s.view!=='neutral')seen.add(s.view);
  }
  covered.push(i+1);
 }
 if(shots.at(-1).start+shots.at(-1).frames!==candidate.frames)return bad(1);
 return map||seen.size===2?{ok:true,covered,version:t.editorial.hash}:bad(1);
}
function sfSceneReceipt(t){
 const d=t.editorial,r=d?.receipts?.at(-1),last=d?.operations?.at(-1);
 return !!(d?.version===sfDraftVersion&&d.current&&last?.id===d.current&&['write','confirm'].includes(last.action)&&
  (last.action==='write'?d.delegated&&d.approval?.by==='delegated':d.approval?.by==='user')&&
  sfHasDirection(d,r)&&r.operation===d.current&&r.status==='received'&&r.finish==='stop'&&r.sha256&&
  d.receipts.every(x=>x.status==='received'&&x.finish==='stop'&&x.sha256&&(x.request||x.client))&&
  d.receipts.some(x=>['write_script','revise_script'].includes(x.phase)&&d.operations.some(op=>op.id===x.operation&&['write','feedback'].includes(op.action)))&&
  (!t.designStatus||t.designReceipt?.sha256&&(t.designReceipt.request||t.designReceipt.client)));
}
function sfCanResolveScene(row,t){
 const d=t.editorial;
 return !!(row?.kind==='film'&&row.state==='draft'&&row.owner!==sfProofOwner&&!row.result&&
  d?.phase==='unsupported'&&d.operations?.at(-1)?.finished&&d.operations.length<sfIdeaLimit&&
  d.diagnosis?.version!==1&&sfSceneReceipt(t)&&sfSceneOptions(t).length&&
  (!t.board||sfSceneSignals(t,d.observations).length));
}
function sfGroupReasons(items){
 const causes=new Map();
 for(const {index,reason} of items){
  if(!reason)continue;
  if(!causes.has(reason))causes.set(reason,new Set());
  causes.get(reason).add(index);
 }
 return [...causes].map(([reason,indexes])=>'第 '+[...indexes].join('、')+' 镜 · '+reason).join(' ');
}
async function sfResolveScene(t,archive=false){
 const d=t.editorial;
 if(d?.phase!=='unsupported'||d.diagnosis?.version===1||!sfSceneReceipt(t))return false;
 const options=sfSceneOptions(t);
 if(!options.length)return false;
 const input=sfStudyInput(t),source=t.board||input.reading;
 const evidence=t.board?sfWitness(t):{observations:[]};
 // Preserve a failure established by the earlier verifier, even if a
 // newer catalogue now maps the same name to a different object.
 evidence.observations=evidence.observations.map((current,i)=>{
  const saved=d.observations?.[i];
  return !current.reason&&saved?.reason&&saved.index===current.index&&saved.anchor&&
   source.shots[i].caption.includes(saved.anchor)?{...current,reason:saved.reason}:current;
 });
 const signals=sfSceneSignals(input,evidence.observations);
 if(!signals.length)return false;
 const intact=await sfIdeaKey(t)===d.hash&&(!t.board||await sfHash(JSON.stringify(sfTake(t.board)))===t.digest);
 if(!intact)fail('上版分镜或定稿已经变化，未覆盖新记录。',409);
 const r=d.receipts.at(-1),steps=source.shots.map(s=>s.index);
 const result=outcomeSupervisor.investigate({version:d.hash,operation:d.current,receipt:r,authorized:true,intact,steps,
  fingerprint:c=>JSON.stringify(c)},signals,options.map(spec=>({
   key:spec.kind||'elevation',changes:['one_object','mesh_only','cast_only'],handles:['composition','layout','focus'],
   preserve:true,local:true,authorized:true,verified:true,cost:0,build(){
    const copy={script:t.script,plan:{lengthSeconds:t.plan.lengthSeconds},editorial:{}};
    if(sfReadingStudy(copy,source.shots,spec,source.shots.map(s=>s.frames)))return copy.study;
   }
  })),proposal=>sfCheckStudy(input,proposal));
 const common=result.groups.find(g=>g.assumption==='one_object');
 const targets=evidence.observations.filter(o=>/对准|指定的主体|主体不符|主体错/.test(o.reason)).map(o=>o.index);
 const basis=(common?'第 '+common.steps.join('、')+' 镜把构图当成了单件模型。':'原三维构图无法完整说明相对位置。')+
  (targets.length?'第 '+targets.join('、')+' 镜的主体也需要重新对准。':'');
 d.diagnosis={version:1,source:t.digest||r.sha256,script:d.hash,groups:result.groups,attempts:result.attempts,
  checked:result.ok?steps:[],basis,extraCalls:0};
 if(!result.ok){
  d.message=basis+'替代图没有通过逐镜复验，已保留原分镜和原稿。没有再次请求模型。';
  sfAudit(t,'local',d.message);return false;
 }
 const study=result.value;
 const digest=await sfHash(JSON.stringify(study));
 d.diagnosis.output=digest;d.diagnosis.method=result.decision.key;
 d.diagnosis.original=evidence.observations;
 const old={script:t.script,board:t.board,plan:t.plan,intent:t.intent,scene:t.scene,weights:t.weights,
  checks:t.checks,unavailableShots:t.unavailableShots,digest:t.digest,revision:t.revision};
 if(archive&&t.board){
  (t.changes??=[]).push({at:Date.now(),revision:t.revision,technical:true,projection:true,previous:old});
  t.revision++;
 }else if(t.board)d.previousTake=old;
 if(archive&&!t.board)t.revision++;
 // Keep assets and the original receipts. An approved diagram is not an
 // executable 3D take. Detach the failed board from every active action.
 t.study=study;t.board=null;t.intent=null;t.digest=null;t.scene=null;t.weights=null;t.unavailableShots=null;t.checks=[];
 const {localPreview:prior,...original}=old.plan;
 t.plan={localPreview:{kind:'study',method:result.decision.key,frames:study.frames,shots:steps.length,extraCalls:0},
  ...original,canFilm:false,gap:''};
 const {base,fixture,boundary,kind}=study.layout;
 d.phase='study';
 d.observations=study.shots.map(s=>({index:s.index,anchor:s.caption,names:s.terms||[fixture,base],framing:kind==='positions'?'位置示意':'正面示意',action:s.phase,observed:s.visual,reason:''}));
 d.message=basis+(kind==='positions'?'已按口播逐一标明物件和相对方位。':kind==='axis'?'已用'+base+'中心作参照，对照两种分法的'+boundary+'位置。':
  '已用动态示意对照'+fixture+'下沿与'+base+'的位置。')+
  '原口播和时长不变，'+steps.length+' 段均已核对，共 '+study.frames/24+' 秒。可直接试听。没有新增模型或 GPU 调用。';
 sfAudit(t,'local',d.message);
 return true;
}
async function sfResumeScene(req,env,user,owner,row,t,b,turnId,key){
 await sfResumeChecks(req,env,user,owner,row,t,turnId);
 const next=structuredClone(t),d=next.editorial;
 for(const m of t.workshop?.rows||[]){
  const stored=await sfMadeSelect(env,owner,'id',m.id);
  if(!stored||stored.name!==m.name||stored.sha!==m.sha)fail('资产版本变化，保留原分镜。',409);
  await sfReadModel(env,owner,m.id,m.sha);
 }
 const at=Date.now();
 await sfResolveScene(next,true);
 if(!d.diagnosis||d.hash!==await sfIdeaKey(next)||JSON.stringify(d.receipts)!==JSON.stringify(t.editorial.receipts))
  fail('已保留原分镜，等待核对定稿。',409);
 d.current=b.nonce;
 d.operations.push({id:b.nonce,action:'recover_board',from:t.editorial.phase,key,at,finished:Date.now(),revision:t.revision,by:'system'});
 await sfResumeChecks(req,env,user,owner,row,t,turnId);
 const saved=await sfQuery(env,"UPDATE sf8_jobs SET data=?,updated=?,issue=NULL WHERE owner=? AND id=? AND state='draft' AND updated=? AND data=? AND result IS NULL",
  JSON.stringify(next),Date.now(),owner,row.id,row.updated,row.data).run();
 const current=await sfCurrent(env,owner,row.id);
 const last=JSON.parse(current?.data||'{}').editorial?.operations?.at(-1);
 if(!saved.meta.changes&&(last?.key!==key||last?.id!==b.nonce))
  fail('该任务已有更新，保留新版本。',409);
 return sfReply(sfPublic(current,true));
}

// A reference is derived at read time. It is never a render job or a write
// to the signed study. Recheck the original take, not the public redaction.
async function sfStudySource(t){
 const d=t.editorial,b=t.study,local=t.plan?.localPreview;
 if(!b||b.type!=='study'||d?.phase!=='study'||!d.approval||d.hash!==await sfIdeaKey(t)||
    t.board||t.digest||t.plan.canFilm||t.plan.manual||local?.kind!=='study'||local.shots!==b.shots.length||
    local.frames!==b.frames||local.extraCalls!==0)return;
 const output=await sfHash(JSON.stringify(b)),last=d.operations?.at(-1),r=d.receipts?.at(-1);
 if(!last?.finished||last.id!==d.current)return;
 const restore={...t,study:null};
 const diag=d.diagnosis;
 if(diag){
  if(diag.version!==1||diag.output!==output||diag.script!==d.hash||diag.extraCalls!==0||
     diag.method!==local.method||diag.checked?.join()!==b.shots.map(s=>s.index).join())return;
  const recovered=last.action==='recover_board';
  if(recovered){
   const ops=d.operations.slice(0,-1);
   if(last.by!=='system'||!ops.at(-1)?.finished)return;
   restore.editorial={...d,operations:ops,current:ops.at(-1).id};
  }
  if(!sfSceneReceipt(restore))return;
  if(diag.source===r.sha256){
   const reading=sfStudyInput(restore)?.reading;
   if(!reading)return;
   restore.reading=reading;
  }else{
   const old=recovered?t.changes?.findLast(x=>x.technical&&x.projection&&x.previous?.digest===diag.source)?.previous:d.previousTake;
   if(!old?.board||old.digest!==diag.source||await sfHash(JSON.stringify(sfTake(old.board)))!==diag.source)return;
   Object.assign(restore,{board:old.board,intent:old.intent,digest:old.digest});
  }
 }else{
  // Interrupted direction has no signed 3D take. Verify the local recovery
  // receipt and reconstruct its timeline from the approved script alone.
  const x=d.interruption;
  if(!x||x.version!==1||x.digest!==output||x.output!=='study'||x.hash!==d.hash||x.calls!==0||
     x.nonce!==last.id||last.action!=='resume_saved'||last.by!=='system'||r?.phase!==x.step||
     x.source!==r.input?.sha256||x.from!==r.operation||x.receipt!==r.status)return;
  const media={editorial:{},script:t.script,plan:{lengthSeconds:t.plan.lengthSeconds}},pieces=sfProductionPlan(t);
  if(!pieces?.length||!sfReadingStudy(media,pieces,null))return;
  restore.reading=media.study;
  restore.editorial={...d,interruption:null};
 }
 if(sfSceneAllowed(restore)&&sfCheckStudy(restore,b).ok)return restore;
}

// Match concrete nouns in the verified illustration. A proposed composite,
// a related product and an unselected member of a category are not evidence.
function sfReferenceChoices(t,prior,stock){
 const {shots,layout:l}=t.study,terms=l.kind==='positions'?l.labels:[l.fixture,l.base,l.prop];
 const locked=sfNormalize([t.script.title,t.script.idea,...t.script.lines].join('。'));
 const assigned=new Set(),items=[];
 const workshop=t.workshop?.rows||[],links=t.editorial.screen?.links||[];
 for(const term of new Set(terms)){
  const key=sfNormalize(term);
  if(key.length<2||!locked.includes(key)||sfViewParts(term))continue;
  const linked=name=>links.some(x=>sfNormalize(x.subject)===sfNormalize(name));
  const recorded=workshop.filter(m=>sfNormalize(m.name)===key||
   sfNormalize(m.name).endsWith(key)&&(linked(m.name)||locked.includes(sfNormalize(m.name))));
  // If an explicit version went away, never silently substitute a namesake.
  if(recorded.some(m=>!stock.some(a=>a.id===m.id&&a.name===m.name&&a.sha===m.sha)))continue;
  const linkedTo=m=>recorded.some(a=>a.id===m.id);
  const hits=stock.flatMap(m=>{
   const name=sfNormalize(m.name);
   if(!name.endsWith(key)||assigned.has(m.id))return [];
   const named=locked.includes(name)||linked(name),own=linkedTo(m);
   const confirmed=prior.board?.shots.some(s=>!s.gap&&s.cast?.some(a=>a.id===m.id&&a.sha===m.sha&&!a.fit));
   const type=!m.made&&sfConcepts(key).some(c=>c.word===key&&c.type===m.type);
   const rank=own&&named?6:name===key&&own?5:name===key?4:named?3:confirmed&&type?2:type?1:0;
   return rank?[{m,rank}]:[];
  }).sort((a,b)=>b.rank-a.rank);
  if(!hits.length||hits[1]?.rank===hits[0].rank)continue;
  const m=hits[0].m;
  const opportunities=shots.filter(s=>s.frames>=72&&!items.some(x=>x.index===s.index)).map(s=>{
   const caption=sfNormalize(s.caption);
   const has=caption.includes(key),exact=caption.includes(sfNormalize(m.name));
   const visible=s.terms?.includes(term)||!s.terms&&(term!==l.prop||s.prop);
   const context=['context','reference','mark'].includes(s.mode);
   return {s,score:!visible?0:exact?6:has?4:context?1:0};
  }).filter(a=>a.score).sort((a,b)=>b.score-a.score||a.s.index-b.s.index);
  const shot=opportunities[0]?.s;
  if(!shot)continue;
  const frames=Math.min(54,Math.floor(shot.frames*.4));
  const [take]=sfCastTimeline([m],[{index:1,start:0,frames,view:'wide',move:'slide',motion:'still',pose:'show',
   subject:m.name,visual:'正面完整外观',phase:'外观参考',caption:'',props:[]}],{fit:false,overrides:{1:m.id}});
  if(!take?.camera||take.gap||take.cast?.length!==1||take.cast[0].sha!==m.sha||take.cast[0].id!==m.id||
    take.cast[0].fit||take.actor||take.motion!=='still')continue;
  // The centre of a portrait frame will be shown in a square inset.
  take.reason='外观参考 · '+m.name;
  const [w,depth,h]=m.dims;
  take.camera.span=Math.ceil(Math.max(take.camera.span,(Math.max(w,h,depth)+Math.min(w,h,depth)*.29)*2420));
  items.push({id:m.id,source:m.made?'自建':'原库',name:m.name,term,index:shot.index,take});
  assigned.add(m.id);
 }
 return items.sort((a,b)=>a.index-b.index);
}
async function sfStudyReferences(env,row){
 if(row.kind!=='film'||row.state!=='draft'||!row.owner||row.owner===sfProofOwner||row.result)return;
 const t=JSON.parse(row.data);
 if(t.study?.type!=='study')return;
 const source=await sfStudySource(t);
 if(!source)return;
 const made=await sfModels(env,row.owner);
 const matches=sfReferenceChoices(t,source,sfIndex([...SF_LIBRARY.rows,...made]));
 const items=[];
 let ready;
 for(const item of matches){
  try{
   if(item.source==='自建')await sfReadModel(env,row.owner,item.id,item.take.cast[0].sha);
   else if(!(ready??=await sfArchiveReady(env)))continue;
   items.push(item);
  }catch{/* Each reference is optional. The signed diagram stays usable. */}
 }
 return {items,...(items.length<matches.length?{unavailable:true}:{})};
}
async function sfAttachReferences(env,row,data){
 if(data.study?.type!=='study')return;
 try{data.references=await sfStudyReferences(env,row)}
 catch{data.references={items:[],unavailable:true}}
}
// A selection is not a playback receipt. Describe the plan once on the
// server, then let the local player report what it actually managed to draw.
function sfAssetUse(j){
 const b=j.board,refs=j.references?.items||[];
 if(j.study?.type==='study'){
  const segments=refs.map(({index,id,source,name})=>({index,items:[{id,name,source}]}));
  const note=segments.length?segments.map(s=>'第 '+s.index+' 镜安排「'+s.items[0].name+'」（'+s.items[0].source+'）作三维外观参考').join('，')+'。位置关系由示意图说明。':
   j.references?.unavailable?'三维参考文件暂不可用，当前只显示位置示意。':'这版只用位置示意，没有匹配到可核对的三维参考。';
  return {kind:segments.length?'reference':'diagram',note:note+(j.references?.unavailable&&segments.length?'部分参考未能读取，相关段落保留示意。':''),segments};
 }
 if(j.study?.type==='reading'||j.assist?.reading||j.textOnly)
  return {kind:'reading',note:'这版仅校对口播和字幕，没有采用三维画面。',segments:[]};
 if(b?.version!==4||!b.shots?.length)return;
 const library=new Map([...SF_LIBRARY.rows,...j.workshop?.rows||[]].map(r=>[r.id,r]));
 const segments=[];
 for(const s of b.shots){
  if(s.gap||!s.cast?.length||!s.camera)continue;
  const items=s.cast.map(a=>{
   const m=library.get(a.id);
   if(!m||a.sha!==m.sha||a.fit&&a.fit!==m.fit?.sha)return;
   return {id:a.id,name:m.name,source:a.fit?'原库＋补件':m.made?'自建':'原库'};
  }).filter(Boolean);
  if(items.length===s.cast.length)segments.push({index:s.index,items});
 }
 const accepted=j.plan?.canFilm&&segments.length===b.shots.length;
 const tally=new Map();
 for(const {items} of segments)for(const m of items){
  if(!tally.has(m.source))tally.set(m.source,new Set());
  tally.get(m.source).add(m.id);
 }
 const counts=[...tally].map(([source,ids])=>source+' '+ids.size+' 件').join('、');
 const note=accepted?'三维主画面选用'+counts+'，共 '+b.shots.length+' 镜。':
  (counts?'已匹配的候选有'+counts+'。':'')+'整组尚未通过核对，候选不计入成片。';
 return {kind:accepted?'full':'candidate',note,segments};
}
async function sfDescribeAssets(env,row,data){
 if(data.kind!=='film')return;
 await sfAttachReferences(env,row,data);
 const use=sfAssetUse(data);
 if(use)data.assetUse=use;
}
function sfAnswerAssets(j,index){
 const result=j.assetUse;
 if(!result)return '';
 const {segments,note,kind}=result;
 const names=items=>items.map(v=>'「'+v.name+'」（'+v.source+'）').join('、');
 const segment=segments.find(s=>s.index===index);
 if(index&&segment)return '第 '+index+' 镜'+(kind==='candidate'?'仅匹配了候选':kind==='reference'?'先展示外观参考':'选用')+names(segment.items)+
  (kind==='reference'?'，再看位置示意。':'。');
 if(index&&j.study?.type==='study')return '第 '+index+' 镜仅用位置示意。';
 const all=[...new Map(segments.flatMap(s=>s.items).map(m=>[m.source+m.id,m])).values()];
 return note+(kind==='full'&&all.length?'选材包括'+names(all.slice(0,8))+(all.length>8?'等':'')+'。':'');
}
