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
function sfReadingStudy(t,fragments,spec){
 const d=t.editorial,kind=spec?'study':'reading';
 const shots=fragments.map(({index,caption},i)=>({index,caption,frames:Math.max(48,Math.round(24*caption.length/4.5)),
  ...(spec?.shots[i]||{phase:'第 '+index+' 段口播',visual:'按这版文稿检查断句、配音和时长。'})}));
 const study={type:kind,version:1,fps:24,shots};
 if(spec){const {shots:_,...layout}=spec;study.layout=layout}
 const timing={plan:{lengthSeconds:t.plan.lengthSeconds},editorial:{},weights:shots.map(s=>s.frames)};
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
