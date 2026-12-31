// Bundled once with the private gallery. The player fetches only the model
// members named in the server-validated cast, never URLs from the script.
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import './inspect-model.js';
const radians=v=>v*Math.PI/180;
const smooth=t=>{const u=Math.max(0,Math.min(1,t));return u*u*u*(10+u*(6*u-15))};
function phase(spec,shot,t){
 const a=spec.from,b=spec.to;
 if(spec.id!==shot.actor)return a;
 return shot.pose==='cycle'?a+(1-a)*smooth((t-.045)/.37)-smooth((t-.58)/.37):a+(b-a)*smooth((t-.10)/.72);
}
function release(tree){
 const materials=new Set(),geometry=new Set();
 tree.traverse(o=>{
  if(o.geometry)geometry.add(o.geometry);
  if(o.material)for(const m of [o.material].flat())materials.add(m);
 });
 geometry.forEach(g=>g.dispose());
 materials.forEach(m=>{for(const p of Object.values(m))if(p?.isTexture)p.dispose();m.dispose()});
}
const box=(w,h,d,color)=>{
 const o=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.81}));
 o.receiveShadow=true;return o;
};
async function member(spec,signal){
 const {id}=spec,sha=spec.fit||spec.sha;
 const made=/^MAKE-[a-f0-9]{24}$/.test(id)&&!spec.fit&&spec.rig==='still'&&['counter','wall','floor'].includes(spec.mount);
 if((!made&&!/^[A-Z]{3,10}\.[A-Z]\d\d$/.test(id))||!/^[a-f0-9]{64}$/.test(sha))throw Error('不在三维资产目录');
 const r=await fetch('/api/sofia/studio/media/'+(made?'made/':spec.fit?'fittings/':'v4r1/glb/')+encodeURIComponent(id)+'.glb',{mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{'X-Workspace-Id':'sofia'}});
 if(!r.ok||Number(r.headers.get('content-length'))>16000000)throw Error('三维文件暂时不可读');
 const buffer=await r.arrayBuffer();
 const checksum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');
 if(checksum!==sha)throw Error('文件与镜头版本不符');
 const manager=new T.LoadingManager();
 manager.setURLModifier(()=>{throw Error('不支持外部资源')});
 const {scene:model}=await new GLTFLoader(manager).parseAsync(buffer,'');
 if(signal.aborted){release(model);throw Error('已停止')}
 // Use each mesh's local AABB in world space, just as the Blender
 // importer and the catalogue do for curved and rotated components.
 const bounds=new T.Box3().setFromObject(model,false);
 const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
 if(bounds.isEmpty()||Math.max(...size.toArray())>9)throw Error('无法测量物件');
 const root=new T.Group(),base=box(Math.max(.36,size.x+.14),.735,Math.max(.32,size.z+.14),0xe4ded5);
 root.add(model);model.position.sub(new T.Vector3(center.x,bounds.min.y,center.z));
 model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
 const joints=({doors:['Left hinge','Right hinge'],drawer:['Travel through runner']}[spec.rig]||[]).map(name=>{
  let joint;
  model.traverse(o=>{if(o.name.replaceAll('_',' ')===name)joint=o});
  if(!joint||!joint.children.length)throw Error('部件版本不匹配');
  return {joint,angle:joint.rotation.y,depth:joint.position.z};
 });
 base.visible=false;root.visible=false;
 return {root,base,joints,sha,size,depth:size.z};
}
// A guide is derived only from the loaded, digest-checked meshes. Keep
// concavities and stop at gaps. A bounding rectangle is not a footprint.
function guideFor(s,root){
 const item=s.cast[0];
 if(s.cast.length!==1||s.motion!=='still'||s.action!=='show'||s.camera.path||s.view==='detail')return null;
 const bounds=new T.Box3().setFromObject(root,false);
 if(bounds.isEmpty())return null;
 const show=item.at[2]===0&&!item.pedestal&&!['wall','counter'].includes(item.mount)
  &&s.camera.pitch>=32&&Math.abs(s.camera.azimuth)<=36
  &&/占地|占位|前端|前沿|前缘|前(?:后)?边(?:缘|线)|边线.{0,5}直|深浅|进深|弧线|曲线|直线|弧形|轮廓|向前|靠前|往前|前伸|伸出|一头|两端|拐角|俯视|排成|平面/u.test(s.caption);
 let limit=240000,parts=[];
 if(show)root.traverseVisible(node=>{
  if(!node.isMesh||limit<0)return;
  const g=node.geometry,attr=g.attributes.position,indices=g.index;
  const count=indices?indices.count:attr.count;
  if((limit-=Math.max(count/3,attr.count))<0||count%3||node.isSkinnedMesh||node.isInstancedMesh||
     g.morphAttributes.position?.length||g.drawRange.count<count||g.drawRange.start!==0){limit=-1;return}
  const p=new T.Vector3(),xz=new Float64Array(attr.count*2),elevation=new Float64Array(attr.count);
  for(let i=0;i<attr.count;i++){
   p.fromBufferAttribute(attr,i).applyMatrix4(node.matrixWorld);
   xz[i*2]=p.x;xz[i*2+1]=p.z;elevation[i]=p.y;
  }
  parts.push({xz,elevation,xy:new Float64Array(xz.length),count,index:indices?.array});
 });
 // Large or animated meshes can still play. They cannot carry this guide.
 if(limit<0)parts=[];
 return {bounds,parts};
}
function guideAt(g,cam){
 if(!g)return null;
 const vp=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
 const box=g.bounds.clone().applyMatrix4(vp);
 const info={headroom:(1-box.max.y)/2,line:[]};
 if(!g.parts.length)return info;
 // Drop the actual vertices onto the floor. Apply the same view and
 // projection matrices as the active camera, including a pan or dolly.
 const m=vp.elements;
 let lo=1,hi=0;
 for(const {xz,xy,elevation} of g.parts){
  for(let i=0;i<xz.length;i+=2){
   const x=xz[i],z=xz[i+1],d=m[3]*x+m[11]*z+m[15];
   if(!(d>0))return info;
   const a=m[0]*x+m[8]*z+m[12],b=m[1]*x+m[9]*z+m[13],h=elevation[i/2],depth=d+m[7]*h;
   // Rotated or curved shapes may fit when their enclosing box does not.
   if(!(depth>0)||Math.abs(a+m[4]*h)>.97*depth||(b+m[5]*h)<-.44*depth)return info;
   const u=.5+.5*a/d;
   xy[i]=u;xy[i+1]=.5-.5*b/d;
   if(u<lo)lo=u;
   if(u>hi)hi=u;
  }
 }
 if(!(lo>.03&&hi<.97&&hi-lo>.2))return info;
 const start=lo+.002,step=(hi-lo-.004)/86,y=new Float64Array(87);
 let visits=0;
 for(const {xy,index,count} of g.parts){
  // Scan only samples spanned by each triangle edge. Screen y points down.
  const edge=(a,b)=>{
   const u=xy[a],v=xy[b];
   if(u===v)return;
   const from=Math.max(0,Math.ceil((Math.min(u,v)-start)/step));
   const to=Math.min(86,Math.floor((Math.max(u,v)-start)/step));
   const slope=(xy[b+1]-xy[a+1])/(v-u);
   for(let i=from;i<=to;i++)y[i]=Math.max(y[i],xy[a+1]+(start+step*i-u)*slope+.009);
   visits+=Math.max(0,to-from+1);
  };
  for(let i=0;i<count;i+=3){
   if(visits>1250000)return info;
   const a=2*(index?index[i]:i),b=2*(index?index[i+1]:i+1),c=2*(index?index[i+2]:i+2);
   edge(a,b);edge(b,c);edge(c,a);
  }
 }
 if(y.every(n=>n>.13&&n<.733))info.line=Array.from(y,(v,i)=>[start+i*step,v]);
 return info;
}


// A clothed, stylized adult, not a scanned person. Units are metres. The
// guide is a separate, disposable layer. No actor is stored as a SKU.
function seatedGuide(walking=false){
 const root=new T.Group();
 root.name=walking?'Walking space study':'Seated space study';
 const fabric=new T.MeshStandardMaterial({color:0x285362,roughness:.89}),
  rib=new T.MeshStandardMaterial({color:0x194050,roughness:.81}),
  knit=new T.MeshStandardMaterial({color:0xd78650,roughness:.94}),
  cuff=new T.MeshStandardMaterial({color:0xb66436,roughness:.85}),
  mannequin=new T.MeshStandardMaterial({color:0xe4be94,roughness:.76}),
  hair=new T.MeshStandardMaterial({color:0x413735,roughness:.82}),
  shoe=new T.MeshStandardMaterial({color:0xf5eee2,roughness:.74}),
  sole=new T.MeshStandardMaterial({color:0x39484c,roughness:.7});
 const orb=new T.SphereGeometry(1,28,18);
 const part=(group,geo,mat,x,y,z)=>{
  const p=new T.Mesh(geo,mat);p.position.set(x,y,z);p.castShadow=p.receiveShadow=true;group.add(p);return p;
 };
 const round=(g,m,x,y,z,a,b,c)=>{const p=part(g,orb,m,x,y,z);p.scale.set(a,b,c);return p};
 const up=new T.Vector3(0,1,0);
 const link=(g,m,a,b,r,q)=>{
  const start=new T.Vector3(...a),end=new T.Vector3(...b);
  const p=part(g,new T.CylinderGeometry(q,r,end.distanceTo(start),28),m,0,0,0);
  p.position.lerpVectors(start,end,.5);p.quaternion.setFromUnitVectors(up,end.sub(start).normalize());
  return p;
 };
 // Radial sections maintain the shape of the trouser leg as a rigid
 // segment. Positional joints share pivots; the knee never stretches.
 const section=(group,m,levels)=>{
  const n=28,points=[],indices=[];
  for(const [i,[y,z,rx,rz]] of levels.entries()){
   for(let j=0;j<n;j++){
    const a=2*Math.PI*j/n;
    points.push(Math.cos(a)*rx,y,z+Math.sin(a)*rz);
    if(i){
     const q=(i-1)*n+j,r=(i-1)*n+(j+1)%n;
     indices.push(q,q+n,r,r,q+n,r+n);
    }
   }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setIndex(indices);geo.computeVertexNormals();
  return part(group,geo,m,0,0,0);
 };
 const body=new T.Group();root.add(body);
 round(body,fabric,0,.084,-.009,.162,.084,.109);
 section(body,knit,[[.079,-.026,.13,.084],[.106,-.026,.156,.109],[.155,-.031,.154,.105],
  [.22,-.038,.143,.091],[.369,-.057,.17,.114],[.446,-.066,.191,.108],
  [.49,-.07,.169,.086],[.521,-.071,.081,.067],[.523,-.071,.001,.001]]);
 section(body,cuff,[[.104,-.026,.157,.110],[.128,-.028,.157,.11]]);
 round(body,mannequin,0,.54,-.072,.053,.083,.056);
 round(body,cuff,0,.51,-.069,.081,.023,.071);
 const head=new T.Group();head.position.set(0,.649,-.088);head.rotation.x=-.28;body.add(head);
 round(head,mannequin,0,0,0,.087,.117,.099);
 round(head,hair,0,.053,.015,.094,.08,.099);
 round(head,hair,0,.015,.056,.084,.087,.055);
 round(head,mannequin,0,-.021,-.093,.017,.021,.017);
 const legs=[],arms=[];
 for(const sign of [-1,1]){
  round(head,mannequin,sign*.085,-.007,.009,.012,.021,.016);
  const shoulder=[sign*.17,.433,-.062],elbow=[sign*.18,.21,-.144],hand=[sign*.11,.154,-.294];
  round(body,knit,...shoulder,.058,.062,.06);
  if(walking){
   const arm=new T.Group();arm.position.set(...shoulder);body.add(arm);
   const bend=[.024*sign,-.255,.026],wrist=[.02*sign,-.484,-.071];
   link(arm,knit,[0,0,0],bend,.057,.047);
   round(arm,knit,...bend,.048,.048,.048);
   link(arm,knit,bend,wrist,.048,.035);
   round(arm,cuff,...wrist,.037,.036,.042);
   round(arm,mannequin,.019*sign,-.548,-.092,.027,.068,.043);
   arms.push({sign,arm});
  }else{
   link(body,knit,shoulder,elbow,.057,.047);
   round(body,knit,...elbow,.048,.048,.048);
   link(body,knit,elbow,hand,.048,.035);
   round(body,cuff,...hand,.035,.033,.041);
   round(body,mannequin,sign*.1,.148,-.337,.037,.022,.052);
  }
  const thigh=new T.Group(),knee=new T.Group(),ankle=new T.Group();
  root.add(thigh,knee);knee.add(ankle);
  // Thigh extends along local -Z, knee and ankle around the lateral axis.
  thigh.rotation.x=-Math.PI/2;thigh.position.set(sign*.09,.075,-.018);
  section(thigh,fabric,[[0,0,.082,.073],[.086,0,.085,.074],[.236,0,.069,.067],
   [.29,-.001,.064,.061],[.333,-.003,.058,.055]]);
  round(knee,fabric,0,0,0,.061,.061,.061);
  section(knee,fabric,[[-.431,0,.041,.042],[-.389,.002,.046,.047],[-.239,.009,.057,.056],
   [-.16,.01,.060,.061],[-.107,.004,.054,.056],[-.028,0,.058,.058],[0,0,.057,.057]]);
  section(knee,rib,[[-.427,0,.044,.046],[-.403,0,.047,.048]]);
  link(ankle,shoe,[0,0,0],[0,.075,0],.036,.035);
  // Slight heel bevel, ivory upper, laces and a dark rubber outsole.
  round(ankle,sole,0,-.062,-.055,.054,.02,.127);
  round(ankle,shoe,0,-.04,-.055,.054,.032,.127);
  round(ankle,shoe,0,-.014,-.01,.052,.042,.082);
  for(let i=0;i<3;i++){
   const y=.018-i*.009,z=-.043-i*.014;
   link(ankle,sole,[-.032,y,z],[.032,y,z],.0024,.0024);
  }
  legs.push({sign,thigh,knee,ankle});
 }
 if(walking)return {root,body,legs,arms,head};
 const marker=new T.Group();root.add(marker);
 // A small open bracket marks what to inspect, not a dimension or a verdict.
 const ink=new T.MeshBasicMaterial({color:0x116e65});
 const along=part(marker,new T.BoxGeometry(1,.005,.013),ink,0,0,0);
 const ticks=[-1,1].map(()=>part(marker,new T.BoxGeometry(.016,.005,.085),ink,0,0,0));
 const offset=new T.Vector3();
 function pose(s,t){
  const {level,edge,near,seat}=s.guide;
  const c=s.cast.find(v=>v.id===seat);
  if(!c||!Number.isInteger(level)||!Number.isInteger(edge)||!Number.isInteger(near)||
    !(level>=390&&level<=530&&edge>=180&&edge<=325&&c.at[1]-near>=edge+495))throw Error('坐姿示意缺少几何依据');
  const h=level*.001;
  root.position.set(c.at[0]*.001,h,c.at[1]*.001);
  const reach=smooth((t-.29)/.47);
  body.rotation.x=-.034-.052*smooth(t/.36)+.034*reach;
  for(const {sign,thigh,knee,ankle} of legs){
   const advance=smooth((t-(sign>0?.29:.345))/.47);
   const length=h+.072-.083;
   knee.position.set(.09*sign,.072,-edge*.001-.103);
   thigh.scale.y=(edge*.001+.085)/.333;
   ankle.position.set(0,-length,0);
   knee.rotation.x=-.058+(sign>0?.375:.215)*advance;
   ankle.rotation.x=-knee.rotation.x+.085*advance;
   ankle.rotation.y=-.044*sign;
  }
  const heel=legs[1].ankle;
  heel.localToWorld(offset.set(0,-.05,-.184));root.worldToLocal(offset);
  const start=(near-c.at[1])*.001,end=offset.z;
  marker.visible=t>.145&&end>start+.025;
  marker.position.set(.195,-h+.005,(start+end)/2);marker.rotation.y=Math.PI/2;
  along.scale.x=end-start;ticks[0].position.x=-(end-start)/2;ticks[1].position.x=(end-start)/2;
 }
 return {root,pose};
}
function walkBoundsOK(guide,size){
 const [w,d,h]=guide.dims||[];
 return !!size&&Math.max(Math.abs(size.x-w),Math.abs(size.y-h),Math.abs(size.z-d))<=.002;
}
function walkingGuide(){
 const root=new T.Group(),{root:figure,body,legs,arms,head}=seatedGuide(true);
 root.add(figure);
 const up=new T.Vector3(0,1,0),down=up.clone().negate();
 const paint=new T.MeshBasicMaterial({color:0x006a59}),future=new T.MeshBasicMaterial({color:0x51857f});
 const dash=new T.BoxGeometry(.032,.003,.084);
 const marks=Array.from({length:40},()=>{
  const mark=new T.Mesh(dash,future);root.add(mark);return mark;
 });
 // Parameterise the bend by surface distance, not polar angle per frame.
 // Thus a larger object never makes the walker accelerate around a corner.
 function path(g,u,side=0){
  const {radius:r,dims:[w,d],approach:b}=g;
  const a=Math.max(0,Math.min(Math.PI/2,(u-b)/r));
  const x=-w/2-(r+side)*Math.cos(a)+Math.max(0,u-b-r*Math.PI/2);
  const z=d/2+(r+side)*Math.sin(a)+Math.min(0,u-b);
  return {x,z,yaw:a-Math.PI};
 }
 const boneA=.45,boneB=.431;
 for(const {thigh,ankle} of legs){
  thigh.scale.y=boneA/.333;
  ankle.position.set(0,-boneB,0);
 }
 function pose(s,t){
  const g=s.guide,{distance,steps}=g;
  const [x,z]=s.cast[0].at;
  root.position.set(x*.001,0,z*.001);
  const n=Math.max(0,Math.min(1,(t-.035)/.92))*(steps+1);
  const j=Math.min(steps,Math.floor(n)),u=n-j,stride=distance/steps;
  const station=stride*(j===0?u*u/2:j===steps?steps-.5*(1-u)**2:j-.5+u);
  const now=path(g,station),c=Math.cos(now.yaw),sn=Math.sin(now.yaw);
  figure.rotation.y=now.yaw;figure.position.set(now.x,0,now.z);
  const count=Math.min(marks.length,Math.ceil(distance/.139));
  for(const [i,m] of marks.entries()){
   m.visible=i<count;if(!m.visible)continue;
   const at=distance*(i+.5)/count,point=path(g,at);
   m.position.set(point.x,.002,point.z);m.rotation.y=point.yaw;m.material=at<=station?paint:future;
  }
  const sway=Math.min(1,n,steps+1-n);
  const swing=Math.cos(n*Math.PI)*sway;
  body.rotation.y=.08*swing;body.rotation.z=.015*Math.sin(n*Math.PI)*sway;
  head.rotation.x=-.078;
  head.rotation.y=.64*(path(g,station+.27).yaw-now.yaw)-body.rotation.y*.7;
  for(const {sign,arm} of arms)arm.rotation.x=-.325*sign*swing;
  let height=.913-.012*Math.cos(2*Math.PI*n);
  // One planted sole. Only the swinging foot changes its station. Short
  // entry/exit steps bring the feet together without sliding on the floor.
  for(const [i,leg] of legs.entries()){
   const moving=i===j%2,from=Math.max(0,j-1),to=Math.min(steps,j+1);
   const where=moving?from+(to-from)*smooth(u):j;
   const p=path(g,where*stride,leg.sign*.09);
   const dx=p.x-now.x,dz=p.z-now.z;
   const target=leg.target||=new T.Vector3();
   target.set(dx*c-dz*sn,.082+(moving?.073*Math.sin(u*Math.PI)**2:0),dx*sn+dz*c);
   leg.angle=p.yaw-now.yaw;
   const horizontal=(target.x-leg.sign*.09)**2+target.z**2;
   height=Math.min(height,target.y+Math.sqrt(.875**2-horizontal));
  }
  body.position.y=height-.075;
  for(const {sign,thigh,knee,ankle,target,angle} of legs){
   const hip=thigh.position.set(sign*.09,height,0);
   const axis=target.clone().sub(hip),length=axis.length();
   axis.normalize();
   const first=(boneA**2-boneB**2+length**2)/(2*length);
   const front=new T.Vector3(0,0,-1).addScaledVector(axis,axis.z).normalize();
   knee.position.copy(hip).addScaledVector(axis,first).addScaledVector(front,Math.sqrt(Math.max(0,boneA**2-first**2)));
   thigh.quaternion.setFromUnitVectors(up,knee.position.clone().sub(hip).normalize());
   knee.quaternion.setFromUnitVectors(down,target.clone().sub(knee.position).normalize());
   ankle.quaternion.setFromAxisAngle(up,angle).premultiply(knee.quaternion.clone().invert());
  }
 }
 return {root,figure,feet:legs.map(v=>v.ankle),pose};
}
function inspectionCamera(s,t){
 if(s.guide?.kind==='walking')return s.guide.camera;
 if(s.guide?.kind!=='seated')return s.camera;
 const {seat,near,level}=s.guide;
 const [x,z]=s.cast.find(v=>v.id===seat).at;
 const mix=smooth(t/.53);
 return {...s.camera,look:[x,Math.round((z+near)/2-36*mix),Math.round(level*1.04)],
  azimuth:59+12*mix,pitch:10-3*mix,span:3060-365*mix};
}

function cameraPose(cam,s,t){
  const p=smooth(t),mark=inspectionCamera(s,t);
  const u=mark.end?smooth((t-(s.action==='doors'?.37:.14))/(s.action==='doors'?.55:.73)):0;
  const [x,y,z]=mark.look.map((v,i)=>(v*(1-u)+(mark.end?.[i]??0)*u)/1000);
  const az=radians(mark.azimuth+(s.move==='slide'?(p-.5)*10:0)),pitch=radians(mark.pitch);
  const distance=mark.span*.001*mark.lens/36*(s.move==='push'?1.05-.105*p:1);
  cam.fov=2*Math.atan(18/mark.lens)*180/Math.PI;
  cam.position.set(x+Math.sin(az)*Math.cos(pitch)*distance,z+Math.sin(pitch)*distance,y+Math.cos(az)*Math.cos(pitch)*distance);
  cam.lookAt(x,z,y);cam.updateProjectionMatrix();
}
// Preflight just the camera over the static mesh. If a contour is
// clipped even momentarily, keep the whole shot free of that line.
async function guideSequence(g,cam,s,signal){
 if(!g)return [];
 const lens=cam.clone(),frames=[];
 let headroom=1,continuous=true,then=performance.now();
 for(let i=0;i<s.frames;i++){
  if(signal?.aborted)throw Error('已停止合成。');
  if(!i||s.move!=='hold'||s.camera.end){
   cameraPose(lens,s,i/Math.max(1,s.frames-1));
   lens.updateMatrixWorld(true);
   const v=guideAt(g,lens);
   headroom=Math.min(headroom,v.headroom);
   if(!v.line.length){continuous=false;g={bounds:g.bounds,parts:[]}}
   frames.push(v.line);
  }else frames.push(frames[0]);
  if(performance.now()-then>35){
   await new Promise(resolve=>setTimeout(resolve,0));then=performance.now();
  }
 }
 return frames.map(line=>({headroom,line:continuous?line:[]}));
}
window.sfStage=function(host){
 const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
 const canvas=renderer.domElement;
 canvas.setAttribute('aria-label','按当前分镜加载的三维模型');canvas.setAttribute('role','img');
 renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 renderer.setSize(432,768,false);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 const stage=new T.Scene(),cam=new T.PerspectiveCamera(35,9/16,.003,130);
 stage.background=new T.Color(0xf3ede5);
 const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment(),probe=pmrem.fromScene(room,.04);
 stage.environment=probe.texture;stage.environmentIntensity=.52;room.dispose();pmrem.dispose();
 const light=new T.DirectionalLight(0xfff0df,2.26);
 light.position.set(-3.5,5.2,4.5);light.castShadow=true;
 Object.assign(light.shadow.camera,{left:-4,right:4,bottom:-4,top:4,near:.1,far:18});
 light.shadow.camera.updateProjectionMatrix();light.shadow.mapSize.set(1024,1024);light.shadow.normalBias=.004;light.shadow.bias=-.00022;
 const fill=new T.DirectionalLight(0xe3f0ff,1.08);
 fill.position.set(4,3.1,1.7);
 stage.add(light,fill,new T.HemisphereLight(0xfff6e8,0x806753,.74));
 const floor=box(80,.12,80,0xd1c3b0),back=box(52,12.3,.18,0xe4ded5);
 floor.position.y=-.061;back.position.set(0,6.1,-2.39);
 const panel=box(30,12,.056,0x73818a);panel.visible=false;stage.add(panel);
 const joinery=new T.Group();stage.add(floor,joinery);joinery.add(back);
 for(const x of [-3.08,3.08]){
  const wood=box(.77,10,.18,0x927058);wood.position.set(x,5,-2.21);joinery.add(wood);
  for(let i=0;i<12;i++){
   const strip=box(.045,10,.082,0xa18169);strip.position.set(x-.33+.06*i,5,-2.086);joinery.add(strip);
  }
 }
 const assets=new Map(),pending=new Map(),abort=new AbortController();
 const walk=new T.Group(),spots=[];
 const points=[[-1.55,.986],[-1.085,.812],[-.41,.76],[-.48,1.054],[.207,.838],[.64,.91],[.731,1.096]];
 for(let j=1;j<points.length;j++){
  const [x,z]=points[j-1],[u,v]=points[j],n=Math.max(1,Math.floor(Math.hypot(u-x,v-z)/.128));
  for(let i=0;i<n;i++){
   const t=(i+.5)/n,dash=box(.08,.004,.022,0xfff7e8);
   dash.position.set(x+(u-x)*t,.006,z+(v-z)*t);dash.rotation.y=-Math.atan2(v-z,u-x);walk.add(dash);
  }
 }
 for(const ink of [0x167772,0xd78232]){
  const mark=new T.Group();
  for(const [inside,r,y,c] of [[0,.18,.015,ink],[.152,.168,.024,0xfff7e8],[0,.037,.025,0xfff7e8],[.229,.245,.013,ink]]){
   const o=new T.Mesh(new T.RingGeometry(inside,r,48),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));
   o.rotation.x=-Math.PI/2;o.position.y=y;mark.add(o);
  }
  spots.push(mark);walk.add(mark);
 }
 stage.add(walk);walk.visible=false;
 function trail(s,t){
  const path=s.camera.path;walk.visible=!!path;
  if(!path)return;
  const u=path==='share'&&s.action==='drawer'?4+smooth(t)*1.64:smooth((t-.07)/.80)*(points.length-1);
  const i=Math.min(points.length-2,Math.floor(u)),r=u-i;
  const [x,y]=points[i],[a,b]=points[i+1];
  spots[0].position.set(x+(a-x)*r,0,y+(b-y)*r);
  spots[1].visible=path==='share';spots[1].position.set(1.191,0,.983);
 }
 let figure=null,walker=null,closed=false,lighting;
 // Keep light colour neutral on the subject. The direction, key/fill
 // ratio and backdrop carry the change of mood. Never recolour the GLB.
 function setLight(hint){
  const next=hint||'original';
  if(lighting===next)return;
  lighting=next;
  const [pos,key,soft,env,wall,ground,flat]=
   next==='soft'?[[-4.7,3.6,2.3],1.94,.88,.69,0xe2e4de,0xcabfb1,0xadb6b3]:
   next==='late'?[[4.6,3.45,2.05],2.41,.65,.53,0xecdcc5,0xc7b396,0xaa9281]:
   next==='day'?[[-4.2,5,3.6],2.22,1.23,.59,0xe7e6e3,0xd4cdc0,0x94a4ac]:
   [[-3.5,5.2,4.5],2.26,1.08,.52,0xe4ded5,0xd1c3b0,0x73818a];
  light.position.set(...pos);light.intensity=key;fill.intensity=soft;stage.environmentIntensity=env;
  fill.position.set(pos[0]>0?-4:4,3.1,1.7);
  light.color.setHex(next==='original'?0xfff0df:0xfff9f3);
  back.material.color.setHex(wall);floor.material.color.setHex(ground);panel.material.color.setHex(flat);
 }
 function load(spec){
  if(pending.has(spec.id))return pending.get(spec.id);
  const promise=member(spec,abort.signal).then(data=>{
   if(closed){release(data.root);release(data.base);return}
   assets.set(spec.id,data);stage.add(data.root,data.base);
  }).catch(e=>{pending.delete(spec.id);throw e});
  pending.set(spec.id,promise);return promise;
 }
 const ready=s=>s.cast.every(item=>assets.get(item.id)?.sha===(item.fit||item.sha));
 function draw(s,t){
  if(closed||!ready(s)||renderer.getContext().isContextLost())throw Error('当前镜头无法预演');
  for(const {root,base} of assets.values())root.visible=base.visible=false;
  for(const spec of s.cast){
   const {root,base,joints}=assets.get(spec.id);
   const [x,y,z]=spec.at.map(v=>v/1000),u=phase(spec,s,t);
   root.position.set(x,z,y);root.rotation.y=radians(spec.turn);root.visible=true;
   base.position.set(x,.3675,y);base.visible=!!spec.pedestal;
   if(spec.rig==='doors')joints.forEach(({joint,angle},i)=>joint.rotation.y=angle+(i?1:-1)*radians(110)*u);
   if(spec.rig==='drawer')joints[0].joint.position.z=joints[0].depth+.425*u;
   if(spec.rig==='chair')root.position.z+=.4*u;
   if(spec.rig==='tray')root.position.y+=.187*u;
  }
  joinery.position.z=s.cast.some(c=>c.fit)?1.836:0;
  const backs=s.cast.filter(c=>c.mount==='wall'),single=s.cast.every(c=>c.mount);
  panel.visible=single||!!backs.length;
  if(panel.visible)panel.position.set(0,5.95,Math.min(...(backs.length?backs:s.cast).map(c=>c.at[1]/1000-assets.get(c.id).depth*.5))-(backs.length?.0276:.31));
  trail(s,t);
  setLight(s.studioLight);
  // The existing tall display slats can obscure the study from a high,
  // lateral viewpoint. Keep the plain wall and the same contact shadows.
  for(const part of joinery.children)if(part!==back)part.visible=!s.studioLight&&s.guide?.kind!=='walking';
  if(s.guide?.kind==='walking'){
   if(!walkBoundsOK(s.guide,assets.get(s.cast[0].id).size))throw Error('物件范围与试走示意不符。');
   if(!walker){walker=walkingGuide();stage.add(walker.root)}
   walker.root.visible=true;walker.pose(s,t);
  }else if(walker)walker.root.visible=false;
  if(s.guide?.kind==='seated'){
   if(!figure){figure=seatedGuide();stage.add(figure.root)}
   figure.root.visible=true;figure.pose(s,t);
  }else if(figure)figure.root.visible=false;
  cameraPose(cam,s,t);
  renderer.render(stage,cam);
  canvas.dataset.models=s.cast.map(x=>x.id).join(',');
 }
 function guides(s,signal){
  if(closed||!ready(s))return [];
  draw(s,0);
  if(s.guide?.kind==='walking')return [];
  return guideSequence(guideFor(s,assets.get(s.cast[0].id).root),cam,s,signal);
 }
 function exportSize(enabled){
  if(closed)return;
  renderer.setSize(enabled?540:432,enabled?960:768,false);
 }
 host.replaceChildren(canvas);
 return {ready,draw,guides,exportSize,load:s=>Promise.all(s.cast.map(load)),dispose(){
  closed=true;abort.abort();release(stage);light.shadow.dispose();probe.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();
 }};
};
