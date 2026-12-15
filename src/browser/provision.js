// Only explicit setup or a user-requested repair may install dependencies.
// Never execute a command supplied by the client or return subprocess output.
import '../environment.js';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream,existsSync} from 'node:fs';
import {mkdir,mkdtemp,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {join,isAbsolute,dirname} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createBrotliDecompress} from 'node:zlib';
import {browserEnv,defaultCLI} from './agent-browser.js';

const cliVersion='0.45.0',chromiumVersion='158.0.1';
const folder=fileURLToPath(new URL('../../.agent-browser-tools',import.meta.url));
const config=fileURLToPath(new URL('../../config/browser-policy.agent-browser.json',import.meta.url));
const standalone=join(folder,'chromium-'+chromiumVersion);
const execute=promisify(execFile);
const run=(file,args,timeout=7000)=>execute(file,args,{env:browserEnv(),timeout,killSignal:'SIGKILL',windowsHide:true,maxBuffer:512*1024});

function failure(code,message){
 return Object.assign(new Error(message),{code,publicMessage:message});
}
function diagnose(error,stage){
 if(error.publicMessage)return error;
 const detail=[error.code,error.stderr].join(' ');
 if(/ENOSPC|no space left/i.test(detail))return failure('BROWSER_STORAGE','磁盘空间不足。请清理服务器磁盘后重试。');
 if(/EACCES|EROFS|permission denied/i.test(detail))return failure('BROWSER_PERMISSION','无法写入或执行浏览器文件。请检查项目目录和用户缓存的权限。');
 if(error.killed||/ETIMEDOUT|timeout/i.test(detail))return failure('BROWSER_TIMEOUT',stage+'超时。请检查服务器网络后重试。');
 if(/certificate|self.signed|UNABLE_TO_VERIFY/i.test(detail))return failure('BROWSER_TLS',stage+'失败。请检查服务器证书链和代理设置。');
 if(/EAI_AGAIN|ENOTFOUND|ECONN|EHOST|E403|E401|EPERM|network/i.test(detail))return failure('BROWSER_NETWORK',stage+'失败。请检查服务器网络、代理及下载源访问权限。');
 return failure('BROWSER_SETUP',stage+'失败。请确认 Node.js 22 以上、npm 和浏览器运行环境可用，再重试。');
}

async function npmInstall(prefix,pkg){
 const args=['install','--prefix',prefix,'--no-save','--package-lock=false','--ignore-scripts','--include=optional',
  '--no-audit','--no-fund','--prefer-offline','--fetch-retries=1','--fetch-retry-mintimeout=1000','--fetch-timeout=60000',pkg];
 if(process.platform==='win32'){
  const cli=[join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),process.env.npm_execpath].find(p=>p&&isAbsolute(p)&&existsSync(p));
  if(!cli)throw failure('BROWSER_NPM','没有找到 Node.js 自带的 npm。请安装 Node.js 22 或更新版本。');
  await run(process.execPath,[cli,...args],135000);
 }else await run('npm',args,135000);
}

async function usableCLI(bin){
 try{
  const {stdout}=await run(bin,['--version']);
  return process.env.AGENT_BROWSER_BIN?/agent-browser\s+\d/i.test(stdout):stdout.trim()==='agent-browser '+cliVersion;
 }catch{return false;}
}
async function usableChrome(file){
 if(!file||!existsSync(file))return false;
 // Windows chrome.exe opens a window instead of printing a version.
 // Startup still probes the executable in an isolated blank page.
 if(process.platform==='win32')return /\.exe$/i.test(file);
 try{return /Chrom(?:e|ium)\b/i.test((await run(file,['--version'])).stdout);}catch{return false;}
}
export function chromePaths(platform=process.platform,env=process.env){
 if(platform==='darwin')return ['/Applications',...(env.HOME?[join(env.HOME,'Applications')]:[])]
  .flatMap(base=>['Google Chrome','Chromium','Google Chrome for Testing'].map(app=>join(base,app+'.app','Contents/MacOS',app)));
 if(platform==='win32')return [env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA].filter(Boolean)
  .map(base=>join(base,'Google','Chrome','Application','chrome.exe'));
 return ['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium-browser'];
}

// Reuse Chromium downloaded by this project's npm run setup:browser, even
// when agent-browser and Playwright do not share the same cache format.
async function playwrightChrome(){
 if(process.platform!=='linux')return;
 const cache=process.env.XDG_CACHE_HOME||(process.env.HOME&&join(process.env.HOME,'.cache'));
 const root=process.env.PLAYWRIGHT_BROWSERS_PATH||(cache&&join(cache,'ms-playwright'));
 if(!root||!isAbsolute(root))return;
 const entries=await readdir(root).catch(()=>[]);
 const builds=entries.filter(name=>/^chromium-\d+$/.test(name)).sort((a,b)=>b.slice(9)-a.slice(9));
 for(const build of builds.slice(0,3)){
  for(const path of ['chrome-linux64/chrome','chrome-linux/chrome']){
   const file=join(root,build,path);
   if(await usableChrome(file))return file;
  }
 }
}

export function supportsPortable(){
 return !process.env.AGENT_BROWSER_EXECUTABLE_PATH&&process.platform==='linux'&&process.arch==='x64'&&
  !existsSync('/lib/ld-musl-x86_64.so.1');
}

// The upstream Chrome CDN and system libraries may be unavailable in a
// Codespace. Extract only the pinned Linux binary and, when needed, its NSS
// libraries. No sudo, package scripts, shared /tmp binaries or global changes.
async function unpack(dir,name,sha,target){
 const source=join(dir,'node_modules/@sparticuz/chromium/bin',name);
 const hash=createHash('sha256');
 for await(const bytes of createReadStream(source))hash.update(bytes);
 if(hash.digest('hex')!==sha)throw failure('BROWSER_CHECKSUM','Chromium 安装包校验失败。请检查 npm 镜像后重试。');
 await pipeline(createReadStream(source),createBrotliDecompress({chunkSize:512*1024}),createWriteStream(target,{flag:'wx',mode:0o700}));
}
async function installPortable(onProgress){
 await mkdir(folder,{recursive:true,mode:0o700});
 const temp=await mkdtemp(join(folder,'download-'));
 try{
  await npmInstall(temp,'@sparticuz/chromium@'+chromiumVersion);
  onProgress('正在校验和解压独立 Chromium');
  const target=join(temp,'runtime'),browser=join(target,'chromium');
  await mkdir(target,{mode:0o700});
  await unpack(temp,'chromium.br','64a15a53ae7d64f6f55ac556325d14f46eca29da82756eaec13d20f2f2b6fae7',browser);
  const localLibs=!await usableChrome(browser);
  if(localLibs){
   await unpack(temp,'al2023.tar.br','e0eedb1b7327d0120ebaf05d1ce8a4670afb29af873da68263b9f6471c38804b',join(temp,'libs.tar'));
   await run('tar',['-xf',join(temp,'libs.tar'),'--no-same-owner','-C',target]);
  }
  // Scope LD_LIBRARY_PATH to the browser alone, with no paths from the API.
  const wrapper='#!/bin/sh\nroot=${0%/*}\n'+(localLibs?'export LD_LIBRARY_PATH="$root/lib"\n':'')+'exec "$root/chromium" "$@"\n';
  await writeFile(join(target,'launch'),wrapper,{mode:0o700,flag:'wx'});
  if(!await usableChrome(join(target,'launch')))throw failure('BROWSER_LIBS','独立 Chromium 无法运行。请检查 Linux 系统库或通过 AGENT_BROWSER_EXECUTABLE_PATH 指定可用的 Chrome。');
  if(existsSync(standalone))await rename(standalone,join(temp,'previous'));
  await rename(target,standalone);
 }finally{await rm(temp,{recursive:true,force:true});}
}

async function chromeAvailable(bin){
 // Recognize a previous "agent-browser install" without accessing the CDN.
 try{
  const {stdout}=await run(bin,['--config',config,'--json','doctor','--offline','--quick']);
  return JSON.parse(stdout).checks?.some(check=>check.id==='chrome.installed'&&check.status==='pass');
 }catch{return false;}
}

export async function provisionBrowser({install=false,onProgress=()=>{},portable=false}={}){
 const bin=process.env.AGENT_BROWSER_BIN||defaultCLI;
 const explicit=process.env.AGENT_BROWSER_EXECUTABLE_PATH;
 let stage='检查 agent-browser';
 try{
  onProgress(stage);
  if(!await usableCLI(bin)){
   if(process.env.AGENT_BROWSER_BIN)throw failure('BROWSER_BIN','AGENT_BROWSER_BIN 指定的程序无法执行。请核对路径和执行权限后重启服务。');
   if(!install)throw failure('BROWSER_CLI_MISSING','缺少可用的 agent-browser。请点击启动以安装。');
   onProgress(stage='通过 npm 安装 agent-browser '+cliVersion);
   await npmInstall(folder,'agent-browser@'+cliVersion);
   if(!await usableCLI(bin))throw failure('BROWSER_CLI','agent-browser 未能运行。请确认 npm 允许安装当前平台的可选依赖，再重试。');
  }
  onProgress(stage='检查 Chromium');
  if(explicit){
   if(!isAbsolute(explicit)||!await usableChrome(explicit))throw failure('BROWSER_EXECUTABLE','AGENT_BROWSER_EXECUTABLE_PATH 不可用。请核对 Chrome 绝对路径、执行权限和系统依赖后重启服务。');
   return {bin,executable:explicit};
  }
  const available=supportsPortable(),launcher=join(standalone,'launch');
  if(available&&await usableChrome(launcher))return {bin,executable:launcher,portable:true};
  if(!portable||!available){
   for(const executable of chromePaths()){
    if(await usableChrome(executable))return {bin,executable};
   }
   const cached=await playwrightChrome();
   if(cached)return {bin,executable:cached};
   if(await chromeAvailable(bin))return {bin,executable:null};
  }
  if(!install)throw failure('BROWSER_MISSING','未找到可用的 Chromium。请点击启动以安装，或配置 AGENT_BROWSER_EXECUTABLE_PATH。');
  if(available){
   onProgress(stage='通过 npm 下载独立 Chromium');
   await installPortable(onProgress);
   return {bin,executable:launcher,portable:true};
  }
  onProgress(stage='下载 Chrome for Testing');
  await run(bin,['--config',config,'install'],150000);
  return {bin,executable:null};
 }catch(error){throw diagnose(error,stage);}
}
