import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createBrowserBookmarks} from '../public/browser-bookmarks.js';
import {testFrame} from './helpers/main-image-png.js';

const id='custom-bd98694e-7425-4a95-bb5e-c34d15618677';

test('workspace site list only exposes custom sites in the active workspace, with status-aware commands',t=>{
 const doc=globalThis.document;
 globalThis.document={addEventListener(){}};
 t.after(()=>{globalThis.document=doc;});
 let current=true;
 const state={agentBrowser:true};
 const esc=string=>String(string).replaceAll('<','&lt;').replaceAll('"','&quot;');
 const ui=createBrowserBookmarks({state,active:()=>current,esc});
 const site={site:id,name:'店铺看板',endpoint:'https://data.example.com/',custom:true,description:'<img src=x>',state:'empty'};
 const status=[{site:'tmall',name:'天猫'},site];
 ui.paint(status);
 assert.deepEqual(ui.get(id),site);
 assert(!ui.get('tmall'));
 assert.doesNotMatch(ui.panel(),/天猫|<img|data-seed|data-browser-clear/);
 assert.match(ui.panel(),/未保存会话/);
 ui.paint([{...site,state:'saved',savedAt:'2026-01-01T12:00:00Z'}]);
 assert.match(ui.panel(),/data-seed="读取「店铺看板」的可见报表"/);
 assert.match(ui.panel(),/data-browser-clear/);
 ui.paint([{...site,state:'waiting',goalId:'123'}]);
 assert.match(ui.panel(),/#overview\/goal\/123"/);
 assert.doesNotMatch(ui.panel(),/data-browser-start/);
 ui.paint(status,true);
 assert.match(ui.panel(),/状态暂不可用/);
 assert.match(ui.panel(),/data-browser-entry="login" disabled/);
 current=false;
 assert(!ui.get(id));
 assert.equal(ui.panel(),'');
 current=true;
 ui.paint([]);
 assert(!ui.get(id));
 assert.doesNotMatch(ui.panel(),/店铺看板/);
 state.agentBrowser=false;
 assert.equal(ui.panel(),'');
});

test('workbench bookmarks add, log in, reuse, clear and remove in both browser views',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to test bookmark interactions');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];
 page.setDefaultTimeout(5000);
 page.on('pageerror',err=>errors.push(err.message));
 page.on('dialog',dialog=>dialog.accept());
 const css=['style.css','employees.css','browser-sessions.css','browser-bookmarks.css'];
 await page.route('**/*',route=>{
  const file=new URL(route.request().url()).pathname.slice(1);
  if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'+
   css.map(f=>'<link rel="stylesheet" href="/'+f+'">').join('')+'<body><main class="ability-detail"><section class="panel"></section></main></body>'});
  if(![...css,'task-browser.js','deliberation.js','goal-language.js','employee-categories.js','browser-sessions.js','browser-bookmarks.js','report-computer.js','report-extension.js'].includes(file))return route.abort();
  return readFile(new URL('../public/'+file,import.meta.url)).then(body=>route.fulfill({contentType:file.endsWith('js')?'text/javascript':'text/css',body}));
 });
 await page.goto('https://workbench.test/');
 await page.evaluate(async({id,image})=>{
  const {createBrowserSessions}=await import('/browser-sessions.js');
  window.calls=[];
  let site=null;
  const api=async(_,options)=>{
   const msg=JSON.parse(options.body);
   calls.push(msg);
   if(msg.action==='addSite'){
    if(msg.name==='重名')throw Error('此工作空间已有同名网站，请换一个名称。');
    site={...msg,custom:true,site:id,state:'empty'};
    return {site:{...msg,custom:true,site:id}};
   }
   if(msg.action==='status')return {sites:site?[site]:[]};
   if(msg.action==='start')return {sessionId:'lease',ttlMs:300000,fastFrames:true,frame:{host:'data.example.com',image,width:960,height:540,frameId:'first'}};
   if(msg.action==='frame')return {unchanged:true,frameId:'first'};
   if(msg.action==='finish')site={...site,state:'saved',savedAt:new Date().toISOString()};
   if(msg.action==='clear')site={...site,state:'empty',savedAt:null};
   if(msg.action==='removeSite')site=null;
   return {};
  };
  const ui=createBrowserSessions({state:{agentBrowser:true},api,currentWorkspace:()=>'w',toast:()=>{},refresh:()=>{},
   esc:string=>String(string).replaceAll('<','&lt;').replaceAll('"','&quot;')});
  document.querySelector('.panel').innerHTML=ui.reportTools();
  window.connectors=()=>{document.querySelector('main').outerHTML=ui.cards();};
  await ui.tick();
 },{id,image:'data:image/png;base64,'+testFrame(960,540)});
 const dialog=page.locator('dialog.browser-bookmark-dialog'),list=page.locator('[data-browser-bookmarks]');
 const submit=dialog.locator('button[value=login]'),row=list.locator('[data-bookmark-site]');
 const name='店铺经营看板',endpoint='https://data.example.com/#/dash',loginUrl='https://sso.example.com/login';
 const fill=(key,value)=>dialog.locator('[name='+key+']').fill(value);
 await list.locator('[data-bookmark-add]').click();
 await fill('name',name);
 await fill('endpoint',endpoint+'?temp=do-not-send');
 await submit.click();
 assert.match(await dialog.locator('[role=alert]').innerText(),/临时令牌/);
 assert(!await page.evaluate(()=>calls.some(c=>c.action==='addSite')));
 await fill('endpoint',endpoint);
 await fill('loginUrl',loginUrl);
 await fill('domains','static.example.com，cdn.example.com static.example.com');
 await fill('description','统计分店成交趋势');
 assert(!await dialog.locator('[role=alert]').isVisible());
 assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
 await submit.click();
 await page.locator('#browser-session-dialog').waitFor();
 assert.deepEqual(await page.evaluate(()=>calls.find(c=>c.action==='addSite')),
  {action:'addSite',name,endpoint,loginUrl,description:'统计分店成交趋势',domains:['static.example.com','cdn.example.com']});
 assert.equal(await page.evaluate(()=>calls.find(c=>c.action==='start').site),id);
 await page.locator('[data-browser-finish]').click();
 await row.locator('[data-seed]').waitFor();
 assert.equal(await row.locator('[data-seed]').getAttribute('data-seed'),'读取「'+name+'」的可见报表');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(()=>connectors());
 assert.match(await row.innerText(),/会话已保存/);
 await row.locator('[data-browser-entry=landing]').click();
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.action==='start').at(-1).entry),'landing');
 await page.locator('[data-browser-cancel]').click();
 await row.locator('summary').click();
 await row.locator('[data-browser-clear]').click();
 await row.getByText('未保存会话').waitFor();
 assert.equal(await row.locator('[data-seed]').count(),0);
 await row.locator('[data-bookmark-remove]').click();
 await row.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>calls.find(c=>c.action==='removeSite').site),id);
 await list.locator('[data-bookmark-add]').click();
 await fill('name','重名');
 await fill('endpoint',endpoint);
 await dialog.locator('button[value=save]').click();
 assert.match(await dialog.locator('[role=alert]').innerText(),/同名/);
 assert.equal(await dialog.locator('[name=endpoint]').inputValue(),endpoint);
 await fill('name',name);
 await dialog.locator('button[value=save]').click();
 await row.waitFor();
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.action==='start').length),2);
 assert.deepEqual(errors,[]);
});
