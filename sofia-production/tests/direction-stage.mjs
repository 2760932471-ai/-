// Independent geometry checks on the same generated poses as the player.
// Use pinned Three.js and the sealed library in an isolated checkout.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import * as cast from '../studio/shot-library.js';
const modules=resolve(process.argv[2]||'node_modules');
const lib=JSON.parse(readFileSync('archive/v4r1/manifest.json','utf8'));
const stock=cast.sfIndex(lib.rows);
const outline=row=>({index:1,frames:144,motion:'still',pose:'show',view:'wide',move:'hold',action:'show',
 visual:'展示物件与前方的地面。',caption:'按轮廓摆好，自己试走一趟。',
 camera:{azimuth:12,pitch:17,lens:44,span:6400,look:[0,0,500]},
 cast:[{id:row.id,sha:row.sha,rig:'still',from:0,to:0,at:[0,0,0],turn:0,pedestal:0}]});
const trial={...stock[0],fit:{label:'可拆把手、旋钮与双面盖',sha:'1'.repeat(64)}};
assert.deepEqual(cast.sfNamedParts('请看旋钮与双面盖。',trial),['旋钮','双面盖']);
for(const mention of ['不看可拆把手。','不要增加旋钮。','要是没有双面盖会怎样？','不带旋钮的款式。','旋钮以外的部分。','双面盖不在这儿。','只拍整体。']){
 assert.deepEqual(cast.sfNamedParts(mention,trial),[],mention);
}
assert.deepEqual(cast.sfNamedParts('看旋钮。',stock[0]),[]);
for(const text of ['靠近旋钮，不要拍双面盖。','禁止展示可拆把手。','请别加旋钮','旋钮以外的配件','不要带任何配件']){
 assert.equal(cast.sfFittingAllowed(trial,text),false,text);
}
assert.ok(cast.sfFittingAllowed(trial,'无论怎样，先看旋钮。','保留这个把手。'));
assert.ok(!cast.sfFittingAllowed(trial,'请拍旋钮。','请不要双面盖。'));
assert.ok(!cast.sfFittingAllowed(stock[0],'讲讲旋钮。'));
const eligible=stock.filter(r=>cast.sfWalkingStudy(outline(r),r,''));
assert.ok(eligible.length>=6);
const sample=eligible[0],base=outline(sample);
for(const goal of ['空镜，不要人物','必须实拍','不要试走','保持同一机位','要求真人出场','不能加人物','无人物','只拍静物','不要改变机位','演示实际尺寸','只要产品本身']){
 assert.equal(cast.sfWalkingStudy(base,sample,goal),null,goal);
}
for(const conditions of [{frames:25},{cast:[...base.cast,...base.cast]},{cast:[{...base.cast[0],turn:45}]},
 {cast:[{...base.cast[0],sha:'x'}]},{cast:[{...base.cast[0],at:[0,0,46]}]},{camera:{path:'route'}},
 {visual:'从正上方俯视拍摄。'},{guide:{kind:'seated'}},{pose:'open'},{view:'detail'},{motion:'drawer'},
 {caption:'在家肯定能走过去，试走一下吧。'},{caption:'不用试走，看看就知道。'},
 {caption:'这条过道被挡住了。'},{caption:'拎着重物试走一趟。'},{caption:'看看它的形状。'}]){
 assert.equal(cast.sfWalkingStudy({...base,...conditions},sample,''),null,JSON.stringify(conditions));
}
for(const change of [{support:'墙面'},{support:'台面'},{dims:[NaN,.6,.68]},{dims:[.2,.03,.05]}]){
 assert.equal(cast.sfWalkingStudy(base,{...sample,...change},''),null);
}
assert.equal(cast.sfStudioLight('experience','保持原来的光线'),null);
assert.equal(cast.sfStudioLight('story','只拍颜色，不调色'),null);
assert.notEqual(cast.sfStudioLight('experience',''),cast.sfStudioLight('learn',''));
assert.equal(cast.sfStudioLight('other',''),null);
console.log('PASS · placement constraints, eligible physical envelopes',eligible.length);
const dir=mkdtempSync(join(tmpdir(),'stage-direction-'));
const prior=globalThis.window,priorFetch=globalThis.fetch;
try{
 globalThis.window={};
 const esbuild=createRequire(import.meta.url)(resolve(modules,'esbuild'));
 const entry=readFileSync('studio/shot-preview.js','utf8')+'\nexport {T,walkingGuide,cameraPose,walkBoundsOK,member,release};';
 const outfile=join(dir,'stage.mjs');
 writeFileSync(outfile,esbuild.buildSync({stdin:{contents:entry,resolveDir:resolve('studio')},
  nodePaths:[modules],bundle:true,platform:'node',format:'esm',write:false,target:'es2022'}).outputFiles[0].text);
 const {T,cameraPose,walkingGuide,walkBoundsOK,member,release}=await import(pathToFileURL(outfile));
 // The same content-addressed member loader as the player. No network,
 // live accounts or tenant files involved.
 const media=Buffer.concat(Array.from({length:lib.blocks.length},(_,i)=>
  readFileSync('archive/v4r1/'+String(i).padStart(2,'0')+'.bin')));
 globalThis.fetch=async url=>{
  assert.ok(url.startsWith('/api/sofia/studio/media/v4r1/glb/'));
  const {offset,bytes}=lib.media['glb/'+url.split('/').at(-1)];
  return new Response(media.subarray(offset,offset+bytes));
 };
 for(const row of eligible){
  const shot=outline(row),data=await member(shot.cast[0],new AbortController().signal);
  assert.ok(walkBoundsOK(cast.sfWalkingStudy(shot,row),data.size),row.id+' '+data.size.toArray());
  release(data.root);release(data.base);
 }
 console.log('PASS · measured',eligible.length,'authenticated GLB envelopes');
 const cam=new T.PerspectiveCamera(35,9/16,.003,130);
 const walker=walkingGuide();
 const tests=new Set();
 for(const k of [0,1,2]){
  const rows=[...eligible].sort((a,b)=>a.dims[k]-b.dims[k]);
  tests.add(rows[0]);tests.add(rows.at(-1));
 }
 let samples=0,grounded=0,contact=0,adjacent=0;
 for(const row of eligible)for(const move of ['hold','slide','push']){
  const shot={...outline(row),move};
  const full=tests.has(row)&&move==='hold';
  const {dims:[w,d,h]}=row;
  const guide=shot.guide=cast.sfWalkingStudy(shot,row,'');
  assert.ok(walkBoundsOK(guide,new T.Vector3(w,h,d)));
  assert.ok(!walkBoundsOK(guide,new T.Vector3(w+.1,h,d)));
  assert.ok(guide.camera.span<10800,'too distant '+row.id+' '+guide.camera.span);
  let priorFeet=null;
  for(let i=0;i<shot.frames;i++){
   if(!full&&i%6&&i!==shot.frames-1)continue;
   const t=i/(shot.frames-1);
   cameraPose(cam,shot,t);cam.updateMatrixWorld();
   walker.pose(shot,t);walker.root.updateMatrixWorld(true);
   const feet=walker.feet.map(part=>part.getWorldPosition(new T.Vector3()));
   if(full&&priorFeet){
    adjacent++;
    const distance=Math.min(...feet.map((f,j)=>f.distanceTo(priorFeet[j])));
    if(distance<.0005)contact++;
    assert.ok(distance<.025,'no planted foot, '+distance);
   }
   priorFeet=feet;
   if(feet.some(f=>Math.abs(f.y-.082)<.002))grounded++;
   const box=new T.Box3().setFromObject(walker.figure);
   assert.ok(box.min.y>=-.003&&box.max.y<=1.91,'height '+box.min.y+' / '+box.max.y);
   const geometry=new T.Box3(new T.Vector3(-w/2,0,-d/2),new T.Vector3(w/2,h,d/2));
   assert.ok(!box.intersectsBox(geometry),'intersects at '+i+' '+row.id);
   for(const volume of [box,geometry]){
    for(const x of [volume.min.x,volume.max.x])for(const y of [volume.min.y,volume.max.y])for(const z of [volume.min.z,volume.max.z]){
     const point=new T.Vector3(x,y,z).project(cam);
     assert.ok(Math.abs(point.x)<1&&point.y>-.535&&point.y<.81&&point.z<1,'crop '+row.id+' '+i+' '+point.toArray().join('/'));
    }
   }
   samples++;
  }
 }
 assert.equal(grounded,samples);
 assert.ok(contact>.93*adjacent,'planted '+contact+'/'+adjacent);
 console.log('PASS ·',eligible.length,'envelopes in three moves,',samples,'actual poses and projections,',contact+'/'+adjacent,'planted transitions over',tests.size,'extreme sizes');
}finally{
 globalThis.fetch=priorFetch;
 if(prior===undefined)delete globalThis.window;else globalThis.window=prior;
 rmSync(dir,{recursive:true,force:true});
}
