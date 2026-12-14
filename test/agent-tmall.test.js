import test from 'node:test';
import assert from 'node:assert/strict';
import {runInContext,createContext} from 'node:vm';
import {createAgentTmall} from '../src/browser/agent-tmall.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {tmallSearchUrl} from '../src/workforce/consumer-evidence.js';

const product='https://detail.tmall.com/item.htm?id=1234';
const search=tmallSearchUrl('手持花洒');
const start={sessionId:'t1',entryUrl:product,reviewMode:'tmall'};
const controls=[{ref:'r0',label:'查看全部评价',actions:['click']}];
const projection={tables:[],controls,blocked:''};
const click={sessionId:'t1',commandId:'c1',action:'click',ref:'r0'};
const tool=name=>'agent-browser-tmall-workbench_browser_'+name;

function fakeDriver(read,overrides={}){
 const events=[];
 const openSession=async scope=>{
  events.push(['session',scope]);
  let url;
  return {
   async open(entry){url=entry;events.push(['open',url]);},
   async close(){events.push(['close',url]);},
   async evaluate(source){events.push(['eval',source]);return read(source,url);},
   async handoff(reason){events.push(['handoff',reason]);},
   ...overrides
  };
 };
 const api=createAgentTmall({openSession});
 return {...api,events,call:(name,args)=>api.invoke(tool(name),args)};
}

test('agent-browser runs the fixed DOM reader on a public search and reports only the known Tmall product',async()=>{
 const task=fakeDriver((source,url)=>{
  const link={href:product+'&tracking=secret',title:'手持花洒 13912345678',isConnected:true,
   closest:()=>null,checkVisibility:()=>true,getClientRects:()=>[1],querySelectorAll:()=>[]};
  const document={body:{innerText:'任意页面文字'},querySelectorAll:selector=>selector.startsWith('a[href')?[link]:[]};
  return runInContext(source,createContext({location:new URL(url),document,URL,URLSearchParams}));
 });
 assert.equal(task.sites().length,2);
 assert(task.owns(tool('snapshot')));
 assert(!task.owns('chrome-tmall-workbench_browser_snapshot'));
 const {structuredContent}=await task.call('snapshot',{...start,entryUrl:search,reviewMode:'tmall_search'});
 assert.equal(structuredContent.url,search);
 assert.deepEqual(structuredContent.tables,[[['商品标题','天猫链接'],['手持花洒 [已隐藏]',product]]]);
 assert(!JSON.stringify(structuredContent).includes('任意页面文字'));
 await assert.rejects(task.call('action',{...click,snapshotId:structuredContent.snapshotId}),/过期/);
 await task.call('release',{sessionId:'t1'});
 assert.deepEqual(task.events.map(e=>e[0]),['session','open','eval','close']);
 assert.equal(task.events[0][1],'tmall');
});

test('browser agent consumes agent-browser search and review results, closing the driver after each isolated lookup',async()=>{
 const api=fakeDriver((source,url)=>{
  assert(!source.includes('goal-secret'));
  assert(!source.includes('command-secret'));
  if(url===search)return {blocked:'',controls:[],tables:[[['商品标题','天猫链接'],['手持花洒',product]]]};
  assert.equal(url,product);
  if(!source.includes('"action":"click"'))return projection;
  assert(source.includes('"ref":"r0"'));
  return {blocked:'',controls:[],tables:[[['评价内容','SKU','日期'],['接头漏水，昵称：小明','银色','昨天']]]};
 });
 const result=await runBrowserAgent({goal:'分析天猫手持花洒的真实使用反馈 goal-secret'},{
  ...api,model:{id:'model'},reviewMode:'tmall',reviewQuery:'手持花洒',executionKey:'command-secret',
  modelCall:async(_,messages)=>{
   const ctx=JSON.parse(messages[1].content);
   return {message:{content:JSON.stringify(ctx.phase==='browser_review_selection'?{ids:['t0']}:{action:'click',ref:'r0',value:null})}};
  }
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.artifacts[0].body,/接头漏水/);
 assert(!JSON.stringify(result).includes('小明'));
 assert.equal(result.artifacts[0].evidence,product);
 assert.deepEqual(api.events.filter(e=>e[0]!=='eval'),[['session','tmall'],['open',search],['close',search],['session','tmall'],['open',product],['close',product]]);
});

test('agent-browser forbids arbitrary URLs, action injection, stale refs and concurrent requests',async()=>{
 const api=fakeDriver(()=>projection);
 for(const entryUrl of [product+'&next=https://other.example/',product+'#frag','https://example.org/',search])
  await assert.rejects(api.call('snapshot',{...start,entryUrl}));
 await assert.rejects(api.call('snapshot',{...start,reviewMode:'tmall_search',entryUrl:search+'&q=extra'}));
 await assert.rejects(api.call('snapshot',{...start,code:'evil()'}));
 assert.equal(api.events.length,0);
 const opening=api.call('snapshot',start);
 await assert.rejects(api.call('snapshot',start),/等待/);
 const {structuredContent:{snapshotId}}=await opening;
 for(const props of [{action:'fill',value:'password'},{ref:'r0");alert(1)'},{snapshotId:'stale'},{commandId:'evil()'},{value:'echo'},{sessionId:'other'}])
  await assert.rejects(api.call('action',{...click,snapshotId,...props}));
 await assert.rejects(api.call('release',{sessionId:'other'}));
 assert.equal(api.events.length,3);
 const {structuredContent:newPage}=await api.call('action',{sessionId:'t1',snapshotId,action:'scroll',value:'down',commandId:'c1'});
 assert.notEqual(newPage.snapshotId,snapshotId);
 assert.match(api.events.at(-1)[1],/"action":"scroll","value":"down"/);
 await assert.rejects(api.call('action',{...click,snapshotId:newPage.snapshotId}),/过期/);
 await api.close();await api.close();
 assert.equal(api.events.filter(e=>e[0]==='close').length,1);
});

test('Tmall retains the active login page on an authentication obstacle, including redirected searches',async()=>{
 for(const {url=product,read,open,blocked} of [
  {read:()=>({...projection,blocked:'请登录 13912345678'})},
  {read:()=>({...projection,blocked:'请完成验证'})},
  {read:()=>({error:'redirect with token=secret'}),blocked:async()=>true},
  {read:()=>({blocked:'',tables:[],controls:[]}),blocked:async()=>true},
  {read:()=>({blocked:'',controls:[],tables:[[['评价内容','SKU','日期'],['遮罩下的评价','','']]]}),blocked:async()=>true},
  {url:search,open:async()=>{throw Error('redirect with token=secret');},blocked:async()=>true}
 ]){
  const api=fakeDriver(read,{...(open?{open}:{}),blocked});
  const goal=url===search?'分析天猫手持花洒评价':'天猫评论 '+product;
  const result=await runBrowserAgent({goal},{...api,model:{},modelCall:()=>assert.fail('no model call expected'),reviewMode:'tmall',reviewQuery:'手持花洒'});
  assert.match(result.summary,/接管浏览器/);
  assert.equal(result.artifacts.length,0);
  assert.notEqual(result.status,'succeeded');
  assert.deepEqual(api.events.filter(e=>['handoff','close'].includes(e[0])).map(e=>e[0]),['handoff','close']);
  assert.doesNotMatch(JSON.stringify([result,api.events.find(e=>e[0]==='handoff')]),/secret|13912345678|Chrome/);
 }
});

test('network failure, malformed page, wrong product and hard denial do not trigger a login handoff',async()=>{
 for(const read of [
  ()=>({...projection,blocked:'天猫页面需要验证或访问受限，请在 Chrome 中处理后重试。'}),
  ()=>({error:'redirect to login with token=secret'}),
  ()=>{throw Error('failed source code with token=secret');},
  ()=>({...projection,tables:[[['评价内容','SKU','日期'],['<div>secret</div>','','']]]}),
  ()=>({...projection,controls:[{...controls[0],ref:'unsafe()'}]})
 ]){
  const api=fakeDriver(read,{blocked:async()=>{throw Error('unsupported origin with token=secret');}});
  const result=await runBrowserAgent({goal:'天猫评论 '+product},{...api,model:{},modelCall:()=>assert.fail('no model call expected'),reviewMode:'tmall'});
  assert.match(result.summary,/未能核对天猫页面|限制访问/);
  assert.equal(api.events.some(e=>e[0]==='handoff'),false);
  assert.doesNotMatch(result.summary,/接管浏览器|Chrome/);
  assert.notEqual(result.status,'succeeded');
  assert(!/secret|13912345678/.test(JSON.stringify(result)));
  assert.equal(api.events.filter(e=>e[0]==='close').length,1);
 }
});

test('manual control pauses Tmall collection without exposing the driver error',async()=>{
 const busy=Object.assign(Error('secret'),{code:'BROWSER_BUSY'});
 const api=createAgentTmall({openSession:async()=>{throw busy;}});
 await assert.rejects(api.invoke(tool('snapshot'),start),/^Error: 天猫浏览器正在使用中，[^a-z]+。$/);
});
