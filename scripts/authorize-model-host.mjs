// Run in the active workbench directory. No API call, database or secret is needed.
import {chmodSync,constants,linkSync,lstatSync,mkdtempSync,readFileSync,renameSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual,parseEnv} from 'node:util';
import {isIP} from 'node:net';
import {createInterface} from 'node:readline';
import {Writable} from 'node:stream';

const key='AGENT_ALLOWED_HOSTS';
const includes=(value,host)=>String(value||'').toLowerCase().split(',').some(s=>s.trim()===host);
class SetupError extends Error{}
function requireSafe(condition,message){if(!condition)throw new SetupError(message);}

function hostname(answer){
 const input=answer.trim();
 const invalid='仅接受完整公网域名或不含凭证、查询参数、片段的 HTTPS 地址。不要输入密钥。';
 requireSafe(input&&!/[\\\s@#?*]/.test(input),invalid);
 let host;
 if(/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/|$)/i.test(input)){
  try{host=new URL(input).hostname;}catch{throw new SetupError(invalid);}
 }else host=input.toLowerCase();
 requireSafe(host.length<=253&&!isIP(host)&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)&&
  !/\.(?:local|localhost|internal|lan|arpa)$/.test(host),invalid);
 return host;
}

function snapshot(file){
 const info=lstatSync(file,{throwIfNoEntry:false});
 if(!info)return null;
 requireSafe(info.isFile()&&info.nlink===1,'.env 需为独立普通文件，请核对链接或文件类型。');
 const bytes=readFileSync(file,{flag:constants.O_RDONLY|constants.O_NOFOLLOW});
 const text=bytes.toString('utf8');
 requireSafe(!text.includes('\0')&&bytes.equals(Buffer.from(text)),'.env 需使用 UTF-8 文本格式。');
 return {text,ino:info.ino,mode:info.mode&0o777};
}

function edit(text,host){
 const values=parseEnv(text),list=[values[key]?.trim().replace(/[,\s]+$/,''),host].filter(Boolean).join(',');
 const line=/^([ \t]*(?:export[ \t]+)?AGENT_ALLOWED_HOSTS[ \t]*=[ \t]*)(["'\x60]?)[a-z0-9.,_:\- \t]*?\2([ \t]*(?:#[^\r\n]*)?)$/gim;
 const sep=text.includes('\r\n')?'\r\n':'\n';
 const invalid='无法安全编辑 .env。请核对 AGENT_ALLOWED_HOSTS 是否只有一条简单的逗号分隔配置。';
 const matches=text.match(line)||[];
 requireSafe(matches.length===(Object.hasOwn(values,key)?1:0),invalid);
 const next=matches.length?text.replace(line,(_,prefix,q,comment)=>prefix+q+list+q+comment):
  text+(text&&!text.endsWith('\n')?sep:'')+key+'='+list+sep;
 requireSafe(isDeepStrictEqual(parseEnv(next),{...values,[key]:list}),invalid);
 return next;
}

function save(root,file,before,next){
 const dir=mkdtempSync(join(root,'muyaju-backup-')),tmp=join(dir,'new.env');
 if(before)writeFileSync(join(dir,'.env'),before.text,{flag:'wx',mode:0o600});
 writeFileSync(tmp,next,{flag:'wx',mode:0o600});
 requireSafe(isDeepStrictEqual(snapshot(file),before),'操作期间 .env 已修改，未覆盖。请重新检查。');
 if(before){
  chmodSync(tmp,before.mode);
  renameSync(tmp,file);
  return dir;
 }
 linkSync(tmp,file); // Do not replace a concurrent creator's .env.
 unlinkSync(tmp);rmdirSync(dir);
}

async function modelSettings(root){
 let app;
 try{app=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));}catch{}
 requireSafe(app?.name==='muyaju-digital-employee','请先进入实际启动 node src/server.js 的工作台目录。');
 const file=join(root,'.env'),before=snapshot(file),text=before?.text||'';
 const {validateDestination}=await import(pathToFileURL(join(root,'src/agents/registry.js')));
 return {app,file,before,text,validateDestination};
}

// Only an explicit --keep-model-hosts request authorizes persistence of the
// supplied list. Restrict it to bare DNS names. Never print the environment.
export async function keepModelHosts({root=process.cwd(),env=process.env,resolve,print=console.log}={}){
 const input=env[key]||'';
 const invalid='AGENT_ALLOWED_HOSTS 仅接受逗号分隔的完整公网域名，未保存。';
 requireSafe(input&&/^[a-zA-Z0-9., \t-]+$/.test(input),invalid);
 const requested=new Set(input.split(',').map(item=>hostname(item.trim())));
 const {file,before,text,validateDestination}=await modelSettings(root);
 const current=parseEnv(text)[key];
 const missing=[...requested].filter(host=>!includes(current,host));
 if(!missing.length){print('.env 已包含所需域名。');return;}
 const next=edit(text,missing.join(','));
 try{
  for(const host of missing)await validateDestination('https://'+host,resolve,[host]);
 }catch{throw new SetupError('域名解析失败或指向非公网地址，本批次未添加授权。');}
 save(root,file,before,next);
 print('新副本的 .env 已保留原授权，另加入 '+missing.length+' 个公网域名。');
}

export async function authorizeModelHost({root=process.cwd(),env=process.env,check=false,resolve,ask,print=console.log,onOverride}){
 const {app,file,before,text,validateDestination}=await modelSettings(root);
 print('工作台 V'+app.version+'。仅核验域名和公网解析，不调用模型。');
 const host=hostname(await ask('粘贴已核准的 HTTPS 模型接口或完整域名，不要输入密钥（输入隐藏）'));
 print('本次核对的完整域名为 '+host);
 try{await validateDestination('https://'+host,resolve,[host]);}
 catch{throw new SetupError('域名解析失败或指向非公网地址。请核对接口和网络，未添加授权。');}
 const configured=includes(parseEnv(text)[key],host),override=env[key]!==undefined;
 const allowed=override?includes(env[key],host):configured;
 print('.env '+(configured?'已包含':'未包含')+'该域名。'+(override?'当前终端的 AGENT_ALLOWED_HOSTS 优先。':'')+
  '在此终端重启后'+(allowed?'允许':'尚未允许')+'访问。');
 if(check)return allowed;
 if(configured&&allowed){print('无需修改。服务启动后请测试模型连接。');return true;}
 print('授权按域名生效，同一服务下使用此名单的其他连接也受影响。仅继续操作你信任的提供商。');
 if((await ask('仅添加上述域名请输入 YES 确认，其他输入取消')).trim()!=='YES'){print('已取消，配置未变动。');return false;}
 if(!configured){
  const backup=save(root,file,before,edit(text,host));
  print(backup?'已更新 .env。原文件备份在 '+join(backup,'.env')+'，请仅在本机保管。':'已创建 .env。');
 }
 if(override&&!allowed){
  print(onOverride?'本次启动会补入该域名。下次手动启动时如终端仍覆盖 .env，请先在该终端执行以下命令。':
   '当前终端仍覆盖 .env。请在启动服务的同一终端先执行以下命令。新终端也需核对上级环境配置。');
  print('export AGENT_ALLOWED_HOSTS="${AGENT_ALLOWED_HOSTS:+$AGENT_ALLOWED_HOSTS,}'+host+'"');
  onOverride?.(host);
 }
 print(onOverride?'服务启动后请在模型配置页测试连接。':'请在原目录沿用原数据路径重启服务，并在模型配置页测试连接。');
 return true;
}

async function main(){
 const args=process.argv.slice(process.argv[1]?.startsWith('--')?1:2);
 if(args.length===1&&args[0]==='--keep-model-hosts')return keepModelHosts();
 requireSafe(!args.length||args.length===1&&['--check','--for-launch'].includes(args[0]),
  '用法为 node scripts/authorize-model-host.mjs [--check | --for-launch | --keep-model-hosts]。请勿在命令行中填写密钥。');
 const launch=args.includes('--for-launch'),print=launch?console.error:console.log;
 const output=new Writable({write(_chunk,_encoding,done){done();}});
 const rl=createInterface({input:process.stdin,output,terminal:!!process.stdin.isTTY});
 const reader=rl[Symbol.asyncIterator]();
 const ask=async prompt=>{print(prompt);return (await reader.next()).value||'';};
 // The shell consumes stdout as data. Never send commands or prompts there.
 let extra;
 const onOverride=launch?host=>{extra=host;}:undefined;
 try{
  if(!await authorizeModelHost({check:args.includes('--check'),ask,print,onOverride}))process.exitCode=1;
  else if(extra)console.log(extra);
 }
 finally{rl.close();}
}

if(import.meta.main??(!process.argv[1]||process.argv[1].startsWith('--')||import.meta.url===pathToFileURL(process.argv[1]).href)){
 try{await main();}catch(error){
  console.error(error instanceof SetupError?error.message:'操作未完成，请核对工作台目录、.env 及其权限。');
  process.exitCode=1;
 }
}
