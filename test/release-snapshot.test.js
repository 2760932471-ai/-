import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readdir,readFile,stat,rm,symlink,link} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join,parse} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli=fileURLToPath(new URL('../scripts/release-snapshot.mjs',import.meta.url));
const execute=promisify(execFile);
const patch='diff --git a/src/app.js b/src/app.js\n--- a/src/app.js\n+++ b/src/app.js\n@@ -1 +1 @@\n-old\n+new\n';
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'private-workbench-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const cwd=join(dir,'project'),db=join(dir,'external-store');
 await mkdir(join(cwd,'src'),{recursive:true});
 await mkdir(db);
 await writeFile(join(cwd,'src/app.js'),'old\n');
 await writeFile(join(cwd,'.env'),'PRIVATE_TEST=1\n');
 await writeFile(join(db,'platform.json'),'{}\n');
 const diff=join(dir,'upgrade.patch');
 await writeFile(diff,patch);
 const run=(data,...args)=>execute(process.execPath,[cli,...args],{cwd,env:{...process.env,DATA_DIR:data}});
 return {run,dir,cwd,db,diff};
}
test('private upgrade snapshot keeps external DATA_DIR and source files separate and refuses to undo later edits',async t=>{
 const {run,cwd,db,diff}=await setup(t);
 const {stdout}=await run(db,'upgrade','0.56.7',diff);
 const backup=stdout.trim();
 const files=async name=>readdir(join(backup,name));
 assert.deepEqual(await files('business'),['platform.json']);
 assert.deepEqual(await files('code'),['src']);
 assert.equal(await readFile(join(backup,'code/src/app.js'),'utf8'),'old\n');
 if(process.platform!=='win32')assert.equal((await stat(backup)).mode&0o077,0);
 const app=join(cwd,'src/app.js');
 await writeFile(app,'new\n');
 await run(db,'seal',backup);
 assert.equal((await run(db,'previous')).stdout.trim(),'0.56.7');
 await writeFile(app,'manual edit\n');
 await assert.rejects(run(db,'rollback','0.56.7',diff),/本地源码已有改动/);
 assert.equal(await readFile(app,'utf8'),'manual edit\n');
});
test('snapshot refuses source, system, backup and linked business paths before marking any copy installed',async t=>{
 const {run,cwd,db,diff,dir}=await setup(t);
 for(const root of [cwd,join(cwd,'src'),join(cwd,'.data/upgrade-backups'),join(cwd,'.git'),parse(cwd).root]){
  await assert.rejects(run(root,'stopped'),/重叠/);
 }
 if(process.platform==='win32')return;
 const outside=join(dir,'external');
 await writeFile(outside,'secret');
 await symlink(outside,join(db,'credentials'));
 await assert.rejects(run(db,'upgrade','0.56.7',diff),/链接/);
 await rm(join(db,'credentials'));
 await link(outside,join(db,'linked'));
 await assert.rejects(run(db,'upgrade','0.56.7',diff),/硬链接/);
 await assert.rejects(run(db,'previous'),/没有匹配/);
});

test('interruption between patch and seal retains a verified way back, never endorses different code',async t=>{
 const {run,cwd,db,diff}=await setup(t);
 const app=join(cwd,'src/app.js');
 const path=(await run(db,'upgrade','0.56.7',diff)).stdout.trim();
 const prepared=JSON.parse(await readFile(join(path,'prepared.json'),'utf8'));
 assert.equal(prepared.previous,'0.56.7');
 assert.equal(await readFile(app,'utf8'),'old\n');
 assert.deepEqual((await readdir(path)).filter(name=>name.startsWith('check-')),[]);
 await assert.rejects(run(db,'seal',path),/源码与预演结果不一致/);
 await writeFile(app,'custom\n');
 await assert.rejects(run(db,'rollback','0.56.7',diff),/本地源码已有改动/);
 await writeFile(app,'new\n');
 assert.equal((await run(db,'previous')).stdout.trim(),'0.56.7');
 await run(db,'rollback','0.56.7',diff);
 await writeFile(app,'old\n');
 await run(db,'restored');
 await assert.rejects(run(db,'previous'),/没有匹配/);
 assert.equal(await readFile(join(db,'platform.json'),'utf8'),'{}\n');
});
test('a patch which cannot be applied fails in a separate directory before writing to the project',async t=>{
 const {run,cwd,db,diff}=await setup(t);
 const app=join(cwd,'src/app.js');
 await writeFile(app,'edited before install\n');
 await assert.rejects(run(db,'upgrade','0.56.7',diff));
 assert.equal(await readFile(app,'utf8'),'edited before install\n');
 await assert.rejects(run(db,'previous'),/没有匹配/);
});
