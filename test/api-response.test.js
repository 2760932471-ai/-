import test from 'node:test';
import assert from 'node:assert/strict';
import {requestAPI} from '../public/api-response.js';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';
const call=(response,options={})=>requestAPI('images/jobs/test/image',options,'workspace-test',async()=>response);

test('API preserves workspace and session headers and supports JSON and binary PNG responses',async()=>{
 const value=await requestAPI('images/jobs/test/image',{responseType:'image'},'workspace-test',async(url,init)=>{
  assert.equal(url,'/api/images/jobs/test/image');assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');
  assert.equal(init.headers.get('X-Workspace-ID'),'workspace-test');assert.equal(init.headers.get('Accept'),'image/png');
  assert.equal(init.responseType,undefined);
  return new Response(Buffer.from(png,'base64'),{headers:{'content-type':'image/png'}});
 });
 assert.equal(Buffer.from(await value.blob.arrayBuffer()).toString('base64'),png);
 assert.deepEqual(await call(Response.json({ok:true})),{ok:true});
 const legacy=await call(Response.json({mime:'image/png',base64:png}),{responseType:'image'});
 assert.equal(Buffer.from(await legacy.blob.arrayBuffer()).toString('base64'),png);
});

test('empty and truncated JSON responses have actionable errors instead of a raw parser exception',async()=>{
 await assert.rejects(()=>call(new Response('')),{code:'empty_response',status:200,retryable:true,message:/空内容/});
 await assert.rejects(()=>call(new Response('{"base64":')),{code:'invalid_json',status:200,retryable:true,message:/完整 JSON/});
});

test('login, gateway and file errors preserve their status without exposing gateway HTML',async()=>{
 await assert.rejects(()=>call(new Response('<html>private proxy diagnostics</html>',{status:502})),{status:502,retryable:true,message:/暂时不可用/});
 await assert.rejects(()=>call(new Response('',{status:401})),{status:401,retryable:false,message:/登录已失效/});
 await assert.rejects(()=>call(Response.json({error:'图片文件缺失，请恢复文件。'},{status:409}),{responseType:'image'}),{status:409,retryable:false,message:'图片文件缺失，请恢复文件。'});
 const redirected=new Response('<html>sign in</html>');Object.defineProperty(redirected,'redirected',{value:true});
 await assert.rejects(()=>call(redirected),{code:'redirected',retryable:false,message:/登录页/});
});

test('image requests reject incomplete PNG and never treat empty or HTML responses as an image',async()=>{
 await assert.rejects(()=>call(new Response(Buffer.from(png,'base64').subarray(0,40),{headers:{'content-type':'image/png'}}),{responseType:'image'}),{code:'incomplete_image',retryable:true});
 await assert.rejects(()=>call(new Response(''),{responseType:'image'}),{code:'empty_response'});
 await assert.rejects(()=>call(new Response('<html>sign in</html>'),{responseType:'image'}),{code:'invalid_json'});
 await assert.rejects(()=>call(Response.json({mime:'image/png',base64:'bad'}),{responseType:'image'}),/PNG 文件不完整/);
});

test('transport failures are reported without automatically repeating mutations',async()=>{
 let calls=0;
 await assert.rejects(()=>requestAPI('images/jobs',{method:'POST'},'default',async()=>{calls++;throw new TypeError('Failed to fetch');}),{code:'network_error',status:0});
 assert.equal(calls,1);
});
