import {homedir} from 'node:os';
import {join} from 'node:path';
import {startComputerServer} from '../src/browser/computer-server.js';
import {startAgentBrowser} from '../src/browser/agent-browser.js';
import {provisionBrowser} from '../src/browser/provision.js';

async function run(){
 if(process.env.CODESPACES==='true'){
  console.error('请在能访问商家网站的办公电脑上运行本机助手。Codespaces 终端用于启动工作台。');
  process.exitCode=1;
  return;
 }
 if(Number(process.versions.node.split('.')[0])<22){
  console.error('需要 Node.js 22 或更新版本。');
  process.exitCode=1;
  return;
 }
 process.umask(0o077);
 console.log('报表浏览器助手　·　仅供本机工作台连接');
 console.log('请使用有权登录的电脑和网络，访问地区以商家网站实际识别为准。');
 let stage='检查浏览器组件',began=Date.now();
 const pending=setInterval(()=>console.log(stage+'仍在进行，已等待 '+Math.round((Date.now()-began)/1000)+' 秒。首次下载需要网络，请保留此窗口。'),15000);
 pending.unref();
 let setup,browser,reason;
 try{
  setup=await provisionBrowser({install:true,onProgress:info=>{stage=info;began=Date.now();console.log(info);}});
  stage='验证浏览器启动';began=Date.now();console.log(stage);
  const dmpDirect=process.argv.includes('--dmp-direct');
  console.log('达摩盘登录和取数使用'+(dmpDirect?'直连':'系统网络设置')+'。边界 BI 和生意参谋保持直连。');
  browser=await startAgentBrowser({...setup,localReports:true,dmpDirect,onFailure:message=>{reason=message;}});
 }finally{clearInterval(pending);}
 if(!browser)throw Object.assign(Error(),{publicMessage:reason});
 const headed=!process.argv.includes('--headless')&&
  (['darwin','win32'].includes(process.platform)||!!process.env.DISPLAY||!!process.env.WAYLAND_DISPLAY);
 const server=await startComputerServer({openSession:browser.openSession,headed,
  root:join(homedir(),'.muyaju-report-browser'),
  onCode:value=>console.log('\n一次性连接码　'+value.match(/.{4}/g).join('-')+'　（仅本机输入，15 分钟内有效）'),
  onConnect:origin=>console.log('已连接 '+origin+'。请保留终端和工作台标签页。再次连接时请使用下方新码。')
 });
 console.log('在「浏览器执行智能体 → 连接本机」输入上方连接码。仅在你信任的工作台中输入。');
 console.log('助手已就绪，正在等待工作台连接。此时不会自动打开商家网站。');
 console.log('本机地址 127.0.0.1:'+server.port+' 。不需要开放端口，不要把连接码发给其他人。');
 console.log(headed?'登录时可直接操作弹出的独立 Chrome 窗口，再回工作台保存会话。':'可在工作台画面中登录并保存会话。');
 console.log('按 Ctrl+C 断开并停止助手。');
 let closing=false;
 async function stop(){
  if(closing)return;
  closing=true;
  await server.close();
 }
 process.on('SIGTERM',stop);
 process.on('SIGINT',stop);
}
run().catch(error=>{
 console.error(error.code==='EADDRINUSE'?'本机 17361 端口已被占用。请先查看已有的助手窗口。':
  error.publicMessage||'本机助手未启动。请检查 Node.js、Chrome、目录权限与网络。');
 process.exitCode=1;
});
