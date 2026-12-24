import test from 'node:test';
import assert from 'node:assert/strict';
import {api,send,BUCKET} from './client.mjs';
const memory={favorites:[1],drafts:[],extra:[],reports:[],watched:[1,2]};
test('静态入口、素材和离线包均可通过 Worker 读取',async()=>{
 for(const path of ['/','/app.js','/sofia.html','/sofia.js','/sofia-assets.js','/sofia.css','/sofia-offline.zip']){
  const r=await send(path);assert.equal(r.status,200);const data=await r.arrayBuffer();assert(data.byteLength>150);
  if(path.endsWith('.zip'))assert.equal(new Uint8Array(data)[0],80);
  if(path==='/app.js')assert.match(new TextDecoder().decode(data),/site\/overview/);
 }
 assert.equal((await send('/.env')).status,404);
});
test('站点身份隔离，拒绝跨站写、跨空间保存和缺失登录',async()=>{
 assert.equal((await send('/api/workspaces',{user:''})).status,401);
 assert.equal((await send('/api/workspaces',{origin:'https://other.invalid',method:'POST',body:{name:'拒绝'}})).status,403);
 await api('sofia/studio','muyaju',null,'GET',403);
 const {items,health}=await api('site/overview');
 assert.equal(health.agentBrowser,false);
 assert.deepEqual(items[6].map(x=>x.id),['default','muyaju','sofia']);
 assert.equal(items[3].employees.length,17);
 assert(items[6][1].employeeBindings.includes('flow-muyaju-selection'));
 const initial=BUCKET.writes;
 await api('site/overview');await api('site/pump','default',{});assert.equal(BUCKET.writes,initial);
 const row=await api('workspaces','default',{name:'接口测试'},'POST',201);
 assert.equal((await api('workspaces')).at(-1).id,row.id);
 assert.equal((await api('workspaces','default',null,'GET',200,'second')).length,3);
});
test('保存、重新读取和冲突时只保留一个版本',async()=>{
 assert.deepEqual(await api('sofia/studio','sofia'),{version:0,memory:null});
 assert.deepEqual(await api('sofia/studio','sofia',{version:0,memory},'PUT'),{version:1});
 await api('sofia/studio','sofia',{version:0,memory},'PUT',409);
 const sendUpdate=n=>send('/api/sofia/studio',{workspace:'sofia',method:'PUT',body:{version:1,memory:{...memory,favorites:[n]}}});
 const results=await Promise.all([sendUpdate(3),sendUpdate(5)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const seen=await api('sofia/studio','sofia');
 assert.equal(seen.version,2);assert.deepEqual(seen.memory.favorites,[results[0].ok?3:5]);
 assert.equal((await api('sofia/studio','sofia',null,'GET',200,'second')).memory,null);
});
test('索菲亚作品可存入知识库，任务流可推进到验收，慕雅居不串任务',async()=>{
 const doc=await api('knowledge/documents','sofia',{baseId:'kb-default',title:'创意参考',body:'用玄关柜收纳鞋子，先检查柜门避让。',source:'合成示例',sku:'',size:700,overlap:100,confirmed:true,enabled:true});
 assert.equal((await api('knowledge/documents/'+doc.id,'sofia')).title,'创意参考');
 assert.equal((await api('knowledge','muyaju')).documents.length,0);
 const input={executionMode:'flow',requestId:crypto.randomUUID(),text:'只根据已提供的素材做内容策划，不联网'};
 const task=await api('goals','sofia',input,'POST',201);
 assert.equal((await api('goals','sofia',input,'POST',201)).id,task.id);
 for(let i=0;i<4;i++)await api('site/pump','sofia',{});
 const goals=await api('goals','sofia');
 assert.equal(goals.length,1);assert.equal(goals[0].stage,'review');
 assert.equal((await api('goals','muyaju')).length,0);
});
test('原有员工样例执行成功，本机 Chrome 功能明确不可用',async()=>{
 const input=await api('agents/insight/sample');
 const job=await api('agents/insight/test','default',{input},'POST',202);
 await api('site/pump','default',{});
 assert.equal((await api('runs')).find(x=>x.id===job.id).status,'succeeded');
 await api('browser-sessions','default',{action:'boot'},'POST',409);
 await api('browser-sessions','default',{action:'status'});
});
