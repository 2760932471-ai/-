import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('task browser separates sampling, complete reads, handoff and analysis for the current run',async t=>{
 const {BROWSER_TEST_PLAYWRIGHT,BROWSER_TEST_EXECUTABLE,BROWSER_TEST_CAPTURE_DIR}=process.env;
 if(!BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to check the report progress panel');
 const {chromium}=await import(BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium'});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.slice(1);
  if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser-sessions.css"><body><main class="conversation-page"><div class="chat-area" style="height:80vh;max-width:960px"></div></main></body>'});
  if(!['style.css','browser-sessions.css','task-browser.js','deliberation.js','goal-language.js','employee-categories.js','report-extension.js'].includes(file))return route.abort();
  return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':'text/css',body:await readFile(new URL('../public/'+file,import.meta.url))});
 });
 await page.goto('https://workbench.test/');
 await page.evaluate(async()=>{
  const {createTaskBrowserPanel}=await import('/task-browser.js');
  const state={goals:[]},esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const ui=createTaskBrowserPanel({state,esc,active:()=>true,manual:()=>false,extension:()=>true,
   button:()=>'<button class="primary">接管浏览器</button>'});
  window.paintReport=({mode='study',status='running',issue,stale,paused,stop,sites,coverage})=>{
   const node={capability:'browser.investigate',status,id:'read',runId:'current',browserVisits:{dmp:1},
    browserProgress:{runId:'current',site:'生意参谋',actions:[{label:'搜索排行',site:'生意参谋',status:'observed'}],
     monitor:{stop,clicks:1,scrolls:0,added:0,rows:0},message:'核对报表'},
    reportResearch:{runId:stale?'old':'current',mode,sites}};
   if(issue)Object.assign(node,{browserHandoffIssue:issue,browserHandoff:'sycm'});
   if(coverage)node.reportCoverage={runId:node.runId,summaries:coverage};
   const nodes=[node];
   if(status==='succeeded')nodes.push({title:'交叉核对候选商品',status:'running',capability:'analysis.opportunity'});
   const g={id:'task',version:1,text:'按选品流程调研卫浴',paused,
    flow:{status:issue?'blocked':'running',nodes,policy:{guidedReports:true},plan:{dispatch:{reportSites:[{id:'agent-browser-dmp'}]}}}};
   state.goals=[g];
   document.querySelector('.chat-area').innerHTML=ui.panel(g,issue?node:null,node.browserHandoff);
   ui.tick();
  };
 });
 const sites=[
  {name:'达摩盘',status:'sample',rows:56,subjects:13,summary:'已找到可比较的商品，保留抽样范围。'},
  {name:'生意参谋',status:'reading',rows:12,subjects:4,criterion:'至少 3 个同期可比对象，含 1 个对照',summary:'正在核对搜索词与统计周期。'},
  {name:'边界 BI',status:'pending',rows:0,subjects:0,summary:''}
 ];
 const panel=page.locator('[data-task-browser]');
 const info=panel.locator('.tb-info'),list=panel.locator('.tb-research');
 async function paint(options={}){
  await page.evaluate(data=>window.paintReport(data),{sites,...options});
  if(!await info.isVisible())await panel.locator('[data-task-browser-toggle]').click();
 }
 async function capture(name){
  if(BROWSER_TEST_CAPTURE_DIR)await panel.screenshot({path:BROWSER_TEST_CAPTURE_DIR+'/research-'+name+'.png'});
 }
 await paint();
 assert.match(await info.innerText(),/选品抽样.*至少 3 个同期可比对象.*初筛.*连续两批/s);
 assert.match(await panel.locator('.tb-status').innerText(),/生意参谋/);
 assert.match(await list.innerText(),/已抽样.*?56 行.*?13 个/s);
 assert.match(await list.innerText(),/本次新增 0 行/);
 assert.match(await list.innerText(),/待取数/);
 await capture('study');
 const planned=[{...sites[0],question:'核对同款标价',review:'标价不能回答退货问题，转查售后记录。'},
  {...sites[1],question:'同款退货率是否异常',criterion:'查到同一规格的退货分母'},
  {...sites[2],status:'skipped',question:'是否需查销售额',summary:'已有所需依据，不再扩读。'}];
 await paint({sites:planned});
 assert.match(await info.innerText(),/按目标调研.*同款退货率.*退货分母/s);
 assert.match(await list.innerText(),/标价不能回答退货问题.*本次未查.*不再扩读/s);
 assert.doesNotMatch(await info.innerText(),/初筛|连续两批/);
 await paint({status:'succeeded',sites:planned.map(s=>s.status==='reading'?{...s,status:'done'}:s)});
 assert.match(await info.innerText(),/按目标调研已结束.*未确认整表覆盖/s);
 await capture('goal-research');
 await paint({stop:'重复操作，未读到新数据。'});
 assert.match(await info.innerText(),/停止.*重复操作/s);
 assert.doesNotMatch(await list.innerText(),/核对中|正在核对/);
 await paint({mode:'full',sites:[{...sites[1],criterion:'',summary:'<em>核对来源</em>'}]});
 assert.match(await info.innerText(),/完整读取.*表尾/s);
 assert.equal(await list.locator('em').count(),0);
 assert.match(await list.innerText(),/<em>/);
 await paint({paused:true});
 assert.doesNotMatch(await list.innerText(),/核对中|正在核对/);
 await page.setViewportSize({width:350,height:680});
 await paint({status:'needs_input',issue:'popup',sites:[sites[0],{...sites[1],status:'blocked',summary:'请处理遮挡报表的弹窗。'},sites[2]]});
 assert.match(await info.innerText(),/弹窗/);
 assert(await panel.getByRole('button',{name:'接管浏览器'}).isVisible());
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.querySelector('.tb-body').scrollWidth<=el.clientWidth));
 await capture('popup');
 const card={title:'不锈钢大小号单槽洗菜盆带支架',detail:'支付买家数 50～100 · 访客数 2500～5000',label:'优先核对',
  reason:'拆分尺寸，核对小号单槽的支付情况，支架单独询价。',location:'生意参谋 · 第 2 页 · 原表 1 · 数据行 5'};
 await paint({sites:[{...sites[0],rows:0,status:'gap',subjects:0,resumed:true,summary:'上次没有可用商品行。',
  dmpPending:[{title:'手持花洒',age:'18天',sales:'10~50',category:'花洒'}]},
  {...sites[1],productScreen:{count:8,items:[card,{...card,title:'对照水槽'}]}},sites[2]]});
 assert.match(await list.innerText(),/沿用缺口.*待核榜单.*手持花洒 · 上架 18 天.*逐款初筛.*优先核对.*支付买家数 50～100.*原表 1/s);
 assert.doesNotMatch(await list.innerText(),/优先核对 手持花洒|对照水槽/);
 await list.locator('.tb-products summary').click();
 assert.match(await list.innerText(),/对照水槽/);
 assert(await panel.evaluate(el=>el.querySelector('.tb-body').scrollWidth<=el.clientWidth));
 await capture('screening');
 await page.setViewportSize({width:1280,height:800});
 await paint({status:'succeeded',sites:[sites[0],{...sites[1],status:'gap',summary:'未核实周期。'}]});
 assert.match(await info.innerText(),/已结束.*交叉核对候选商品/);
 assert.match(await panel.locator('.tb-status').innerText(),/有缺口/);
 assert.doesNotMatch(await info.innerText(),/已核实逐日/);
 const summary='近 5 日已核实 5 天，其中复用 4 天。';
 await paint({mode:'daily',status:'succeeded',sites:sites.map(s=>({...s,status:'done',summary})),
  coverage:sites.map(s=>s.name+' · '+summary)});
 assert.match(await panel.locator('.tb-status').innerText(),/逐日数据已核实/);
 assert.match(await panel.innerText(),/边界 BI · 近 5 日已核实 5 天，其中复用 4 天/);
 assert.equal((await panel.innerText()).split(summary).length,4);
 await paint({stale:true});
 assert.equal(await list.count(),0);
 assert.doesNotMatch(await panel.innerText(),/已抽样|统计周期/);
 assert.deepEqual(errors,[]);
});
