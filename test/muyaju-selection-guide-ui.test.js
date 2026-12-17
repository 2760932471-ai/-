import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {workspaceFlowEmployees} from '../src/taskflows/catalog.js';
import {createWorkforceUI} from '../public/workforce.js';

test('专属选品岗位展示两组可展开的工作方法，保留自定义策略和独立的委托记录',t=>{
 const before=globalThis.document;
 globalThis.document={addEventListener(){}};
 t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before;});
 const scope={id:'here',name:'慕雅居',employeeBindings:[selectionOwnerId]};
 const employees=structuredClone(workspaceFlowEmployees(scope));
 const profile=employees.find(e=>e.id===selectionOwnerId).profile;
 profile.strategy='仅使用指定的内部资料';
 const state={employeeId:selectionOwnerId,goals:[],runs:[],flows:{employees},agents:[]};
 const ui=createWorkforceUI({state,esc:String});
 const html=ui.employeesPage();
 assert.match(html,/暂无主办或咨询委托记录/);
 assert.match(html,/仅使用指定的内部资料/);
 assert.equal(profile.strategy,'仅使用指定的内部资料');
 const channels=html.match(/<details><summary>按问题选渠道<\/summary>([\s\S]*?)<\/details>/)?.[1]||'';
 for(const text of ['暂不打开天猫','生意参谋','交易总量或增速','达摩盘','热销新品','统计期成交','边界 BI','上新监控','已售','蝉妈妈','厨房卫浴','卫浴五金','预估值','已提供的评价与问大家','小红书','推品']){
  assert.ok(channels.includes(text),text);
 }
 const handoff=html.match(/<details><summary>选品交接与产品策划<\/summary>([\s\S]*?)<\/details>/)?.[1]||'';
 for(const text of ['产品方向','参考竞品','机会依据','产品要求','供给待核实项','整理输入','验证提案','分析消费者与竞品','确定核心定位','一个核心卖点','将特点转成价值','形成内容方案','视频分镜']){
  assert.ok(handoff.includes(text),text);
 }
 state.employeeId='flow-sourcing';
 assert.doesNotMatch(ui.employeesPage(),/按问题选渠道|选品交接与产品策划/);
 state.flows.employees=workspaceFlowEmployees({id:'other',name:'慕雅居'});
 state.employeeId=selectionOwnerId;
 assert.doesNotMatch(ui.employeesPage(),/按问题选渠道|选品交接与产品策划/);
});
