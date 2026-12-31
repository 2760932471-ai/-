// Optional GLB cutaways. The detached WebGL stage uses the same checksums,
// session and camera implementation as a complete 3D take. The single
// visible 2D canvas is also the source for the voiced export.
function sfReferencePlayer(items,report){
 const parts=new Map(items.map(v=>[v.index,v]));
 const loaded=new Map(),pending=new Map();
 let stage,screen,disposed=false,large=false,epoch=0;
 function drop(){
  epoch++;
  try{stage?.dispose()}catch{}
  stage=screen=null;
  for(const [i,v] of loaded)if(v)loaded.delete(i);
 }
 function fail(i){
  if(disposed)return;
  loaded.set(i,false);report(i,'fallback');
 }
 async function prepare(item){
  const {index:i,take}=item,version=epoch;
  if(!window.sfStage)await import('./studio-engine.js');
  if(disposed||epoch!==version)return;
  if(!stage){
   const host=document.createElement('div');
   stage=window.sfStage(host);screen=host.querySelector('canvas');
   if(large)stage.exportSize(true);
  }
  await stage.load(take);
  if(disposed||epoch!==version)return;
  if(!screen||!stage.ready(take))throw Error('三维外观参考未就绪');
  loaded.set(i,true);report(i,'ready');
 }
 function load(s){
  const item=parts.get(s.index);
  if(!item||disposed||loaded.has(s.index))return Promise.resolve();
  if(pending.has(s.index))return pending.get(s.index).promise;
  const i=s.index;
  report(i,'loading');
  let timer,finish;
  const until=new Promise(ok=>{finish=ok;timer=setTimeout(()=>{
   if(!disposed){drop();fail(i)}
   ok();
  },6500)});
  const promise=Promise.race([prepare(item),until]).catch(()=>fail(i)).finally(()=>{
   clearTimeout(timer);pending.delete(i);
  });
  pending.set(i,{promise,finish});
  return promise;
 }
 function paint(s,t,blit){
  const item=parts.get(s.index);
  if(!loaded.get(s.index)||!item||disposed)return;
  const frame=t*(s.frames-1),end=item.take.frames;
  if(frame>=end)return;
  try{
   stage.draw(item.take,frame/Math.max(1,end-1));
   if(screen.dataset.models!==item.id)throw Error('三维参考物件未匹配');
   blit(screen,item,Math.min(1,(end-frame)/6));
   report(s.index,'drawn');
  }catch{fail(s.index)}
 }
 return {paint,load,ready:s=>!parts.has(s.index)||loaded.has(s.index),
  length:s=>loaded.get(s.index)?parts.get(s.index).take.frames:0,
  exportSize(b){large=b;stage?.exportSize(b)},
  dispose(){disposed=true;for(const item of pending.values())item.finish();drop()}};
}

export function sfStudyStage(host,board,references,report=()=>{}){
 const refs=board.type==='study'&&references?.items?.length?sfReferencePlayer(references.items,report):null;
 const canvas=document.createElement('canvas');
 canvas.width=540;canvas.height=960;
 const c=canvas.getContext('2d',{alpha:false});
 if(!c)throw Error('需要支持二维画布的浏览器。');
 host.appendChild(canvas);
 const deep='#132f30',green='#087667',clay='#bb4b29',muted='#506663',paper='#f9f7f0';
 const spec=board.layout;
 const soft=x=>Math.max(0,Math.min(1,x));
 const ease=x=>.5-.5*Math.cos(Math.PI*soft(x));
 function rect(x,y,w,h,fill,r=0,stroke,line=1.5){
  c.beginPath();
  if(r&&c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=line;c.strokeStyle=stroke;c.stroke()}
 }
 function line(x,y,u,v,color,width=2,dash=[]){
  c.setLineDash(dash);c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=width;c.strokeStyle=color;c.stroke();c.setLineDash([]);
 }
 function dot(x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill();
 }
 function label(value,x,y,size,fill=deep,align='left',weight=600,max=472){
  c.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  c.fillStyle=fill;c.textAlign=align;c.textBaseline='middle';c.fillText(value,x,y,max);
 }
 function poly(points,color){
  c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();c.fillStyle=color;c.fill();
 }
 function shadow(draw){
  c.save();c.shadowOffsetY=5;c.shadowBlur=16;c.shadowColor='#43352222';draw();c.restore();
 }
 function symbol(x,y,w,h){
  const l=x-w/2,t=y-h;
  if(spec.shape==='picture'||spec.shape==='screen'||spec.shape==='mirror'){
   shadow(()=>rect(l,t,w,h,'#6b5040',3));rect(l+5,t+5,w-10,h-10,'#fffdf5',1);
   c.save();c.beginPath();c.rect(l+13,t+13,w-26,h-26);c.clip();
   if(spec.shape==='screen'){rect(l,t,w,h,'#465555');poly([[l,y],[l+w,t],[l+w,y]],'#304443')}
   else if(spec.shape==='mirror'){
    rect(l,t,w,h,'#d4e5e2');poly([[l,t+h*.6],[l+w*.6,t],[l+w*.92,t],[l,t+h*.92]],'#fff9');
   }else{
    rect(l,t,w,h,'#e2d8c7');dot(x+18,t+45,19,'#c97552');dot(l+27,y+13,90,'#89a599');dot(x+61,y+6,62,'#366f68');
   }
   c.restore();return;
  }
  shadow(()=>rect(l,t,w,h,'#fffefa',7,'#a69e8c',2));
  if(spec.shape==='outlet'){
   const k='#453f39';
   line(x-12,t+16,x-12,t+25,k,4);line(x+12,t+16,x+12,t+25,k,4);
   line(x,t+38,x,t+48,k,4);line(x-18,y-23,x-13,y-15,k,4);line(x+18,y-23,x+13,y-15,k,4);
  }else if(spec.shape==='switch'){
   rect(l+9,t+9,w-18,h-18,'#eeeae4',4,'#ccc4b6');line(x-7,t+16,x+7,t+16,green);
  }else rect(l+10,t+10,w-20,h-20,'#d4e2dc',3,'#d0cbc0');
 }
 function surface(y){
  const wood=c.createLinearGradient(-136,0,148,0);
  wood.addColorStop(0,'#c49b78');wood.addColorStop(.62,'#d7b696');wood.addColorStop(1,'#bc906b');
  if(/架|搁板/.test(spec.base)){rect(-138,y,276,15,wood,3);return}
  const desk=/台|桌|案|几/.test(spec.base)&&!/柜/.test(spec.base);
  if(desk){
   rect(-113,y,12,141,'#ae815f',3);rect(101,y,12,141,'#ae815f',3);
   rect(-118,y+9,236,28,wood,2);
  }else{
   rect(-107,y+113,13,29,'#916950',2);rect(94,y+113,13,29,'#916950',2);
   shadow(()=>rect(-131,y+6,262,117,wood,3));
   for(let i=0;i<28;i++)line(-124+9*i,y+12,-124+9*i,y+119,'#73421f0c',1.7);
   line(-127,y+63,127,y+63,'#795434',2);
   for(const dy of [32,89]){rect(-24,y+dy,48,6,'#835b45',3);rect(-24,y+dy,48,3,'#594231',2)}
  }
  rect(-138,y,276,12,'#886042',3);rect(-138,y+1,276,8,'#d7b99b',2);
 }
 function prop(x,y,t){
  c.save();c.globalAlpha=.35+.65*ease(t*3);c.translate(x,y-11*(1-ease(t*3)));
  if(spec.style==='lamp'){
   rect(-4,-99,8,96,'#a48252',2);
   poly([[-30,-144],[30,-144],[51,-79],[-51,-79]],'#ecddbc');
   line(-51,-79,51,-79,'#b68f5e',2);
   for(let k=-3;k<=3;k++)line(k*7,-140,k*12,-82,'#a7824c35',1.6);
   rect(-39,-9,78,9,'#786448',4);rect(-32,-13,64,7,'#ad925e',3);
  }else if(spec.style==='vase'){
   line(0,-60,18,-131,'#345e4b',3);line(5,-82,-24,-124,'#345e4b',3);
   for(const [x,y,dir] of [[16,-124,.7],[-23,-124,-.7],[5,-93,.8],[-6,-100,-.4]]){
    c.beginPath();c.ellipse(x,y,8,20,dir,0,Math.PI*2);c.fillStyle='#5f876f';c.fill();
   }
   dot(0,-34,36,'#c48867');rect(-16,-87,32,47,'#c48867',5);rect(-20,-7,40,7,'#b47555',2);
  }else rect(-32,-66,64,66,'#788f85',7);
  c.restore();
 }
 function elevation(s,view,x,y,scale,time,comparison){
  const high=view==='above',cross=view==='overlap',neutral=!high&&!cross;
  const panel=['outlet','switch','panel'].includes(spec.shape);
  const width=panel?88:spec.shape==='screen'?202:130,height=panel?82:spec.shape==='screen'?113:149;
  const top=12,bottom=top+(neutral?-53:cross?Math.floor(height*.38):-61);
  const fx=s.prop?-32:0;
  const colour=cross?clay:green;
  const grow=ease(time*1.5+.1),pulse=Math.sin(time*Math.PI);
  c.save();c.translate(x,y);c.scale(scale,scale);
  // Square drafting grid, unscaled elevation. Both diagrams share the
  // same cabinet datum even as the callout moves across the two views.
  line(-178,top+142,178,top+142,'#cdc8ba',2);
  symbol(fx,bottom,width,height);surface(top);
  if(s.prop)prop(65,top,time);
  const dx=fx-width/2,dy=bottom-height;
  if(cross){
   rect(dx,top,width,bottom-top,'#fa926d70',0,clay,2.2);
   c.save();c.beginPath();c.rect(dx,top,width,bottom-top);c.clip();
   for(let i=-50;i<=width;i+=10)line(dx+i,top-1,dx+i+55,top+56,'#b14624cf',2.4);c.restore();
  }
  if(!neutral||s.mode==='mark'||s.mode==='edge'){
   line(-166,top,166,top,'#705c4a',1.8,[5,5]);
   line(dx-6,bottom,fx+width/2+5,bottom,colour,3.2);
   const right=s.lateral?fx+width/2:fx;
   line(right,bottom,right+(161-right)*grow,bottom,colour,2.4,[5,5]);
   if(!neutral){
    line(161,top,161,top+(bottom-top)*grow,colour,2.8);
    for(const py of [top,bottom])line(154,py,168,py,colour,3);
   }
   if(s.lateral)line(fx+width/2,dy-14,fx+width/2,top+100*grow,colour,2,[7,6]);
   const cx=s.mode==='prop'&&s.prop?65:right,cy=s.mode==='prop'&&s.prop?top:bottom;
   dot(cx,cy,10+8*pulse,colour+'25');dot(cx,cy,7.2,'#fff');dot(cx,cy,4.9,colour);
  }
  if(!comparison){
   const rise=Math.max(-236,dy-32);
   label(spec.fixture,fx,rise,19,deep,'center',600,s.prop?111:282);
   if(s.prop)label(spec.prop,87,-164,19,green,'center',600,106);
   label(spec.base,0,180,20,deep,'center');
  }
  c.restore();
 }

 // Local coordinate system, exactly the edges checked by the planner.
 function section(view,x,y,scale,u,compact,mode){
  const {edges:[l,m,r],reference:[a,b],axis}=spec.examples[view];
  const offset=m-axis,ink=offset?clay:green;
  c.save();c.translate(x,y);c.scale(scale,scale);c.translate(-150,0);
  const ratio=compact?1.36:1,gloss=spec.shape==='reflective';
  const panel=(lo,hi)=>{
   const w=hi-lo-4;
   c.save();c.beginPath();c.rect(lo+2,4,w,157);c.clip();
   if(gloss){
    const bg=c.createLinearGradient(lo,4,hi,161);
    bg.addColorStop(0,'#91adae');bg.addColorStop(.36,'#e1eeee');bg.addColorStop(.65,'#c5d9d7');bg.addColorStop(1,'#8daaaa');
    rect(lo+2,3,w,159,bg);
    const dx=40*ease(u);
    for(const z of [lo-102+dx,hi-110+dx]){
     poly([[z,169],[z+49,169],[z+188,0],[z+139,0]],'#ffffff63');
     poly([[z+57,169],[z+66,169],[z+205,0],[z+196,0]],'#ffffff59');
    }
    line(lo+5,8,hi-5,8,'#ffffffac',2);
   }else{
    rect(lo+2,3,w,159,'#dbb695');
    rect(lo+13,16,w-22,131,null,2,'#bd9674',1.8);
    line(lo+15,147,hi-11,147,'#f3d9b8',2);
   }
   c.restore();
  };
  shadow(()=>rect(l-4,-4,r-l+8,174,gloss?'#455d5d':'#74543e',6));
  panel(l,m);panel(m,r);
  line(l,165,r,165,gloss?'#7c9697':'#a78769',2.4);
  const centre=ease(.15+u*2.1);
  c.save();if(mode==='project')c.globalAlpha=.22;
  for(const [f,g] of [[l,m],[m,r]]){
   const h=(f+g)/2;
   line(h-(g-f-14)*centre/2,-21,h+(g-f-14)*centre/2,-21,ink,2.2*ratio);
   for(const j of [f+5,g-5])line(j,-26,j,-16,ink,2.2*ratio);
  }
  c.restore();
  if(!compact)label(spec.fixture,150,-55,19,muted,'center',600,345);
  line(m,1,m,164,ink,4.4*ratio);
  // Lower reference and the centre line are independent of the division.
  const bowl=spec.style==='bowl',top=bowl?273:259;
  if(bowl){
   rect(a+9,303,b-a-18,51,'#d8ba98',4,'#b08b68');
   line(a+16,319,b-16,319,'#b18a67',1.4);
   rect(axis-17,326,34,4,'#896949',2);
   c.beginPath();c.moveTo(a,top);c.lineTo(a+9,top+29);
   c.quadraticCurveTo(a+13,top+40,a+32,top+41);c.lineTo(b-32,top+41);
   c.quadraticCurveTo(b-13,top+40,b-9,top+29);c.lineTo(b,top);c.closePath();
   c.fillStyle='#fffefb';c.fill();c.strokeStyle='#829492';c.lineWidth=2.1;c.stroke();
   rect(a,top-6,b-a,12,'#fefdf9',5,'#839493',2);
   // A short neck under the axis marker keeps the projection visible.
   rect(axis-6,top-34,12,28,'#829391',2);
   rect(axis-9,top-38,18,9,'#4f6868',3);
   rect(axis-10,top-10,20,5,'#58716f',2);
  }else{
   if(spec.style==='desk'){
    for(const pos of [a+9,b-20])rect(pos,top+9,11,84,'#977c60',2);
    rect(a+20,top+11,b-a-40,24,'#c5a27d',1);
   }else{
    rect(a+8,top+8,b-a-16,83,'#d7b58d',3,'#b9916b');
    line(a+10,top+49,b-10,top+49,'#b9916b',2.3);
   }
   rect(a,top,b-a,13,'#f1dcc2',2,'#987355',2);
  }
  c.save();
  if(mode==='split')c.globalAlpha=.18;
  line(axis,186,axis,362,'#0a7166ba',2.5*ratio,[5*ratio,6*ratio]);
  const end=168+(top-168)*ease((u-.03)*1.85);
  line(m,165,m,end,ink,3*ratio,[6*ratio,5*ratio]);
  if(offset){
   const width=ease((u-.35)*2.5);
   line(axis,211,axis+offset*width,211,clay,2.3*ratio);
   dot(axis,211,3.4*ratio,green);dot(axis+offset*width,211,3.4*ratio,clay);
  }
  dot(axis,top,8*ratio,'#fffefa');dot(axis,top,5*ratio,green);
  dot(m,end,6*ratio,ink);
  c.restore();
  if(!compact)label(spec.base+'中心',axis,383,19,green,'center',600,345);
  c.restore();
 }
 function alignment(s,u){
  if(s.mode==='reference'){
   section('even',270,255,1+.028*ease(u),u,false,s.mode);
   const r=14+8*ease(u*2);
   c.beginPath();c.arc(270,255+(spec.style==='bowl'?273:259)*(1+.028*ease(u)),r,0,Math.PI*2);c.strokeStyle=green;c.lineWidth=2;c.stroke();
  }else if(s.view==='both'){
   line(270,190,270,640,'#a6907650',1.8,[6,6]);
   ['even','offset'].forEach((v,i)=>{
    const x=i?390:150,ink=i?clay:green;
    label(i?'一宽一窄':'左右等宽',x,229,24,deep,'center');
    section(v,x,304,.638+.015*ease(u),soft(1.22*u-i*.17),true);
    rect(x-82,567,164,46,ink+'15',23);
    label(i?'偏离中心':'对准中心',x,590,22,ink,'center');
   });
  }else{
   section(s.view,270,255,1+.028*ease(u),u,false,s.mode);
  }
 }

 function positions(s,u){
  const [[x,y],[v,w]]=s.points;
  const loc=(a,b)=>[270+110*a,408+111*b];
  const [px,py]=loc(x,y),[qx,qy]=loc(v,w);
  const item=(a,b,fill,term)=>{
   const [ox,oy]=loc(a,b);
   c.save();c.translate(ox,oy);
   shadow(()=>rect(-92,-53,184,106,'#fdfcf8',16,'#dfdcd2'));
   rect(-80,-39,40,12,fill,6);
   label(term,0,10,24,deep,'center',650,158);
   c.restore();
  };
  line(qx,qy,px,py,green,2,[4,6]);
  dot(qx+(px-qx)*ease(u),qy+(py-qy)*ease(u),6,clay);
  item(v,w,green,s.terms[1]);item(x,y,clay,s.terms[0]);
  label('●  观察对象',155,614,19,clay,'center',600);
  label('●  参照对象',374,614,19,green,'center',600);
 }

 function draw(s,t){
  const study=board.type==='study',elapsed=soft(t)*(s.frames-1);
  const intro=Math.max(0,(refs?.length(s)||0)-6);
  const u=intro?soft((elapsed-intro)/(s.frames-1-intro)):soft(t);
  const ink=s.view==='overlap'||s.view==='offset'?clay:green;
  const frame=s.start+elapsed,total=board.shots.length;
  c.save();c.lineCap='round';c.lineJoin='round';
  rect(0,0,540,960,paper);
  rect(29,38,9,27,ink,4);
  label(study?spec.kind==='positions'?'方位示意':'正面示意':'口播校对',53,51,22,ink);
  label(String(s.index).padStart(2,'0')+'   /   '+String(total).padStart(2,'0'),508,51,19,muted,'right',500);
  label(s.phase,29,115,38,deep,'left',700);
  rect(25,168,490,501,'#f2eee5',22,'#e6e0d4');
  c.save();c.beginPath();c.rect(32,175,476,487);c.clip();
  for(let x=45;x<=498;x+=25)line(x,175,x,667,'#88735312',1);
  for(let y=191;y<=660;y+=25)line(26,y,514,y,'#88735312',1);
  if(study&&spec.kind==='positions'){
   positions(s,u);
  }else if(study&&spec.kind==='axis'){
   alignment(s,u);
  }else if(study&&s.view==='both'){
   line(270,191,270,641,'#a6907650',1.8,[6,6]);
   [spec.left,spec.right].forEach((v,i)=>{
    const x=i?390:150,colour=v==='above'?green:clay;
    label(i?'右图':'左图',x,226,20,muted,'center');
    elevation(s,v,x,424,.605,soft(u*1.5-i*.35),true);
    const z=.78+.22*ease((u*1.8-i*.5)*2);
    c.save();c.globalAlpha=z;rect(x-69,557,138,43,colour+'15',21);
    label(v==='above'?'下沿留空':'轮廓重叠',x,578,22,colour,'center');c.restore();
   });
  }else if(study){
   const scale=(s.mode==='prop'?1.035:1.01)+.035*ease(u);
   elevation(s,s.view,265,437,scale,u,false);
  }else{
   const excerpt=[...s.caption].slice(0,36);
   const count=Math.ceil(excerpt.length/11);
   for(let i=0;i<count;i++){
    const text=excerpt.slice(i*11,(i+1)*11).join('');
    label(text,270,380+(i-(count-1)/2)*52,34,deep,'center');
   }
   const len=Math.min(390,Math.max(132,excerpt.length*14));
   line(270-len/2,527,270+len/2,527,'#c1cfc8',5);
   line(270-len/2,527,270-len/2+len*u,527,green,5);
   label('文稿试听用',270,590,21,muted,'center',500);
  }
  c.restore();
  label(study?'位置关系示意  ·  尺寸以现场为准':'仅校对口播与字幕  ·  尚未确认画面',270,708,20,muted,'center',500);
  refs?.paint(s,t,(source,item,alpha)=>{
   c.save();
   try{
    c.globalAlpha=alpha;
    rect(0,0,540,735,paper);
    rect(29,38,9,27,green,4);
    label('三维外观参考',53,51,22,green);
    label(String(s.index).padStart(2,'0')+'   /   '+String(total).padStart(2,'0'),508,51,19,muted,'right',500);
    label(item.name,29,115,36,deep,'left',700);
    rect(25,168,490,501,'#f2eee5',22,'#e6e0d4');
    c.save();
    try{
     c.beginPath();c.roundRect?.(28,171,484,495,20);
     if(c.roundRect)c.clip();
     const size=source.width;
     c.drawImage(source,0,(source.height-size)/2,size,size,28,171,484,495);
    }finally{c.restore()}
    label('仅展示外观  ·  位置关系见示意图',270,708,20,muted,'center',500);
   }finally{c.restore()}
  });
  rect(0,748,540,212,deep);
  rect(0,739,540,12,deep);
  const width=470;
  line(35,910,505,910,'#47615e',4);line(35,910,35+width*(frame+1)/board.frames,910,'#a4e3cf',4);
  for(const shot of board.shots.slice(1)){
   const x=35+width*shot.start/board.frames;
   line(x,906,x,914,deep,2);
  }
  c.restore();
 }
 return {draw,ready:s=>!!s&&(!refs||refs.ready(s)),load:async s=>{if(refs)await refs.load(s)},
  exportSize:b=>refs?.exportSize(b),dispose(){refs?.dispose();canvas.remove()}};
}
