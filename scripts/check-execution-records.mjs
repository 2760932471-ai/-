import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {createPlatform} from '../src/platform.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=await mkdtemp(join(tmpdir(),'execution-records-'));
let server,browser;
try {
 const platform=await createPlatform(dir);
 await platform.create({text:'核对商品资料',assignedEmployeeId:'employee-service',requestId:crypto.randomUUID()});
 await platform.close();
 const file=join(dir,'platform.json'),db=JSON.parse(await readFile(file,'utf8')),goal=db.goals[0];
 const stamp=new Date().toISOString(),weekAgo=new Date(Date.now()-8*86400000).toISOString();
 Object.assign(goal,{paused:true,tasks:[{id:'check',title:'核对商品报价',owner:'商品运营',status:'waiting',runId:'R-1',updatedAt:stamp},{id:'done',title:'整理资料',status:'completed'}]});
 db.runs=[{id:'R-1',agentName:'商品运营',title:'读取商品报价',goalId:goal.id,purpose:'draft',createdAt:stamp,status:'failed',error:'未收到商品详情页响应'},{id:'R-2',agentName:'售后客服',purpose:'test',status:'succeeded',createdAt:stamp},{id:'R-3',agentName:'历史员工',purpose:'test',status:'succeeded',createdAt:weekAgo}];
 await writeFile(file,JSON.stringify(db));
 server=spawn(process.execPath,['src/server.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',ACCESS_MODE:'local',CODESPACES:'false'},stdio:['ignore','pipe','inherit']});
 const output=createInterface({input:server.stdout});let base;
 for await(const line of output){const port=line.match(/port (\d+)/);if(port){base='http://127.0.0.1:'+port[1];break;}}
 assert.ok(base,'服务应报告监听的端口');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#tasks');await page.locator('.execution-ledger tbody tr').first().waitFor();
 await page.getByRole('combobox',{name:/按步骤状态筛选/}).click();
 await page.getByRole('option',{name:'待处理'}).click();
 assert.equal(await page.locator('.execution-ledger tbody tr').count(),1);
 await page.getByRole('button',{name:'查看步骤'}).click();
 await page.getByRole('button',{name:'查看本次运行'}).click();
 await page.locator('#run-diagnosis').getByText('未收到商品详情页响应').waitFor();
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 await page.goto(base+'/#operations/logs');await page.locator('#log-table table').waitFor();
 const rows=page.locator('#log-table tbody tr');
 assert.equal(await rows.count(),2);
 await page.getByRole('button',{name:'失败 1'}).click();assert.equal(await rows.count(),1);
 await page.getByRole('searchbox').fill('其他员工');await page.getByRole('button',{name:'清除筛选'}).click();
 assert.equal(await rows.count(),3);
 await page.getByRole('combobox',{name:/时间范围/}).click();await page.getByRole('option',{name:'今天'}).click();assert.equal(await rows.count(),2);
 await page.getByRole('searchbox').fill('R-1');assert.equal(await rows.count(),1);
 const link=rows.getByRole('button');await link.click();await page.locator('#run-output').waitFor({state:'attached'});
 await page.keyboard.press('Escape');assert.ok(await link.evaluate(el=>el===document.activeElement));
 await link.click();await page.getByRole('heading',{name:'失败原因'}).waitFor();
 await page.goBack();await page.locator('.execution-ledger').waitFor();
 assert.equal(await page.locator('dialog.work-record-dialog[open]').count(),0,'后退离开运行记录应关闭运行详情');
 await page.goForward();await page.locator('.runtime-ledger').waitFor();
 await page.goto(base+'/#tasks');await page.getByRole('button',{name:'查看步骤'}).first().click();
 await page.getByRole('button',{name:'查看本次运行'}).click();
 await page.getByRole('heading',{name:'失败原因'}).waitFor();
 await page.goBack();await page.locator('.runtime-ledger').waitFor();
 assert.equal(await page.locator('dialog.work-record-dialog[open]').count(),0,'后退离开执行明细应关闭叠加的步骤和运行详情');
 assert.deepEqual(errors,[]);console.log('执行步骤与运行记录的真实 API、筛选、详情和焦点检查通过');
} finally {
 await browser?.close();
 if(server&&server.exitCode===null){const closed=new Promise(resolve=>server.once('exit',resolve));server.kill();await closed;}
 await rm(dir,{recursive:true,force:true});
}
