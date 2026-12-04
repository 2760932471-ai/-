import test from 'node:test';
import assert from 'node:assert/strict';
import {createCdpPreviewControl} from '../public/flows.js';

function fixture(t){
 const storage=new Map();
 const page={hidden:false,querySelector:()=>true};
 for(const [name,value] of Object.entries({document:page,sessionStorage:{
  getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)
 }})){
  const previous=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,name,previous);else delete globalThis[name];});
 }
 const conditions=[{field:'tag',operator:'eq',value:'会员'}];
 const node={id:'step',runId:'run',status:'needs_input',capability:'cdp.preview'};
 const goal={id:'goal',version:1,flow:{nodes:[node],plan:{contract:{decision:{cdpPreview:{conditions}}}}}};
 const connector={id:'cdp',revision:2,scope:'audience.preview',enabled:true,provider:'browser',endpoint:'https://cdp.example/group',name:'公司 CDP'};
 const state={goals:[goal],goal:goal.id,view:'overview',connectors:{connectors:[connector]}};
 const calls=[];
 const runtime={paired:false,offline:false,reads:0,invalid:false};
 const control=()=>createCdpPreviewControl({
  state,currentWorkspace:()=>'default',render(){},esc:String,
  cdpReady:async()=>runtime.paired,
  previewCdp:async()=>{runtime.reads++;return {count:0,dataUpdatedAt:null,conditions,appliedRows:['标签=会员']};},
  act:async(kind,payload)=>{
   calls.push([kind,payload.requestId]);
   if(kind==='startCdpPreview')node.browserRequest={id:payload.requestId,connectionId:connector.id,connectionRevision:connector.revision,endpoint:connector.endpoint,conditions,expiresAt:new Date(Date.now()+60000).toISOString()};
   if(kind==='finishCdpPreview'){
    if(runtime.offline)throw Error('连接中断');
    if(runtime.invalid)throw Object.assign(Error('条件未通过核对'),{status:409});
    node.cdpReceipt=payload.receipt;node.status='succeeded';delete node.browserRequest;
   }
   if(kind==='failCdpPreview')delete node.browserRequest;
   return goal;
  }
 });
 return {control,runtime,calls,goal,node,state,page};
}

test('the active task runs an authorized CDP preview once and accepts zero people as a real result',async t=>{
 const {control,runtime,calls,goal,node,page}=fixture(t),ui=control();
 await ui.auto();
 runtime.paired=true;page.hidden=true;await ui.auto();
 assert.equal(calls.length,0);
 page.hidden=false;await Promise.all([ui.auto(),ui.auto()]);
 assert.deepEqual(calls.map(([kind])=>kind),['startCdpPreview','finishCdpPreview']);
 assert.equal(runtime.reads,1);
 assert.match(ui.evidence(goal,node),/0 人/);
 assert.match(ui.evidence(goal,node),/页面未提供/);
});

test('reloading after a lost receipt POST keeps the result and does not rerun the browser',async t=>{
 const {control,runtime,goal,node,calls}=fixture(t);
 runtime.offline=true;
 await assert.rejects(control().execute(goal,node),/连接中断/);
 runtime.offline=false;
 const reloaded=control();
 assert.match(reloaded.panel(goal,node),/重新提交回执/);
 await reloaded.execute(goal,node);
 assert.equal(runtime.reads,1);
 assert.deepEqual(calls.map(([kind])=>kind),['startCdpPreview','finishCdpPreview','finishCdpPreview']);
 assert.equal(new Set(calls.map(([,id])=>id)).size,1);
});

test('a rejected CDP receipt releases the claim and automatic scheduling waits for manual retry',async t=>{
 const {control,runtime,goal,node,calls}=fixture(t),ui=control();
 runtime.invalid=true;runtime.paired=true;
 await assert.rejects(ui.auto(),/条件未通过/);await ui.auto();
 assert.equal(runtime.reads,1);assert.equal(node.browserRequest,undefined);
 assert.equal(calls.at(-1)[0],'failCdpPreview');
 runtime.invalid=false;await ui.execute(goal,node);
 assert.equal(runtime.reads,2);assert.equal(node.status,'succeeded');
});
