import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createComputerReports,computerPlan} from './computer-reports.js';

export const desktopPort=17361;
const reject=(status=403)=>{throw Object.assign(Error(),{status});};
const trusted=value=>{
 try{
  const u=new URL(value);
  return u.origin===value&&(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname));
 }catch{return false;}
};
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&
 /^[a-zA-Z0-9_-]+$/.test(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
async function read(req){
 const chunks=[];
 let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>32768)reject(413);
  chunks.push(chunk);
 }
 try{
  const value=JSON.parse(Buffer.concat(chunks).toString());
  if(!value||Array.isArray(value)||typeof value!=='object')reject(400);
  return value;
 }catch{reject(400);}
}

// Local interactive traffic never goes through the remote service. A new
// terminal code is needed for every initial link. No cookies, URL tokens,
// redirects, wildcard CORS, public listeners, WebSockets or CDP endpoints.
export async function startComputerServer({openSession,root,headed=false,port=desktopPort,clock=Date.now,
 onCode=()=>{},onConnect=()=>{},idleMs=30*60*1000}){
 let code,until,badCodes=0,pairing=false,shutdown=false;
 const clients=new Map();
 function renew(){
  code=randomBytes(6).toString('hex').toUpperCase();
  until=clock()+15*60*1000;
  badCodes=0;
  onCode(code);
 }
 async function disconnect(id){
  const peer=clients.get(id);
  clients.delete(id);
  await peer?.agent.close();
 }
 async function cleanup(){
  for(const [id,peer] of clients)if(clock()-peer.last>=idleMs)await disconnect(id);
 }
 async function pair(origin,input){
  if(pairing||shutdown)reject(409);
  if(clock()>=until){renew();reject(401);}
  if(!same(typeof input.code==='string'?input.code.trim().toUpperCase().replace(/[- ]/g,''):'',code)){
   if(++badCodes===10)renew();
   reject(401);
  }
  const plan=computerPlan(input.plan);
  pairing=true;
  try{
   await cleanup();
   const id=plan.id;
   if(clients.has(id)&&clients.get(id).origin!==origin)reject();
   if(clients.size>=6&&!clients.has(id))reject(429);
   await disconnect(id);
   const key=randomBytes(32).toString('base64url');
   const agent=await createComputerReports({root,origin,plan,openSession,headed,clock});
   if(shutdown){await agent.close();reject(409);}
   clients.set(id,{key,origin,agent,last:clock()});
   onConnect(origin);
   renew();
   return {key,info:await agent.status()};
  }finally{pairing=false;}
 }
 const server=createServer(async(req,res)=>{
  function answer(status,data){
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
   res.end(data===undefined?undefined:JSON.stringify(data));
  }
  try{
   const origin=req.headers.origin;
   if(req.headers.host!=='127.0.0.1:'+server.address()?.port||!trusted(origin)||req.headers.cookie||req.headers.authorization||
     Object.keys(req.headers).some(key=>key==='forwarded'||key.startsWith('x-forwarded-'))||
     !['/v1/pair','/v1/status','/v1/command','/v1/manual','/v1/disconnect'].includes(req.url))reject();
   res.setHeader('Access-Control-Allow-Origin',origin);
   res.setHeader('Vary','Origin');
   if(req.method==='OPTIONS'){
    if(req.headers['access-control-request-method']!=='POST')reject();
    res.setHeader('Access-Control-Allow-Methods','POST');
    res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Report-Client, X-Report-Key, X-Report-Space');
    res.setHeader('Access-Control-Allow-Private-Network','true');
    res.setHeader('Access-Control-Max-Age','300');
    return answer(204);
   }
   if(req.method!=='POST'||req.headers['x-report-client']!=='1'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))reject();
   const msg=await read(req);
   if(req.url==='/v1/pair')return answer(200,await pair(origin,msg));
   const id=req.headers['x-report-space'],peer=clients.get(id);
   if(!peer||peer.origin!==origin||!same(req.headers['x-report-key'],peer.key)||clock()-peer.last>=idleMs)reject(401);
   peer.last=clock();
   if(req.url==='/v1/disconnect'){
    await disconnect(id);
    return answer(200,{ok:true});
   }
   const result=await (req.url==='/v1/status'?peer.agent.status():req.url==='/v1/manual'?peer.agent.manual(msg):peer.agent.command(msg));
   if(clients.get(id)!==peer)reject();
   answer(200,result);
  }catch(error){
   const safe=['INVALID_HANDOFF','BROWSER_BUSY','INVALID_BROWSER_SITE'].includes(error.code);
   const messages={401:'本机连接码已失效或输入不正确。请在助手窗口查看最新连接码。',403:'本机仅接受已授权的工作台请求。',429:'当前连接过多，请断开不用的工作空间。'};
   const status=[400,401,403,409,413,429].includes(error.status)?error.status:409;
   answer(status,{error:safe?error.message:messages[status]||'本机未完成操作，请核对助手、登录和网络状态。'});
  }
 });
 server.requestTimeout=15000;
 server.headersTimeout=10000;
 server.maxConnections=32;
 await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});
 });
 renew();
 const timer=setInterval(()=>{
  if(clock()>=until&&!pairing)renew();
  void cleanup().catch(()=>{});
 },60000);
 timer.unref?.();
 return {port:server.address().port,async close(){
  shutdown=true;
  clearInterval(timer);
  const stop=new Promise(r=>server.close(r));
  await Promise.allSettled([...clients.keys()].map(disconnect));
  await stop;
 }};
}
