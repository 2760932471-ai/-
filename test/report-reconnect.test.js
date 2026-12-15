import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createReportComputer} from '../public/report-computer.js';

// Isolate one workbench tab. Hold each long poll until the test simulates
// a reply, a sleeping tab or a server restart.
function tab(t,saved){
 const workspace='store',slot='reportComputer:'+workspace;
 const plan={id:'space',key:'plan',sites:[{site:'dmp',endpoint:'https://dmp.taobao.com/',epoch:'first'}]};
 const server={plan,revision:2,mode:'computer',extension:true,connected:false,reconnectable:true};
 const grant={device:'mac',approval:'confirmed',sites:[{site:'dmp',supervised:true}]};
 const requests=[],polls=[],messages=[],leaves=[],faults=[];
 const storage=new Map(saved?[[slot,JSON.stringify(saved)]]:[]);
 function install(name,value){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{value,configurable:true});
  t.after(()=>{
   if(descriptor)Object.defineProperty(globalThis,name,descriptor);
   else delete globalThis[name];
  });
 }
 install('window',new EventTarget());
 install('document',Object.assign(new EventTarget(),{querySelectorAll:()=>[]}));
 install('sessionStorage',{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)});
 install('chrome',{runtime:{sendMessage(id,message,done){
  messages.push(message);
  done({installed:true,value:message.action==='status'?grant:{condition:'ok'}});
 }}});
 install('fetch',async(url,init)=>{
  leaves.push(JSON.parse(init.body));
  server.connected=false;
 });
 // Advance only retry delays. Plugin deadlines keep their original semantics.
 const delay=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>delay(fn,ms<=3000?0:ms,...args));
 async function request(action,fields={}){
  requests.push({action,...fields});
  if(faults[0]?.action===action)throw faults.shift().error;
  if(action==='computerInfo')return structuredClone(server);
  if(action==='computerJoin'){
   server.connected=true;
   return {...server,link:'link-'+(polls.length+1)};
  }
  if(action==='computerNext'){
   const poll=Promise.withResolvers();
   polls.push(poll);
   return poll.promise;
  }
  if(action==='computerReply')return {ok:true};
  if(action==='start')return {computer:true,sessionId:'old-lease'};
  if(action==='computerDisconnect'){
   server.connected=false;
   server.reconnectable=false;
   return {...server};
  }
  throw Error(action);
 }
 const computer=createReportComputer({workspace,request,canUse:()=>true,active:()=>true,toast(){},update(){}});
 return {computer,server,grant,polls,messages,leaves,faults,requests,
  joins:()=>requests.filter(r=>r.action==='computerJoin'),saved:()=>JSON.parse(storage.get(slot)||'null')};
}
const saved={extension:true,device:'mac',approval:'confirmed',space:'space',link:'old-link'};

test('an authorized new tab resumes only with a server offer and releases passively when reloaded',async t=>{
 const x=tab(t);
 x.server.reconnectable=false;
 await x.computer.restore();
 assert.equal(x.joins().length,0);
 assert.equal(x.messages.length,0);
 x.server.reconnectable=true;
 await Promise.all([x.computer.restore(true),x.computer.restore(true)]);
 assert.equal(x.joins().length,1);
 const [join]=x.joins();
 assert(join.resume&&join.extension&&!join.link);
 assert.equal(join.approval,'confirmed');
 assert.equal(join.device,'mac');
 assert(x.computer.supervised('dmp'));
 assert.deepEqual(x.saved(),{...saved,link:'link-1'});
 window.dispatchEvent(new Event('pagehide'));
 assert.deepEqual(x.leaves,[{action:'computerDisconnect',link:'link-1',unloading:true}]);
 assert(!x.computer.connected());
 window.dispatchEvent(new Event('pageshow'));
 await settle();
 assert.equal(x.joins().at(-1).link,'link-1');
 assert.equal(x.saved().link,'link-2');
});

test('a stale status does not replace a live peer, but a server restart does and the old poll cannot click',async t=>{
 const x=tab(t,saved);
 await x.computer.restore();
 const stale={...x.server,connected:false};
 x.computer.status(stale);
 await settle();
 assert.equal(x.joins().length,1);
 x.server.connected=false;
 x.computer.status(stale);
 await settle();
 assert.equal(x.joins().length,2);
 x.polls[0].resolve({command:{op:'interact',site:'dmp',id:'obsolete'}});
 await settle();
 assert.equal(x.messages.filter(m=>m.action==='command').length,0);
 assert.equal(x.saved().link,'link-2');
 assert.deepEqual(x.leaves,[]);
});

test('when pagehide arrives after the first check, restore waits for release before joining',async t=>{
 const x=tab(t,saved);
 x.server.connected=true;
 const ready=x.computer.restore();
 x.server.connected=false;
 await ready;
 assert.equal(x.joins().length,1);
 assert.equal(x.joins()[0].link,saved.link);
 assert.equal(x.requests.filter(r=>r.action==='computerInfo').length,2);
});

test('a reconnect invalidates a pending manual receipt so the dialog restarts its lease',async t=>{
 const x=tab(t,saved);
 await x.computer.restore();
 const view={site:'dmp',dialog:{isConnected:true}};
 const {sessionId}=await x.computer.start(view,{});
 view.sessionId=sessionId;
 x.server.connected=false;
 await x.computer.restore(true);
 assert(x.computer.connected());
 await assert.rejects(x.computer.manual(view,'finish',{receipt:'old'}),{browserHandoffIssue:'lease'});
 assert(!x.requests.some(r=>r.action==='finish'));
});

test('a lost result retries the same reply once, not the click, and a lost poll recovers the link',async t=>{
 const x=tab(t,saved);
 await x.computer.restore();
 x.faults.push({action:'computerReply',error:{retryable:true}});
 x.polls[0].resolve({command:{op:'interact',site:'dmp',id:'one'}});
 await settle();
 assert.equal(x.messages.filter(m=>m.action==='command').length,1);
 assert.deepEqual(x.requests.filter(r=>r.action==='computerReply').map(r=>r.id),['one','one']);
 x.server.connected=false;
 x.polls[1].reject({browserHandoffIssue:'disconnected'});
 await settle();
 assert.equal(x.joins().length,2);
 assert.equal(x.messages.filter(m=>m.action==='command').length,1);
 assert.deepEqual(x.leaves,[]);
});

test('retryable outages preserve the grant and an online event retries a busy join',async t=>{
 const x=tab(t,saved);
 for(let i=0;i<4;i++)x.faults.push({action:'computerInfo',error:{retryable:true}});
 await x.computer.restore();
 assert.deepEqual(x.saved(),saved);
 assert.deepEqual(x.joins(),[]);
 x.faults.push({action:'computerJoin',error:{browserHandoffIssue:'busy'}});
 window.dispatchEvent(new Event('online'));
 await x.computer.restore(true);
 assert.equal(x.joins().length,2);
 assert(x.computer.connected());
 assert.equal(x.saved().approval,'confirmed');
});

for(const [reason,change] of Object.entries({
 'different workspace':x=>x.server.plan.id='new-space',
 'new plugin approval':x=>x.grant.approval='changed',
 'different device':x=>x.grant.device='other',
 'explicit disconnect':x=>x.server.reconnectable=false,
 'other active tab':x=>x.server.connected=true
}))test('automatic resume refuses '+reason,async t=>{
 const x=tab(t,saved);
 change(x);
 await x.computer.restore();
 await x.computer.restore(true);
 assert(!x.computer.connected());
 assert.deepEqual(x.joins(),[]);
});

test('manual disconnect prevents background reconnection or a stale heartbeat taking over',async t=>{
 const x=tab(t,saved);
 await x.computer.restore();
 const click=new Event('click');
 const button={hasAttribute:name=>name==='data-computer-stop'};
 Object.defineProperty(click,'target',{value:{closest:()=>button}});
 document.dispatchEvent(click);
 await settle();
 assert.equal(x.saved(),null);
 x.polls[0].resolve({ended:true});
 document.dispatchEvent(new Event('visibilitychange'));
 await settle();
 assert.equal(x.joins().length,1);
 assert(!x.computer.connected());
});
