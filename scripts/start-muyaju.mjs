// Explicit one-command provisioning for Codespaces. Keep the optional CLI
// outside the app's dependency tree and leave the service usable offline.
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {browserEnv,defaultCLI} from '../src/browser/agent-browser.js';
import '../src/environment.js';
const folder=fileURLToPath(new URL('../.agent-browser-tools',import.meta.url));
const version='0.45.0';
const bin=process.env.AGENT_BROWSER_BIN||defaultCLI;
function install(cmd,args){
 const run=spawnSync(cmd,args,{stdio:'inherit',env:browserEnv(),timeout:180000});
 if(run.status!==0)throw Error();
}
try{
 if(!process.env.AGENT_BROWSER_BIN){
  let installed;
  try{installed=JSON.parse(readFileSync(folder+'/node_modules/agent-browser/package.json','utf8')).version;}catch{}
  if(!existsSync(bin)||installed!==version){
   console.log('正在安装 agent-browser '+version);
   install('npm',['install','--prefix',folder,'--no-save','--package-lock=false','--ignore-scripts','--no-audit','--no-fund','agent-browser@'+version]);
  }
 }
 if(!process.env.AGENT_BROWSER_EXECUTABLE_PATH&&!['/usr/bin/chromium','/usr/bin/google-chrome'].some(p=>existsSync(p)))install(bin,['install']);
}catch{console.warn('浏览器依赖未安装完整，将继续启动工作台并检查浏览器。');}
process.argv.push('--init-muyaju','--import-muyaju-models','--agent-browser');
await import('../src/server.js');
