// Run the built application against an isolated Worker. All paid submissions are intercepted.
import {fixture} from './runtime.mjs';
import {createRequire} from 'node:module';
import {gunzipSync} from 'node:zlib';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const {JSDOM}=createRequire(import.meta.url)('jsdom');
const src=readFileSync('dist/server/index.js','utf8'),i=src.indexOf('\nconst assets=')+14;
const files=JSON.parse(src.slice(i,src.indexOf(';\n',i)));
const text=name=>gunzipSync(Buffer.from(files['/'+name][1],'base64')).toString();
const css=text('studio.css'),app=text('studio.js');
const checks={
 'single delivery choice':app.includes('name="sf-delivery"'),
 'voice controls share a row size':css.includes('--sf-control-height'),
 'catalogue uses product groups':text('studio-gallery.js').includes('sg-category')
};
for(const [key,ok] of Object.entries(checks))console.log(ok?'OK':'MISSING',key);
if(!process.env.SF_CHECK_PART)assert.ok(Object.values(checks).every(Boolean),'P24 baseline');
const temp=mkdtempSync(tmpdir()+'/presentation-');
const dom=new JSDOM(text('sofia-film'),{url:'https://test.invalid/sofia-film?source=demo-11',pretendToBeVisual:true});
const win=globalThis.window=dom.window,d=globalThis.document=win.document;
for(const k of ['location','history','sessionStorage','localStorage','HTMLElement','HTMLInputElement','Event','AbortController'])globalThis[k]=win[k];
win.HTMLElement.prototype.scrollIntoView=function(){};
const style=d.createElement('style');style.textContent=css;d.head.append(style);
const get=k=>d.getElementById(k);
const {request}=fixture(),calls=[];
globalThis.fetch=async(path,opt)=>{
 const p=path.slice('/api/sofia/studio/'.length);
 calls.push(p);
 assert.ok(['options','plan'].includes(p),'unplanned fetch '+p);
 return request(path,opt.body&&JSON.parse(opt.body));
};
try{
 writeFileSync(temp+'/package.json','{"type":"module"}');
 for(const name of Object.keys(files).filter(p=>/^\/[a-zA-Z0-9.-]+\.js$/.test(p))){
  let code=text(name.slice(1));
  if(name==='/studio.js')code=code.replace('init().catch','await init().catch')
   .replace("location.assign('/sofia-film?job='+encodeURIComponent(j.id))","arrivals.push(j.id)")+`
  export const arrivals=[];
  export function resetSubmission(){busy=false;sfDelegate=false;sfConsultOnce=false;sfConsultRounds=1;arrivals.length=0}
  const realPost=post;
  export const posted=[];
  export function useSubmission(){post=realPost}
  export function mountForm(withModel=true){
   data.models=withModel?[{id:'A',name:'第一模型',revision:1},{id:'B',name:'第二模型',revision:2}]:[];
   model=data.models[0];data.employee={name:'短视频脚本数字员工',revision:1};
   conversation={id:'fake',intake:true,answers:['platform','audience','duration'].map((field,i)=>({field,value:['抖音','小户型住户','40 秒'][i]}))};
   Object.assign(choice,answers());
   checked=sfPlan(source,choice);
   post=(path,body)=>posted.push({path,body});
   author();
  }
  export function scopeTest(selection){
   checked.selection=selection;
   checked.guidance={version:1,preferred:'remodel',reason:'用同一个动作复核。'};
   author();
  }
  export {sfCorrectionLink,sfDirectionPanel,sfBindIdea,sfRememberSound,sfStartSound,sfRelayPanel,sfBindTask};
  `;
  writeFileSync(temp+name,code);
 }
 if(process.env.SF_CHECK_PART!=='voice'){
  const mod=await import(temp+'/studio.js');
  assert.equal(get('alert').textContent,'');
  // Use the actual compiled markup and seek handler. No WebGL or network.
  {
   const {sfPrevis,sfMount}=await import(temp+'/studio-panels.js');
   const direct=mod.sfDirectionPanel;
   const lines=['先看位置。','位置在哪里？看<b>上沿</b>。','回到原处。'];
   const brief={version:1,mode:'learn',opening:{line:1,words:'位置'},
    turn:{line:2,words:'位置'},ending:{line:3,words:'原处'}};
   const make=(captions,turn)=>({revision:1,script:{lines},plan:{canFilm:true},state:'draft',
    editorial:{brief,screen:{links:[{line:2,observed:'<img>边界'}]},staging:{revision:1,turn,adjusted:[2]}},
    board:{version:4,fps:24,frames:captions.length*48,shots:captions.map((caption,i)=>({
      caption,index:i+1,frames:48,start:i*48,assets:['A'],cast:[{id:'A'}],visual:'边界和方向'
    }))}});
   const task=make(lines,2),root=get('screen');
   const jump=(j)=>direct(j,true).includes('data-previs=');
   assert.equal(direct({...task,editorial:undefined},true),'');
   assert.ok(!direct({...task,textOnly:true,board:null}).includes('关键画面'));
   assert.ok(!jump({...task,revision:2}));
   assert.ok(!jump({...task,plan:{canFilm:false}}));
   assert.ok(!direct(task).includes('data-previs='));
   assert.ok(!jump(make(lines,1)),'same word in a different line');
   assert.ok(!jump(make([lines[0]+'位',lines[1].slice(1),lines[2]],1)),'split reference');
   assert.ok(!jump(make([lines[0],lines[1]+'修改',lines[2]],2)),'unverified text');
   assert.ok(!jump(make(['先看位置。','位置。',lines[2]],2)));
   const denied=make(lines,2);denied.board.shots[1].gap='缺失';
   assert.ok(!jump(denied),'unavailable shot');
   assert.ok(jump(make([lines[0]+lines[1],lines[2]],1)),'merged source lines');
   assert.ok(jump(make(['先看','位置。',lines[1],lines[2]],3)),'split before the reference');
   assert.ok(jump(task));
   root.innerHTML=sfPrevis(task,[{id:'A',name:'单椅'}])+direct(task,true);
   const panel=root.querySelector('.sf-direction');
   assert.equal(panel.querySelector('img'),null);
   assert.ok(panel.textContent.includes('<img>边界'));
   const detail=make(lines,2);
   detail.board.shots[1].partFocus=['<b>线条</b>'];
   const box=d.createElement('div');box.innerHTML=direct(detail,true);
   assert.ok(!box.querySelector('b')&&box.textContent.includes('<b>线条</b>'));
   const original=globalThis.cancelAnimationFrame,pause=win.HTMLMediaElement.prototype.pause;
   win.HTMLMediaElement.prototype.pause=()=>{}; // jsdom has no audio decoder
   globalThis.cancelAnimationFrame=()=>{};
   try{
    const release=sfMount(task.board,root,null,[{id:'A',name:'单椅'}]);
    try{
     panel.querySelector('button[data-previs]').click();
     assert.equal(get('sf-seek').value,'48');
     assert.equal(get('sf-subtitle').textContent,lines[1]);
     assert.ok(!get('sf-subtitle').querySelector('b'));
    }finally{release()}
   }finally{globalThis.cancelAnimationFrame=original;win.HTMLMediaElement.prototype.pause=pause}
   console.log('PASS exact cue, split, repeated and merged text, stale revision, escaping and seek');
  }
  mod.mountForm();
  const inputs=()=>[...d.querySelectorAll('input[name=sf-delivery]')];
  assert.equal(inputs().length,3);assert(inputs().every(x=>x.type==='radio'));
  const choose=id=>{get(id).focus();get(id).click();assert.deepEqual(inputs().filter(x=>x.checked).map(x=>x.id),[id]);assert.equal(d.activeElement.id,id)};
  const submit=(only,delegate,limit)=>{
   assert.equal(get('submit').disabled,false);
   const n=mod.posted.length;get('submit').click();assert.equal(mod.posted.length,n+1);
   const {path,body}=mod.posted.at(-1);
   assert.equal(path,'jobs');
   assert.deepEqual([body.scriptOnly,body.delegate,body.redraft,body.budget,body.render,body.consultOnce,body.model],
     [only,delegate,delegate,limit,false,limit>2?true:undefined,'B']);
   assert.equal(body.consultRounds,limit>3?limit-2:undefined);
   assert.match(get('sf-cost').textContent,new RegExp(limit+' 次'));
  };
  assert(get('sf-review').checked);assert(!get('sf-consult-once'));
  // A match is visible before a paid submission. No alert can enable
  // the button when a product still needs disambiguation.
  mod.scopeTest({asked:'NINL',match:'near',products:[],series:'NINI',count:2});
  const bill=get('submit');
  const prompt=get('sf-match');
  assert.equal(prompt.closest('.sf-order'),d.querySelector('.sf-order'));
  assert.match(prompt.textContent,/NINL.*NINI/);
  assert.match(prompt.textContent,/家居改造六步.*v1/);
  assert.equal(bill.disabled,false);
  const sent=mod.posted.length;
  get('sf-match').querySelector('[data-dive="series"]').click();
  assert.equal(mod.posted.length,sent);
  mod.scopeTest({asked:'<img src=x>',problem:'ambiguous',products:[],match:'review'});
  assert.equal(get('submit').disabled,true);
  assert.ok(!get('sf-match').querySelector('img'));
  assert.match(get('sf-match').textContent,/完整产品名|系列/);
  const failed={briefId:'12&part=1',correction:{available:true}};
  const tempDoc=d.createElement('div');
  tempDoc.innerHTML=mod.sfCorrectionLink(failed);
  const link=tempDoc.querySelector('a');
  assert.equal(link.getAttribute('href'),'/sofia-film?brief=12%26part%3D1');
  assert.equal(mod.sfCorrectionLink({...failed,correction:{available:false}}),'');
  assert.equal(mod.sfCorrectionLink({...failed,briefId:null}),'');
  assert.equal(mod.sfCorrectionLink({}),'');
  assert.equal(mod.posted.length,sent);
  console.log('PASS catalogue and writing hints on the active confirmation control, safe old brief URL, no unrequested submission');
  mod.mountForm();
  const form=()=>d.querySelector('.sf-order');
  assert.equal(form().querySelector('legend').textContent,'制作方式');
  assert.equal(form().querySelector('fieldset').querySelectorAll('label').length,3);
  assert.equal(win.getComputedStyle(form().querySelector('.sf-order-options')).display,'grid');
  assert.equal(win.getComputedStyle(get('model')).marginTop,'0px');
  assert.equal(get('submit').textContent,'生成脚本草稿');
  assert.equal(get('sf-scope-details').open,false);
  assert.doesNotMatch(form().textContent,/81 件|云 GPU|按任务配对|已测试的对话模型/);
  get('sf-scope-details').open=true;
  get('model').value='B';get('model').dispatchEvent(new Event('change'));
  get('answer-text').value='保留正在输入的备注。';
  submit(false,false,1);
  choose('sf-delegate');assert(get('sf-local-sound').checked);assert(!get('sf-consult-once').checked);
  submit(false,true,2);
  assert.match(get('sf-consult-once').labels[0].textContent,/分镜未通过时自动排错.*可能计费/);
  assert.match(get('sf-fix-info').textContent,/仍有问题才调用模型。只改画面，保留口播/);
  assert.equal(get('submit').textContent,'开始自动制作');
  assert.equal(get('sf-scope-details').open,true);
  assert.match(get('sf-order-scope').textContent,/保留原稿/);
  assert(get('sf-local-sound').checked&&!get('sf-local-info').hidden);
  get('sf-local-sound').click();assert(get('sf-local-info').hidden);
  assert(get('sf-repair-budget').hidden);
  get('sf-consult-once').click();submit(false,true,3);
  assert(!get('sf-repair-budget').hidden);
  assert.equal(get('sf-consult-rounds').value,'1');
  for(const n of [3,5]){
   get('sf-consult-rounds').value=String(n);get('sf-consult-rounds').dispatchEvent(new Event('change'));
   submit(false,true,n+2);
  }
  get('sf-consult-once').click();assert(get('sf-repair-budget').hidden);submit(false,true,2);
  get('sf-consult-once').click();assert.equal(get('sf-consult-rounds').value,'1');submit(false,true,3);
  assert.match(get('sf-order-scope').textContent,/检查结果/);
  assert.equal(get('answer-text').value,'保留正在输入的备注。');
  choose('sf-only');assert(!get('sf-consult-once')&&!get('sf-local-sound'));submit(true,false,1);
  assert.equal(get('submit').textContent,'生成脚本');
  assert.doesNotMatch(get('sf-order-scope').textContent,/检查结果|换稿/);
  choose('sf-delegate');assert(!get('sf-consult-once').checked);get('sf-consult-once').click();
  choose('sf-review');submit(false,false,1);
  Object.defineProperty(globalThis.navigator,'connection',{value:{saveData:true},configurable:true});
  choose('sf-delegate');assert(!get('sf-local-sound').checked);
  choose('sf-review');mod.mountForm(false);assert(get('submit').disabled);
  assert.deepEqual(calls,['options']);assert.equal(get('screen').querySelectorAll('#sf-saving').length,1);
  const key='sofia:local-voice-once',j={id:'same',editorial:{hash:'h'},revision:1};
  get('screen').innerHTML='<input type="checkbox" id="sf-approve-sound"><button data-draft="confirm"></button>';
  mod.sfBindIdea(j);
  const confirm=()=>d.querySelector('[data-draft]').click();
  get('sf-approve-sound').checked=true;confirm();assert.equal(JSON.parse(sessionStorage.getItem(key)).id,j.id);
  get('sf-approve-sound').checked=false;confirm();assert.equal(sessionStorage.getItem(key),null);
  mod.sfRememberSound('other','a');confirm();assert.equal(JSON.parse(sessionStorage.getItem(key)).id,'other');
  console.log('PASS delivery, fee scope, revoke incl. prior confirmation, preserve note and model, slow connection, no model');
  mod.mountForm();mod.useSubmission();choose('sf-delegate');
  get('answer-text').value='保留输入';let blocked,attempts=0;
  globalThis.fetch=async(path,opt)=>{
   if(path.includes('/writes/'))return new Response('{}',{status:404});
   assert(path.endsWith('/jobs'));assert.equal(++attempts,1);
   const body=JSON.parse(opt.body);
   assert(body.stageKey&&!body.consultKey&&!body.render&&body.budget===2);
   return new Promise(resolve=>{blocked=()=>resolve(new Response(JSON.stringify({error:'模拟校验未通过'}),{status:422}))});
  };
  const pending=get('submit').onclick();
  assert(get('submit').disabled&&get('model').disabled&&get('sf-local-sound').disabled);
  assert(inputs().every(x=>x.disabled));assert(get('sf-delegate').checked);
  assert.match(get('submit').textContent,/正在写稿/);assert(get('sf-saving').textContent);
  get('sf-only').click();assert(get('sf-delegate').checked);get('submit').click();
  assert.equal(attempts,1);blocked();await pending;
  assert(!get('submit').disabled&&get('sf-delegate').checked);
  assert.equal(get('submit').textContent,'开始自动制作');assert(!get('sf-saving').textContent);
  assert.equal(get('answer-text').value,'保留输入');
  assert.match(get('alert').textContent,/模拟校验未通过/);
  // Exercise the actual form and submit loop. The fake network can
  // return ready early, a missing receipt, a stale parent or more work.
  for(const [cap,stop,expected] of [[3,'verified',2],[5,'attempts',5],[3,'missing',1],[3,'foreign',1]]){
   mod.resetSubmission();mod.mountForm();mod.useSubmission();choose('sf-delegate');
   get('sf-consult-once').click();
   get('sf-consult-rounds').value=String(cap);get('sf-consult-rounds').dispatchEvent(new Event('change'));
   const writes=[];
   globalThis.fetch=async(path,opt)=>{
    if(path.includes('/writes/'))return new Response('{}',{status:404});
    const b=JSON.parse(opt.body);writes.push(b);
    const round=writes.length-2,source=writes[0].nonce;
    if(round===1&&stop==='missing')throw Error('disconnected');
    const r=[{operation:source},...(round>=0?[{operation:source}]:[]),
      ...writes.slice(2).map(w=>({operation:stop==='foreign'?'unknown':w.nonce}))];
    return Response.json({id:'sample',revision:1,taskStatus:{handoff:round===-1},
     editorial:{hash:'same',receipts:r},canConsult:round>=0&&(stop!=='verified'||round<2)});
   };
   await get('submit').onclick();
   assert.equal(writes.length,2+expected,stop);
   assert.equal(writes[0].budget,2+cap);assert.ok(writes[0].consultKey);
   assert.equal(writes[1].action,'accept_direction');
   assert.deepEqual(mod.arrivals,['sample']);
   for(const [i,b] of writes.slice(2).entries()){
    assert.equal(b.action,'accept_diagnosis');assert.equal(b.operation,writes[0].nonce);
    assert.equal(b.budget,1);assert.equal(b.consultKey,writes[0].consultKey);
    assert.equal(b.round??1,i+1);assert.equal(b.previous,i?writes[i+1].nonce:undefined);
   }
   assert.equal(new Set([writes[0],...writes.slice(2)].map(b=>b.nonce)).size,expected+1);
  }
  mod.resetSubmission();
  console.log('PASS · live submit loop with isolated responses, early pass, five claim bound, missing and stale replies');
  const job={board:{version:4},plan:{canFilm:true},scene:{assets:['a']},state:'draft'};
  get('screen').innerHTML='<button data-dive="sf-link">查看</button>'+mod.sfRelayPanel(job);
  const relay=get('sf-link');
  assert.equal(relay.tagName,'DETAILS');assert.equal(relay.open,false);
  assert.match(relay.querySelector('summary').textContent,/单独计费/);
  assert(!get('sf-permit').checked&&get('sf-enrol').disabled);
  assert.equal(relay.querySelectorAll('select option').length,2);
  assert.equal(get('sf-minutes').value,'1200');
  console.log('PASS in-flight lock, one submission, validation failure, fee and permission disclosure');

 }
 if(process.env.SF_CHECK_PART!=='modes'){
  const {sfPrevis}=await import(temp+'/studio-panels.js');
  const board={version:4,frames:96,fps:24,shots:[{index:1,frames:96,caption:'看这里。',assets:['A'],cast:[{id:'A'}]}]};
  get('screen').innerHTML=sfPrevis({state:'draft',board,plan:{canFilm:true}},[{id:'A',name:'单椅'}]);
  const pick=k=>d.querySelector('[data-'+k+']'),computed=x=>win.getComputedStyle(x);
  for(const name of ['tempo','listen','produce','cancel','save']){
   const control=pick(name);
   assert.equal(computed(control).marginTop,'0px',name);
   assert.equal(computed(control).height,'40px',name);
   assert.equal(computed(control).boxSizing,'border-box');
  }
  for(const name of ['save','cancel'])assert.equal(computed(pick(name)).display,'none');
  assert.equal(computed(d.querySelector('.sf-pace')).alignItems,'center');
  assert.match(css,/\.rail \.brand[^{]*:hover[^{]*\{[^}]*text-decoration:none/);
  assert.match(css,/\.rail \.brand:focus-visible[^{]*\{[^}]*outline:/);
  assert.equal(d.querySelector('.rail .brand').getAttribute('href'),'/#overview/home');
  if(files['/sofia-run.css'])assert.match(text('sofia-run.css'),/a\.brand:hover[^{]*\{text-decoration:none/);
  const info=d.querySelector('[data-sf-voice] details');
  assert(info&&!info.open&&info.querySelector('a[href="/sofia-media/v1/licenses.txt"]'));
  assert.match(info.textContent,/62 MB/);assert.match(info.textContent,/540 × 960/);
  assert(!d.querySelector('.sf-pace a:not([data-save])'));
  assert(pick('tempo').closest('label'));assert(pick('progress').getAttribute('role')==='status');
  console.log('PASS voice row dimensions, download and cancel visibility, brand focus styles');
 }
}finally{dom.window.close();rmSync(temp,{recursive:true,force:true})}
