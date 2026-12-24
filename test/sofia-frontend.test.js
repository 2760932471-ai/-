import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {requestAPI} from '../public/api-response.js';
import {IDEAS,PICS} from '../public/sofia-assets.js';

const file=name=>readFileSync(new URL('../public/'+name,import.meta.url));
const read=name=>file(name).toString('utf8');
const app=read('app.js'),studio=read('sofia.js'),html=read('sofia.html');

test('素材库入口覆盖桌面、移动端和本空间任务页，保留返回工作台的路径',()=>{
 const setup=read('setup.js');
 assert.equal(read('index.html').match(/<button\b[^>]*data-sofia-studio hidden>/g)?.length,2);
 assert.match(setup,/currentWorkspace\(\)==='sofia'&&state\.workspaces\?\.some\(w=>w\.id==='sofia'\)/);
 assert.match(setup,/button\.hidden=!studio/);
 assert.match(app,/browserWorkspace\(\)==='sofia'\?'<button[^>]+data-sofia-studio/);
 assert.match(app,/if\(id==='sofia'\)\{location\.replace\('\/sofia\.html'\)/);
 for(const action of ['suiteSpaces','suiteTasks','suiteEmployees','suiteKnowledge']){
  assert.ok(html.includes('data-a="'+action+'"'));
  assert.ok(studio.includes("case '"+action+"'"));
 }
});

test('静态模块和离线包完整，严格的 style-src 无需放宽',()=>{
 const css=read('sofia.css');
 assert.match(html,/<link rel="stylesheet" href="\/sofia\.css">/);
 assert.match(html,/<script type="module" src="\/sofia\.js"><\/script>/);
 assert.doesNotMatch(html+studio,/<style\b|\bstyle\s*=/i);
 assert.match(css,/\.sofia-symbols\s*\{/);
 for(let i=0;i<4;i++)assert.ok(css.includes('.brandMark-'+i+'{'));
 assert.equal(IDEAS.length,12);
 assert.equal(PICS.length,IDEAS.length);
 for(const [index,idea] of IDEAS.entries()){
  assert.ok(idea.title&&idea.shots.length&&idea.note.length);
  assert.ok(PICS[index].startsWith('data:image/webp;base64,'));
 }
 const archive=file('sofia-offline.zip');
 assert.equal(archive.readUInt32LE(0),0x04034b50);
 assert.ok(archive.includes(Buffer.from('sofia.html')));
 assert.ok(studio.includes('/sofia-offline.zip'));
});

// Run the actual page script against a minimal DOM. The real request adapter gets
// a local transport so nothing here can contact a service or create a real task.
async function openStudio({workspace='sofia',cloud={version:0,memory:null},conflict=false}={}){
 const calls=[],nodes=new Map(),storage=new Map([['workspaceId',workspace]]);
 const sessionStorage={
  getItem:key=>storage.get(key)??null,
  setItem:(key,value)=>storage.set(key,value),
  removeItem:key=>storage.delete(key)
 };
 const element=()=>({classList:{add(){},remove(){},toggle(){}},addEventListener(){}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
 const document={querySelector:node,body:element(),addEventListener(){}};
 const routes=[];
 const send=async(url,init)=>{
  calls.push({url,method:init.method||'GET',workspace:init.headers.get('X-Workspace-ID'),
   credentials:init.credentials,type:init.headers.get('Content-Type'),body:init.body&&JSON.parse(init.body)});
  if(init.method==='PUT')return conflict?Response.json({},{status:409}):Response.json({version:cloud.version+1});
  return Response.json(cloud);
 };
 const context={window:element(),document,sessionStorage,location:{assign:dest=>routes.push(dest)},
  IDEAS,PICS,TextEncoder,clearTimeout(){},setTimeout(){},
  requestAPI:(route,init,id)=>requestAPI(route,init,id,send)};
 const script=studio.replace(/^import .*$/gm,'');
 const page=await runInNewContext('(async()=>{\n'+script+'\nreturn {memory,keep,flush,handoff,saveKnowledge};})()',context);
 return {page,node,sessionStorage,calls,routes};
}

test('从其他空间直达页面及切换空间后均无法读取或提交索菲亚数据',async()=>{
 const denied=await openStudio({workspace:'muyaju'});
 assert.equal(denied.calls.length,0);
 assert.match(denied.node('#sync').textContent,/切换到索菲亚/);
 const {page,calls,sessionStorage}=await openStudio();
 sessionStorage.setItem('workspaceId','default');
 page.keep();
 await page.flush();
 page.handoff({name:'不可转交',body:'内容'});
 assert.equal(sessionStorage.getItem('sofia.task.v1'),null);
 assert.equal(calls.length,1);
});

test('首次只读，主动编辑提交版本和本空间数据，重新打开恢复收藏',async()=>{
 const {page,calls,node}=await openStudio();
 assert.equal(calls.length,1);
 assert.equal(calls[0].method,'GET');
 assert.match(node('#grid').innerHTML,/class="card"/);
 page.memory.favorites.push(2);
 page.keep();
 await page.flush();
 assert.equal(calls.length,2);
 for(const request of calls){
  assert.equal(request.url,'/api/sofia/studio');
  assert.equal(request.workspace,'sofia');
  assert.equal(request.credentials,'same-origin');
  assert.equal(request.type,'application/json');
 }
 assert.equal(calls[1].method,'PUT');
 assert.equal(calls[1].body.version,0);
 const {memory}=calls[1].body;
 assert.deepEqual(Object.keys(memory).sort(),['drafts','extra','favorites','reports','watched']);
 const restored=await openStudio({cloud:{version:1,memory}});
 assert.equal(restored.page.memory.favorites[0],2);
 assert.equal(restored.calls.length,1);
});

test('冲突保留标签页草稿，后续编辑不会覆盖云端',async()=>{
 const {page,calls,sessionStorage,node}=await openStudio({conflict:true});
 for(const id of [2,4]){
  page.memory.favorites.push(id);
  page.keep();
  await page.flush();
 }
 assert.equal(calls.length,2);
 assert.match(node('#recovery').innerHTML,/未覆盖/);
 assert.doesNotMatch(node('#recovery').innerHTML,/retrySync/);
 const backup=JSON.parse(sessionStorage.getItem('sofia.workspace.unsynced.v1'));
 assert.deepEqual(backup.memory.favorites,[2,4]);
});

test('存入知识库需确认，交办只预填一次，拒绝跨空间或过期的请求',async()=>{
 const {page,calls,routes,sessionStorage}=await openStudio();
 const draft={id:42,name:'客厅柜',body:'拍摄建议',p:0};
 page.memory.drafts.push(draft);
 await page.saveKnowledge({dataset:{id:'42'},querySelector:()=>({}),elements:{confirmed:{checked:false}}});
 page.handoff(draft);
 await Promise.resolve();
 assert.equal(calls.length,1);
 assert.deepEqual(routes,['/#studio-request']);
 const script=app.slice(app.indexOf('const loadedWorkspace='),app.indexOf('const studioSwitch='));
 const payload=JSON.parse(sessionStorage.getItem('sofia.task.v1'));
 for(const [space,at,expected] of [['default',payload.at,false],['sofia',payload.at-130000,false],['sofia',payload.at,true]]){
  sessionStorage.setItem('sofia.task.v1',JSON.stringify({...payload,at}));
  let saved;
  runInNewContext(script,{browserWorkspace:()=>space,window:{addEventListener(){}},sessionStorage,
   location:{hash:'#studio-request'},history:{replaceState:(data,title,hash)=>{saved={data,hash};}}});
  assert.equal(sessionStorage.getItem('sofia.task.v1'),null);
  assert.equal(saved.hash,expected?'#overview/new':'#overview/home');
  if(expected)assert.match(saved.data.taskRequest.text,/拍摄建议/);
  else assert.equal(saved.data,null);
 }
});
