import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';

export async function open(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-extensions']});
 const page=await browser.newPage({viewport:{width:1366,height:920}});
 page.setDefaultTimeout(6000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|Refused to/.test(m.text()))errors.push(m.text().slice(0,160));});
 t.after(async()=>{await browser.close();assert.deepEqual(errors,[]);});
 return page;
}
export async function openStoredSample(t,root,sample,options={}){
 const child=spawn(process.execPath,['src/server.js','--no-agent-browser'],{
  cwd:new URL('../../',import.meta.url),stdio:['ignore','pipe','inherit'],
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
