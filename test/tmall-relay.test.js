import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createTmallRelay} from '../src/browser/tmall-relay.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {tmallSearchUrl} from '../src/workforce/consumer-evidence.js';

const product='https://detail.tmall.com/item.htm?id=1234';
const search=tmallSearchUrl('花洒');
const base={sessionId:'session-1',entryUrl:product,reviewMode:'tmall'};
const action={sessionId:'session-1',commandId:'c1',snapshotId:'s1',action:'click',ref:'r0'};
const controls=[{ref:'r0',label:'商品评价',actions:['click']}];
const page={sessionId:'session-1',snapshotId:'s1',url:product,title:'账户',text:'店铺名称',
 controls,tables:[],observedAt:'2026-11-23T01:02:03.000Z',blocked:''};
const reviews=[[['评价内容','SKU','日期'],['喷头漏水，联系方式 13912345678','银色','昨天']]];

function connect({relay=createTmallRelay(),workspace=randomUUID(),goalId=randomUUID(),clientId=randomUUID(),visible=true,initial=true}={}){
 const message=body=>relay.exchange(workspace,{goalId,clientId,version:'1.10.0',visible,...body});
 const poll=(props={})=>message({action:'poll',...props});
 const reply=(request,value,props={})=>message({action:'reply',requestId:request.requestId,value,...props});
 const disconnect=()=>message({action:'disconnect'});
 if(initial)poll();
 const bridge=relay.forWorkspace(workspace,goalId);
 const invoke=(name,args,options)=>bridge.invoke('chrome-tmall-workbench_browser_'+name,args,options);
 return {relay,workspace,goalId,clientId,poll,reply,disconnect,bridge,invoke};
}

test('Chrome review task is bound to the workspace, goal and original page client; no replay or cross-tab delivery',async()=>{
 const a=connect(),{relay,workspace,goalId,clientId,invoke,poll,reply,bridge}=a;
 const hidden=connect({relay,workspace,goalId,visible:false});
 const otherTask=connect({relay,workspace});
 const otherWorkspace=connect({relay,goalId});
 assert.throws(()=>otherTask.poll({clientId}),/不匹配/);
 assert.throws(()=>otherWorkspace.poll({clientId}),/不匹配/);
 assert.equal(relay.forWorkspace(workspace).sites().length,0);
 const work=invoke('snapshot',base);
 for(const c of [hidden,otherTask,otherWorkspace])assert.equal(c.poll().request,undefined);
 const {request}=poll();
 assert.equal(request.tool,'workbench_browser_snapshot');
 assert.deepEqual(request.args,base);
 assert.equal(poll().request,undefined);
 for(const c of [hidden,otherTask,otherWorkspace])assert.throws(()=>c.reply(request,page),/请求已结束/);
 assert.throws(()=>reply({requestId:randomUUID()},page),/请求已结束/);
 assert.equal(reply(request,page).ready,true);
 const result=await work;
 assert.equal(result.status,'succeeded');
 assert.equal(result.structuredContent.title,'天猫商品评价');
 assert.equal(result.structuredContent.text,'');
 assert.throws(()=>reply(request,page),/请求已结束/);
 const click=invoke('action',action);
 assert.equal(hidden.poll({visible:true}).request,undefined);
 const next=poll().request;
 assert.equal(next.tool,'workbench_browser_action');
 assert.equal(poll().request,undefined);
 reply(next,{...page,snapshotId:'s2',tables:reviews});
 const clicked=await click;
 assert.match(clicked.structuredContent.tables[0][1][0],/已隐藏/);
 await assert.rejects(invoke('action',{...action,snapshotId:'s2'}),/已过期/);
 await assert.rejects(invoke('action',{...action,commandId:'c2'}),/已过期/);
 const release=invoke('release',{sessionId:base.sessionId});
 reply(poll().request,{released:true});
 assert.deepEqual((await release).structuredContent,{released:true});
 await assert.rejects(invoke('action',action),/断开/);
 const nextPage=invoke('snapshot',{...base,sessionId:'session-2'});
 assert.equal(hidden.poll().request,undefined);
 reply(poll().request,{...page,sessionId:'session-2'});
 await nextPage;
 a.disconnect();
 assert.equal(bridge.sites().length,0);
 assert.equal(hidden.bridge.sites().length,2);
 hidden.disconnect();
 assert.deepEqual(bridge.definitions(),[]);
 assert.deepEqual(bridge.sites(),[]);
});

test('a native handback never falls through to another tab and can rejoin from the original task',async()=>{
 const a=connect({visible:false}),{relay,workspace,goalId}=a;
 const other=connect({relay,workspace,goalId});
 const chosen=()=>relay.forWorkspace(workspace,goalId,{preferChrome:true});
 const snapshot='chrome-tmall-workbench_browser_snapshot';
 assert.throws(()=>a.bridge.choose(randomUUID()),/断开/);
 a.bridge.choose(a.clientId);
 a.disconnect();
 await assert.rejects(chosen().invoke(snapshot,base),/断开/);
 assert(!other.poll().request);
 const b=connect({relay,workspace,goalId,visible:false});
 b.bridge.choose(b.clientId);
 const read=chosen().invoke(snapshot,base);
 assert(!other.poll().request);
 b.reply(b.poll().request,page);
 assert.equal((await read).structuredContent.url,product);
 const delayed=connect({relay,initial:false});
 const joined=relay.forWorkspace(delayed.workspace,delayed.goalId,{preferChrome:true});
 assert(joined.sites().length);
 const first=joined.invoke(snapshot,base);
 delayed.poll();
 let request;
 for(let i=0;i<20&&!request;i++){
  await new Promise(resolve=>setTimeout(resolve,20));
  request=delayed.poll().request;
 }
 assert(request);
 delayed.reply(request,page);
 assert.equal((await first).structuredContent.url,product);
});

test('Chrome relay validates version, revision, canonical Tmall targets, action refs, review controls and input schema',async()=>{
 const {poll,invoke,reply,bridge}=connect({initial:false});
 for(const version of ['1.9.2','0.1.0','not-a-number'])assert.throws(()=>poll({version}),/更新/);
 assert.throws(()=>poll({goalId:''}),/标识/);
 poll();
 const before=bridge.sites();
 assert.equal(before.length,2);
 poll();
 assert.deepEqual(before,bridge.sites());
 await assert.rejects(invoke('snapshot',base,{revision:4}),/版本/);
 for(const props of [
  {entryUrl:product+'&token=abc'}, {entryUrl:'https://other.tmall.com/'},
  {entryUrl:product.replace('detail.','user@detail.')},{entryUrl:product+'&id=2'},
  {entryUrl:search,reviewMode:'tmall'}, {entryUrl:search+'&extra=x',reviewMode:'tmall_search'},
  {entryUrl:product,reviewMode:'tmall_search'}, {sessionId:'broken id'}, {html:'extra'}
 ])await assert.rejects(invoke('snapshot',{...base,...props}));
 await assert.rejects(invoke('snapshot',{sessionId:'session-1',entryUrl:product}),/仅允许/);
 assert.equal(poll().request,undefined);
 const opened=invoke('snapshot',base);
 reply(poll().request,page);await opened;
 for(const props of [{action:'fill',value:'hello'},{action:'select'},{ref:'r1'},{action:'scroll',ref:undefined,value:'sideways'},{value:'secret'},{commandId:'ignored!'}])
  await assert.rejects(invoke('action',{...action,...props}));
 assert.equal(poll().request,undefined);
 const scroll=invoke('action',{sessionId:base.sessionId,snapshotId:'s1',commandId:'c1',action:'scroll',value:'down'});
 const {request}=poll();
 assert.equal(request.args.value,'down');
 reply(request,{...page,snapshotId:'s2',blocked:'请登录账号 13912345678',tables:reviews});
 const {structuredContent}=await scroll;
 assert.match(structuredContent.blocked,/登录/);
 assert(!JSON.stringify(structuredContent).includes('13912345678'));
 assert.deepEqual(structuredContent.tables,[]);
 assert.deepEqual(structuredContent.controls,[]);
 await assert.rejects(invoke('action',{...action,commandId:'c2',snapshotId:'s2'}),/已过期/);
});

test('Chrome replies must be tied to a snapshot with narrowly allowed controls and sanitized table columns',async()=>{
 for(const props of [
  {sessionId:'other'},{snapshotId:''},{url:product+'1'},{observedAt:'bad date'},
  {tables:[[['姓名','评价内容'],['姓名','好用']]]},
  {tables:[[['评价内容','SKU','日期'],['<script>test</script>','','']]]},
  {controls:[{...controls[0],label:'发表评价'}]},{controls:[{...controls[0],actions:['fill']}]},
  {controls:[...controls,...controls]},{login:'bad'}
 ]){
  const {invoke,poll,reply}=connect();
  const work=invoke('snapshot',base);
  reply(poll().request,{...page,...props});
  await assert.rejects(work,/页面数据无效/);
 }
 const {invoke,poll,reply}=connect();
 const work=invoke('snapshot',{...base,entryUrl:search,reviewMode:'tmall_search'});
 reply(poll().request,{...page,url:search,controls:[],tables:[[['商品标题','天猫链接'],['花洒',product+'&user=abc']]]});
 await assert.rejects(work,/页面数据无效/);
});

test('Chrome pending requests have a bounded lease, disconnection cancels work and stale responses cannot resurrect a tab',async()=>{
 let now=0;
 const relay=createTmallRelay({clock:()=>now});
 const {poll,reply,bridge,invoke,disconnect}=connect({relay});
 const read=invoke('snapshot',base);
 const request=poll().request;
 now=30000;
 assert.equal(bridge.sites().length,2);
 now=60000;
 assert.equal(bridge.sites().length,0);
 await assert.rejects(read,/断开/);
 assert.throws(()=>reply(request,page),/请求已结束/);
 poll();
 const cancelled=invoke('snapshot',base);
 disconnect();
 await assert.rejects(cancelled,/断开/);
 poll();
 now+=20000;
 assert.equal(bridge.definitions().length,0);
 const slow=connect({relay:createTmallRelay({timeoutMs:20})});
 await assert.rejects(slow.invoke('snapshot',base),/超时/);
 assert.deepEqual(slow.bridge.sites(),[]);
 const failed=invoke('snapshot',base);
 await assert.rejects(failed,/断开/);
});

test('browser agent can search, select, click and release separate scoped Chrome tabs using the relay protocol',async()=>{
 const {bridge,poll,reply}=connect();
 const trace=[];
 const result=await runBrowserAgent({goal:'分析天猫花洒消费者的真实使用反馈'},{
  ...bridge,model:{id:'sample'},reviewQuery:'花洒',reviewMode:'tmall',
  modelCall:async(_,messages)=>{
   assert(!JSON.stringify(messages).includes('13912345678'));
   const {phase}=JSON.parse(messages[1].content);
   return {message:{content:JSON.stringify(phase==='browser_review_selection'?{ids:['t0']}:{action:'click',ref:'r0'})}};
  },
  invoke:async(...args)=>{
   const work=bridge.invoke(...args);
   const {request}=poll();
   assert(request);
   const {tool,args:input}=request;
   const {sessionId}=input;
   trace.push(tool);
   if(tool.endsWith('release'))reply(request,{released:true});
   else if(input.entryUrl===search)reply(request,{...page,sessionId,url:search,controls:[],tables:[[['商品标题','天猫链接'],['增压花洒',product]]]});
   else if(input.entryUrl===product)reply(request,{...page,sessionId});
   else reply(request,{...page,sessionId,snapshotId:'next',tables:reviews});
   return work;
  }
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(result.artifacts[0].evidence,product);
 assert.match(result.artifacts[0].body,/喷头漏水/);
 assert(!JSON.stringify(result).includes('13912345678'));
 assert.deepEqual(trace.map(name=>name.split('_').at(-1)),['snapshot','release','snapshot','action','release']);
});

test('Tmall distinguishes redirects and load failures from verification, without forwarding raw messages',async()=>{
 for(const [error,expected] of [
  ['天猫已跳转或商品不一致，请在原标签页完成登录或验证后重试。','已跳转'],
  ['天猫页面加载超时，请检查登录或验证。','加载超时'],
  ['请核对权限','授权'],
  ['需要登录','登录天猫'],
  ['需验证或访问受限','要求验证']
 ]){
  const {invoke,poll,reply}=connect();
  const work=invoke('snapshot',base);
  reply(poll().request,undefined,{error:error+' secret-field'});
  await assert.rejects(work,e=>e.message.includes(expected)&&!e.message.includes('secret-field'));
 }
});
