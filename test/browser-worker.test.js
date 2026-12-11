import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createBrowserWorker} from '../src/browser/worker.js';

test('real Chromium query loop enforces selectors, stale refs, retry identity and task isolation',async t=>{
 let chromium;
 try{({chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT||'playwright'));}
 catch{t.skip('Run npm run setup:browser to enable the real-browser test');return;}
 const server=http.createServer((_req,res)=>res.end('<!doctype html><meta charset="utf-8"><title>BI fixture</title><input id="query" aria-label="查询关键词"><button id="search">查询</button><button id="remove">删除</button><input id="secret" type="password"><table><tr><th>成交量</th></tr><tr><td id="amount">0</td></tr></table><script>document.querySelector("#search").onclick=()=>{document.querySelector("#amount").textContent="120"}</script>'));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_TEST_EXECUTABLE?{executablePath:process.env.BROWSER_TEST_EXECUTABLE}:{})});t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'block'});
 const origin='http://127.0.0.1:'+server.address().port;
 const worker=createBrowserWorker({context,policy:{entryUrl:origin,allowedOrigins:[origin],controls:[
  {selector:'#query',actions:['fill']},{selector:'#search',actions:['click']},{selector:'#secret',actions:['fill']}
 ]}});t.after(()=>worker.close());
 const first=await worker.call('workbench_browser_snapshot',{sessionId:'a'});
 assert.equal(first.controls.length,2);assert(!first.controls.some(row=>row.label==='删除'));
 assert.match(first.blocked,/登录/);
 // Human completes login in the dedicated browser; the agent cannot fill credentials.
 await context.pages()[0].locator('#secret').evaluate(el=>el.remove());
 const current=await worker.call('workbench_browser_snapshot',{sessionId:'a'});
 await assert.rejects(worker.call('workbench_browser_snapshot',{sessionId:'b'}),/其他任务/);
 await assert.rejects(worker.call('workbench_browser_action',{sessionId:'a',snapshotId:first.snapshotId,commandId:'old',action:'click',ref:'r1'}),/过期/);
 await assert.rejects(worker.call('workbench_browser_action',{sessionId:'a',snapshotId:current.snapshotId,commandId:'bad',action:'click',ref:'#remove'}),/授权/);
 const command={sessionId:'a',snapshotId:current.snapshotId,commandId:'query',action:'click',ref:'r1'};
 const queried=await worker.call('workbench_browser_action',command);
 assert.match(queried.text,/120/);assert.deepEqual(queried.tables[0],[['成交量'],['120']]);
 assert.deepEqual(await worker.call('workbench_browser_action',command),queried);
 await assert.rejects(worker.call('workbench_browser_action',{...command,action:'fill',value:'different'}),/不同动作/);
 await worker.call('workbench_browser_release',{sessionId:'a'});
 await assert.rejects(worker.call('workbench_browser_snapshot',{sessionId:'b',entryUrl:'https://outside.example/'}),/授权站点/);
 assert((await worker.call('workbench_browser_snapshot',{sessionId:'b'})).sessionId==='b');
});
