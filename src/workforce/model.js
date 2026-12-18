import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {policyCandidates} from './routing-catalog.js';
import {orderedModels} from '../../public/model-routing.js';
import {callLocalCodex,codexEnvironment} from './codex-local.js';
import {validateDestination} from '../agents/registry.js';
export function validateModel(input,previous){
 const name=String(input.name||'').trim(),model=String(input.model||'').trim(),endpoint=String(input.endpoint||'').trim(),secretEnv=String(input.secretEnv||'').trim();
 if(/^gpt-image-/i.test(model))throw new Error('请通过「添加模型 → 图片模型」配置生图模型');
 const provider=input.provider||'api';if(!['api','codex-local'].includes(provider))throw new Error('不支持的模型接入方式');
 if(provider==='codex-local'){if(!name||name.length>80||model.length>120)throw new Error('请填写连接名称；模型标识可留空');if(previous&&input.revision!==previous.revision)throw new Error('模型配置已更新，请重新打开');const timeoutMs=Number(input.timeoutMs||120000);if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>300000)throw new Error('本机Codex超时范围为1000–300000毫秒');return {id:previous?.id,provider,name,model,endpoint:'',secretEnv:'',timeoutMs,revision:(previous?.revision||0)+1,lastTest:null};}
 if(!name||name.length>80||!model||model.length>120)throw new Error('请填写模型连接名称和模型标识');
 let u;try{u=new URL(endpoint);}catch{throw new Error('请填写完整的 HTTPS Chat Completions 接口地址');}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw new Error('模型接口必须使用无凭证和参数的 HTTPS 地址');
 if(!/^MODEL_SECRET_[A-Z0-9_]{1,60}$/.test(secretEnv))throw new Error('密钥引用须为 MODEL_SECRET_ 开头的服务器环境变量名');
 if(previous&&input.revision!==previous.revision)throw new Error('模型配置已更新，请重新打开');
 const timeoutMs=Number(input.timeoutMs??120000);if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>300000)throw new Error('超时需在1000–300000毫秒之间');
 return {id:previous?.id,provider,name,model,endpoint,secretEnv,timeoutMs,timeoutPolicy:2,revision:(previous?.revision||0)+1,lastTest:null};
}
// The old editor silently reset the first API configuration from 120s to 30s.
// Keep edited configurations, other hosts and newly selected 30s limits intact.
export function modelTimeout(model){
 if(!model.timeoutPolicy&&model.revision===1&&model.provider==='api'&&model.model==='gpt-6.3-astra'&&
    model.endpoint==='https://api.openai.com/v1/chat/completions'&&model.timeoutMs===30000)return 120000;
 return model.timeoutMs??120000;
}
export function publicModel(model){return {...model,...(model.provider==='codex-local'?{bridge:codexEnvironment()}:{}),credentialConfigured:model.provider==='codex-local'?process.env.ENABLE_CODEX_LOCAL==='1':!!process.env[model.secretEnv]};}
export function requireChatModel(data,id,expectedRevision){
 const model=data.models.find(config=>config.id===id);
 if(!model||model.enabled===false||/^gpt-image-/i.test(model.model))throw new Error('所选对话模型不存在或已停用，请重新选择');
 if(expectedRevision!==undefined&&model.revision!==expectedRevision)throw new Error('所选对话模型配置已改变，请重新选择后发送');
 if(!publicModel(model).credentialConfigured||model.lastTest?.status!=='succeeded'||model.lastTest.revision!==model.revision)throw new Error('所选对话模型尚未就绪，请检查连接并通过测试后重试');
 return model;
}
// Return only the selected role and display metadata. Credentials stay in the registry.
export function analysisRoute(data,taskModelId,need='reasoning'){
 const settings=data.flowSettings;
 const id=taskModelId||settings?.modelId;
 // A legacy user who explicitly saved an empty model selected rules only.
 const rules=settings?.routing==='rules'||(!settings?.routing&&settings?.modelId===null);
 const source=taskModelId?'task':id?'workspace':rules?'rules':'auto';
 const order=orderedModels(need,settings?.modelOrder),preferred=order[0];
 if(source==='rules')return {source,reason:'工作空间已选择基础组合'};
 const eligible=id?data.models.filter(m=>m.id===id):order.flatMap(name=>data.models.filter(m=>m.provider==='api'&&m.model===name));
 const {items:candidates,policyReason}=policyCandidates(data,eligible,need,!!id,item=>{
  try{return !!requireChatModel(data,item.id,item.revision);}catch{return false;}
 });
 for(const item of candidates){
  try{
   const m=requireChatModel(data,item.id);
   // Scope and task intent decide when to probe. Legacy manual planners
   // may still opt into the full cycle for broad, unspecified analyses.
   const framework=source==='auto'||source==='task'||settings?.framework===true;
   return {source,id:m.id,model:m.model||m.name,revision:m.revision,framework,need,
    ...(settings&&data.routingPolicy?{policyRevision:data.routingPolicy.revision}:{}),...(policyReason?{policyReason}:{}),
    ...(source==='auto'&&m.model!==preferred&&!policyReason?{fallbackReason:preferred+' 未就绪'}:{})};
  }catch{}
 }
 const label=id?'指定的分析模型':preferred;
 const enabled=candidates.filter(m=>m.enabled!==false&&!/^gpt-image-/i.test(m.model));
 const connected=enabled.filter(m=>publicModel(m).credentialConfigured);
 const reason=!candidates.length&&eligible.length?'路由目录未授权当前连接处理此类资料':!candidates.length?label+' 未配置，请在「AI 基础能力配置 → 模型」添加并测试':
  !enabled.length?label+' 已停用或不具备对话能力':
  !connected.length?label+(enabled[0].provider==='codex-local'?' 本机服务未启用':' 的服务端密钥未加载，请检查启动环境'):
  label+(connected.some(m=>m.lastTest?.status==='failed')?' 上次连接测试失败':' 当前配置尚未通过连接测试');
 return {source,reason};
}
// Keep negotiated compatibility local to this process and to one configured
// endpoint/model revision. A different provider or revised config probes anew.
const profiles=new Map();
const diagnosticCodes=new Set(['invalid_request_error','unsupported_parameter','unsupported_value','unknown_parameter','invalid_value','model_not_found','invalid_api_key','authentication_error','permission_denied','insufficient_quota','rate_limit_exceeded','context_length_exceeded']);
const diagnosticParams=new Set(['max_tokens','max_completion_tokens','model','messages','messages[0].role','messages.0.role','system','developer','tools','tool_choice','response_format','temperature','reasoning_effort','max_output_tokens']);
const modernModel=name=>/^(?:gpt-(?:[5-9]|[1-9]\d)(?:[.-]|$)|o[134](?:-|$))/i.test(name);
const probeMessages=[{role:'system',content:'这是连接与指令格式测试。请只返回一个 JSON 对象，包含 ok 且值为 true。不要调用工具。'},
 {role:'user',content:'{"request":"test_model_connection"}'}];

async function readResponse(response,limit,abort,{truncate=false}={}){
 if(!response.body)return '';
 const reader=response.body.getReader(),parts=[];
 let size=0;
 while(true){
  const {done,value}=await Promise.race([reader.read(),abort]);
  if(done)break;
  const part=Buffer.from(value);
  if(size+part.length>limit){
   reader.cancel().catch(()=>{});
   if(!truncate)throw responseError('oversize');
   return '';
  }
  parts.push(part);size+=part.length;
 }
 return Buffer.concat(parts).toString('utf8');
}
function jsonError(text){
 try{const data=JSON.parse(text);return data?.error&&typeof data.error==='object'?data.error:null;}
 catch{return null;}
}
function unsupportedParameter(error,field){
 if(!error)return false;
 if(error.param&&error.param!==field)return false;
 if(error.param===field&&['unsupported_parameter','unknown_parameter'].includes(error.code))return true;
 // Some compatible servers report the parameter only inside the message.
 // Recognize an explicit unsupported/unknown parameter statement, never a
 // generic 400, quota error, invalid value or unrelated request failure.
 const message=typeof error.message==='string'?error.message:'';
 const quoted="['\"`]?"+field+"['\"`]?";
 return new RegExp('(?:unsupported|unknown|unrecognized|unrecognised) (?:parameter|argument|field)[: \\t]*'+quoted+'(?:[ .,:;]|$)','i').test(message)||
  new RegExp(quoted+'(?: parameter)? (?:is |are )?not supported(?:[ .,:;]|$)','i').test(message);
}
function unsupportedSystemRole(error){
 if(!error||!['messages[0].role','messages.0.role','system'].includes(error.param))return false;
 const message=typeof error.message==='string'?error.message:'';
 return /\bsystem\b/i.test(message)&&/\bdeveloper\b/i.test(message)&&/(?:does not support|not supported|unsupported|use .*instead)/i.test(message);
}

// This projection is also used for injected transports. Only fixed fields can
// cross the task boundary, including when a gateway echoes the submitted text.
export function modelFailureInfo(error){
 const status=Number(error?.modelFailure?.httpStatus||/^模型服务 HTTP (\d{3})/.exec(error?.message)?.[1]);
 if(!Number.isInteger(status)||status<400||status>599)return;
 const detail=error.modelFailure;
 const code=diagnosticCodes.has(detail?.code)?detail.code:undefined;
 const param=diagnosticParams.has(detail?.param)?detail.param:undefined;
 const fatal=[400,401,403,404,405,422].includes(status)&&code!=='context_length_exceeded'&&!['tools','tool_choice'].includes(param);
 const hint=param==='max_tokens'||param==='max_completion_tokens'?'请检查模型接口支持的输出长度参数':
  code==='model_not_found'?'请检查模型标识及该接口的授权':
  code==='context_length_exceeded'?'输入超出上下文长度，请缩短资料后重试':
  param?.includes('role')?'请检查接口支持的消息角色':
  status===401?'请检查当前服务端密钥':status===403?'请检查模型权限':
  status===429?'服务限流或额度不足，请稍后重试':'请在模型配置中重新测试当前接口';
 return {httpStatus:status,fatal,...(code?{code}:{}),...(param?{param}:{}),hint};
}
function requestError(status,body,key){
 const source=jsonError(body);
 const code=diagnosticCodes.has(source?.code)?source.code:diagnosticCodes.has(source?.type)?source.type:undefined;
 const param=diagnosticParams.has(source?.param)?source.param:undefined;
 // Whitelisted metadata is sufficient for debugging incompatibility. Never
 // retain the provider's free-form message, request echo, URL or response body.
 const parts=[code,param].filter(value=>value&&!value.includes(key));
 const info=modelFailureInfo({modelFailure:{httpStatus:status,...(parts.includes(code)?{code}:{}),...(parts.includes(param)?{param}:{})}});
 if(!info)return new Error('模型服务未返回可用响应');
 const error=new Error('模型服务 HTTP '+status+(parts.length?' · '+parts.join(' · '):'')+'。'+info.hint);
 error.httpStatus=status;
 error.fatal=info.fatal;
 error.modelFailure=info;
 return error;
}
const finishReasons=new Set(['stop','length','content_filter','tool_calls','function_call']);
const failureLabels={
 timeout:'请求超时',network:'网络请求失败',resolution:'域名解析失败',
 host_not_allowed:'模型域名未获服务端 AGENT_ALLOWED_HOSTS 授权。请先核对模型服务商，确认可信后运行 node scripts/authorize-model-host.mjs，重启工作台并重新测试连接。',
 destination:'模型地址未通过公网检查。请核对 HTTPS 域名和 DNS，避免本机、内网或保留地址。修正后重启工作台并重新测试连接。',
 invalid_response:'响应正文不是有效 JSON',empty_body:'响应正文为空',empty_message:'模型返回空消息',
 invalid_message:'消息格式无效',invalid_tools:'工具调用格式无效',length:'输出额度耗尽，回复被截断',
 content_filter:'回复被过滤',refusal:'模型拒绝回答',secret_echo:'回复包含密钥，已拦截',oversize:'响应超过 256 KB',
 invalid_probe:'连接测试未返回指定 JSON',missing_key:'模型密钥未加载',api_error:'接口返回错误对象'
};
const stages=['config','resolve','headers','body','decode'];
const requestPattern=/^req_[a-zA-Z0-9_-]{8,80}$/;
const clientPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
// Never attach arbitrary headers, usage objects, provider text or thrown messages to a run.
export function modelTransportInfo(t){
 if(t?.protocol!=='chat_completions')return;
 const out={protocol:t.protocol};
 if(['max_tokens','max_completion_tokens'].includes(t.tokenParameter))out.tokenParameter=t.tokenParameter;
 if(['system','developer'].includes(t.instructionRole))out.instructionRole=t.instructionRole;
 if(t.reasoningEffort==='low')out.reasoningEffort='low';
 if(stages.includes(t.stage))out.stage=t.stage;
 if(finishReasons.has(t.finishReason))out.finishReason=t.finishReason;
 if(typeof t.failureCode==='string'&&Object.hasOwn(failureLabels,t.failureCode))out.failureCode=t.failureCode;
 if(typeof t.requestId==='string'&&requestPattern.test(t.requestId))out.requestId=t.requestId;
 if(typeof t.clientRequestId==='string'&&clientPattern.test(t.clientRequestId))out.clientRequestId=t.clientRequestId;
 for(const k of ['httpStatus','elapsedMs','headersMs','timeoutMs','maxOutputTokens','promptTokens','completionTokens','reasoningTokens','retries'])
  if(Number.isSafeInteger(t[k])&&t[k]>=0&&t[k]<=1e9)out[k]=t[k];
 return out;
}
export function modelFailureLabel(error){
 const info=modelFailureInfo(error);
 if(info)return ['HTTP '+info.httpStatus,info.code,info.param].filter(Boolean).join(' · ');
 const t=modelTransportInfo(error?.transport);
 if(t?.failureCode)return failureLabels[t.failureCode];
 return ['TimeoutError','AbortError'].includes(error?.name)?'请求超时':'未获得可用响应';
}
function responseError(code,message=failureLabels[code]){
 return Object.assign(new Error(message),{failureCode:code});
}

// The shared validator checks host permission before DNS and all addresses
// after DNS. Distinguish these stages without trusting resolver error text.
async function validateModelDestination(endpoint,resolve=lookup){
 const url=URL.parse(endpoint);
 if(!url||url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
    isIP(url.hostname.replace(/^\[|\]$/g,'')))throw responseError('destination');
 let failure='host_not_allowed';
 try{
  await validateDestination(endpoint,async(host,options)=>{
   failure='resolution';
   const records=await resolve(host,options);
   if(records?.length)failure='destination';
   return records;
  });
 }catch(error){
  if(['TimeoutError','AbortError'].includes(error?.name))throw error;
  throw responseError(failure);
 }
}

export async function callModel(model,messages,tools=[],options={}){
 if(model.provider==='codex-local')return callLocalCodex(model,messages,tools,options);
 const key=process.env[model.secretEnv];
 const meta={protocol:'chat_completions',timeoutMs:modelTimeout(model),stage:'config',retries:0};
 const start=Date.now();
 const signal=AbortSignal.timeout(meta.timeoutMs);
 try{
  if(!key)throw responseError('missing_key','模型密钥尚未配置：'+model.secretEnv);
  meta.stage='resolve';
  const abort=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  await Promise.race([validateModelDestination(model.endpoint,options.resolve),abort]);
  signal.throwIfAborted();
  const cacheId=JSON.stringify([model.id,model.endpoint,model.model,model.revision,model.secretEnv]);
  const cached=profiles.get(cacheId);
  let developer=cached?.developer||false;
  let field=cached?.field||(modernModel(model.model)?'max_completion_tokens':'max_tokens');
  const maxOutput=Number.isInteger(options.maxOutputTokens)?Math.max(256,Math.min(4000,options.maxOutputTokens)):1600;
  const testing=options.purpose==='model_test';
  const input=testing?probeMessages:messages;
  const selection=options.purpose==='supervisor'&&options.selectionAnalysis===true&&!tools.length;
  const astra=options.purpose==='supervisor'&&model.model==='gpt-6.3-astra';
  // Only opt in on the direct API. Gateways may expose this model name
  // without implementing reasoning_effort.
  let noEffort=cached?.noEffort||false;
  const lowEffort=selection&&astra&&new URL(model.endpoint).hostname==='api.openai.com';
  let response,tokenRetry=false;
  // Only explicit parameter refusals are retried. All attempts share the same deadline.
  for(let attempt=0;attempt<(lowEffort?4:3);attempt++){
   const payload=developer?input.map(m=>m.role==='system'?{...m,role:'developer'}:m):input;
   // This limit includes reasoning tokens. Reserve room for a structured answer
   // on supervisor calls without changing ordinary chat, probes or legacy APIs.
   const modern=field==='max_completion_tokens';
   const reserve=astra&&modern?(selection?(options.selectionLengthRetry?6144:5120):4096):0;
   const effort=lowEffort&&modern&&!noEffort?'low':undefined;
   Object.assign(meta,{stage:'headers',retries:attempt,tokenParameter:field,instructionRole:developer?'developer':'system',
    maxOutputTokens:maxOutput+reserve,reasoningEffort:effort,clientRequestId:crypto.randomUUID(),httpStatus:undefined,headersMs:undefined,requestId:undefined});
   const headers={'Content-Type':'application/json',Authorization:'Bearer '+key,'X-Client-Request-Id':meta.clientRequestId};
   const body=JSON.stringify({model:model.model,messages:payload,[field]:meta.maxOutputTokens,reasoning_effort:effort,...(tools.length?{tools,tool_choice:'auto'}:{})});
   options.onTransportAttempt?.(attempt+1,modelTransportInfo(meta));
   response=await Promise.race([(options.fetch||fetch)(model.endpoint,{method:'POST',redirect:'error',signal,headers,body}),abort]);
   const id=response.headers?.get?.('x-request-id');
   Object.assign(meta,{stage:'body',headersMs:Date.now()-start,httpStatus:response.status,requestId:id&&!id.includes(key)?id:undefined});
   if(response.ok)break;
   const text=await readResponse(response,32768,abort,{truncate:true});
   const detail=response.status===400?jsonError(text):null;
   if(effort&&(unsupportedParameter(detail,'reasoning_effort')||
     detail?.param==='reasoning_effort'&&['unsupported_value','invalid_value'].includes(detail.code))){
    options.onParameterRetry?.(modelTransportInfo(meta));
    noEffort=true;continue;
   }
   if(!tokenRetry&&unsupportedParameter(detail,field)){
    options.onParameterRetry?.(modelTransportInfo(meta));
    field=field==='max_tokens'?'max_completion_tokens':'max_tokens';tokenRetry=true;continue;
   }
   if(!developer&&input[0]?.role==='system'&&unsupportedSystemRole(detail)){
    options.onParameterRetry?.(modelTransportInfo(meta));
    developer=true;continue;
   }
   throw requestError(response.status,text,key);
  }
  const content=await readResponse(response,256000,abort);
  meta.stage='decode';
  if(!content.trim())throw responseError('empty_body');
  let data;try{data=JSON.parse(content);}catch{throw responseError('invalid_response','模型返回的不是有效JSON');}
  if(JSON.stringify(data).includes(key))throw responseError('secret_echo','模型响应包含密钥，已拒绝保存');
  if(data?.error)throw responseError('api_error');
  const choice=data?.choices?.[0],message=choice?.message,usage=data?.usage;
  Object.assign(meta,{finishReason:choice?.finish_reason,promptTokens:usage?.prompt_tokens,
   completionTokens:usage?.completion_tokens,reasoningTokens:usage?.completion_tokens_details?.reasoning_tokens});
  if(message?.refusal)throw responseError('refusal');
  if(['length','content_filter'].includes(meta.finishReason))throw responseError(meta.finishReason);
  if(!message||message.content!=null&&typeof message.content!=='string')throw responseError('invalid_message','模型未返回有效消息或工具调用');
  if(message.tool_calls&&(!Array.isArray(message.tool_calls)||message.tool_calls.length>4))throw responseError('invalid_tools','单轮工具调用超过4个或格式无效');
  if(!message.content?.trim()&&!message.tool_calls?.length)throw responseError('empty_message');
  if(testing){
   let probe;try{probe=JSON.parse(message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,''));}catch{}
   if(probe?.ok!==true||message.tool_calls?.length)throw responseError('invalid_probe','模型接口已响应，但未通过系统指令与 JSON 回复测试，请检查接口兼容性');
  }
  profiles.set(cacheId,{field,developer,noEffort});
  if(profiles.size>128)profiles.delete(profiles.keys().next().value);
  meta.elapsedMs=Date.now()-start;
  return {message:{role:'assistant',content:message.content||null,...(message.tool_calls?{tool_calls:message.tool_calls}:{})},usage:usage||null,
   transport:{...modelTransportInfo(meta),compatibilityRetry:meta.retries>0,...(testing?{systemInstruction:true,jsonReply:true}:{})}};
 }catch(error){
  const timedOut=signal.aborted||['TimeoutError','AbortError'].includes(error?.name);
  const http=modelFailureInfo(error);
  const code=timedOut?'timeout':error?.failureCode||(meta.stage==='resolve'?'resolution':'network');
  const safe=timedOut?new DOMException('请求超时','TimeoutError'):
   http||Object.hasOwn(failureLabels,error?.failureCode)?error:responseError(code);
  if(!http)meta.failureCode=code;
  meta.elapsedMs=Date.now()-start;
  safe.transport=modelTransportInfo(meta);
  throw safe;
 }
}
