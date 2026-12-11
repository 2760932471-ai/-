import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {acceptedCdpPages,rejectedCdpPages} from './fixtures/cdp-page-urls.js';

const popup=await readFile(new URL('../browser-connector/pair.js',import.meta.url),'utf8');
async function pair(entryUrl){
 const nodes=new Map(),writes=[],scripts=[];
 const document={querySelector(selector){
  if(!nodes.has(selector))nodes.set(selector,{hidden:false,textContent:''});
  return nodes.get(selector);
 }};
 const chrome={
  tabs:{query:async()=>[{id:7,windowId:4}]},
  storage:{session:{get:async()=>({}),set:async(value)=>{writes.push(value);}}},
  scripting:{executeScript:async request=>{
   scripts.push(request);
   return [{documentId:'workspace-doc',result:{workspace:'demo',entryUrl,scope:'https://workbench.example/',secure:true}}];
  }}
 };
 runInNewContext(popup,{document,chrome,URL});
 await nodes.get('#pair-cdp').onclick();
 return {writes,scripts,status:nodes.get('#status').textContent};
}

test('extension pairs accepted static routes without altering the registered URL or authorizing a target',async()=>{
 for(const entryUrl of acceptedCdpPages){
  const result=await pair(entryUrl);
  assert.equal(result.writes.length,1,result.status);
  assert.equal(result.writes[0].cdpPair.entryUrl,entryUrl);
  assert.equal(result.writes[0].cdpPair.target,undefined);
  assert.equal(result.scripts.length,2);
  assert.equal(result.scripts[1].target.documentIds[0],'workspace-doc');
 }
});

test('extension rejects unsafe URLs before saving a pair or installing the bridge',async()=>{
 for(const [entryUrl,message] of rejectedCdpPages){
  const result=await pair(entryUrl);
  assert.equal(result.writes.length,0,entryUrl);
  assert.equal(result.scripts.length,1);
  assert.match(result.status,message);
 }
});
