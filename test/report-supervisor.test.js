import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {navigationUrl} from '../src/browser/report-navigation.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {recordFindings} from '../src/taskflows/evidence-chain.js';

function simulate(decide){
 const events=[],choices=new Map();
 let last,allowed=true;
 const api=createAgentReports({enabled:s=>s==='dmp',supervised:()=>allowed,openSession:async()=>({
  async open(){},async blocked(){return false;},async close(){events.push('release');},
  async localSnapshot({supervised,ref}){
   assert.equal(supervised,true);
   if(ref){
    assert(choices.has(ref));
    last=choices.get(ref);
    events.push(last);
   }
   choices.clear();
   const controls=['行业机会','人群画像'].map(label=>{
    const handle=randomUUID();choices.set(handle,label);return {ref:handle,label,actions:['click','fill']};
   });
   return {condition:'ok',controls,portal:!last,section:last?[last]:[],url:'https://dmp.taobao.com/index_new.html?spm=test',
    tables:[[['商品名称','销量','账号'],['花洒',last==='人群画像'?'27':'135','private'],['淋浴花洒','882','private']]]};
  }
 })});
 return {events,api,run:goal=>runBrowserAgent({goal},{...api,model:{},modelCall:async(model,messages)=>{
  const c=JSON.parse(messages[1].content);
  assert.equal(c.phase,'browser_decision');
  assert(!JSON.stringify(c).includes('private'));
  assert(!JSON.stringify(c).includes('spm'));
  assert.deepEqual(c.page.controls[0].actions,['click']);
  if(!last)assert.deepEqual(c.page.tables,[]);
  const decision=decide(c,()=>{allowed=false;});
  return {message:{content:JSON.stringify(decision)}};
 }})};
}

test('the supervisor chooses different visible routes for different questions, then cites the actual row',async()=>{
 for(const [target,value] of [['行业机会','135'],['人群画像','27']]){
  const {run,events}=simulate(({goal,page,moves})=>moves.length?
   {action:'finish',evidence:[{snapshotId:page.snapshotId,quote:page.text.split('\n')[1]}]}:
   {action:'click',ref:page.controls.find(c=>goal.includes(c.label)).ref});
  const result=await run('查达摩盘'+target+'的销量');
  assert.equal(result.status,'succeeded',result.summary);
  assert.deepEqual(events,[target,'release']);
  const [file]=result.artifacts;
  assert.deepEqual(file.browserObservation.quotes,['花洒\t'+value]);
  assert.equal(file.evidence,'https://dmp.taobao.com/index_new.html');
  assert.equal(file.browserObservation.siteId,'agent-browser-dmp');
  assert.deepEqual(result.trace.filter(row=>row.navigation&&row.label).map(row=>row.label),[target]);
 }
});

test('a menu, fake row, stale control, write request or revoked grant cannot yield report evidence',async()=>{
 for(const kind of ['menu','fake','stale','fill','revoke','repeat']){
  const {run,events}=simulate(({page,moves},revoke)=>{
   if(kind==='menu'||kind==='fake'&&moves.length)return {action:'finish',evidence:[{snapshotId:page.snapshotId,quote:kind==='menu'?'行业机会':'花洒\t999'}]};
   if(kind==='revoke')revoke();
   if(kind==='fill')return {action:'fill',ref:page.controls[0].ref,value:'x'};
   return {action:'click',ref:kind==='stale'?randomUUID():page.controls[0].ref};
  });
  const result=await run('读取达摩盘行业机会报表');
  assert.notEqual(result.status,'succeeded',kind);
  assert.deepEqual(result.artifacts||[],[]);
  assert.equal(events.at(-1),'release');
  assert(events.length<=(kind==='repeat'?3:kind==='fake'?2:1));
 }
});

test('navigation never carries authentication, external URLs or write targets into reports',()=>{
 for(const path of ['https://dmp.taobao.com.evil.org/','https://user@dmp.taobao.com/','http://dmp.taobao.com/',
  'https://dmp.taobao.com/login','https://dmp.taobao.com/export','https://dmp.taobao.com/index_new.html?token=test',
  'https://dmp.taobao.com/#/download','https://dmp.taobao.com/#!/account/123'])assert.equal(navigationUrl(reportEntries.dmp,path),'');
})

test('the evidence chain cites the row chosen by the supervisor, even when it is not first',async()=>{
 const {run}=simulate(({page,moves})=>moves.length?
  {action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:2}]}:
  {action:'click',ref:page.controls[0].ref});
 const result=await run('读取达摩盘的销量');
 assert.equal(result.status,'succeeded',result.summary);
 recordFindings({},{capability:'browser.investigate',status:'succeeded'},result);
 const [source]=result.artifacts[0].evidenceItems[0].sources;
 assert.match(source.location,/第 3 行/);
 assert.match(source.quote,/销量 882/);
 assert.doesNotMatch(source.quote,/135|private/);
});
