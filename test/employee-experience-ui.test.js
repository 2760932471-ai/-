import test from 'node:test';
import assert from 'node:assert/strict';
import {createEmployeeExperiences} from '../public/employee-experiences.js';
import {createOperations} from '../public/operations.js';

test('employee experience panel binds evidence to the visible employee and escapes the original quote',async t=>{
 const documentBefore=globalThis.document;
 globalThis.document={addEventListener(){}};
 t.after(()=>{if(documentBefore)globalThis.document=documentBefore;else delete globalThis.document;});
 const state={view:'employees',employeeId:'one',employeeTab:'experiences',goals:[{id:'g',text:'会员回访'}]};
 let finish;
 const ui=createEmployeeExperiences({state,
  esc:value=>String(value).replace(/</g,'&lt;').replace(/>/g,'&gt;'),
  api:async path=>{
   if(path==='employees/one/experiences')return new Promise(resolve=>{finish=resolve;});
   return {items:[{id:'rule',text:'询问客户偏好的回访时间。',status:'candidate',evidence:[{
    goalId:'g',kind:'feedback',quote:'先确认<script>时间</script>'}]}],
    learning:{status:'failed',message:'连接失败，请重试。'}};
  },render(){}});
 assert.match(ui.page({id:'one',name:'员工一'}),/正在读取/);
 ui.route(null);state.employeeId='two';
 ui.page({id:'two',name:'员工二'});
 await new Promise(resolve=>setImmediate(resolve));
 finish({items:[{id:'wrong',text:'前一位员工的经验',status:'active',evidence:[]}]});
 await new Promise(resolve=>setImmediate(resolve));
 const visible=ui.page({id:'two',name:'员工二'});
 assert.match(visible,/会员回访/);
 assert.match(visible,/&lt;script&gt;时间&lt;\/script&gt;/);
 assert.match(visible,/连接失败，请重试/);
 assert.match(visible,/#operations\/review\/two\/rule/);
 assert.doesNotMatch(visible,/前一位员工的经验|<script>|审阅并采纳|审阅并启用/);
});

test('operations keeps a searchable review list and opens context and history in an application drawer',async t=>{
 const doc=globalThis.document,dialogs=[];
 globalThis.document={addEventListener(){},body:{append(node){dialogs.push(node);}},createElement(){return {innerHTML:'',setAttribute(){},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;}};}};
 t.after(()=>{if(doc)globalThis.document=doc;else delete globalThis.document;});
 const state={view:'operations',operationsTab:'review',goals:[],workforce:{skills:[],employees:[]}};
 const item={employeeId:'staff',employeeName:'采购',id:'rule',revision:1,text:'报价前核对交期',currentStrategy:'仅核对采购价',status:'candidate',evidence:[{goalId:'g',kind:'accepted'}]};
 const ui=createOperations({state,api:async()=>({items:[item,{...item,id:'previous',text:'按周汇报',status:'rejected',review:{decision:'reject',actor:{name:'运营甲'},reason:'与采购周期不符'}}],canReview:true}),esc:String,render(){},navigate(){},logsPage:()=>'<section>运行记录内容</section>'});
 assert.match(ui.page(),/正在读取策略/);
 await new Promise(resolve=>setImmediate(resolve));
 const list=ui.page();
 assert.match(list,/ops-review-table/);assert.match(list,/#operations\/review\/staff\/rule/);assert.match(list,/搜索策略、岗位或编号/);
 assert.doesNotMatch(list,/仅核对采购价|data-ops-action="accept"/);
 state.operationsItem='rule';ui.page();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(dialogs[0].className,'ops-detail-drawer');assert.equal(dialogs[0].open,true);
 assert.match(dialogs[0].innerHTML,/仅核对采购价/);assert.match(dialogs[0].innerHTML,/业务成效仍待验证/);assert.match(dialogs[0].innerHTML,/编辑并采纳/);
 state.operationsTab='history';state.operationsItem='previous';ui.route();ui.page();
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(dialogs[0].innerHTML,/运营甲/);assert.match(dialogs[0].innerHTML,/与采购周期不符/);assert.doesNotMatch(dialogs[0].innerHTML,/data-ops-action="accept"/);
 state.operationsTab='logs';state.operationsItem=null;ui.route();
 assert.match(ui.page(),/运行记录内容/);assert.doesNotMatch(ui.page(),/ops-review-table/);
});

test('operations effects keeps acceptance read-only while a business observation can be corrected',async t=>{
 const before=globalThis.document;
 globalThis.document={addEventListener(){}};
 t.after(()=>{if(before)globalThis.document=before;else delete globalThis.document;});
 const {createOperationEffects}=await import('../public/operation-effects.js');
 const group={assigned:1,exposed:1,applied:1,observed:1,successes:1,missing:0,rate:1};
 const trial={id:'t',status:'closed',metricName:'验收率',metricSource:'goal_acceptance',targetPerArm:20,windowDays:7,groups:{treatment:group,control:{...group,rate:0}},
  assignments:[{arm:'treatment',goalId:'g',goalTitle:'复核配送问题',goalVersion:1,outcome:{success:true,source:'人工验收记录'}}],
  effect:{difference:1,interval:[-0.3,1],message:'样本不足'}};
 const data={usage:{supplied:1,applied:1,accepted:1},trials:[trial]};
 const items=[{id:'rule',employeeId:'alice',status:'active',text:'先核对物流记录',knowledgeDocumentId:'doc'}];
 const ui=createOperationEffects({state:{view:'operations',operationsTab:'effects'},render(){},api:async()=>structuredClone(data),esc:String});
 ui.page(items,true,'alice');
 await new Promise(resolve=>setImmediate(resolve));
 const automatic=ui.page(items,true,'alice');
 assert.match(automatic,/人工验收记录/);
 assert.match(automatic,/effect-bar treatment".*width:100%/);
 assert.match(automatic,/effect-bar control".*width:0%/);
 assert.match(automatic,/有效样本 · 策略组 1 个，对照组 1 个/);
 assert.match(automatic,/95% 置信区间 -30 至 \+100 个百分点/);
 assert.match(automatic,/样本不足/);
 assert.doesNotMatch(automatic,/data-effect-action="outcome"|data-effect-action="start"/);
 trial.metricSource='business_record';
 await ui.refresh(true);
 assert.match(ui.page(items,true,'alice'),/更正结果/);
 assert.doesNotMatch(ui.page(items,false,'alice'),/data-effect-action="outcome"/);
 trial.groups.control.observed=0;trial.groups.control.rate=null;trial.effect={difference:null,interval:null,message:'样本不足'};
 await ui.refresh(true);
 const pending=ui.page(items,false,'alice');
 assert.match(pending,/effect-bar control"><span>对照组<\/span><span[^>]*><\/span><strong>暂无/);
 assert.match(pending,/暂无可比结果/);
 assert.doesNotMatch(pending,/95% 置信区间/);
});
