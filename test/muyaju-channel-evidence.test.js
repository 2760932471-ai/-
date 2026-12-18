import {env} from 'node:process';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {ownerContext,planHardwareSweep} from '../src/workforce/muyaju-process.js';
import {assessGoal,reviewBasis} from '../src/taskflows/goal-supervision.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {runSelectionAnalysis,scopedSelectionEvidence} from '../src/workforce/selection-analysis.js';
import {selectionClues,selectionStage} from '../src/workforce/selection-stage.js';
import {candidateSubject} from '../src/workforce/selection-decisions.js';
import {selectionExamplePrompt} from '../src/images.js';

const goal='分析一下，近期有哪些产品方向值得打样啊';
const sycm='agent-browser-sycm',dmp='agent-browser-dmp';
function openPlan(api,requested=goal,excluded=''){
 const reports=api.sites();
 const scope=ownerContext(requested,{},'卫浴五金');
 const inventory={reports,sources:reports.map(r=>({...r,site:r.id.slice('agent-browser-'.length)}))};
 const research=planHardwareSweep({sources:[],gaps:[],qualitative:true,decision:'是否值得打样'},inventory,
  {...scope,requested,roles:[],excluded});
 return {...scope,channelGuide:'muyaju',qualitative:true,research};
}
const settings={guidedReports:true,watchReportProgress:true,model:{id:'bound-model'}};
const enabled={supervised:()=>true,monitored:()=>true};
const reportScope={goalId:'open-task',version:1,nodeId:'gather'};
const sinkPath='家装主材/厨房/水槽套餐';

test('水槽单品、套餐依据分开，旧任务缺少同款证据或改成无关商品时不生成配图提示',()=>{
 const process={category:'水槽',scopeSource:'request',channelGuide:'muyaju'};
 const ref=(siteId,path,item)=>({siteId,location:'原表 1 · 字段 类目,商品,所属店铺',quote:[path,item,'厨房店'].join(',')});
 const single=ref(sycm,'水槽单品','大单槽洗菜盆');
 const bundle=ref(dmp,sinkPath,'不锈钢水槽套餐含龙头');
 const idea={name:'厨房水槽安装标注',subject:'水槽单品',citations:[single]};
 assert.equal(candidateSubject(process,idea,[single]),'水槽单品');
 assert.equal(candidateSubject(process,idea,[bundle]),'水槽套餐');
 for(const refs of [[single,bundle],[bundle,single]]){
  assert.equal(candidateSubject(process,idea,refs),'');
 }
 const card={subject:'水槽单品',directions:[idea]};
 const g={flow:{plan:{dispatch:{muyajuProcess:process}}},artifacts:[{id:'a',opportunity:card}]};
 const prompt=()=>selectionExamplePrompt(g,{cardId:'a'});
 assert.match(prompt(),/唯一主角是「水槽单品」/);
 for(const citations of [[],[bundle],[single,bundle],[ref(sycm,'水槽单品','水槽下水器')]]){
  idea.citations=citations;
  assert.equal(prompt(),'');
 }
 idea.citations=[single];
 idea.name='毛衣袖口防水';
 assert.equal(prompt(),'');
 idea.name='厨房水槽安装标注';
 delete card.subject;
 assert.equal(prompt(),'');
});

test('达摩盘先切换默认店铺榜，再打开卫浴类目，仅让已核实的水槽套餐进入断点、阶段报告和分析',async()=>{
 const moves=[],saves={},progress=[];
 const api=createAgentReports({...enabled,enabled:site=>site==='dmp',openSession:async()=>{
  let handles=new Map();
  return {async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot({ref}){
    if(ref)moves.push(handles.get(ref));
    const goods=moves.includes('榜单主体 · 宝贝'),hot=moves.includes('热销新品');
    const labels=['分析类目',...(!goods?['榜单主体 · 宝贝']:[]),...(!hot?['热销新品']:[])];
    const controls=labels.map(label=>({ref:randomUUID(),label}));
    handles=new Map(controls.map(c=>[c.ref,c.label]));
    const rows=goods?[['商品名称','商品ID','上架天数','成交件数','统计周期','店铺'],
     ['水槽下水器','117','4','800','近7天','甲店'],['不锈钢水槽套餐含龙头','118','8','100~250','近7天','乙店'],
     ['厨房水槽单品','119','3','50','近7天','丙店']]:[['店铺','成交件数'],['厨盆店','9800']];
    return {condition:'ok',url:reportEntries.dmp,controls,market:{category:sinkPath,subject:goods?'宝贝':'店铺',period:'近7天'},
     section:[hot?'热销新品':'销量明星'],tables:[rows],scroll:{up:false,down:false,position:0,report:true}};
   }};
 }});
 const process=openPlan(api);
 assert.equal(process.research.sources[0].fallbackCategory,'水槽');
 const options={...api,...settings,reportScope,reportSites:api.sites(),saveReportCheckpoint:async c=>saves[c.siteId]=c,
  record:async e=>{if(e.phase==='report_research')progress.push(e.progress);},modelCall:async()=>assert.fail('无需推测表格内容')};
 const input={goal,muyajuProcess:process};
 const result=await runBrowserAgent(input,options);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(moves,['榜单主体 · 宝贝','热销新品','分析类目']);
 assert.equal(result.artifacts.length,1);
 const [file]=result.artifacts,site=api.sites()[0];
 const {citations,quotes,sync}=file.browserObservation;
 assert.equal(citations.length,1);
 assert.equal(citations[0].sourceRow,2);
 assert.match(quotes[0],/套餐含龙头.*100~250.*厨房\/水槽套餐/);
 assert.equal(sync.complete,false);
 assert.match(sync.marketScope,/水槽套餐.*不代表卫浴五金/);
 assert.match(progress.at(-1).summary,/已单独保存水槽样本.*卫浴五金已查看 0 个子类/);
 assert.equal(selectionClues({goal,process,site,file}).length,1);
 const stage=selectionStage({goal,process,sites:[site],files:result.artifacts});
 assert.match(stage.body,/套餐含龙头/);
 assert.match(stage.body,/数据行 2/);
 assert.doesNotMatch(stage.body,/水槽下水器|厨房水槽单品|9800/);
 const analysis=scopedSelectionEvidence({...input,observations:result.artifacts});
 assert.equal(analysis.materials.length,1);
 const table=[...analysis.tables.values()][0];
 const ref={siteId:dmp,location:'字段 '+table.head,quote:table.rows[0].raw};
 assert.equal(candidateSubject(process,{name:'厨房水槽套餐'},[ref]),'水槽套餐');
 assert.equal(candidateSubject(process,{name:'厨房水槽单品'},[ref]),'');
 assert.equal(candidateSubject(process,{name:'厨房水槽套餐'},[{...ref,siteId:sycm}]),'');
 for(const category of ['手持花洒','卫浴五金','水槽单品']){
  const narrow={...process,scopeSource:'request',category};
  assert.equal(scopedSelectionEvidence({goal,muyajuProcess:narrow,observations:[file]}).materials.length,0);
  assert.equal(selectionClues({goal,process:narrow,site,file}).length,0);
 }
 await verifyHandoff(process,file,'水槽套餐','不锈钢水槽套餐含龙头');
 assert.equal(saves[dmp]?.artifacts.length,1);
 const restored=await runBrowserAgent(input,{...options,reportCheckpoints:saves,stageOnly:true});
 assert.equal(restored.artifacts[0].browserObservation.citations[0].sourceRow,2);
 assert.equal(moves.length,3);
});

const fixture='<!doctype html><meta charset="utf-8"><style>body{margin:20px}button,li,div,td{line-height:30px}table{width:94%}#options{display:flex;gap:28px}#options li{cursor:pointer}#footer{margin-top:920px}#footer button{border:0}</style>'+
 '<nav><button class="active">市场排行</button></nav><section><span>切换类目</span><button id="picker">家装主材 ...&gt; 甲醛清除剂</button></section>'+
 '<div id="options"></div><button role="tab" aria-selected="true">商品</button><section><b>榜单类型</b><button class="active">交易总量</button></section>'+
 '<section><b>价格带</b><button class="active">不限</button></section><p>统计周期：2026-12-01~2026-12-07</p>'+
 '<table><thead><tr><th>排名</th><th>商品</th><th>所属店铺</th><th>支付买家数</th></tr></thead><tbody id="products"></tbody></table>'+
 '<div id="footer"></div>';
async function reportTab(t,url,html){
 const {chromium}=await import(env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1200,height:720}});
 await tab.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:html}));
 await tab.goto(url);
 await tab.addScriptTag({content:await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8')});
 return tab;
}
async function startTab(t){
 const tab=await reportTab(t,'https://sycm.taobao.com/mc/free/market_rank',fixture);
 await tab.evaluate(()=>{
  const menu=document.querySelector('#options'),picker=document.querySelector('#picker');
  const render=(n=0)=>{
   window.scrollTo(0,0);
   const table=document.querySelector('#products'),footer=document.querySelector('#footer');
   const row=(i,name)=>'<tr><td>'+i+'</td><td>'+name+'</td><td>五金店</td><td>10~50</td></tr>';
   footer.innerHTML='';
   if(n){
    const button=(text,disabled,action)=>{
     const b=document.createElement('button');
     b.textContent=text;b.disabled=disabled;b.onclick=action;footer.append(b);
     return b;
    };
    button('上一页',n===1,()=>render(n-1));
    for(let k=1;k<=4;k++){
     const item=button(String(k),false,()=>render(k));
     if(n===k)item.style.borderBottom='2px solid blue';
    }
    button('下一页 >',n===4,()=>render(n+1));
    footer.append('共4页');
   }
   // The pager is re-rendered before the network response replaces the old rows.
   const done=()=>{
    const overlap=n===3?row(5,'不锈钢厨房大单槽2'):'';
    table.innerHTML=n?overlap+row(n*2-1,'水槽下水器'+n)+row(n*2,n===1?'水槽套餐含龙头':'不锈钢厨房大单槽'+n):row(1,'甲醛清除剂');
   };
   if(n)setTimeout(done,110);else done();
  };
  render();
  picker.onmousedown=()=>{
   menu.innerHTML='<input placeholder="搜索关键词" value="MUST_NOT_LEAVE_TAB"><ul><li>家装主材</li><li>五金/工具</li></ul><ul><li>甲醛清除剂</li><li>厨房洗涤区</li></ul><ul></ul>';
   const columns=menu.querySelectorAll('ul');
   columns[1].lastElementChild.onmouseenter=e=>{
    if(!e.clientX||!e.clientY)return;
    columns[2].innerHTML='<li>水槽配件 &gt; 皂液器</li><li>厨盆/水槽 &gt; 水槽套餐</li><li>厨盆/水槽 &gt; 水槽单品</li>';
    columns[2].lastElementChild.onclick=()=>{
     picker.textContent='家装主材 ...> 水槽单品';menu.innerHTML='';render(1);
    };
   };
  };
 });
 return tab;
}

function readerSession(tab,site,selector){
 const moves=[],states=[],entry=reportEntries[site],session=randomUUID();
 let previous;
 const api=createAgentReports({...enabled,enabled:id=>id===site,openSession:async()=>({
  async open(){},async close(){},async blocked(){return false;},async handoff(){},
  async localSnapshot({ref,scroll,ranking}){
   if(ref||scroll){
    const label=scroll||previous.controls.find(c=>c.ref===ref).label;
    moves.push(label);
    const code=await tab.evaluate(args=>muyajuInteract(...args),[site,entry,session,ref,scroll]);
    assert.equal(code,'acted',label+' '+code);
   }
   const see=()=>tab.evaluate(args=>muyajuObserve(...args),[site,entry,session,selector,false,ranking]);
   const initial=await see();
   states.push({condition:initial.condition,section:initial.section,labels:initial.controls?.map(c=>c.label),stale:initial.stale,scroll:initial.scroll,fields:initial.tables?.[0]?.[0]});
   if(initial.stale)assert.equal(initial.tables.length,0);
   if(ref||scroll)await tab.waitForTimeout(160);
   previous=await see();
   states.at(-1).after=[previous.controls?.map(c=>c.label),previous.scroll,previous.tables];
   return previous;
  }
 })});
 return {api,moves,states};
}

test('达摩盘先读水槽套餐，按当前菜单展开陌生上级，再核实花洒新品，两类保留各自原行',async t=>{
 if(!env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const tab=await reportTab(t,reportEntries.dmp,await readFile(new URL('fixtures/dmp-market.html',import.meta.url),'utf8'));
 await tab.evaluate(()=>{
  const tree=document.querySelector('#categories'),picker=document.querySelector('#category');
  const star=document.querySelector('button.active');
  const hot=document.createElement('button');
  hot.textContent='热销新品';star.after(hot);
  tree.innerHTML='<button role="treeitem">五金/工具</button><button role="treeitem">沐浴空间</button>';
  tree.firstElementChild.id='unrelated';
  tree.lastElementChild.onclick=()=>{
   tree.innerHTML='<button role="treeitem">卫浴五金/普通花洒套装</button>';
   tree.firstElementChild.onclick=()=>{
    picker.innerText='家装主材/卫浴五金/普通花洒套装';tree.hidden=true;
    hot.className='';star.className='active';update();
   };
  };
  hot.onclick=()=>{
   hot.className='active';star.className='';
   setTimeout(()=>{
    if(!selected)return;
    if(picker.innerText.endsWith('水槽套餐')){
     document.querySelector('#panel').innerHTML='<table><thead><tr><th>宝贝名称</th><th>商品ID</th><th>上架天数</th><th>成交件数</th><th>所属店铺</th></tr></thead>'+
      '<tbody><tr><td>厨房大单槽水槽套餐含龙头</td><td>654321</td><td>19</td><td>50~100</td><td>乙店</td></tr></tbody></table>';
     return;
    }
    if(!picker.innerText.endsWith('普通花洒套装'))return;
    document.querySelector('#panel').innerHTML='<table><thead><tr><th>商品名称</th><th>商品ID</th><th>上架天数</th><th>成交件数</th><th>店铺</th></tr></thead>'+
     '<tbody><tr><td>增压花洒套装</td><td>123456</td><td>8</td><td>100~250</td><td>甲店</td></tr></tbody></table>';
   },110);
  };
 });
 const {api,moves,states}=readerSession(tab,'dmp','热销新品'),decisions=[];
 const process=openPlan(api);
 const result=await runBrowserAgent({goal,muyajuProcess:process},{...api,...settings,reportScope,reportSites:api.sites(),
  modelCall:async(_,messages)=>{
   const question=JSON.parse(messages[1].content);
   decisions.push(question);
   const choice=question.options?.find(o=>/沐浴空间|花洒套装/.test(o.label))?.choice;
   return {message:{content:JSON.stringify({choice:choice||0})}};
  }});
 const trace=JSON.stringify({moves,states,decisions,reason:result.summary});
 assert.equal(result.status,'succeeded',trace);
 assert.deepEqual(moves,['榜单主体 · 宝贝','热销新品','分析类目','类目 · 沐浴空间','类目 · 卫浴五金/普通花洒套装','热销新品'],trace);
 assert.ok(decisions.some(d=>d.phase==='category_choice'&&d.site==='dmp'&&d.category.includes('花洒')),trace);
 assert.equal(await tab.evaluate(()=>writes),0);
 const observations=result.artifacts.map(f=>f.browserObservation);
 const quotes=observations.flatMap(o=>o.quotes);
 assert.equal(quotes.length,2,trace);
 assert.match(quotes[0],/水槽套餐含龙头.*654321.*19.*50~100.*厨房.水槽套餐/);
 assert.match(quotes[1],/增压花洒套装.*123456.*8.*100~250.*卫浴五金.普通花洒套装/);
 assert.doesNotMatch(JSON.stringify(observations.map(o=>o.tables)),/水槽样本|测试门店|添加关注|2500~5000/);
 const stage=selectionStage({goal,process,sites:api.sites(),files:result.artifacts});
 assert.match(stage.body,/水槽套餐含龙头/);
 assert.match(stage.body,/增压花洒套装/);
 const scoped=scopedSelectionEvidence({goal,muyajuProcess:process,observations:result.artifacts});
 assert.equal([...scoped.tables.values()].flatMap(table=>table.rows).length,2);
});

test('生意参谋实测注入脚本，选动态上级、核对缩写、空首页继续翻、保留跨页原坐标',async t=>{
 if(!env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {api,moves,states}=readerSession(await startTab(t),'sycm','市场排行'),decisions=[],saves=[];
 const process=openPlan(api);
 assert.equal(process.research.sources[0].category,'水槽单品');
 const options={...api,...settings,reportScope,reportSites:api.sites(),saveReportCheckpoint:async c=>saves.push(c),
  modelCall:async(model,messages,tools,options)=>{
   const request=JSON.parse(messages[1].content);
   decisions.push({request,model,tools,options});
   const leaf=request.options?.find(o=>o.label==='厨盆/水槽/水槽单品');
   const branch=request.options?.find(o=>o.label==='厨房洗涤区');
   return {message:{content:JSON.stringify({choice:leaf?.choice||branch?.choice||0})}};
  }};
 const result=await runBrowserAgent({goal,muyajuProcess:process},options);
 const evidence=JSON.stringify({moves,states,reason:result.summary});
 assert.equal(result.status,'succeeded',evidence);
 assert.deepEqual(moves,['分析类目','类目 · 厨房洗涤区','类目 · 厨盆/水槽/水槽单品','下一页','下一页','下一页'],evidence);
 assert.equal(decisions.length,2);
 for(const {request,model,tools,options} of decisions){
  assert.equal(request.phase,'category_choice');assert.equal(request.category,'水槽单品');
  assert.equal(model.id,'bound-model');assert.equal(options.modelNeed,'page');assert.deepEqual(tools,[]);
  assert.doesNotMatch(JSON.stringify(request),/MUST_NOT_LEAVE_TAB|https:|ref"|table"/);
 }
 assert.ok(states.some(s=>s.stale));
 const files=result.artifacts;
 const refs=files.flatMap(f=>f.browserObservation.citations);
 assert.deepEqual(refs.map(c=>[c.sourcePage,c.sourceRow]),[[2,2],[3,3],[4,2]],evidence);
 const snapshots=saves.filter(c=>c.inProgress);
 assert.deepEqual(snapshots.map(c=>c.artifacts.length),[0,1,2,3]);
 assert.equal(snapshots[0].cursor.page.pageNo,1);
 assert.doesNotMatch(JSON.stringify(snapshots[0]),/MUST_NOT_LEAVE_TAB|甲醛清除剂|水槽套餐|下水器/);
 assert.equal(saves.filter(c=>c.inProgress).at(-1).artifacts[1].browserObservation.citations[0].sourceRow,3);
 const stage=selectionStage({goal,process,sites:api.sites(),files});
 assert.match(stage.body,/第 4 页.*数据行 2/);
 const analysis=scopedSelectionEvidence({goal,muyajuProcess:process,observations:files});
 const rows=[...analysis.tables.values()].flatMap(table=>table.rows);
 assert.deepEqual(rows.map(row=>row.cited.sourcePage),[2,3,4]);
 await verifyHandoff(process,files.at(-1),'水槽单品','不锈钢厨房大单槽4');
 assert.doesNotMatch(JSON.stringify(analysis.materials),/甲醛清除剂|水槽套餐|下水器|MUST_NOT_LEAVE_TAB/);
});

test('操作在悬停等待期间过期后，即使原菜单节点仍在也不能补点',async t=>{
 if(!env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const tab=await startTab(t);
 const result=await tab.evaluate(async entry=>{
  const session=crypto.randomUUID(),site='sycm';
  const page=await muyajuObserve(site,entry,session,'市场排行',false,true);
  const ref=page.controls.find(c=>c.label==='分析类目').ref;
  let pressed=0,clicked=0,clock=100;
  const picker=document.getElementById('picker');
  picker.onmousedown=()=>pressed++;
  picker.onclick=()=>clicked++;
  picker.onmouseenter=()=>{clock=301;};
  const now=Date.now;
  Date.now=()=>clock;
  try{
   const state=await muyajuInteract(site,entry,session,ref,null,false,300);
   const replay=await muyajuInteract(site,entry,session,ref,null,false,600);
   return {pressed,clicked,state,replay};
  }finally{Date.now=now;}
 },reportEntries.sycm);
 assert.deepEqual(result,{pressed:0,clicked:0,state:'loading',replay:'changed'});
});

test('可选站点超时保留分站缺口并继续其余授权，指定站点或授权变化需要接管',async()=>{
 for(const [issue,required,continued] of [['timeout',false,true],['timeout',true,false],['grant',true,false],['grant',false,false],['accountChoice',false,false],['login',false,false]]){
  const handoffs=[],opened=[],traces=[];
  const api=createAgentReports({...enabled,enabled:id=>['dmp','sycm'].includes(id),openSession:async site=>({
   async open(){opened.push(site);},async close(){},async blocked(){return false;},
   async handoff(_reason,code){handoffs.push(code);},
   async localSnapshot({ref}){
    const url=reportEntries[site];
    if(site==='dmp'){
     if(!ref)return {condition:'ok',url,controls:[{ref:randomUUID(),label:'分析类目'}],tables:[],
      market:{category:sinkPath,subject:'宝贝'},section:['热销新品']};
     if(!required&&issue==='timeout')throw Object.assign(Error('SECRET https://private.test/'),{code:'COMPUTER_LINK',browserHandoffIssue:issue});
     return {condition:'handoff',extensionIssue:issue,details:'SECRET https://private.test/'};
    }
    return {condition:'ok',url,controls:[],section:['市场排行','商品','分析类目 · 水槽单品','交易总量','第1页','共1页'],
     tables:[[['商品名称','店铺','支付买家数','统计周期'],['不锈钢厨房水槽单品','厨盆店','10~50','近7天']]],
     scroll:{up:false,down:false,report:true,position:0}};
   }
  })});
  const process=openPlan(api);
  process.research.sources.find(s=>s.id===dmp).required=required;
  const result=await runBrowserAgent({goal,muyajuProcess:process},{...api,...settings,reportSites:api.sites(),
   record:async e=>traces.push(e),modelCall:async()=>assert.fail('不得把错误交给模型处理')});
  assert.equal(result.status,continued?'succeeded':'needs_input',JSON.stringify({issue,required,reason:result.summary}));
  assert.deepEqual(opened,continued?['dmp','sycm']:['dmp']);
  assert.deepEqual(handoffs,continued?[]:[issue]);
  const receipt=traces.filter(e=>e.phase==='report_research'&&e.index===0).at(-1).progress;
  assert.equal(receipt.status,continued?'gap':'blocked');
  assert.match(receipt.summary,/打开类目菜单.*(超时|未授权|店铺|登录).*1 个操作/);
  assert.doesNotMatch(JSON.stringify([traces,result]),/private\.test|SECRET/);
  if(continued){
   assert.ok(result.reportGaps.some(g=>/达摩盘.*超时/.test(g)));
   assert.equal(result.artifacts.length,1);
   assert.equal(result.artifacts[0].browserObservation.siteId,sycm);
  }
 }
});

// Exercise the same saved quotation through the specialist, owner,
// independent review and the final content/verification brief.
async function verifyHandoff(process,file,subject,original){
 const skill='analysis.product_styles';
 const source=file.browserObservation.siteId;
 const reply=obj=>({message:{content:JSON.stringify(obj)}});
 const decision={name:subject+'安装尺寸核对',priority:'优先验证',path:'new',refs:['e1'],
  scenario:'换装时需要核对台面和柜内尺寸',observation:'可见商品记录含'+original+'。',
  hypothesis:'尺寸图可能减少选购疑虑。',alternative:'也可能更在意表面处理。',
  simpler:'先做纸样',tradeoff:'先验证尺寸说明再考虑模具。',
  test:'让使用者对照开孔样板完成一次选型。',goWhen:'能正确选择安装规格就安排询样。',
  stopWhen:'仍然误选则先改测量指引。',owner:'产品部',requirement:'标注安装尺寸',
  supplyQuestion:'请核实开孔范围和可供规格。'};
 const analysis=await runSelectionAnalysis(skill,{goal,muyajuProcess:process,observations:[file]},
  {model:{},modelCall:async(_,messages)=>{
   const {evidence}=JSON.parse(messages[1].content);
   const match=evidence.find(e=>e.text.includes(original));
   assert.ok(match,JSON.stringify(evidence));
   return reply({findings:[{conclusion:decision.observation,hypothesis:decision.hypothesis,
    alternative:decision.alternative,test:decision.test,stopWhen:decision.stopWhen,
    evidence:[{id:match.id,quote:original}]}]});
  }});
 assert.equal(analysis.status,'succeeded',analysis.summary);
 const record={...analysis.artifacts[0],id:'verified',version:1,runId:'run'};
 assert.equal(record.citations[0].siteId,source);
 if(source===sycm)assert.match(record.citations[0].location,/第 4 页 · 数据行 2/);
 if(source===dmp)assert.match(record.citations[0].location,/原表 1 · 数据行 2/);
 const assignment={employeeId:selectionOwnerId};
 const scope={...process,research:{...process.research,finishWhen:'有能复核的观察'}};
 const dispatch={...assignment,skills:[{id:skill}],commission:{...assignment,mode:'lead',employeeName:'选品负责人',goal},
  muyajuProcess:scope};
 const nodes=[{id:'source',capability:skill,artifactIds:[record.id],status:'succeeded',runId:'run',assignment},
  {capability:'analysis.opportunity'}];
 const g={version:1,artifacts:[record],flow:{nodes,model:{},plan:{dispatch},supervision:{work:[],changes:[],sources:[],methods:[]}}};
 const phases=[];
 const model=async(_,messages)=>{
  const request=JSON.parse(messages[1].content);
  phases.push(request.phase);
  if(request.phase==='employee_recommendation'){
   assert.match(request.brief.stationCategories[source],/水槽/);
   return reply({candidates:[decision],objection:''});
  }
  assert.equal(request.phase,'goal_review');
  assert.match(request.stationCategories[source],/水槽/);
  return reply({state:'enough',refs:['e1'],reason:'仅支持试验。',
   candidateReviews:request.advice.candidates.map(c=>({id:c.id,refs:c.refs,decision:'support',reason:'与原始行一致。'}))});
 };
 const basis=reviewBasis(g);
 scope.kitchenSinks=false;
 assert.notEqual(reviewBasis(g),basis);
 scope.kitchenSinks=true;
 const verdict=await assessGoal(g,{goal,sites:[],review:model,advise:model,replan:model,check(){},reserveCall:async()=>true});
 assert.deepEqual(phases,['employee_recommendation','goal_review']);
 assert.equal(verdict.state,'enough',JSON.stringify(verdict.issues));
 const result=await runOpportunity({goal,observations:[record],muyajuProcess:{...scope,independentReview:verdict}});
 assert.equal(result.status,'succeeded',result.summary);
 const card=result.artifacts[0].opportunity;
 assert.equal(card.subject,subject);
 assert.equal(card.directions.length,1);
 assert.match(card.handoff.direction,new RegExp('目标范围 '+subject));
 assert.doesNotMatch(card.handoff.direction,/卫浴五金|花洒/);
 assert.ok(card.limits.some(line=>line.includes('水槽单品与套餐分开')));
 if(source===dmp)assert.ok(card.limits.some(line=>line.includes('不能说明卫浴五金')));
}
