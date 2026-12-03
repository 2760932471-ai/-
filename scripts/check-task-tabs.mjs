import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPlatform} from '../src/platform.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const directory=await mkdtemp(join(tmpdir(),'task-tab-navigation-'));
const screenshots=process.env.TASK_TAB_SCREENSHOTS;
const upload=(name,text)=>({name,base64:Buffer.from(text).toString('base64')});
let server,browser;

try {
 const platform=await createPlatform(directory);
 const task=await platform.create({
  text:'请根据附件提炼露营灯试销会议纪要，并生成表格概览。',
  requestId:crypto.randomUUID(),executionMode:'flow',
  attachments:[
   upload('露营灯选品纪要.md','# 露营灯试销会议\n首批样品在城东、城西两个门店试销。\n每周汇总到货量和反馈，再确定补货安排。'),
   upload('门店到货量.csv','门店,到货数量\n城西,12\n城东,18')
  ]
 });
 for(let i=0;i<10&&platform.goals().find(g=>g.id===task.id).stage!=='review';i++)await platform.pump();
 const delivery=platform.goals().find(g=>g.id===task.id);
 assert.equal(delivery.stage,'review');
 const file=delivery.artifacts.find(a=>a.title==='文档提要');
 assert.ok(file);
 const other=await platform.create({text:'核对门店的售后凭证',requestId:crypto.randomUUID(),assignedEmployeeId:'employee-service'});
 await platform.close();

 server=spawn(process.execPath,['src/server.js'],{
  env:{...process.env,ACCESS_MODE:'local',PORT:'0',DATA_DIR:directory,CODESPACES:'false'},
  stdio:['ignore','pipe','inherit']
 });
 const [banner]=await once(server.stdout,'data');
 const port=banner.toString().match(/port (\d+)/)?.[1];
 assert.ok(port,'临时服务器应输出实际端口');
 const base='http://127.0.0.1:'+port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(7000);
 const panel=page.getByRole('tabpanel');
 const tablist=page.getByRole('tablist',{name:'任务内容'});
 const tab=id=>tablist.locator('[data-tab="'+id+'"]');
 const goalRoute=(goal,section)=>base+'/#overview/goal/'+goal.id+'/'+section;

 async function checkShell(goal,selected){
  await page.locator('.goal-header').getByRole('heading',{name:goal.text,exact:true}).waitFor();
  await tablist.locator('[data-tab="'+selected+'"][aria-selected="true"]').waitFor();
  assert.equal(await tablist.getByRole('tab').count(),6);
  assert.equal(await panel.getAttribute('aria-labelledby'),await tab(selected).getAttribute('id'));
  const crumb=await page.locator('.topbar').boundingBox(),header=await page.locator('.goal-header').boundingBox();
  const tabs=await tablist.boundingBox(),body=await panel.boundingBox();
  assert.ok(crumb.y+crumb.height<=header.y+1,'任务标题应接在面包屑下方');
  assert.ok(header.y+header.height<=tabs.y+1&&tabs.y+tabs.height<=body.y+1,'内容必须出现在任务标题和页签下面');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'整页不能横向溢出');
 }
 async function checkCard(selector){
  const card=panel.locator(selector).first();
  await card.waitFor();
  assert.equal(await card.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
  const inset=await card.boundingBox(),body=await panel.boundingBox();
  assert.ok(inset.width>0&&inset.x>body.x&&inset.x+inset.width<body.x+body.width,'白卡须在内容画布内留有左右间距');
  const viewport=await panel.locator(':scope > .tab-scroll').boundingBox();
  assert.ok(Math.abs(viewport.x-body.x)<=1&&Math.abs(viewport.width-body.width)<=1,'内容滚动区须覆盖整个任务面板');
 }
 async function capture(name){
  if(!screenshots)return;
  await mkdir(screenshots,{recursive:true});
  await page.screenshot({path:join(screenshots,name+'.png')});
 }

 for(const width of [1440,1912,390]){
  await page.setViewportSize({width,height:width===390?844:950});
  await page.goto(goalRoute(task,'discussion'));
  await tab('artifacts').click();
  await checkShell(task,'artifacts');
  await checkCard('.delivery-sheet');
  if(width===1440)await capture('交付物');
  await panel.getByRole('link',{name:'查看文件：'+file.title,exact:true}).click();
  await checkShell(task,'artifacts');
  await panel.getByRole('heading',{name:file.title,exact:true}).waitFor();
  const deepLink=page.url();
  assert.equal(deepLink,goalRoute(task,'artifacts/'+file.id));
  await page.reload();
  await checkShell(task,'artifacts');
  await panel.locator('.delivery-body').getByText(/首批样品/).first().waitFor();
  await tab('facts').click();
  await checkShell(task,'facts');
  await checkCard('.task-info-card');
  await panel.getByRole('button',{name:'下载 露营灯选品纪要.md',exact:true}).waitFor();
  if(width===1440)await capture('资料');
  await tab('details').click();
  await checkShell(task,'details');
  await checkCard('.task-info-card');
  if(width===1440)await capture('详情');
  await page.goBack();
  await checkShell(task,'facts');
  await page.goBack();
  await checkShell(task,'artifacts');
  await panel.locator('.delivery-paper').waitFor();
  assert.equal(page.url(),deepLink);
  await page.goForward();
  await checkShell(task,'facts');
 }
 await page.goto(goalRoute(other,'details'));
 await checkShell(other,'details');
 await checkCard('.task-info-card');
 await tab('facts').click();
 await checkShell(other,'facts');
 await checkCard('.task-info-card');
 assert.equal(await panel.getByText('露营灯选品纪要.md',{exact:true}).count(),0);
 await tab('artifacts').click();
 await checkShell(other,'artifacts');
 await panel.locator('.delivery-sheet').first().waitFor();
 assert.equal(await panel.locator('a[href*="'+task.id+'"]').count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS task file list/detail, materials and details share the task header; history, refresh, task isolation and 390/1440/1912px layouts');
} finally {
 await browser?.close();
 if(server&&server.exitCode===null){const ended=once(server,'exit');server.kill();await ended;}
 await rm(directory,{recursive:true,force:true});
}
