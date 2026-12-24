import {requireAllowedHost,validSiteURL} from './site-http.js';
export {publicAddress} from './site-http.js';

export function webpageURL(input){
 let url;
 try{url=new URL(input);}catch{throw Error('请输入带 https:// 的公开网页地址。');}
 if(!validSiteURL(url)||url.href.length>3000)
  throw Error('只能读取使用标准 HTTPS 端口的公开网站。');
 url.hash='';return url;
}
async function requestPage(url,signal,githubIndex=false){
 if(githubIndex&&url.hostname!=='api.github.com')throw Error('技能索引仅支持公开 GitHub API。');
 requireAllowedHost(url);
 const accept=githubIndex?'application/vnd.github+json':'text/html, application/rss+xml, application/xml, text/plain;q=0.9';
 const response=await fetch(url.href,{signal,redirect:'manual',headers:{Accept:accept,'User-Agent':'MAS-Workspace/1.0'}});
 const status=response.status;
 const cancel=async()=>{await response.body?.cancel().catch(()=>{});};
 if([301,302,303,307,308].includes(status)){
  const location=response.headers.get('location');await cancel();return {status,location};
 }
 if(!response.ok){await cancel();throw Object.assign(Error('网站返回 HTTP '+status+'。'),{status});}
 const type=(response.headers.get('content-type')||'').toLowerCase();
 const readable=githubIndex?/^application\/json(?:\s*;|$)/:/^(?:text\/(?:html|plain|xml|markdown)|application\/(?:rss\+xml|atom\+xml|xhtml\+xml|xml))(?:\s*;|$)/;
 if(!readable.test(type)||!response.body){await cancel();throw Error('该地址没有返回可读取的网页、纯文本或搜索结果。');}
 const reader=response.body.getReader(),parts=[];
 let bytes=0;
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  bytes+=value.byteLength;
  if(bytes>1500000){await reader.cancel().catch(()=>{});throw Error('网页超过本次可读取的大小。');}
  parts.push(value);
 }
 const body=Buffer.concat(parts),charset=type.match(/charset=["']?([\w-]+)/)?.[1]||body.subarray(0,4096).toString('ascii').match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]||'utf-8';
 let decoder;try{decoder=new TextDecoder(charset);}catch{decoder=new TextDecoder();}
 return {status,type,text:decoder.decode(body)};
}
export async function fetchPublicPage(input,{request=requestPage,signal=AbortSignal.timeout(10000)}={}){
 let url=webpageURL(input);
 for(let i=0;i<4;i++){
  const response=await request(url,signal);
  if(response.status>=300&&response.status<400){
   if(!response.location)throw Error('网站跳转缺少目标地址。');
   url=webpageURL(new URL(response.location,url).href);continue;
  }
  return {...response,url:url.href};
 }
 throw Error('网页跳转次数过多。');
}

export async function readGithubSkillIndex(url,{signal}={}){
 const page=await fetchPublicPage(url,{signal,request:(target,signal)=>requestPage(target,signal,true)});
 return JSON.parse(page.text);
}
