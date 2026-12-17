import {offerPhoto} from '../public/offer-photos.js';
import {runCodexImage,codexImageStatus} from './codex-image.js';
import {validateDestination} from './agents/registry.js';
import {mkdir,writeFile,readFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const safe=(message,outcome='failed')=>Object.assign(new Error(message),{imageSafe:true,outcome});
export function imageCredentialState(c){if(c.provider==='codex_local'){const status=codexImageStatus();return status.enabled&&status.installed;}return !!(c.secretEnv&&process.env[c.secretEnv]);}
export function productUpload(base64){
 if(typeof base64!=='string'||!base64.length||base64.length>6990508||!/^[a-zA-Z0-9+/]+={0,2}$/.test(base64))throw safe('请选择 5 MB 以内的商品图');
 const buffer=Buffer.from(base64,'base64');
 if(buffer.length>5*1024*1024)throw safe('商品图不能超过 5 MB');
 let mime;
 if(buffer.length>=24&&buffer.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&buffer.toString('ascii',12,16)==='IHDR')mime='image/png';
 else if(buffer.subarray(0,3).toString('hex')==='ffd8ff')mime='image/jpeg';
 else if(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')mime='image/webp';
 else throw safe('请选择 PNG、JPEG 或 WebP 商品图片');
 return {id:'input-'+createHash('sha256').update(buffer).digest('hex'),mime};
}
export function imageFiles(root){const dir=path.join(root,'generated-images');const file=id=>{if(!/^[a-zA-Z0-9_-]{8,100}$/.test(id))throw safe('图片标识无效');return path.join(dir,id+'.png');};return {save:async(id,base64)=>{await mkdir(dir,{recursive:true});const target=file(id),temp=target+'.'+randomUUID()+'.tmp';await writeFile(temp,Buffer.from(base64,'base64'),{mode:0o600});await rename(temp,target);},read:async id=>(await readFile(file(id))).toString('base64')};}
async function bytes(response,limit,signal){if(!response.body)throw safe('服务未返回图片内容','unknown');const chunks=[],reader=response.body.getReader();let size=0;const abort=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(safe('图片请求超时','unknown')),{once:true}));while(true){const {done,value}=await Promise.race([reader.read(),abort]);if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw safe('图片服务响应超过大小上限','unknown');}chunks.push(value);}return Buffer.concat(chunks);}
export function validPNG(base64){
 if(typeof base64!=='string'||base64.length>28000000||!base64.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))throw safe('服务未返回有效的 PNG 图片','unknown');
 const bytes=Buffer.from(base64,'base64');
 if(bytes.length<33||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')throw safe('服务返回的内容不是完整 PNG 图片','unknown');
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 if(!width||!height||width>8192||height>8192)throw safe('返回图片尺寸无效','unknown');
 let hasPixels=false;
 for(let offset=33;offset+12<=bytes.length;){
  const length=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8);
  offset+=12+length;
  if(offset>bytes.length)break;
  if(type==='IDAT'&&length>0)hasPixels=true;
  if(type==='IEND'){
   if(hasPixels&&length===0&&offset===bytes.length)return {width,height};
   break;
  }
 }
 throw safe('服务返回的 PNG 图片不完整','unknown');
}
function imageProvider(config){const p=config.provider||'openai';if(!['openai','gemini'].includes(p))throw safe('图片服务类型无效');if(p==='gemini'&&(config.endpoint!=='https://generativelanguage.googleapis.com/v1beta'||!/^gemini-[a-zA-Z0-9._-]+$/.test(config.model)))throw safe('Gemini 需使用官方 v1beta 地址与有效模型名称');return p;}
function geminiResult(out){
 if(out.promptFeedback?.blockReason)throw safe('Gemini 未生成图片：请求被内容审核拦截，请调整描述');
 const candidate=out.candidates?.[0];if(candidate?.finishReason&&candidate.finishReason!=='STOP')throw safe('Gemini 未完成图片生成，请检查内容限制或模型响应');
 const part=candidate?.content?.parts?.find(p=>!p.thought&&(p.inlineData||p.inline_data));const inline=part?.inlineData||part?.inline_data;
 if(!inline)throw safe('Gemini 只返回了文字或空结果，没有生成图片。请确认选择的是支持图片输出的模型');
 if((inline.mimeType||inline.mime_type)!=='image/png')throw safe('Gemini 返回的图片不是当前支持的 PNG 格式','unknown');return inline.data;
}
async function referenceImage(url,{request,resolve,signal,supplierPhoto}){const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw safe('商品参考图地址无效');const check=new URL(u);check.search='';check.hash='';await validateDestination(check.href,resolve,supplierPhoto&&offerPhoto(url)===url?[u.hostname]:undefined);const r=await request(u.href,{redirect:'error',signal});if(!r.ok)throw safe('商品参考图读取失败');const buffer=await bytes(r,10000000,signal),mime=r.headers.get('content-type')?.split(';')[0];if(!['image/png','image/jpeg','image/webp'].includes(mime))throw safe('参考图需为 PNG、JPEG 或 WebP');return {buffer,mime};}
export async function downloadOfferPhoto(url,{fetch:request=fetch,resolve}={}){
 if(!offerPhoto(url)||offerPhoto(url)!==url)throw safe('商品原图链接无效');
 const source=await referenceImage(url,{request,resolve,signal:AbortSignal.timeout(7000),supplierPhoto:true});
 return source.buffer.toString('base64');
}
function imageResult(base64,dimensions,reference,input){
 const result={base64,...dimensions};
 // Only the transport has the exact bytes downloaded from a remote reference URL.
 if(input.requireDesignedMain&&reference&&!input.upload){
  result.referenceSha256=createHash('sha256').update(reference.buffer).digest('hex');
 }
 return result;
}
export async function generateImage(config,input,{fetch:request=fetch,resolve,codexCall=runCodexImage,onDispatch}={}){
 if(config.provider==='codex_local'){
  const reference=input.upload||(input.referenceUrl?await referenceImage(input.referenceUrl,{request,resolve,supplierPhoto:input.offerPhoto,signal:AbortSignal.timeout(30000)}):null);
  onDispatch?.();
  const base64=await codexCall({...input,reference});
  let dimensions;try{dimensions=validPNG(base64);}catch{throw safe('Codex 未交付有效的 PNG 图片。','unknown');}
  if(!dimensions.width||!dimensions.height||dimensions.width>8192||dimensions.height>8192)throw safe('Codex 返回的图片尺寸无效。','unknown');
  if(!Buffer.from(base64,'base64').subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))throw safe('Codex 返回的 PNG 文件不完整。','unknown');
  return imageResult(base64,dimensions,reference,input);
 }
 if(!imageCredentialState(config))throw safe('请在完整后端配置 IMAGE_SECRET_ 生图密钥');const key=process.env[config.secretEnv],provider=imageProvider(config);
 const endpoint=provider==='gemini'?config.endpoint+'/models/'+config.model+':generateContent':config.endpoint.replace(/\/$/,'')+(input.referenceUrl||input.upload?'/images/edits':'/images/generations'),signal=AbortSignal.timeout(180000);let dispatched=false;
 try{
  await validateDestination(endpoint,resolve);let body,headers;const ref=input.upload|| (input.referenceUrl?await referenceImage(input.referenceUrl,{request,resolve,supplierPhoto:input.offerPhoto,signal}):null);
  if(provider==='gemini'){
   const aspectRatio=input.aspectRatio==='9:16'&&input.size==='1024x1536'&&ref?'9:16':
    {'1024x1024':'1:1','1024x1536':'2:3','1536x1024':'3:2'}[input.size];if(!aspectRatio)throw safe('请选择支持的图片比例');
   headers={'Content-Type':'application/json','x-goog-api-key':key};body=JSON.stringify({contents:[{role:'user',parts:[{text:input.prompt},...(ref?[{inlineData:{mimeType:ref.mime,data:ref.buffer.toString('base64')}}]:[])]}],generationConfig:{responseModalities:['TEXT','IMAGE'],imageConfig:{aspectRatio}}});
  }else{
   headers={Authorization:'Bearer '+key};if(ref){body=new FormData();for(const [k,v]of Object.entries({model:config.model,prompt:input.prompt,n:'1',size:input.size,quality:'medium',output_format:'png'}))body.append(k,v);body.append('image',new Blob([ref.buffer],{type:ref.mime}),'product.'+ref.mime.split('/')[1]);}
   else{headers['Content-Type']='application/json';body=JSON.stringify({model:config.model,prompt:input.prompt,n:1,size:input.size,quality:'medium',output_format:'png'});}
  }
  onDispatch?.();dispatched=true;const response=await request(endpoint,{method:'POST',headers,body,signal,redirect:'error'});
  if(!response.ok)throw safe('生图服务返回 HTTP '+response.status+'；请检查额度、模型和权限',response.status>=500?'unknown':'failed');const raw=(await bytes(response,30000000,signal)).toString('utf8');if(raw.includes(key))throw safe('响应包含敏感凭证，已拒绝保存','unknown');let out;try{out=JSON.parse(raw);}catch{throw safe('生图服务未返回有效 JSON','unknown');}const base64=provider==='gemini'?geminiResult(out):out.data?.[0]?.b64_json;const dimensions=validPNG(base64);if(!dimensions.width||!dimensions.height||dimensions.width>8192||dimensions.height>8192)throw safe('返回图片尺寸无效','unknown');const result=imageResult(base64,dimensions,ref,input);
  const receipt=response.headers?.get?.('x-request-id');
  if(receipt&&/^req_[a-zA-Z0-9_-]{8,80}$/.test(receipt)&&!receipt.includes(key))result.billing={receiptId:receipt};
  return result;
 }catch(e){throw e.imageSafe?e:safe(dispatched?'出图结果未能确认，可能已产生费用。不会自动重新提交':'尚未发起生图，请检查服务域名、参考图域名和网络配置',dispatched?'unknown':'failed');}
}
export async function testImageConnection(config,{fetch:request=fetch,resolve}={}){
 if(config.provider==='codex_local')return runCodexImage();
 const gemini=imageProvider(config)==='gemini',label=gemini?'Gemini':'Images';
 if(!imageCredentialState(config))throw safe('请先配置服务器密钥变量 '+config.secretEnv);
 const key=process.env[config.secretEnv],signal=AbortSignal.timeout(20000);
 const endpoint=config.endpoint+'/models'+(gemini?'/'+config.model:'');
 const headers=gemini?{'x-goog-api-key':key}:{Authorization:'Bearer '+key};
 try{
  await validateDestination(endpoint,resolve);
  const response=await request(endpoint,{headers,signal,redirect:'error'});
  if(!response.ok)throw safe(label+' 连接检查返回 HTTP '+response.status+'。请核对密钥、模型权限和服务商的 /models 支持情况。');
  const raw=(await bytes(response,gemini?256000:2000000,signal)).toString('utf8');
  if(raw.includes(key))throw safe('响应包含敏感凭证，已拒绝保存');
  const value=JSON.parse(raw);
  if(gemini){
   if(value.name!=='models/'+config.model||!value.supportedGenerationMethods?.includes('generateContent'))throw safe('Gemini 未返回匹配的可调用模型');
  }else if(!Array.isArray(value.data)||!value.data.some(row=>row?.id===config.model)){
   throw safe('服务商的模型列表中未找到该标识，请核对模型名称或访问权限。');
  }
  return {model:config.model};
 }catch(e){throw e.imageSafe?e:safe(label+' 连接检查未完成，请检查 AGENT_ALLOWED_HOSTS、网络和服务配置');}
}
