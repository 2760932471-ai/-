import {randomUUID} from 'node:crypto';
import {readTmallPage} from '../../browser-connector/tmall-page.js';
import {tmallProtocol} from './tmall-relay.js';

const protocol=tmallProtocol('agent-browser-tmall','服务器上的 agent-browser ');
const prompt='天猫需要登录或验证，请点击「接管浏览器」处理后继续任务。';
const unavailable='agent-browser 未能核对天猫页面，请检查网络、商品链接或页面状态。';

async function challenge(driver){
 try{return await driver?.blocked?.()===true;}catch{return false;}
}
async function handoff(driver){
 // Never carry text from an authentication page into the task or model.
 try{await driver.handoff?.(prompt);return prompt;}
 catch{return '天猫页面暂时无法接管，请在工作台的「连接器」中重新打开天猫。';}
}

// Only the scoped driver owns saved login state. The observation and control
// handles in this object last for one lookup.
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
   // The DOM reader groups region restrictions and verification together.
   // Check the actual browser before asking a user to solve a challenge.
   const auth=/登录/.test(page.blocked)||/验证/.test(page.blocked)&&!/访问受限/.test(page.blocked)||
    await session.driver.blocked?.()===true;
   if(value.blocked||auth){
    if(auth)value.blocked=await handoff(session.driver);
    else if(value.blocked)value.blocked='天猫限制访问当前页面，请检查访问范围或补充评论表。';
    value.tables=[];value.controls=[];
    session.page.blocked=value.blocked;
   }
   return {status:'succeeded',structuredContent:value};
  }catch(error){
   // Login redirects may interrupt open() or invalidate a previously read DOM.
   const message=error?.code==='BROWSER_BUSY'?'天猫浏览器正在使用中，请完成当前操作后重试。':
    !release&&await challenge(session?.driver)?await handoff(session.driver):unavailable;
   await close().catch(()=>{});
   throw Error(message);
  }finally{
   busy=false;
  }
 }
 return {sites:protocol.sites,definitions:protocol.definitions,owns:protocol.owns,invoke,close};
}
