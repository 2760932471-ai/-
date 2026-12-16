import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {agentSessions} from '../src/browser/agent-browser.js';

async function privateDirectory(t){
 const directory=await mkdtemp('/tmp/agent-driver-');
 t.after(()=>rm(directory,{recursive:true,force:true}));
 return directory;
}

test('site accounts are bounded independently of guest slots and fixed report entries reject alternate URLs',async t=>{
 const directory=await privateDirectory(t);
 const calls=[];
 const open=agentSessions({run:async(_,args)=>{
  calls.push(args);
  return {stdout:JSON.stringify({success:true,data:{}})};
 }});
 const guest1=await open('tmall'),guest2=await open('1688');
 const bi=await open('bi',{directory}),dmp=await open('dmp',{directory}),sycm=await open('sycm',{directory});
 await assert.rejects(open('bi',{directory}),/忙/);
 await assert.rejects(open('tmall',{directory:'relative'}));
 await assert.rejects(bi.open('https://muyajuweiyu.ecbis.cn/admin'));
 await assert.rejects(dmp.open('https://dmp.taobao.com/index_new.html#!/another'));
 await assert.rejects(dmp.open('https://login.taobao.com/'));
 await assert.rejects(sycm.open('https://sycm.taobao.com/admin'));
 await assert.rejects(sycm.open('https://sycm.taobao.com/?token=secret'));
 await assert.rejects(sycm.open('https://dmp.taobao.com/'));
 await assert.rejects(dmp.input({kind:'click',x:1,y:1}),/画面/);
 assert.equal(calls.length,0);
 await bi.login();
 await dmp.login();
 await sycm.login();
 const dmpHome='https://dmp.taobao.com/index_new.html#!/compete/market-rank',sycmHome='https://sycm.taobao.com/';
 const signIn=home=>'https://login.taobao.com/member/login.jhtml?redirectURL='+encodeURIComponent(home);
 await dmp.landing();
 await sycm.landing();
 assert.deepEqual(calls.map(args=>args.at(-1)),['https://muyajuweiyu.ecbis.cn/workTable/workTableHome',signIn(dmpHome),signIn(sycmHome),dmpHome,sycmHome]);
 assert(calls.every(args=>args.includes('--allowed-domains')));
 await Promise.all([guest1.close(),guest2.close(),bi.close({discard:true}),dmp.close({discard:true}),sycm.close({discard:true})]);
});

test('corrupted private state fails closed, without sending cookies to the CLI or falling back to anonymous login',async t=>{
 const directory=await privateDirectory(t);
 const calls=[];
 const open=agentSessions({run:async(_,args)=>{calls.push(args);throw Error('sensitive');}});
 await writeFile(directory+'/tmall.key',Buffer.alloc(32));
 await writeFile(directory+'/tmall.bin','corrupted');
 const session=await open('tmall',{directory});
 await assert.rejects(session.login(),/无法读取/);
 await session.close();
 assert.deepEqual(calls,[]);
});

test('agent-browser handles login, interactive frames, gestures and encrypted per-site state across restarts',async t=>{
 const bin=process.env.AGENT_BROWSER_TEST_BIN;
 if(!bin)return t.skip('Set AGENT_BROWSER_TEST_BIN for the real CLI test');
 const execute=promisify(execFile),calls=[];
 const directory=await privateDirectory(t);
 // Intercept every navigation in a fresh browser before it contacts a remote site.
 // All synthetic identifiers below are test-only.
 function run(file,args,options){
  calls.push(args);
  if(args.at(-2)!=='open')return execute(file,args,options);
  return execute(file,[...args.slice(0,-2),'network','route','**/*','--body','{}'],options)
   .then(()=>execute(file,args,options));
 }
 const sessions=[];
 const launch=async(site,folder=directory)=>{
  const driver=await agentSessions({bin,run})(site,{directory:folder});
  sessions.push(driver);
  return driver;
 };
 t.after(async()=>{for(const session of sessions)await session.close({discard:true});});
 const item='https://detail.tmall.com/item.htm?id=1234';
 const session=await launch('tmall');
 await session.login();
 assert.equal(await session.blocked(),true);
 assert.equal(await session.preview(item),null);
 const page=await session.frame();
 assert.equal(page.host,'login.taobao.com');
 assert.match(page.image,/^data:image\/jpeg;base64,\/9j/);
 assert(page.width>300&&page.height>300);
 await session.open(item);
 await session.evaluate(`document.body.innerHTML='<input type="password" style="position:fixed;top:5px;left:5px;width:160px;height:50px"><div style="height:3500px"></div>';
 document.addEventListener('mouseup',e=>window.endX=e.clientX);true`);
 assert.equal(await session.blocked(),true);
 assert.equal(await session.preview(item),null);
 await session.frame();
 await assert.rejects(session.input({kind:'text',text:'synthetic-unfocused'}),/输入框/);
 for(const op of [{kind:'click',x:-1,y:2},{kind:'drag',x:1,y:2,toX:page.width,toY:1},{kind:'text',text:'x\n'},
  {kind:'key',key:'Control+r'},{kind:'eval'},{kind:'scroll',dy:-1290}])await assert.rejects(session.input(op),/无效/);
 await session.input({kind:'click',x:40,y:15});
 await session.input({kind:'text',text:'synthetic-login-001'});
 await session.input({kind:'key',key:'Backspace'});
 assert.equal(await session.evaluate('document.querySelector("input").value'),'synthetic-login-00');
 await session.input({kind:'drag',x:2,y:80,toX:250,toY:80});
 assert.equal(await session.evaluate('window.endX'),250);
 // Exercise real agent-browser mouse state across batches and interleaved
 // captures, on a local test document with no external requests.
 await session.evaluate(`window.manual=[]; for(const name of ['mousedown','mousemove','mouseup'])
   document.addEventListener(name,e=>window.manual.push([name,e.clientX,e.clientY,e.buttons]));true`);
 await session.pointer('start',[{x:30,y:80},{x:45,y:81}]);
 await session.frame();
 const held=await session.evaluate('window.manual');
 assert.deepEqual(held.slice(-2),[['mousedown',30,80,1],['mousemove',45,81,1]]);
 await session.pointer('move',[{x:60,y:84},{x:62,y:82}]);
 await session.frame();
 await session.pointer('end',[{x:67,y:83}]);
 assert.deepEqual((await session.evaluate('window.manual')).slice(-4),
  [['mousemove',60,84,1],['mousemove',62,82,1],['mousemove',67,83,1],['mouseup',67,83,0]]);
 await session.pointer('start',[{x:30,y:80},{x:36,y:81}]);
 await session.pointer('cancel',[]);
 await assert.rejects(session.pointer('move',[{x:60,y:84}]));
 assert.equal((await session.evaluate('window.manual')).at(-1)[0],'mouseup');
 await session.evaluate(`document.body.innerHTML='<p>Please drag the slider to verify</p>'`);
 assert.equal((await session.frame()).loginRequired,true);
 assert.equal(await session.blocked(),true);
 assert.equal(await session.preview(item),null);
 await assert.rejects(session.save(),/验证/);
 await session.input({kind:'scroll',dy:450});
 await session.evaluate(`document.body.innerHTML='403 Forbidden'`);
 await assert.rejects(session.blocked(),/受限/);
 await session.evaluate(`document.body.innerHTML='';document.cookie="session=synthetic-cookie; Path=/; Secure; SameSite=Lax";
 localStorage.setItem('id','synthetic-local');true`);
 assert.equal(await session.blocked(),false);
 assert.equal(await session.preview(item.replace('1234','4321')),null);
 assert.equal((await session.preview(item)).host,'detail.tmall.com');
 await session.save();
 await session.close({discard:true});
 const saved=await readFile(directory+'/tmall.bin');
 assert(!saved.toString().includes('synthetic-'));
 assert.equal((await stat(directory+'/tmall.bin')).mode&0o077,0);
 assert.deepEqual((await readdir(directory)).sort(),['tmall.bin','tmall.key']);
 const restored=await launch('tmall');
 await restored.open(item);
 assert.deepEqual(await restored.evaluate('[document.cookie,localStorage.getItem("id")]'),['session=synthetic-cookie','synthetic-local']);
 await restored.evaluate('document.cookie="session=different"');
 await restored.close({discard:true});
 assert.deepEqual(await readFile(directory+'/tmall.bin'),saved);
 const denied=await launch('tmall');
 await denied.open(item);
 await denied.evaluate("document.body.innerHTML='403 Forbidden';document.cookie='session=guest'");
 await assert.rejects(denied.save(),/受限/);
 await denied.close();
 assert.deepEqual(await readFile(directory+'/tmall.bin'),saved);
 const anotherDirectory=await privateDirectory(t);
 const other=await launch('tmall',anotherDirectory);
 await other.open(item);
 assert.deepEqual(await other.evaluate('[document.cookie,localStorage.getItem("id")]'),['',null]);
 await assert.rejects(other.save(),/保存失败/);
 await other.close();
 assert.notDeepEqual(await readFile(anotherDirectory+'/tmall.key'),await readFile(directory+'/tmall.key'));
 assert.deepEqual(await readdir(anotherDirectory),['tmall.key']);
 const supply=await launch('1688',await privateDirectory(t));
 const target='https://s.1688.com/selloffer/offer_search.htm?keywords=cup';
 await supply.open(target);
 await supply.evaluate('document.body.textContent="Please drag the slider to verify"');
 assert.equal((await supply.frame()).loginRequired,true);
 assert.equal(await supply.blocked(),true);
 await supply.evaluate("history.replaceState(null,'','/lost');document.body.textContent='403 Forbidden'");
 const lost=await supply.frame();
 assert.equal(lost.image,undefined);
 assert.match(lost.problem,/1688/);
 await supply.interactive('landing');
 let recovered;
 for(let attempt=0;attempt<10;attempt++){
  recovered=await supply.frame();
  if(recovered.image)break;
 }
 assert.equal(recovered.host,'s.1688.com');
 assert.match(recovered.image,/^data:image\/jpeg/);
 assert.equal(await supply.evaluate('location.href'),target);
 await supply.close({discard:true});
 assert(!JSON.stringify(calls).includes('synthetic-'));
});
