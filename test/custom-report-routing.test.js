import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {createBrowserService} from '../src/browser/browser-sessions.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createPlatform} from '../src/platform.js';

const bookmark={name:'华东库存',description:'仓库的现货及销量',endpoint:'https://warehouse.example.com/stock',
 loginUrl:'https://signin.example.com/sso',domains:['auth.example.com']};
const row={...bookmark,site:'custom-'+randomUUID(),custom:true};
const sample=[[['仓库','库存数量','姓名','用户ID','口令'],['华东','126','张三','1234567','secret'],
 ['13812345678','120','王二','1234567','secret'],['user@example.com','33','','',''],['sk-test','75','','','']],
 [['Product Name','Stock','Email'],['Shower','56','user@example.com']]];
const safe=[[['仓库','库存数量'],['华东','126'],['','120'],['','33'],['','75']],[['ProductName','Stock'],['Shower','56']]];
const id='agent-browser-'+row.site;
const tool=id+'-workbench_browser_snapshot';
const query='读取「华东库存」的可见报表';
const privateData=/signin\.example|auth\.example|\bsecret\b|13812345678|张三|sk-test|user@example|口令/;

test('bookmark directory updates live, exposes only projected report fields and blocks a changed entry or account',async()=>{
 let rows=[],revision=2,url=row.endpoint;
 let opened=0,closed=0;
 const api=createAgentReports({customSites:()=>structuredClone(rows),enabled:s=>s.startsWith('custom-'),revision:()=>revision,
  openSession:async site=>{
   assert.equal(site,row.site);
   return {async open(entry){assert.equal(entry,row.endpoint);opened++;},async blocked(){return false;},
    async evaluate(){return {url,tables:sample};},async close(){closed++;}};
  }});
 assert(!api.owns(tool));
 rows.push(row);
 assert(api.owns(tool));
 assert.equal(api.sites()[0].id,id);
 assert.equal(api.definitions()[0].revision,2);
 assert.doesNotMatch(JSON.stringify([api.sites(),api.definitions()]),privateData);
 const result=await runBrowserAgent({goal:query},api);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(result.artifacts[0].browserObservation.tables,safe);
 assert.doesNotMatch(JSON.stringify(result),privateData);
 assert.equal(closed,1);
 const args={sessionId:'s1',entryUrl:row.endpoint};
 for(const entryUrl of [row.loginUrl,row.endpoint+'?q=1',row.endpoint+'/other'])
  await assert.rejects(api.invoke(tool,{...args,entryUrl}));
 revision++;
 await assert.rejects(api.invoke(tool,args,{revision:2}));
 assert.equal(opened,1);
 url=row.endpoint+'/other';
 await assert.rejects(api.invoke(tool,args,{revision:3}));
 assert.equal(closed,2);
 rows=[];
 assert(!api.owns(tool));
 assert.deepEqual(api.sites(),[]);
 assert.deepEqual(api.definitions(),[]);
});

test('only one authorized bookmark can be selected, model can choose by purpose but gets no login data or page controls',async()=>{
 let rows=[row],calls=0,opens=0;
 const api=createAgentReports({customSites:()=>rows,enabled:s=>s.startsWith('custom-'),
  openSession:async()=>({async open(){opens++;},async blocked(){return false;},async close(){},
   async evaluate(){return {url:row.endpoint,tables:sample};}})});
 const modelCall=async(_,messages)=>{
  calls++;
  const request=JSON.parse(messages[1].content);
  assert.equal(request.phase,'browser_site_selection');
  assert.doesNotMatch(messages[1].content,privateData);
  assert.deepEqual(request.sites,[{id,name:row.name,description:row.description,snapshotOnly:true}]);
  return {message:{content:JSON.stringify({siteId:id})}};
 };
 const result=await runBrowserAgent({goal:'查看仓库现货'},{...api,model:{},modelCall});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(calls,1);
 assert.equal(result.artifacts[0].browserObservation.snapshotOnly,true);
 rows.push({...row,site:'custom-'+randomUUID(),name:'华南库存'});
 for(const goal of ['读取 '+row.endpoint,'读取华东库存和华南库存','读取 '+row.endpoint+'/other','不要联网，只读取华东库存']){
  const blocked=await runBrowserAgent({goal},api);
  assert.equal(blocked.status,'needs_input',goal+' '+blocked.summary);
 }
 assert.equal(opens,1);
 const pinned=await runBrowserAgent({goal:query},api);
 assert.equal(pinned.status,'succeeded',pinned.summary);
 assert.equal(opens,2);
});

test('workspace tasks use the bookmarked account, request its login, then resume and reuse by URL without a model',async t=>{
 const root=await mkdtemp('/tmp/report-bookmark-'),opened=[],signIns=[];
 const service=createBrowserService({lookup:async()=>[{address:'93.184.216.34'}],
  openSession:async(site,{directory})=>{
   const file=directory+'/'+site+'.bin';
   return {authed:existsSync(file),
    async open(url){opened.push([site,url]);},async interactive(action){signIns.push(action);},async input(){this.authed=true;},
    async blocked(){return !this.authed;},async save(){await writeFile(file,'saved');},
    async frame(){return {host:'signin.example.com',image:'data:image/png;base64,dGVzdA==',width:900,height:700};},
    async evaluate(){assert(this.authed);return {url:bookmark.endpoint,tables:sample};},async close(){}};
  }});
 const browser=service.forWorkspace(root);
 const p=await createPlatform(root,{getBrowser:()=>browser});
 t.after(async()=>{await p.close();await service.close();await rm(root,{force:true,recursive:true});});
 const request=msg=>p.browserSession(msg,'operator');
 const pump=async id=>{for(let i=0;i<7;i++)await p.pump();return p.goals().find(g=>g.id===id);};
 const run=async text=>pump((await p.create({requestId:randomUUID(),text,executionMode:'flow'})).id);
 const {site:{site}}=await request({action:'addSite',...bookmark});
 const g=await run(query);
 const step=g.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(step?.browserHandoff,site,JSON.stringify([g.stage,g.flow.nodes.map(n=>[n.capability,n.error])]));
 // A first visit should go straight to the login page when the user
 // takes over, without counting a dashboard visit that never happened.
 assert.deepEqual(opened,[]);
 assert.equal(step.browserVisits?.[site],undefined);
 const {sessionId,frame}=await request({action:'start',includeFrame:true,goalId:g.id,nodeId:step.id,runId:step.runId,version:g.version,site});
 assert.deepEqual(signIns,['login']);
 await request({action:'input',site,sessionId,frameId:frame.frameId,input:{kind:'click',x:40,y:50}});
 const done=await request({action:'finish',site,sessionId});
 assert.equal(done.resumed,true,done.message);
 for(const task of [await pump(g.id),await run('读取 '+bookmark.endpoint+' 的可见报表'),await run(bookmark.endpoint)]){
  assert.equal(task.stage,'review',JSON.stringify(task.flow.nodes.map(n=>[n.capability,n.error])));
  const file=task.artifacts.find(a=>a.browserObservation);
  assert.equal(file.evidence,bookmark.endpoint);
  assert.equal(file.browserObservation.siteId,'agent-browser-'+site);
  assert.deepEqual(file.browserObservation.tables,safe);
  assert.doesNotMatch(JSON.stringify(task),privateData);
 }
 assert(opened.every(([id,entry])=>id===site&&entry===bookmark.endpoint));
 const before=opened.length;
 await request({action:'removeSite',site});
 await request({action:'addSite',...bookmark,name:'华东'});
 const stale=await run(query);
 assert.match(stale.flow.plan.dispatch.reportIssue,/未找到该常用网站/);
 assert.equal(opened.length,before);
});

test('a named bookmark supplies verifiable rows to a sourcing study and does not replace a default channel',async()=>{
 const {investigateMarket}=await import('../src/taskflows/market-study.js');
 const {basicFlow}=await import('../src/taskflows/planner.js');
 const reports=createAgentReports({customSites:()=>[row],enabled:s=>s===row.site,
  openSession:async()=>({async open(){},async blocked(){return false;},async close(){},
   async evaluate(){return {url:row.endpoint,tables:[[['商品','近7天销量','口令'],['恒温花洒','665','secret']]]};}})});
 const request='必须参考「华东库存」，在1688选一款花洒';
 const study=basicFlow({text:request}).contract.decision.marketStudy;
 const result=await investigateMarket({study,request,model:{},sites:reports.sites(),local:[],check(){},record:async()=>{},
  reserveCall:async()=>true,readSite:site=>runBrowserAgent({goal:request,browserSiteId:site.id},reports)});
 assert.deepEqual(result.required,[],JSON.stringify(result.attempts));
 assert.equal(result.rows.length,1);
 const source=result.rows[0];
 assert.equal(source.siteId,id);
 assert.equal(source.url,bookmark.endpoint);
 assert.equal(source.row,2);
 assert.match(source.text,/近7天销量 665/);
 assert.doesNotMatch(JSON.stringify(result),privateData);
});

test('Chromium reads bookmark tables but leaves links, buttons, forms and hidden text untouched',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run Chromium integration');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`
  <div role="tablist"><button role="tab" aria-selected="false" aria-controls="panel" onclick="window.touched=true">市场排名</button></div>
  <a href="/stock/edit">修改库存</a>
  <table><tr><th>仓库</th><th>库存量</th><th>密码</th></tr>
   <tr><td>华东<span hidden>secret</span></td><td>660</td><td>secret</td></tr>
   <tr hidden><td>secret</td><td>999</td><td>secret</td></tr>
   <tr><td>secret</td><td><input value="100"></td><td>secret</td></tr>
  </table>`}));
 const api=createAgentReports({customSites:()=>[row],enabled:s=>s===row.site,
  openSession:async()=>({async open(url){await page.goto(url);},async blocked(){return false;},
   async evaluate(expr){return page.evaluate(expr);},async close(){}})});
 const result=await runBrowserAgent({goal:query},api);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(result.artifacts[0].browserObservation.tables,[[['仓库','库存量'],['华东','660']]]);
 assert.equal(await page.evaluate(()=>window.touched),undefined);
 assert.equal(page.url(),bookmark.endpoint);
 assert.doesNotMatch(JSON.stringify(result),privateData);
});
