import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,readdirSync,statSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'report-backup-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const folders=join(dir,'report-backups');
 const run=()=>spawnSync(process.execPath,['scripts/backup-reports.mjs'],{encoding:'utf8',env:{...process.env,DATA_DIR:dir}});
 return {dir,folders,run};
}

test('a local SQLite backup includes committed WAL rows, leaves sources alone and skips deleted or uninitialized spaces',t=>{
 const {dir,folders,run}=fixture(t);
 assert.equal(run().status,0);
 assert.deepEqual(readdirSync(dir),[]);
 const workspaces=['default','active','removed','future'];
 writeFileSync(join(dir,'workspaces.json'),JSON.stringify(workspaces.map(id=>({id,deletedAt:id==='removed'?1:null}))));
 const file=id=>join(dir,'workspaces',id,'reports.sqlite');
 for(const id of workspaces.slice(1))mkdirSync(join(dir,'workspaces',id),{recursive:true});
 const root=join(dir,'reports.sqlite');
 const db=new DatabaseSync(root);
 db.exec('CREATE TABLE report_rows(id INTEGER);INSERT INTO report_rows VALUES (1)');
 db.close();
 const original=readFileSync(root);
 writeFileSync(file('removed'),'not an active report');
 const wal=new DatabaseSync(file('active'));
 try{
  wal.exec('PRAGMA journal_mode=WAL;CREATE TABLE report_rows(id INTEGER);INSERT INTO report_rows VALUES (1),(2);'+
   'CREATE TABLE daily_reports(complete INTEGER);INSERT INTO daily_reports VALUES (1),(0);');
  for(let i=0;i<2;i++){
   const result=run();
   assert.equal(result.status,0,result.stderr);
   assert.match(result.stdout,/active.sqlite.*2 行.*1 条/);
   assert.equal(readdirSync(folders).length,i+1);
  }
  for(const folder of readdirSync(folders)){
   const path=join(folders,folder);
   assert.deepEqual(readdirSync(path).sort(),['active.sqlite','default.sqlite']);
   const copy=join(path,'active.sqlite');
   assert.equal(statSync(copy).mode&0o077,0);
   const check=new DatabaseSync(copy,{readOnly:true});
   try{assert.equal(check.prepare('SELECT SUM(id) AS n FROM report_rows').get().n,3);}
   finally{check.close();}
  }
  assert.equal(existsSync(file('future')),false);
  assert.deepEqual(readFileSync(root),original);
 }finally{wal.close();}
});

test('a backup refuses to follow a report database symlink',t=>{
 const {dir,run,folders}=fixture(t);
 const unrelated=join(dir,'unrelated');
 writeFileSync(unrelated,'keep');
 symlinkSync(unrelated,join(dir,'reports.sqlite'));
 assert.notEqual(run().status,0);
 assert.equal(existsSync(folders),false);
 assert.equal(readFileSync(unrelated,'utf8'),'keep');
});
