import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createAgent1688} from './agent-1688.js';
import {createAgentTmall} from './agent-tmall.js';

const exec=promisify(execFile);
export const defaultCLI=fileURLToPath(new URL('../../.agent-browser-tools/node_modules/.bin/agent-browser',import.meta.url));
const config=fileURLToPath(new URL('../../config/browser-policy.agent-browser.json',import.meta.url));
const domains={
 '1688':['s.1688.com','detail.1688.com','*.alicdn.com','*.1688.com'],
 tmall:['list.tmall.com','detail.tmall.com','*.alicdn.com','h5api.m.tmall.com','h5api.m.taobao.com']
};
// The CLI, daemon and Chromium do not need any of the platform's secrets.
export function browserEnv(){
 return Object.fromEntries(['PATH','HOME','TMPDIR','LANG','XDG_CACHE_HOME','XDG_RUNTIME_DIR','SystemRoot','USERPROFILE',
  'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','http_proxy','https_proxy','all_proxy','no_proxy',
  'SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS','AGENT_BROWSER_PROXY']
  .filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
}

export function agentSessions({bin=process.env.AGENT_BROWSER_BIN||defaultCLI,
 executable=process.env.AGENT_BROWSER_EXECUTABLE_PATH||['/usr/bin/chromium','/usr/bin/google-chrome'].find(path=>existsSync(path)),run=exec}={}){
 let active=0;
 const queue=[];
 // Bound the number of Chromium processes when several candidate SKUs need checking.
 return async function openSession(site){
  if(!Object.hasOwn(domains,site))throw Error('浏览器未配置该网站');
  if(active>=2){
   if(queue.length>=12)throw Error('浏览器忙，请稍后重试');
   await new Promise(resolve=>queue.push(resolve));
  }else active++;
  const flags=['--config',config,'--session','muyaju-'+randomUUID(),'--json','--idle-timeout','180s',
   '--allowed-domains',domains[site].join(','),...(executable?['--executable-path',executable]:[])];
  let closed=false;
  async function command(...args){
   if(closed)throw Error('浏览器会话已结束');
   try{
    const {stdout}=await run(bin,[...flags,...args],{env:browserEnv(),timeout:args[0]==='close'?6000:30000,maxBuffer:512*1024,windowsHide:true});
    const reply=JSON.parse(stdout);
    if(reply.success===true)return reply.data;
   }catch{}
   throw Error('agent-browser 暂时无法执行，请检查浏览器安装、网络或登录要求。');
  }
  return {
   async open(url){
    const u=new URL(url);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!domains[site].slice(0,2).includes(u.hostname))throw Error('浏览器入口无效');
    await command('open',url);
   },
   // Only fixed, bundled readers in agent-1688 and agent-tmall call this.
   async evaluate(expression){
    return (await command('eval','-b',Buffer.from(expression).toString('base64'))).result;
   },
   async scroll(direction){
    if(direction!=='down'&&direction!=='up')throw Error('滚动方向无效');
    await command('scroll',direction,'650');
   },
   async close(){
    if(closed)return;
    const stopping=command('close');closed=true;
    await stopping.catch(()=>{});
    if(queue.length)queue.shift()();else active--;
   }
  };
 };
}

export async function startAgentBrowser(options={}){
 const openSession=agentSessions(options);
 const probe=await openSession('tmall');
 try{
  if(await probe.evaluate('1+1')!==2)throw Error();
 }catch{
  console.warn('agent-browser 启动检查未通过。请检查 Chromium 及系统依赖。工作台仍可使用已授权的 Chrome 连接器。');
  return null;
 }finally{await probe.close();}
 console.log('agent-browser 已启动并通过空白页检查，可按需访问天猫与 1688 公开页面。');
 return {supply:createAgent1688({openSession}),tmall:()=>createAgentTmall({openSession})};
}
