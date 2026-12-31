// Run from the private source checkout. No account, live task or network.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture} from './runtime.mjs';
const code=readFileSync('dist/server/index.js','utf8'),start=code.indexOf('\nconst assets=')+14;
const files=JSON.parse(code.slice(start,code.indexOf(';\n',start)));
const unpack=k=>gunzipSync(Buffer.from(files[k][1],'base64')).toString();
const base='/api/sofia/studio/';
const lib=JSON.parse(readFileSync('archive/v4r1/manifest.json','utf8'));
async function library(){
 const {env,json,request}=fixture();
 const mark='sofia/archive/v4r1/'+lib.digest+'.ready';
 await env.BUCKET.put(mark,Buffer.from(JSON.stringify({digest:lib.digest,size:lib.size})));
 const archive=()=>json(base+'archive');
 const empty=await archive();
 assert.equal(empty.rows.length,81);
 assert.equal(new Set(empty.rows.map(r=>r.id)).size,81);
 assert.equal(empty.made.length,0);
 assert.equal(empty.spaces.length,2);
 assert.equal(empty.supplement.rows.length,4);
 assert.equal((await request(base+'archive',null,{anonymous:true})).status,401);
 for(const space of ['default','muyaju'])assert.equal((await request(base+'archive',null,{headers:{'x-workspace-id':space}})).status,403);
 const own=await json(base+'workshop',{confirmed:true,name:'台灯'});
 assert.equal((await archive()).made[0].id,own.id);
 assert.deepEqual((await json(base+'archive',null,{headers:{'oai-authenticated-user-id':'different'}})).made,[]);
 const orig=env.DB.prepare;
 env.DB.prepare=(q)=>{if(q.includes('sf11_models'))throw Error('offline');return orig(q)};
 const unavailable=await archive();
 assert.equal(unavailable.rows.length,81);
 assert.ok(unavailable.madeUnavailable,'an unavailable personal directory is not an empty one');
 console.log('PASS 81 base objects, 4 supplements, 2 spaces, personal catalogue isolation and read failure');
}
async function config(){
 const root=mkdtempSync(join(tmpdir(),'config-check-'));
 try{
  writeFileSync(join(root,'package.json'),'{"type":"module"}');
  for(const f of Object.keys(files))if(/^\/[a-zA-Z0-9/-]+\.js$/.test(f)){
   const p=join(root,f);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,unpack(f));
  }
  const prior={window:globalThis.window,document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame};
  try{
   globalThis.document={addEventListener(){},querySelector(){return null}};
   globalThis.window={addEventListener(){}};
   globalThis.requestAnimationFrame=()=>{};
   const {createWorkforceUI}=await import(pathToFileURL(join(root,'workforce.js')));
   const {createImagesUI}=await import(pathToFileURL(join(root,'images.js')));
   const {json}=fixture(),{health,items}=await json('/api/site/overview');
   const state={agentBrowserStatus:health.agentBrowserStatus,workforce:items[3],images:items[8],flows:items[9],connectors:items[10],configTab:'skills'};
   let space='sofia';
   const esc=v=>String(v??'');
   const ui=createWorkforceUI({currentWorkspace:()=>space,state,esc,badge:esc,imagesUI:createImagesUI({state,esc}),
    api:async()=>({}),render(){},navigate(){},async refresh(){},toast(){},connectorsUI:{page:()=>'connectors-page'}});
   for(const tab of ['skills','models','connectors','assets']){
    state.configTab=tab;
    const html=ui.capabilityPage();
    assert.equal(html.match(/data-cap-tab="assets"/g)?.length,1,'configuration must contain a single asset tab');
    assert.equal(html.includes('data-sf-library'),tab==='assets');
    assert.ok(html.includes('data-cap-tab="'+tab+'" aria-pressed="true"'));
   }
   for(space of ['default','muyaju','sofia']){
    if(space==='sofia')state.agentBrowserStatus=null;
    for(const tab of ['skills','assets']){
     state.configTab=tab;
     assert.doesNotMatch(ui.capabilityPage(),/data-cap-tab="assets"|data-sf-library/);
    }
   }
   assert.doesNotMatch(unpack('/sofia-film'),/id="assets"|view=assets/);
   assert.doesNotMatch(unpack('/sofia-video/library.js'),/view=assets|ai-config\/assets/);
   assert.doesNotMatch(unpack('/studio.js')+unpack('/studio-panels.js'),/查看三维资产库|查看全部 81 件重建资产|查看个人目录/);
   console.log('PASS asset management belongs only to the enabled capability page');
  }finally{Object.assign(globalThis,prior)}
 }finally{rmSync(root,{recursive:true,force:true})}
}
await config();
await library();

// Exercise the production presenter through the same load/draw protocol
// that the voiced MP4 exporter uses, with a controlled graphics adapter.
async function presentation(){
 const {sfStudyStage}=await import('../studio/study-stage.js');
 const item={id:'reference',index:1,name:'观察对象',take:{frames:42}};
 const one={index:1,frames:144,start:0,terms:['观察对象','参照物'],points:[[-1,0],[1,0]],phase:'位置检查'};
 const two={...one,index:2,start:144};
 const study={version:1,type:'study',layout:{kind:'positions'},fps:24,frames:288,shots:[one,two]};
 const source=JSON.stringify(study);
 let ctx,draws=0,painted=0,disposed=0,file,requests=0,labels=[],hold,paused;
 const noop=()=>{},events=[],host={appendChild:noop};
 const old={window:globalThis.window,document:globalThis.document};
 try{
  ctx=new Proxy({fillText:s=>labels.push(s),drawImage(v){assert.equal(v,file);painted++}},
   {get:(o,k)=>o[k]??noop});
  file={width:540,height:960,dataset:{}};
  globalThis.document={createElement:name=>name==='canvas'?{getContext:()=>ctx,remove:noop}:{querySelector:()=>file}};
  for(const flavor of ['ready','mismatch','absent','cancel']){
   globalThis.window={sfStage(){
    return {async load(take){requests++;assert.equal(take,item.take);
     if(flavor==='absent')throw Error('object offline');
     if(flavor==='cancel'){hold();await paused}},
     ready:()=>true,draw(){draws++;file.dataset.models=flavor==='mismatch'?'other':item.id},
     exportSize:noop,dispose(){disposed++}};
   }};
   events.length=labels.length=draws=painted=requests=0;
   const stage=sfStudyStage(host,study,{items:[item]},(i,state)=>{
    assert.equal(i,1);if(events.at(-1)!==state)events.push(state);
   });
   assert(stage.ready(two));assert(!stage.ready(one));
   await stage.load(two);assert.equal(requests,0);
   if(flavor==='cancel'){
    let end;paused=new Promise(resolve=>{end=resolve});
    const started=new Promise(resolve=>{hold=resolve});
    const work=stage.load(one);await started;
    stage.dispose();await work;end();await Promise.resolve();
    assert.deepEqual(events,['loading']);continue;
   }
   await Promise.all([stage.load(one),stage.load(one)]);
   assert.equal(requests,1);assert(stage.ready(one));
   for(const exporting of [false,true]){
    stage.exportSize(exporting);
    for(const s of study.shots){
     await stage.load(s);
     for(let i=0;i<s.frames;i++)stage.draw(s,i/(s.frames-1));
    }
   }
   assert.equal(requests,1);
   if(flavor==='ready'){
    assert.deepEqual(events,['loading','ready','drawn']);
    assert.equal(painted,2*item.take.frames);assert.equal(draws,painted);assert(labels.includes('三维外观参考'));
   }else{
    assert.equal(events.at(-1),'fallback');assert.equal(painted,0);assert(!labels.includes('三维外观参考'));
   }
   assert(labels.includes('方位示意'));stage.dispose();
  }
  assert.equal(disposed,4);assert.equal(JSON.stringify(study),source);
  console.log('PASS same presentation and export canvas, ID mismatch, no file, teardown during load, no mutation');
 }finally{Object.assign(globalThis,old)}
}
await presentation();
