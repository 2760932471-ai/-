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
let calls=0,writes=0,block=false,hold,offline=false,book;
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
 if(path.pathname.endsWith('/archive')&&!book)book=await r.clone().json();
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
const find=s=>d.querySelector(s);
const field=k=>find('#sg-'+k);
const ids=()=>[...d.querySelectorAll('#sg-items [data-card]')].map(node=>node.dataset.card);
const choose=(k,v)=>{const node=field(k);node.value=v;node.dispatchEvent(new Event('change',{bubbles:true}))};
const select=k=>find('#sg-category [data-pick="'+k+'"]').click();
const tabView=k=>find('#sg-set [data-pick="'+k+'"]').click();
const fill=text=>{field('query').value=text;field('query').dispatchEvent(new Event('input'))};
const showTools=()=>field('tools').querySelector('summary').click();
const clickMore=k=>{showTools();assert(field('tools').open);field(k).click();assert(!field('tools').open)};
const screen=find('.sg-directory');
assert(!screen.querySelector('.sg-head,#sf-trial,#sg-archive,#sg-workshop'));
assert.doesNotMatch(screen.textContent,/沿用历史编号|试选一镜|MAKE-|原库 81|V4 新增|实测图|未入库|核对旧文件/);
assert.equal(field('source').value,'kitchen');
assert(field('dialog').textContent.includes('仅供内部'));
assert(field('dialog').querySelector('code').textContent.includes('SINK.01'));
assert(field('dialog').querySelector('[data-op=trial]'));
field('dialog').querySelector('[data-op=trial]').click();
assert(field('audition').open);
assert.match(find('#sf-test-text').value,/水槽/);
assert.match(find('#sf-test-hint').textContent,/匹配/);
field('audition').querySelector('[data-dismiss]').click();
assert(!field('audition').open&&!find('#sf-test-result [data-shot]'));
field('clear').click();assert.equal(ids().length,85);
assert.equal(location.hash,'#'+route);
assert.equal(field('filter').getAttribute('aria-expanded'),'true');
field('filter').click();assert(field('filters').hidden);
assert.equal(field('results').hidden,true);
const all=ids().sort(),total=[];
for(const btn of d.querySelectorAll('#sg-category [data-pick]:not([data-pick=all])')){
 btn.click();assert(ids().length>0);
 assert.match(location.hash,new RegExp('category='+btn.dataset.pick));
 total.push(...ids());
}
assert.deepEqual(total.sort(),all,'each model appears under one product type');
assert(!field('items').textContent.includes('NINI.'));
select('seating');assert.equal(ids().length,16);
field('filter').click();assert(!field('filters').hidden);
choose('action','dynamic');assert.equal(ids().length,4);
choose('family','ROYAL');assert.deepEqual(ids().sort(),['ROYAL.S01','ROYAL.X06']);
assert(field('count').textContent.includes('Royal'));
assert.equal(location.hash,'#'+route+'?series=ROYAL&category=seating&action=dynamic');
fill('环抱');assert.equal(ids().length,1);assert(!location.hash.includes('%'));
tabView('spaces');assert.equal(ids().length,2);
assert(field('filters').hidden&&field('filter').hidden&&field('category').hidden);
assert.equal(location.hash,'#'+route+'?set=spaces');
fill('卧室');assert.equal(ids().length,1);
tabView('all');assert.equal(field('query').value,'环抱');assert.equal(ids().length,1);
field('clear').click();assert.equal(ids().length,85);
choose('action','dynamic');assert.equal(ids().length,7);
field('example').click();assert.equal(ids().length,4);
choose('action','all');assert.equal(ids().length,10);
choose('action','still');assert.equal(ids().length,6);
field('clear').click();choose('source','made');assert.match(field('items').textContent,/还没有自己的模型/);
fill('不存在');assert.equal(ids().length,0);assert(!field('clear').hidden);
field('clear').click();fill('卡乐');assert.equal(ids().length,15);
fill('ＮＩＮＩ．Ｘ０１');assert.equal(ids().length,1);
fill('台灯<script>');assert(!field('items').querySelector('script'));assert(!location.hash.includes('script'));
field('clear').click();choose('source','base');assert.equal(ids().length,81);
const search=field('query');
fill('NINI.X01');assert.equal(ids().length,1);
clickMore('try');assert(field('audition').open);
find('#sf-test-text').value='NINI.X01';
find('#sf-test-text').dispatchEvent(new Event('input'));
find('#sf-test-run').click();
assert.match(find('#sf-test-hint').textContent,/匹配 1 件/);
assert.equal(d.querySelectorAll('#sf-test-result [data-shot]').length,1);
assert(!document.getElementById('sf-canvas'));
field('audition').close();
ui.render(true);
assert.equal(host().shadowRoot,d);
assert.equal(search.value,'NINI.X01');
assert.equal(calls,1);
clickMore('manage');assert(field('manage-panel').open);
assert.match(field('manage-panel').textContent,/仅供内部/);
assert.equal(field('manage-panel').querySelectorAll('a[download]').length,7);
field('archive').querySelector('summary').click();
assert(field('archive').open);
assert.equal(location.hash,'#'+route+'?set=base');
field('new-items').click();assert.equal(ids().length,35);
assert(!field('manage-panel').open&&location.hash.endsWith('edition=new'));
field('clear').click();assert.equal(ids().length,85);
assert.equal(calls,1);assert.equal(writes,0);
console.log('PASS 85 disjoint models, 2 scenes, 7 movable, 10 examples, 4 both, 35 historic, search, source, restore, tools, trial');
// Exercise old direct links and partial catalogues without changing the signed-in app.
const {trialBoard,connectTrial}=await import(dest+'/studio-try.js');
for(const row of book.rows){
 const s=trialBoard(book,row.name,'wide','push',row.id).shots[0];
 assert.equal(s.gap||'', '',row.name);assert.equal(s.assets[0],row.id);
}
const runView=(params,lib=book)=>{
 const outer=document.createElement('div');document.body.append(outer);
 const root=outer.attachShadow({mode:'open'}),screen=document.createElement('div');root.append(screen);
 const by=id=>root.getElementById('sg-'+id);
 let resets=0,captured;
 const dispose=w.sfGallery(screen,lib,false,{params:new URLSearchParams(params),current:()=>true,save:q=>{captured=q},reopen:()=>resets++});
 const drop=connectTrial(screen,lib,params.includes('try=1'));
 return {screen,by,ids:()=>[...screen.querySelectorAll('#sg-items [data-card]')].map(x=>x.dataset.card),
  resetCount:()=>resets,saved:()=>captured,close(){drop?.();dispose();outer.remove()}};
};
for(const [qs,count] of [['set=dynamic',7],['set=motion',10],['set=base',81],['set=kitchen',4],['set=spaces',2],['set=new',35],
 ['series=CALE&category=seating&action=dynamic',1],['edition=new',35],['action=dynamic&example=1',4],
 ['category=unknown&action=constructor&set=fake',85]]){
 const r=runView(qs);assert.equal(r.ids().length,count,qs);r.close();
}
const demo=runView('try=1');assert(demo.by('audition').open);demo.close();
const sample=runView('set=made&proof=1');assert(sample.by('new').open&&sample.by('workshop').querySelector('details').open);sample.close();
const missing=runView('set=made',{...book,made:undefined,madeUnavailable:true});
assert(missing.by('reload'));assert(!missing.by('add'));
assert(!missing.by('count').textContent.includes('0 件'));
assert.match(missing.by('items').textContent,/重新读取/);missing.by('reload').click();
assert.equal(missing.resetCount(),1);missing.close();
const names=['两层置物架','旅行洗发水瓶','扶手沙发','双层床头柜','玻璃吊灯','嵌入式橱柜','未知物件'];
const local=names.map((name,i)=>{const id='MAKE-'+String(i+1).padStart(24,'0');return {
 id,name,made:true,code:'COMMON',file:'made/'+id+'.glb',photo:'made/'+id+'.svg',mount:'floor',dims:[.5,.3,.6],sha:'0'.repeat(64)
}});
const mixed=runView('',{...book,made:local});
assert.equal(mixed.ids().length,92);assert.doesNotMatch(mixed.by('items').textContent,/MAKE-/);
const seen=new Set();
for(const [kind,n] of Object.entries({storage:26,seating:17,tables:14,beds:3,kitchen:17,decor:8,daily:6,other:1})){
 const item=mixed.by('category').querySelector('[data-pick="'+kind+'"]');assert(item,kind);item.click();
 assert.equal(mixed.ids().length,n,kind);
 for(const id of mixed.ids()){assert(!seen.has(id));seen.add(id)}
}
assert.equal(seen.size,92);
mixed.by('clear').click();mixed.by('query').value=local[3].id;
mixed.by('query').dispatchEvent(new Event('input'));assert.deepEqual(mixed.ids(),[local[3].id]);
mixed.close();
const older=await request('/sofia-film?view=assets&set=made&category=seating&action=still&example=1&edition=new&token=no&query=ignore&photo=1');
assert.equal(older.headers.get('location'),'/#ai-config/assets?set=made&photo=1&category=seating&action=still&example=1&edition=new');
console.log('PASS exact selection of all 81 base models, 92-model fixture, partial directory, deep links, pinned identity and filter privacy');
tab('models').click();await wait(60);assert(!host());assert.equal(d.childNodes.length,0);
assert.equal(tab('models').getAttribute('aria-pressed'),'true');
offline=true;tab('assets').click();
await until(()=>host()?.shadowRoot?.querySelector('[role=status]')?.textContent.includes('暂时无法'));
assert.equal(calls,2);offline=false;env.SOFIA_VIDEO_READ_ONLY='1';
host().shadowRoot.querySelector('button').click();
await until(()=>host()?.shadowRoot?.querySelector('#sg-build'));
assert.equal(calls,3);assert(host().shadowRoot.querySelector('#sg-build').disabled);
assert(!host().shadowRoot.querySelector('#sg-add'));
delete env.SOFIA_VIDEO_READ_ONLY;
tab('skills').click();await until(()=>!host());
block=true;tab('assets').click();await until(()=>hold);
assert.equal(calls,4);tab('connectors').click();await until(()=>!host());hold();await wait(50);assert(!host());
block=false;tab('assets').click();
await until(()=>host()?.shadowRoot?.querySelector('#sg-build'));
const a=host().shadowRoot;
assert(a.querySelector('#sg-filters').hidden&&!a.querySelector('#sg-new').open);
a.querySelector('#sg-add').click();assert(a.querySelector('#sg-new').open);
a.querySelector('#sg-shape').value='台灯';
a.querySelector('#sg-build').click();
await until(()=>host()?.shadowRoot?.querySelector('#sg-dialog')?.open);
assert.match(location.hash,/^#ai-config\/assets\?set=made&model=MAKE-[a-f0-9]{24}$/);
assert(host().shadowRoot.querySelector('#sg-dialog').textContent.includes('台灯'));
assert.equal(writes,1);assert.equal(calls,6);
assert.equal(host().shadowRoot.querySelectorAll('#sg-items [data-card]').length,1);
assert.doesNotMatch(host().shadowRoot.querySelector('#sg-items').textContent,/MAKE-|部件/);
assert.equal(host().shadowRoot.querySelector('#sg-source').value,'made');
host().shadowRoot.querySelector('[data-op=trial]').click();
assert.equal(host().shadowRoot.querySelector('#sf-test-text').value,'台灯');
assert.match(host().shadowRoot.querySelector('#sf-test-hint').textContent,/匹配 1 件/);
host().shadowRoot.querySelector('#sg-audition').close();
for(const name of ['muyaju','default']){
 sessionStorage.setItem('workspaceId',name);ui.go(route);await wait(50);assert(!host());assert(!tab('assets'));assert.equal(calls,6);assert.equal(writes,1);
}
console.log('PASS initial route, model, filters, search, focus refresh, archive, tabs, read-only, retry, late response, local assembly, isolation',calls);
w.close();
