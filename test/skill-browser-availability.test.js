import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkforceUI} from '../public/workforce.js';
import {sourcingIntent} from '../public/sourcing.js';
import {skillDefinitions} from '../src/workforce/skills.js';
import {basicFlow} from '../src/taskflows/planner.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {proposeSelection} from '../src/taskflows/selection-dispatch.js';
import {createAgentTmall} from '../src/browser/agent-tmall.js';

const browser='browser.investigate',feedback='analysis.customer_feedback';
function fixture(t){
 const doc=globalThis.document,frame=globalThis.requestAnimationFrame;
 globalThis.document={addEventListener(){},querySelector:()=>null};
 globalThis.requestAnimationFrame=()=>{};
 t.after(()=>{globalThis.document=doc;globalThis.requestAnimationFrame=frame;});
 const skills=skillDefinitions.filter(s=>s.id===browser||s.id===feedback);
 const state={view:'ai-config',configTab:'skills',agentBrowser:true,connectors:{connectors:[]},
  workforce:{employees:[],skills},flows:{modelReady:true}};
 const ui=createWorkforceUI({state,esc:String});
 const page=id=>{state.skillDetail=id;return ui.capabilityPage();};
 return {state,page};
}
const seeds=html=>[...html.matchAll(/data-seed="([^"]+)"/g)].map(m=>m[1]);

test('the live server browser is usable without a website connector and seeds both supported tasks',async t=>{
 const {page}=fixture(t);
 const list=page(),detail=page(browser),consumer=page(feedback);
 for(const html of [list,detail,consumer]){
  assert.match(html,/可调用/);
  assert.doesNotMatch(html,/待配置|已连接的浏览器执行节点|登记网站|只读取已保存业务资料/);
 }
 for(const html of [detail,consumer]){
  assert.match(html,/agent-browser 已启动/);
  assert.match(html,/任务浏览器/);
  assert.match(html,/接管浏览器/);
  assert.match(html,/data-browser-start="tmall"/);
 }
 assert.match(detail,/data-browser-start="1688"/);
 assert.match(detail,/边界 BI 和达摩盘.*登录并保存会话/);
 const [text,quotes]=seeds(detail);
 assert.equal(seeds(list.split('<tbody>')[1])[0],text);
 assert.equal(seeds(consumer)[0],text);
 const sites=createAgentTmall({}).sites();
 const plan=await proposeSelection({text,flow:{policy:flowDefaults()}},{data:{},sites});
 assert(plan.dispatch.requiresTmall);
 assert.deepEqual(plan.nodes.map(n=>n.capability),[browser,feedback,'result.compile']);
 assert.equal(sourcingIntent(quotes).query,'花洒');
 const capabilities=basicFlow({text:quotes}).nodes.map(n=>n.capability);
 assert(capabilities.includes('sourcing.1688'));
 assert(!capabilities.includes(browser));
});

test('unavailable driver, missing analysis model and attachment-only use are separate states',t=>{
 const {page,state}=fixture(t);
 state.flows.modelReady=false;
 const missing=page(browser);
 assert.match(missing,/待连接模型/);
 assert.match(missing,/#ai-config\/models/);
 assert.match(missing,/agent-browser 已启动/);
 assert.equal(sourcingIntent(seeds(missing)[0]).query,'花洒');
 state.flows.modelReady=true;
 state.agentBrowser=false;
 const off=page(browser);
 assert.match(off,/待配置/);
 assert.match(off,/npm run start:muyaju/);
 assert.doesNotMatch(off,/agent-browser 已启动|data-browser-start|data-seed/);
 assert.match(seeds(page(feedback))[0],/只用附件/);
 state.agentBrowser=true;
 assert.match(page(browser),/可调用/);
});

test('a registered Tmall account takes precedence and cannot use a different search executor',t=>{
 const {page,state}=fixture(t);
 const detail={ready:true,scope:'website.read',endpoint:'https://detail.tmall.com',executorId:'owned'};
 const search={...detail,endpoint:'https://list.tmall.com/',executorId:'other'};
 state.connectors.connectors=[detail,search];
 const pinned=page(browser);
 assert.match(pinned,/粘贴商品详情链接/);
 assert.doesNotMatch(pinned,/data-browser-start="tmall"|去天猫查花洒/);
 assert.match(pinned,/data-browser-start="1688"/);
 assert.match(page(feedback),/专用浏览器/);
 search.executorId=detail.executorId;
 state.agentBrowser=false;
 state.connectors=[detail,search];
 const dedicated=page(browser);
 assert.match(dedicated,/天猫评价与搜索由已连接的专用浏览器执行/);
 assert.match(dedicated,/可调用/);
 assert.doesNotMatch(dedicated,/data-browser-start|agent-browser 已启动/);
 detail.ready=false;
 state.agentBrowser=true;
 assert.match(page(feedback),/data-browser-start="tmall"/);
});
