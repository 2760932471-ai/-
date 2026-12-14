// One server process has one browser runtime. Operators can retry setup without
// recreating workspaces, interrupting jobs, or replacing an active login lease.
export function browserStartup({disabled,provision,probe,createService,remember,portableFallback=false,log=console}){
 let service,pending;
 let status=disabled?{status:'disabled',message:'服务以 --no-agent-browser 启动。请去掉此选项后重启服务。'}:
  {status:'idle',message:'点击启动，工作台将检查并安装所需的浏览器组件。'};
 const progress=message=>{
  status={status:'starting',message};
  log.info(message);
 };
 async function boot(install,preferPortable){
  let message='浏览器组件检查未完成，请检查服务目录与可用空间后重试。';
  try{
   progress('正在检查 agent-browser 和 Chromium。');
   async function launch(portable){
    const options=await provision({install,onProgress:progress,portable});
    progress('正在启动 Chromium 并检查空白页。');
    message='浏览器空白页检查失败，请检查 Chromium 的系统依赖和运行权限后重试。';
    const runtime=await probe({...options,onFailure:reason=>{message=reason;}});
    return {runtime,portable:!!options.portable};
   }
   let attempt=await launch(preferPortable);
   if(!attempt.runtime&&!attempt.portable&&portableFallback&&install){
    progress('系统浏览器未能运行，正在检查工作台专用的 Chromium。');
    attempt=await launch(true);
   }
   if(!attempt.runtime)throw Error();
   service=createService(attempt.runtime);
   let note='';
   try{await remember(attempt.portable);}
   catch{note=' 本次已启用，未能保存自动启动设置，请检查数据目录权限。';log.warn(note);}
   const chineseFonts=attempt.runtime.chineseFonts;
   if(chineseFonts===false)note+=' 中文显示检查未通过。请确认发布包的 config/fonts 完整并重启工作台。';
   status={status:'ready',chineseFonts,message:'agent-browser 已启动并通过空白页检查。'+note};
  }catch(error){
   // Provisioning exposes a fixed public message, never raw CLI output.
   if(error?.publicMessage)message=error.publicMessage;
   status={status:'failed',message};
   log.warn(message);
  }
  return status;
 }
 function start({install=true,preferPortable=false}={}){
  if(pending)return pending;
  if(disabled||service)return Promise.resolve(status);
  pending=boot(install,preferPortable).finally(()=>{pending=null;});
  return pending;
 }
 return {start,get status(){return status;},get ready(){return !!service;},
  forWorkspace:dir=>service?.forWorkspace(dir),close:()=>service?.close()};
}
