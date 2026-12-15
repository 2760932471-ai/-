import {initialReportGoal} from '../public/deliberation.js';
import {selectionOwnerId} from '../public/employee-categories.js';

// Opt-in for a single operator starting the server. Never activate on a
// normal boot, a saved but offline grant or an unrelated workspace.
export function createMuyajuSync(id,log=console.log,clock=Date.now){
 let started=false;
 return async function request(space,platform){
  if(started||!space||space.id!==id||space.name!=='慕雅居'||!space.employeeBindings?.includes(selectionOwnerId))return;
  try{
   const sites=platform.reportSyncSources();
   if(!['dmp','sycm','bi'].every(key=>sites.some(s=>s.id==='agent-browser-'+key&&s.ready&&s.supervised&&s.monitored&&!s.loginRequired)))
    return log('同步等待三站授权，请在慕雅居空间连接新版 Chrome 插件并允许总控浏览三站。');
   const {modelReady,settings}=platform.flows.view();
   if(!modelReady)return log('同步等待分析模型，请在慕雅居空间测试模型后刷新工作台。');
   if(!(settings.monitorReports??(settings.revision===1&&settings.maxCalls===24)))
    return log('请在任务流的总控执行设置勾选「按数据进展监控报表取数」，再刷新工作台。');
   started=true;
   const date=new Date(clock()+8*3600000).toISOString().slice(0,10);
   // The durable request id also deduplicates restarts on the same China day.
   await platform.create({requestId:'muyaju-initial-'+date,executionMode:'flow',text:initialReportGoal});
   log('近 5 天同步任务已登记。请在慕雅居的任务列表查看逐站采集进度和未核实日期。');
  }catch{
   log('近 5 天同步任务未能确认，请在慕雅居任务列表核对。');
  }
 };
}
