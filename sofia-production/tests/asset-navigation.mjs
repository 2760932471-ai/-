// Run in the private checkout with jsdom available. Exercise actual modules, without remote access.
import {fixture} from './runtime.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
const {JSDOM}=createRequire(import.meta.url)('jsdom');
import {dirname} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
const src=readFileSync('dist/server/index.js','utf8'),start=src.indexOf('\nconst assets=')+14;
const files=JSON.parse(src.slice(start,src.indexOf(';\n',start)));
const unpack=k=>gunzipSync(Buffer.from(files[k][1],'base64')).toString();
const dest=mkdtempSync(tmpdir()+'/asset-nav-');
process.on('exit',()=>rmSync(dest,{recursive:true,force:true}));
writeFileSync(dest+'/package.json','{"type":"module"}');
for(const f in files)if(/^\/[a-zA-Z0-9_.\/-]+\.js$/.test(f)){
 mkdirSync(dirname(dest+f),{recursive:true});
 writeFileSync(dest+f,unpack(f).replaceAll("import('/","import('./").replaceAll("from '/","from './")+(f==='/app.js'?'\nexport {render,go,state,applyRoute};':''));
}
const {env,request}=fixture(),lib=JSON.parse(readFileSync('archive/v4r1/manifest.json','utf8'));
const seal='sofia/archive/v4r1/'+lib.digest+'.ready';
await env.BUCKET.put(seal,Buffer.from(JSON.stringify({digest:lib.digest,size:lib.size})));
const route='ai-config/assets',preview='?set=kitchen&model=SINK.01&photo=1';
const old=await request('/sofia-film?view=assets&jobNonce=xxx&'+preview.slice(1));
assert.equal(old.status,302);
assert.equal(old.headers.get('location'),'/#'+route+preview);
const url='https://test.invalid/#'+route+preview;
const dom=new JSDOM(unpack('/index.html'),{url,pretendToBeVisual:true});
const w=globalThis.window=dom.window;
for(const k of ['document','sessionStorage','localStorage','location','history','MutationObserver','Event','HTMLInputElement','HTMLElement','HTMLButtonElement','HTMLSelectElement','HTMLTextAreaElement','Element','Node','CustomEvent','getComputedStyle','addEventListener','removeEventListener','FormData','requestAnimationFrame','cancelAnimationFrame','matchMedia']){
 if(w[k])globalThis[k]=['getComputedStyle','addEventListener','removeEventListener','requestAnimationFrame','cancelAnimationFrame'].includes(k)?w[k].bind(w):w[k];
}
globalThis.CSS=w.CSS={escape:String};
w.HTMLElement.prototype.scrollIntoView=()=>{};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose?.()};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.matchMedia=globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
w.ResizeObserver=globalThis.ResizeObserver=class {observe(){}disconnect(){}};
globalThis.setInterval=()=>0;
const until=async fn=>{
 for(let i=0;i<100;i++){if(fn())return;await wait(30)}
 assert.fail('Timeout waiting for '+String(fn));
};
let calls=0,writes=0,block=false,hold,offline=false;
globalThis.fetch=w.fetch=async(p,opt={})=>{
 const path=new URL(typeof p==='string'?p:p.url,url);
 if(opt.method==='POST'&&path.pathname==='/api/sofia/studio/workshop'){
  assert.equal(++writes,1);assert.equal(new Headers(opt.headers).get('x-workspace-id'),'sofia');
  return request(path.pathname,JSON.parse(opt.body),{headers:Object.fromEntries(new Headers(opt.headers))});
 }
 if((opt.method||'GET')!=='GET')throw Error('unexpected write '+path.pathname);
 if(path.pathname.endsWith('/archive')){
  calls++;
  if(offline)return new Response('',{status:503});
  if(block)await new Promise(ok=>{hold=ok});
  assert.equal(new Headers(opt.headers).get('x-workspace-id'),'sofia');
 }
 const r=await request(path.pathname+path.search,null,{headers:Object.fromEntries(new Headers(opt.headers))});
 if(!r.ok)console.log(path.pathname,r.status);
 return r;
};
const ui=await import(dest+'/app.js');
let host=()=>document.querySelector('[data-sf-library]');
const tab=t=>document.querySelector('[data-cap-tab="'+t+'"]');
await until(()=>host()?.shadowRoot?.querySelector('#sg-items'));
const d=host()?.shadowRoot;
if(!d||!d.querySelector('#sg-items'))console.log('UI',location.hash,ui.state.configTab,document.getElementById('connection-state')?.textContent,document.getElementById('main')?.textContent?.slice(0,160),d?.textContent.slice(0,80));
assert.ok(d&&tab('assets')?.getAttribute('aria-pressed')==='true');
assert.equal(d.querySelectorAll('[data-card]').length,4);
assert.ok(d.querySelector('#sg-dialog').open);
assert.ok(d.querySelector('#sg-dialog').textContent.includes('SINK.01'));
d.querySelector('#sg-dialog').close();
d.querySelector('#sg-set [data-pick=all]').click();
assert.equal(d.querySelectorAll('[data-card]').length,85);
d.querySelector('#sg-set [data-pick=base]').click();
assert.equal(d.querySelectorAll('[data-card]').length,81);
const search=d.querySelector('#sg-query');
search.value='NINI.X01';search.dispatchEvent(new Event('input'));
assert.equal(d.querySelectorAll('[data-card]').length,1);
d.querySelector('#sf-test-text').value='NINI.X01';
d.querySelector('#sf-test-run').click();
assert.match(d.querySelector('#sf-test-hint').textContent,/匹配 1 件/);
assert.equal(d.querySelectorAll('#sf-test-result [data-shot]').length,1);
assert(!document.getElementById('sf-canvas'));
ui.render(true);
assert.equal(host().shadowRoot,d);
assert.equal(search.value,'NINI.X01');
assert.equal(calls,1);
d.querySelector('a[href="#sg-archive"]').click();
assert.ok(d.querySelector('#sg-archive').open);
assert.equal(location.hash,'#'+route+'?set=base');
tab('models').click();await wait(60);assert(!host());assert.equal(d.childNodes.length,0);
assert.equal(tab('models').getAttribute('aria-pressed'),'true');
offline=true;tab('assets').click();
await until(()=>host()?.shadowRoot?.querySelector('[role=status]')?.textContent.includes('暂时无法'));
assert.equal(calls,2);offline=false;env.SOFIA_VIDEO_READ_ONLY='1';
host().shadowRoot.querySelector('button').click();
await until(()=>host()?.shadowRoot?.querySelector('#sg-build'));
assert.equal(calls,3);assert(host().shadowRoot.querySelector('#sg-build').disabled);
delete env.SOFIA_VIDEO_READ_ONLY;
tab('skills').click();await until(()=>!host());
block=true;tab('assets').click();await until(()=>hold);
assert.equal(calls,4);tab('connectors').click();await until(()=>!host());hold();await wait(50);assert(!host());
block=false;tab('assets').click();
await until(()=>host()?.shadowRoot?.querySelector('#sg-build'));
const a=host().shadowRoot;
a.querySelector('#sg-set [data-pick=made]').click();
assert(!a.querySelector('#sg-workshop').hidden);
a.querySelector('#sg-shape').value='台灯';
a.querySelector('#sg-build').click();
await until(()=>host()?.shadowRoot?.querySelector('#sg-dialog')?.open);
assert.match(location.hash,/^#ai-config\/assets\?set=made&model=MAKE-[a-f0-9]{24}$/);
assert(host().shadowRoot.querySelector('#sg-dialog').textContent.includes('台灯'));
assert.equal(writes,1);assert.equal(calls,6);
for(const name of ['muyaju','default']){
 sessionStorage.setItem('workspaceId',name);ui.go(route);await wait(50);assert(!host());assert(!tab('assets'));assert.equal(calls,6);assert.equal(writes,1);
}
console.log('PASS initial route, model, filters, search, focus refresh, archive, tabs, read-only, retry, late response, local assembly, isolation',calls);
w.close();
