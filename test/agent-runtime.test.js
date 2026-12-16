import test from 'node:test';
import assert from 'node:assert/strict';
import {agentDirectory,agentMessages,agentRuntime,stepDelegations} from '../src/workforce/agent-runtime.js';
import {flowDefaults,workspaceFlowEmployees} from '../src/taskflows/catalog.js';
import {basicFlow,proposeFlow} from '../src/taskflows/planner.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {commissionFor} from '../src/taskflows/commission.js';

const actor={id:'ops',name:'商品运营',revision:7,mode:'skills',enabled:true,skillIds:['copy.titles','internal'],
 profile:{responsibilities:'根据属性核对标题',deliverable:'逐项对应的标题',boundaries:'不直接发布'},
 endpoint:'http://private.invalid',secret:'sensitive-value'};
const definitions=[{id:'copy.titles'},{id:'image.main'}];

test('目录只包含可承接的岗位和允许的技能，岗位名或跨空间编号不能授权',()=>{
 const directory=agentDirectory([actor,{...actor,id:'disabled',enabled:false},{...actor,id:'blocked',readiness:{ready:false}},
  {...actor,id:'absent',skillIds:['other']}],definitions);
 assert.deepEqual(directory.map(a=>a.id),['ops']);
 assert.deepEqual(directory[0].skills,['copy.titles']);
 assert(!JSON.stringify(directory).includes('private.invalid'));
 const assignment={mode:'lead',employeeId:actor.name,goal:'提交备选标题',completionCriteria:'有属性依据'};
 assert.equal(commissionFor({assignment},directory).mode,'self');
 assert.equal(commissionFor({assignment:{...assignment,employeeId:actor.id}},directory).revision,actor.revision);
 assert.equal(commissionFor({assignment:{...assignment,employeeId:actor.id,completionCriteria:''}},directory).mode,'self');
 const flow=scope=>agentDirectory(workspaceFlowEmployees(scope),[{id:'analysis.product_styles'}]);
 assert.equal(flow({id:'w',name:'慕雅居'}).length,0);
 assert.equal(flow({id:'w',employeeBindings:[selectionOwnerId]})[0].id,selectionOwnerId);
});

test('同一结构封装各岗位的模型输入，工具和身份由运行时决定，评估不能调人或开网页',()=>{
 const supervisor=agentRuntime({goal:'提交备选标题',skills:definitions,delegates:[actor]});
 const worker=agentRuntime({actor,goal:'给出主标题',skills:definitions,delegates:[actor],evidence:['rows']});
 const reviewer=agentRuntime({role:'reviewer',stage:'review',goal:'核实属性',skills:definitions,tools:['browser.investigate'],delegates:[actor]});
 assert.deepEqual(supervisor.authority.delegateTo,['ops']);
 assert.deepEqual(worker.skills,['copy.titles']);
 assert.deepEqual(worker.authority.delegateTo,[]);
 assert.equal(worker.completionCriteria,actor.profile.deliverable);
 assert.equal(worker.authority.review,false);
 assert.deepEqual(reviewer.tools,[]);
 assert.deepEqual(reviewer.skills,[]);
 assert.deepEqual(reviewer.authority.delegateTo,[]);
 assert.equal(reviewer.authority.review,true);
 const payload=agentMessages(worker,'只核对原始表格。',{agentRuntime:supervisor,rows:[]})[1].content;
 assert.equal(JSON.parse(payload).agentRuntime.identity.id,'ops');
 assert(!payload.includes('sensitive-value'));
 assert.throws(()=>agentRuntime({actor:{...actor,enabled:false}}),/变更/);
});

test('总控只能把复核后的真实步骤交给具备该能力的当前员工，冲突、虚构和空白委托不生效',()=>{
 const rows=agentDirectory([actor],definitions);
 const nodes=[{id:'title',capability:'copy.titles'},{id:'main',capability:'image.main'}];
 const job={nodeId:'title',employeeId:actor.id,reason:'按商品属性核对标题'};
 assert.deepEqual(stepDelegations([job],nodes,rows),[{...job,capability:'copy.titles',revision:7}]);
 assert.deepEqual(stepDelegations([job,job],nodes,rows),[]);
 for(const change of [{nodeId:'main'},{nodeId:'not-a-node'},{employeeId:'unknown'},{reason:' '}]){
  assert.deepEqual(stepDelegations([{...job,...change}],nodes,rows),[]);
 }
});

test('通用任务规划传递同一份岗位能力目录，通用技能岗位和设计岗位均可被实际指派',async()=>{
 for(const [text,nodeId,employeeId] of [['为水龙头制作标题和卖点','title','ops'],['把这个产品做成一张主图并给我详情图','main','flow-visual']]){
  let request;
  const goal={text,messages:[]};
  const plan=await proposeFlow(goal,flowDefaults(),{id:'m',revision:1},async(m,messages)=>{
   request=JSON.parse(messages[1].content);
   return {message:{content:JSON.stringify({...basicFlow(goal),delegations:[
    {nodeId,employeeId,reason:'岗位与这次交付相符'},
    {nodeId:'summary',employeeId,reason:'结论应当由总控负责，这一项必须被拦下'}
   ]})}};
  },[],[],[actor]);
  assert.equal(request.agentRuntime.identity.id,'supervisor');
  assert(request.agentRuntime.authority.delegateTo.includes(employeeId));
  assert(!JSON.stringify(request).includes('sensitive-value'));
  assert.equal(plan.delegations?.length,1);
  assert.equal(plan.delegations[0].employeeId,employeeId);
  assert.equal(plan.delegations[0].nodeId,nodeId);
 }
});
