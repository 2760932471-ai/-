import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'助手 启动 '));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const script=join(dir,'启动本机浏览器.command');
 await copyFile(new URL('../scripts/report-computer/启动本机浏览器.command',import.meta.url),script);
 const run=(file=script,env={})=>new Promise((resolve,reject)=>{
  const child=spawn('/bin/bash',[file],{cwd:tmpdir(),env:{...process.env,...env},stdio:['ignore','pipe','pipe']});
  let text='';child.stdout.on('data',v=>text+=v);child.stderr.on('data',v=>text+=v);child.on('error',reject);
  child.once('exit',code=>resolve({text,code}));
 });
 return {dir,script,run};
}
test('missing unpacked files and Node failures stay readable with an exact stage and nonzero exit',async t=>{
 const {dir,run}=await fixture(t);
 const missing=await run();assert.equal(missing.code,1);assert.match(missing.text,/检查解压目录/);
 await mkdir(join(dir,'scripts'));
 await writeFile(join(dir,'scripts/local-browser.mjs'),'console.error("synthetic startup failure");process.exitCode=41;');
 const failed=await run();assert.equal(failed.code,41);assert.match(failed.text,/synthetic startup failure/);assert.match(failed.text,/退出码 41/);
 await writeFile(join(dir,'scripts/local-browser.mjs'),'console.log("ready fixture");');
 const good=await run();assert.equal(good.code,0);assert.match(good.text,/ready fixture/);assert.doesNotMatch(good.text,/启动未完成/);
 await mkdir(join(dir,'scripts/report-computer'));
 const nested=join(dir,'scripts/report-computer/启动本机浏览器.command');
 await copyFile(new URL('../scripts/report-computer/启动本机浏览器.command',import.meta.url),nested);
 const project=await run(nested);assert.equal(project.code,0);assert.match(project.text,/ready fixture/);
});
test('a simulated Mac download failure identifies the Node stage without proceeding to the browser',async t=>{
 const {dir,script,run}=await fixture(t);
 await mkdir(join(dir,'scripts'));await writeFile(join(dir,'scripts/local-browser.mjs'),'throw Error("must not run");');
 const bin=join(dir,'bin');await mkdir(bin);
 for(const [name,body] of Object.entries({uname:'case "$1" in -s) echo Darwin;; -m) echo arm64;; esac',node:'exit 1',npm:'exit 0',curl:'echo "download fixture failed" >&2; exit 28'}))
  await writeFile(join(bin,name),'#!/bin/bash\n'+body+'\n',{mode:0o700});
 const fail=await run(script,{PATH:bin+':/usr/bin:/bin'});
 assert.equal(fail.code,1);assert.match(fail.text,/download fixture failed/);assert.match(fail.text,/准备 Node.js 22/);assert.doesNotMatch(fail.text,/must not run/);
});
test('closing the launcher terminates its helper without leaving a background process', {timeout:10000},async t=>{
 const {dir,script}=await fixture(t);
 await mkdir(join(dir,'scripts'));
 await writeFile(join(dir,'scripts/local-browser.mjs'),'console.log("helper-pid="+process.pid);setInterval(()=>{},1000);');
 const child=spawn('/bin/bash',[script],{stdio:['ignore','pipe','pipe']});
 const closed=once(child,'close');
 let pid;
 t.after(()=>{child.kill('SIGTERM');if(pid){try{process.kill(pid,'SIGTERM');}catch{}}});
 let output='';
 for await(const chunk of child.stdout){
  output+=chunk;
  const match=output.match(/helper-pid=(\d+)/);
  if(match){pid=Number(match[1]);child.kill('SIGTERM');break;}
 }
 const [code]=await closed;
 assert.equal(code,0);assert.ok(pid);
 assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});
