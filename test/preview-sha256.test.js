import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';

test('offline file revisions and MCP identities use the same SHA-256 digests as the server',async()=>{
 const context=createContext({TextEncoder});
 runInContext(await readFile(new URL('../scripts/preview-sha256.js',import.meta.url),'utf8'),context);
 for(const chunks of [[''],['abc'],['中文文件：验收 v2'],['a'.repeat(1000)],['connector-id','\n','tool_name']]){
  const browser=context.previewCreateHash('sha256'),server=createHash('sha256');
  for(const value of chunks){browser.update(value);server.update(value);}
  assert.equal(browser.digest('hex'),server.digest('hex'));
 }
});
