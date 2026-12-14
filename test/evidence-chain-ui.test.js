import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {safeEvidenceLink,safeEvidenceText} from '../public/deliberation.js';
import {evidencePanel,evidenceCount,evidenceMarkdown} from '../public/evidence-chain.js';

const rank='https://dmp.taobao.com/index_new.html#!/compete/market-rank';
const source={id:'e1',title:'达摩盘 · 市场排行（模拟）',url:rank,observedAt:'2026-12-14T03:12:00Z',
 location:'热销商品表 · 第 4 行',quote:'花洒 A 款 · 近 7 天销量 85 件'};
function goal(){
 return {id:'test-goal',version:1,text:'私密委托语',flow:{evidenceChain:{version:1,items:[
  {id:'c1',step:'市场趋势分析',conclusion:'A 款在这份榜单中近 7 天售出 85 件。',limitations:['只有一期快照，无法判断销量是否持续增长。'],sources:[source]},
  {id:'c2',step:'市场竞争分析',conclusion:'暂时无法判断哪家店铺的销量更高。',limitations:['缺少同一时段的竞店数据。'],sources:[]}
 ]}}};
}
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const panel=g=>evidencePanel(g,esc,()=>'');

test('evidence links preserve exact dashboards and public item IDs but omit private fields',()=>{
 for(const url of [rank,'https://dmp.taobao.com/index_new.html#!/reports/new-products','https://sale.example.org/#/sales','https://sycm.taobao.com/portal/home.htm','https://muyajuweiyu.ecbis.cn/workTable/workTableHome','https://detail.1688.com/offer/80099.html'])
  assert.equal(safeEvidenceLink(url),url);
 assert.equal(safeEvidenceLink('https://detail.tmall.com/item.htm?id=2040&session=xyz'),'https://detail.tmall.com/item.htm?id=2040');
 for(const value of [undefined,'javascript:alert(1)','https://bob:example@test.example/a','//test.example','https://127.0.0.1/',
  'https://example.org/file?token=x','https://example.org/file#admin','https://example.org/#/private/token','https://example.org/#!/a%3Fb=1','https://example.org/%74oken/session','https://example.org/file">'])
  assert.equal(safeEvidenceLink(value),'');
 assert.equal(safeEvidenceText('2026-12-08 至 2026-12-14 · 90.5% \n支付人数\t1058'),'2026-12-08 至 2026-12-14 · 90.5% \n支付人数\t1058');
});

test('current report and export map each finding to its own evidence and limitations',()=>{
 const g=goal();
 assert.equal(evidenceCount(g),2);
 for(const text of [panel(g),evidenceMarkdown(g)]){
  assert(text.indexOf(source.quote)<text.indexOf('市场竞争分析'));
  for(const snippet of [rank,source.quote,source.location,'编号 e1','11:12','北京时间','只有一期快照','待核实','缺少同一时段的竞店数据'])assert(text.includes(snippet));
  assert(!text.includes('私密委托语'));
 }
 for(const obsolete of [{...g,version:2},{...g,flow:{}},{...g,flow:{evidenceChain:{version:1,items:[]}}}]){
  assert.equal(evidenceCount(obsolete),0);
  assert.equal(panel(obsolete),'');
  assert.equal(evidenceMarkdown(obsolete),'');
 }
});

test('untrusted content cannot inject browser markup or embed images in shared Markdown',()=>{
 const g=goal();
 const item=g.flow.evidenceChain.items[0];
 item.conclusion='<script>alert(2)</script> 13812345678';
 item.sources=[{title:'模拟附件',quote:'![text](javascript:unsafe)\n\n<script>x</script> 密码：abcSECRET',url:'javascript:unsafe'}];
 item.trace='PRIVATE DEBUG';
 item.limitations=['[bad](https://user:pass@host.example/secret?token=abcSECRET)'];
 for(const text of [panel(g),evidenceMarkdown(g)]){
  assert.doesNotMatch(text,/<script>|13812345678|abcSECRET|user:pass|PRIVATE DEBUG/);
  assert(text.includes('已隐藏'));
 }
 assert.doesNotMatch(panel(g),/href="javascript:|<img/);
 assert.doesNotMatch(evidenceMarkdown(g),/!\[text\]/);
});

test('tentative suggestions stay unverified even if they cite a sample',()=>{
 const g=goal();
 g.flow.evidenceChain.items[0].status='unverified';
 assert.match(panel(g),/市场趋势分析 · 1 条依据<b>待核实/);
 assert.match(evidenceMarkdown(g),/市场趋势分析（待核实）/);
});

test('discussion jumps to evidence, opens individual quotes and exports on desktop and mobile',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to check the task discussion');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const dir=await mkdtemp('/tmp/evidence-view-');
 const child=spawn(process.execPath,['src/server.js','--no-agent-browser'],{
  cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,DATA_DIR:dir,PORT:'0',CODESPACES:'false',NODE_ENV:'test',WORKSPACE_ACCESS:''}
 });
 let browser,base;
 t.after(async()=>{
  await browser?.close();
  if(child.exitCode===null){child.kill();await once(child,'exit');}
  await rm(dir,{recursive:true,force:true});
 });
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port){base='http://127.0.0.1:'+port[1];break;}
 }
 assert(base);
 browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>errors.push(e.message));
 const response=await page.request.post(base+'/api/goals',{data:{requestId:crypto.randomUUID(),executionMode:'flow',
  text:'【模拟数据】仅使用工作空间资料，分析花洒近期销量和竞店表现'}});
 assert.equal(response.status(),201);
 const task=await response.json();
 // Stub only the current report. The real workbench handles navigation and export.
 const chain=goal().flow.evidenceChain;
 chain.version=task.version;
 await page.route('**/api/goals',async route=>{
  const json=await (await route.fetch()).json();
  json.find(g=>g.id===task.id).flow.evidenceChain=chain;
  await route.fulfill({json});
 });
 await page.goto(base+'/#overview/goal/'+task.id);
 const panel=page.locator('.evidence-chain');
 await page.locator('[data-evidence-jump]').click();
 await panel.locator('blockquote').waitFor();
 assert.equal(await panel.locator('blockquote').textContent(),source.quote);
 assert.equal(await panel.locator('a').getAttribute('href'),rank);
 for(const [name,width,height] of [['desktop',1440,900],['mobile',390,844]]){
  await page.setViewportSize({width,height});
  await page.locator('[data-evidence-jump]').click();
  assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.BROWSER_TEST_CAPTURE_DIR)await page.screenshot({path:process.env.BROWSER_TEST_CAPTURE_DIR+'/evidence47-'+name+'.png'});
 }
 await panel.locator('summary').last().click();
 await panel.getByText('缺少同一时段的竞店数据。',{exact:false}).waitFor();
 const downloaded=page.waitForEvent('download');
 await panel.locator('[data-evidence-export]').click();
 const file=await downloaded;
 assert.match(file.suggestedFilename(),/^分析证据链-.+\.md$/);
 assert.equal(await readFile(await file.path(),'utf8'),evidenceMarkdown({...task,flow:{evidenceChain:chain}}));
 assert.deepEqual(errors,[]);
});
