import test from 'node:test';
import assert from 'node:assert/strict';
import {createTaskBrowser} from '../src/browser/task-browser.js';

const entry='https://detail.tmall.com/item.htm?id=1234';
function example(){
 let time=Date.now(),frames=0;
 const now=()=>time;
 const goal={id:'goal',version:1,mode:'flow',flow:{nodes:[{id:'node',runId:'r1'}]}};
 const target={goalId:goal.id,version:1,nodeId:'node',runId:'r1'};
 const context={target,visits:{}};
 const raw={
  async open(){},async scroll(){},async evaluate(){return {value:32};},
  async handoff(){},async close(){},
  async preview(){return {image:'pixels'+(++frames),host:'detail.tmall.com'};}
 };
 const monitor=createTaskBrowser(now);
 const read=(msg={})=>monitor.read({...target,...msg},goal);
 return {context,monitor,raw,goal,read,track:()=>monitor.track(context,'tmall',raw),advance:n=>time+=n};
}
test('viewer shows only the matching run, never drives the browser and drops finished frames after 30 seconds',async()=>{
 const {context,goal,track,advance,read}=example();
 const driver=track();
 await driver.open(entry);
 assert.deepEqual(context.visits,{tmall:1});
 const first=read();
 assert.equal(first.status,'reading');
 assert.equal(first.image,'pixels1');
 assert(!JSON.stringify(first).includes('1234'));
 assert.equal(read({knownFrame:first.frameId}).image,undefined);
 for(const query of [{version:2},{goalId:'elsewhere'}])assert.deepEqual(read(query),{status:'idle'});
 assert.deepEqual(await driver.evaluate(''),{value:32});
 assert.equal(read().image,'pixels1');
 advance(1200);await driver.scroll('down');
 assert.equal(read().image,'pixels2');
 await driver.close();
 assert.equal(read().status,'ended');
 advance(30001);
 assert.deepEqual(read(),{status:'idle'});
 const retry=track();
 await retry.open(entry);
 goal.flow.nodes[0].runId='new';
 assert.deepEqual(read(),{status:'idle'});
 await retry.close();
});

test('manual handoff, clearing a site, pause and workspace changes cannot expose a previous frame',async()=>{
 const {goal,track,monitor,read}=example();
 const driver=track();
 await driver.open(entry);
 assert.equal(read().image,'pixels1');
 assert.deepEqual(createTaskBrowser(Date.now).read({goalId:'goal',version:1},goal),{status:'idle'});
 await driver.handoff();await driver.close();
 assert.deepEqual(read(),{status:'idle'});
 const next=track();
 await next.open(entry);await next.close();
 monitor.clear('tmall');
 assert.deepEqual(read(),{status:'idle'});
 const last=track();
 await last.open(entry);
 goal.paused=true;
 assert.deepEqual(read(),{status:'idle'});
 await last.close();
});

test('preview failures cannot block evidence or publish an unexpected host',async()=>{
 const {track,read,raw}=example();
 for(const preview of [async()=>{throw Error('capture unavailable');},async()=>({host:'login.taobao.com',image:'login data'})]){
  raw.preview=preview;
  const driver=track();
  await driver.open(entry);
  assert.equal(read().image,undefined);
  assert.deepEqual(await driver.evaluate(''),{value:32});
  await driver.close();
 }
});
