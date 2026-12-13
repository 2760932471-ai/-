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
 const timeoutMs=Number(input.timeoutMs||30000);if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>60000)throw new Error('超时需在1000–60000毫秒之间');
 return {id:previous?.id,provider,name,model,endpoint,secretEnv,timeoutMs,revision:(previous?.revision||0)+1,lastTest:null};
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
export function analysisRoute(data,taskModelId){
 const settings=data.flowSettings;
 const id=taskModelId||settings?.modelId;
 // A legacy user who explicitly saved an empty model selected rules only.
 const rules=settings?.routing==='rules'||(!settings?.routing&&settings?.modelId===null);
 const source=taskModelId?'task':id?'workspace':rules?'rules':'auto';
 const preferred='gpt-6.3-astra';
 if(source==='rules')return {source,reason:'工作空间已选择基础组合'};
 const candidates=id?data.models.filter(m=>m.id===id):data.models.filter(m=>m.provider==='api'&&m.model===preferred);
 for(const item of candidates){
  try{
   const m=requireChatModel(data,item.id);
   // Scope and task intent decide when to probe. Legacy manual planners
   // may still opt into the full cycle for broad, unspecified analyses.
   const framework=source==='auto'||source==='task'||settings?.framework===true;
   return {source,id:m.id,model:m.model||m.name,revision:m.revision,framework};
  }catch{}
 }
 const label=id?'指定的分析模型':preferred;
 const enabled=candidates.filter(m=>m.enabled!==false&&!/^gpt-image-/i.test(m.model));
 const connected=enabled.filter(m=>publicModel(m).credentialConfigured);
 const reason=!candidates.length?label+' 未配置，请在「AI 基础能力配置 → 模型」添加并测试':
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
   await reader.cancel();
   if(!truncate)throw new Error('模型响应超过256KB');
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
function unsupportedToken(error,field){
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
export async function callModel(model,messages,tools=[],options={}){
 if(model.provider==='codex-local')return callLocalCodex(model,messages,tools,options);
 const key=process.env[model.secretEnv];if(!key)throw new Error('模型密钥尚未配置：'+model.secretEnv);
 const signal=AbortSignal.timeout(model.timeoutMs),abort=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 await Promise.race([validateDestination(model.endpoint,options.resolve),abort]);signal.throwIfAborted();
 const cacheId=JSON.stringify([model.id,model.endpoint,model.model,model.revision,model.secretEnv]);
 const cached=profiles.get(cacheId);
 let developer=cached?.developer||false;
 let field=cached?.field||(modernModel(model.model)?'max_completion_tokens':'max_tokens');
 const maxOutput=Number.isInteger(options.maxOutputTokens)?Math.max(256,Math.min(4000,options.maxOutputTokens)):1600;
 const testing=options.purpose==='model_test';
 const input=testing?probeMessages:messages;
 let response,tokenRetry=false,roleRetry=false;
 // One retry per explicitly rejected field, all within the original deadline.
 for(let attempt=0;attempt<3;attempt++){
  const payload=developer?input.map(m=>m.role==='system'?{...m,role:'developer'}:m):input;
  response=await (options.fetch||fetch)(model.endpoint,{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({model:model.model,messages:payload,[field]:maxOutput,...(tools.length?{tools,tool_choice:'auto'}:{})})});
  if(response.ok)break;
  const body=await readResponse(response,32768,abort,{truncate:true});
  const detail=response.status===400?jsonError(body):null;
  if(!tokenRetry&&unsupportedToken(detail,field)){
   field=field==='max_tokens'?'max_completion_tokens':'max_tokens';tokenRetry=true;continue;
  }
  if(!developer&&input[0]?.role==='system'&&unsupportedSystemRole(detail)){
   developer=true;roleRetry=true;continue;
  }
  throw requestError(response.status,body,key);
 }
 const content=await readResponse(response,256000,abort);
 let data;try{data=JSON.parse(content);}catch{throw new Error('模型返回的不是有效JSON');}
 if(JSON.stringify(data).includes(key))throw new Error('模型响应包含密钥，已拒绝保存');
 const message=data.choices?.[0]?.message;if(!message||(!message.content&&!message.tool_calls?.length)||message.content&&typeof message.content!=='string')throw new Error('模型未返回有效消息或工具调用');
 if(message.tool_calls&&(!Array.isArray(message.tool_calls)||message.tool_calls.length>4))throw new Error('单轮工具调用超过4个或格式无效');
 if(testing){
  let probe;try{probe=JSON.parse(message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,''));}catch{}
  if(probe?.ok!==true||message.tool_calls?.length)throw new Error('模型接口已响应，但未通过系统指令与 JSON 回复测试，请检查接口兼容性');
 }
 profiles.set(cacheId,{field,developer});
 if(profiles.size>128)profiles.delete(profiles.keys().next().value);
 return {message:{role:'assistant',content:message.content||null,...(message.tool_calls?{tool_calls:message.tool_calls}:{})},usage:data.usage||null,
  transport:{protocol:'chat_completions',tokenParameter:field,instructionRole:developer?'developer':'system',compatibilityRetry:tokenRetry||roleRetry,retries:Number(tokenRetry)+Number(roleRetry),...(testing?{systemInstruction:true,jsonReply:true}:{})}};
}
