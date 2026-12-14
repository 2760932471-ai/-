import {randomUUID} from 'node:crypto';
import {readTmallPage} from '../../browser-connector/tmall-page.js';
import {tmallProtocol} from './tmall-relay.js';

const protocol=tmallProtocol('agent-browser-tmall','服务器上的 agent-browser ');
const prompt='服务器上的 agent-browser 没有本机天猫登录状态。如需登录或验证，请在本机 Chrome 的「连接器 → 天猫评价」授权后重试。';

// One instance per browser skill. No browser profile, credentials or page
// handles are shared across workspaces, tasks or individual product lookups.
export function createAgentTmall({openSession}){
 let session=null,busy=false;
 async function close(){
  const current=session;
  session=null;
  if(current?.driver)await current.driver.close();
 }
 async function invoke(toolId,input,options){
  const {tool,args}=protocol.prepare(toolId,input,options);
  const snapshot=tool.toolName==='workbench_browser_snapshot';
  const release=tool.toolName==='workbench_browser_release';
  if(busy)throw Error('请等待当前天猫读取结束');
  if(snapshot&&session)throw Error('天猫会话已打开');
  if(!snapshot&&session?.id!==args.sessionId)throw Error('天猫会话已过期，请重新读取');
  if(!snapshot&&!release)protocol.checkAction(session,args);
  busy=true;
  try{
   if(release){
    await close();
    return {status:'succeeded',structuredContent:{released:true}};
   }
   if(snapshot){
    session=protocol.begin(args);
    session.driver=await openSession('tmall');
    await session.driver.open(session.url);
   }
   const snapshotId=randomUUID();
   // Project only the query controls supported by the fixed DOM reader.
   // Session and command IDs, task text and model output never become code.
   const params={entryUrl:session.url,nextId:snapshotId};
   if(!snapshot){
    params.snapshotId=session.page.snapshotId;
    params.action=args.action;
    if(args.action==='click')params.ref=args.ref;
    else params.value=args.value;
   }
   const page=await session.driver.evaluate('('+readTmallPage.toString()+')('+JSON.stringify(params)+')');
   if(!page||page.error)throw Error();
   const value=protocol.resultFor(session,tool,{
    sessionId:session.id,snapshotId,url:session.url,observedAt:new Date().toISOString(),
    title:'',text:'',tables:page.tables,controls:page.controls,blocked:page.blocked
   });
   if(value.blocked)value.blocked=prompt;
   return {status:'succeeded',structuredContent:value};
  }catch{
   await close().catch(()=>{});
   throw Error('agent-browser 未能核对天猫页面，请检查网络、商品链接或页面状态。'+prompt);
  }finally{
   busy=false;
  }
 }
 return {sites:protocol.sites,definitions:protocol.definitions,owns:protocol.owns,invoke,close};
}
