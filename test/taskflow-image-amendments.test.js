import {referencePng} from './helpers/image-reference.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
const offers=['101','202'].map((sku,i)=>({title:'露营灯 '+sku,price:12+i,terms:'元/件',url:'https://detail.1688.com/offer/'+sku+'.html'}));
async function fixture(t,{imageCall}={}){
 const dir=await mkdtemp('/tmp/amend-deliverables-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 let searches=0,charges=0;
 const opts={offerSearch:async()=>{searches++;return offers;},offerDetail:async sku=>({sku,photo:'https://cbu01.alicdn.com/img/ibank/'+sku+'.jpg',facts:['白色']}),
  photoDownload:async()=>referencePng,imageReady:()=>true,imageCall:async()=>{charges++;return imageCall?imageCall():{base64:png,width:1,height:1};}};
 const p=await createPlatform(dir,opts);
 await p.images.save({revision:0,enabled:true,provider:'codex_local'});
 const goal=await p.create({text:'在1688找露营灯，比较单件利润，预计售价50元，其他成本2元',executionMode:'flow',requestId:randomUUID()});
 const state=()=>p.goals().find(g=>g.id===goal.id);
 const send=(text,id=randomUUID())=>p.action(goal.id,{kind:'message',requestId:id,text});
 async function finish(){
  for(let i=0;i<25&&!['review','completed'].includes(state().stage);i++){await p.pump();await p.images.pump();}
  assert(['review','completed'].includes(state().stage),JSON.stringify(state().flow.nodes.map(n=>[n.id,n.status,n.error])));
 }
 await finish();
 return {p,goal,state,send,finish,searches:()=>searches,charges:()=>charges};
}

test('a new image amends the selected task; a question and a duplicate message do not incur charges',async t=>{
 const {state,send,finish,searches,charges}=await fixture(t);
 const first=state(),pick=first.flow.nodes.find(n=>n.capability==='sourcing.1688');
 await send('如果做主图，哪种构图好？');
 assert.equal(state().flow.nodes.filter(n=>n.capability==='image.main').length,0);
 assert.match(state().messages.at(-1).text,/背景|构图/);
 const id=randomUUID();
 await send('那帮我做个主图',id);
 await send('那帮我做个主图',id);
 assert.equal(state().text,first.text);assert.equal(state().version,first.version);
 assert.equal(state().flow.nodes.find(n=>n.capability==='sourcing.1688').runId,pick.runId);
 await finish();
 const image=state().flow.nodes.find(n=>n.capability==='image.main');
 assert.equal(image.preparation.candidate.sku,pick.selection.sku);
 assert.equal(charges(),1);assert.equal(searches(),1);
});

test('an explicit choice between two products waits for a concrete answer before opening a billable image',async t=>{
 const {state,send,finish,charges}=await fixture(t);
 await send('用第一款或者第二款做一张主图');
 assert.match(state().messages.at(-1).text,/哪一款/);
 assert.equal(state().flow.nodes.filter(n=>n.capability==='image.main').length,0);
 await send('选第二款');
 await finish();
 const image=state().flow.nodes.find(n=>n.capability==='image.main');
 assert.equal(image.preparation.candidate.sku,'202');assert.equal(charges(),1);
});

test('expanding a selected-product main image to both candidates reuses its original file and billing receipt',async t=>{
 const {state,send,finish,charges}=await fixture(t);
 await send('那帮我做个主图');await finish();
 const existing=state().flow.nodes.find(n=>n.capability==='image.main');
 await send('两款各一张主图');await finish();
 const images=state().flow.nodes.filter(n=>n.capability==='image.main');
 assert.deepEqual(images.map(n=>n.productOrdinal).sort(),[1,2]);
 const kept=images.find(n=>n.productOrdinal===1);
 assert.equal(kept.imageJobId,existing.imageJobId);assert.deepEqual(kept.artifactIds,existing.artifactIds);
 assert.equal(charges(),2);
});

test('a follow-up to a fully accepted task keeps its individual approvals and requires acceptance for the new image',async t=>{
 const {p,goal,state,send,finish}=await fixture(t);
 await acceptRequiredArtifacts(p,goal);
 assert.equal(state().stage,'completed');
 const accepted=state().artifacts.filter(f=>f.status==='accepted').map(f=>f.id);
 await send('那再给我做个主图');await finish();
 assert.equal(state().stage,'review');
 assert(accepted.every(id=>state().artifacts.find(f=>f.id===id)?.status==='accepted'));
 const image=state().flow.nodes.find(n=>n.capability==='image.main');
 assert.equal(state().artifacts.find(f=>f.id===image.artifactIds[0]).status,'draft');
});

test('two requested image files bind distinct products and editing only the second preserves acceptance of the first',async t=>{
 const {p,goal,state,send,finish,searches,charges}=await fixture(t);
 await send('给这两款各做一张主图，每款单独交付');
 await finish();
 const mains=()=>state().flow.nodes.filter(n=>n.capability==='image.main').sort((a,b)=>a.productOrdinal-b.productOrdinal);
 const [a,b]=mains();
 assert.deepEqual([a.preparation.candidate.sku,b.preparation.candidate.sku],['101','202']);
 const originalFile=state().artifacts.find(file=>file.id===a.artifactIds[0]);
 await p.action(goal.id,{kind:'artifact_review',expectedVersion:state().version,artifactId:originalFile.id,artifactRevision:originalFile.artifactRevision,decision:'accept'});
 await send('只把第二款主图的背景改成暖色');
 await finish();
 const [unchanged,revised]=mains();
 assert.equal(unchanged.imageJobId,a.imageJobId);assert.notEqual(revised.imageJobId,b.imageJobId);
 assert.match(revised.imageEdits.at(-1),/暖色/);
 assert.equal(state().artifacts.find(f=>f.id===originalFile.id).status,'accepted');
 assert.equal(charges(),3);assert.equal(searches(),1);
});

test('a cancellation removes a queued image without submitting it and applies a second-product profit revision in the same turn',async t=>{
 const {p,state,send,finish,charges}=await fixture(t);
 await send('两款各做一张主图');
 const mains=()=>state().flow.nodes.filter(n=>n.capability==='image.main');
 for(let i=0;i<10&&!mains().some(n=>n.status==='waiting_external');i++)await p.pump();
 assert(mains().some(n=>n.productOrdinal===1&&n.imageJobId));
 await send('第一款先别做主图，用第二款重算利润');
 await finish();
 assert.deepEqual(mains().map(n=>n.productOrdinal),[2]);
 assert.equal(charges(),1);
 assert(state().flow.nodes.some(n=>n.capability==='sourcing.product_profit'&&n.productOrdinal===2&&n.status==='succeeded'));
});

test('cancelling a dispatched image and then requesting it again preserves an unknown billing receipt',async t=>{
 let started,rejectCall;
 const dispatched=new Promise(resolve=>{started=resolve;});
 const reply=new Promise((_,reject)=>{rejectCall=reject;});
 const {p,state,send,charges}=await fixture(t,{imageCall:async()=>{started();return reply;}});
 await send('帮我做个主图');
 for(let i=0;i<6&&!state().flow.nodes.find(n=>n.capability==='image.main')?.imageJobId;i++)await p.pump();
 const before=state().flow.nodes.find(n=>n.capability==='image.main');
 const executing=p.images.pump();
 await dispatched;
 try{await send('主图先别做了');}finally{rejectCall(Object.assign(new Error('回执丢失'),{outcome:'unknown'}));}
 await executing;await p.pump();
 assert(!state().flow.nodes.some(n=>n.capability==='image.main'));
 await send('还是帮我做个主图');
 await p.pump();await p.images.pump();
 const restored=state().flow.nodes.find(n=>n.capability==='image.main');
 assert.equal(restored.status,'failed');assert.equal(restored.imageJobId,before.imageJobId);assert(restored.imageUnconfirmed);
 assert.equal(charges(),1);
});

test('a main image returned byte-for-byte from its product reference stays out of deliveries and requires an explicit paid retry',async t=>{
 let render=referencePng;
 const {p,state,send,charges,finish}=await fixture(t,{imageCall:async()=>({base64:render})});
 await send('帮我做个主图');
 for(let i=0;i<5;i++){await p.pump();await p.images.pump();}
 const n=state().flow.nodes.find(n=>n.capability==='image.main');
 assert.equal(n.status,'failed');assert.equal(n.failureKind,'invalid_result');assert.match(n.error,/原样返回/);
 assert.equal(charges(),1);assert(!state().artifacts.some(file=>file.imageJobId===n.imageJobId));
 const retry={kind:'retry',nodeId:n.id,expectedVersion:state().version,previousImageJob:n.imageJobId};
 await assert.rejects(p.action(state().id,retry),/费用/);
 render=png;await p.action(state().id,{...retry,confirmUnknown:true});await finish();
 assert.equal(charges(),2);assert.equal(state().flow.nodes.find(n=>n.capability==='image.main').status,'succeeded');
});
