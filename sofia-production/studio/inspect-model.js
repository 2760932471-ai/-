// Offline-capable model inspection. No telemetry, remote assets, loaders or URLs.
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
window.sfDisplayGLB=async function(host,buffer,ortho=false){
 const manager=new THREE.LoadingManager();
 manager.setURLModifier(()=>{throw new Error('此查看器只接受自包含 GLB')});
 const {scene:object}=await new GLTFLoader(manager).parseAsync(buffer,'');
 if(!host.isConnected)return;
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;
 const canvas=renderer.domElement;
 canvas.tabIndex=0;canvas.setAttribute('aria-label','三维视图。拖动旋转，滚轮缩放。可用方向键和加减号。');
 host.replaceChildren(canvas);
 const scene=new THREE.Scene(),environment=new RoomEnvironment(),probe=new THREE.PMREMGenerator(renderer);
 const ibl=probe.fromScene(environment,.04);
 scene.environment=ibl.texture;scene.environmentIntensity=.56;environment.dispose();probe.dispose();
 const key=new THREE.DirectionalLight(0xffefd9,1.8);key.position.set(3,6,4);
 const fill=new THREE.DirectionalLight(0xd8e5ff,.97);fill.position.set(-2,4,-4);
 scene.add(key,fill,new THREE.HemisphereLight(0xfff6e8,0x8f7972,1.07));
 const box=new THREE.Box3().setFromObject(object),center=box.getCenter(new THREE.Vector3());
 const size=box.getSize(new THREE.Vector3()),scale=2/Math.max(size.x,size.y,size.z);
 object.position.sub(center).multiplyScalar(scale);object.scale.multiplyScalar(scale);
 const wrap=new THREE.Group();wrap.add(object);scene.add(wrap);
 const plane=new THREE.Group();scene.add(plane);
 const texture=document.createElement('canvas');texture.width=texture.height=256;
 const g=texture.getContext('2d'),grad=g.createRadialGradient(128,128,0,128,128,128);
 grad.addColorStop(0,'rgba(44,30,18,.23)');grad.addColorStop(.55,'rgba(47,40,23,.13)');grad.addColorStop(1,'rgba(47,40,23,0)');
 g.fillStyle=grad;g.fillRect(0,0,256,256);
 const baseTexture=new THREE.CanvasTexture(texture);
 const shadow=new THREE.Mesh(new THREE.PlaneGeometry(Math.max(size.x*scale,1.04)*1.65,Math.max(size.z*scale,.64)*1.83),
  new THREE.MeshBasicMaterial({map:baseTexture,transparent:true,depthWrite:false}));
 shadow.position.y=-size.y*scale*.5-.007;shadow.rotation.x=-Math.PI*.5;plane.add(shadow);
 let controls,cam,stopped=false;
 const draw=()=>{if(!stopped)renderer.render(scene,cam)};
 function resize(){
  const {width:w,height:h}=host.getBoundingClientRect();
  if(!w||!h||stopped)return;
  const aspect=w/h,span=1.58/Math.min(1,aspect);
  if(ortho){cam.top=span;cam.bottom=-span;cam.left=-span*aspect;cam.right=span*aspect}
  else{cam.aspect=aspect;cam.fov=2*Math.atan(Math.tan(.31)/Math.min(1,aspect))*180/Math.PI}
  renderer.setSize(w,h,false);cam.updateProjectionMatrix();draw();
 }
 function reset(mode=ortho){
  ortho=mode;controls?.dispose();
  cam=ortho?new THREE.OrthographicCamera(-1.7,1.7,1.7,-1.7,.01,100):new THREE.PerspectiveCamera(36,1,.01,100);
  cam.position.set(.42,size.y<.55*Math.max(size.x,size.z)?.61:.29,1).normalize().multiplyScalar(4.91);
  controls=new OrbitControls(cam,canvas);controls.enableDamping=false;controls.enablePan=false;
  controls.minDistance=1.55;controls.maxDistance=13;controls.minZoom=.48;controls.maxZoom=4;
  controls.addEventListener('change',draw);controls.update();resize()
 }
 function zoom(direction){
  if(ortho)cam.zoom=THREE.MathUtils.clamp(cam.zoom*direction,.48,4);
  else cam.position.setLength(THREE.MathUtils.clamp(cam.position.length()/direction,1.55,13));
  cam.updateProjectionMatrix();controls.update();draw()
 }
 function rotate(value){cam.position.applyAxisAngle(new THREE.Vector3(0,1,0),value);controls.update();draw()}
 canvas.onkeydown=e=>{
  const f={ArrowLeft:()=>rotate(.22),ArrowRight:()=>rotate(-.22),'+':()=>zoom(1.16),'-':()=>zoom(.86),Home:()=>reset()}[e.key];
  if(typeof f==='function'){e.preventDefault();f()}
 };
 reset();const observer=new ResizeObserver(resize);observer.observe(host);
 return {reset:()=>reset(),swap:()=>{reset(!ortho);return ortho},rotate,zoom,
 group(code,visible){object.traverse(n=>{if(n.userData.catalog_reference===code)n.visible=visible});draw()},dispose(){
  stopped=true;observer.disconnect();controls.dispose();baseTexture.dispose();ibl.dispose();
  scene.traverse(n=>{if(n.isMesh){n.geometry.dispose();for(const m of [n.material].flat())m.dispose()}});
  renderer.dispose();renderer.forceContextLoss();canvas.remove();
 }};
};
