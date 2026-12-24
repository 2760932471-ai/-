import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';

test('索菲亚任务与慕雅居专属岗位分别保存，重启后不串空间',async t=>{
 const dir=mkdtempSync('checks/store-workspaces-');
 let spaces;
 t.after(async()=>{await spaces?.close();rmSync(dir,{recursive:true,force:true});});
 spaces=await createWorkspaceManager(dir);
 const muyaju=await ensureMuyajuWorkspace(spaces);
 const sofia=await spaces.save(null,{name:'索菲亚'});
 const p=await spaces.get(sofia.id);
 assert(p.workforce.view().employees.length>0);
 const input={executionMode:'flow',requestId:randomUUID(),text:'只根据已提供的素材做内容策划，不联网'};
 const task=await p.create(input);
 assert.equal(p.verifyStorage().goals,1);
 await spaces.close();
 spaces=await createWorkspaceManager(dir);
 const s=await spaces.get(sofia.id),m=await spaces.get(muyaju.id);
 assert.equal(s.goals()[0].id,task.id);
 assert.equal(m.goals().length,0);
 assert.equal((await spaces.get()).goals().length,0);
 assert.equal(s.runtimeSettings().guide,undefined);
 assert(m.runtimeSettings().guide);
 assert.equal((await s.create(input)).id,task.id);
 assert.equal(s.goals().length,1);
});
