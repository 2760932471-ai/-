import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {activeBrowserConnection} from '../src/browser-connection.js';
import {acceptedCdpPages,rejectedCdpPages} from './fixtures/cdp-page-urls.js';

const mapping={
 fields:[{field:'tag',operator:'eq',input:'#memberTag',appliedText:'会员标签 = {value}'}],
 previewButton:'#preview',resultVersion:'#previewRun',appliedRows:'.applied-filter',count:'#count'
};
const settings={provider:'browser',name:'会员 CDP',enabled:true,endpoint:'https://cdp.intranet.example/audiences',mapping};
async function workspace(t){
 const directory=await mkdtemp('/tmp/cdp-browser-connection-');
 t.after(()=>rm(directory,{recursive:true,force:true}));
 return {directory,platform:await createPlatform(directory)};
}

test('CDP entry URLs preserve static hashbang routes and distinguish transport from fragment errors',async t=>{
 const {platform}=await workspace(t);
 for(const endpoint of acceptedCdpPages){
  const saved=await platform.connectors.save(null,{...settings,enabled:false,mapping:null,endpoint});
  assert.equal(saved.endpoint,endpoint);
  assert.equal(platform.connectors.get(saved.id).endpoint,endpoint);
 }
 for(const [endpoint,message] of rejectedCdpPages){
  await assert.rejects(()=>platform.connectors.save(null,{...settings,enabled:false,mapping:null,endpoint}),message,endpoint);
 }
});

test('paired session configuration is workspace-local, versioned and separate from callable connector tools',async t=>{
 const {directory,platform}=await workspace(t),other=await workspace(t);
 const c=await platform.connectors.save(null,settings);
 assert.equal(c.status,'configured');assert.equal(c.ready,false);
 assert.equal(c.scope,'audience.preview');assert.equal(c.sessionRef,'paired-browser');
 assert.deepEqual(c.mapping,mapping);assert.deepEqual(c.tools,[]);
 assert.deepEqual(platform.connectors.definitions({includeUnavailable:true}).filter(tool=>tool.connectorId===c.id),[]);
 assert.deepEqual(other.platform.connectors.view().connectors.filter(row=>row.provider==='browser'),[]);
 await assert.rejects(()=>platform.connectors.test(c.id,{revision:c.revision}),/配对/);
 await assert.rejects(()=>platform.connectors.updateTools(c.id,{revision:c.revision,tools:[]}),/人群预览/);
 await assert.rejects(()=>platform.connectors.save(null,settings),/先停用/);
 const restored=await createPlatform(directory);
 assert.deepEqual(restored.connectors.get(c.id).mapping,c.mapping);
 const load=async()=>activeBrowserConnection(JSON.parse(await readFile(directory+'/platform.json','utf8')));
 assert.equal((await load()).revision,c.revision);
 const disabled=await restored.connectors.save(c.id,{...settings,enabled:false,revision:c.revision});
 assert.equal(disabled.revision,c.revision+1);assert.equal(await load(),null);
 await assert.rejects(()=>restored.connectors.save(c.id,{...settings,revision:c.revision}),/已变化/);
 const route='http://127.0.0.1:9001/#/audiences/preview';
 await restored.connectors.save(null,{...settings,name:'测试 CDP',endpoint:route});
 assert.equal((await load()).name,'测试 CDP');
 assert.equal((await load()).endpoint,route);
});

test('CDP connection accepts only bounded preview mappings and declares the paired session',async t=>{
 const {platform}=await workspace(t);
 for(const override of [
  {endpoint:'https://someone:secret@cdp.example/preview'},{endpoint:'https://cdp.example/preview?token=secret'},
  {endpoint:'https://cdp.example/#/audiences?token=secret'},{endpoint:'https://cdp.example/#access_token=secret'},
  {endpoint:'http://cdp.example/preview'},{password:'secret'},{scope:'audience.save'},
  {sessionRef:'some-other-session'},
  {mapping:{...mapping,fields:[...mapping.fields,...mapping.fields]}},
  {mapping:{...mapping,fields:[{...mapping.fields[0],appliedText:'任意值'}]}},
  {mapping:{...mapping,fields:[{...mapping.fields[0],field:'unknown'}]}},
  {mapping:{...mapping,saveButton:'#save'}},{mapping:{...mapping,resultVersion:''}}
 ]){
  await assert.rejects(()=>platform.connectors.save(null,{...settings,...override}));
 }
 const draft=await platform.connectors.save(null,{...settings,enabled:false,mapping:null});
 assert.equal(draft.mapping,null);
 await assert.rejects(()=>platform.connectors.save(draft.id,{...settings,mapping:null,revision:draft.revision}));
 await assert.rejects(()=>platform.connectors.save(draft.id,{...settings,provider:'mcp',revision:draft.revision}),/不能改变/);
});

test('option-specific selectors round-trip and a shared selector is optional only when every option has its own',async t=>{
 const {platform}=await workspace(t);
 const values={'年轻':{control:'age_1',label:'年轻',input:'#age'},'白领':{control:'office',label:'白领',input:'#job'}};
 const rule={field:'tag',operator:'eq',appliedText:'会员标签 = {value}',values};
 const saved=await platform.connectors.save(null,{...settings,mapping:{...mapping,fields:[rule]}});
 assert.deepEqual(platform.connectors.get(saved.id).mapping.fields[0].values,values);
 delete values['年轻'].input;
 await assert.rejects(()=>platform.connectors.save(saved.id,{...settings,revision:saved.revision,mapping:{...mapping,fields:[rule]}}),/默认条件控件/);
});

test('general browser sites persist independently of CDP, need no mappings and never imply a running browser',async t=>{
 const {platform,directory}=await workspace(t),other=await workspace(t);
 const first=await platform.connectors.save(null,{provider:'browser',scope:'website.read',name:'达摩盘',enabled:true,
  description:'查看市场排行榜',endpoint:acceptedCdpPages[0]});
 assert.equal(first.scope,'website.read');assert.equal(first.ready,false);assert.equal(first.status,'needs_browser');
 assert(!('mapping' in first));assert(!('sessionRef' in first));
 await platform.connectors.save(null,{provider:'browser',name:'边界 BI',enabled:true,
  endpoint:'https://muyajuweiyu.ecbis.cn/workTable/workTableHome'});
 await platform.connectors.save(null,settings);
 assert.equal(platform.connectors.browserSites().length,2);
 const restored=await createPlatform(directory);
 assert.equal(restored.connectors.get(first.id).endpoint,acceptedCdpPages[0]);
 assert.equal(restored.connectors.get(first.id).description,'查看市场排行榜');
 assert.equal(other.platform.connectors.browserSites().length,0);
 await assert.rejects(platform.connectors.test(first.id,{revision:first.revision}),/执行浏览器/);
 await assert.rejects(platform.connectors.save(first.id,{...first,revision:0}),/已变化/);
 await assert.rejects(platform.connectors.save(first.id,{...first,scope:'audience.preview'}),/不能改变用途/);
 await assert.rejects(platform.connectors.save(first.id,{...first,executorId:'unknown'}),/当前工作空间/);
 await assert.rejects(platform.connectors.save(first.id,{...first,cookies:'secret'}),/只保存入口/);
});
