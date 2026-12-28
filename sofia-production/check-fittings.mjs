// Standalone synthetic test. The shared check also runs this without the private archive.
import {strict as assert} from 'node:assert';
import {sfIndex,sfCastTimeline} from './studio/shot-library.js';
const names=['双门冷藏柜','浮光格栅岛台','双炉背光收纳墙'];
const ids=['FAYVEN.X02','FAYVEN.I01','FAYVEN.K01'];
const rows=ids.map((id,i)=>({
 id,name:names[i],file:'glb/'+id+'.glb',kind:'示意样本',dims:[[.83,.73,1.9],[1.96,.8,.89],[2.94,.66,2.15]][i],
 sha:String(i+1).repeat(64),fit:{base:String(i+1).repeat(64),sha:String(i+6).repeat(64)}
}));
const index=sfIndex(rows);
const take=(n,visual,props=[],motion='still',view='medium')=>({
 subject:names[n],props:props.map(i=>names[i]),visual,view,move:'hold',motion,pose:motion==='still'?'show':'cycle'
});
const shots=[
 take(2,'厨房全景，水槽旁用虚线示意路线',[1,0],'still','wide'),
 take(0,'冰箱双门打开后合上',[2],'doors'),
 take(2,'从洗菜池转到岛台切配',[1],'still','detail'),
 take(2,'厨墙下方拉开抽屉，看两人错身的位置',[1],'drawer'),
 take(1,'回看过道和两个人的站位',[0,2],'still','wide')
].map((x,i)=>({...x,index:i+1}));
const original=structuredClone(shots);
const old=sfCastTimeline(index,shots,{fit:false});
assert.ok(old[0].gap&&old[1].gap&&old[2].gap&&old[3].gap);
const assembled=sfCastTimeline(index,shots);
assert.deepEqual(shots,original);
assert.deepEqual(assembled.map(s=>s.gap),['','','','','']);
assert.deepEqual(assembled.map(s=>s.assembly.focus),['room','cold','wash','drawer','room']);
assert.equal(assembled[1].actor,ids[0]);
assert.equal(assembled[3].actor,ids[2]);
assert.ok(assembled[2].camera.end);
assert.equal(assembled[4].camera.path,'share');
for(const [i,id] of ids.entries()){
 const cast=assembled.map(s=>s.cast.find(c=>c.id===id));
 for(const c of cast){assert.equal(c.fit,rows[i].fit.sha);assert.equal(c.sha,rows[i].sha);assert.deepEqual(c.at,cast[0].at)}
}
// Recoverability: a signed board using the first edition keeps its marks.
// Check the second edition with an independent portrait projection across the move.
const earlier=sfCastTimeline(index,shots,{frameKitchen:false});
assert.deepEqual(earlier[0].camera.look,[-30,1005,720]);
assert.equal(earlier[0].camera.span,8840);
assert.equal(earlier[4].camera.span,7750);
for(const i of [1,2,3])assert.deepEqual(assembled[i],earlier[i]);
for(const move of ['hold','push','slide']){
 const test=sfCastTimeline(index,shots.map(s=>({...s,move})));
 for(const n of [0,4]){
  const {camera,cast}=test[n];
  const {look,span,lens,pitch,azimuth}=camera;
  for(let j=0;j<=40;j++){
   const t=j/40,rad=Math.PI/180;
   const a=rad*(azimuth+(move==='slide'?10*t-5:0)),b=pitch*rad;
   const dist=span*lens/36*(move==='push'?1.05-.105*t:1);
   const C=Math.cos,S=Math.sin;
   const forward=[S(a)*C(b),C(a)*C(b),S(b)];
   const origin=look.map((v,i)=>v+dist*forward[i]);
   for(const {id,at} of cast){
    const dims=rows.find(r=>r.id===id).dims;
    for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [0,1]){
     const ray=[x,y,z].map((q,i)=>at[i]+1000*q*dims[i]-origin[i]);
     const dot=v=>v.reduce((v,k,i)=>v+k*ray[i],0);
     const f=-dot(forward);
     assert.ok(f>0);
     const horizontal=Math.abs(dot([C(a),-S(a),0]))*lens/f;
     const vertical=Math.abs(dot([-S(a)*S(b),-C(a)*S(b),C(b)]))*lens/f;
     assert.ok(horizontal<=.456*36*9/16&&vertical<=.456*36,'全景裁边 '+id+' / '+move);
    }
   }
  }
 }
}
const invalid=structuredClone(rows);
invalid[2].fit.base='0'.repeat(64);
assert.ok(sfCastTimeline(sfIndex(invalid),shots)[0].gap);
assert.ok(sfCastTimeline(index,shots,{series:'NINI'})[0].gap);
for(const [text,focus,actor] of [
 ['双炉背光收纳墙，拉开餐具抽屉','drawer',ids[2]],
 ['双门冷藏柜，两扇门同步开合','cold',ids[0]],
 ['厨房水槽和水龙头','wash',null],
 ['从厨房水槽移向浮光格栅岛台切配板','wash',null]
]){
 const [s]=sfCastTimeline(index,[{index:1,subject:text,visual:text,props:[],view:'medium',move:'hold'}]);
 assert.equal(s.gap,'',text);
 assert.equal(s.assembly.focus,focus,text);
 assert.equal(s.actor,actor,text);
}
for(const text of ['浴室水槽','水槽与微波炉','卡乐水槽','水槽旁打开烤箱门','水槽出水','厨房水槽，打开水龙头','水槽旁的龙头旋转','厨房水槽，下方洗碗机']){
 const [s]=sfCastTimeline(index,[{index:1,subject:text,visual:text,props:[],view:'medium',move:'hold'}]);
 assert.ok(s.gap&&!s.cast.some(c=>c.fit),text);
}
console.log('PASS · 补件摘要和版本、原稿保留、跨镜站位、门和抽屉动作、系列冲突与未支持需求');

// Distinguish a stationary part from a command to close it. The camera can
// travel, even if the first view already established a closed door.
const second=(visual,opt={})=>sfCastTimeline(index,[shots[0],{
 ...take(0,visual,[1]),index:2,caption:'查看到水槽的路径',move:'slide'
},shots[2]],opt)[1];
const locked='镜头横移，柜门保持关闭，标出通往水槽的路线';
assert.match(second(locked,{positionAware:false}).gap,/已在原位/);
const still=second(locked);
assert.equal(still.gap,'');assert.equal(still.motion,'still');assert.equal(still.pose,'show');
assert.equal(still.actor,null);assert.equal(still.assembly.focus,'cold');
assert.ok(still.camera.end);assert.equal(still.move,'slide');
assert.ok(still.cast.every(c=>!c.from&&!c.to));
assert.match(second('关闭冰箱门').gap,/已在原位/);
assert.equal(second('柜门保持关闭，同时拉开厨墙抽屉').motion,'drawer');
assert.equal(second('抽屉保持关闭，打开冰箱门').motion,'doors');
console.log('PASS · 静止位置与真实复位区分，镜头起点、跨镜状态和同框动作独立');
