import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {createAgentTmall} from '../src/browser/agent-tmall.js';
import {tmallSearchUrl} from '../src/workforce/consumer-evidence.js';
import {buildGoalContract} from '../src/taskflows/contract.js';
import {basicFlow,reconcileFlow} from '../src/taskflows/planner.js';

const seed='请用浏览器执行智能体读取已授权的网站，核实';
const product='https://detail.tmall.com/item.htm?id=10086';
const review='使用一周发现接头渗水';
const quotes=[
 {title:'花洒 A',price:12,url:'https://detail.1688.com/offer/12345.html'},
 {title:'花洒 B',price:16,url:'https://detail.1688.com/offer/12346.html'}
];

test('using a browser to source a product generates one marketplace step and only the product keyword',()=>{
 for(const [text,expected] of [
  [seed+'1688的花洒报价','花洒'],
  ['请用浏览器执行智能体读取1688上保温杯的报价','保温杯'],
  ['请用浏览器执行智能体在1688找保温杯，只查报价','保温杯'],
  ['帮我用浏览器打开1688，搜一下花洒报价','花洒'],
  ['用浏览器打开1688，查询花洒的报价','花洒'],
  ['用浏览器执行智能体打开 1688 搜索一下 保温杯 价格','保温杯'],
  ['用浏览器打开1688搜“花洒报价”，不要改写关键词','花洒报价']
 ]){
  const contract=buildGoalContract({text});
  assert.equal(contract.criteria?.query,expected,text);
  const plan=reconcileFlow(contract,{name:'核对报价',rationale:'在1688浏览商品',nodes:[
   {id:'extra',title:'查看网页',objective:'打开商品',acceptance:'核对来源',capability:'browser.investigate',dependsOn:[]}
  ]});
  assert.deepEqual(plan.nodes.map(n=>n.capability),['evidence.collect','sourcing.1688','result.compile'],text);
 }
 for(const text of ['用浏览器打开1688','打开天猫','打开浏览器']){
  assert.match(buildGoalContract({text}).question,/自动查询/,text);
 }
 const mixed=buildGoalContract({text:'用浏览器执行智能体读取达摩盘报表，再在1688搜花洒报价'});
 assert(mixed.requirements.some(r=>r.capability==='browser.investigate'));
 assert.equal(mixed.criteria.query,'花洒');
 const extra=buildGoalContract({text:'请用浏览器执行智能体在1688查花洒报价，再查看天猫花洒评价'});
 assert(extra.requirements.some(r=>r.capability==='browser.investigate'));
 assert.equal(buildGoalContract({text:'整理附件，不用浏览器打开1688搜花洒报价'}).criteria,null);
 assert.equal(buildGoalContract({text:'仅使用工作空间资料，用浏览器执行智能体在1688找花洒'}).decision.sources,'workspace');
});

async function setup(t,withModel){
 const dir=await mkdtemp('/tmp/task-browser-routing-');
 const searches=[],pages=[];
 const agentBrowser={
  supply:{async search(term){searches.push(term);return quotes;}},
  tmall:()=>createAgentTmall({openSession:async()=>{
   let url;
   return {
    async open(entry){url=entry;pages.push(entry);},
    async evaluate(){return {blocked:'',controls:[],tables:url===product?
     [[['评价内容','SKU','日期'],[review,'单头','2026-12-10']]]:
     [[['商品标题','天猫链接'],['手持花洒',product]]]};},
    async close(){}
   };
  }})
 };
 const reply=x=>({message:{content:JSON.stringify(x)}});
 const modelCall=async(_,messages)=>{
  if(messages.length===1)return reply('ok');
  const ctx=JSON.parse(messages[1].content);
  if(ctx.templates)return reply(basicFlow({text:ctx.goal}));
  if(ctx.phase==='selection_dispatch')return reply({fit:'high',reason:'采集评价',skills:[{id:'analysis.customer_feedback'}],reviewQuery:'花洒'});
  if(ctx.phase==='browser_review_query')return reply({query:'花洒'});
  if(ctx.phase==='browser_review_selection')return reply({ids:['t0']});
  if(ctx.phase==='analysis.customer_feedback')return reply({findings:[{conclusion:'使用中发现渗水',evidence:[{id:ctx.evidence[0].id,quote:review}]}]});
  throw Error(ctx.phase||'unexpected request');
 };
 const platform=await createPlatform(dir,{agentBrowser,modelCall});
 t.after(async()=>{await platform.close();await rm(dir,{recursive:true,force:true});});
 if(withModel){
  const secretEnv='MODEL_SECRET_TEST_BROWSER_ROUTING',old=process.env[secretEnv];
  process.env[secretEnv]='fixture';
  t.after(()=>{if(old===undefined)delete process.env[secretEnv];else process.env[secretEnv]=old;});
  const model=await platform.workforce.saveModel(null,{name:'test',model:'gpt-6.3-astra',provider:'api',secretEnv,endpoint:'https://model.example.com/v1/chat/completions'});
  await platform.workforce.testModel(model.id);await platform.pump();
 }
 async function run(text){
  const task=await platform.create({requestId:randomUUID(),executionMode:'flow',text});
  for(let i=0;i<8;i++)await platform.pump();
  return platform.goals().find(g=>g.id===task.id);
 }
 return {platform,pages,searches,run};
}

test('the old unfinished skill seed asks for a site and a subject, then runs the same task without MCP',async t=>{
 const {platform,run,searches}=await setup(t,false);
 const g=await run(seed);
 assert.equal(g.flow.status,'awaiting_context');
 assert.match(g.flow.question,/天猫.+1688/);
 assert.deepEqual(searches,[]);
 await platform.action(g.id,{kind:'message',intent:'auto',text:'在1688找花洒，只查报价',expectedVersion:g.version});
 for(let i=0;i<7;i++)await platform.pump();
 const done=platform.goals()[0];
 assert.equal(done.id,g.id);
 assert.equal(done.stage,'review',JSON.stringify(done.flow.nodes.map(n=>n.error)));
 assert.deepEqual(searches,['花洒']);
});

test('the consumer route and a mixed brief both use the workspace Tmall reader',async t=>{
 const {run,pages,searches}=await setup(t,true);
 const consumer=await run('用浏览器打开天猫看花洒的评论');
 assert.equal(consumer.flow.plan.dispatch.requiresTmall,true);
 assert.equal(consumer.stage,'review',JSON.stringify(consumer.flow.nodes.map(n=>n.error)));
 assert.deepEqual(pages,[tmallSearchUrl('花洒'),product]);
 const mixed=await run('用浏览器执行智能体查天猫花洒评价，再在1688搜花洒报价');
 assert.equal(mixed.flow.plan.dispatch,undefined);
 const step=mixed.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(step.status,'succeeded',step.error);
 assert.deepEqual(pages.slice(2),[tmallSearchUrl('花洒'),product]);
 assert.deepEqual(searches,['花洒']);
});
