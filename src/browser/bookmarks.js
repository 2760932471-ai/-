import {randomUUID} from 'node:crypto';
import {lookup as dnsLookup} from 'node:dns/promises';
import {chmodSync,lstatSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {isIP} from 'node:net';
import {isAbsolute,join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {publicAddress,webpageURL} from '../public-web-transport.js';
import {reportSites,allReportSites,optionalReportSites} from './report-sites.js';
import {presetFor,sitePresets,validatePreset} from './site-presets.js';

const invalid=(message,status=400)=>{throw Object.assign(Error(message),{status,code:'INVALID_BROWSER_SITE'});};
const siteId=/^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const maxBytes=2_000_000;
const nameKey=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const builtins=new Set(['1688','tmall','天猫',...reportSites.flatMap(r=>[r.name,r.site])].map(nameKey));
const badURL=()=>invalid('请输入公开网站的 HTTPS 地址，不含账号、查询参数或临时登录凭证。');
function entry(value){
 if(typeof value!=='string'||value.length>3000||!/^https:\/\/[^/?#]+/i.test(value)||
    /[\s\\?&=\p{Cc}]/u.test(value)||/[@%]/.test(value.split('/')[2]))badURL();
 let url;
 try{
  url=webpageURL(value);
  const hash=new URL(value).hash;
  if(hash&&!/^#!?\//.test(hash))badURL();
  url.hash=hash;
  const path=decodeURIComponent(url.pathname+hash);
  if(/[%?&=;\\\p{Cc}]/u.test(path))badURL();
 }catch{badURL();}
 const host=url.hostname;
 if(host.length>253||host.split('.').some(label=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))||
    /(?:^|\.)(?:arpa|corp|intranet|localnet|private)$/.test(host))badURL();
 return url;
}
function fields({name,description='',endpoint,loginUrl,domains=[]},preset){
 if(typeof name!=='string'||!/^[\p{L}\p{N}][\p{L}\p{N} _.·()（）-]{0,59}$/u.test(name.trim()))invalid('请填写 1 到 60 字的网站名称，以文字或数字开头。');
 name=name.trim();
 if(builtins.has(nameKey(name))&&(!preset||nameKey(name)!==nameKey(preset.name)))invalid('这个名称已用于内置网站，请换一个名称。');
 if(typeof description!=='string'||description.length>240||/[\p{Cc}\p{Cf}]/u.test(description))invalid('网站说明请使用 240 字以内的单行文字。');
 const page=entry(endpoint);
 const login=loginUrl===undefined||loginUrl===''?page:entry(loginUrl);
 if(!Array.isArray(domains))invalid('额外域名请使用列表。');
 if(preset){
  if(domains.length)invalid('请通过「添加网站」配置额外域名。');
  const row={site:preset.site,preset:true,name,description:description.trim(),endpoint:page.href,loginUrl:login.href};
  validatePreset(row);
  return row;
 }
 const hosts=new Set([page.hostname,login.hostname]);
 for(const host of domains){
  if(typeof host!=='string'||/[/:@\\?#%]/.test(host))invalid('额外域名只填写完整主机名，无需协议和路径。');
  hosts.add(entry('https://'+host).hostname);
 }
 if(hosts.size>14)invalid('每个网站最多可使用 14 个域名。');
 return {name,description:description.trim(),endpoint:page.href,loginUrl:login.href,domains:[...hosts]};
}

// A paired desktop independently checks the server-selected URLs against
// the same provider and path restrictions as an edit in the site catalog.
export function reportPreset(site,endpoint,loginUrl){
 const preset=presetFor(site);
 if(!preset||!allReportSites.some(r=>r.site===site))invalid('仅可连接报表网站。');
 return {...fields({name:preset.name,endpoint,loginUrl},preset),configRevision:1};
}

function mappedAddress({address}){
 if(typeof address!=='string'||address.includes('%')||!isIP(address))invalid('网站解析结果无效。');
 const ip=isIP(address)===6?new URL('https://['+address+']').hostname.slice(1,-1):address;
 if(!publicAddress(ip)||/^3fff:[0-9a-f]{0,3}:/.test(ip))invalid('网站仅支持公网地址，请检查网站及额外域名。');
 return isIP(ip)===6?'['+ip+']':ip;
}

// Recheck every answer, then pin the browser to a validated address for
// this session. Never let a second DNS lookup substitute a private address.
async function resolverRules(domains,lookup){
 let timer;
 try{
  const rules=await Promise.race([
   Promise.all(domains.map(async host=>{
    let results;
    try{results=await lookup(host,{all:true,verbatim:true});}
    catch{invalid('无法解析 '+host+'，请检查域名和网络。');}
    if(!results.length)invalid(host+' 没有可用的公网地址。');
    const ips=results.map(mappedAddress);
    return 'MAP '+host+' '+(ips.find(ip=>!ip.startsWith('['))||ips[0]);
   })),
   new Promise((_,reject)=>{timer=setTimeout(reject,5000);})
  ]);
  return [...rules,'MAP * ~NOTFOUND'].join(',');
 }catch(error){
  if(error?.code==='INVALID_BROWSER_SITE')throw error;
  invalid('无法解析网站域名，请检查地址和网络后重试。');
 }finally{clearTimeout(timer);}
}

export function createBookmarks(base,{lookup=dnsLookup}={}){
 if(!isAbsolute(base))invalid('网站目录无效。');
 const file=join(base,'bookmarks.json');
 const storageError=()=>invalid('无法读写常用网站，请检查工作空间数据目录及文件权限。',500);
 function read(){
  try{
   const dir=lstatSync(base,{throwIfNoEntry:false});
   if(!dir)return [];
   if(!dir.isDirectory())storageError();
   if(dir.mode&0o077)chmodSync(base,0o700);
   const stat=lstatSync(file,{throwIfNoEntry:false});
   if(!stat)return [];
   if(!stat.isFile()||stat.nlink!==1||stat.size>maxBytes)storageError();
   if(stat.mode&0o077)chmodSync(file,0o600);
   const rows=JSON.parse(readFileSync(file,'utf8'));
   if(!Array.isArray(rows)||new Set(rows.map(r=>r.site)).size!==rows.length)storageError();
   const active=rows.filter(r=>!r.removed);
   if(new Set(active.map(r=>nameKey(r.name))).size!==active.length)storageError();
   return rows.map(row=>{
    const {site,configRevision}=row,preset=presetFor(site);
    if(typeof site!=='string'||!preset&&!siteId.test(site))storageError();
    if((preset||configRevision!==undefined)&&(!Number.isSafeInteger(configRevision)||configRevision<2))storageError();
    const expected=preset?row.removed?{site,removed:true,configRevision}:{...fields(row,preset),configRevision}:
     {site,custom:true,...fields(row),...(configRevision&&{configRevision})};
    if(!isDeepStrictEqual(row,expected))storageError();
    return row;
   });
  }catch{storageError();}
 }
 const list=()=>read().filter(r=>r.custom);
 function profiles(rows=read()){
  // Reuse restoreSite's revision and duplicate-name checks for the first
  // activation. Existing bookmarks, even one named 蝉妈妈, remain untouched.
  return sitePresets.map(preset=>rows.find(r=>r.site===preset.site)||
   (optionalReportSites.some(r=>r.site===preset.site)?
    {site:preset.site,removed:true,optional:true,configRevision:1}:{...preset})).concat(rows.filter(r=>r.custom));
 }
 function save(rows,beforePublish){
  const tmp=join(base,randomUUID()+'.tmp');
  try{
   const content=JSON.stringify(rows);
   if(Buffer.byteLength(content)>maxBytes)invalid('常用网站目录已满，请先移除不用的网站。');
   mkdirSync(base,{recursive:true,mode:0o700});
   writeFileSync(tmp,content,{mode:0o600,flag:'wx',flush:true});
   try{beforePublish?.();renameSync(tmp,file);}finally{rmSync(tmp,{force:true});}
  }catch(error){
   if(error?.code==='INVALID_BROWSER_SITE')throw error;
   storageError();
  }
 }
 async function add(input){
  if(!input||Object.keys(input).some(k=>!['action','name','description','endpoint','loginUrl','domains'].includes(k))||
     input.action!==undefined&&input.action!=='addSite')invalid('新增网站参数无效。');
  if(Array.isArray(input.domains)&&input.domains.length>12)invalid('最多填写 12 个额外域名。');
  const row={site:'custom-'+randomUUID(),custom:true,...fields(input)};
  await resolverRules(row.domains,lookup);
  // Read after the last await so concurrent submissions cannot overwrite
  // each other or bypass the uniqueness check within the workbench.
  const rows=read();
  if(rows.some(r=>!r.removed&&nameKey(r.name)===nameKey(row.name)))invalid('此工作空间已有同名网站，请换一个名称。',409);
  save([...rows,row]);
  return row;
 }
 function remove(site){
  const rows=read();
  if(!rows.some(r=>r.site===site&&r.custom))invalid('常用网站不存在。',404);
  save(rows.filter(r=>r.site!==site));
 }
 // Validate and resolve before revoking a login. No user-supplied address
 // from this API may reach the browser until the directory is committed.
 async function change(msg,previous,version,discard){
  const {site,action,configRevision}=msg,preset=presetFor(site);
  const stale=()=>invalid('网站已更改，请刷新后重试。',409);
  if(!previous||previous.site!==site||configRevision!==undefined&&configRevision!==(previous.configRevision||1))stale();
  let next,reset=true;
  if(action==='restoreSite'){
   if(!preset)invalid('该网站没有默认入口。');
   next={...preset,configRevision:version};
  }else if(previous.removed)stale();
  else if(action==='removeSite'){
   if(preset)next={site,removed:true,configRevision:version};
  }else if(action==='clear')next={...previous,configRevision:version};
  else if(action==='editSite'){
   if(Object.keys(msg).some(k=>!['site','action','configRevision','name','description','endpoint','loginUrl','domains'].includes(k))||
      Array.isArray(msg.domains)&&msg.domains.length>12)invalid('编辑网站参数无效。');
   next={site,...(!preset&&{custom:true}),...fields(msg,preset),configRevision:version};
   reset=next.endpoint!==previous.endpoint||next.loginUrl!==previous.loginUrl||
    !isDeepStrictEqual(next.domains?.toSorted(),previous.domains?.toSorted());
   if(next.custom&&reset)await resolverRules(next.domains,lookup);
  }else invalid('不支持此操作。');
  const rows=read();
  if(!isDeepStrictEqual(profiles(rows).find(r=>r.site===site),previous))stale();
  if(next?.name&&rows.some(r=>r.name&&r.site!==site&&nameKey(r.name)===nameKey(next.name)))invalid('此工作空间已有同名网站，请换一个名称。',409);
  const updated=rows.filter(r=>r.site!==site);
  if(next)updated.push(next);
  save(updated,reset?discard:undefined);
  return {next,reset};
 }
 async function resolve(row){
  const stored=list().find(r=>r.site===row?.site);
  if(!stored||!isDeepStrictEqual(stored,row))invalid('常用网站已变更，请刷新后重试。',409);
  const rules=await resolverRules(stored.domains,lookup);
  if(!list().some(r=>isDeepStrictEqual(r,stored))||!isDeepStrictEqual(stored,row))invalid('常用网站已变更，请刷新后重试。',409);
  return rules;
 }
 return {list,profiles,add,remove,resolve,change};
}
