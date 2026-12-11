import {randomUUID} from 'node:crypto';
import {isCdpFieldOperator} from '../public/cdp-conditions.js';

const scope='audience.preview';
const sessionRef='paired-browser';
const loopback=new Set(['localhost','127.0.0.1','[::1]']);
const staticRoute=/^#!?\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)?$/;

function reject(message,status=400){throw Object.assign(new Error(message),{status});}
function bounded(value,label,max){
 if(typeof value!=='string'||!value.trim()||value.length>max)reject(label+'无效');
 return value.trim();
}
function object(value){
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function knownKeys(value,keys,label){
 if(!object(value)||Object.keys(value).some(key=>!keys.includes(key)))reject(label+'包含未知配置项');
}
function browserPage(value,label='CDP 页面地址'){
 let page;
 try{page=new URL(bounded(value,label,2048));}catch{reject('请填写完整的'+label);}
 if(page.protocol!=='https:'&&!(page.protocol==='http:'&&loopback.has(page.hostname)))reject('请输入 HTTPS 页面地址，本机测试页可使用 HTTP');
 if(page.username||page.password||page.search)reject(label+'不能包含账号、密码或查询参数');
 if(page.hash&&!staticRoute.test(page.hash))reject('页面片段仅支持 #/ 或 #!/ 开头的静态路径，不能包含查询参数');
 return page.href;
}
function normalizeMapping(mapping){
 const required=['previewButton','resultVersion','appliedRows','count'];
 const optional=['dataUpdatedAt','logic'];
 knownKeys(mapping,['fields',...required,...optional],'页面映射');
 if(!Array.isArray(mapping.fields)||!mapping.fields.length||mapping.fields.length>32)reject('请配置 1–32 项圈选条件映射');
 const seen=new Set();
 const normalized=mapping.fields.map(row=>{
  knownKeys(row,['field','operator','input','appliedText','values'],'条件映射');
  if(typeof row.field!=='string'||typeof row.operator!=='string'||!isCdpFieldOperator(row.field,row.operator))reject('不支持的 CDP 字段或运算符');
  const key=row.field+'/'+row.operator;
  if(seen.has(key))reject('同一字段和运算符只能配置一次');
  seen.add(key);
  const input=row.input===undefined||row.input===''?'':bounded(row.input,'条件控件选择器',512);
  const appliedText=bounded(row.appliedText,'生效条件文本',256);
  if(appliedText.split('{value}').length!==2)reject('生效条件文本需要包含一个 {value} 占位符');
  const next={field:row.field,operator:row.operator,input,appliedText};
  if(row.values!==undefined){
   if(!object(row.values)||Object.keys(row.values).length>100)reject('选项映射需为最多 100 项的字典');
   const options=Object.entries(row.values).map(([value,option])=>{
    if(!value.trim()||value.trim()!==value||value.length>120||['__proto__','constructor','prototype'].includes(value))reject('选项映射含无效字段值');
    knownKeys(option,['control','label','input'],'选项映射');
    const entry={control:bounded(option.control,'控件选项值',160),label:bounded(option.label,'已应用选项文本',160)};
    if(option.input!==undefined&&option.input!=='')entry.input=bounded(option.input,'选项控件选择器',512);
    return [value,entry];
   });
   if(options.length)next.values=Object.fromEntries(options);
  }
  if(!input&&(!next.values||Object.values(next.values).some(entry=>!entry.input)))reject('请填写默认条件控件，或为每个选项指定控件');
  return next;
 });
 const result={fields:normalized};
 for(const key of required)result[key]=bounded(mapping[key],key+' 页面选择器',512);
 for(const key of optional)if(mapping[key]!==undefined&&mapping[key]!=='')result[key]=bounded(mapping[key],key+' 页面选择器',512);
 return result;
}

export function saveBrowserConnection(data,input,old){
 if(old&&input.scope&&input.scope!==old.scope)reject('已有浏览器连接不能改变用途，请新建连接');
 const requestedScope=input.scope||old?.scope||(input.mapping!==undefined||input.sessionRef==='paired-browser'?scope:'website.read');
 if(requestedScope==='website.read')return saveBrowserWebsite(data,input,old);
 const list=data.connectors??=[];
 if(!old&&list.length>=100)reject('连接器数量已达到工作空间上限');
 if(typeof input.enabled!=='boolean')reject('请选择是否启用连接器');
 if((input.scope!==undefined&&input.scope!==scope)||(input.sessionRef!==undefined&&input.sessionRef!==sessionRef))reject('仅支持通过已配对浏览器预览人群');
 if(['password','cookies','cookie','secretEnv','token','authorization','headers'].some(key=>input[key]))reject('请在配对的浏览器登录 CDP，连接配置只保存会话引用');
 if(input.enabled&&list.some(c=>c.provider==='browser'&&c.scope===scope&&c.enabled&&c.id!==old?.id))reject('请先停用当前已启用的 CDP 连接，再启用新的连接',409);
 const config={id:old?.id||'browser_'+randomUUID().replaceAll('-',''),provider:'browser',scope,sessionRef,
  name:bounded(input.name,'连接名称',80),endpoint:browserPage(input.endpoint),enabled:input.enabled,
  mapping:!input.enabled&&input.mapping==null?null:normalizeMapping(input.mapping),
  revision:(old?.revision||0)+1};
 if(old)list[list.findIndex(c=>c.id===old.id)]=config;
 else list.push(config);
 return config;
}

function saveBrowserWebsite(data,input,old){
 const list=data.connectors??=[];
 if(old&&old.scope!=='website.read')reject('已有的人群预览配置请保留，通用网站需新建浏览器连接');
 if(!old&&list.length>=100)reject('连接器数量已达到工作空间上限');
 if(typeof input.enabled!=='boolean')reject('请选择是否启用连接器');
 if(['password','cookies','cookie','secretEnv','token','authorization','headers','mapping','sessionRef'].some(key=>input[key]!=null))reject('网站连接只保存入口和执行浏览器引用，请在执行浏览器中登录');
 if(input.executorId!==undefined&&typeof input.executorId!=='string')reject('执行浏览器引用无效');
 const executorId=typeof input.executorId==='string'?input.executorId.trim():'';
 if(executorId&&!list.some(c=>c.id===executorId&&c.provider==='mcp'))reject('请选择当前工作空间的执行浏览器');
 const config={id:old?.id||'browser_'+randomUUID().replaceAll('-',''),provider:'browser',scope:'website.read',
  name:bounded(input.name,'网站名称',80),description:String(input.description||'').trim().slice(0,1000),
  endpoint:browserPage(input.endpoint,'网站入口'),executorId,enabled:input.enabled,revision:(old?.revision||0)+1,lastTest:null};
 if(old)list[list.findIndex(c=>c.id===old.id)]=config;else list.push(config);
 return config;
}

export function activeBrowserConnection(data){
 const found=(data.connectors||[]).filter(c=>c.provider==='browser'&&c.enabled&&c.scope===scope&&c.sessionRef===sessionRef&&c.mapping);
 return found.length===1?structuredClone(found[0]):null;
}
