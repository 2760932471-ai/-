// Parametric fittings for frequent requests. Unlisted objects use the
// same part compiler with an original layout supplied by the author.
const sfCraftTypes=[
 ['花洒',/淋浴花洒|花洒套装|淋浴套装|淋浴喷头|顶喷花洒|花洒/],
 ['台灯',/台灯|床头灯/],['毛巾架',/毛巾架|浴巾架|挂巾杆|毛巾杆/],
 ['墙面置物架',/墙面置物架|壁挂置物架|淋浴置物架|浴室置物架/],
 ['壁灯',/壁灯/],['洗手液瓶',/洗手液瓶|皂液瓶|按压瓶/],
 // Qualifiers identify distinct layouts of one product class. The planning
 // layer consumes these as data, just like a catalogue of stock variants.
 ['一字形沙发',/(?:一字[型形]?|直排|直线[型形]?|直列)沙发/,'sofa',name=>sfModularSeats(name,false)],
 ['转角沙发',/(?:转角[型形式]?|l[型形])沙发/,'sofa',name=>sfModularSeats(name,true)]
];
const sfMetal=t=>/黑|墨色/.test(t)?'black':/金|铜/.test(t)?'brass':'steel';
function sfModularSeats(name,turn){
 // A front-facing run and an optional perpendicular return. Two accent
 // cushions illustrate seat positions without claiming to animate people.
 const parts=[],add=(...p)=>parts.push(p);
 const pad=(x,y,z,w,h,d,paint='linen')=>add('pad',x,y,z,w,h,d,paint);
 const base=(x,z,w,d)=>{
  for(const a of [-1,1])for(const b of [-1,1])
   add('cy',x+a*(w/2-115),48,z+b*(d/2-110),64,96,64,'walnut');
  add('box',x,112,z,w-92,40,d-92,'walnut');
  pad(x,201,z,w,146,d);
 };
 base(0,-5,2400,910);
 pad(0,515,-374,2180,540,170);
 for(const x of [-700,0,700]){
  pad(x,358,104,696,176,680,'white');
  pad(x,628,-246,695,449,188);
 }
 pad(-1121,440,19,166,372,852);
 pad(-387,578,-80,358,338,177,'aqua');
 if(turn){
  base(775,1223,846,1544);
  pad(1121,518,560,166,548,1840);
  for(const z of [798,1498]){
   pad(697,358,z,688,176,696,'white');
   pad(972,628,z,188,449,695);
  }
  pad(774,440,1920,846,372,158);
  pad(801,578,1264,176,338,359,'clay');
  // Keep the return on the far side of the standard camera.
  for(const p of parts)p[1]*=-1;
 }else{
  pad(1121,440,19,166,372,852);
  pad(389,578,-80,360,338,176,'clay');
 }
 return {name,mount:'floor',parts};
}
// Only canonical, parameter-free designs are fingerprinted at build time.
export function sfStockLayouts(){
 return sfCraftTypes.map(([name])=>sfBuiltLayout(name));
}
export function sfBuiltLayout(name){
 const [type,,,build]=sfCraftTypes.find(([id])=>name.endsWith(id))||[];
 if(!type)return;
 if(build)return build(name);
 const paint=sfMetal(name),bright=paint==='black'?'steel':'chrome';
 const parts=[];
 const add=(...a)=>parts.push(a);
 const pipe=(a,b,r,c=paint)=>add('bar',...a,...b,r,c);
 const curve=(points,r,c)=>points.slice(1).forEach((b,i)=>pipe(points[i],b,r,c));
 let mount='wall';
 if(type==='花洒'){
  // Mixer, eccentrics, riser, return bend, shower plate and hand spray.
  add('cx',0,70,84,332,51,51,paint);
  for(const s of [-1,1]){
   add('cz',s*78,70,7,69,69,14,bright);
   add('cz',s*78,70,44,34,34,74,paint);
   add('cx',143*s,70,84,50,55,55,paint);
   add('cx',117*s,70,84,5,56,56,bright);
   add('box',s*145,76,110,19,4,3,bright);
  }
  add('cy',0,99,84,37,38,37,bright);
  add('cy',0,680,84,23,1156,23,paint);
  for(const y of [375,1060]){
   add('cz',0,y,7,53,53,14,bright);
   add('cz',0,y,46,22,22,82,paint);
   add('cy',0,y,84,32,43,32,paint);
  }
  const elbow=Array.from({length:9},(_,i)=>[0,1257+56*Math.sin(i*Math.PI/16),140-56*Math.cos(i*Math.PI/16)]);
  curve([...elbow,[0,1313,382],[0,1310,396],[0,1299,407],[0,1282,410],[0,1257,410]],11.5);
  add('cy',0,1264,410,43,33,43,bright);
  const square=name.includes('方形');
  add(square?'box':'cy',0,1239,410,276,17,square?222:276,paint);
  add(square?'box':'cy',0,1229,410,264,5,square?212:264,'black');
  for(const radius of [35,70,99])for(let i=0;i<12;i++)add('cy',Math.round(radius*Math.cos(i*Math.PI/6)),1225,410+Math.round(radius*Math.sin(i*Math.PI/6)),6,5,6,bright);
  add('cx',53,681,84,115,39,39,paint);
  add('cz',108,681,99,43,43,52,bright);
  pipe([108,589,109],[108,808,135],14);
  add('cz',108,841,141,97,97,34,paint);
  add('cz',108,841,159,89,89,5,'black');
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)add('cz',108+21*j,841+21*i,163,5,5,4,'chrome');
  // One continuous hose, anchored at both ends.
  const P=[[58,57,91],[55,-296,151],[320,-209,146],[108,591,109]];
  curve(Array.from({length:19},(_,i)=>P[0].map((_,j)=>{
   const t=i/18,u=1-t;return Math.round(u*u*u*P[0][j]+3*u*u*t*P[1][j]+3*u*t*t*P[2][j]+t*t*t*P[3][j]);
  })),7,bright);
 }else if(type==='毛巾架'){
  for(const s of [-1,1]){
   add('cz',s*272,0,4,51,51,8,bright);
   add('cz',s*272,0,38,23,23,72,paint);
   add('cx',s*272,0,71,35,26,26,bright);
  }
  add('cx',0,0,71,577,17,17,paint);
  if(name.includes('双层')){add('cx',0,0,38,548,16,16,paint)}
 }else if(type==='墙面置物架'){
  for(const s of [-1,1]){
   add('box',s*175,68,7,16,210,14,paint);
   pipe([175*s,-23,10],[175*s,25,108],5);
  }
  for(const y of [32,143]){
   add('box',0,y,80,435,15,157,paint==='steel'?'ash':paint);
   add('box',0,y+21,156,436,29,6,paint);
  }
 }else if(type==='洗手液瓶'){
  mount='counter';
  add('cy',0,92,0,89,184,89,'aqua');add('cy',0,190,0,39,19,39,paint);
  add('cy',0,209,0,12,26,12,bright);add('box',26,222,0,78,9,21,paint);
  add('cy',59,215,0,10,14,10,paint);
 }else if(type==='台灯'||type==='壁灯'){
  const wall=type==='壁灯',z=wall?168:0;
  mount=wall?'wall':'counter';
  const m=paint==='steel'?'brass':paint;
  if(wall){
   add('cz',0,120,7,121,121,14,m);add('cz',0,120,90,15,15,169,m);
   add('cy',0,191,z,14,150,14,m);
  }else{
   add('cy',0,12,0,188,24,188,name.includes('黑')?'black':'stone');
   add('cy',0,30,0,54,18,54,m);add('cy',0,150,0,14,238,14,m);
  }
  add('cy',0,262,z,38,47,38,m);add('ball',0,300,z,78,92,78,'light');
  add('taper',0,342,z,281,156,281,'linen');add('cy',0,421,z,160,4,160,m);
  add('ball',0,425,z,19,21,19,m);
 }
 return {name,mount,parts};
}
const sfMadeKey=t=>sfNormalize(t).replace(/[「」【】“”]/g,'');
const sfMadeName=t=>typeof t==='string'&&/^[\p{Script=Han}a-zA-Z]{2,18}$/u.test(t)&&
 /\p{Script=Han}/u.test(t)&&!sfBlocked.test(t)&&!/(?:方案|特写|局部|人物|品牌|原款|原厂|官方|厂家|同款|认证|实物|实测|背景|效果|动画|画面|视角|镜头|家庭|素材|待补|未知|示意|占位|型号|样品|通用模型|真人|儿童)/.test(t);
// A camera instruction is not the name of one rigid body. Split only
// explicit views. Names of genuine integrated assemblies remain intact.
function sfViewParts(value){
 if(typeof value!=='string'||value.length>54)return;
 const text=value.trim().replace(/\s+/gu,'');
 const view=text.match(/^(.+?)(?:的)?(?:同框|并排|组合|整体)?(?:正面|侧面|背面|俯视|仰视|正视|侧视|立面|平面|俯拍|全景|对比|对照|关系|位置|构图)(?:示意|对照|对比)?(?:图|视图|画面|构图|照)$/u);
 if(!view||/^(?:一张|这张|那张|挂着|选择|画出|看看|一幅)/.test(view[1]))return;
 const names=view[1].split(/和|与|以及|及|、|跟|同框|并排/u);
 if(names.length>3||names.some(x=>!sfMadeName(x)||/的|之间|上方|下方|中心|前面|右侧|左侧|连着/.test(x)))return;
 return [...new Set(names)];
}
function sfEntityName(value){
 return sfMadeName(value)&&!sfViewParts(value)&&!/(正视图|侧视图|立面图|俯视图|示意图|全景照|正面图|侧面图|对照图|对比图|平面图|关系图|同框图|位置图)$/u.test(value);
}
function sfSeparateView(subject,props,agree){
 if(!Array.isArray(props)||typeof subject!=='string'||!props.every(n=>typeof n==='string'))return;
 const original=[subject,...props];
 if(!original.some(sfViewParts))return;
 const names=[...new Set(original.flatMap(n=>sfViewParts(n)||[n]))];
 if(names.length>3||names.some(n=>!sfEntityName(n)||!agree.includes(sfNormalize(n))))return;
 return {subject:names[0],props:names.slice(1)};
}
function sfLocalNames(t){
 const text=sfInFrame(t),names=[];
 for(const [name,rx,family] of sfCraftTypes){
  for(const m of text.matchAll(new RegExp(rx,'g'))){
  const finish=family||name==='洗手液瓶'?'':text.slice(Math.max(0,m.index-10),m.index).split(/[，。,【】；、.和与]/).at(-1);
  const tone=/黑|墨色/.test(finish)?'哑黑':/黄铜|金色|拉丝金/.test(finish)?'黄铜':'';
  const shape=name==='花洒'&&/方形|方顶/.test(finish)?'方形':name==='毛巾架'&&/双层/.test(finish)?'双层':'';
  const full=tone+shape+name;
  if(!names.some(n=>n.name===full&&n.match===m[0]))names.push({name:full,match:m[0],base:name});
  }
 }
 return names;
}
// Match explicit arrangement names against the whole approved voice. A
// name may straddle a wire cut. Resolve the active arrangement at the
// midpoint of the image, not at the position of a trailing comma.
function sfVariantSequence(task,fragments){
 const goal=task.plan.goal||'',text=fragments.map(f=>f.caption).join('');
 const subjects=sfConcepts(sfInFrame(goal)),all=goal+' '+text;
 const empty=fragments.map(()=>null);
 if(subjects.length!==1||task.plan.series&&task.plan.series!=='auto'||sfAssetCodes(all).length||
   sfFamilies.some(([,rx])=>rx.test(all))||SF_LIBRARY.rows.some(r=>sfNormalize(all).includes(sfNormalize(r.name)))||
   /指定|原款|同款|型号|实物|原厂|品牌|精确|还原/.test(goal)||sfCreative.representation(goal,''))return empty;
 const [{type}]=subjects;
 const anchors=[];
 for(const [name,rx,kind] of sfCraftTypes)if(kind===type){
  for(const m of text.matchAll(new RegExp(rx,'gi'))){
   if(!sfInFrame(text.slice(Math.max(0,m.index-16),m.index+m[0].length)).endsWith(sfNormalize(m[0])))continue;
   anchors.push({at:m.index,name});
  }
 }
 if(!anchors.length)return empty;
 anchors.sort((a,b)=>a.at-b.at);
 let pos=0;
 return fragments.map(f=>{
  const middle=pos+f.caption.length/2;
  pos+=f.caption.length;
  return {type,name:(anchors.findLast(a=>a.at<=middle)||anchors[0]).name};
 });
}
// Only specialize an otherwise generic, static subject. A named item,
// specific action, user series, explicit composition or source wins.
function sfResolveVariant(hint,raw){
 if(!hint||typeof raw.subject!=='string'||raw.motion&&raw.motion!=='still'||raw.missing||
    !sfTypes.find(t=>t.type===hint.type)?.terms.includes(sfNormalize(raw.subject)))return raw.subject;
 const description=String(raw.visual||'');
 if(sfAssetCodes(description).length||sfFindFamily(description)||sfExplicitMotion(description)||
   SF_LIBRARY.rows.some(r=>description.includes(r.name)))return raw.subject;
 const named=sfLocalNames(description).filter(m=>sfCraftTypes.some(([name,,kind])=>kind===hint.type&&name===m.base));
 return named.length===1?named[0].name:named.length?raw.subject:hint.name;
}
const sfTowerRule='对有底座和上部的静物，使用 name、mount、layers 三个字段。mount 只能为 counter（桌面）、floor（地面）。layers 为从底到顶的 3 至 10 层数组。每层恰为 [部件中文名,形状,宽,高,深,材质]。形状 box 方块、cy 竖圆柱、taper 上窄下宽圆台、cx 横圆柱、ball 椭球。宽高深为毫米正整数，不写单位或坐标。每层居中，系统自动堆叠。下层保证放稳，中部留足使用空间，上部要适合所托物件的轮廓。';
const sfSurfaceRule='材质只能从 steel chrome brass black white ceramic ash walnut aqua clay linen stone light 选择。不得给脚本、网址、路径或品牌标记。';
const sfPartsRequest='目录物件和示意件（'+sfCraftTypes.map(([name])=>name).join('、')+'）由总控装配。其他缺少的家居静物，保留真实创作要求，写进 subject 或 props。designs 里每件给一个原创结构，name 与镜头里的中文品名完全相同（2至18字）。'+sfTowerRule+
 '其他结构改为 name、mount、parts 三个字段。mount 可加 wall（墙面）。parts 为 4 至 14 个实际相接的部件，每件 [形状,中心X,Y,Z,宽,高,深,材质]。毫米，Y 向上，Z 朝前。还可用 cz 朝前圆柱，或斜杆 ["bar",起X,Y,Z,终X,Y,Z,半径,材质]。禁止重复部件。'+sfSurfaceRule+'新增模型只用静态运镜，禁止虚构动作、实测、商标、出水或通电。无新增时 designs=[]。';
