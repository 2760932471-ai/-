import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnectorsUI,connectorStatus,filterConnectors} from '../public/connectors.js';
import {acceptedCdpPages,rejectedCdpPages} from './fixtures/cdp-page-urls.js';

const escaped=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const row=()=>({id:'mcp_a',name:'网页检索',description:'检索公开资料',transport:'mcp',provider:'mcp',origin:'connector',endpoint:'https://search.example/mcp',secretEnv:'',timeoutMs:30000,enabled:true,readOnly:true,revision:4,ready:true,lastTest:{status:'succeeded',revision:4,at:'2026-12-02T01:00:00Z'},tools:[{name:'search',description:'按关键词查询商品资料',readOnly:true,enabled:true,inputSchema:{type:'object'}}]});

test('connector readiness never promotes stale tests, blocked tools or disabled services',()=>{
 const base=row();
 assert.deepEqual(connectorStatus(base),{label:'可调用',kind:'success'});
 assert.equal(connectorStatus({...base,lastTest:{...base.lastTest,revision:3}}).label,'待测试');
 assert.equal(connectorStatus({...base,tools:[{...base.tools[0],blockedReason:'不允许调用'}]}).label,'未启用工具');
 assert.equal(connectorStatus({...base,tools:[{...base.tools[0],enabled:false}]}).label,'未启用工具');
 assert.equal(connectorStatus({...base,enabled:false}).label,'未启用');
 assert.equal(connectorStatus({...base,lastTest:{status:'failed',revision:4}}).label,'检测失败');
 assert.equal(connectorStatus({...base,ready:false}).label,'待测试');
});

test('unified directory finds tool descriptions and filters by actual connection method',()=>{
 const mcp=row(),http={...row(),id:'external_1',name:'报告分析',transport:'http',provider:'dify',tools:[]};
 assert.deepEqual(filterConnectors([mcp,http],'商品资料','all'),[mcp]);
 assert.deepEqual(filterConnectors([mcp,http],'','http'),[http]);
 assert.deepEqual(filterConnectors([mcp,http],' SEARCH ','mcp'),[mcp]);
 assert.deepEqual(filterConnectors([mcp,http],'不存在'),[]);
});

// A minimal event host exercises the production controller and real request payloads.
// It does not fake browser form validation or claim to replace browser visual checks.
function harness(t,api) {
 const previous=globalThis.document,listeners=new Map(),nodes=new Map();
 const node=()=>({innerHTML:'',textContent:'',hidden:false,open:false,isConnected:true,addEventListener(){},focus(){},showModal(){this.open=true;},close(){this.open=false;}});
 for(const id of ['#connector-add-dialog','#connector-editor','#connector-rows','.connector-total','.connector-save-state','#connector-editor .connector-feedback'])nodes.set(id,node());
 globalThis.document={activeElement:node(),body:{insertAdjacentHTML(){}},querySelector:selector=>nodes.get(selector)||null,addEventListener:(type,fn)=>listeners.set(type,fn)};
 t.after(()=>{globalThis.document=previous;});
 const state={connectors:{connectors:[row()]}};let workspace='one';
 const ui=createConnectorsUI({state,api,esc:escaped,currentWorkspace:()=>workspace});
 const click=(action,extra={})=>listeners.get('click')({target:{closest:()=>({dataset:{connectorAction:action,...extra},disabled:false})}});
 const input=(name,value,dataset={connectorField:name})=>listeners.get('input')({target:{dataset,value,tagName:'INPUT',type:'text',hasAttribute:()=>false}});
 const changeTool=(index,checked)=>listeners.get('change')({target:{dataset:{connectorTool:String(index)},checked}});
 return {ui,state,nodes,click,input,changeTool,switchWorkspace:next=>{workspace=next;}};
}

async function openExistingCdp(h){
 h.state.connectors.connectors.push({id:'browser_a',name:'已有 CDP',transport:'browser',provider:'browser',origin:'browser',
  scope:'audience.preview',sessionRef:'paired-browser',enabled:true,endpoint:'https://members.example/',revision:0,mapping:{fields:[]},tools:[]});
 await h.click('edit',{connectorId:'browser_a'});
}

test('directory renders backend rows safely with MCP, HTTP and browser connection types',t=>{
 const h=harness(t,async()=>({}));h.state.connectors.connectors[0].name='<img src=x onerror=alert(1)>';
 const html=h.ui.page();
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.doesNotMatch(html,/<img|报价核验接口|1688 选品助手/);
 assert.match(html,/value="mcp"/);assert.match(html,/value="http"/);
 assert.match(html,/href="#ai-config\/stores"/);assert.match(html,/href="#ai-config\/market"/);
 h.click('add');
 const dialog=h.nodes.get('#connector-add-dialog').innerHTML;
 assert.match(dialog,/MCP 服务/);assert.match(dialog,/HTTP API/);assert.doesNotMatch(dialog,/资料来源|data-connector-kind="search"|data-connector-kind="store"/);
 assert.match(dialog,/data-connector-kind="browser"/);assert.match(html,/value="browser"/);
});

test('browser connections save preview mappings and toggle without remote protocol tests or secrets',async t=>{
 const calls=[],h=harness(t,async(path,options)=>{
  const body=JSON.parse(options.body);calls.push({path,body});
  return {...body,id:'browser_a',origin:'browser',revision:calls.length,tools:[],ready:false};
 });
 h.ui.page();await openExistingCdp(h);
 const editor=h.nodes.get('#connector-editor');
 assert.doesNotMatch(editor.innerHTML,/name="secretEnv"|data-connector-action="test"/);
 h.input('name','会员 CDP');h.input('endpoint','https://members.example/audience');
 for(const [key,value] of Object.entries({previewButton:'#preview',resultVersion:'#revision',appliedRows:'.rule',count:'#count'})){
  h.input('',value,{mappingKey:key});
 }
 await h.click('add-mapping');
 const options={'女性':{control:'F',label:'女性'},'白领':{control:'O',label:'白领',input:'#occupation'}};
 for(const [key,value] of Object.entries({input:'#tag',appliedText:'会员标签等于{value}',valuesText:JSON.stringify(options)})){
  h.input('',value,{mappingKey:key,mappingIndex:'0'});
 }
 await h.click('save');
 assert.equal(calls[0].path,'connectors/browser_a');
 assert.equal(calls[0].body.scope,'audience.preview');assert.equal(calls[0].body.sessionRef,'paired-browser');
 assert.deepEqual(calls[0].body.mapping.fields,[{field:'tag',operator:'eq',input:'#tag',appliedText:'会员标签等于{value}',values:options}]);
 assert(!('secretEnv' in calls[0].body));assert.equal(connectorStatus(h.state.connectors.connectors.at(-1)).label,'配置已启用');
 await h.click('close');await h.click('edit',{connectorId:'browser_a'});
 assert.ok(editor.innerHTML.includes(escaped(JSON.stringify(options,null,2))));
 await h.click('toggle-enabled');await h.click('save');
 assert.equal(calls.length,2);assert.equal(calls[1].path,'connectors/browser_a');assert.equal(calls[1].body.revision,1);
 assert.deepEqual(calls[1].body.mapping.fields[0].values,options);
 assert.equal(calls[1].body.enabled,false);assert.equal(connectorStatus(h.state.connectors.connectors.at(-1)).label,'未启用');
 h.input('','',{mappingKey:'input',mappingIndex:'0'});await h.click('save');
 assert.equal(calls.length,2);assert.match(editor.innerHTML,/为每个选项指定 input/);
 const allMapped={...options,'女性':{...options['女性'],input:'#gender'}};
 h.input('',JSON.stringify(allMapped),{mappingKey:'valuesText',mappingIndex:'0'});
 await h.click('save');assert.equal(calls.length,3);assert(!('input' in calls[2].body.mapping.fields[0]));
});

test('disabled browser configuration can be saved before selectors are known and sensitive URLs stay local',async t=>{
 const calls=[],h=harness(t,async(path,options)=>{const body=JSON.parse(options.body);calls.push(body);return {...body,id:'browser_a',revision:1,origin:'browser'};});
 await openExistingCdp(h);
 h.input('name','待配对的 CDP');h.input('endpoint','https://intra.example/view?auth=secret');
 await h.click('save');assert.equal(calls.length,0);
 h.input('endpoint','https://intra.example/#/audience?token=example');await h.click('save');assert.equal(calls.length,0);
 h.input('endpoint','https://intra.example/#/audiences/preview');await h.click('toggle-enabled');await h.click('save');
 assert.equal(calls[0].mapping,null);assert.equal(calls[0].enabled,false);assert.equal(calls[0].endpoint,'https://intra.example/#/audiences/preview');
});

test('new browser editor registers general websites without CDP fields and preserves hashbang addresses',async t=>{
 const calls=[],h=harness(t,async(path,options)=>{
  const body=JSON.parse(options.body);calls.push(body);
  return {...body,id:'browser_a',revision:calls.length,origin:'browser'};
 });
 await h.click('new',{connectorKind:'browser'});
 const editor=h.nodes.get('#connector-editor');
 assert.match(editor.innerHTML,/添加 浏览器/);
 assert.match(editor.innerHTML,/网站入口/);assert.match(editor.innerHTML,/执行浏览器/);
 assert.doesNotMatch(editor.innerHTML,/CDP|人群|data-mapping-key|CSS|name="secretEnv"/);
 h.input('name','达摩盘');h.input('description','查看市场排行榜和类目趋势');
 for(const endpoint of acceptedCdpPages){
  h.input('endpoint',endpoint);await h.click('save');
  assert.equal(calls.at(-1).endpoint,endpoint);
  assert(!('mapping' in calls.at(-1)));assert.equal(calls.at(-1).scope,'website.read');
  assert.equal(calls.at(-1).description,'查看市场排行榜和类目趋势');
  assert.equal(connectorStatus(h.state.connectors.connectors.at(-1)).label,'待关联浏览器');
 }
 const savedCount=calls.length;
 for(const [endpoint,message] of rejectedCdpPages){
  h.input('endpoint',endpoint);await h.click('save');
  assert.equal(calls.length,savedCount,endpoint);
  assert.match(editor.innerHTML,message);
 }
});

test('website detection saves the selected browser and reports actual readiness without opening MCP tool settings',async t=>{
 const calls=[],h=harness(t,async(path,options)=>{
  const body=JSON.parse(options.body);calls.push({path,body});
  if(path.endsWith('/test'))return {...calls[0].body,id:'browser_site',revision:1,ready:true,lastTest:{status:'succeeded',revision:1,message:'网站已打开并返回页面。'}};
  return {...body,id:'browser_site',revision:1,ready:false,tools:[],origin:'browser'};
 });
 h.state.connectors.connectors[0]={...row(),name:'大陆 Mac',tools:['snapshot','action','release'].map(name=>({name:'workbench_browser_'+name,enabled:true,readOnly:true}))};
 await h.click('new',{connectorKind:'browser'});
 const editor=h.nodes.get('#connector-editor');
 assert.match(editor.innerHTML,/大陆 Mac/);
 h.input('name','边界 BI');h.input('endpoint','https://muyajuweiyu.ecbis.cn/workTable/workTableHome');
 h.input('executorId','mcp_a');await h.click('test');
 assert.equal(calls[0].path,'connectors');assert.equal(calls[0].body.executorId,'mcp_a');
 assert.equal(calls[1].path,'connectors/browser_site/test');
 assert.match(editor.innerHTML,/网站已打开并返回页面/);
 assert.match(editor.innerHTML,/name="endpoint"/);assert.doesNotMatch(editor.innerHTML,/服务提供的工具|人群预览/);
 assert.equal(connectorStatus(h.state.connectors.connectors.at(-1)).label,'可调用');
});

test('configuration saves the edited revision, and failure preserves the pending form',async t=>{
 const calls=[],h=harness(t,async(path,options)=>{calls.push({path,value:JSON.parse(options.body)});throw new Error('配置版本冲突，请重新读取');});
 await h.click('edit',{connectorId:'mcp_a'});h.input('name','新的检索名称');await h.click('save');
 assert.equal(calls[0].path,'connectors/mcp_a');assert.equal(calls[0].value.revision,4);assert.equal(calls[0].value.name,'新的检索名称');
 const html=h.nodes.get('#connector-editor').innerHTML;
 assert.match(html,/新的检索名称/);assert.match(html,/重新读取最新配置/);assert.doesNotMatch(html,/配置已保存/);
 assert.equal(h.state.connectors.connectors[0].name,'网页检索');
});

test('new MCP opens with credentials and advanced service notes, and only changed drafts need discarding',async t=>{
 const h=harness(t,async()=>({}));
 h.ui.page();
 await h.click('new',{connectorKind:'mcp'});
 const drawer=h.nodes.get('#connector-editor');
 assert.match(drawer.innerHTML,/name="secretEnv"/);
 assert.match(drawer.innerHTML,/<summary>高级设置<\/summary>[\s\S]*?name="description"/);
 await h.click('close');
 assert.equal(drawer.open,false);
 await h.click('new',{connectorKind:'http'});
 assert.match(drawer.innerHTML,/name="description"[\s\S]*?<summary>请求与返回设置<\/summary>/);
 h.input('name','工作流接口');
 await h.click('close');
 assert.equal(drawer.open,true);
 assert.match(drawer.innerHTML,/未保存的修改/);
 await h.click('discard');
 assert.equal(drawer.open,false);
});

test('tool choices save separately and retest the returned revision before declaring success',async t=>{
 const calls=[],h=harness(t,async(path,options)=>{
  const body=JSON.parse(options.body);calls.push({path,body});
  if(path.endsWith('/tools'))return {...row(),revision:5,lastTest:null,ready:false,tools:[{...row().tools[0],enabled:false}]};
  if(path.endsWith('/test'))return {...row(),revision:5,lastTest:{status:'succeeded',revision:5},ready:false,tools:[{...row().tools[0],enabled:false}]};
  throw new Error('unexpected request '+path);
 });
 await h.click('tools',{connectorId:'mcp_a'});h.changeTool(0,false);await h.click('test');
 assert.equal(calls.length,2);assert.equal(calls[0].path,'connectors/mcp_a/tools');assert.deepEqual(calls[0].body,{revision:4,tools:[{name:'search',enabled:false}]});
 assert.equal(calls[1].path,'connectors/mcp_a/test');assert.equal(calls[1].body.revision,5);
 assert.match(h.nodes.get('#connector-editor').innerHTML,/请选择需要启用的工具/);
 assert.equal(connectorStatus(h.state.connectors.connectors[0]).label,'未启用工具');
});

test('a save response from a previous workspace cannot overwrite the next workspace',async t=>{
 let resolve;const h=harness(t,()=>new Promise(done=>{resolve=done;}));
 await h.click('edit',{connectorId:'mcp_a'});h.input('name','旧空间名称');const pending=h.click('save');
 h.switchWorkspace('two');h.state.connectors={connectors:[{...row(),name:'新空间连接'}]};
 resolve({...row(),revision:5,name:'旧空间名称'});await pending;
 assert.equal(h.state.connectors.connectors[0].name,'新空间连接');
});

test('a single HTTP tool is disabled through its existing config, without calling MCP tools API',async t=>{
 const calls=[],external={...row(),id:'external_a',origin:'external',provider:'http',transport:'http',readOnly:true,secretEnv:'EXTERNAL_SECRET_TEST',inputFields:['goal'],outputKey:'result',tools:[{...row().tools[0],name:'invoke'}]};
 const h=harness(t,async(path,options)=>{const body=JSON.parse(options.body);calls.push({path,body});return {...external,...body,revision:5,ready:false,lastTest:null,tools:[{...external.tools[0],enabled:body.enabled}]};});
 h.state.connectors={connectors:[external]};await h.click('tools',{connectorId:'external_a'});h.changeTool(0,false);await h.click('save');
 assert.equal(calls.length,1);assert.equal(calls[0].path,'connectors/external_a');assert.equal(calls[0].body.enabled,false);
 assert.equal(h.state.connectors.connectors[0].tools[0].enabled,false);
});

test('partial config save keeps unsaved MCP tool choices for a retry at the new revision',async t=>{
 const calls=[];let failTools=true;
 const h=harness(t,async(path,options)=>{const body=JSON.parse(options.body);calls.push({path,body});if(path.endsWith('/tools')){if(failTools)throw new Error('工具选择保存失败');return {...row(),name:'改名后的连接',revision:6,lastTest:null,ready:false,tools:[{...row().tools[0],enabled:false}]};}return {...row(),name:body.name,revision:5,lastTest:null,ready:false};});
 await h.click('tools',{connectorId:'mcp_a'});h.input('name','改名后的连接');h.changeTool(0,false);await h.click('save');
 assert.match(h.nodes.get('#connector-editor').innerHTML,/工具选择保存失败/);
 failTools=false;await h.click('save');
 assert.equal(calls.length,3);assert.equal(calls[2].path,'connectors/mcp_a/tools');assert.equal(calls[2].body.revision,5);assert.equal(calls[2].body.tools[0].enabled,false);
});
