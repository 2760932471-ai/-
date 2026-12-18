import test from 'node:test';
import assert from 'node:assert/strict';
import {callModel,modelFailureInfo,modelFailureLabel,modelTransportInfo} from '../src/workforce/model.js';

const key='MODEL_SECRET_DESTINATION';
const model={model:'gpt-6.3-astra',secretEnv:key,endpoint:'https://private-name.example/v1/chat/completions',timeoutMs:2000};
const hidden='test-private-value';
const publicRecord={address:'93.184.216.34'};
function setup(t,hosts){
 const old={AGENT_ALLOWED_HOSTS:process.env.AGENT_ALLOWED_HOSTS,[key]:process.env[key]};
 process.env[key]=hidden;
 process.env.AGENT_ALLOWED_HOSTS=hosts;
 t.after(()=>{for(const [name,value] of Object.entries(old))if(value===undefined)delete process.env[name];else process.env[name]=value;});
 const attempts=[];
 const invoke=(resolve,config=model)=>callModel(config,[{role:'user',content:'private-message'}],[],{
  resolve,fetch:async()=>{attempts.push('fetch');return Response.json({choices:[{message:{content:'ok'}}]});},
  onTransportAttempt:()=>attempts.push('attempt'),onParameterRetry:()=>attempts.push('retry')
 });
 return {attempts,invoke};
}
function blocked(code,pattern){
 return error=>{
  const transport=modelTransportInfo(error.transport);
  assert.equal(transport.failureCode,code);
  assert.equal(transport.stage,'resolve');
  assert.equal(transport.retries,0);
  assert.equal(transport.httpStatus,undefined);
  assert.equal(transport.clientRequestId,undefined);
  assert.equal(modelFailureInfo(error),undefined);
  assert.match(modelFailureLabel(error),pattern);
  assert.doesNotMatch(error.message+JSON.stringify(error)+modelFailureLabel(error),/private-name|test-private-value|MODEL_SECRET|private-message|https?:|127\.0\.0\.1/);
  if(code!=='host_not_allowed')assert.doesNotMatch(error.message,/authorize-model-host|AGENT_ALLOWED_HOSTS/);
  return true;
 };
}

test('未授权的模型域名只提示人工核对与授权，不解析、不调用、不代写授权',async t=>{
 const {invoke,attempts}=setup(t,'other.example,private-name.example.net');
 let lookups=0;
 const resolve=async()=>{lookups++;return [publicRecord];};
 await assert.rejects(invoke(resolve),blocked('host_not_allowed',/AGENT_ALLOWED_HOSTS.*node scripts\/authorize-model-host\.mjs.*重启.*重新测试/));
 assert.equal(process.env.AGENT_ALLOWED_HOSTS,'other.example,private-name.example.net');
 assert.equal(lookups,0);
 assert.deepEqual(attempts,[]);
 process.env.AGENT_ALLOWED_HOSTS='other.example, PRIVATE-NAME.EXAMPLE ';
 assert.equal((await invoke(resolve)).message.content,'ok');
 assert.equal(lookups,1);
 assert.deepEqual(attempts,['attempt','fetch']);
});

test('授权域名返回内网地址或混合记录时仍禁止发送，不提示扩大授权',async t=>{
 const {invoke,attempts}=setup(t,'private-name.example');
 for(const address of ['127.0.0.1','10.1.2.3','::1']){
  await assert.rejects(invoke(async()=>[publicRecord,{address}]),blocked('destination',/公网.*内网.*重启.*重新测试/));
 }
 for(const endpoint of ['https://127.0.0.1/test-private-value','https://[::1]/','https://private-name.example/?test-private-value']){
  await assert.rejects(invoke(async()=>[publicRecord],{...model,endpoint}),blocked('destination',/公网/));
 }
 assert.deepEqual(attempts,[]);
});

test('解析器异常不使用错误原文推断缺少授权，超时及解析失败保持原有分类',async t=>{
 const {invoke,attempts}=setup(t,'private-name.example');
 const echo='AGENT_ALLOWED_HOSTS 内网 '+hidden+' '+model.endpoint;
 await assert.rejects(invoke(async()=>{throw Object.assign(Error(echo),{failureCode:'host_not_allowed'});}),blocked('resolution',/域名解析失败/));
 await assert.rejects(invoke(async()=>[]),blocked('resolution',/域名解析失败/));
 await assert.rejects(invoke(async()=>{throw new DOMException(echo,'TimeoutError');}),blocked('timeout',/超时/));
 assert.deepEqual(attempts,[]);
});
