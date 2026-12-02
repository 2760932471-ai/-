import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkforceUI} from '../public/workforce.js';

test('岗位名录按岗位归并员工，同名代码员工可单独打开，任务流按实际分工展示', t => {
  const before = globalThis.document;
  globalThis.document = {addEventListener() {}};
  t.after(() => {
    if (before === undefined) delete globalThis.document;
    else globalThis.document = before;
  });

  const code = {id: 'product', name: '商品运营', role: '校验商品字段', enabled: true};
  const operator = {id: 'staff-merch', name: '商品运营', roleId: 'merchandise', enabled: true};
  const flowEmployee = {id: 'flow-supply', name: '采购分析', roleId: 'supply', mode: 'flow', enabled: true};
  const state = {
    workforce: {employees: [operator], roles: [], skills: []},
    flows: {employees: [flowEmployee]},
    agents: [code, {id: 'insight', name: '经营分析', enabled: true}],
    goals: [{flow: {plan: {name: '新品选品与测算'}, nodes: [{assignment: {employeeId: operator.id}}]}}]
  };
  const legacyPage = t.mock.fn(() => '代码员工详情');
  const ui = createWorkforceUI({state, esc: String, legacyPage});
  const directory = ui.employeesPage();
  const nav = directory.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1];
  const links = [...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  assert.deepEqual(links.map(([, href, title]) => [href, title]), [
    ['#employees', '全部岗位'],
    ['#employees/department/after-sales', '售后服务'],
    ['#employees/department/commerce', '商品经营'],
    ['#employees/department/members', '会员服务'],
    ['#employees/department/supply', '供应协作']
  ]);
  assert.match(directory, /id="employee-visible-count"[^>]*>4 项</);
  assert.match(directory, /href="#employees\/flow-supply"/);

  const [, departmentSection, department] = links.find(link => link[2] === '商品经营')[1].split('/');
  Object.assign(state, {employeeSection: departmentSection, employeeDepartment: department});
  const filtered = ui.employeesPage();
  assert.match(filtered, /href="#employees\/department\/commerce"[^>]*aria-current="page"/);
  assert.match(filtered, /id="employee-visible-count"[^>]*>3 项</);
  assert.doesNotMatch(filtered, /href="#employees\/flow-supply"/);
  const rows = filtered.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g);
  const workforceRow = rows.find(row => row.includes('href="#employees/staff-merch"'));
  const codeRow = rows.find(row => row.includes('href="#employees/agent/product"'));
  assert.match(workforceRow, /<strong>商品运营<\/strong>/);
  assert.match(codeRow, /<strong>商品运营<\/strong>/);
  assert.match(workforceRow, />新品选品与测算<\/td>/);
  assert.doesNotMatch(codeRow, /新品选品与测算/);
  assert.equal(legacyPage.mock.callCount(), 0);

  const [, section, employeeId] = codeRow.match(/href="#employees\/([^/"]+)\/([^"]+)"/);
  Object.assign(state, {employeeSection: section, employeeId});
  const details = ui.employeesPage();
  assert.match(details, /代码员工详情/);
  assert.match(details, /href="#employees\/department\/commerce"/);
  assert.deepEqual(legacyPage.mock.calls.map(call => call.arguments), [[code]]);

  state.workforce.employees.push({id:'source-draft',name:'报价核验',mode:'code',department:'supply',
    codeLanguage:'python',revision:2,enabled:false,instructions:'检查报价单位'});
  Object.assign(state,{employeeSection:'department',employeeDepartment:'supply',employeeId:null});
  const draftRow=ui.employeesPage().match(/<tr[^>]*data-staff-search[^>]*>[\s\S]*?<\/tr>/g)?.find(row=>row.includes('#employees/source-draft'));
  assert.match(draftRow,/源码草稿/);
  Object.assign(state,{employeeSection:'',employeeId:'source-draft'});
  const draft=ui.employeesPage();
  assert.match(draft,/#employees\/source-draft\/source/);
  assert.match(draft,/未接入执行器/);
  assert.doesNotMatch(draft,/data-employee-goal|测试运行/);
});
