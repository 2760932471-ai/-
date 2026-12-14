import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {copyFile,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';

// Keep the install path, CLI, npm and all writes in a throwaway project.
// Even with the real CLI installed, no test below downloads or launches it.
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'browser setup-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const env={PATH:dir,HOME:dir,AGENT_BROWSER_BIN:null,AGENT_BROWSER_EXECUTABLE_PATH:null,MODEL_SECRET_PROVISION:'do-not-forward'};
 for(const [key,value] of Object.entries(env)){
  const old=process.env[key];
  if(value===null)delete process.env[key];else process.env[key]=value;
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 }
 const src=join(dir,'src/browser');
 await mkdir(src,{recursive:true});
 await writeFile(join(dir,'package.json'),'{"type":"module"}');
 await copyFile(new URL('../src/browser/provision.js',import.meta.url),join(src,'provision.js'));
 await writeFile(join(src,'../environment.js'),'');
 await writeFile(join(src,'agent-browser.js'),
  'export {browserEnv} from '+JSON.stringify(new URL('../src/browser/agent-browser.js',import.meta.url).href)+';export const defaultCLI=process.env.HOME+"/cli";');
 const module=await import(pathToFileURL(join(src,'provision.js')));
 const script=(name,body)=>writeFile(join(dir,name),'#!/bin/sh\n[ -z "$MODEL_SECRET_PROVISION" ] || exit 99\n'+body+'\n',{mode:0o700});
 await script('npm','echo "$@" >> "$HOME/install"; echo "private npm URL / user=private npm E403" >&2; exit 1');
 return {dir,script,...module};
}

test('provisioner probes real executables, returns offline options, respects explicit paths and hides host settings',async t=>{
 const {dir,script,provisionBrowser,supportsPortable}=await fixture(t);
 await script('cli','echo agent-browser 0.45.0');
 await script('custom chrome','echo Chromium 150.0');
 process.env.AGENT_BROWSER_EXECUTABLE_PATH=join(dir,'custom chrome');
 const notes=[];
 assert.equal(supportsPortable(),false);
 assert.deepEqual(await provisionBrowser({install:true,portable:true,onProgress:n=>notes.push(n)}),
  {bin:join(dir,'cli'),executable:join(dir,'custom chrome')});
 assert(notes.some(n=>n.includes('Chromium')));
 process.env.AGENT_BROWSER_EXECUTABLE_PATH=join(dir,'private');
 await assert.rejects(provisionBrowser({install:true}),e=>e.code==='BROWSER_EXECUTABLE'&&!e.publicMessage.includes(dir));
 process.env.AGENT_BROWSER_BIN=join(dir,'private');
 await assert.rejects(provisionBrowser({install:true}),e=>e.code==='BROWSER_BIN'&&!e.publicMessage.includes(dir));
 assert.equal(existsSync(join(dir,'install')),false);
});

test('missing or unusable native CLI is retried only on request, with optional packages, scrubbed diagnostics and no install scripts',async t=>{
 const {dir,script,provisionBrowser}=await fixture(t);
 await script('cli','echo "Error: No binary found" >&2; exit 1');
 await assert.rejects(provisionBrowser(),e=>e.code==='BROWSER_CLI_MISSING');
 assert.equal(existsSync(join(dir,'install')),false);
 await assert.rejects(provisionBrowser({install:true}),e=>{
  assert.equal(e.code,'BROWSER_NETWORK');
  assert.equal(e.publicMessage,e.message);
  assert.match(e.publicMessage,/npm/);
  assert.doesNotMatch(e.publicMessage,/private|user=/);
  return true;
 });
 const line=await readFile(join(dir,'install'),'utf8');
 for(const flag of ['agent-browser@0.45.0','--include=optional','--ignore-scripts'])assert(line.includes(flag));
});

test('independent Linux Chromium reuses a checked cached binary, and cleans a failed download',async t=>{
 const {dir,script,provisionBrowser,supportsPortable}=await fixture(t);
 if(!supportsPortable())return;
 await script('cli','echo agent-browser 0.45.0');
 await assert.rejects(provisionBrowser({portable:true}),e=>e.code==='BROWSER_MISSING');
 await assert.rejects(provisionBrowser({portable:true,install:true}),e=>e.code==='BROWSER_NETWORK'&&!e.publicMessage.includes('private'));
 const tools=join(dir,'.agent-browser-tools');
 assert.deepEqual(await readdir(tools),[]);
 const install=await readFile(join(dir,'install'),'utf8');
 const version=install.match(/@sparticuz\/chromium@(\d+\.\d+\.\d+)/)[1];
 await script('npm','/bin/mkdir -p "$3/node_modules/@sparticuz/chromium/bin"; echo invalid >"$3/node_modules/@sparticuz/chromium/bin/chromium.br"');
 await assert.rejects(provisionBrowser({portable:true,install:true}),e=>e.code==='BROWSER_CHECKSUM');
 assert.deepEqual(await readdir(tools),[]);
 const folder='.agent-browser-tools/chromium-'+version;
 await mkdir(join(dir,folder));
 await script(folder+'/launch','echo Chromium 158');
 assert.deepEqual(await provisionBrowser(),{bin:join(dir,'cli'),executable:join(dir,folder,'launch'),portable:true});
});
