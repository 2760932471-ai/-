// The separate deployment loads its own bundle and migrations relative to
// its project. Build only the four pinned sources in a disposable directory.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

test('the standalone video relay builds and runs its complete suite from a clean checkout',()=>{
 const dir=mkdtempSync(join(tmpdir(),'sofia-relay-'));
 try{
  const root=new URL('../sofia-production/',import.meta.url);
  const book=readFileSync(new URL('relay.sha256',root),'utf8').trim().split('\n');
  const names=new Set(['relay.mjs','build.mjs','test.mjs','drizzle/0000_relay.sql']);
  mkdirSync(join(dir,'drizzle'));
  for(const entry of book){
   const [sha,name]=entry.split('  relay/');
   assert.ok(names.delete(name));
   const bytes=readFileSync(new URL('relay/'+name,root));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
   writeFileSync(join(dir,name),bytes);
  }
  assert.equal(names.size,0);
  for(const args of [['build.mjs'],['build.mjs','--check'],['test.mjs']]){
   execFileSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:60000,stdio:'pipe'});
  }
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }
});
