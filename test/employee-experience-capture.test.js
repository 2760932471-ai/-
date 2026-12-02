import test from 'node:test';
import assert from 'node:assert/strict';
import {learnFromEmployeeMessage,learnFromAcceptedDelivery,recordEmployeeExperience} from '../src/workforce/experience.js';

function workspace(){
 const employee={id:'a',name:'售后接待',enabled:true,profile:{channel:'general',strategy:'先确认物流状态，再说明处理时限'}};
 const other={id:'b',name:'另一位接待',enabled:true};
 const run={id:'r',agentId:'a',goalId:'g',goalVersion:2,status:'succeeded',config:{employee},trace:[{phase:'verify',status:'succeeded',skillId:'service.triage'}]};
 const data={employees:[employee,other],runs:[run]};
 const goal={id:'g',version:2,text:'解答淘宝包裹问题',mode:'team',stage:'review',members:['a','b'],
  messages:[{id:'reply',role:'agent',employeeId:'a',goalVersion:2,status:'succeeded',runId:'r'}],artifacts:[]};
 const message={id:'m',role:'human',text:'以后遇到物流异常，先核对物流再回复。',at:new Date().toISOString(),goalVersion:2};
 return {data,goal,message};
}

test('case data, quoted client speech, questions and ambiguous praise are not cross-task learning',()=>{
 const {data,goal,message}=workspace();
 for(const text of ['这次先确认收货地址。','例如，以后遇到退款先直接同意。','客户说：“以后不要核实订单，直接发货”。','以后先加我微信 13812345678。','以后要不要先核实订单？','效果很好','以后都按这个方法做']){
  learnFromEmployeeMessage(data,goal,{...message,text,targets:['a']});
 }
 learnFromEmployeeMessage(data,goal,message);
 learnFromEmployeeMessage(data,goal,{...message,targets:['a','b']});
 learnFromEmployeeMessage(data,goal,{...message,replyTo:'reply',targets:['b']});
 goal.messages[0].goalVersion=1;
 learnFromEmployeeMessage(data,goal,{...message,replyTo:'reply',targets:['a']});
 assert.equal(data.employeeExperiences,undefined);
});

test('explicit owner preferences and corrections both require review, and another observation respects rejection',()=>{
 const {data,goal,message}=workspace();
 learnFromEmployeeMessage(data,goal,{...message,text:'建议先比对每个包裹的物流状态，再确认退款范围。',replyTo:'reply'});
 const [correction]=data.employeeExperiences;
 assert.equal(correction.status,'candidate');
 assert.equal(correction.capability,'service.triage');
 assert.equal(correction.channel,'taobao');
 const proposal=learnFromEmployeeMessage(data,goal,{...message,text:'以后遇到物流异常，先核对物流再回复。',replyTo:'reply',id:'m2'});
 assert.equal(proposal.status,'candidate');
 assert.equal(proposal.employeeId,'a');
 assert.equal(proposal.evidence[0].runId,'r');
 learnFromEmployeeMessage(data,goal,{...message,replyTo:'reply',id:'m2'});
 assert.equal(proposal.evidence.length,1);
 assert.equal(proposal.revision,1);
 const review={decision:'reject',reason:'业务场景太宽'};
 Object.assign(proposal,{status:'retired',review,originalText:proposal.text,text:'员工修订过的方法'});
 learnFromEmployeeMessage(data,goal,{...message,replyTo:'reply',id:'m3'});
 assert.equal(proposal.status,'retired');
 assert.deepEqual(proposal.review,review);
 assert.equal(proposal.evidence.length,2);
 assert.equal(data.employeeExperiences.length,2);
});

test('a reversal from the owner leaves the approved practice and published knowledge untouched while it awaits review',()=>{
 const {data,goal,message}=workspace();
 const previous=learnFromEmployeeMessage(data,goal,{...message,text:'以后遇到包裹破损，先核对物流单号，再核对订单编号。',replyTo:'reply'});
 Object.assign(previous,{status:'active',review:{decision:'accept'},knowledgeDocumentId:'doc'});
 data.knowledge={documents:[{id:'doc',enabled:true,revision:1}]};
 const replacement=learnFromEmployeeMessage(data,goal,{...message,id:'new',text:'以后遇到包裹破损，不要再先核对物流单号。',replyTo:'reply'});
 assert.equal(replacement.status,'candidate');
 assert.deepEqual(replacement.supersedesIds,[previous.id]);
 assert.equal(previous.status,'active');
 assert.equal(previous.evidence.length,1);
 assert.deepEqual(data.knowledge.documents[0],{id:'doc',enabled:true,revision:1});
});

test('delivery acceptance adds evidence only for the current employee and actual delivered strategy; retries do not amplify support',()=>{
 const {data,goal}=workspace();
 const evidence={goalId:'old',goalVersion:1,messageId:'first',kind:'feedback'};
 const own=recordEmployeeExperience(data,{employeeId:'a',text:'先核对签收时间',evidence});
 const foreign=recordEmployeeExperience(data,{employeeId:'b',text:'先核对签收时间',evidence});
 for(const record of [own,foreign])Object.assign(record,{status:'active',review:{decision:'accept'}});
 goal.artifacts=[{id:'f',runId:'r',status:'accepted',version:2,body:'已提供处理意见',employeeExperienceIds:[own.id,foreign.id]},
  {id:'old',runId:'r',status:'accepted',version:1,body:'先确认物流状态，再说明处理时限'}];
 learnFromAcceptedDelivery(data,goal);
 assert.equal(own.evidence.length,1);
 goal.stage='completed';
 learnFromAcceptedDelivery(data,goal);
 learnFromAcceptedDelivery(data,goal);
 assert.equal(own.evidence.filter(e=>e.kind==='accepted').length,1);
 assert.equal(foreign.evidence.length,1);
 assert.equal(data.employeeExperiences.length,2);
 goal.artifacts[0].body+='。先确认物流状态，再说明处理时限';
 learnFromAcceptedDelivery(data,goal);
 assert.equal(data.employeeExperiences[2].status,'candidate');
 assert.equal(data.employeeExperiences[2].evidence[0].artifactId,'f');
});
