import test from 'node:test';
import assert from 'node:assert/strict';
import {callModel,modelFailureInfo} from '../src/workforce/model.js';

const key='MODEL_SECRET_COMPAT_TEST';
const model={id:'astra-compat',model:'gpt-6.3-astra',endpoint:'https://model.example.com/v1/chat/completions',secretEnv:key,timeoutMs:1500,revision:2};
const messages=[{role:'system',content:'请核对证据'},{role:'user',content:'试验目标'}];
const answer=(s='{"ok":true}')=>Response.json({choices:[{message:{content:s}}]});
const error=(e,status=400)=>Response.json({error:e},{status});
function setup(t,respond){
 const old={AGENT_ALLOWED_HOSTS:process.env.AGENT_ALLOWED_HOSTS,[key]:process.env[key]};
 process.env[key]='secret-value-do-not-log';process.env.AGENT_ALLOWED_HOSTS='model.example.com';
 t.after(()=>{for(const [name,value] of Object.entries(old))if(value==null)delete process.env[name];else process.env[name]=value;});
 const bodies=[];
 return {bodies,run:(config=model,options={})=>callModel(config,messages,[],{
  resolve:async()=>[{address:'93.184.216.34'}],
  fetch:async(url,init)=>{
   assert.equal(init.redirect,'error');
   assert.equal(url,config.endpoint);
   bodies.push(JSON.parse(init.body));
   return respond(bodies.at(-1),bodies.length);
  },...options})};
}

test('modern endpoint negotiates only explicitly refused fields and remembers the successful profile by revision',async t=>{
 const {run,bodies}=setup(t,(body,index)=>{
  if(index===1)return error({code:'unsupported_parameter',param:'max_completion_tokens'});
  if(index===2)return error({code:'unsupported_value',param:'messages[0].role',message:'Unsupported role system, use developer instead'});
  return answer();
 });
 const result=await run(model,{purpose:'model_test'});
 assert.equal(result.transport.retries,2);
 assert.equal(result.transport.jsonReply,true);
 assert.equal(bodies[0].max_completion_tokens,1600);
 assert.equal(bodies[1].max_tokens,1600);
 assert.equal(bodies[2].messages[0].role,'developer');
 assert.equal(bodies[2].messages[1].role,'user');
 const next=await run();
 assert.equal(next.transport.compatibilityRetry,false);
 assert.equal(bodies[3].max_tokens,1600);
 assert.equal(bodies[3].messages[0].content,messages[0].content);
 assert.equal(messages[0].role,'system');
 await run({...model,revision:3});
 assert.equal(bodies[4].max_completion_tokens,1600);
 assert.equal(bodies[4].messages[0].role,'system');
});

test('a compatible legacy model may explicitly require max_completion_tokens',async t=>{
 const {run,bodies}=setup(t,(_,i)=>i===1?error({message:"Unsupported parameter: 'max_tokens' is not supported with this model."}):answer());
 await run({...model,model:'custom-gateway'});
 assert.equal(bodies.length,2);
 assert.equal(bodies[1].max_completion_tokens,1600);
});

test('client errors are classified without echoing vendor payloads or guessing on generic 400s',async t=>{
 const {run,bodies}=setup(t,()=>error({param:'model',type:'invalid_request_error',code:'secret-value-do-not-log',message:'secret-value-do-not-log user-input'}));
 await assert.rejects(run(),e=>{
  assert.equal(e.fatal,true);
  assert.equal(e.modelFailure.param,'model');
  assert.equal(e.modelFailure.code,'invalid_request_error');
  assert.doesNotMatch(e.message+JSON.stringify(e.modelFailure),/secret-value|user-input/);return true;
 });
 assert.equal(bodies.length,1);
 assert.equal(modelFailureInfo(new Error('模型服务 HTTP 503')).fatal,false);
 assert.equal(modelFailureInfo({modelFailure:{httpStatus:400,code:'context_length_exceeded'}}).fatal,false);
});

test('model connection test rejects empty or non-JSON chat acknowledgements',async t=>{
 const {run,bodies}=setup(t,()=>answer('收到'));
 await assert.rejects(run(model,{purpose:'model_test'}),/系统指令与 JSON/);
 assert.match(bodies[0].messages[0].content,/JSON/);
 assert.equal(bodies[0].messages.length,2);
});
