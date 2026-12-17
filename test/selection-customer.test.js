import {test} from 'node:test';
import assert from 'node:assert/strict';
import {customerSelection} from '../public/selection-report.js';
import {selectionLayout} from '../public/selection-layout.js';

function makeGoal(){
 const opportunity={qualitative:true,subject:'手持花洒',decision:'verify',direction:'先验证换挡',concept:{content:{main:'拍摄湿手操作'}},
  directions:[{subject:'手持花洒',name:'先验证换挡',path:'new',observation:'榜单里有多挡款',scenario:'洗头',requirement:'验证换挡反馈'},
   {name:'另一个方向',subject:'其他商品',path:'upgrade'}]};
 const artifacts=[{id:'c',version:1,goalId:'g',status:'draft',taskId:'n',runId:'r',opportunity}];
 const sources=[{title:'蝉妈妈 · 商品榜',quote:'三挡手持款',location:'表 1 第 3 行'}];
 const items=[{id:'c-1',conclusion:'主方向',sources:[...sources,...sources]},
  {id:'c-2',conclusion:'备选',sources:[{title:'未选证据',quote:'其他商品'}]}];
 const muyajuProcess={channelGuide:'muyaju',scopeSource:'employee',category:'手持花洒',qualitative:true,priceBand:'99–199 元'};
 return {id:'g',text:'最近什么值得打样',artifacts,mode:'flow',stage:'review',version:1,flow:{plan:{dispatch:{muyajuProcess}},
  nodes:[{id:'n',runId:'r',status:'succeeded',artifactIds:['c'],capability:'analysis.opportunity'}],evidenceChain:{version:1,items}}};
}

test('customer edition follows just the lead and its unique evidence',()=>{
 const g=makeGoal(),{report:b}=customerSelection(g);
 assert.equal(b.name,'先验证换挡');
 assert.equal(b.price,'¥99–199');
 assert.match(b.priceNote,/目标/);
 assert.equal(b.sourceCount,1);
 assert.match(b.index[0][2],/三挡手持款/);
 assert.doesNotMatch(JSON.stringify(b),/其他商品|未选证据|另一个方向/);
 g.flow.evidenceChain.items[0].sources=[];
 assert.equal(customerSelection(g),undefined);
});

test('no customer copy for simulations, stale, legacy or unapproved results',()=>{
 for(const change of [
  g=>g.text='仅供演示',g=>g.flow.evidenceChain.version=0,g=>g.flow.refreshNodes=['n'],g=>g.paused=true,
  g=>g.stage='running',g=>g.artifacts[0].opportunity.direction='另一件商品',g=>g.artifacts[0].status='superseded',
  g=>g.flow.plan.dispatch.muyajuProcess={channelGuide:'muyaju',qualitative:true},
  g=>g.flow.evidenceChain.items[0].sources[0].title='（模拟）商品榜'
 ]){
  const g=makeGoal();change(g);
  assert.equal(customerSelection(g),undefined);
 }
});

test('unconfirmed store base and partial evidence do not claim approval to sample',()=>{
 const g=makeGoal(),d=g.artifacts[0].opportunity.directions[0];
 d.path='extend';
 assert.equal(customerSelection(g).report.status,'先核实');
 d.ownSkus=['A02'];
 assert.equal(customerSelection(g).report.route,'已有基础款衍生');
 g.flow.supervision={verdict:{state:'partial'}};
 assert.equal(customerSelection(g).report.status,'先核实');
 g.artifacts[0].opportunity.decision='hold';
 assert.equal(customerSelection(g).report.status,'暂缓推进');
 assert.doesNotMatch(customerSelection(g).report.decision,/让采购找样/);
});

test('only a current, approved illustration of the same subject can be downloaded',()=>{
 const g=makeGoal(),target={cardId:'c',briefId:null,reviewId:null};
 const image=g.flow.selectionExample={...target,jobId:'j',status:'succeeded',subject:'手持花洒'};
 g.artifacts.push({goalId:'g',version:1,status:'draft',imageJobId:'j',selectionExample:target});
 assert.equal(customerSelection(g).jobId,null);
 image.visualReview='passed';
 assert.equal(customerSelection(g).jobId,'j');
 image.subject='毛衣';
 assert.equal(customerSelection(g).jobId,null);
 image.subject='手持花洒';
 g.artifacts[0].opportunity.decision='hold';
 assert.equal(customerSelection(g).jobId,null);
});

test('three bounded A4 pages even with verbose content',()=>{
 const g=makeGoal();
 g.artifacts[0].opportunity.directions[0].observation='长段观察'.repeat(90);
 const pages=selectionLayout(customerSelection(g).report,(s,size)=>Array.from(s).length*size);
 assert.equal(pages.length,3);
 for(const [i,p] of pages.entries()){
  const texts=p.filter(c=>c[0]==='text');
  assert.ok(texts.some(c=>c[1]==='0'+(i+1)+' / 03'));
  for(const [,value,x,y,size,,,width] of texts){
   assert.ok(x>=0&&x+width<=498&&y>=0&&y+size<=705,value);
  }
 }
});
