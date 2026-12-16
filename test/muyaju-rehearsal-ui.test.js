import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {simulateGrowth} from '../scripts/fixtures/muyaju/growth.mjs';
import {simulateSelection} from '../scripts/fixtures/muyaju/run.mjs';
import {scenarios,verifyDemo} from '../scripts/fixtures/muyaju/verify.mjs';

const capture=process.env.BROWSER_TEST_CAPTURE_DIR;
const desktop={width:1366,height:920},phone={width:390,height:844};
const screenshot=async(page,id)=>{
 if(capture)await page.screenshot({path:join(capture,'demo-'+id+'.png')});
};
const fits=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'页面越界');
async function download(page,button){
 const [file]=await Promise.all([page.waitForEvent('download'),page.locator(button).click()]);
 return readFile(await file.path());
}
async function open(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:desktop});
 page.setDefaultTimeout(6000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|Refused to/.test(m.text()))errors.push(m.text().slice(0,160));});
 t.after(async()=>{await browser.close();assert.deepEqual(errors,[]);});
 return page;
}
test('offline selection report is self-contained, traceable and interactive on desktop and mobile',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to verify report UI');
 const page=await open(t);
 const external=[];
 page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
 // Load the exact standalone bytes without relying on local file navigation
 // (managed Chromium installations can disable the file protocol entirely).
 await page.context().setOffline(true);
 await page.setContent(await readFile(new URL('../deliverables/muyaju-selection-demo.html',import.meta.url),'utf8'));
 await page.evaluate(()=>document.fonts.ready);
 await fits(page);
 await screenshot(page,'hero');
 if(capture)await page.pdf({path:join(capture,'demo.pdf'),printBackground:true,preferCSSPageSize:true});
 assert.equal(await page.locator('#balance').innerText(),'¥36');
 assert.equal(await page.locator('#ceiling').innerText(),'¥69');
 assert.match(await page.locator('#cost-result').innerText(),/多 ¥11/);
 assert.equal(await page.locator('.finding').count(),29);
 assert.equal(await page.locator('.source').count(),55);
 assert.equal(await page.locator('[data-jump="-1"]').count(),0);
 assert.equal(await page.locator('.plan article').count(),6);
 for(const type of ['white','hero']){
  const button=page.locator('[data-view="'+type+'"]');
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#zoom img:visible').getAttribute('id'),type);
  await page.locator('#zoom').click();
  await page.locator('#photo[open]').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'zoom');
  const raw=await download(page,'#save-picture');
  assert(raw.equals(await readFile(new URL('../scripts/fixtures/muyaju/'+type+'.png',import.meta.url))));
 }
 await page.locator('.actions [data-jump]').click();
 assert.match(await page.locator('.finding[open]').innerText(),/小孔有水垢/);
 await page.locator('.finding[open] [data-table]').first().click();
 assert.match(await page.locator('#sheet .selected').innerText(),/面盖打不开/);
 await screenshot(page,'source');
 await page.locator('#sheet [data-close]').click();
 const missing=await page.evaluate(()=>Array.from(document.querySelectorAll('[data-table]')).filter(b=>{
  const sheet=document.getElementById('table-'+b.dataset.table)?.content;
  if(!sheet)return true;
  if(!b.dataset.line)return false;
  const row=sheet.querySelector('[data-tr="'+b.dataset.line+'"]');
  const expected=b.parentNode.querySelector('p').textContent;
  return !row||!Array.from(row.querySelectorAll('td'),x=>x.textContent).join(',').includes(expected);
 }).length);
 assert.equal(missing,0,'每一处证据均能回到对应原文');
 await page.locator('#search').fill('不存在的商品');
 assert.equal(await page.locator('.finding:visible').count(),0);
 await page.locator('#search').fill('A17 达摩盘');
 assert(await page.locator('.finding:visible').count()>0);
 await screenshot(page,'proof');
 const md=await download(page,'#export');
 await page.locator('.workflow summary').click();
 assert.equal(await page.locator('.workflow li').count(),13);
 assert.equal(await page.locator('.workflow button').count(),12);
 await page.locator('.workflow button').filter({hasText:'总控交叉分析'}).click();
 assert.equal(await page.locator('#search').inputValue(),'');
 assert.match(await page.locator('.finding summary:focus').innerText(),/总控交叉分析/);
 await page.locator('.workflow summary').click();
 assert.match(md.toString(),/模拟数据/);
 assert.match(md.toString(),/取数表第 4 行/);
 assert.match(md.toString(),/小孔有水垢/);
 assert.doesNotMatch(md.toString(),/MODEL_SECRET|IMAGE_SECRET|demo\.invalid|undefined/);
 if(capture)await writeFile(join(capture,'demo.md'),md);
 const active=page.locator('[data-case]:visible');
 for(const [i,scenario] of scenarios.entries()){
  const b=page.locator('[data-show="'+i+'"]');
  await b.click();
  assert.equal(await active.count(),1);
  assert.equal(await active.getAttribute('data-case'),String(i));
  assert(await active.locator('.'+scenario.decision).count());
  const decision=await active.locator('.review-details').innerText();
  assert.match(decision,/员工异议/);
  assert.match(decision,scenario.verdict==='support'?/独立复核 · 依据足够/:/独立复核 · 尚需补证/);
  if(i===1){
   assert.match(await active.innerText(),/54 件/);
   await page.locator('#compare').evaluate(el=>el.scrollIntoView());
   await screenshot(page,'compare');
  }
 }
 const fill=(field,str)=>page.locator('#budget [name="'+field+'"]').fill(str);
 await fill('landed','72.05');
 assert.equal(await page.locator('#balance').innerText(),'¥21.95');
 assert.match(await page.locator('#cost-result').innerText(),/少 ¥3.05/);
 await fill('retail','89');
 assert.match(await page.locator('#cost-result').innerText(),/重选竞品/);
 await fill('retail','');
 assert.equal(await page.locator('#balance').innerText(),'—');
 await page.locator('#budget [type=reset]').click();
 await page.waitForFunction(()=>document.getElementById('balance').textContent==='¥36');
 assert.equal(await page.locator('#balance').innerText(),'¥36');
 await page.setViewportSize(phone);
 await page.locator('.brand').click();
 await fits(page);
 await screenshot(page,'mobile');
 await page.locator('nav [href="#costs"]').click();
 await screenshot(page,'cost');
 await page.locator('nav [href="#creative"]').click();
 await screenshot(page,'plan');
 await page.locator('.handoff [data-table]').click();
 await page.locator('#sheet[open]').waitFor();
 await fits(page);
 await screenshot(page,'mobile-source');
 await page.keyboard.press('Escape');
 await page.locator('nav [href="#compare"]').click();
 await screenshot(page,'mobile-compare');
 for(const viewport of [phone,desktop]){
  await page.setViewportSize(viewport);
  await page.locator('nav [href="#collaboration"]').click();
  for(const [i,label] of [/新岗位已上架/,/已有岗位已复用/,/等待补证/,/等待经营者确认/].entries()){
   await page.locator('[data-scenario="'+i+'"]').click();
   assert.match(await page.locator('[data-scenario-panel]:visible').innerText(),label);
   await fits(page);
   if(i===2)await screenshot(page,'collaboration-'+viewport.width);
  }
 }
 assert.deepEqual(external,[]);
});

async function openSample(t,options){
 const root=await mkdtemp(join(tmpdir(),'muyaju-rehearsal-ui-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const sample=options.growth?await simulateGrowth(root):await simulateSelection(root,options);
 const child=spawn(process.execPath,['src/server.js','--no-agent-browser'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:root,IMAGE_SECRET_EXAMPLE:'demo-local-test',...(options.growth?{MODEL_SECRET_MUYAJU_GROWTH_FIXTURE:'test-stand-in'}:{}),PORT:'0',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,'exit');}});
 let base;
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 const page=await open(t);
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),sample.space.id);
 await page.goto(base+'/#overview/goal/'+sample.goal.id);
 return {sample,page,base};
}

test('production workbench reopens the selection, shows source-filtered evidence and links its separate demonstration',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to verify in the workbench');
 const {sample,page,base}=await openSample(t,{images:true});
 verifyDemo(sample);
 await page.locator('[data-evidence-jump]').waitFor();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-image-thumbnail] img')).some(img=>img.naturalWidth===1086&&img.naturalHeight===1448));
 assert(await page.locator('.chat-log').evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<3),'图片载入不应推走最后一条交付消息');
 await screenshot(page,'workbench');
 assert.match(await page.locator('.analysis-bar [role=status]').innerText(),/复核通过/);
 await page.locator('[data-analysis-jump]').click();
 const supervision=page.locator('.analysis-summary .selection-plan');
 await supervision.waitFor();
 const verified=await supervision.innerText();
 for(const item of ['要做的判断','停止条件','员工异议','独立复核','异议核对'])assert.ok(verified.includes(item),verified);
 await fits(page);
 await screenshot(page,'supervision');
 await page.locator('.chat-log .chat-picture').last().click();
 await page.locator('#image-result-dialog[open] img').waitFor();
 assert.match(await page.locator('#image-result-body').innerText(),/面盖可拆/);
 await page.keyboard.press('Escape');
 // Inspect the actual form payload without making a second provider call.
 let submission;
 await page.route('**/api/images/upload',route=>{
  submission=route.request().postDataJSON();
  return route.fulfill({status:202,contentType:'application/json',body:'[]'});
 });
 await page.locator('[data-designed-main]').click();
 const upload=page.locator('.planned-main-dialog[open]');
 assert.match(await upload.innerText(),/M11/);
 assert.match(await upload.innerText(),/3:4/);
 assert.match(await upload.innerText(),/面盖可拆/);
 await upload.locator('summary').click();
 await screenshot(page,'design');
 await upload.locator('summary').click();
 await page.setViewportSize(phone);
 await fits(page);
 assert(await upload.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await screenshot(page,'design-mobile');
 const photo=await readFile(new URL('../scripts/fixtures/muyaju/white.png',import.meta.url));
 await upload.locator('input[type=file]').setInputFiles({name:'M11.png',mimeType:'image/png',buffer:photo});
 await page.waitForFunction(()=>document.querySelector('.planned-photo img')?.naturalWidth===1254);
 await upload.locator('[name=confirmPlan]').check();
 await upload.locator('textarea').fill('放在有侧光的浅色石台上');
 assert(!(await upload.locator('[name=confirmPlan]').isChecked()),'修改画面要求后需重新确认');
 await screenshot(page,'design-preview');
 await upload.locator('[type=submit]').click();
 assert(!submission,'用户尚未确认同款、授权与费用');
 await upload.locator('[name=confirmPlan]').check();
 await upload.locator('[type=submit]').click();
 await upload.waitFor({state:'detached'});
 assert.equal(submission.confirmed,true);
 assert.deepEqual(submission.kinds,['main']);
 assert.equal(submission.selectionPlan.sku,'M11');
 assert.equal(submission.selectionPlan.mainId,sample.goal.artifacts.find(a=>a.planning?.kind==='planning.main').id);
 assert(submission.expectedModels?.main?.id);
 assert(!submission.description.includes('采购'));
 assert(Buffer.from(submission.base64,'base64').equals(photo));
 await page.setViewportSize(desktop);
 const html=await download(page,'[data-selection-export]');
 const text=html.toString('utf8');
 assert.match(text,/模拟数据 · 仅供演示/);
 assert.match(text,/花洒选品报告/);
 assert.match(text,/产品与内容策划方案/);
 assert.doesNotMatch(text,/内容策划提案 · 待实物核验/);
 assert.match(text,/共 29 条结论.*保留 25 条依据/);
 assert.doesNotMatch(text,/MODEL_SECRET|IMAGE_SECRET|demo\.invalid|undefined|<script/i);
 const printed=await page.context().browser().newPage();
 await printed.context().setOffline(true);
 printed.setDefaultTimeout(6000);
 await printed.setViewportSize(desktop);
 await printed.setContent(text);
 assert.equal(await printed.locator('#sources article').count(),25);
 assert.equal(await printed.locator('img').evaluate(img=>img.naturalHeight),1448);
 await screenshot(printed,'export');
 if(capture)await writeFile(join(capture,'export.html'),html);
 const broken=await printed.locator('a.ref').evaluateAll(links=>links.filter(a=>!document.getElementById(a.hash.slice(1))).length);
 assert.equal(broken,0);
 await printed.locator('a.ref').first().click();
 await printed.locator('#sources :target').waitFor();
 await printed.setViewportSize(phone);
 await fits(printed);
 await screenshot(printed,'export-phone');
 await printed.close();
 await page.locator('[data-evidence-jump]').click();
 const field=page.locator('[data-evidence-filter]');
 await field.fill('A17 达摩盘');
 const filtered=page.locator('.evidence-finding:visible');
 assert(await filtered.count()>0&&await filtered.count()<29);
 await filtered.first().locator('summary').click();
 await screenshot(page,'workbench-proof');
 await field.fill('这个商品不存在');
 assert.equal(await filtered.count(),0);
 await field.fill('');
 assert.equal(await page.locator('.evidence-finding').count(),29);
 const md=await download(page,'[data-evidence-export]');
 assert.match(md.toString(),/A17/);
 assert.match(md.toString(),/小孔有水垢/);
 await page.goto(base+'/#employees/flow-muyaju-selection');
 const link=page.locator('a[href="/demo/muyaju"]');
 await link.waitFor();
 await screenshot(page,'employee');
 const [demo]=await Promise.all([page.waitForEvent('popup'),link.click()]);
 await demo.waitForLoadState();
 assert.equal(demo.url(),base+'/demo/muyaju');
 assert.match(await demo.locator('h1').innerText(),/可拆面盖/);
 assert.match(await demo.locator('#cost-result').innerText(),/¥11/);
 await demo.close();
});

test('qualitative workbench opens the current report, retains evidence and exports a standalone review',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to verify in the workbench');
 const {page}=await openSample(t,{decisionOnly:true});
 await page.locator('.analysis-bar a[data-stage-report-action]').waitFor();
 assert.match(await page.locator('.chat-outcome').innerText(),/可拆面盖/);
 await page.locator('[data-analysis-jump]').click();
 await page.locator('.analysis-summary .selection-plan').waitFor();
 await page.locator('.analysis-bar a[data-stage-report-action]').click();
 await page.locator('.delivery-body').waitFor();
 assert.equal(await page.locator('.delivery-body h3').count(),5);
 assert.deepEqual(await page.locator('.delivery-body h4').allTextContents(),['选品与采购交接单','内容策划提案 · 待实物核验']);
 assert.equal(await page.locator('.delivery-body h5').count(),11);
 await page.locator('.delivery-backrow [data-tab=artifacts]').click();
 const report=page.locator('.delivery-content .selection-lead');
 assert.match(await report.innerText(),/可拆面盖[\s\S]*复装后漏水/);
 assert.match(await page.locator('.artifact-review-summary').innerText(),/待逐份验收/);
 await page.setViewportSize(phone);
 await fits(page);
 const html=await download(page,'.selection-lead [data-selection-export]');
 assert.match(html.toString('utf8'),/定性选品报告[\s\S]*5\. 依据与判断边界[\s\S]*面盖打不开/);
 await report.locator('.selection-open').click();
 await page.locator('.delivery-body').waitFor();
 await fits(page);
});

test('a conflicting sample shows an actionable gap, not final acceptance, in the workbench',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to verify in the workbench');
 const {page}=await openSample(t,{secondUnits:54,decisionOnly:true});
 const warning=page.locator('.analysis-bar [role=status]');
 await warning.waitFor();
 assert.match(await warning.innerText(),/阶段结论/);
 const gaps=page.getByRole('button',{name:/查看缺口/}).first();
 await gaps.click();
 assert.match(await page.locator('.flow-current').first().innerText(),/待补证[\s\S]*冲突/);
 await page.locator('.flow-current [data-tab=artifacts]').first().click();
 assert.match(await page.locator('.artifact-review-summary').first().innerText(),/待补证[\s\S]*冲突/);
 await fits(page);
 await screenshot(page,'conflict');
});

test('reviewed workspace roles, direct skill and job links, reviewer choice and proactive focus remain available after restart',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to verify in the workbench');
 const {page,base,sample}=await openSample(t,{growth:true});
 await page.locator('[data-analysis-jump]').click();
 const drawer=page.locator('.analysis-summary .selection-dispatch');
 await drawer.waitFor({timeout:8000});
 assert.match(await drawer.innerText(),/装箱核验专员/);
 assert.match(await drawer.innerText(),/上架评估/);
 assert.match(await drawer.innerText(),/专项核查/);
 assert.doesNotMatch(await drawer.innerText(),/尚未交办|寻找新款/);
 assert.match(await drawer.innerText(),/独立连接/);
 await fits(page);
 await screenshot(page,'published');
 await drawer.locator('a[href="#employees/'+sample.employeeId+'"]').click();
 const profile=page.locator('.staff-overview-grid');
 await profile.waitFor({timeout:8000});
 assert.match(await profile.innerText(),/独立复核后上架/);
 assert.match(await profile.innerText(),/装箱清单交叉核对/);
 await screenshot(page,'role');
 await page.goBack();
 await page.locator('[data-analysis-jump]').click();
 await drawer.locator('a[href="#ai-config/skills/'+sample.skillId+'"]').click();
 await page.getByText('复核范围',{exact:true}).waitFor({timeout:8000});
 await fits(page);
 await page.goto(base+'/#flows');
 await page.locator('#flow-directory-settings summary').click();
 const form=page.locator('#flow-settings-form');
 assert.equal(await form.locator('input[name=autoPublish]').isChecked(),true);
 assert.equal(await form.locator('select[name=reviewModelId]').inputValue(),sample.goal.flow.reviewRoute.id);
 await form.scrollIntoViewIfNeeded();
 await fits(page);
 await screenshot(page,'settings');
 assert.equal(await form.locator('select[name=reviewModelId] option').count(),3);
 await form.locator('input[name=autoPublish]').uncheck();
 const updated=page.waitForResponse(r=>r.url().endsWith('/flows/settings')&&r.request().method()==='PUT');
 await form.locator('button[type=submit]').click();
 assert.equal((await updated).status(),200);
 await page.reload();
 await page.locator('#flow-directory-settings summary').waitFor();
 if(!await form.isVisible())await page.locator('#flow-directory-settings summary').click();
 assert.equal(await form.locator('input[name=autoPublish]').isChecked(),false);
 assert.equal(await form.locator('select[name=reviewModelId]').inputValue(),sample.goal.flow.reviewRoute.id);
 await page.goto(base+'/#operations/initiative');
 const input=page.locator('[data-initiative-focus]');
 await input.waitFor({timeout:8000});
 assert.equal(await input.inputValue(),sample.exhibit.focus);
 assert(await page.locator('[data-initiative-scan]').isDisabled());
 await input.fill('跟踪包装说明是否一致');
 const saved=page.waitForResponse(r=>r.url().endsWith('/operations/initiative/mode')&&r.request().method()==='PUT');
 await page.locator('[data-initiative-save]').click();
 assert.equal((await saved).status(),200);
 await page.locator('text=观察方向已保存。').first().waitFor({timeout:8000});
 await page.reload();
 await input.waitFor({timeout:8000});
 assert.equal(await input.inputValue(),'跟踪包装说明是否一致');
 await screenshot(page,'initiative');
 for(const viewport of [desktop,phone]){
  await page.setViewportSize(viewport);
  if(viewport===phone)await screenshot(page,'initiative-phone');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)){
   t.diagnostic(await page.evaluate(()=>JSON.stringify([...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,16).map(el=>[el.nodeName,el.className,el.getBoundingClientRect().right]))));
  }
  await fits(page);
 }
});
