import {createHash} from 'node:crypto';
import {requestIntegration} from './integration-transport.js';

const protocols = new Set(['2024-11-05', '2025-03-26', '2025-06-18']);
export const toolFingerprint = tool => createHash('sha256').update(JSON.stringify({name:tool.name,inputSchema:tool.inputSchema,outputSchema:tool.outputSchema,annotations:tool.annotations})).digest('hex');
export const connectorToolId = (connectorId, name) => 'connector_tool_' + createHash('sha256').update(connectorId+'\n'+name).digest('hex').slice(0,32);

export function normalizeMcpTool(tool, connectorId, previous) {
 if (!tool || typeof tool.name !== 'string' || !/^[a-zA-Z0-9_.:/-]{1,128}$/.test(tool.name)) throw new Error('MCP 工具名称格式无效');
 if (!tool.inputSchema || typeof tool.inputSchema !== 'object' || Array.isArray(tool.inputSchema) || tool.inputSchema.type !== 'object') throw new Error('MCP 工具缺少有效的对象输入结构');
 if (tool.outputSchema!==undefined&&(!tool.outputSchema||typeof tool.outputSchema!=='object'||Array.isArray(tool.outputSchema))) throw new Error('MCP 工具声明了无效的输出结构');
 if (JSON.stringify(tool).length > 32000) throw new Error('MCP 工具定义超过大小限制');
 const readOnly = tool.annotations?.readOnlyHint === true && tool.annotations?.destructiveHint !== true;
 return {id:connectorToolId(connectorId,tool.name),name:tool.name,description:String(tool.description||tool.title||tool.name).slice(0,2000),inputSchema:structuredClone(tool.inputSchema),...(tool.outputSchema?{outputSchema:structuredClone(tool.outputSchema)}:{}),annotations:structuredClone(tool.annotations||{}),readOnly,enabled:readOnly&&previous?.enabled===true&&previous.fingerprint===toolFingerprint(tool),blockedReason:readOnly?'':'工具未明确声明只读，或包含写入行为，不能自动调度',fingerprint:toolFingerprint(tool)};
}

/** Each operation creates its own session. No session or credential is shared across workspaces. */
export async function connectMcp(config,{request=requestIntegration}={}) {
 let sequence=0,headers={};
 const rpc=async(method,params)=>{
  const id=++sequence;
  const result=await request(config.endpoint,{jsonrpc:'2.0',id,method,params},{secretEnv:config.secretEnv,headers,timeoutMs:config.timeoutMs||20000});
  if(result.value?.jsonrpc!=='2.0'||result.value?.id!==id||result.value.error||!result.value.result)throw new Error('MCP '+method+' 未返回匹配的有效结果');
  return result;
 };
 const initialized=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'ai-digital-workbench',version:'0.57.12'}});
 const version=initialized.value.result.protocolVersion;
 if(!protocols.has(version))throw new Error('MCP 服务返回不支持的协议版本');
 if(!initialized.value.result.capabilities?.tools)throw new Error('MCP 服务未声明工具能力');
 const session=initialized.session;
 if(session&&(typeof session!=='string'||session.length>1024||!/^[\x21-\x7e]+$/.test(session)))throw new Error('MCP 会话标识无效');
 headers={'MCP-Protocol-Version':version,...(session?{'Mcp-Session-Id':session}:{})};
 await request(config.endpoint,{jsonrpc:'2.0',method:'notifications/initialized'},{secretEnv:config.secretEnv,headers,allowEmpty:true,timeoutMs:config.timeoutMs||20000});
 async function listTools(){
  const tools=[],names=new Set(),cursors=new Set();let cursor;
  for(let page=0;page<20;page++){
   const {value}=await rpc('tools/list',cursor?{cursor}:{}),result=value.result;
   if(!Array.isArray(result.tools))throw new Error('MCP 未返回工具列表');
   for(const tool of result.tools){if(names.has(tool?.name))throw new Error('MCP 工具名称重复');names.add(tool?.name);tools.push(tool);}
   if(tools.length>200)throw new Error('MCP 工具超过 200 个，请在服务端缩小范围');
   if(!result.nextCursor)return tools;
   cursor=result.nextCursor;
   if(typeof cursor!=='string'||cursor.length>4000||cursors.has(cursor))throw new Error('MCP 工具分页游标无效');
   cursors.add(cursor);
  }
  throw new Error('MCP 工具分页超过限制');
 }
 async function callTool(name,args){
  const {value}=await rpc('tools/call',{name,arguments:args});
  if(value.result.isError)throw new Error('MCP 工具执行失败，未采用返回内容');
  return value.result;
 }
 return {listTools,callTool};
}

const supportedOutputKeywords=new Set(['type','properties','required','additionalProperties','items','minItems','maxItems','enum','const','minimum','maximum','minLength','maxLength','allOf','anyOf','oneOf','$ref','$defs','definitions','$schema','$comment','title','description','default','examples','readOnly','writeOnly','deprecated']);

function checkOutputSchema(schema,root=schema,depth=0){
 if(typeof schema==='boolean')return;
 if(!schema||typeof schema!=='object'||Array.isArray(schema)||depth>30)throw new Error('MCP 输出结构无效或过于复杂');
 if(Object.keys(schema).some(key=>!supportedOutputKeywords.has(key)))throw new Error('MCP 工具声明了当前不能验证的输出约束');
 if(schema.$ref!==undefined)resolveSchemaRef(root,schema.$ref);
 for(const key of ['properties','$defs','definitions']){
  if(schema[key]!==undefined)for(const child of Object.values(schema[key]))checkOutputSchema(child,root,depth+1);
 }
 for(const key of ['oneOf','anyOf','allOf']){
  if(schema[key]!==undefined)for(const child of schema[key])checkOutputSchema(child,root,depth+1);
 }
 for(const key of ['items','additionalProperties']){
  if(schema[key]!==undefined)checkOutputSchema(schema[key],root,depth+1);
 }
}
function resolveSchemaRef(root,ref){
 if(typeof ref!=='string'||!ref.startsWith('#/'))throw new Error('工具不支持外部结构引用');
 const target=ref.slice(2).split('/').reduce((value,part)=>{
  const key=part.replaceAll('~1','/').replaceAll('~0','~');
  return value&&Object.hasOwn(value,key)?value[key]:undefined;
 },root);
 if(target===undefined)throw new Error('工具结构引用不存在');
 return target;
}
export function validateToolArguments(input,schema){return validateObject(input,schema,'参数');}
export function validateToolOutput(output,schema){
 try{checkOutputSchema(schema);return validateObject(output,schema,'输出');}
 catch(error){error.failureKind='invalid_result';throw error;}
}
function validateObject(input,schema,label){
 if(!input||typeof input!=='object'||Array.isArray(input)||JSON.stringify(input).length>64000)throw new Error('工具'+label+'需为不超过 64KB 的 JSON 对象');
 function check(value,s,path,depth=0){
  if(depth>30)throw new Error('工具'+label+'嵌套超过限制');
  if(s===false)throw new Error(path+' 不允许此值');if(s===true||!s)return;
  if(s.$ref)check(value,resolveSchemaRef(schema,s.$ref),path,depth+1);
  if(s.allOf)for(const branch of s.allOf)check(value,branch,path,depth+1);
  for(const key of ['anyOf','oneOf'])if(s[key]){let matches=0;for(const branch of s[key]){try{check(value,branch,path,depth+1);matches++;}catch{}}if(matches===0||(key==='oneOf'&&matches!==1))throw new Error(path+' 不符合工具结构');}
  const types=Array.isArray(s.type)?s.type:[s.type];
  const matches=t=>t===undefined||t==='null'&&value===null||t==='object'&&value!==null&&typeof value==='object'&&!Array.isArray(value)||t==='array'&&Array.isArray(value)||t==='integer'&&Number.isInteger(value)||t==='number'&&typeof value==='number'&&Number.isFinite(value)||t==='string'&&typeof value==='string'||t==='boolean'&&typeof value==='boolean';
  if(!types.some(matches))throw new Error(path+' 类型不符合工具结构');
  if(s.enum&&!s.enum.some(v=>JSON.stringify(v)===JSON.stringify(value)))throw new Error(path+' 不在允许值中');
  if(Object.hasOwn(s,'const')&&JSON.stringify(s.const)!==JSON.stringify(value))throw new Error(path+' 不符合固定值');
  if(typeof value==='string'&&((s.minLength!==undefined&&value.length<s.minLength)||(s.maxLength!==undefined&&value.length>s.maxLength)))throw new Error(path+' 长度不符合工具结构');
  if(typeof value==='number'&&((s.minimum!==undefined&&value<s.minimum)||(s.maximum!==undefined&&value>s.maximum)))throw new Error(path+' 数值超出允许范围');
  if(Array.isArray(value)){if(s.minItems!==undefined&&value.length<s.minItems||s.maxItems!==undefined&&value.length>s.maxItems)throw new Error(path+' 数量不符合工具结构');value.forEach((v,i)=>check(v,s.items,path+'['+i+']',depth+1));}
  else if(value&&typeof value==='object'){
   for(const key of s.required||[])if(!Object.hasOwn(value,key))throw new Error(path+' 缺少 '+key);
   for(const [key,v] of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(key))throw new Error('工具参数字段无效');if(Object.hasOwn(s.properties||{},key))check(v,s.properties[key],path+'.'+key,depth+1);else if(s.additionalProperties===false)throw new Error(path+' 包含未声明字段 '+key);else if(typeof s.additionalProperties==='object')check(v,s.additionalProperties,path+'.'+key,depth+1);}
  }
 }
 check(input,schema,label);return structuredClone(input);
}
