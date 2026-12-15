import {randomUUID} from 'node:crypto';

// The driver publishes only at safe points between commands. The read side
// cannot open a tab, send input, or capture manual sessions. At most one
// image per goal, in memory only, including after a very short page visit.
export function createTaskBrowser(clock){
 const latest=new Map();
 function remove(row){
  if(latest.get(row.target.goalId)===row)latest.delete(row.target.goalId);
  clearTimeout(row.timer);
  delete row.frame;
 }
 function clear(site){
  for(const row of latest.values())if(!site||row.site===site)remove(row);
 }
 function read(msg,goal){
  const idle={status:'idle'};
  const row=latest.get(msg.goalId);
  if(!row||!goal||goal.id!==msg.goalId||goal.mode!=='flow'||goal.version!==msg.version)return idle;
  const {target,site,status,host,frame,expires}=row;
  const node=goal.flow?.nodes?.find(n=>n.id===target.nodeId);
  if(goal.version!==target.version||node?.runId!==target.runId||!target.runId||
     goal.paused||goal.flow?.refreshNodes?.length||clock()>=expires){
   remove(row);
   return idle;
  }
  return {status,site,host,nodeId:target.nodeId,runId:target.runId,
   ...(frame?{frameId:frame.id,at:frame.at,...(msg.knownFrame===frame.id?{}:{image:frame.image})}:{})};
 }
 function track(context,site,driver){
  if(!context?.target?.runId)return driver;
  const {target}=context;
  const row={target,site,status:'opening',expires:Infinity};
  let entry,last=-Infinity,disabled=false;
  const active=()=>latest.get(target.goalId)===row;
  async function update(){
   if(!active()||disabled||clock()-last<1100||!driver.preview)return;
   last=clock();
   try{
    const frame=await driver.preview(entry);
    if(!active())return;
    if(!frame||frame.host!==row.host){delete row.frame;return;}
    row.frame={id:randomUUID(),at:new Date(clock()).toISOString(),image:frame.image};
   }catch{
    // Never let the optional preview turn a successful read into a failed one.
    delete row.frame;
    disabled=true;
   }
  }
  return {
   ...driver,
   async open(url){
    entry=url;
    const old=latest.get(target.goalId);
    if(old)remove(old);
    if(latest.size>=6)remove(latest.values().next().value);
    latest.set(target.goalId,row);
    row.host=new URL(url).hostname;
    context.visits[site]=(context.visits[site]||0)+1;
    try{await driver.open(url);}
    catch(e){row.status='unavailable';throw e;}
    row.status='reading';
    await update();
   },
   async evaluate(expr){
    const result=await driver.evaluate(expr);
    if(result?.blocked)delete row.frame;
    else await update();
    return result;
   },
   async scroll(direction){
    row.status='scrolling';
    await driver.scroll(direction);
    await update();
   },
   async handoff(reason,extensionIssue){
    remove(row);
    await driver.handoff(reason,extensionIssue);
   },
   async close(){
    try{await driver.close();}
    finally{
     if(active()){
      if(row.status!=='unavailable')row.status='ended';
      row.expires=clock()+30000;
      row.timer=setTimeout(()=>remove(row),30000);
      row.timer.unref?.();
     }
    }
   }
  };
 }
 return {track,read,clear};
}
