import worker from '../../dist/server/index.js';
import assert from 'node:assert/strict';
export class Bucket{
 data=new Map();writes=0;
 async get(key){const obj=this.data.get(key);if(!obj)return null;const {etag,raw}=obj;return {etag,size:raw.length,json:async()=>JSON.parse(raw.toString()),text:async()=>raw.toString(),arrayBuffer:async()=>raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength)}}
 async put(key,value,{onlyIf:c}={}){
 const current=this.data.get(key)?.etag;
 if((c?.etagMatches&&current!==c.etagMatches)||(c?.etagDoesNotMatch==='*'&&current))return null;
 const etag=crypto.randomUUID();this.data.set(key,{raw:Buffer.from(value),etag});this.writes++;return {etag};
 }
}
export const BUCKET=new Bucket(),env={BUCKET};
export function send(path,{workspace='default',user='demo',method='GET',body,headers={},origin='https://test.site'}={}){
 return worker.fetch(new Request('https://test.site'+path,{method,body:body?JSON.stringify(body):undefined,headers:{'oai-authenticated-user-id':user,'x-workspace-id':workspace,origin,'content-type':'application/json',...headers}}),env,{})
}
export async function api(path,workspace='default',body,method=body?'POST':'GET',expected=200,user='demo'){
 const r=await send('/api/'+path,{workspace,user,method,body});
 const obj=await r.json();
 if(r.status!==expected)console.log(path,r.status,JSON.stringify(obj).slice(0,300));
 assert.equal(r.status,expected);
 return obj;
}
