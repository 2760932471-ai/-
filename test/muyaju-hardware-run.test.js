import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {analysisEvidence} from '../src/workforce/selection-analysis.js';

const category='卫浴五金';
const role={category,channelGuide:'muyaju',qualitative:true};
function screen(site,section,labels,table,market){
 return {condition:'ok',url:reportEntries[site],section,market,text:'',
  controls:labels.map(label=>({label,ref:randomUUID(),actions:['click']})),
  tables:table?[table]:[],scroll:{position:0,report:!!table,up:false,down:false,more:labels.includes('下一页')}};
}

test('慕雅居宽泛打样任务连续查四站，保留前后页、各子类和各店的独立证据',async()=>{
 const kitchen='家装主材/厨房/水槽套餐',path='家装主材/卫浴五金/';
 const dmp=(leaf,menu=false)=>screen('dmp',['热销新品'],
  menu?['分析类目','类目 · 卫浴五金/普通花洒套装','类目 · 卫浴五金/地漏']:['分析类目'],
  leaf?[['商品名称','商品ID','上架天数','成交件数','类目'],[leaf,leaf==='地漏'?'102':'101','9','10~25',path+leaf]]:null,
  {category:leaf?path+leaf:kitchen,subject:'宝贝',period:'近7天'});
 const shops=[1,2,3,4,5].map(i=>'监控店铺（'+i+'）');
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const frames={
  dmp:[dmp(''),dmp('',true),dmp('普通花洒套装'),dmp('普通花洒套装',true),dmp('地漏')],
  sycm:Array.from({length:6},(_,i)=>screen('sycm',['市场排行','商品','交易总量','价格带 · 不限','分析类目 · 卫浴五金','第'+(i+1)+'页','共6页'],
   i<5?['下一页']:[],[['排名','商品','店铺','支付买家数'],[String(i*10+1),'手持花洒'+i,'甲店','10~50']])),
  bi:[screen('bi',['监控店铺共5家'],shops),...shops.map((shop,i)=>screen('bi',['监控店铺共5家',shop],shops.filter(s=>s!==shop),
   [['店铺名称','商品名称','上新日期','已售','上新序号'],['店铺'+i,'防臭地漏'+i,today,'100+','1']]))],
  chanmama:[screen('chanmama',['商品榜'],['家居建材']),screen('chanmama',['商品榜'],['家居建材','五金卫浴']),
   screen('chanmama',['商品榜','五金卫浴'],[],[['商品','昨日销量','直播销量','视频销量','商品卡销量','关联达人','关联视频'],['三挡手持花洒','100~250','50~100','0~25','0','65','36']])]
 };
 const moves={},seen=[];
 const api=createAgentReports({enabled:id=>Object.hasOwn(frames,id),supervised:()=>true,monitored:()=>true,
  openSession:async site=>{
   seen.push(site);
   moves[site]=[];
   const pages=frames[site];
   let index=0;
   return {async open(){},async close(){},async handoff(){},async blocked(){return false;},
    async localSnapshot({ref}){
     if(ref){
      moves[site].push(pages[index].controls.find(c=>c.ref===ref)?.label);
      index++;
     }
     return structuredClone(pages[index]);
    }};
  }});
 const sites=api.sites();
 const metrics={sycm:'支付买家数',dmp:'成交件数',bi:'已售',chanmama:'昨日销量'};
 const research={sweep:true,qualitative:true,decision:'判断哪些值得打样',sources:sites.map(({id})=>({
  id,sweep:true,subject:'product',question:'比较卫浴五金同类商品的近期成交表现',
  signals:[metrics[id.replace('agent-browser-','')]],why:'查找候选',enoughWhen:'对照同类商品',comparison:'single'
 }))};
 const result=await runBrowserAgent({goal:'查看卫浴五金下的所有子分类，近期哪些产品方向值得打样',muyajuProcess:{...role,research}},{
  ...api,guidedReports:true,watchReportProgress:true,reportSites:sites,model:{},
  modelCall:async()=>({message:{content:JSON.stringify({action:'gap',reason:'模型尚无结论'})}})
 });
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(seen.sort(),Object.keys(frames).sort());
 assert.deepEqual(moves.sycm,Array(5).fill('下一页'));
 assert.deepEqual(moves.dmp,['分析类目','类目 · 卫浴五金/普通花洒套装','分析类目','类目 · 卫浴五金/地漏']);
 assert.deepEqual(moves.bi,shops);
 assert.deepEqual(moves.chanmama,['家居建材','五金卫浴']);
 const bySite={};
 for(const {browserObservation:o} of result.artifacts){
  const site=o.siteId.replace('agent-browser-','');
  bySite[site]=(bySite[site]||0)+o.citations.length;
 }
 assert.deepEqual(bySite,{sycm:6,dmp:2,bi:5,chanmama:1});
});

test('前站大量分表不能挤掉后面三个站点的分析证据',()=>{
 const observations=Array.from({length:26},(_,i)=>({title:'商品'+i,evidence:'榜单'+i,
  browserObservation:{supervised:true,siteId:['sycm','bi','chanmama'][i-23]||'dmp',tables:[[['商品','成交件数'],['花洒'+i,'15']]]}}));
 const records=analysisEvidence({observations,muyajuProcess:{research:{sweep:true}}});
 assert.equal(records.length,20);
 assert.deepEqual([...new Set(records.map(r=>r.siteId))].sort(),['bi','chanmama','dmp','sycm']);
});
