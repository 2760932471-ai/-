// Parametric fittings for frequent requests. Unlisted objects use the
// same part compiler with an original layout supplied by the author.
const sfCraftTypes=[
 ['花洒',/淋浴花洒|花洒套装|淋浴套装|淋浴喷头|顶喷花洒|花洒/],
 ['台灯',/台灯|床头灯/],['毛巾架',/毛巾架|浴巾架|挂巾杆|毛巾杆/],
 ['墙面置物架',/墙面置物架|壁挂置物架|淋浴置物架|浴室置物架/],
 ['壁灯',/壁灯/],['洗手液瓶',/洗手液瓶|皂液瓶|按压瓶/]
];
const sfMetal=t=>/黑|墨色/.test(t)?'black':/金|铜/.test(t)?'brass':'steel';
export function sfBuiltLayout(name){
 const type=sfCraftTypes.find(([id])=>name.endsWith(id))?.[0];
 if(!type)return;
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
function sfLocalNames(t){
 const text=sfInFrame(t),names=[];
 for(const [name,rx] of sfCraftTypes){
  for(const m of text.matchAll(new RegExp(rx,'g'))){
  const finish=name==='洗手液瓶'?'':text.slice(Math.max(0,m.index-10),m.index).split(/[，。,【】；、.和与]/).at(-1);
  const tone=/黑|墨色/.test(finish)?'哑黑':/黄铜|金色|拉丝金/.test(finish)?'黄铜':'';
  const shape=name==='花洒'&&/方形|方顶/.test(finish)?'方形':name==='毛巾架'&&/双层/.test(finish)?'双层':'';
  const full=tone+shape+name;
  if(!names.some(n=>n.name===full&&n.match===m[0]))names.push({name:full,match:m[0],base:name});
  }
 }
 return names;
}
const sfTowerRule='对有底座和上部的静物，使用 name、mount、layers 三个字段。mount 只能为 counter（桌面）、floor（地面）。layers 为从底到顶的 3 至 10 层数组。每层恰为 [部件中文名,形状,宽,高,深,材质]。形状 box 方块、cy 竖圆柱、taper 上窄下宽圆台、cx 横圆柱、ball 椭球。宽高深为毫米正整数，不写单位或坐标。每层居中，系统自动堆叠。下层保证放稳，中部留足使用空间，上部要适合所托物件的轮廓。';
const sfSurfaceRule='材质只能从 steel chrome brass black white ceramic ash walnut aqua clay linen stone light 选择。不得给脚本、网址、路径或品牌标记。';
const sfPartsRequest='已有模型、花洒、毛巾架、台灯、壁灯、墙面置物架、洗手液瓶由总控装配。其他缺少的家居静物，保留真实创作要求，写进 subject 或 props。designs 里每件给一个原创结构，name 与镜头里的中文品名完全相同（2至18字）。'+sfTowerRule+
 '其他结构改为 name、mount、parts 三个字段。mount 可加 wall（墙面）。parts 为 4 至 14 个实际相接的部件，每件 [形状,中心X,Y,Z,宽,高,深,材质]。毫米，Y 向上，Z 朝前。还可用 cz 朝前圆柱，或斜杆 ["bar",起X,Y,Z,终X,Y,Z,半径,材质]。禁止重复部件。'+sfSurfaceRule+'新增模型只用静态运镜，禁止虚构动作、实测、商标、出水或通电。无新增时 designs=[]。';
