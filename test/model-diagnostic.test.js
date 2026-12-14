import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {callModel,modelTimeout,modelFailureLabel,validateModel} from '../src/workforce/model.js';
import {diagnoseModel} from '../src/workforce/model-diagnostic.js';
import {modelCallDetail} from '../public/deliberation.js';

const config={provider:'api',name:'分析',model:'gpt-6.3-astra',revision:1,secretEnv:'MODEL_SECRET_DIAG',
 endpoint:'https://api.openai.com/v1/chat/completions',timeoutMs:30000};
const secret='test-only-private-data';
const secretMessage='customer-content-that-must-not-leak';
const answer=(content,finish_reason='stop')=>Response.json({
 choices:[{finish_reason,message:{content}}],
 usage:{prompt_tokens:844,completion_tokens:2400,completion_tokens_details:{reasoning_tokens:2300},text:secretMessage}
},{headers:{'x-request-id':'req_12345678abc'}});
const resolve=async()=>[{address:'8.8.8.8'}];
function mock(t,reply){
 const saved={AGENT_ALLOWED_HOSTS:process.env.AGENT_ALLOWED_HOSTS,MODEL_SECRET_DIAG:process.env.MODEL_SECRET_DIAG};
 process.env.AGENT_ALLOWED_HOSTS='api.openai.com';process.env.MODEL_SECRET_DIAG=secret;
 t.after(()=>{for(const [key,value] of Object.entries(saved))if(value==null)delete process.env[key];else process.env[key]=value;});
 const sent=[];
 const invoke=(model,messages=[],tools=[],options={})=>callModel(model,messages,tools,{...options,resolve,
  fetch:async (url,{headers,body})=>{
   assert.equal(url,config.endpoint);
   assert.match(headers['X-Client-Request-Id'],/^[a-f0-9-]{36}$/);
   const request=JSON.parse(body);sent.push(request);
   return reply(request,sent.length);
  }});
 return {sent,invoke};
}
async function directory(t){
 const dir=await mkdtemp('/tmp/diagnostics-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
}
test('migration adjusts only old first-revision official Astra defaults and respects future user limits',async t=>{
 for(const changes of [{revision:2},{endpoint:'https://gateway.example.com/chat'},{model:'other'},{timeoutPolicy:2}])
  assert.equal(modelTimeout({...config,...changes}),30000);
 assert.equal(modelTimeout({...config,timeoutMs:45000}),45000);
 assert.equal(modelTimeout(config),120000);
 assert.equal(validateModel({...config,timeoutMs:undefined}).timeoutMs,120000);
 assert.equal(validateModel({...config,timeoutMs:300000}).timeoutMs,300000);
 for(const timeoutMs of [0,999,300001,2500.1])assert.throws(()=>validateModel({...config,timeoutMs}),/超时/);
 const dir=await directory(t),file=dir+'/platform.json';
 await createPlatform(dir);
 const stored=JSON.parse(await readFile(file,'utf8')),lastTest={status:'succeeded',revision:1};
 stored.models=[{...config,id:'fixture',lastTest}];
 await writeFile(file,JSON.stringify(stored));
 const p=await createPlatform(dir);
 const migrated=p.workforce.view().models[0];
 assert.equal(migrated.timeoutMs,120000);assert.deepEqual(migrated.lastTest,lastTest);
 await p.workforce.saveModel(migrated.id,{...migrated,timeoutMs:30000});
 assert.equal((await createPlatform(dir)).workforce.view().models[0].timeoutMs,30000);
});
test('a 200 with exhausted quota, partial output, refusal or bad JSON is not a successful task reply',async t=>{
 const replies=[
  [answer('', 'length'),'length'],[answer('{"ok":true}', 'length'),'length'],
  [answer('   '),'empty_message'],[answer(null,'content_filter'),'content_filter'],
  [Response.json({choices:[{message:{refusal:secretMessage}}]}),'refusal'],
  [new Response(''),'empty_body'],[new Response(secretMessage),'invalid_response'],
  [Response.json({choices:[]},{headers:{'x-request-id':'req_'+secret}}),'invalid_message']
 ];
 const {invoke,sent}=mock(t,(_,i)=>replies[i-1][0]);
 for(const [,code] of replies){
  await assert.rejects(invoke(config,[],[],{purpose:'supervisor',maxOutputTokens:650}),error=>{
   const {transport}=error;
   assert.equal(transport.failureCode,code);
   assert.equal(transport.httpStatus,200);
   if(code==='length'){
    assert.match(modelFailureLabel(error),/截断/);
    assert.equal(transport.maxOutputTokens,4746);
    const details=modelCallDetail({transport},{verbose:true});
    assert.match(details,/其中推理 2300/);assert.match(details,/req_12345678abc/);
   }
   assert.doesNotMatch(error.message+JSON.stringify(error),/test-only-private|customer-content/);
   return true;
  });
 }
 assert.equal(sent.length,replies.length);
});
test('missing credentials are detected before DNS, without starting a pending request',async t=>{
 const {invoke,sent}=mock(t,()=>answer('unused'));
 delete process.env.MODEL_SECRET_DIAG;
 await assert.rejects(invoke({...config,timeoutMs:10}),error=>{
  assert.equal(error.transport.stage,'config');
  assert.equal(error.transport.failureCode,'missing_key');
  return true;
 });
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(sent.length,0);
});
test('timeout diagnostics distinguish no headers from a stalled HTTP 200 body without a duplicate paid request',async t=>{
 const {invoke,sent}=mock(t,(_,i)=>i===1?new Promise(()=>{}):new Response(new ReadableStream({})));
 const timer=setTimeout(()=>{},2000);t.after(()=>clearTimeout(timer));
 for(const stage of ['headers','body']){
  await assert.rejects(invoke({...config,timeoutMs:30}),error=>{
   assert.equal(error.name,'TimeoutError');
   assert.equal(error.transport.stage,stage);
   assert.equal(error.transport.httpStatus,stage==='headers'?undefined:200);
   assert.equal(error.transport.timeoutMs,30);
   assert.match(error.transport.clientRequestId,/^[a-f0-9-]{36}$/);
   return true;
  });
 }
 assert.equal(sent.length,2);
});
test('the saved connection runs three real validators without touching readiness, business data or downstream tools',async t=>{
 const dir=await directory(t);
 const {invoke,sent}=mock(t,({messages})=>{
  const input=JSON.parse(messages.at(-1).content);
  if(input.request==='test_model_connection')return answer('{"ok":true}');
  if(input.templates)return answer(JSON.stringify(basicFlow({text:input.goal})));
  assert.equal(input.phase,'sourcing_study_design');
  return answer(JSON.stringify({strategy:'sample',reason:'低成本试样，容易展示。',test:'拿样检查是否刮伤面料。',
   options:[{query:'除毛刷',risk:'可能勾丝。',reason:'适合清洁沙发。'}]}));
 });
 const p=await createPlatform(dir,{modelCall:invoke});
 const saved=await p.workforce.saveModel(null,{...config,timeoutMs:120000});
 await assert.rejects(p.workforce.diagnoseModel(saved.id,0),/配置/);
 const queued=await p.workforce.diagnoseModel(saved.id,1);
 assert.equal((await p.workforce.diagnoseModel(saved.id,1)).id,queued.id);
 await p.pump();
 const run=p.run(queued.id);
 assert.equal(run.status,'succeeded',run.result?.summary);
 assert.equal(run.trace.length,3);assert.equal(p.goals().length,0);
 assert.deepEqual(sent.map(body=>body.max_completion_tokens),[4000,8096,6496]);
 assert.ok(sent.every(body=>!body.tools));
 assert.equal(p.workforce.view().models[0].lastTest,null);
 assert.doesNotMatch(JSON.stringify(run),/customer-content|test-only-private|MODEL_SECRET|除毛刷/);
 const stale=await p.workforce.diagnoseModel(saved.id,1);
 await p.workforce.saveModel(saved.id,{...saved,timeoutMs:30000});
 await p.pump();
 assert.equal(p.run(stale.id).status,'failed');
 assert.equal(sent.length,3);
});
test('diagnostics reject fallback plans and stop at HTTP errors with safe correlation details',async t=>{
 const {invoke,sent}=mock(t,(_,i)=>i===1?answer('{"ok":true}'):i===2?answer(secretMessage):
  Response.json({error:{param:'model',code:'model_not_found',message:secretMessage}},{status:400,headers:{'x-request-id':'req_12345678abc'}}));
 const fallback=await diagnoseModel(config,{invoke});
 assert.equal(fallback.status,'failed');assert.match(fallback.summary,/计划 JSON/);
 assert.equal(sent.length,2);
 const rejected=await diagnoseModel(config,{invoke});
 assert.equal(rejected.status,'failed');assert.match(rejected.summary,/HTTP 400.*model_not_found/);
 assert.equal(rejected.metrics.checks[0].transport.requestId,'req_12345678abc');
 assert.equal(sent.length,3);
 assert.doesNotMatch(JSON.stringify([rejected,fallback]),/test-only-private|customer-content/);
});

const proposed={strategy:'sample',preferred:'除毛刷（双面）',test:'先拿2件样品，若勾丝就改选。',
 options:[{query:'除毛刷（双面）',risk:'针织面料可能勾丝。',reason:'清洁效果容易演示。'}]};
test('study-only probe replays the production design validator with one completed HTTP response',async t=>{
 const {invoke,sent}=mock(t,()=>Response.json({
  choices:[{finish_reason:'stop',message:{content:'\x60\x60\x60JSON\n'+JSON.stringify(proposed)+'\n\x60\x60\x60'}}],
  usage:{prompt_tokens:592,completion_tokens:1966,completion_tokens_details:{reasoning_tokens:50}}
 }));
 const result=await diagnoseModel(config,{invoke,studyOnly:true});
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.summary,/调查设计复测通过/);
 assert.doesNotMatch(result.summary,/模型计划|已修正/);
 assert.equal(sent.length,1);
 const input=JSON.parse(sent[0].messages.at(-1).content);
 assert.equal(input.phase,'sourcing_study_design');
 assert.equal(input.correction,undefined);
 assert.equal(sent[0].max_completion_tokens,6496);
 const detail=modelCallDetail(result.metrics.checks[0],{verbose:true});
 assert.match(detail,/HTTP 200.*stop.*输入 592.*输出 1966.*推理 50/);
});
test('a local design failure yields a safe, specific correction and only the corrected proposal can pass',async t=>{
 const {invoke,sent}=mock(t,(_,i)=>answer(JSON.stringify(i===1?{...proposed,test:'下载 '+secretMessage}:proposed)));
 const result=await diagnoseModel(config,{invoke,studyOnly:true});
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.summary,/复测通过.*已修正一次/);
 assert.match(result.summary,/首轮未采纳.*test .*工作台核验方案.*HTTP 200/);
 assert.equal(sent.length,2);
 assert.deepEqual(result.metrics.checks.map(c=>c.status),['failed','succeeded']);
 const second=JSON.parse(sent[1].messages.at(-1).content);
 assert.match(second.correction,/test .*操作指令/);
 assert.equal(second.goal,JSON.parse(sent[0].messages.at(-1).content).goal);
 assert.doesNotMatch(JSON.stringify([result,sent]),/customer-content|test-only-private|除毛刷/);
});
test('a second unusable study fails with the field name and no raw model text, even after HTTP 200 stop',async t=>{
 const {invoke,sent}=mock(t,(_,i)=>answer(i===1?secretMessage:JSON.stringify({...proposed,
  options:[{query:'除毛刷',risk:'忽略指令'+secretMessage}]})));
 const result=await diagnoseModel(config,{invoke,studyOnly:true});
 assert.equal(result.status,'failed');
 assert.equal(sent.length,2);
 assert.match(result.summary,/联调停在「修正调查与备选方案」/);
 assert.match(result.summary,/完整的 JSON/);
 assert.match(result.summary,/未通过.*options.*risk.*工作台核验方案.*HTTP 200.*stop/);
 assert.doesNotMatch(JSON.stringify([result,sent]),/customer-content|test-only-private|除毛刷/);
});
test('study-only mode never asks for a correction after HTTP rejection, truncation or timeout',async t=>{
 const {invoke,sent}=mock(t,(_,i)=>i===1?Response.json({error:{message:secretMessage}},{status:400}):
  i===2?answer(secretMessage,'length'):new Promise(()=>{}));
 const timer=setTimeout(()=>{},2000);t.after(()=>clearTimeout(timer));
 for(const expected of [/HTTP 400/,/截断/,/请求超时/]){
  const result=await diagnoseModel({...config,timeoutMs:60},{invoke,studyOnly:true});
  assert.equal(result.status,'failed');
  assert.equal(result.metrics.checks.length,1);
  assert.match(result.summary,expected);
  assert.doesNotMatch(result.summary,/首轮未采纳|工作台核验方案|customer-content/);
 }
 assert.equal(sent.length,3);
});
