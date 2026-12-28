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
 return {root,base,joints,sha,depth:size.z};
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
 let closed=false;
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
  const p=smooth(t),mark=s.camera;
  joinery.position.z=s.cast.some(c=>c.fit)?1.836:0;
  const backs=s.cast.filter(c=>c.mount==='wall'),single=s.cast.every(c=>c.mount);
  panel.visible=single||!!backs.length;
  if(panel.visible)panel.position.set(0,5.95,Math.min(...(backs.length?backs:s.cast).map(c=>c.at[1]/1000-assets.get(c.id).depth*.5))-(backs.length?.0276:.31));
  trail(s,t);
  const u=mark.end?smooth((t-(s.action==='doors'?.37:.14))/(s.action==='doors'?.55:.73)):0;
  const [x,y,z]=mark.look.map((v,i)=>(v*(1-u)+(mark.end?.[i]??0)*u)/1000);
  const az=radians(mark.azimuth+(s.move==='slide'?(p-.5)*10:0)),pitch=radians(mark.pitch);
  const distance=mark.span*.001*mark.lens/36*(s.move==='push'?1.05-.105*p:1);
  cam.fov=2*Math.atan(18/mark.lens)*180/Math.PI;
  cam.position.set(x+Math.sin(az)*Math.cos(pitch)*distance,z+Math.sin(pitch)*distance,y+Math.cos(az)*Math.cos(pitch)*distance);
  cam.lookAt(x,z,y);cam.updateProjectionMatrix();
  renderer.render(stage,cam);
  canvas.dataset.models=s.cast.map(x=>x.id).join(',');
 }
 host.replaceChildren(canvas);
 return {ready,draw,load:s=>Promise.all(s.cast.map(load)),dispose(){
  closed=true;abort.abort();release(stage);light.shadow.dispose();probe.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();
 }};
};
