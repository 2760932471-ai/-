import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,copyFile,readFile,writeFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {agentSessions,browserHasChineseGlyphs,startAgentBrowser} from '../src/browser/agent-browser.js';

const folder=fileURLToPath(new URL('../config/fonts/',import.meta.url));
const font='WorkbenchHanSC-Regular.otf';
test('Linux browser keeps its additional font and OFL notice in the application package',async()=>{
 const data=await readFile(join(folder,font));
 assert.equal(data.toString('ascii',0,4),'OTTO');
 assert.match(await readFile(join(folder,'OFL.txt'),'utf8'),/SIL OPEN FONT LICENSE Version 1.1/);
 assert.match(await readFile(join(folder,'fonts.conf'),'utf8'),/dir prefix="relative"/);
});

test('headless login text renders distinct Han glyphs on a Linux installation with only Latin fonts',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(process.platform!=='linux'||!bin||!existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
  return t.skip('Use a Linux browser host with DejaVu and AGENT_BROWSER_TEST_BIN');
 const root=await mkdtemp('/tmp/font-probe-');
 const execute=promisify(execFile);
 t.after(()=>rm(root,{recursive:true,force:true}));
 const config=await readFile(join(folder,'fonts.conf'),'utf8');
 const latin='<dir>/usr/share/fonts/truetype/dejavu</dir>';
 const local=join(root,'fonts.conf');
 await writeFile(local,config.replace(/<include [^>]*>.*?<\/include>/,latin));
 // Keep the command and Chromium identical in both cases. Only the set
 // of fonts in a private test directory changes.
 for(const bundled of [false,true]){
  if(bundled){
   await copyFile(join(folder,font),join(root,font));
   // Fontconfig can retain a same-second negative directory scan across daemons.
   // Use a fresh, private cache just like a newly installed workbench.
  }
  let screenshot;
  const run=(file,args,opts)=>{
   assert.equal(resolve(opts.env.FONTCONFIG_FILE),join(folder,'fonts.conf'));
   const isolated={...opts,env:{...opts.env,FONTCONFIG_FILE:local,XDG_CACHE_HOME:join(root,bundled?'with-han':'latin-only')}};
   if(args.at(-3)==='eval')screenshot=path=>execute(file,[...args.slice(0,-3),'screenshot',path],isolated);
   return execute(file,args,isolated);
  };
  const session=await agentSessions({run,bin,executable:process.env.BROWSER_TEST_EXECUTABLE})('tmall');
  try{
   assert.equal(await session.evaluate('('+browserHasChineseGlyphs+')()'),bundled);
   if(process.env.BROWSER_TEST_CAPTURE_DIR){
    await session.evaluate(`document.body.innerHTML='<main style="font:22px Arial,sans-serif;max-width:720px;margin:80px auto;color:#1b2435"><b>中文显示检查　·　测试页面</b><h1>登录验证</h1><p>请核对账号并在手机上确认登录</p><p>天猫　达摩盘　生意参谋　边界 BI　商品详情　￥129.00</p></main>';true`);

    // Use only a neutral blank Chromium page, with no browser credentials.
    const html=await session.evaluate('document.body.innerText');
    assert.match(html,/生意参谋/);
    await screenshot(join(process.env.BROWSER_TEST_CAPTURE_DIR,bundled?'han-after.jpg':'han-before.jpg'));
   }
  }finally{await session.close({discard:true});}
 }
 const result=await startAgentBrowser({bin,executable:process.env.BROWSER_TEST_EXECUTABLE});
 assert.equal(result.chineseFonts,true);
});
