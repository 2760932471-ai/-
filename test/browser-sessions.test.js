import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createBrowserService,checkBrowserStep} from '../src/browser/browser-sessions.js';
import {createPlatform} from '../src/platform.js';

const item='https://detail.tmall.com/item.htm?id=1234';
const message='使用一周后接口处渗水';
async function fixture(t){
 const root=await mkdtemp('/tmp/browser-sessions-');
 const launched=[],services=[];
 let now=Date.now();
 const openSession=async(site,{directory})=>{
  const file=directory+'/'+site+'.bin';
  const driver={
   site,authed:existsSync(file),closed:false,entry:null,
   async open(url){this.entry=url;},
   async login(){this.entry='login';},
   async landing(){this.entry='landing';},
   async frame(){return {image:'data:image/png;base64,dGVzdA==',host:'login.taobao.com',width:1100,height:780};},
   async input(input){
    if(input.kind==='click')this.authed=true;
    if(input.kind==='text')throw Error('private field '+input.text);
   },
   ...(site==='tmall'?{events:[],async pointer(phase,points){this.events.push({phase,points});}}:{}),
   async blocked(){return !this.authed;},
   async evaluate(){
    if(!this.authed)return {blocked:'请先登录',controls:[],tables:[]};
    if(this.entry===item)return {blocked:'',controls:[],tables:[[['评价内容','SKU','日期'],[message,'手持','2026-12-05']]]};
    return {blocked:'',controls:[],tables:[[['商品标题','天猫链接'],['手持花洒',item]]]};
   },
   async save(){assert(this.authed);await writeFile(file,'synthetic marker');},
   async close({discard}){assert(!this.closed);this.closed=true;if(!discard)await this.save();}
  };
  launched.push(driver);
  return driver;
 };
 function service(){
  const instance=createBrowserService({openSession,clock:()=>now});
  services.push(instance);
  return instance;
 }
 const server=service(),scope=server.forWorkspace(root);
 const exchange=(msg,owner='operator')=>scope.exchange(msg,{owner});
 t.after(async()=>{for(const s of services)await s.close();await rm(root,{recursive:true,force:true});});
 return {service,root,launched,server,scope,exchange,advance:()=>now+=301000};
}

test('takeover is workspace, site, owner and token bound; only explicit login persists',async t=>{
 const {server,service,root,scope,exchange,launched}=await fixture(t);
 const other=server.forWorkspace(root+'/other');
 const {sessionId}=await exchange({action:'start',site:'1688',entry:'landing'});
 assert.equal(launched[0].entry,'landing');
 const msg={action:'frame',site:'1688',sessionId};
 assert(!JSON.stringify(await exchange({action:'status'})).includes(sessionId));
 await assert.rejects(other.exchange(msg,{owner:'operator'}),/过期/);
 await assert.rejects(exchange(msg,'other-login'),/过期/);
 await assert.rejects(exchange({...msg,site:'tmall'}),/过期/);
 await assert.rejects(exchange({...msg,sessionId:'stale'}),/过期/);
 await assert.rejects(exchange({action:'start',site:'1688'}),/正在使用/);
 await assert.rejects(exchange({action:'start',site:'../'}),/不支持/);
 await assert.rejects(exchange({action:'clear',site:'1688'}),/正在使用/);
 assert.equal((await exchange(msg)).width,1100);
 await assert.rejects(exchange({...msg,action:'finish'}),/验证中/);
 await assert.rejects(exchange({...msg,action:'eval'}),/未知/);
 for(const input of [{kind:'click',x:-3,y:22},{kind:'text',text:'secret-test'},{kind:'key',key:'Control+Enter'},{kind:'open',url:'https://example.com'}])
  await assert.rejects(exchange({...msg,action:'input',input}),err=>!err.message.includes('secret-test'));
 await exchange({...msg,action:'input',input:{kind:'click',x:3,y:22}});
 assert((await exchange({...msg,action:'finish'})).saved);
 await assert.rejects(exchange(msg),/过期/);
 assert(launched[0].closed);
 assert.equal((await other.exchange({action:'status'},{owner:'operator'})).sites[0].state,'empty');
 assert.deepEqual(scope.reports().sites().map(s=>[s.name,s.loginRequired]),[['边界 BI',true],['达摩盘',true],['生意参谋',true]]);
 const restored=service().forWorkspace(root);
 const sites=(await restored.exchange({action:'status'},{owner:'operator'})).sites;
 assert.deepEqual(sites.map(s=>s.state),['saved','empty','empty','empty','empty']);
 const close=await exchange({action:'start',site:'1688'});
 assert(launched.at(-1).authed);
 assert.equal(launched.at(-1).entry,'login');
 await exchange({action:'cancel',site:'1688',sessionId:close.sessionId});
 assert.equal((await exchange({action:'status'})).sites[0].state,'saved');
 await exchange({action:'clear',site:'1688'});
 assert(!existsSync(root+'/browser-sessions/1688'));
});

test('cancel during frame and expiry release the live browser and cannot commit a session',async t=>{
 const {exchange,launched,advance}=await fixture(t);
 const {sessionId}=await exchange({action:'start',site:'tmall'});
 let ready;
 launched[0].frame=()=>new Promise(resolve=>{ready=resolve;});
 const picture=exchange({action:'frame',site:'tmall',sessionId});
 await exchange({action:'cancel',site:'tmall',sessionId});
 ready({width:8,height:8});
 await assert.rejects(picture,/过期/);
 assert(launched[0].closed);
 const second=await exchange({action:'start',site:'tmall'});
 advance();
 await assert.rejects(exchange({action:'frame',site:'tmall',sessionId:second.sessionId}),/过期/);
 assert(launched[1].closed);
 assert.equal((await exchange({action:'status'})).sites[1].state,'empty');
});

test('a live pointer is session and document bound, rejects interleaved input and releases after stale or missing events',async t=>{
 const {exchange,launched}=await fixture(t);
 const start=await exchange({action:'start',site:'tmall',includeFrame:true});
 assert.equal(start.livePointer,true);
 const driver=launched[0],point={x:55,y:72},input={kind:'pointer',id:randomUUID(),phase:'start',points:[point],seq:0};
 const request={site:'tmall',sessionId:start.sessionId,frameId:start.frame.frameId,action:'input'};
 const send=(extra={},fields={})=>exchange({...request,input:{...input,...extra},...fields});
 await assert.rejects(send({},{frameId:'old'}),/变化/);
 await assert.rejects(send({points:[{...point,x:-1}]}),/中断/);
 await send();
 assert.deepEqual(driver.events.at(-1),{phase:'start',points:[point]});
 await assert.rejects(send({phase:'move',seq:1,id:randomUUID()}),/结束/);
 await assert.rejects(send({kind:'click',...point}),/松开/);
 await assert.rejects(send({},{action:'finish'}),/松开/);
 await assert.rejects(send({phase:'move',seq:4}),/中断/);
 assert.equal(driver.events.at(-1).phase,'cancel');
 input.id=randomUUID();
 await send();
 const normal=driver.frame;
 driver.frame=async()=>({...await normal(),documentId:2});
 const interrupt=await send({phase:'move',seq:1},{includeFrame:true});
 assert.equal(interrupt.interrupted,true);
 assert.equal(driver.events.at(-1).phase,'cancel');
 await assert.rejects(send({phase:'end',seq:2}),/结束/);
 input.id=randomUUID();
 await send({},{frameId:interrupt.frame.frameId});
 await send({phase:'cancel',points:[]});
 assert.deepEqual(driver.events.slice(-2).map(e=>e.phase),['start','cancel']);
 await exchange({...request,action:'cancel'});
 assert(driver.closed);
});

test('parallel detail reads yield immediately to a challenge; no scheduler waits for human input', {timeout:2500},async t=>{
 const {scope,exchange,launched}=await fixture(t);
 const goal={id:randomUUID(),version:2},node={capability:'sourcing.1688',id:'pick',runId:randomUUID()};
 const result=await scope.run(goal,node,async()=>{
  await Promise.allSettled(['123','456','789'].map(id=>scope.supply.detail(id)));
  return {status:'needs_input'};
 });
 assert.equal(result.browserHandoff,'1688');
 assert.equal(launched.length,1);
 assert.equal(launched[0].closed,false);
 const pending=(await exchange({action:'status'})).sites[0];
 assert.equal(pending.state,'waiting');
 assert.equal(pending.goalId,goal.id);
 const binding={goalId:goal.id,version:2,nodeId:node.id,runId:node.runId};
 const task={...goal,mode:'flow',flow:{nodes:[{...node,status:'needs_input'}]}};
 assert.throws(()=>checkBrowserStep({...task,stage:'review'},'1688',binding));
 assert.throws(()=>checkBrowserStep({...task,flow:{nodes:[{...task.flow.nodes[0],failureKind:'budget'}]}},'1688',binding));
 const operator={owner:'admin',getGoal:()=>task};
 const lease=await scope.exchange({action:'start',site:'1688',...binding},operator);
 assert.equal(launched.length,1);
 const msg={sessionId:lease.sessionId,site:'1688'};
 await scope.exchange({...msg,action:'frame'},operator);
 task.flow.nodes[0].runId=randomUUID();
 await assert.rejects(scope.exchange({...msg,action:'finish'},operator),/步骤已变化/);
 await scope.exchange({...msg,action:'cancel'},operator);
 assert.equal(launched[0].closed,true);
 assert.throws(()=>checkBrowserStep(task,'1688',binding));
});

test('a Tmall search pauses on a live page, resumes only that run and reads the authenticated product after a restart',async t=>{
 const {service,root,scope,launched}=await fixture(t);
 const env='MODEL_SECRET_HANDOFF_FIXTURE',before=process.env[env];
 process.env[env]='fake';
 t.after(()=>{if(!before)delete process.env[env];else process.env[env]=before;});
 const calls=[];
 const modelCall=async(_,messages)=>{
  const reply=object=>({message:{content:JSON.stringify(object)}});
  if(messages.length===1)return reply('ok');
  const ctx=JSON.parse(messages[1].content);
  calls.push(ctx);
  switch(ctx.phase){
   case 'selection_dispatch':return reply({fit:'high',reason:'查阅评价',skills:[{id:'analysis.customer_feedback'}],reviewQuery:'花洒'});
   case 'browser_review_query':return reply({query:'花洒'});
   case 'browser_review_selection':return reply({ids:['t0']});
   case 'analysis.customer_feedback':return reply({findings:[{conclusion:'有渗水反馈',evidence:[{id:ctx.evidence[0].id,quote:message}]}]});
   default:throw Error('unexpected '+ctx.phase);
  }
 };
 const platform=await createPlatform(root,{agentBrowser:scope,modelCall,chromeForGoal:()=>assert.fail('extension should not be contacted')});
 const m=await platform.workforce.saveModel(null,{name:'test',model:'gpt-6.3-astra',provider:'api',secretEnv:env,endpoint:'https://model.example.com/v1/chat/completions'});
 await platform.workforce.testModel(m.id);
 await platform.pump();
 const task=await platform.create({requestId:randomUUID(),executionMode:'flow',text:'去天猫查花洒的买家评价，只做消费者洞察'});
 for(let i=0;i<5;i++)await platform.pump();
 const g=platform.goals()[0],step=g.flow.nodes[0];
 assert.equal(step.browserHandoff,'tmall',step.error);
 assert.equal(step.status,'needs_input');
 assert.equal(launched.length,1);
 const active=launched[0];
 assert(!active.closed);
 const api=msg=>platform.browserSession({site:'tmall',...msg},'fixture-operator');
 const binding={action:'start',goalId:task.id,version:g.version,nodeId:step.id,runId:step.runId};
 await assert.rejects(api({...binding,version:0}),/变化/);
 await assert.rejects(api({...binding,nodeId:'other'}),/变化/);
 const {sessionId}=await api(binding);
 assert.equal(launched.length,1);
 await api({action:'frame',sessionId});
 await api({action:'input',sessionId,input:{kind:'click',x:5,y:20}});
 const result=await api({action:'finish',sessionId});
 assert(result.resumed);
 assert(active.closed);
 await assert.rejects(api({action:'finish',sessionId}),/过期/);
 await platform.close();
 const restored=await createPlatform(root,{agentBrowser:service().forWorkspace(root),modelCall});
 for(let i=0;i<8;i++)await restored.pump();
 const done=restored.goals()[0];
 assert.equal(done.id,task.id);
 assert.equal(done.version,g.version);
 assert.equal(done.stage,'review',done.flow.nodes.map(n=>n.error).join(' '));
 assert.equal(done.flow.nodes[0].attempts,2);
 assert.equal(done.flow.nodes[0].browserHandoff,undefined);
 assert.equal(calls.filter(c=>c.phase==='selection_dispatch').length,1);
 assert(launched.some(d=>d.entry===item&&d.authed));
 assert(JSON.stringify(done.artifacts).includes(message));
 const trace=await readFile(root+'/platform.json','utf8')+JSON.stringify(calls);
 assert(!trace.includes(sessionId));
 assert.doesNotMatch(trace,/synthetic marker|data:image\/png;base64,dGVzdA==/);
});
