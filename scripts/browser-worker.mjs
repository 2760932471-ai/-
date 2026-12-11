import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createBrowserWorker} from '../src/browser/worker.js';
import {browserTools} from '../src/browser/protocol.js';

const token=process.env.BROWSER_WORKER_TOKEN||'';
if(token.length<32)throw Error('请配置至少 32 字符的 BROWSER_WORKER_TOKEN');
if(!process.env.BROWSER_POLICY_FILE)throw Error('请配置 BROWSER_POLICY_FILE');
const policy=JSON.parse(await readFile(process.env.BROWSER_POLICY_FILE,'utf8'));
const profile=resolve(process.env.BROWSER_PROFILE_DIR||'.browser-profile');
await mkdir(profile,{recursive:true,mode:0o700});
const {chromium}=await import('playwright');
const context=await chromium.launchPersistentContext(profile,{headless:process.env.BROWSER_HEADLESS==='1',
 args:['--no-proxy-server'],serviceWorkers:'block',acceptDownloads:false});
const worker=createBrowserWorker({context,policy});
const page=context.pages()[0]||await context.newPage();
await page.goto(policy.entryUrl,{waitUntil:'domcontentloaded',timeout:20000}).catch(()=>{});
const expected=Buffer.from('Bearer '+token);
const server=http.createServer(async(req,res)=>{
 const received=Buffer.from(req.headers.authorization||'');
 if(received.length!==expected.length||!timingSafeEqual(received,expected)){res.writeHead(401).end();return;}
 if(req.url!=='/mcp'||req.method!=='POST'){res.writeHead(404).end();return;}
 let payload;
 try{
  let body='',size=0;
  for await(const chunk of req){size+=chunk.length;if(size>64000)throw Error('请求过大');body+=chunk;}
  payload=JSON.parse(body);
  if(payload.method==='notifications/initialized'){res.writeHead(204).end();return;}
  let result;
  if(payload.method==='initialize')result={protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'workbench-browser',version:'1.0.0'}};
  else if(payload.method==='tools/list')result={tools:browserTools};
  else if(payload.method==='tools/call')result={content:[],structuredContent:await worker.call(payload.params.name,payload.params.arguments)};
  else throw Error('不支持的方法');
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:payload.id,result}));
 }catch(error){res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:payload?.id??null,
   error:{code:-32000,message:String(error.message).slice(0,200)}}));}
});
const port=Number(process.env.BROWSER_WORKER_PORT||4317);
server.requestTimeout=20000;server.headersTimeout=10000;
server.listen(port,'127.0.0.1',()=>process.stdout.write('浏览器节点已启动 http://127.0.0.1:'+port+'/mcp，请在专用窗口手动登录。\n'));
async function stop(){server.close();await worker.close();await context.close();process.exit(0);}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
