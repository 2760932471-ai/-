import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {parseEnv} from 'node:util';
import {authorizeModelHost,keepModelHosts} from '../scripts/authorize-model-host.mjs';

const host='model.example.org',prompt='https://Model.Example.Org:8843/hidden/v1/chat/completions';
const sample='MODEL_SECRET_PRIMARY=credential-test\r\nexport AGENT_ALLOWED_HOSTS = "old.example.org, Image.example.org"  # keep\r\nHOME_MODE=on';
function fixture(t,content){
 const root=mkdtempSync(join(tmpdir(),'model-env-')),file=join(root,'.env');
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 writeFileSync(join(root,'package.json'),JSON.stringify({name:'muyaju-digital-employee',version:'0.57.8',type:'module'}));
 mkdirSync(join(root,'src','agents'),{recursive:true});
 for(const name of ['registry.js','builtins.js'])copyFileSync(new URL('../src/agents/'+name,import.meta.url),join(root,'src','agents',name));
 if(content!==undefined)writeFileSync(file,content,{mode:0o640});
 const output=[],opts={root,env:{},resolve:async(name,options)=>{
  assert.equal(name,host);assert.equal(options.all,true);return [{address:'8.8.8.8'}];
 },print:s=>output.push(s)};
 const run=(input=prompt,confirm='YES',extra={})=>{
  const answers=[input,confirm];
  return authorizeModelHost({...opts,ask:async()=>answers.shift(),...extra});
 };
 return {root,file,run,output,backups:()=>readdirSync(root).filter(s=>s.startsWith('muyaju-backup-'))};
}

test('只核对或取消不写盘，确认后保留原域名、注释、权限和私有备份，重跑幂等',async t=>{
 const {root,file,run,output,backups}=fixture(t,sample);
 const mode=statSync(file).mode&0o777;
 assert.equal(await run(prompt,'YES',{check:true}),false);
 assert.equal(await run(host,'no'),false);
 assert.equal(readFileSync(file,'utf8'),sample);
 assert.deepEqual(backups(),[]);
 assert.equal(await run(),true);
 assert.equal(readFileSync(file,'utf8'),sample.replace('Image.example.org','Image.example.org,'+host));
 assert.equal(statSync(file).mode&0o777,mode);
 assert.equal(await run(host),true);
 assert.equal(await run(host,'',{check:true}),true);
 assert.equal(backups().length,1);
 const backup=join(root,backups()[0],'.env');
 assert.equal(readFileSync(backup,'utf8'),sample);
 if(process.platform!=='win32')assert.equal(statSync(backup).mode&0o077,0);
 assert.match(output.join(' '),/model\.example\.org/);
 assert.doesNotMatch(output.join(' '),/credential-test|old\.example|Image\.example|hidden|https:|8843|chat\/completions/);
});

test('进程变量优先时给出不泄露原名单的增量指令，空目录只新建 .env',async t=>{
 const {file,run,output,backups}=fixture(t);
 const env={AGENT_ALLOWED_HOSTS:'other.example.org'};
 assert.equal(await run(host,'YES',{env}),true);
 assert.deepEqual(parseEnv(readFileSync(file,'utf8')),{AGENT_ALLOWED_HOSTS:host});
 assert.equal(backups().length,0);
 if(process.platform!=='win32')assert.equal(statSync(file).mode&0o077,0);
 assert.equal(await run(host,'',{env,check:true}),false);
 assert.equal(await run(host,'',{env:{AGENT_ALLOWED_HOSTS:host.toUpperCase()},check:true}),true);
 assert.match(output.join(' '),/export AGENT_ALLOWED_HOSTS=.*model\.example\.org/);
 assert.doesNotMatch(output.join(' '),/other\.example/);
});

test('地址校验拒绝凭证、IP、通配符、内网和混合解析，不写入也不回显密钥',async t=>{
 const {file,run,output,backups}=fixture(t);
 for(const input of ['*.example.org','https://example.org?secret=credential-test','https://credential-test@model.example.org',
   'http://model.example.org/api','model.example.org,user.example.org','127.0.0.1','https://[::1]/','abc.local','https://127.1/','-bad.example.org'])
  await assert.rejects(run(input),/仅接受/);
 for(const address of ['10.1.1.2','127.0.0.1','::1','fc00::a','169.254.169.254'])
  await assert.rejects(run(prompt,'YES',{resolve:async()=>[{address:'8.8.8.8'},{address}]}),/非公网/);
 await assert.rejects(run(host,'YES',{resolve:async()=>{throw Error('credential-test');}}),/解析失败/);
 assert.doesNotMatch(output.join(' '),/credential-test/);
 assert.deepEqual(backups(),[]);
 assert.ok(!existsSync(file));
});

test('多重定义、并发修改或软链接时停止，不覆盖原文件',async t=>{
 const {root,file,run}=fixture(t,sample+'\nAGENT_ALLOWED_HOSTS=another.example.org');
 await assert.rejects(run(),/安全编辑/);
 writeFileSync(file,sample);
 await assert.rejects(run(prompt,'YES',{ask:async message=>{
  if(!message.includes('YES'))return host;
  writeFileSync(file,'KEEP=1');return 'YES';
 }}),/已修改/);
 assert.equal(readFileSync(file,'utf8'),'KEEP=1');
 if(process.platform!=='win32'){
  rmSync(file);symlinkSync(join(root,'package.json'),file);
  await assert.rejects(run(),/普通文件/);
 }
});

const stub="import dns from 'node:dns/promises';import{syncBuiltinESMExports}from'node:module';dns.lookup=async()=>[{address:'8.8.8.8'}];syncBuiltinESMExports();";
test('旧目录可从 Git 的单文件内容直接启动，--check 无授权时不写盘',t=>{
 const {root,file}=fixture(t);
 const script=readFileSync(new URL('../scripts/authorize-model-host.mjs',import.meta.url),'utf8');
 const run=(args,answer)=>spawnSync(process.execPath,['--input-type=module','-e',stub+script,'--',...args],
  {cwd:root,input:prompt+'\n'+answer+'\n',encoding:'utf8',env:{AGENT_ALLOWED_HOSTS:''}});
 const check=run(['--check'],'YES');
 assert.equal(check.status,1);
 assert.match(check.stdout,/model\.example\.org/);
 assert.ok(!existsSync(file));
 const update=run([],'YES');
 assert.equal(update.status,0,update.stderr+update.stdout);
 assert.doesNotMatch(update.stdout,/hidden/);
 assert.equal(parseEnv(readFileSync(file,'utf8')).AGENT_ALLOWED_HOSTS,host);
});

test('显式保留授权只解析新增裸域名，多次合并不重复且不打印名单，保留原配置与备份',async t=>{
 const {root,file,backups}=fixture(t,sample),queries=[],logs=[];
 const settings={root,env:{AGENT_ALLOWED_HOSTS:'IMAGE.example.org, new.example.org,OTHER.example.org,NEW.example.org'},
  resolve:async name=>{queries.push(name);return [{address:'8.8.8.8'}];},print:s=>logs.push(s)};
 await keepModelHosts(settings);
 await keepModelHosts(settings);
 assert.deepEqual(queries,['new.example.org','other.example.org']);
 assert.equal(readFileSync(file,'utf8'),sample.replace('Image.example.org','Image.example.org,new.example.org,other.example.org'));
 assert.equal(backups().length,1);
 assert.equal(readFileSync(join(root,backups()[0],'.env'),'utf8'),sample);
 assert.doesNotMatch(logs.join(' '),/credential-test|example\.org/);
});

test('任一域名不合法、无公网解析或配置被并发修改时不写入整批名单',async t=>{
 const {root,file,backups}=fixture(t,sample);
 const run=(hosts,resolve)=>keepModelHosts({root,env:{AGENT_ALLOWED_HOSTS:hosts},resolve});
 for(const hosts of ['','https://new.example.org','*.example.org','tenant.example.org?credential-test','127.0.0.1','new.example.org,\nBAD=1']){
  await assert.rejects(run(hosts,async()=>assert.fail('无效名单不得查询')),/仅接受/);
 }
 await assert.rejects(run('new.example.org,blocked.example.org',async name=>
  [{address:name.startsWith('blocked.')?'10.0.0.1':'8.8.8.8'}]),/非公网/);
 assert.equal(readFileSync(file,'utf8'),sample);
 assert.deepEqual(backups(),[]);
 await assert.rejects(run(host,async()=>{writeFileSync(file,'UPDATED=1');return [{address:'8.8.8.8'}];}),/未覆盖/);
 assert.equal(readFileSync(file,'utf8'),'UPDATED=1');
});

test('--keep-model-hosts 仅显式启用时持久化，重启可从 .env 读取且不会泄露配置',t=>{
 const {root,file}=fixture(t,sample);
 mkdirSync(join(root,'scripts'));
 copyFileSync(new URL('../scripts/authorize-model-host.mjs',import.meta.url),join(root,'scripts/authorize-model-host.mjs'));
 const run=value=>spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),
  'scripts/authorize-model-host.mjs','--keep-model-hosts'],{cwd:root,env:{AGENT_ALLOWED_HOSTS:value},encoding:'utf8'});
 const denied=run('https://credential-test@model.example.org');
 assert.equal(denied.status,1);
 assert.equal(readFileSync(file,'utf8'),sample);
 const allowed=run('generativelanguage.googleapis.com,api.openai.com');
 assert.equal(allowed.status,0,allowed.stderr);
 assert.doesNotMatch(denied.stdout+denied.stderr+allowed.stdout+allowed.stderr,/credential-test|example\.org|googleapis\.com|openai\.com/);
 assert.equal(parseEnv(readFileSync(file,'utf8')).AGENT_ALLOWED_HOSTS,'old.example.org, Image.example.org,generativelanguage.googleapis.com,api.openai.com');
});

test('--for-launch 只为需补充的进程授权返回精确域名，取消、失败和无覆盖时标准输出为空',t=>{
 const {root,file}=fixture(t);
 mkdirSync(join(root,'scripts'));
 copyFileSync(new URL('../scripts/authorize-model-host.mjs',import.meta.url),join(root,'scripts/authorize-model-host.mjs'));
 const run=(env,answer='YES',value=prompt)=>spawnSync(process.execPath,
  ['--import','data:text/javascript,'+encodeURIComponent(stub),'scripts/authorize-model-host.mjs','--for-launch'],
  {cwd:root,input:value+'\n'+answer+'\n',encoding:'utf8',env});
 const override={AGENT_ALLOWED_HOSTS:'other.example.org'};
 for(const result of [run(override,'no'),run(override,'YES','https://127.0.0.1/')]){
  assert.equal(result.status,1);
  assert.equal(result.stdout,'');
  assert.ok(!existsSync(file));
 }
 const normal=run({});
 assert.equal(normal.status,0,normal.stderr);
 assert.equal(normal.stdout,'');
 assert.match(normal.stderr,/输入隐藏[\s\S]*YES/);
 assert.equal(parseEnv(readFileSync(file,'utf8')).AGENT_ALLOWED_HOSTS,host);
 for(const env of [override,{AGENT_ALLOWED_HOSTS:''}]){
  const merge=run(env);
  assert.equal(merge.status,0,merge.stderr);
  assert.equal(merge.stdout,host+'\n');
  assert.match(merge.stderr,/export AGENT_ALLOWED_HOSTS=.*model\.example\.org/);
  assert.doesNotMatch(merge.stderr,/other\.example|hidden|chat\/completions/);
 }
 const duplicate=run({AGENT_ALLOWED_HOSTS:host.toUpperCase()});
 assert.equal(duplicate.status,0,duplicate.stderr);
 assert.equal(duplicate.stdout,'');
});
