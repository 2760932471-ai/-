import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile,readFile,cp} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {selectionOwnerId} from '../public/employee-categories.js';
import {decisionMarkdown} from '../public/deliberation.js';
import {reportEntries,reportSites} from '../src/browser/report-sites.js';

const source=new URL('../',import.meta.url);
const extension=new URL('browser-connector/',source);
const extId='mbbgfpiakdofbpceibocmbbnenocfdeb';
const origin='https://extension.test';
const testOrigins=sites=>['http://127.0.0.1/*',...sites.map(site=>new URL(reportEntries[site]).origin+'/*')];
const declaredHost=host=>host==='https://muyajuweiyu.ecbis.cn/*'?'https://*.ecbis.cn/*':host;
const mockPage=`<!doctype html><meta charset="utf-8"><title>模拟报表</title>
<h1>达摩盘 · 模拟市场排行</h1><input type="text" value="secret-field">
<table><tr><th>商品名称</th><th>销量</th><th>手机号</th></tr>
<tr><td>可调花洒</td><td>165</td><td>13812345678</td></tr></table>`;
// Simulate a logged-in portal with two buttons, then a dashboard with
// delegated navigation and a delayed table refresh. No test clicks an
// element inside the merchant page.
const tableBody=mockPage.slice(mockPage.indexOf('<table>'));
const portalMarkup=`<header><a href="#" id="wrong">进入达摩盘</a></header>
<h1>货品洞察，全新升级</h1><button>查看细则</button>
<section hidden id="store">模拟旗舰店<div role="button" id="enter"><span>进入后台</span></div>
<button id="logout">退出账户</button></section>`;
const merchantScript=`
 const events=window.events=[];
 const mount=html=>document.body.innerHTML=html;
 function backend(){
  events.push('backend');
  history.replaceState(null,'','/index_new.html#!/home');
  mount('<button id="menu">竞争分析</button><div id="sub" hidden><button id="market">市场排行</button></div>');
  document.querySelector('#menu').onclick=()=>{
   events.push('menu');
   document.querySelector('#sub').hidden=false;
  };
  document.querySelector('#market').onclick=()=>{events.push('market');showBoard();};
 }
 function showBoard(){
   history.replaceState(null,'','/index_new.html#!/compete/market-rank');
   mount('<h2>市场排行</h2><input value="secret-field"><ul><li class="active">搜索热门</li><li id="hot"><span>热销新品</span></li></ul>'+
    ${JSON.stringify(tableBody.replace('165','9999').replace('可调花洒','过期搜索数据'))});
   document.querySelector('#hot').onclick=e=>{
    events.push('hot');
    document.querySelector('.active').className='';
    e.currentTarget.className='active';
    setTimeout(()=>{
     document.querySelector('table').outerHTML=${JSON.stringify(tableBody)};
     events.push('fresh');
    },550);
   };
 }
 function portal(popup){
  history.replaceState(null,'','/');
  mount(${JSON.stringify(portalMarkup)});
  for(const id of ['wrong','logout'])document.getElementById(id).onclick=e=>{events.push(id);e.preventDefault();};
  document.querySelector('#enter').onclick=()=>{
   events.push('enter');
   if(popup)window.open('/index_new.html#!/home','_blank');
   else backend();
  };
  setTimeout(()=>{document.getElementById('store').hidden=false;},320);
 }
`;
const merchant=mode=>'<!doctype html><meta charset="utf-8"><body><script>(()=>{'+merchantScript+';'+mode+'})();</script></body>';
const reportParameters=/spm=test|dateType=|dateRange=|parentCateId=|cateId=|recent30|58903412/;
const sensitive=new RegExp('模拟旗舰店|过期搜索数据|13812345678|secret-field|data:image/|'+reportParameters.source);

async function server(cleanup,root,sync,fault){
 // No merchant traffic or agent-browser daemon is needed. Opening a remote window would fail this run.
 await writeFile(root+'/driver.mjs',`import {writeFile} from 'node:fs/promises';
 export async function startAgentBrowser(){return {async openSession(){
  await writeFile(new URL('./unexpected',import.meta.url),'remote');throw Error('Unexpected remote browser');
 }}};`);
 if(fault==='supply-user')await writeFile(root+'/driver.mjs',`import {testFrame} from '${new URL('./helpers/main-image-png.js',import.meta.url)}';
  import {writeFile} from 'node:fs/promises';
  let opened=false;
  export async function startAgentBrowser(){return {async openSession(site){
   if(site!=='1688'||opened){await writeFile(new URL('./unexpected',import.meta.url),'unexpected');throw Error('Unexpected server request');}
   opened=true;let entry='',retry=false;
   return {async open(url){entry=url;},async evaluate(){return {blocked:'verification'};},
    async interactive(action){if(action==='landing')retry=true;},
    async frame(){return retry?{image:'data:image/png;base64,'+testFrame(1280,720),width:1280,height:720,
      host:new URL(entry).hostname,loginRequired:true}:{loading:true,problem:'1688跳转到了未授权的地址，已暂停显示和输入。'};},
    async blocked(){return true;},async close({discard}){if(!discard)throw Error('unsaved');}};
  }}};`);
 if(fault==='tmall-user')await writeFile(root+'/driver.mjs',`import {testFrame} from '${new URL('./helpers/main-image-png.js',import.meta.url)}';
  import {writeFile} from 'node:fs/promises';
  let opened=false;
  export async function startAgentBrowser(){return {async openSession(site){
   if(site!=='tmall'||opened){await writeFile(new URL('./unexpected',import.meta.url),'unexpected');throw Error('unexpected');}
   opened=true;
   let url;
   return {async open(entry){url=entry;},async frame(){return {image:'data:image/png;base64,'+testFrame(1280,720),
    width:1280,height:720,host:new URL(url).hostname,loginRequired:true};},
    async evaluate(){return {blocked:'请完成滑块验证',tables:[],controls:[]};},
    async blocked(){return true;},async close({discard}){if(!discard)throw Error('unsaved');}};
  }}};`);
 await writeFile(root+'/provision.mjs','export const supportsPortable=()=>false;export async function provisionBrowser(){return {};}');
 // A local test model must choose from the actual controls observed by the
 // plugin. No selector, menu path or target URL is supplied to the plugin.
 await writeFile(root+'/model.mjs',`import {createPlatform as platform} from '${new URL('src/platform.js',source).href}';
 import {basicFlow} from '${new URL('src/taskflows/planner.js',source).href}';
 import {writeFile} from 'node:fs/promises';
 const reply=obj=>({message:{content:JSON.stringify(obj)}});
 export function createPlatform(dir,opts){
  let emptySearch=false;
  const fault=${JSON.stringify(fault||'')},attempts={dmp:0,sycm:0,bi:0};
  return platform(dir,{...opts,modelCall:async(_,messages)=>{
   if(messages.length===1)return reply('ok');
   if(${reportParameters}.test(JSON.stringify(messages)))throw Error('报表链接参数泄露给模型');
   const c=JSON.parse(messages[1].content);
   if(c.templates)return reply(basicFlow({text:c.goal}));
   if(fault==='tmall-user'){
    if(c.phase==='selection_dispatch')return reply({fit:'high',reason:'查评价',skills:['analysis.customer_feedback'],reviewQuery:'花洒'});
    if(c.phase==='browser_review_query')return reply({query:'花洒'});
    if(c.phase==='browser_review_selection')return reply({ids:['t0']});
    if(c.phase==='browser_decision')return reply({action:'click',ref:'r0',reason:'展开评价'});
    if(c.phase==='analysis.customer_feedback')return reply({findings:[{conclusion:'反馈渗水',evidence:[{id:c.evidence[0].id,quote:'接头容易渗水'}]}]});
   }
   const site=c.page?.url?(/sycm/.test(c.page.url)?'sycm':/ecbis/.test(c.page.url)?'bi':'dmp'):
    /达摩盘/.test(c.goal)?'dmp':/生意参谋/.test(c.goal)?'sycm':'bi';
   if(fault==='prototype'&&c.phase==='selection_dispatch'){
    if(c.employee?.name!=='慕雅居选品负责人'||c.sourcePlan?.priceBand!=='99–199 元'||!c.methods.some(m=>m.id==='analysis.market_trend')||
     !['agent-browser-bi','agent-browser-dmp','agent-browser-sycm'].every(id=>c.sourcePlan.sources.some(s=>s.id===id)))throw Error('缺少岗位或授权目录');
    const employeeId=c.agents.find(a=>a.name==='慕雅居选品负责人')?.id;
    if(!employeeId||!c.agentRuntime.authority.delegateTo.includes(employeeId))throw Error('未纳入总控调度');
    return reply({domain:'selection',fit:'high',skills:[],research:null,reason:'优先交给品类负责人评估第一件样品。',
      assignment:{mode:'lead',employeeId,goal:'核对陈列方向并提交建议',completionCriteria:'有成交与搜索记录，指出未核实价格的限制'}});
   }
   if(fault==='prototype'&&c.phase==='employee_proposal'){
    if(c.assigned.length||c.agentRuntime.identity.id!==c.commission.employeeId)throw Error('员工没有独立提出方案的空间');
    const skills=[{id:'analysis.market_trend',question:'核查候选方向的市场表现'},{id:'analysis.keyword_demand',question:'核对搜索需求'}];
    const ask=(site,metric,subject)=>({id:'agent-browser-'+site,question:'手持花洒的'+metric,why:'验证打样方向',
     subject,signals:[metric],enoughWhen:'可核实原始指标和周期'});
    return reply({fit:'high',category:'手持花洒',skills,reason:'比较花洒需求，以样品验证为边界',
     research:{outcome:'recommend',decision:'先打样哪个方向',hypothesis:'近期存在需求',counterexample:'仅有搜索没有成交',
      finishWhen:'有可追溯的成交与搜索样本，缺少售价时注明缺口',sources:[ask('dmp','销量','product'),ask('sycm','搜索人数','keyword')]}});
   }
   if(c.phase==='selection_dispatch'&&c.goal.includes('标价抽查')){
    const ask=(site,signals,question,ifNeeded)=>({id:'agent-browser-'+site,signals,question,ifNeeded,
     why:'仅核对当前问题',subject:'product',enoughWhen:'可定位到单款的原始记录'});
    return reply({fit:'high',reason:'先查直接报价',category:'花洒',skills:['analysis.product_styles'],
     research:{decision:'可调花洒是否有可核实的价格样本',hypothesis:'对标款有可见售价',counterexample:'仅有优惠券后虚拟价',
      finishWhen:'能核实标价且明确不是成交价',sources:[
       ask('bi',['价格'],'核对可调花洒标价'),ask('dmp',['成交价'],'查同款价格','缺可核实的商品价时再看')
      ]}});
   }
   if(c.phase==='selection_research_review'&&c.goal.includes('标价抽查')){
    const row=c.evidence.find(r=>r.source==='agent-browser-bi'&&r.fields.some(([name,value])=>name==='价格'&&value==='169'));
    if(row)return reply({state:'enough',refs:[row.ref],reason:'已定位原始标价，本题不推断成交价。',next:null});
   }
   if(c.phase==='employee_proposal')return reply({reason:'分开核实价格、需求和竞争，最终按判断对象对照。',skills:c.assigned});
   if(fault==='prototype'&&c.phase==='employee_recommendation')return reply({direction:'优先复核手持花洒需求',
    reason:'可见搜索与成交线索，未验证同款和零售价格。',check:'先核实同款链接及目标售价。',refs:c.evidence.map(r=>r.ref)});
   if(fault==='prototype'&&c.phase==='goal_review'&&c.advice&&c.agentRuntime.authority.review){
    const refs=c.evidence.map(r=>r.ref);
    return reply({state:'enough',refs,reason:'能提出有条件的建议。',adviceReview:{decision:'support',reason:'可见样本支持补核售价。',refs}});
   }
   if(c.phase==='goal_review')return reply({state:'enough',reason:'样本支持核查，无法推断全类目趋势。',refs:c.evidence.map(e=>e.ref)});
   if(c.phase==='goal_replan')return reply({skillId:null,reason:'没有可核实的新问题。'});
   if(c.phase==='selection_dispatch'){
    const joint=c.sourcePlan&&/交叉分析/.test(c.goal);
    const skills=joint?['analysis.product_styles','analysis.market_trend','analysis.market_competition','analysis.keyword_demand']:[];
    if(joint&&!fault&&!c.goal.includes('全量')){
     const check=(site,signal)=>({id:'agent-browser-'+site,question:'核实可调花洒的'+signal,why:'获得直接依据',
      subject:'product',signals:[signal],comparison:'single',enoughWhen:'可定位到原始数据行'});
     return reply({fit:'high',reason:'验证可调花洒的候选机会',category:'花洒',
      skills:skills.map((id,i)=>({id,question:['比较款式','核对销量','核对标价','核对搜索人数'][i]})),
      research:{decision:'是否值得进一步核查',hypothesis:'花洒有需求',counterexample:'仅有标价没有交易',
       finishWhen:'核对交易、搜索和竞品价格样本，说明不足',sources:[check('dmp','销量'),check('sycm','搜索人数'),check('bi','价格')]}});
    }
    return reply({fit:'high',reason:'按需查询',siteId:'agent-browser-'+site,skills});
   }
   if(c.phase==='analysis.opportunity'){
    const citations=c.analyses.flatMap(a=>a.citations);
    const example=(name,observation,citationIds)=>c.muyajuProcess?.qualitative?{directions:[{
     name,observation,citationIds,priority:'优先验证',scenario:'家庭淋浴',
     hypothesis:'用户可能需要在淋浴时单手切换水型。',alternative:'也可能只是因配件低价吸引关注。',
     test:'拆开配件与单头报价，再安排两款操作对照。',goWhen:'单头可承接且切换更顺手。',stopWhen:'报价仅限配件或无体验差异。'
    }]}:{};

    if((emptySearch||c.goal.includes('标价抽查'))&&citations.length&&citations.every(r=>r.source.includes('ecbis.cn'))){
     return reply({...example('核查可调花洒','竞店标价为线索，实际成交未知。',[citations[0].id]),decision:'verify',path:'new',direction:'核查可调花洒',scenario:'家庭淋浴',ownFit:'需对照自有款',competitors:[],
      reasons:[{text:'仅有竞店标价，尚缺销量及搜索依据。',citationIds:[citations[0].id]}],requirements:['核实调节方式'],
      supplyChecks:['核实样品与到货成本'],limits:['仅有边界 BI 样本。'],crossChecks:[]});
    }
    if(fault==='prototype'){
     if(new Set(citations.map(r=>new URL(r.source).hostname)).size!==2||
        !['dmp.taobao.com','sycm.taobao.com'].every(host=>citations.some(r=>new URL(r.source).hostname===host&&r.quote.includes('手持花洒'))))
      throw Error('缺少成交或搜索依据');
     const citationIds=[...new Set(citations.map(r=>r.id))];
     return reply({...example('核查手持花洒','成交和搜索线索未能核实单头价格。',citationIds),decision:'verify',path:'new',direction:'核查手持花洒',scenario:'家庭淋浴',ownFit:'需对照自有款',competitors:[],
      reasons:[{text:'成交和搜索可作线索，暂未核实目标价带。',citationIds}],requirements:['核实售价'],
      supplyChecks:['核实样品与到货成本'],limits:['缺少价格依据。'],crossChecks:[{citationIds,sku:'unknown',period:'unknown',metric:'different',
       verdict:'insufficient',reason:'销量和搜索人数口径不同。',followUp:'核对商品与价格带。'}]});
    }
    if(new Set(citations.map(r=>r.source)).size!==3)throw Error('总控没有收到三个来源');
    const citationIds=[...new Set(citations.map(r=>r.id))];
    return reply({decision:'verify',path:'new',direction:'核查可调花洒',scenario:'家庭淋浴',ownFit:'需对照自有款',competitors:[],
     reasons:[{text:'销量、搜索和价格记录可用于初筛。',citationIds}],requirements:['核实调节方式'],supplyChecks:['核实样品与到货成本'],
     limits:['仅限本次可见记录。'],crossChecks:[{citationIds,sku:'unknown',period:'unknown',metric:'different',
      verdict:'insufficient',reason:'销量、搜索人数与标价口径不同。',followUp:'核对同款链接与实际成交记录。'}]});
   }
   if(c.phase?.startsWith('analysis.')){
    const key={'analysis.market_trend':'dmp','analysis.market_competition':'ecbis','analysis.keyword_demand':'sycm'}[c.phase];
    const tables=c.evidence.filter(r=>r.kind==='table');
    const matching=tables.filter(r=>r.source.includes(key));
    const findings=(matching.length?matching:tables).slice(0,1).map(row=>({
     conclusion:'样本出现花洒。',evidence:[{id:row.id,quote:row.text.split('\\n')[1]}],limitations:['仅限可见行。']}));
    return reply({findings});
   }
   if(c.phase!=='browser_decision')throw Error('unexpected test model phase '+c.phase);
   const {controls,tables,snapshotId}=c.page;
   if((fault==='all-gaps'||fault==='menu-gaps'&&(site!=='dmp'||c.moves.length>=2))&&++attempts[site]<=2)return reply({action:'click',ref:'D0-999'});
   if(fault==='correction'&&!c.feedback){
    if(site==='dmp'&&c.moves.length===2)return reply({action:'click',ref:'D2-1'});
    if(site==='sycm'&&!c.moves.length)return {message:{content:'{"action":'}};
    if(site==='bi'&&tables.length)return reply({action:'finish',evidence:[{snapshotId,table:1,row:9999}]});
   }
   if(site==='dmp'&&controls.some(c=>c.label==='市场行情')){
    const item=controls.find(item=>!c.moves.some(move=>move.label===item.label));
    if(item)return reply({action:'click',ref:item.ref});
   }
   if(site==='sycm'&&!tables.length&&controls.some(c=>c.label==='搜索关键词')){
    emptySearch=true;
    await writeFile(new URL('./empty-search',import.meta.url),'blocked');
    return reply({action:'blocked',reason:'生意参谋搜索排行表中搜索词、搜索人气和支付转化率均为空，且未显示花洒类目或统计日期，无法核实任何相关数据行。2026-12-10至2026-12-14五个自然日的搜索需求数据均缺失，无法完成逐日交叉分析或增量入库。达摩盘及边界BI不在本次授权访问范围内。'});
   }
   const row=tables[0]?.[1];
   if(c.research?.ready&&['手持花洒 01','可调花洒 01'].includes(row?.[0])){
    return reply({action:'finish',evidence:[1,2].map(row=>({snapshotId,table:1,row}))});
   }
   if(row?.includes('165')||row?.some(cell=>cell==='近7天'||/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(cell))&&row.some(cell=>cell.startsWith('可调花洒')||cell.startsWith('手持花洒'))){
    return reply({action:'finish',evidence:[{snapshotId,table:1,row:1}]});
   }
   const [menu,board]={dmp:['市场','市场排行'],sycm:['市场洞察','搜索排行'],bi:['竞店监控','竞店上新']}[site];
   const target=controls.find(item=>item.label.startsWith('查看榜单 · '+board))||controls.find(item=>item.label===menu||site==='sycm'&&item.label==='市场');
   if(target)return reply({action:'click',ref:target.ref});
   if(c.page.scroll?.down)return reply({action:'scroll',value:'down'});
   if(controls.length===1&&controls[0].label.startsWith('查看'))return reply({action:'click',ref:controls[0].ref});
   const next=controls.find(item=>['进入后台','货品','新品观察榜','热销新品'].includes(item.label));
   return reply(next?{action:'click',ref:next.ref}:{action:'blocked',reason:'未发现可用入口'});
  }});
 }`);
 await writeFile(root+'/hook.mjs',`export function resolve(name,context,next){
  if(context.parentURL?.endsWith('/src/server.js')){
   if(name==='./platform.js')return {shortCircuit:true,url:new URL('./model.mjs',import.meta.url).href};
   if(name==='./browser/provision.js')return {shortCircuit:true,url:new URL('./provision.mjs',import.meta.url).href};
   if(name==='./browser/agent-browser.js')return {shortCircuit:true,url:new URL('./driver.mjs',import.meta.url).href};
  }
  return next(name,context);
 }`);
 await writeFile(root+'/preload.mjs',`import {register} from 'node:module';register('./hook.mjs',import.meta.url);globalThis.fetch=async()=>{throw Error('External requests disabled');};`);
 const child=spawn(process.execPath,['--import',root+'/preload.mjs','src/server.js',...(process.env.REPORT_CHROME_ONLY&&!['tmall-user','supply-user'].includes(fault)?[]:['--agent-browser']),'--init-muyaju',...(sync?['--sync-five-days']:[])],{
  cwd:source,stdio:['ignore','pipe','inherit'],
  env:{PATH:process.env.PATH,HOME:root,DATA_DIR:root+'/data',PORT:'0',CODESPACES:'true',NODE_ENV:'test',WORKSPACE_ACCESS:'',MODEL_SECRET_GUIDED:'stub'}
 });
 cleanup.push(async()=>{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}});
 for await(const line of createInterface({input:child.stdout})){
  const port=line.match(/port (\d+)/);
  if(port)return 'http://127.0.0.1:'+port[1];
 }
 throw Error('Server did not start');
}

function store(){
 const values=new Map();
 return {
  async get(k){return k===null?structuredClone(Object.fromEntries(values)):{[k]:structuredClone(values.get(k))};},
  async set(fields){for(const [name,value] of Object.entries(fields))values.set(name,structuredClone(value));},
  async remove(k){for(const key of [k].flat())values.delete(key);}
 };
}

// On managed test hosts that don't allow unpacked extensions, bridge only MV3 APIs.
// Worker, review UI, report-reader script, workbench, server and task execution are unchanged.
async function mockAPI(t,ctx,base,origins){
 const manifest=JSON.parse(await readFile(new URL('manifest.json',extension)));
 const permitted=new Set(manifest.host_permissions);
 const tabs=new Map(),docs=new WeakMap();
 let activeTab=0,internal,external,nextTab=0;
 const locate=page=>[...tabs.entries()].find(([,p])=>p===page)?.[0];
 const register=p=>{
  if(locate(p))return;
  tabs.set(++nextTab,p);docs.set(p,randomUUID());
  p.on('framenavigated',frame=>{if(frame===p.mainFrame())docs.set(p,randomUUID());});
  p.on('close',()=>tabs.delete(locate(p)));
 };
 const info=id=>{
  const p=tabs.get(id);
  if(!p)throw Error('closed');
  return {id,url:p.url(),active:id===activeTab,incognito:false,windowId:9,status:'complete'};
 };
 const previous=globalThis.chrome;
 t.after(()=>{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;});
 globalThis.chrome={
  runtime:{id:extId,getURL:file=>origin+'/'+file,getManifest:()=>manifest,
   onMessage:{addListener:fn=>{internal=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},
  tabs:{
   async create({url,active}){
    const p=await ctx.newPage();register(p);
    const id=locate(p);
    if(active)activeTab=id;
    await p.goto(url);return info(id);
   },
   async update(id,opts){
    const p=tabs.get(id);if(opts.active){activeTab=id;await p.bringToFront();}
    if(opts.url)await p.goto(opts.url);return info(id);
   },
   async get(id){return info(id);},
   async remove(id){await tabs.get(id)?.close();},
   async query({url,windowId}){
    const eligible=[...tabs.keys()].map(info).filter(row=>row.windowId===windowId&&row.url.startsWith(url.replace(/\*$/,'')));
    for(const row of eligible)row.openerTabId=locate(await tabs.get(row.id).opener());
    return eligible;
   }
  },
  storage:{session:store(),local:store()},
  permissions:{async contains({origins}){return origins.every(p=>permitted.has(p));}},
  scripting:{executeScript(options){
   // Chrome validates arguments before creating a promise. Serializing them
   // in Playwright first silently converts undefined array elements to null.
   if(options.args?.includes(undefined))throw new TypeError('Invalid Chrome script arguments');
   return this.run(options);
  },async run({target:{tabId,documentIds},files,func,args=[]}){
   const page=tabs.get(tabId);if(!page)throw Error('tab missing');
   const documentId=docs.get(page);
   if(documentIds&&!documentIds.includes(documentId))throw Error('document mismatch');
   const url=new URL(page.url());
   if(!permitted.has(url.protocol+'//'+url.hostname+'/*'))throw Error('host permission');
   if(files){
    assert.deepEqual(files,['report-reader.js']);
    await page.evaluate(await readFile(new URL('report-reader.js',extension),'utf8'));
    return [{documentId,frameId:0}];
   }
   // Run packaged function in the actual controlled document with serialized arguments.
   const result=await page.evaluate('(async()=>('+String(func)+')(...'+JSON.stringify(args)+'))()');
   return [{documentId,result,frameId:0}];
  }}
 };
 await import(new URL('worker.js?test=report-bridge-'+randomUUID(),extension));
 ctx.on('page',register);
 let revokeOnCheck=false,failClick=false;
 await ctx.exposeBinding('bridgeMV3',async({page},cmd)=>{
  const tab=info(locate(page)),sender={url:tab.url,tab,documentId:docs.get(page),frameId:0};
  if(cmd.op==='request-permissions'){
   assert.deepEqual(cmd.origins.toSorted(),origins.toSorted());
   for(const pattern of cmd.origins){
    assert(manifest.optional_host_permissions.includes(declaredHost(pattern)),pattern);
    permitted.add(pattern);
   }
   return true;
  }
  if(revokeOnCheck&&cmd.command?.op==='check'){
   revokeOnCheck=false;
   permitted.delete('https://dmp.taobao.com/*');
  }
  if(failClick&&cmd.command?.op==='interact'){
   failClick=false;
   return {installed:true,code:'report_unavailable',error:'Chrome 插件暂时无法完成操作。'};
  }
  const ext=sender.url.startsWith(origin);
  return new Promise(resolve=>{
   const kept=(ext?internal:external)(cmd,sender,resolve);
   if(!kept)resolve(undefined);
  });
 });
 await ctx.addInitScript(({base,origin,id})=>{
  if(location.origin!==base&&location.origin!==origin)return;
  const sendMessage=(...args)=>{
   if(typeof args[0]==='string'&&args.shift()!==id)return;
   const [cmd,cb]=args;
   const pending=window.bridgeMV3(cmd);
   if(cb){pending.then(cb);return;}
   return pending;
  };
  // Chromium headless shell omits the Chrome object that this isolated bridge models.
  window.chrome??={};
  window.chrome.runtime={id,sendMessage};
  window.chrome.permissions={request:({origins})=>window.bridgeMV3({op:'request-permissions',origins})};
 },{base,origin,id:extId});
 return {revokeOnCheck(){revokeOnCheck=true;},interrupt(){failClick=true;}};
}

// On hosts allowing unpacked MV3 extensions, test in a fresh disposable profile.
// Predeclare only the exact test origins so CI needs no native permission click.
async function realExtension(chromium,root,executablePath,origins){
 const dir=root+'/extension';
 await cp(extension,dir,{dereference:true,recursive:true});
 const file=dir+'/manifest.json',manifest=JSON.parse(await readFile(file));
 for(const p of origins)assert(manifest.optional_host_permissions.includes(declaredHost(p)));
 manifest.optional_host_permissions=manifest.optional_host_permissions.filter(o=>!origins.map(declaredHost).includes(o));
 manifest.host_permissions.push(...origins);
 await writeFile(file,JSON.stringify(manifest));
 return chromium.launchPersistentContext(root+'/profile',{executablePath,headless:true,ignoreDefaultArgs:['--disable-extensions'],
  args:['--disable-extensions-except='+dir,'--load-extension='+dir],viewport:{width:1440,height:1000}});
}

// REPORT_CHROME_E2E=mock or native and BROWSER_TEST_PLAYWRIGHT=/path/to/playwright/index.mjs
// REPORT_CHROME_ONLY=1 omits the server browser. All merchant pages are test fixtures.
async function workbench(t,sites,render,sync=false,fault){
 const origins=fault==='tmall-user'?[...testOrigins([]),'https://list.tmall.com/*','https://detail.tmall.com/*']:testOrigins(sites);
 const mode=process.env.REPORT_CHROME_E2E;
 if(!['mock','native'].includes(mode)||!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set REPORT_CHROME_E2E=mock or native and BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const root=await mkdtemp('/tmp/extension-journey-');
 const cleanup=[()=>rm(root,{force:true,recursive:true})];
 // Close the UI before stopping the server, so pending requests can complete.
 t.after(async()=>{for(const close of cleanup.reverse())await close();});
 const base=await server(cleanup,root,sync,fault);
 const spaces=await (await fetch(base+'/api/workspaces')).json();
 const workspace=spaces.find(row=>row.name==='慕雅居')?.id;assert(workspace);
 const executablePath=process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium';
 const native=mode==='native';
 const browser=native?null:await chromium.launch({executablePath,headless:true});
 if(browser)cleanup.push(()=>browser.close());
 const ctx=browser?await browser.newContext({viewport:{width:1440,height:1000}}):await realExtension(chromium,root,executablePath,origins);
 const shots=process.env.BROWSER_TEST_CAPTURE_DIR;
 const unexpected=[],errors=[],leaks=[];
 cleanup.push(()=>ctx.close());
 ctx.setDefaultTimeout(12000);
 await ctx.route(/^https?:/,async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin===base){
   if(sensitive.test(request.postData()||''))leaks.push(url.pathname);
   return route.continue();
  }
  if(fault==='supply-user'&&url.origin==='https://s.1688.com'&&url.pathname==='/selloffer/offer_search.htm')
   return route.fulfill({contentType:'text/html;charset=utf-8',body:render('1688')});
  if(fault==='tmall-user'&&['https://list.tmall.com','https://detail.tmall.com'].includes(url.origin))
   return route.fulfill({contentType:'text/html;charset=utf-8',body:render(url.hostname.split('.')[0])});
  const match=reportSites.find(({site,endpoint})=>{
   const entry=new URL(endpoint);
   return sites.includes(site)&&entry.origin===url.origin&&(entry.pathname===url.pathname||site==='dmp'&&url.pathname==='/');
  });
  if(match)return route.fulfill({contentType:'text/html;charset=utf-8',body:render(match.site)});
  if(!native&&url.origin===origin&&/^\/(?:report-)?authorize\.(js|html)$/.test(url.pathname)){
   const body=await readFile(new URL(url.pathname.slice(1),extension));
   return route.fulfill({contentType:url.pathname.endsWith('.html')?'text/html;charset=utf-8':'text/javascript',body});
  }
  unexpected.push(url.origin);return route.abort();
 });
 const mock=native?null:await mockAPI(t,ctx,base,origins);
 if(native)assert((ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker')).url().includes(extId));
 const page=await ctx.newPage();
 await page.addInitScript(id=>sessionStorage.setItem('workspaceId',id),workspace);
 page.on('pageerror',err=>errors.push(err.message));
 const url=base+'/#ai-config/skills/browser.investigate';
 await page.goto(url);
 const capture=async(p,name)=>{if(shots)await p.screenshot({path:shots+'/chrome-'+name+'.png'});};
 try{await page.locator('[data-report-extension-connect]').first().waitFor();}
 catch(error){
  t.diagnostic(JSON.stringify({errors,unexpected,text:(await page.locator('body').innerText()).slice(0,350)}));
  await capture(page,'load-failed');
  throw error;
 }
 const openedBy=async button=>{
  const [tab]=await Promise.all([ctx.waitForEvent('page'),button.click()]);
  return tab;
 };
 const api=async(path,body,method=body?'POST':'GET')=>{
  const response=await fetch(base+'/api/'+path,{method,headers:{'x-workspace-id':workspace,'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  assert(response.ok,JSON.stringify(data));
  return data;
 };
 const installModel=async({automatic=false}={})=>{
  const model=await api('models',{name:'测试总控',provider:'api',model:automatic?'gpt-6.3-astra':'test',secretEnv:'MODEL_SECRET_GUIDED',endpoint:'https://model.example.com/v1/chat/completions'});
  await api('models/'+model.id+'/test',{});
  await delay(600);
  if(!automatic)await api('flows/settings',{...(await api('flows')).settings,modelId:model.id},'PUT');
 };
 return {page,ctx,base,workspace,url,openedBy,capture,shots,root,errors,leaks,unexpected,mock,api,installModel};
}

// The panel collapses when the task finishes. Fast responses may arrive
// before Playwright sees the last live step.
async function showStep(page,label){
 const step=page.locator('.tb-steps li').filter({hasText:label}).first();
 await step.waitFor({state:'attached',timeout:22000});
 // The live view can collapse between isVisible() and waitFor() when
 // the goal completes. Wait for a visible step or the collapsed toggle
 // in one observation, and only expand an actually collapsed panel.
 const closed=page.locator('[data-task-browser-toggle][aria-expanded=false]');
 await page.locator('.tb-steps li:visible').filter({hasText:label}).or(closed).first().waitFor();
 if(!await step.isVisible()){
  await closed.click();
  await step.waitFor();
 }
}

test('Tmall manual verification in Chrome hands the original server task back to the same product',async t=>{
 let products=0,searches=0;
 const setup=await workbench(t,[],site=>{
  if(site==='list'){searches++;return '<a href="https://detail.tmall.com/item.htm?id=1234">手持花洒</a>';}
  products++;
  return '<div id="overlay">Please drag the slider to verify · secret-field</div><button onclick="document.querySelector(\'#review\').hidden=false">查看全部评价</button>'+
   '<div hidden id="review" data-review-item><p data-review-content>接头容易渗水</p></div>';
 },false,'tmall-user');
 if(!setup)return;
 const {page,ctx,base,api,installModel,openedBy,capture,errors,leaks,unexpected,root}=setup;
 await installModel({automatic:true});
 const task=await api('goals',{executionMode:'flow',requestId:randomUUID(),text:'去天猫查花洒的买家评价，只做消费者洞察'});
 await page.goto(base+'/#overview/goal/'+task.id);
 const current=async()=>(await api('goals')).find(g=>g.id===task.id);
 const requests=[];
 page.on('response',r=>{if(r.url().endsWith('/actions'))requests.push([r.status(),r.request().postDataJSON().kind]);});
 try{
  await page.locator('[data-browser-start=tmall][data-browser-goal]').first().click();
  const dialog=page.locator('#browser-session-dialog');
  await dialog.locator('[data-browser-host]').filter({hasText:'list.tmall.com'}).waitFor();
  assert(await dialog.locator('[data-browser-finish]').isDisabled());
  assert.equal(await dialog.locator('[data-browser-login]').count(),0);
  await capture(page,'tmall-remote');
  const ask=dialog.locator('[data-tmall-action=switch]');
  const declined=await openedBy(ask);
  await declined.locator('#cancel').click();
  await page.bringToFront();
  await ask.filter({hasText:'用本机 Chrome 继续'}).waitFor();
  assert.equal(products,0);
  assert(await dialog.isVisible());
  const confirm=await openedBy(ask);
  await confirm.locator('#approve').click();
  await page.bringToFront();
  await dialog.waitFor({state:'detached'});
  const manual=page.locator('[data-tmall-action=continue]').first();
  await manual.waitFor({timeout:25000});
  const tab=ctx.pages().find(p=>p.url().startsWith('https://detail.tmall.com/'));
  assert(tab);
  assert(await tab.locator('#review').isHidden());
  const blocked=await current();
  assert.equal(blocked.tmallBrowser,'chrome');
  assert.equal(blocked.version,task.version);
  await capture(page,'tmall-verify');
  // No action is taken while verification is visible. This fixture simulates
  // the site replacing the interstitial after the operator returns.
  await manual.click();
  await delay(2800);
  assert.equal(ctx.pages().filter(p=>p.url().startsWith('https://detail.tmall.com/')).length,1);
  assert.equal((await current()).flow.nodes[0].runId,blocked.flow.nodes[0].runId);
  const original=tab.url();
  await tab.evaluate(()=>history.replaceState(null,'','/verify/intermediate'));
  await page.bringToFront();
  await manual.click();
  await delay(1600);
  assert.equal((await current()).flow.nodes[0].runId,blocked.flow.nodes[0].runId);
  assert.equal(searches,1);
  assert.equal(new URL(tab.url()).pathname,'/verify/intermediate');
  await tab.evaluate(url=>history.replaceState(null,'',url),original);
  await tab.locator('#overlay').evaluate(el=>el.remove());
  await page.bringToFront();
  let result;
  for(let i=0;i<100;i++){
   result=await current();
   if(result.flow.nodes[0].status==='succeeded')break;
   await delay(250);
  }
  assert.equal(result.flow.nodes[0].status,'succeeded');
  assert.equal(result.id,task.id);
  assert.equal(result.version,task.version);
  assert.equal(products,1);
  assert.equal(searches,1,'handback must keep the original candidate, without a second search');
  assert.equal(await tab.locator('#review').isVisible(),true);
  assert(JSON.stringify(result.artifacts).includes('接头容易渗水'));
  assert.doesNotMatch(JSON.stringify(result),/secret-field|Please drag the slider|data:image/);
  assert.deepEqual(requests,[[200,'tmallChrome'],[200,'tmallChrome']]);
  // Subsequent ordinary submissions from that browser opt in to Chrome
  // before the scheduler starts. Revoking the grant removes the preference.
  await page.goto(base+'/#ai-config/connectors');
  const tmallCard=page.locator('[data-browser-card=tmall]');
  await tmallCard.locator('[data-tmall-action=revoke]').waitFor();
  assert.match(await tmallCard.innerText(),/本机 Chrome 已授权/);
  assert.doesNotMatch(await tmallCard.innerText(),/未保存会话/);
  await capture(page,'tmall-card');
  await page.goto(setup.url);
  await page.locator('[data-browser-catalog-item=dmp] [data-seed]').click();
  await page.locator('#goal').fill('去天猫查手持花洒的评价，只做消费者洞察');
  const [created]=await Promise.all([
   page.waitForResponse(r=>r.url().endsWith('/api/goals')&&r.request().method()==='POST'),
   page.locator('#submit-task').click()
  ]);
  const next=await created.json();
  assert.equal(next.tmallBrowser,'chrome');
  assert.notEqual(next.id,task.id);
  await page.locator('[data-tmall-action=continue][data-tmall-goal="'+next.id+'"]').first().waitFor({timeout:25000});
  assert.equal(products,2);
  await page.goto(base+'/#ai-config/connectors');
  await tmallCard.locator('[data-tmall-action=revoke]').click();
  await tmallCard.locator('[data-tmall-action=authorize]').waitFor();
  assert.match(await tmallCard.innerText(),/按需验证/);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith('tmallBrowser:'))),false);
  assert.deepEqual([errors,leaks,unexpected],[[],[],[]]);
  await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
 }catch(error){
  const g=await current();
  t.diagnostic(JSON.stringify({requests,errors,unexpected,products,phase:g.flow.status,steps:g.flow.nodes.map(n=>[n.id,n.status,n.error]),
   text:(await page.locator('body').innerText()).slice(-650)}));
  await capture(page,'tmall-failure');
  throw error;
 }
});

test('Chrome report extension approval, DMP merchant tab and task evidence',async t=>{
 let merchantMode='portal(false)';
 const setup=await workbench(t,['dmp'],()=>merchant(merchantMode));
 if(!setup)return;
 const {page,ctx,base,workspace,url,openedBy,capture,shots,root,errors,leaks,unexpected,mock,api,installModel}=setup;
 await capture(page,'panel');
 const consent=await openedBy(page.locator('[data-report-extension-connect]').first());
 await consent.locator('[data-report-site="dmp"]').waitFor();
 for(const site of ['dmp','sycm','bi'])await consent.locator('[data-report-site="'+site+'"]').setChecked(site==='dmp');
 await capture(consent,'consent');
 await consent.locator('#supervised').uncheck(); // compatibility for fixed-only grants
 await consent.locator('[data-report-approve]').click();
 const connected=page.locator('[data-report-extension-connected]').first();
 await connected.waitFor();
 await capture(page,'connected');
 const dmp=await openedBy(page.locator('[data-report-login=dmp]').first());
 const dialog=page.locator('.report-extension-dialog');
 await dialog.waitFor();
 await capture(page,'handoff');
 await dmp.waitForFunction(()=>window.events?.includes('fresh'));
 await dialog.waitFor({state:'detached'});
 assert.deepEqual(await dmp.evaluate(()=>window.events),['enter','backend','menu','market','hot','fresh']);
 assert.equal(dmp.url(),reportEntries.dmp);
 await page.bringToFront();
 await page.locator('[data-report-checked]').filter({hasText:'已核对热销新品'}).waitFor();
 await capture(page,'verified');
 // Cancel before a late board appears. Neither a pending inspection nor
 // a timer on the hidden tab may click it or submit a confirmation.
 await dmp.setContent('<h1>市场排行</h1><div id="late">等待条件</div>');
 await page.locator('[data-report-login=dmp]').first().click();
 await dialog.locator('[data-tab-intro]').filter({hasText:'正在查看'}).waitFor();
 await delay(300);
 await page.bringToFront();
 await dialog.locator('[data-browser-cancel]').click();
 await dialog.waitFor({state:'detached'});
 await delay(250);
 await dmp.evaluate(()=>{
  globalThis.lateClicks=0;
  const target=document.querySelector('#late');
  target.innerHTML='<ul><li class="selected">搜索热门</li><li>热销新品</li></ul>';
  target.onclick=()=>globalThis.lateClicks++;
 });
 await delay(650);
 assert.equal(await dmp.evaluate(()=>globalThis.lateClicks),0);
 // Ambiguous entry must not click either store or return a receipt. A
 // closed tab can be reopened and checked without restarting the session.
 await dmp.setContent('<h1>达摩盘</h1><button>进入后台</button><button>进入后台</button>');
 await dmp.evaluate(()=>{
  window.storeClicks=0;
  for(const button of document.querySelectorAll('button'))button.onclick=()=>window.storeClicks++;
 });
 await page.locator('[data-report-login=dmp]').first().click();
 const alert=dialog.locator('[role=alert]');
 await alert.filter({hasText:/唯一|固定报表模式无法区分入口/}).waitFor();
 assert.equal(await dmp.evaluate(()=>window.storeClicks),0);
 await dmp.close();
 assert.equal(await dialog.locator('[data-extension-open],[data-extension-finish]').count(),0);
 await capture(page,'closed');
 const report=await openedBy(page.locator('[data-extension-retry]'));
 await report.waitForFunction(()=>window.events?.includes('fresh'));
 await dialog.waitFor({state:'detached'});
 await page.bringToFront();
 await page.reload();
 await connected.waitFor();
 // The report can expire between approval and the first automatic read.
 // Recover on the same step without requiring a server-side browser.
 await report.setContent('<h1>达摩盘</h1>请先登录<input type="password">');
 const row=page.locator('[data-browser-catalog-item=dmp]');
 await row.locator('[data-seed]').click();
 const taskName=await page.locator('#goal').inputValue();
 await page.locator('#submit-task').click();
 const takeover=page.locator('[data-task-browser] [data-browser-start=dmp][data-browser-goal]').first();
 await takeover.waitFor();
 const originalId=await takeover.getAttribute('data-browser-goal');
 await page.locator('[data-task-browser] .tb-info').filter({hasText:'自动继续'}).waitFor();
 await takeover.click();
 await dialog.locator('[data-tab-intro]').filter({hasText:'完成登录或验证'}).waitFor();
 await capture(page,'login');
 // The user has completed login. The plugin must continue in the new
 // merchant tab without a second click on the workbench.
 merchantMode='backend()';
 const popup=ctx.waitForEvent('page');
 await report.setContent(merchant('portal(true)'));
 const opened=await popup;
 await opened.waitForFunction(()=>window.events?.includes('fresh'));
 await dialog.waitFor({state:'detached'});
 assert.deepEqual(await report.evaluate(()=>window.events),['enter']);
 assert.deepEqual(await opened.evaluate(()=>window.events),['backend','menu','market','hot','fresh']);
 await page.bringToFront();
 let task;
 for(let i=0;i<130;i++){
  const tasks=await (await fetch(base+'/api/goals',{headers:{'x-workspace-id':workspace}})).json();
  task=tasks.find(row=>row.text===taskName);
  if(task?.flow?.nodes.some(node=>node.capability==='browser.investigate'&&['succeeded','failed'].includes(node.status)))break;
  await delay(200);
 }
 assert(task,taskName);
 assert.equal(task.id,originalId);
 const step=task.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(step.status,'succeeded',step.error||step.summary);
 assert(task.flow.evidenceChain.items.flatMap(i=>i.sources).some(s=>s.url===reportEntries.dmp&&s.quote.includes('165')));
 assert(!sensitive.test(JSON.stringify(task)));
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 assert.equal(ctx.pages().filter(p=>p.url()===reportEntries.dmp).length,1);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
 await page.locator('[data-evidence-jump]').first().click();
 const finding=page.locator('.evidence-finding').filter({hasText:'165'}).first();
 await finding.waitFor();
 if(await finding.getAttribute('open')===null)await finding.locator('summary').click();
 await page.locator('.evidence-finding blockquote').filter({hasText:'165'}).first().waitFor();
 if(shots)await delay(300);
 await capture(page,'evidence');
 // A new task starts on the portal, with no prior 'open report' or
 // takeover. Restore the space after reload, then use normal task dispatch.
 await opened.close();
 await report.close();
 merchantMode='portal(false)';
 await page.goto(url);
 await connected.waitFor();
 await page.locator('[data-browser-catalog-item=dmp] [data-seed]').click();
 const prompt='用浏览器读取达摩盘热销新品报表';
 await page.locator('#goal').fill(prompt);
 const direct=await openedBy(page.locator('#submit-task'));
 await direct.waitForFunction(()=>window.events?.includes('fresh'));
 let unattended;
 for(let i=0;i<120;i++){
  const goals=await (await fetch(base+'/api/goals',{headers:{'x-workspace-id':workspace}})).json();
  unattended=goals.find(g=>g.text===prompt);
  if(unattended?.flow?.nodes.some(n=>n.capability==='browser.investigate'&&['succeeded','failed','needs_input'].includes(n.status)))break;
  await delay(200);
 }
 assert.deepEqual(await direct.evaluate(()=>window.events),['enter','backend','menu','market','hot','fresh']);
 assert.equal(unattended?.flow?.nodes.find(n=>n.capability==='browser.investigate')?.status,'succeeded');
 const quotes=unattended.flow.evidenceChain.items.flatMap(i=>i.sources).filter(s=>s.url===reportEntries.dmp).map(s=>s.quote);
 assert(quotes.some(s=>s.includes('165')&&s.includes('热销新品')));
 assert(!sensitive.test(JSON.stringify(unattended)));
 // Upgrade only after the original no-model and fixed-grant cases.
 await direct.close();
 await installModel();
 await page.goto(url);
 await connected.waitFor();
 const consent2=await openedBy(page.locator('[data-report-extension-connect]').first());
 await consent2.locator('#supervised').check();
 await consent2.locator('[data-report-approve]').click();
 await page.getByText(/直接发任务，总控会根据页面/).first().waitFor();
 // A signed-in merchant may open the site from the connector before a task.
 // Reauthorization inside that dialog must release the old lease first.
 mock?.revokeOnCheck();
 const login=page.locator('[data-report-login=dmp]').first();
 let portal=await openedBy(login);
 if(mock){
  await alert.filter({hasText:'访问权限'}).waitFor();
  await capture(page,'permission');
  const reapprove=await openedBy(dialog.locator('[data-extension-connect]'));
  await reapprove.locator('#supervised').check();
  await portal.close();
  portal=await openedBy(reapprove.locator('[data-report-approve]'));
 }
 await page.locator('[data-report-checked]').filter({hasText:'已读取网站入口'}).waitFor();
 assert.deepEqual(await portal.evaluate(()=>window.events),[]);
 await portal.close();
 await page.bringToFront();
 // Storefront, two new menus unknown to the fixed DMP navigator, and a
 // delayed refresh. The site itself supplies the tracking parameter.
 merchantMode=`portal(false);
 document.querySelector('#enter').onclick=()=>{
  events.push('enter');
  history.replaceState(null,'','/index_new.html?spm=simulated');
  mount('<button id="a">货品</button><button>品牌分析</button>');
  document.getElementById('a').onclick=()=>{
   events.push('industry');
   mount('<button id="b">新品观察榜</button>');
   document.getElementById('b').onclick=()=>{
    events.push('board');
    showBoard();
   };
  };
 };`;
 await page.locator('[data-browser-catalog-item=dmp] [data-seed]').click();
 const goal='用浏览器读取达摩盘热销新品榜的商品和销量';
 await page.locator('#goal').fill(goal);
 const guided=await openedBy(page.locator('#submit-task'));
 await showStep(page,'热销新品');
 await capture(page,'supervised-steps');
 let run;
 for(let i=0;i<125;i++){
  run=(await api('goals')).find(g=>g.text===goal);
  if(run?.flow?.nodes.some(n=>n.capability==='browser.investigate'&&['succeeded','failed','needs_input'].includes(n.status)))break;
  await delay(200);
 }
 const steps=await guided.evaluate(()=>window.events);
 const status=run?.flow?.nodes.map(n=>[n.capability,n.status,n.error,n.browserProgress]);
 assert.deepEqual(steps,['enter','industry','board','hot','fresh'],JSON.stringify(status));
 assert(run.artifacts.some(row=>row.browserObservation?.supervised&&row.body.includes('165')),JSON.stringify(status));
 assert(!sensitive.test(JSON.stringify(run)));
 assert(run.flow.evidenceChain.items.flatMap(i=>i.sources).some(s=>s.url===reportEntries.dmp&&s.quote.includes('165')));
 const log=run.flow.nodes.find(n=>n.capability==='browser.investigate').browserProgress;
 assert.deepEqual(log.actions.map(a=>a.label),['进入后台','货品','新品观察榜','热销新品']);
 assert.deepEqual(log.actions.map(a=>a.status),Array(4).fill('observed'));
 await page.locator('[data-evidence-jump]').first().click();
 const sourceRow=page.locator('.evidence-finding').filter({hasText:'165'}).first();
 await sourceRow.waitFor();
 if(await sourceRow.getAttribute('open')===null)await sourceRow.locator('summary').click();
 await page.locator('.evidence-finding blockquote').filter({hasText:'165'}).first().waitFor();
 await capture(page,'supervised');
 if(mock){
  // The first attempt to click 货品 fails before Chrome sends it to the
  // document. Inspecting the failure must not replay the action.
  await guided.close();
  await page.goto(url);
  await connected.waitFor();
  merchantMode=`mount('<button id="goods">货品</button>');
   document.getElementById('goods').onclick=()=>{events.push('goods');showBoard();};`;
  mock.interrupt();
  await row.locator('[data-seed]').click();
  const retryGoal='用浏览器读取达摩盘花洒热销新品榜的商品和销量';
  await page.locator('#goal').fill(retryGoal);
  const goods=await openedBy(page.locator('#submit-task'));
  await showStep(page,'未确认结果');
  const getTask=async()=>(await api('goals')).find(g=>g.text===retryGoal);
  const blocked=await getTask();
  const step=blocked.flow.nodes.find(n=>n.capability==='browser.investigate');
  assert.equal(step.browserHandoffIssue,'unavailable');
  assert.equal(step.browserProgress.actions.at(-1).label,'货品');
  assert.equal(step.browserProgress.actions.at(-1).status,'blocked');
  assert(!blocked.artifacts.some(a=>a.browserObservation));
  await capture(page,'interrupted');
  const say=async text=>{
   await page.locator('#chat-input').fill(text);
   await page.locator('#chat-input').press('Enter');
  };
  await say('卡在哪里？');
  await page.locator('.chat-log').getByText(/「货品」的操作结果未确认/).first().waitFor();
  assert.deepEqual(await goods.evaluate(()=>window.events),[]);
  await say('继续');
  await page.locator('[data-evidence-jump]').first().waitFor({timeout:22000});
  const done=await getTask(),updated=done.flow.nodes.find(n=>n.id===step.id);
  assert.equal(done.id,blocked.id);
  assert.notEqual(updated.runId,step.runId);
  assert.equal(updated.status,'succeeded');
  assert.equal(updated.browserHandoffIssue,undefined);
  assert.deepEqual(await goods.evaluate(()=>window.events),['goods','hot','fresh']);
  assert(done.artifacts.some(a=>a.browserObservation?.supervised&&a.body.includes('165')));
  await capture(page,'resumed');
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
});

const dashboards={
 dmp:{goal:'从达摩盘读取花洒市场排行，做市场趋势分析',menu:'市场',board:'市场排行',metric:'销量',value:'217'},
 sycm:{goal:'用浏览器读取生意参谋花洒搜索排行的搜索人数',menu:'市场洞察',board:'搜索排行',metric:'搜索人数',value:'481'},
 bi:{goal:'用浏览器读取边界 BI 花洒竞店上新的商品和价格',menu:'竞店监控',board:'竞店上新',metric:'价格',value:'169'}
};

// Navigation stays on the authorized origin. Neither the client query
// nor the nested SPA query belongs in a citation, model request or log.
const searchPage='/mc/mq/search_rank.htm?spm=test&dateType=recent30&cateId=12345#/search/rank?dateType=recent30';
const searchSource='/mc/mq/search_rank.htm#/search/rank';
// The long run uses the merchant's date/category route with synthetic values.
const dailySource='/mc/free/search_rank';
const dailyPage=dailySource+'?dateRange=2025-06-13%7C2025-06-13&dateType=day&parentCateId=4186&cateId=58903412';
const extraSteps=['查看行业排行','查看品类分析','查看商品类目','查看花洒类目','查看商品排名',
 '查看统计周期','查看分析维度','查看交易指标','查看商品明细','查看市场趋势','查看数据'];
const dailyRows=Array.from({length:74},(_,i)=>[
 i?'可调花洒 '+String(i+1).padStart(2,'0'):'可调花洒','2025-06-13',String(481-i)
]);

function rankingTable(metric,value,daily,days){
 // Two exact duplicates reappear further down the list, independently of
 // the overlaps between successive scrolls. The phone column is private.
 const source=daily?[...dailyRows.slice(0,27),dailyRows[0],...dailyRows.slice(27,66),dailyRows[34],...dailyRows.slice(66)]:
  days?days.map((day,i)=>['可调花洒',day,String(Number(value)+i)]):[['可调花洒','近7天',value]];
 const table='<table style="line-height:24px;border-collapse:collapse"><tr><th>商品名称</th><th>'+(days?'统计日期':'统计周期')+'</th><th>'+metric+'</th><th>手机号</th></tr>'+
  source.map(row=>'<tr><td>'+row.join('</td><td>')+'</td><td>13812345678</td></tr>').join('')+'</table>';
 return daily?'<div id="rank-list" style="height:460px;width:820px;overflow:auto">'+table+'</div>':table;
}

// Two identical calls to action on the dashboard are unrelated to the task.
// Only the nested menu can scroll. Ranking buttons don't exist until it does.
// The test never clicks, hovers or scrolls on a merchant tab.
function dashboard(site,withPortal,variant){
 const {board,metric,value}=dashboards[site];
 if(site==='dmp'&&variant?.market)return variant.market;
 if(variant?.gaps&&site==='dmp')return merchant(`
  history.replaceState(null,'','/index_new.html');
  mount('<h2>市场排行</h2><button>市场行情</button><button>商品分析</button><button>热销榜单</button><button>市场趋势</button>');
  for(const button of document.querySelectorAll('button'))button.onclick=()=>events.push(button.innerText);
 `);
 if(variant?.gaps&&site==='sycm')return merchant(`
  history.replaceState(null,'','/mc/free/search_rank');
  mount('<h2>搜索排行</h2><button>搜索关键词</button><table><tr><th>搜索词</th><th>搜索人气</th><th>支付转化率</th></tr>'+
   '<tr><td>--</td><td>--</td><td>--</td></tr></table>');
 `);
 const parameterized=variant&&!variant.faults&&site==='sycm';
 const menu=parameterized?'市场':dashboards[site].menu;
 const daily=parameterized&&variant==='extended';
 const rank=daily?dailyPage:parameterized?searchPage:'/reports/rank?spm=simulated';
 const content=`
   if(location.hostname==='dmp.taobao.com')history.replaceState(null,'','/index_new.html');
   mount('<nav><button id="menu" aria-haspopup="menu">${menu}</button></nav>'+
    '<section><h2>品牌分析</h2><button>进入榜单</button></section>'+
    '<section><h2>营销分析</h2><button>进入榜单</button></section>');
   for(const button of document.querySelectorAll('section button'))button.onclick=()=>events.push('unrelated');
   if(${!!variant?.study}){
    document.body.insertAdjacentHTML('beforeend',location.hostname==='dmp.taobao.com'?
     '<div id="tourMask" class="mask" style="position:fixed;inset:0"></div><div id="tour" style="position:fixed;left:12%;top:16%;background:white"><div>1 / 5</div>原「消费者」板块已迁入「人群」板块<div><button id="next">下一步</button><span class="exit">关闭引导</span></div></div>':
     '<div role="dialog" style="position:fixed;top:20%;left:40%;background:white"><h3>系统公告</h3>示例更新<button class="exit" aria-label="关闭">×</button></div>');
    const dialog=document.querySelector('[role=dialog],#tour');
    dialog.querySelector('#next')?.addEventListener('click',()=>events.push('unrelated'));
    dialog.querySelector('.exit').addEventListener('click',()=>{
     events.push('notice');dialog.remove();document.querySelector('#tourMask')?.remove();
    });
   }
   const trigger=document.querySelector('#menu');
   trigger.onmouseover=()=>{
    if(!trigger.isConnected)return;
    events.push('${menu}');
    mount('<div class="menu" role="menu" style="height:180px;overflow:auto"><div style="height:500px">按类目查看榜单</div></div>');
    const box=document.querySelector('.menu');
    // The hover succeeded, but Vue replaced the current route before Chrome
    // could confirm the result. Only a fresh observation is permissible.
    if(${Boolean(variant?.faults&&site==='sycm')})history.replaceState(null,'','/mc/free/search_rank');
    if(${Boolean(variant?.faults&&site==='dmp')})box.insertAdjacentHTML('afterbegin','<button>销量明星</button>');
    box.onscroll=()=>{
     if(box.scrollTop<=0)return;
     events.push('scroll');
     mount(['搜索排行','竞店上新','市场排行'].map(label=>'<section><h2>'+label+'</h2><button>查看榜单</button></section>').join(''));
     for(const button of document.querySelectorAll('button'))button.onclick=()=>{
      const label=button.previousElementSibling.textContent;
      events.push(label);
      if(label!=='${board}')return;
      history.replaceState(null,'','${rank}');
      const steps=${JSON.stringify(variant==='extended'?extraSteps:[])};
      function advance(){
       if(steps.length){
        const name=steps.shift();
        mount('<h2>${board}</h2><button>'+name+'</button>');
        document.querySelector('button').onclick=()=>{events.push(name);advance();};
        return;
       }
       mount('<h2>${board}</h2>正在加载');
       setTimeout(()=>{
        mount('<h2>${board}</h2>'+${JSON.stringify(variant?.study&&site==='sycm'?
         rankingTable(metric,value,true).replace('商品名称','搜索词').replaceAll('2025-06-13',completedDays()[0]).replace('可调花洒</td>','可调花洒 01</td>'):
         rankingTable(metric,value,daily,variant?.days))});
        const list=document.querySelector('#rank-list');
        if(list){
         const visibleMetrics=()=>{
          const {top,bottom}=list.getBoundingClientRect();
          return Array.from(list.querySelectorAll('tr')).slice(1).filter(row=>{
           const rect=row.getBoundingClientRect();
           return rect.top<bottom&&rect.bottom>top;
          }).map(row=>row.cells[2].textContent);
         };
         window.rankViews=[visibleMetrics()];
         list.onscroll=()=>{events.push('table-scroll');window.rankViews.push(visibleMetrics());};
        }
        events.push('fresh');
       },450);
      }
      advance();
     };
    };
   };`;
 if(!withPortal||site!=='dmp')return merchant(content);
 return merchant(`
  portal(false);
  document.querySelector('#enter').onclick=()=>{events.push('enter');${content}};
 `);
}

async function checkDailyReport(t,tab,artifact){
 const {tables,batches,citations}=artifact.browserObservation;
 const expected=[['商品名称','统计周期','搜索人数'],...dailyRows];
 assert.deepEqual(tables,[expected]);
 assert.equal(artifact.body,expected.map(row=>row.join('\t')).join('\n'));
 assert.match(artifact.scope,/已到底/);
 const views=await tab.evaluate(()=>window.rankViews);
 assert(batches.length>1);
 assert.equal(new Set(batches.map(b=>b.snapshotId)).size,batches.length);
 assert(batches.every(b=>b.table===1&&b.snapshotId&&b.observedAt));
 // Each snapshot must map back to the actual visible rows in the nested pane.
 assert.deepEqual(batches.map(b=>b.rows.map(i=>expected[i][2])),views);
 assert.equal(new Set(batches.flatMap(b=>b.rows)).size,dailyRows.length);
 assert(citations.length>0);
 for(const c of citations){
  const batch=batches.find(b=>b.snapshotId===c.snapshotId&&b.observedAt===c.observedAt&&b.table===c.sourceTable);
  assert.equal(c.table,1);
  assert.equal(batch.rows[c.sourceRow-1],c.row);
 }
 t.diagnostic('生意参谋 '+batches.length+' 批，去重后保存 '+(tables[0].length-1)+' 行');
}

async function connectedDashboards(t,withPortal=false,variant){
 const sites=Object.keys(dashboards);
 const setup=await workbench(t,sites,site=>{
  const html=dashboard(site,withPortal,variant);
  return variant?.prototype?html.replaceAll('可调花洒','手持花洒'):html;
 },variant?.sync,variant?.faults||(variant?.prototype?'prototype':variant?.study?'sample':''));
 if(!setup)return;
 const {page,openedBy,installModel}=setup;
 // The joint task must use the unchanged workspace execution policy.
 await installModel({automatic:withPortal});
 await page.reload();
 const consent=await openedBy(page.locator('[data-report-extension-connect]').first());
 for(const site of sites)await consent.locator('[data-report-site="'+site+'"]').check();
 await consent.locator('#supervised').check();
 await consent.locator('[data-report-approve]').click();
 await page.locator('[data-report-extension-connected]').first().waitFor();
 return setup;
}

test('three dashboards navigate duplicate entries, scroll a menu, choose a board and cite refreshed rows',async t=>{
 const setup=await connectedDashboards(t);
 if(!setup)return;
 const {page,url,openedBy,capture,root,errors,leaks,unexpected,api}=setup;
 for(const site of Object.keys(dashboards)){
  const {goal,menu,board,metric,value}=dashboards[site];
  await page.goto(url);
  await page.locator('[data-report-extension-connected]').first().waitFor();
  await page.locator('[data-browser-catalog-item='+site+'] [data-seed]').click();
  await page.locator('#goal').fill(goal);
  const tab=await openedBy(page.locator('#submit-task'));
  let run;
  for(let i=0;i<125;i++){
   run=(await api('goals')).find(g=>g.text===goal);
   if(run?.stage==='review'||run?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
   await delay(200);
  }
  const status=JSON.stringify(run?.flow?.nodes.map(n=>[n.capability,n.status,n.error,n.browserProgress]));
  assert.deepEqual(await tab.evaluate(()=>window.events),[menu,'scroll',board,'fresh'],status);
  const node=run.flow.nodes.find(n=>n.capability==='browser.investigate');
  assert.equal(node?.status,'succeeded',status);
  assert.equal(run.stage,'review',status);
  const labels=node.browserProgress.actions.map(a=>a.label);
  assert.deepEqual(labels.slice(0,2),[menu,'向下滚动']);
  assert(labels[2].includes(board),JSON.stringify(labels));
  assert.deepEqual(node.browserProgress.actions.map(a=>a.status),Array(3).fill('observed'));
  const observation=run.artifacts.find(a=>a.browserObservation)?.browserObservation;
  assert(observation?.supervised);
  assert.equal(observation.siteId,'agent-browser-'+site);
  assert.deepEqual(observation.citations,[{table:1,row:1}]);
  assert(observation.tables[0][0].includes(metric));
  const sources=run.flow.evidenceChain.items.flatMap(i=>i.sources);
  const expected=new URL('/reports/rank',reportEntries[site]).href;
  assert(sources.some(s=>s.url===expected&&s.quote.includes('可调花洒')&&s.quote.includes('近7天')&&s.quote.includes(value)),JSON.stringify(sources));
  assert(!sensitive.test(JSON.stringify(run)));
  await showStep(page,board);
  assert.deepEqual(await page.locator('.tb-steps li b').allTextContents(),labels);
  await capture(page,site+'-steps');
  await page.locator('[data-evidence-jump]').first().click();
  const finding=page.locator('.evidence-finding').filter({hasText:value}).first();
  await finding.waitFor();
  if(await finding.getAttribute('open')===null)await finding.locator('summary').click();
  await finding.locator('blockquote').filter({hasText:value}).first().waitFor();
  await capture(page,site+'-rank');
  await tab.close();
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
});

test('SYCM search ranking strips page and fragment parameters without interrupting a signed-in task',async t=>{
 const setup=await connectedDashboards(t,false,'parameters');
 if(!setup)return;
 const {page,openedBy,api,errors,leaks,unexpected,root}=setup;
 const {goal,board,value}=dashboards.sycm;
 await page.locator('[data-browser-catalog-item=sycm] [data-seed]').click();
 await page.locator('#goal').fill(goal);
 const tab=await openedBy(page.locator('#submit-task'));
 let run;
 for(let i=0;i<125;i++){
  run=(await api('goals')).find(g=>g.text===goal);
  if(run?.stage==='review'||run?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
  await delay(200);
 }
 assert.equal(tab.url(),new URL(searchPage,reportEntries.sycm).href);
 assert.equal(run.stage,'review',JSON.stringify(run.flow.nodes.map(n=>[n.status,n.error,n.browserHandoffIssue])));
 assert.deepEqual(await tab.evaluate(()=>window.events),['市场','scroll',board,'fresh']);
 const expected=new URL(searchSource,reportEntries.sycm).href;
 assert(run.flow.evidenceChain.items.flatMap(i=>i.sources).some(s=>s.url===expected&&s.quote.includes(value)));
 assert(!sensitive.test(JSON.stringify(run)));
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
});

const jointGoal='调研最近有哪些值得跟进的花洒新品。结合达摩盘的市场排行、生意参谋的搜索需求、边界BI的竞店上新情况进行交叉分析，给出推荐方向、判断依据、数据来源和需要采购核实的事项。';

for(const scenario of ['default budget','reconnect','reconnect and website check','extended navigation','model correction'])test('one Muyaju task checks three dashboards - '+scenario,async t=>{
 const reconnect=scenario.startsWith('reconnect');
 const extended=scenario==='extended navigation';
 const faults=scenario==='model correction',days=faults?completedDays():undefined;
 const question=faults?'按照慕雅居的选品流程，'+jointGoal.replace('最近','近5天'):extended?jointGoal+'全量读取这些报表。':jointGoal;
 const setup=await connectedDashboards(t,true,extended?'extended':faults?{faults:'correction',days}:undefined);
 if(!setup)return;
 const {page,ctx,url,openedBy,capture,root,errors,leaks,unexpected,api}=setup;
 await page.locator('[data-site-joint]').click();
 await page.locator('#goal').fill(question);
 const dmp=await openedBy(page.locator('#submit-task'));
 await dmp.locator('#enter').waitFor({state:'attached'});
 const getRun=async()=>(await api('goals')).find(g=>g.text===question);
 const first=await getRun();
 // Force a real relay interruption while DMP is still observing its portal.
 // The browser keeps its workspace, device and plugin consent.
 if(reconnect)await page.reload();
 let run,retried=false;
 // The reader waits for late data after a click, even on menu-only screens.
 for(let i=0;i<(extended?1000:300);i++){
  run=await getRun();
  if(run?.stage==='review'||run?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status))){
   if(reconnect&&!retried&&run?.stage!=='review'){
    retried=true;
    assert.match(run.flow.nodes[0].error,/插件连接已断开|连接中断/);
    if(scenario==='reconnect and website check'){
     const taskURL=page.url();
     await page.goto(url.split('#')[0]+'#ai-config/connectors');
     await page.locator('[data-report-extension-connected]').first().waitFor();
     // Allow the in-flight observation in the previous document to finish.
     await delay(1600);
     const card=page.locator('[data-browser-card=dmp]');
     await card.getByRole('button',{name:'检查网站'}).click();
     const checked=card.getByText(/已读取网站入口/);
     const alert=page.locator('.report-extension-dialog [role=alert]:visible');
     await checked.or(alert).first().waitFor();
     await capture(page,'joint-recheck');
     if(await alert.isVisible())assert.fail(await alert.innerText());
     await checked.waitFor();
     await page.goto(taskURL);
    }
    await page.locator('#chat-input').fill('继续');
    await page.locator('#chat-input').press('Enter');
    await delay(2500);
    continue;
   }
   break;
  }
  await delay(250);
 }
 t.diagnostic('本次调用 '+run.flow.calls);
 const status=JSON.stringify({calls:run?.flow?.calls,max:run?.flow?.policy?.maxCalls,nodes:run?.flow?.nodes.map(n=>[n.capability,n.status,n.error,n.browserProgress]),text:run.messages.at(-1).text});
 assert.equal(retried,reconnect,status);
 assert.equal(run.id,first.id);
 assert.equal(run.version,first.version,status);
 assert.equal(run.flow.plan.dispatch.employeeId,selectionOwnerId,status);
 const gather=run.flow.nodes.find(n=>n.capability==='browser.investigate');
 assert.equal(gather.title,'按选品方向分渠道取证',status);
 assert.equal(gather.reportResearch?.mode,extended?'full':'study',status);
 assert.equal(gather.reportResearch.sites.length,3);
 assert(gather.reportResearch.sites.every(s=>s.rows>0&&s.summary&&!['reading','pending'].includes(s.status)),JSON.stringify(gather.reportResearch));
 assert.equal(run.flow.nodes.length,7,status);
 if(!extended&&!faults){
  assert.equal(run.flow.supervision.verdict.state,'enough',JSON.stringify(run.flow.supervision.verdict));
  assert.equal(run.flow.supervision.verdict.evidenceCount,3);
  assert.equal(run.flow.plan.dispatch.proposal?.employeeId,selectionOwnerId);
  await page.locator('.analysis-bar [role=status]').filter({hasText:/复核通过.*3 条引文/}).waitFor();
 }
 assert.equal(gather.assignment.employeeId,selectionOwnerId);
 assert.equal(run.flow.nodes.find(n=>n.capability==='analysis.opportunity')?.assignment.employeeName,'目标总控');
 assert.equal(run.stage,'review',status);
 assert.equal(run.flow.policy.guidedReports,true,status);
 assert.equal(run.flow.policy.watchReportProgress,true,status);
 assert.equal(run.flow.policy.reportActionLimit,undefined,status);
 assert(run.flow.nodes.every(n=>n.status==='succeeded'),status);
 if(extended)assert(run.flow.calls>40,status);
 const observations=run.artifacts.filter(a=>a.browserObservation);
 assert.equal(observations.length,3,status);
 const {trace}=await api('runs/'+gather.runId);
 assert(!sensitive.test(JSON.stringify(trace)));
 if(!faults)assert(!trace.some(e=>e.phase==='report_coverage'),'No daily coverage was commissioned.');
 if(faults){
  assert.deepEqual(trace.filter(e=>e.phase==='browser_recovery').map(e=>e.issue),['control','format','changed','evidence']);
  assert.deepEqual(gather.browserProgress.recoveries.map(r=>[r.issue,r.count]),[['control',1],['format',1],['changed',1],['evidence',1]]);
  assert.equal(gather.browserProgress.actions.filter(m=>m.status==='reobserved').length,1);
  assert.deepEqual(gather.reportGaps,[]);
  assert.deepEqual(trace.filter(e=>e.phase==='report_coverage').map(e=>e.days),[days,days,days]);
  const report=decisionMarkdown(run,{serverVersion:run.flow.supervisorVersion});
  assert.match(report,/浏览器自动核对.*达摩盘.*未执行点击/);
  assert.match(report,/浏览器自动核对.*生意参谋.*页面发生变化/);
  assert.match(report,/浏览器自动核对.*边界 BI.*引用/);
  assert(!sensitive.test(report));
 }
 for(const [site,{menu,board,value}] of Object.entries(dashboards)){
  const tabs=ctx.pages().filter(p=>p.url().startsWith(new URL(reportEntries[site]).origin));
  const visits=(await Promise.all(tabs.map(p=>p.evaluate(()=>window.events)))).flat();
  const clicks=visits.filter(v=>!['fresh','scroll','table-scroll'].includes(v)).length;
  const tableScrolls=visits.filter(v=>v==='table-scroll').length;
  const scrolls=visits.filter(v=>v==='scroll').length+tableScrolls;
  const parameterized=site==='sycm'&&extended;
  if(extended){
   t.diagnostic(site+' 点击 '+clicks+' 次，滚动 '+scrolls+' 次');
   assert(clicks>12,site);
  }
  if(parameterized){
   assert.equal(tabs[0].url(),new URL(dailyPage,reportEntries.sycm).href);
   assert(tableScrolls>1,'必须自动滚动嵌套表格并读取多个视口');
   assert(await tabs[0].locator('#rank-list').evaluate(el=>window.scrollY===0&&el.scrollTop>0&&el.scrollHeight-el.clientHeight-el.scrollTop<=1));
  }else assert.equal(tableScrolls,0,site);
  assert.deepEqual(visits,[...(site==='dmp'?['enter']:[]),parameterized?'市场':menu,'scroll',board,...(extended?extraSteps:[]),'fresh',...Array(tableScrolls).fill('table-scroll')],site);
  const a=observations.find(row=>row.browserObservation.siteId==='agent-browser-'+site);
  assert(a?.browserObservation.supervised&&a.body.includes(value),status);
  const monitor=trace.findLast(e=>e.phase==='browser_observation'&&e.siteName===a.browserObservation.siteName)?.monitor;
  assert.equal(monitor?.clicks,clicks,site);
  assert.equal(monitor.scrolls,scrolls,site);
  assert.equal(monitor.rows,parameterized?dailyRows.length:faults?5:1,site);
  assert(!monitor.stop,site);
  assert.equal(monitor.atEnd,true,site);
  assert.equal(a.browserObservation.sync?.counts?.inserted,monitor.rows,site);
  if(parameterized)await checkDailyReport(t,tabs[0],a);
  else if(faults){
   assert.equal(tabs.length,1);
   assert.deepEqual(a.browserObservation.tables[0].slice(1),days.map((d,i)=>['可调花洒',d,String(Number(value)+i)]));
   assert.deepEqual(a.browserObservation.quotes,[['可调花洒',days[0],value].join('\t')]);
  }else assert(a.browserObservation.quotes.some(q=>q.includes('近7天')&&q.includes('可调花洒')&&q.includes(value)),status);
  assert.equal(a.evidence,new URL(parameterized?dailySource:'/reports/rank',reportEntries[site]).href);
 }
 const report=run.artifacts.find(a=>a.taskId===run.flow.nodes.at(-1).id);
 for(const a of observations)assert(report?.body.includes(a.evidence),status);
 const entry=run.artifacts.find(a=>a.opportunity);
 assert.equal(entry?.opportunity.crossChecks[0].verdict,'insufficient',status);
 assert(run.flow.evidenceChain.items.some(i=>new Set(i.sources.map(s=>s.url)).size===3&&i.status==='unverified'),status);
 assert(!sensitive.test(JSON.stringify(run)));
 await page.getByText('交付物已就绪').first().waitFor();
 await page.locator('[data-evidence-jump]').first().waitFor();
 if(faults){
  await showStep(page,'市场排行');
  await page.getByText(/自动核对 4 次/).waitFor();
  await page.getByText(/已重新观察/).waitFor();
 }
 await capture(page,'joint-'+scenario.replaceAll(' ','-'));
 if(extended){
  const daily=observations.find(a=>a.browserObservation.siteId==='agent-browser-sycm');
  await page.locator('#task-tab-artifacts').click();
  await page.locator('.delivery-row-actions a[href$="/'+encodeURIComponent(daily.id)+'"]').click();
  const body=page.locator('.delivery-body');
  await body.waitFor();
  assert.equal(await body.textContent(),daily.body);
  await capture(page,'joint-daily-rows');
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
});

function completedDays(){
 const beijing=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
 const now=Date.now();
 return Array.from({length:5},(_,i)=>beijing.format(now-(i+1)*86400000));
}

test('five-day sync seed persists three reports, then uses dated evidence with no new merchant tabs',async t=>{
 const days=completedDays();
 const setup=await connectedDashboards(t,true,{days});
 if(!setup)return;
 const {page,ctx,url,api,capture,errors,leaks,unexpected,root}=setup;
 const first=new Map();
 let previous;
 for(const cached of [false,true]){
  if(cached){
   const opened=ctx.pages().filter(tab=>reportSites.some(s=>tab.url().startsWith(new URL(s.endpoint).origin)));
   assert.equal(opened.length,3);
   for(const tab of opened)await tab.close();
   await page.goto(url);
   await page.locator('[data-report-extension-connected]').first().waitFor();
  }
  const seed=page.locator('[data-site-initial]');
  const goal=await seed.getAttribute('data-seed');
  assert.match(goal,/近5天/);
  await seed.click();
  assert.equal(await page.locator('#goal').inputValue(),goal);
  const opened=[];
  const register=tab=>opened.push(tab);
  ctx.on('page',register);
  await page.locator('#submit-task').click();
  let run;
  for(let i=0;i<250;i++){
   run=(await api('goals')).find(g=>g.text===goal&&g.id!==previous);
   if(run?.stage==='review'||run?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
   await delay(250);
  }
  ctx.off('page',register);
  const status=JSON.stringify({cached,events:run?.messages.slice(-4).map(m=>m.text),nodes:run?.flow?.nodes.map(n=>[n.capability,n.status,n.error])});
  assert.equal(run?.stage,'review',status);
  assert.equal(run.flow.plan.dispatch.employeeId,selectionOwnerId,status);
  assert.equal(run.flow.policy.watchReportProgress,true,status);
  assert(run.flow.nodes.every(n=>n.status==='succeeded'),status);
  assert.equal(opened.length,cached?0:3,status);
  const gather=run.flow.nodes.find(n=>n.capability==='browser.investigate');
  const {trace}=await api('runs/'+gather.runId);
  const coverage=trace.filter(e=>e.phase==='report_coverage');
  assert.equal(coverage.length,3,status);
  if(cached)assert(!trace.some(e=>['browser_observation','browser_action','report_sync'].includes(e.phase)));
  for(const [site,{value}] of Object.entries(dashboards)){
   const {id,name}=reportSites.find(s=>s.site===site);
   const receipt=coverage.find(e=>e.siteName===name);
   assert.deepEqual(receipt.days,days);
   assert.deepEqual(receipt.cachedDays,cached?days:[]);
   assert.deepEqual(receipt.missingDays,[]);
   const files=run.artifacts.filter(a=>a.browserObservation?.siteId===id);
   const data=files.flatMap(a=>a.browserObservation.tables.flatMap(t=>t.slice(1)));
   assert.deepEqual(data,days.map((day,i)=>['可调花洒',day,String(Number(value)+i)]),site);
   if(!cached){
    assert.equal(files.length,1,site);
    const o=files[0].browserObservation;
    assert.equal(o.sync.counts.inserted,5,site);
    assert(o.sync.complete,site);
    first.set(site,files[0]);
   }else for(const file of files){
    const original=first.get(site),o=file.browserObservation;
    assert.equal(file.evidence,original.evidence);
    assert.equal(o.snapshotId,original.browserObservation.snapshotId);
    assert.equal(o.observedAt,original.browserObservation.observedAt);
    for(const c of o.citations)assert.deepEqual(o.tables[c.table-1][c.row],original.browserObservation.tables[c.sourceTable-1][c.sourceRow]);
   }
  }
  assert(!sensitive.test(JSON.stringify([run,trace])));
  await page.getByText('交付物已就绪').first().waitFor();
  for(const c of coverage){
   assert(c.summary.includes('近 5 日已核实 5 天'));
   assert(c.summary.includes('复用 '+(cached?5:0)+' 天'));
   const message=page.locator('.chat-log').getByText(c.siteName+' · '+c.summary,{exact:true});
   await message.waitFor();
   await message.scrollIntoViewIfNeeded();
  }
  await page.locator('.tb-status').filter({hasText:cached?'已复用报表库':'逐日数据已核实'}).waitFor();
  const toggle=page.locator('[data-task-browser-toggle]');
  if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  const panel=page.locator('.tb-body');
  await panel.waitFor();
  for(const c of coverage)assert((await panel.innerText()).includes(c.siteName+' · '+c.summary));
  await capture(page,cached?'five-days-cached':'five-days-synced');
  t.diagnostic('近 5 天任务调用 '+run.flow.calls+'，打开商家标签 '+opened.length+' 个');
  previous=run.id;
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
 await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
});

test('startup sync waits for the MuyaJu Chrome grant and submits the five-day task once without manual input',async t=>{
 const now=Date.now();
 const days=Array.from({length:5},(_,i)=>new Date(now+8*3600000-(i+1)*86400000).toISOString().slice(0,10));
 const setup=await connectedDashboards(t,true,{days,sync:true});
 if(!setup)return;
 const {page,api,errors,leaks,unexpected}=setup;
 let goal;
 for(let i=0;i<225;i++){
  [goal]=await api('goals');
  if(goal?.stage==='review'||goal?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
  await delay(250);
 }
 assert.equal(goal?.stage,'review',JSON.stringify(goal?.flow?.nodes.map(n=>[n.status,n.error])));
 assert.equal(goal.text,await page.locator('[data-site-initial]').getAttribute('data-seed'));
 const coverage=goal.flow.nodes.find(n=>n.capability==='browser.investigate').reportCoverage;
 assert.equal(coverage.summaries.length,3);
 assert(coverage.summaries.every(s=>s.includes('近 5 日已核实 5 天')&&days.every(d=>s.includes(d))));
 await page.reload();
 await page.locator('[data-report-extension-connected]').first().waitFor();
 assert.equal((await api('goals')).length,1);
 for(const list of [errors,leaks,unexpected])assert.deepEqual(list,[]);
});

test('five-day gaps on DMP and SYCM still allow collection of authorized BI rows',async t=>{
 const days=completedDays();
 const setup=await connectedDashboards(t,true,{days,gaps:true});
 if(!setup)return;
 const {page,ctx,api,capture,errors,leaks,unexpected,root}=setup;
 await page.locator('[data-site-initial]').click();
 const goal=await page.locator('#goal').inputValue();
 await page.locator('#submit-task').click();
 let run,gather;
 for(let i=0;i<300;i++){
  run=(await api('goals')).find(g=>g.text===goal);
  gather=run?.flow?.nodes.find(n=>n.capability==='browser.investigate');
  if(run?.stage==='review'||run?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
  await delay(250);
 }
 const status=JSON.stringify({nodes:run?.flow?.nodes.map(n=>[n.capability,n.status,n.error]),gaps:gather?.reportGaps});
 const tab=site=>ctx.pages().find(p=>p.url().startsWith(new URL(reportEntries[site]).origin));
 assert.deepEqual(await tab('dmp').evaluate(()=>window.events),['市场行情','商品分析','热销榜单','市场趋势'],status);
 assert.equal(await readFile(root+'/empty-search','utf8'),'blocked');
 assert(tab('bi'),status);
 assert.deepEqual(await tab('bi').evaluate(()=>window.events),['竞店监控','scroll','竞店上新','fresh']);
 assert.equal(gather.status,'succeeded',status);
 const gaps=gather.reportGaps.join(' ');
 assert.match(gaps,/达摩盘/);
 assert.match(gaps,/生意参谋/);
 const observations=run.artifacts.filter(a=>a.browserObservation);
 assert.equal(observations.length,1,status);
 const [{browserObservation:bi,evidence}]=observations;
 assert.equal(bi.siteId,'agent-browser-bi');
 assert.equal(evidence,new URL('/reports/rank',reportEntries.bi).href);
 assert.equal(bi.sync.complete,true);
 assert.equal(bi.sync.counts.inserted,5);
 assert.deepEqual(bi.tables[0].slice(1),days.map((day,i)=>['可调花洒',day,String(169+i)]));
 const {trace}=await api('runs/'+gather.runId);
 assert(!sensitive.test(JSON.stringify([run,trace])));
 assert.doesNotMatch(JSON.stringify([run,trace]),/不在本次授权访问范围内|五个自然日的搜索需求数据均缺失/);
 assert.equal(run.stage,'review',status);
 assert(run.flow.nodes.every(n=>n.status==='succeeded'),status);
 assert.deepEqual(run.artifacts.find(a=>a.opportunity)?.opportunity.crossChecks,[]);
 const review=run.flow.supervision.verdict;
 assert.equal(review.state,'partial',JSON.stringify(review));
 assert.match(review.issues.join(' '),/达摩盘/);
 assert.match(review.issues.join(' '),/生意参谋/);
 await page.getByText('阶段报告已生成，仍需核实依据').first().waitFor();
 assert.equal(await page.getByText('交付物已就绪').count(),0);
 const warning=page.locator('.chat-log').getByText(/不能视为跨站验证完成/).first();
 await warning.waitFor();
 await warning.evaluate(el=>el.scrollIntoView({block:'center'}));
 assert.match(await warning.innerText(),/达摩盘.*生意参谋/s);
 t.diagnostic(status);
 await capture(page,'five-days-gaps');
 assert.deepEqual(errors,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(unexpected,[]);
});

for(const partial of [false,true])test(partial?'empty market attempt resumes its verified DMP menus on a newly opened tab':
 'three rejected decisions leave a retryable task and never require a second selection plan',async t=>{
 const setup=await connectedDashboards(t,true,{faults:partial?'menu-gaps':'all-gaps',days:completedDays()});
 if(!setup)return;
 const {api,page,openedBy,capture,errors,leaks,unexpected}=setup;
 await page.locator('[data-site-joint]').click();
 await page.locator('#goal').fill(jointGoal);
 const tab=await openedBy(page.locator('#submit-task'));
 async function settle(previous){
  for(let i=0;i<300;i++){
   const g=(await api('goals')).find(g=>g.text===jointGoal);
   if(g?.flow.nodes[0]?.runId&&g.flow.nodes[0].runId!==previous&&(g.flow.status==='blocked'||g.stage==='review'))return g;
   await delay(300);
  }
  assert.fail('未看到当前报表取数结果');
 }
 const before=await settle(),step=before.flow.nodes[0];
 assert.equal(before.artifacts.length,0);
 assert.equal(step.status,'needs_input');
 assert.equal(step.reportRetryable,true);
 assert.equal(step.reportGaps.length,3);
 assert.deepEqual(step.browserProgress.actions.map(a=>a.label),partial?['进入后台','市场']:[]);
 if(partial){
  assert.equal(new URL(tab.url()).hostname,'dmp.taobao.com');
  await tab.close();
 }
 const button=page.getByRole('button',{name:'重新取数并继续',exact:true});
 await button.waitFor({state:'attached'});
 if(!await button.isVisible())await page.locator('[data-task-browser-toggle][aria-expanded=false]').click();
 await capture(page,partial?'resume-before':'empty-before');
 await button.click();
 const after=await settle(step.runId);
 assert.equal(after.id,before.id);
 assert.equal(after.version,before.version);
 assert.equal(after.flow.nodes[0].id,step.id);
 assert.equal(after.flow.nodes.length,7);
 assert(after.flow.nodes.every(n=>n.status==='succeeded'));
 assert.equal(after.artifacts.filter(a=>a.browserObservation).length,3);
 assert.deepEqual(after.flow.nodes[0].reportGaps,[]);
 assert.equal(after.flow.nodes[0].reportRetryable,undefined);
 if(partial){
  const {trace}=await api('runs/'+after.flow.nodes[0].runId);
  const replay=trace.filter(s=>s.phase==='browser_action'&&s.reused);
  assert.deepEqual(replay.map(s=>s.label),['进入后台','市场']);
  assert(replay.every(s=>s.siteName==='达摩盘'));
 }
 assert.equal(after.stage,'review');
 await page.getByText('交付物已就绪').first().waitFor();
 await capture(page,partial?'resume-after':'empty-after');
 assert.deepEqual(unexpected,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(errors,[]);
});

test('DMP default sink shop and rolling period are corrected through the Chrome link before the three-site daily read',async t=>{
 const days=completedDays();
 const market=(await readFile(new URL('./fixtures/dmp-market.html',import.meta.url),'utf8'))
  .replace('<script>','<script>history.replaceState(null,"","/index_new.html#!/compete/market-rank");window.testDays='+JSON.stringify(days)+';')
  .replace('花洒测试样本','可调花洒');
 const setup=await connectedDashboards(t,true,{market,days});
 if(!setup)return;
 const {page,ctx,api,capture,errors,leaks,unexpected}=setup;
 const seed=page.locator('[data-site-initial]');
 const goal=await seed.getAttribute('data-seed');
 await seed.click();
 await page.locator('#submit-task').click();
 let run;
 for(let i=0;i<420;i++){
  run=(await api('goals')).find(g=>g.text===goal);
  if(run?.stage==='review'||run?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
  await delay(300);
 }
 const gather=run?.flow?.nodes.find(n=>n.capability==='browser.investigate');
 const status=JSON.stringify({messages:run?.messages.slice(-4).map(m=>m.text),actions:gather?.browserProgress?.actions});
 assert.equal(run?.stage,'review',status);
 assert.deepEqual(gather.reportGaps,[],status);
 const {trace}=await api('runs/'+gather.runId);
 const actions=trace.filter(e=>e.phase==='browser_action'&&e.siteName==='达摩盘').map(e=>e.label);
 assert.deepEqual(actions.slice(0,6),['分析类目','类目 · 卫浴','类目 · 花洒','榜单主体 · 宝贝','分析周期','分析周期 · 单日']);
 assert.deepEqual(actions.filter(l=>days.includes(l)),days.filter(d=>d!==days[2]));
 assert.equal(trace.filter(e=>e.phase==='report_coverage'&&e.days.length===5).length,3);
 const rows=run.artifacts.filter(a=>a.browserObservation?.siteId==='agent-browser-dmp');
 assert.equal(rows.length,5);
 for(const {browserObservation:o} of rows){
  assert.equal(o.tables[0][1][1],'可调花洒');
  assert.equal(o.quotes[0],o.tables[0][1].join('\t'));
  assert(o.sync.complete);
 }
 assert.doesNotMatch(JSON.stringify(run.artifacts),/测试门店|水槽样本|2500~5000/);
 const dmp=ctx.pages().find(tab=>tab.url().startsWith('https://dmp.taobao.com/'));
 assert.equal(await dmp.evaluate(()=>writes),0);
 const review=run.flow.supervision.verdict;
 assert.equal(review.state,'enough',JSON.stringify(review));
 await page.getByText('交付物已就绪').first().waitFor();
 await capture(page,'dmp-five-days');
 assert.deepEqual(unexpected,[]);
 assert.deepEqual(leaks,[]);
 assert.deepEqual(errors,[]);
});

test('a selection study dismisses notices on three sites, cites a sample and continues to analysis without claiming a full table',async t=>{
 const setup=await connectedDashboards(t,true,{study:true});
 if(!setup)return;
 const {page,ctx,api,errors,unexpected,leaks}=setup;
 await page.locator('[data-site-joint]').click();
 await page.locator('#goal').fill(jointGoal);
 await page.locator('#submit-task').click();
 let g;
 for(let i=0;i<360;i++){
  g=(await api('goals')).find(item=>item.text===jointGoal);
  if(g?.stage==='review'||g?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
  await delay(250);
 }
 const node=g.flow.nodes.find(n=>n.capability==='browser.investigate');
 const state=JSON.stringify([node?.reportResearch,g.messages.at(-1)?.text]);
 assert.equal(g.stage,'review',state);
 assert.equal(node.status,'succeeded',state);
 for(const site of Object.keys(dashboards)){
  const visits=(await Promise.all(ctx.pages().filter(p=>p.url().startsWith(new URL(reportEntries[site]).origin)).map(p=>p.evaluate(()=>window.events)))).flat();
  assert.equal(visits.filter(item=>item==='notice').length,1,site+' '+visits);
  assert(!visits.includes('table-scroll')&&!visits.includes('unrelated'));
 }
 const sample=node.reportResearch.sites.find(s=>s.name==='生意参谋');
 assert.equal(sample.status,'sample',state);
 assert(sample.subjects>=2&&sample.rows<dailyRows.length,state);
 assert.match(sample.summary,/已核对初筛所需的对照行/);
 const observation=g.artifacts.find(a=>a.browserObservation?.siteId==='agent-browser-sycm').browserObservation;
 assert.equal(observation.sync.complete,false);
 assert.equal(observation.citations.length,2);
 assert.match(node.reportGaps.join(''),/未核实整表/);
 assert.deepEqual([...errors,...unexpected,...leaks],[]);
});

test('goal-directed Chrome research checks the price, reviews original rows and skips unnecessary dashboards',async t=>{
 const setup=await connectedDashboards(t,true,{study:true});
 if(!setup)return;
 const {page,ctx,api,capture,errors,unexpected,leaks}=setup;
 const goal='按慕雅居选品流程做一次可调花洒标价抽查，给出一个有来源的样本。';
 await page.locator('[data-site-joint]').click();
 await page.locator('#goal').fill(goal);
 await page.locator('#submit-task').click();
 let g;
 for(let i=0;i<240;i++){
  g=(await api('goals')).find(item=>item.text===goal);
  if(g?.stage==='review'||g?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
  await delay(250);
 }
 const browser=g.flow.nodes.find(n=>n.capability==='browser.investigate');
 const debug=JSON.stringify([browser?.reportResearch,g.messages.at(-1)?.text]);
 assert.equal(g.stage,'review',debug);
 assert.equal(browser.status,'succeeded',debug);
 assert.deepEqual(browser.reportResearch.sites.map(s=>s.status),['done','skipped'],debug);
 assert.match(browser.reportResearch.sites[0].review,/定位原始标价/);
 assert.equal(g.flow.supervision.verdict.state,'enough',JSON.stringify(g.flow.supervision.verdict));
 assert.deepEqual(g.flow.plan.dispatch.skills.map(x=>x.id),['analysis.product_styles']);
 const {trace}=await api('runs/'+browser.runId);
 assert.deepEqual(trace.filter(e=>e.phase==='browser_site_selected').map(e=>e.siteId),['agent-browser-bi']);
 assert(!ctx.pages().some(p=>/https:\/\/(?:dmp|sycm)\.taobao\.com/.test(p.url())));
 assert(g.artifacts.some(a=>a.browserObservation?.quotes?.some(q=>q.includes('169'))));
 assert(g.artifacts.some(a=>a.opportunity?.qualitative&&a.opportunity.directions?.[0]?.alternative));
 await page.getByText('定性选品报告已生成').first().waitFor();
 await capture(page,'price-research');
 assert.deepEqual([...errors,...unexpected,...leaks],[]);
});

test('1688 blocked server redirect, reload, consent and original task continuation in native Chrome',async t=>{
 const cards=Array.from({length:12},(_,i)=>'<div><a href="https://detail.1688.com/offer/'+(10400+i)+'.html"><h2>保温杯'+i+'</h2><span>￥'+(12+i)+' 元/件 2件起批</span></a></div>').join('');
 const setup=await workbench(t,[],()=>'<div id="overlay">Please drag the slider to verify secret-field</div><div id="offers" hidden>'+cards+'</div>',false,'supply-user');
 if(!setup)return;
 const {page,ctx,base,api,openedBy,capture,errors,leaks,unexpected,root}=setup;
 const task=await api('goals',{executionMode:'flow',requestId:randomUUID(),text:'在1688找保温杯，只查报价'});
 await page.goto(base+'/#overview/goal/'+task.id);
 const current=async()=>(await api('goals')).find(g=>g.id===task.id);
 const requests=[];
 page.on('response',r=>{if(r.url().endsWith('/actions'))requests.push([r.status(),r.request().postDataJSON().kind]);});
 try{
  await page.locator('[data-browser-start="1688"][data-browser-goal]').first().click();
  const dialog=page.locator('#browser-session-dialog');
  await dialog.locator('[data-browser-progress]').filter({hasText:'未授权'}).waitFor();
  assert.equal(await dialog.locator('[data-browser-login],[data-browser-reload]').count(),0);
  assert.doesNotMatch(await dialog.innerText(),/前往登录页|独立登录|返回网站/);
  assert(await dialog.locator('[data-browser-finish]').isDisabled());
  const ask=dialog.locator('[data-supply-action=switch]');
  assert(await ask.isEnabled());
  assert(await dialog.locator('[data-browser-finish]').isHidden());
  await capture(page,'supply-unavailable');
  const declined=await openedBy(ask);
  await declined.locator('#cancel').click();
  await page.bringToFront();
  await ask.filter({hasText:'用本机 Chrome 继续'}).waitFor();
  assert.notEqual((await current()).supplyBrowser,'chrome');
  assert(await dialog.isVisible());
  await dialog.locator('[data-browser-landing]').filter({hasText:'重新打开 1688'}).click();
  await dialog.locator('[data-browser-host]').filter({hasText:'s.1688.com'}).waitFor();
  const confirm=await openedBy(ask);
  await confirm.locator('#approve').click();
  await page.bringToFront();
  await dialog.waitFor({state:'detached'});
  await page.locator('.tb-status').filter({hasText:'1688 · 本机 Chrome'}).waitFor();
  let search;
  for(let i=0;i<30&&!search;i++){
   search=ctx.pages().find(p=>p.url().startsWith('https://s.1688.com/'));
   if(!search)await delay(150);
  }
  assert(search);
  assert.equal(new URL(search.url()).searchParams.get('keywords'),'保温杯');
  const pending=await current();
  assert.equal(pending.supplyBrowser,'chrome');
  assert.equal(pending.version,task.version);
  assert.equal(pending.flow.nodes.find(n=>n.capability==='sourcing.1688').status,'needs_input');
  await page.bringToFront();
  const original=page.locator('[data-supply-option=retry] button').filter({hasText:'查看原搜索页'}).first();
  await original.waitFor();
  await page.getByText(/1688 要求验证/).first().waitFor();
  await capture(page,'supply-visible');
  // A redirect may strip the local fragment while retaining the same search.
  await search.evaluate(()=>history.replaceState(null,'',location.pathname+location.search));
  await original.click();
  await delay(400);
  assert.equal(ctx.pages().filter(p=>p.url().startsWith('https://s.1688.com/')).length,1);
  await search.locator('#overlay').evaluate(el=>{el.remove();document.querySelector('#offers').hidden=false;});
  await page.bringToFront();
  let result;
  for(let i=0;i<75;i++){
   result=await current();
   if(result.stage==='review')break;
   await delay(300);
  }
  const node=result.flow.nodes.find(n=>n.capability==='sourcing.1688');
  assert.equal(result.stage,'review',node.error);
  assert.equal(node.offers.length,12);
  assert.equal(result.version,task.version);
  assert.doesNotMatch(JSON.stringify(result),/secret-field|data:image|#pick-/);
  assert.deepEqual(requests,[[200,'supplyChrome'],[200,'browserOffers']]);
  assert.equal(ctx.pages().filter(p=>p.url().startsWith('https://s.1688.com/')).length,1);
  await page.goto(base+'/#ai-config/connectors');
  const card=page.locator('[data-browser-card="1688"]');
  await card.locator('[data-supply-action=authorize]').click();
  await card.locator('[data-supply-action=revoke]').waitFor();
  assert.match(await card.innerText(),/新任务用本机 Chrome/);
  assert.match(await card.innerText(),/本机 Chrome 已授权/);
  assert.doesNotMatch(await card.innerText(),/未保存会话/);
  await capture(page,'supply-card');
  // This workspace now prefers Chrome. A new quote task must not restart
  // the failed remote browser or attach itself to the first search.
  await page.goto(base+'/#overview/new');
  const more='在1688找玻璃杯，只查报价';
  await page.locator('#goal').fill(more);
  await page.locator('#submit-task').click();
  await page.locator('.tb-status').filter({hasText:'1688 · 本机 Chrome'}).waitFor();
  const another=(await api('goals')).find(g=>g.text===more);
  assert.equal(another.supplyBrowser,'chrome');
  await page.getByText(/1688 要求验证/).first().waitFor();
  assert(ctx.pages().some(p=>new URL(p.url()).searchParams.get('keywords')==='玻璃杯'));
  assert.equal((await current()).stage,'review');
  await page.goto(base+'/#ai-config/connectors');
  await card.locator('[data-supply-action=revoke]').click();
  await card.locator('[data-supply-action=authorize]').waitFor();
  assert.deepEqual([...errors,...leaks,...unexpected],[]);
  await assert.rejects(readFile(root+'/unexpected'),{code:'ENOENT'});
 }catch(error){
  await capture(page,'supply-error');
  t.diagnostic(JSON.stringify({errors,leaks,unexpected,requests,urls:ctx.pages().map(p=>p.url().split('?')[0]),
   ui:(await page.locator('body').innerText()).slice(-400)}));
  throw error;
 }
});


test('a prototype decision entered as a normal task commissions the owner to choose reports and submit reviewable advice',async t=>{
 const setup=await connectedDashboards(t,true,{study:true,prototype:true});
 if(!setup)return;
 const {page,base,ctx,api,capture,errors,unexpected,leaks}=setup;
 const goal='99–199 元手持花洒，样品间只剩一个位置了，该留给谁？';
 await page.goto(base+'/#overview/new');
 await page.locator('#goal').fill(goal);
 await page.locator('#submit-task').click();
 let g;
 try{
  for(let i=0;i<300;i++){
   g=(await api('goals')).find(item=>item.text===goal);
   if(g?.stage==='review'||g?.flow?.nodes.some(n=>['failed','needs_input'].includes(n.status)))break;
   await delay(250);
  }
  const d=g?.flow?.plan?.dispatch;
  assert.equal(d?.employeeName,'慕雅居选品负责人');
  assert.equal(d?.proposal?.employeeName,d.employeeName);
  assert.equal(d.commission.mode,'lead');
  assert.equal(g.flow.supervision.verdict.adviceReview?.decision,'support');
  assert(g.messages.some(m=>m.author===d.employeeName&&m.text.includes('主办建议')&&m.artifactIds.length));
  assert(g.messages.some(m=>m.text.includes('支持主办建议')));
  assert.equal(d?.considered?.responded,true);
  assert.deepEqual(d.reportSites.map(s=>s.name),['达摩盘','生意参谋']);
  const browser=g.flow.nodes.find(n=>n.capability==='browser.investigate');
  assert.equal(browser?.status,'succeeded');
  assert.equal(g.stage,'review');
  assert(g.artifacts.some(a=>a.opportunity?.qualitative&&a.opportunity.directions?.[0]?.goWhen));
  assert(!g.flow.nodes.some(n=>n.capability==='sourcing.1688'));
  assert(!ctx.pages().some(p=>/ecbis\.cn|tmall\.com|1688\.com/.test(p.url())));
  await page.locator('.chat-log').getByText(/可选技能/).first().waitFor();
  await page.locator('.chat-log').getByText(/慕雅居选品负责人 提议/).first().waitFor();
  await capture(page,'sample-task');
  assert(browser.reportSavedRows?.['生意参谋']>0);
  const stage=g.artifacts.find(a=>a.reportStage&&a.status!=='superseded');
  assert(stage?.partial&&!stage.requiredForAcceptance&&!browser.artifactIds.includes(stage.id));
  await page.locator('.chat-log .selection-final [data-read-selection][data-report-kind="decision"]').waitFor();
  assert.equal(await page.getByRole('button',{name:'查看阶段报告'}).count(),0);
  await page.getByRole('tab',{name:'执行步骤'}).click();
  await page.getByRole('button',{name:'查看阶段报告'}).click();
  await page.locator('#artifact-dialog[open]').waitFor();
  assert.equal(await page.locator('#artifact-title').textContent(),'阶段选品报告');
  assert.match(await page.locator('#artifact-body').innerText(),/原表 .*数据行/);
  await capture(page,'stage-report');
  assert.deepEqual([...errors,...unexpected,...leaks],[]);
 }catch(e){
  await capture(page,'sample-error');
  t.diagnostic(JSON.stringify({errors,unexpected,leaks,steps:g?.flow.nodes.map(n=>[n.capability,n.status,n.error]),
   discussion:g?.messages?.map(m=>m.text.slice(0,100))}));
  throw e;
 }
});
