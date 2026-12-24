import test from 'node:test';
import assert from 'node:assert/strict';
import {callModel} from '../src/workforce/model.js';
import {generateImage,testImageConnection} from '../src/image-transport.js';
import {fetchPublicPage} from '../src/public-web-transport.js';
import {validateDestination,invokeAgent} from '../src/agents/registry.js';
import {requireAllowedHost, publicAddress} from '../src/site-http.js';
import {requestIntegration} from '../src/integration-transport.js';

process.env.AGENT_ALLOWED_HOSTS=' api.openai.com , GENERATIVELANGUAGE.GOOGLEAPIS.COM,127.0.0.1,localhost,tracker.internal,evil.example.test,[::1]';
process.env.MODEL_SECRET_FAKE='test.only.synthetic.123';
process.env.IMAGE_SECRET_FAKE='test.only.synthetic.456';
globalThis.fetch=async()=>{throw Error('test attempted a network connection')};
const model={id:'chat',name:'Demo',model:'gpt-demo',endpoint:'https://api.openai.com/v1/chat/completions',secretEnv:'MODEL_SECRET_FAKE',timeoutMs:1800};
const picture={id:'a',model:'fixture-png',endpoint:'https://api.openai.com/v1',secretEnv:'IMAGE_SECRET_FAKE',provider:'openai'};
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+s3ioAAAAASUVORK5CYII=';
test('exact host, HTTPS and public destination required, custom asset allowlists only narrow',async()=>{
 for(const url of ['http://api.openai.com','https://api.openai.com:8443','https://api.openai.com.evil.net','https://api.openai.com@sub.example.com','https://name@api.openai.com','https://127.0.0.1','https://[::1]','https://localhost','https://tracker.internal','https://evil.example.test','https://api.openai.com.']){
  assert.throws(()=>requireAllowedHost(url),/AGENT_ALLOWED_HOSTS/);
 }
 await assert.rejects(validateDestination('https://assets.example.com',undefined,['assets.example.com']),/AGENT_ALLOWED_HOSTS/);
 await assert.rejects(validateDestination('https://api.openai.com?v=123'),/地址/);
 assert.equal((await validateDestination('https://api.openai.com')).hostname,'api.openai.com');
 for(const address of ['::1','10.0.0.1','169.254.0.1','203.0.113.1','2001:db8::1','192.168.3.2','::ffff:127.0.0.1'])assert.equal(publicAddress(address),false,address);
 for(const address of ['93.184.216.34','2606:4700:4700::1111'])assert.equal(publicAddress(address),true,address);
});
test('chat completion on Worker without Node DNS, sanitize credentials, reject denied hosts before dispatch',async()=>{
 let calls=0;
 const invoke=(extra={},content='ok')=>callModel({...model,...extra},[{role:'user',content:'sample'}],[],{fetch:async(url,init)=>{
  calls++;assert.equal(url,model.endpoint);assert.equal(init.redirect,'error');
  assert.equal(init.headers.Authorization,'Bearer test.only.synthetic.123');
  return Response.json({choices:[{message:{content}}]});
 }});
 assert.equal((await invoke()).message.content,'ok');
 await assert.rejects(invoke({endpoint:'https://foo.example.com'}),e=>e.transport.failureCode==='host_not_allowed');
 await assert.rejects(invoke({secretEnv:'MODEL_SECRET_MISSING'}),e=>e.transport.failureCode==='missing_key');
 assert.equal(calls,1);
 await assert.rejects(invoke({},'test.only.synthetic.123'),e=>!JSON.stringify(e).includes('test.only.synthetic.123')&&e.transport.failureCode==='secret_echo');
});
test('image models, no image request before authorization, upload and valid output handling',async()=>{
 let calls=0;
 const fetch=async(url,opts)=>{
  calls++;assert.equal(opts.redirect,'error');
  if(url.endsWith('/models'))return Response.json({data:[{id:'fixture-png'}]});
  if(url.endsWith(':generateContent')){
   assert.equal(opts.headers['x-goog-api-key'],'test.only.synthetic.456');
   return Response.json({candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:image}}]}}]});
  }
  assert.equal(opts.headers.Authorization,'Bearer test.only.synthetic.456');
  return Response.json({data:[{b64_json:image}]});
 };
 const input={prompt:'demo',size:'1024x1024'};
 assert.equal((await testImageConnection(picture,{fetch})).model,picture.model);
 assert.equal((await generateImage(picture,input,{fetch})).width,1);
 assert.equal((await generateImage({...picture,provider:'gemini',endpoint:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-demo'},input,{fetch})).height,1);
 await assert.rejects(generateImage({...picture,endpoint:'https://foo.example.com'},input,{fetch}));assert.equal(calls,3);
});
test('agent, connectors and DNS guard when explicit resolver is provided',async()=>{
 const endpoint='https://api.openai.com/v1/demo',agent={id:'demo',enabled:true,timeoutMs:1200,adapter:'http',endpoint};
 const run=await invokeAgent(agent,{}, {fetch:async()=>Response.json({status:'succeeded',summary:'good',artifacts:[{title:'project',body:'demo',evidence:'test'}],missing:[]})});
 assert.equal(run.summary,'good');
 const reply=await requestIntegration(endpoint,{},{fetch:async()=>Response.json({status:'ok'})});assert.equal(reply.value.status,'ok');
 await assert.rejects(validateDestination(endpoint,async()=>[{address:'93.184.216.34'},{address:'10.0.0.1'}]),/内网/);
});
test('read pages only after checking each target, reject blocked redirects and oversized output',async t=>{
 let attempts=0;
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  attempts++;assert.equal(options.redirect,'manual');
  if(url.endsWith('redirect'))return new Response(null,{status:302,headers:{Location:'https://disallowed.example.com'}});
  return new Response(url.endsWith('huge')?'a'.repeat(1500001):'test-page',{headers:{'content-type':'text/plain; charset=utf-8'}});
 });
 assert.equal((await fetchPublicPage('https://api.openai.com/fixture')).text,'test-page');
 await assert.rejects(fetchPublicPage('https://api.openai.com/redirect'),/AGENT_ALLOWED_HOSTS/);
 await assert.rejects(fetchPublicPage('https://api.openai.com/huge'),/大小/);
 assert.equal(attempts,3);
});
