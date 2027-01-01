// Isolated catalog unit cases. No account, application data or inference.
import assert from 'node:assert/strict';
import {sfCastTimeline,sfIndex,sfMotionIntent} from '../studio/shot-library.js';
import {sfGuideIntent} from '../studio/registry.js';

const fixtures=[
 ['CALE.W01','卧室衣柜与梳妆区','drawer','抽屉向外滑出，停在最外侧。','抽屉完全推回。','抽屉保持在拉出的位置。'],
 ['NINI.P01','珍珠首饰盘','tray','托盘缓缓提起后停住。','托盘放回原处。','托盘保持上次提起后的位置。'],
 ['FAYVEN.X01','双列联动储物高柜','doors','柜门缓慢打开，停在展开的位置。','柜门关闭。','柜门保持打开状态。'],
 ['NINI.X09','粉杏弧背餐椅','chair','餐椅从桌边直线拉出，停在目标位置。','餐椅推回原位。','餐椅保持上一镜拉出后的终点不动。']
];
const data=fixtures.map(([id,name],i)=>({id,name,file:'glb/'+id+'.glb',kind:'测试',dims:[1,.55,1],sha:String(i+1).repeat(64)}));
const madeId='MAKE-'+'b'.repeat(24),prop='三角装饰块';
const rows=sfIndex([...data,{id:madeId,name:prop,file:'made/'+madeId+'.glb',made:true,
 dims:[.16,.11,.15],mount:'floor',sha:'f'.repeat(64),support:'地面'}]);
const timeline=(subject,steps,config={})=>sfCastTimeline(rows,steps.map(([visual,motion='still',pose='show',more={}],i)=>({
 subject,index:i+1,visual,motion,pose,move:'hold',view:'medium',frames:96,props:[],...more
})),{reconcile:true,...config});
assert.equal(sfGuideIntent('做条视频',{formula:'remodel'}).explicit,true);
assert.equal(sfGuideIntent('装修避坑',{formula:'compare'}),null);
for(const [id,name,rig,open,close,hold] of fixtures){
 const board=timeline(name,[['完整外形。'],[open,rig,'hold'],[hold,rig,'hold'],[close,rig,'close']]);
 const travel=board.map(s=>{assert.equal(s.gap,'',name+' '+s.index+' '+s.gap);const x=s.cast.find(c=>c.id===id);return [x.from,x.to]});
 assert.deepEqual(travel,[[0,0],[0,1],[1,1],[1,0]],name);
 assert.equal(board[1].pose,'open');
 const locked=timeline(name,[['全景。'],[open,rig,'hold',{lockAction:true}]]);
 assert.ok(locked[1].gap);
 const prior=timeline(name,[['全景。'],['保持上一镜的终点不动。',rig,'hold']]);
 assert.ok(prior[1].gap);
 const both=timeline(name,[[open+'随后'+close,rig,'cycle']]);
 assert.equal(both[0].pose,'cycle');
 assert.equal(both[0].cast[0].to,0);
 const unchanged=timeline(name,[['全景。'],[open,rig,'hold']],{reconcile:false});
 assert.ok(unchanged[1].gap);
}
const seat=fixtures[3][1];
const shots=timeline(seat,[
 ['餐椅推回原位。','chair','close'],
 ['餐椅从桌旁向画面右侧直线拉出，最后停在就座处。','chair','hold',{props:[prop]}],
 ['把椅子推回去。','chair','cycle'],
 ['餐椅从收起位置向右拉出，停在刚才的位置。','chair','hold',{props:[prop]}],
 ['餐椅保持上一镜拉出后的终点不动。','chair','hold']
]);
assert.deepEqual(shots.map(s=>s.gap),['','','','','']);
assert.deepEqual(shots.map(s=>s.pose),['close','open','close','open','hold']);
for(const s of [shots[1],shots[3]]){
 assert.equal(s.actor,fixtures[3][0]);
 assert.deepEqual(s.cast.filter(r=>r.id===madeId).map(x=>[x.from,x.to]),[[0,0]]);
}
assert.equal(sfMotionIntent({visual:'镜头拉开，椅子在画面中间。'}).explicit,'');
assert.equal(sfMotionIntent({visual:'把椅子拉到平时的位置。'}).explicit,'chair');
assert.ok(timeline(prop,[['抽屉打开。','drawer','open']])[0].gap);
console.log('PASS · isolated motion, endpoints, stable actor, unbound prop, locks, legacy selection');
