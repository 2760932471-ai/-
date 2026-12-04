import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';

const mapping={fields:[{field:'tag',operator:'eq',input:'#tag',appliedText:'会员标签：{value}'}],
 previewButton:'#preview',resultVersion:'.revision',appliedRows:'.conditions li',count:'#total'};
const connection={provider:'browser',enabled:true,name:'测试会员系统',endpoint:'https://cdp.example/preview',mapping};

async function fixture(t){
 const dir=await mkdtemp('/tmp/cdp-task-run-');t.after(()=>rm(dir,{force:true,recursive:true}));
 const p=await createPlatform(dir);
 const config=await p.connectors.save(null,connection);
 const g=await p.create({requestId:randomUUID(),text:'在 CDP 预览标签为金卡的会员人数',executionMode:'flow'});
 for(let i=0;i<5;i++)await p.pump();
 const read=()=>p.goals().find(goal=>goal.id===g.id);
 const step=()=>read().flow.nodes.find(node=>node.capability==='cdp.preview');
 assert.equal(step()?.status,'needs_input');
 const act=(kind,requestId,details={})=>p.action(g.id,{kind,expectedVersion:g.version,nodeId:step().id,requestId,...details});
 const receipt=()=>({conditions:[{field:'tag',operator:'eq',value:'金卡'}],appliedRows:['会员标签：金卡'],count:0,dataUpdatedAt:null,observedAt:new Date().toISOString()});
 return {p,config,read,step,act,receipt,g};
}

test('a CDP browser preview requires the actual page filters and delivers zero as a valid aggregate',async t=>{
 const {p,act,receipt,step,read,g}=await fixture(t);
 const id=randomUUID();
 await act('startCdpPreview',id);
 await act('startCdpPreview',id);
 await assert.rejects(act('startCdpPreview',randomUUID()),/已有浏览器/);
 const valid=receipt();
 for(const change of [{count:-1},{appliedRows:['会员标签：银卡']},{conditions:[]},{count:'0'}]){
  await assert.rejects(act('finishCdpPreview',id,{receipt:{...valid,...change}}));
 }
 assert.equal(step().status,'needs_input');
 await act('finishCdpPreview',id,{receipt:valid});
 await act('finishCdpPreview',id,{receipt:valid});
 for(let i=0;i<4;i++)await p.pump();
 assert.equal(step().status,'succeeded');
 const files=read().artifacts.filter(a=>a.browserRequestId===id);
 assert.equal(files.length,1);assert.equal(files[0].requiredForAcceptance,true);
 assert.match(files[0].body,/0 人/);assert.match(files[0].body,/页面未提供/);
 await p.action(g.id,{kind:'artifact_review',expectedVersion:g.version,artifactId:files[0].id,artifactRevision:files[0].artifactRevision,decision:'accept'});
 assert.equal(read().stage,'completed');
 await act('finishCdpPreview',id,{receipt:valid});
 assert.equal(read().stage,'completed');
});

test('a changed CDP connection invalidates an in-flight result and a retry preserves operator history',async t=>{
 const {p,act,step,receipt,config,read}=await fixture(t);
 const id=randomUUID();
 await act('startCdpPreview',id);
 await p.connectors.save(config.id,{...connection,revision:config.revision,name:'新版测试连接'});
 await assert.rejects(act('finishCdpPreview',id,{receipt:receipt()}),/已变化/);
 assert.equal(read().artifacts.some(a=>a.browserRequestId),false);
 const retry=randomUUID();
 await act('startCdpPreview',retry);
 await act('failCdpPreview',retry,{error:'页面要求重新登录'});
 assert.match(step().error,/重新登录/);
 await act('failCdpPreview',retry,{error:'页面要求重新登录'});
 await assert.rejects(act('startCdpPreview',retry),/已结束/);
 const fresh=randomUUID();await act('startCdpPreview',fresh);
 await act('finishCdpPreview',fresh,{receipt:receipt()});
 assert.equal(step().cdpReceipt.connectionName,'新版测试连接');
});
