import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportSites} from '../src/browser/report-sites.js';
import {createReportSync} from '../src/workforce/report-sync.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

const dmp=reportSites.find(site=>site.site==='dmp');
const header=['宝贝名称','上架天数','成交件数','榜单'];
const category='花洒',book='家装主材/卫浴/花洒';
const item='榜单主体 · 宝贝',hot='热销新品';
function target({goal='判断近期打样方向',question='核对上新与成交的关系',subject='product',study=true,guide=true,scope=category}={}){
 const mission={subject,question,signals:['上架天数','成交件数']};
 return createReportSync(null,dmp,goal,scope,[],null,study,mission,guide).market;
}
function frame(labels,{board='销量明星',subject='宝贝',path=book,name='手持花洒'}={}){
 const table=subject==='店铺'?[['店铺名称','成交件数'],['卫浴专营店','100~250']]:
  [header,[name,'157','250~500',board]];
 return {url:dmp.endpoint,title:'达摩盘 · 市场榜单 · '+board,market:{subject,category:path,period:'近7天'},
  controls:labels.map((label,i)=>({label,ref:String(i),actions:['click']})),
  tables:[table],text:table.flat().join('\n'),scroll:{report:true,down:true,contentHash:'b'.repeat(64)}};
}
test('selection chooses the live DMP product ranking before retaining a sample',()=>{
 const market=target();
 const landing=frame(['货品','市场榜单NEW','产品手册']);
 delete landing.market;
 landing.title='达摩盘 · 运营首页';
 landing.tables=[[['商品','销量'],['首页热榜','5']]];
 const wrong='家装主材/厨房/水槽套餐';
 for(const [page,label] of [
  [landing,'市场榜单NEW'],
  [frame(['分析类目',item,hot],{path:wrong,subject:'店铺'}),'分析类目'],
  [frame(['类目 · 卫浴','类目 · 厨房'],{path:wrong}),'类目 · 卫浴'],
  [frame(['类目 · 花洒'],{path:wrong}),'类目 · 花洒'],
  [frame(['营销明星',item,hot],{subject:'店铺'}),item],
  [frame(['搜索热门','营销明星',hot]),hot]
 ]){
  assert.deepEqual(market.inspect(page),{action:'click',label,ref:page.controls.find(c=>c.label===label).ref});
  assert.deepEqual(page.tables,[]);
  assert.equal(page.text,'');
  assert.equal(page.scroll.contentHash,undefined);
 }
 const result=frame(['销量明星','搜索热门'],{board:hot});
 assert.equal(market.inspect(result),undefined);
 assert.equal(market.gap(),'');
 assert.deepEqual(result.tables,[[header,['手持花洒','157','250~500',hot]]]);
 assert.equal(result.market.period,'近7天');
 // A supplementary board chosen by the supervisor keeps its own name.
 const supplement=frame([hot],{board:'搜索热门'});
 assert.equal(market.inspect(supplement),undefined);
 assert.equal(supplement.tables[0][1].at(-1),'搜索热门');
});

test('DMP targeting preserves explicit boards, shops, normal synchronization and other employees',()=>{
 assert.equal(target({question:'热销新品为主，销量明星和搜索热门补充'}).inspect(frame([hot,'搜索热门'])).label,hot);
 assert.equal(target({goal:'只看达摩盘搜索热门',question:hot}).inspect(frame([hot,'搜索热门'])).label,'搜索热门');
 assert.equal(target({question:'销量明星是否已饱和'}).inspect(frame([hot,'销量明星'],{board:'搜索热门'})).label,'销量明星');
 for(const settings of [{guide:false},{study:false},{subject:'shop'},{subject:'keyword'}]){
  const page=frame([hot,item],{subject:settings.subject==='shop'?'店铺':'宝贝'});
  assert.equal(target(settings).inspect(page),undefined);
  assert.equal(page.tables.length,1);
 }
 const noHot=frame(['营销明星']);
 assert.equal(target().inspect(noHot),undefined);
 assert.equal(noHot.tables[0][1].at(-1),'销量明星');
});

test('DMP ambiguous, stale and duplicate options cannot trigger repeated clicks or leak a different board',()=>{
 const market=target();
 assert.equal(market.inspect(frame([hot])).label,hot);
 for(const choices of [[hot,'市场'],[]]){
  const stale=frame(choices);
  assert.equal(market.inspect(stale).action,'gap');
  assert.equal(stale.tables.length,0);
 }
 const duplicate=frame([hot,hot]);
 assert.equal(target().inspect(duplicate).action,'gap');
 assert.equal(duplicate.tables.length,0);
 const parent=target({scope:'手持花洒'}),sample=frame([hot]);
 assert.equal(parent.inspect(sample).label,hot);
 assert.equal(sample.marketSample,undefined);
 assert.equal(sample.tables.length,0);
 const verified=frame(['销量明星'],{board:hot});
 assert.equal(parent.inspect(verified),undefined);
 assert.equal(verified.marketSample.category,book);
});

test('if a category control mounts late, a product tab can reveal it without exposing unscoped rows',()=>{
 const market=target();
 const menu=frame([item,hot]);
 delete menu.market;
 assert.equal(market.inspect(menu).label,item);
 assert.equal(menu.tables.length,0);
 const picker=frame(['分析类目',hot],{path:'厨房/水槽套餐'});
 assert.equal(market.inspect(picker).label,'分析类目');
 assert.equal(picker.tables.length,0);
});

test('a monitored selection only sends the requested product board to the citation model',async()=>{
 const pages=[frame([item,hot],{subject:'店铺'}),frame([hot]),frame(['销量明星'],{board:hot})];
 const clicked=[],decisions=[],refs=new Map();
 const api=createAgentReports({enabled:id=>id==='dmp',supervised:()=>true,monitored:()=>true,
  openSession:async()=>({
   async open(){},async blocked(){return false;},async close(){},
   async localSnapshot({ref}){
    if(ref)clicked.push(refs.get(ref));
    refs.clear();
    const page=pages.shift();
    const controls=page.controls.map(({label})=>{
     const ref=randomUUID();
     refs.set(ref,label);
     return {ref,label};
    });
    return {...page,condition:'ok',section:page.title.split(' · ').slice(1),controls,
     scroll:{report:true,up:false,down:false,position:0}};
   }
  })});
 const result=await runBrowserAgent({goal:'调研达摩盘的花洒新品机会',muyajuProcess:{category,channelGuide:'muyaju'}},
  {...api,guidedReports:true,watchReportProgress:true,model:{},modelCall:async(_,messages)=>{
   const {page}=JSON.parse(messages[1].content);
   decisions.push(page);
   return {message:{content:JSON.stringify({action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]})}};
  }});
 assert.deepEqual(clicked,[item,hot]);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(decisions.map(p=>p.tables),[frame([],{board:hot}).tables]);
 assert.deepEqual(result.artifacts[0].browserObservation.tables,decisions[0].tables);
 assert.match(result.artifacts[0].title,/热销新品.*近7天/);
});
