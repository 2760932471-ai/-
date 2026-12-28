// Synthetic records only. No downloaded models, secrets or production traffic.
import assert from 'node:assert/strict';
import {sfVideoOrder,sfNeedSources} from '../studio/intent.js';
import {sfIndex,sfRank,sfMatchShot,sfCastTimeline} from '../studio/shot-library.js';
const assets={
 'NOAH.K01':'浅杏橱柜','NINI.X05':'杏色吊柜与双烤箱厨墙','FAYVEN.X01':'双列联动储物高柜',
 'FAYVEN.X02':'双门冷藏柜','NINI.W01':'七列开放衣柜','NOAH.W01':'开放挂衣柜',
 'CALE.W01':'卧室衣柜与梳妆区','NINI.I01':'首饰中岛','NINI.P01':'珍珠首饰盘',
 'ROYAL.T01':'双片支撑餐桌','ROYAL.S01':'环抱餐椅','ROYAL.I01':'石纹岛台',
 'ROYAL.P01':'双耳炖锅','FAYVEN.I01':'浮光格栅岛台','NOAH.C01':'咖啡餐边柜',
 'NOAH.X03':'奶白双头咖啡机','CALE.D01':'餐边柜与藏酒格','NINI.X09':'粉杏弧背餐椅',
 'COMMON.D01':'陶瓶与枝叶','ROYAL.X04':'月弧组合沙发','ROYAL.X07':'高低双圆几',
 'CALE.X03':'双抽石面书桌','CALE.X04':'环抱弧背书椅','NINI.X03':'杏色悬浮餐边柜'
};
const rows=Object.entries(assets).map(([id,name],i)=>({id,name,kind:'示意样本',file:'glb/'+id+'.glb',sha:String(i).padStart(64,'0'),dims:[1.6,.7,1.8]}));
const book=sfIndex(rows);
for(const r of rows){
 const pick=sfMatchShot(book,{subject:r.name,visual:'镜头正面展示'});
 assert.deepEqual(pick.assets,[r.id]);assert.equal(pick.gap,'');
}
for(const bad of [{file:'../invalid.glb'},{sha:''},{dims:[0,1,2]},{id:'glb/NINI.X03'}])
 assert.throws(()=>sfIndex([{...rows[0],...bad}]));
assert.throws(()=>sfIndex([...rows,rows[0]]));
for(const t of ['做一条介绍橱柜的视频','给我一条衣柜短视频','帮我写个装修脚本','让员工拍一支橱柜介绍片','制作30秒短片','调研橱柜，然后生成一条视频','写脚本介绍家居']){
 assert.ok(sfVideoOrder(t),t);
}
for(const t of ['分析一下这条介绍橱柜的视频','写一个 Python 脚本','做一份视频投放复盘','做一份选品决策报告','不要做视频','分析近期有哪些卫浴五金值得打样','如何做一条视频','帮我提取视频中的参数'])assert.ok(!sfVideoOrder(t),t);
assert.equal(sfNeedSources('介绍橱柜，不需要最新销量或实测').hard,false);
assert.equal(sfNeedSources('介绍橱柜，不联网').local,true);
assert.equal(sfNeedSources('近期橱柜销量').fresh,true);
assert.equal(sfNeedSources('过去七天橱柜销量').period,7);
assert.equal(sfNeedSources('今年的评论').period,'year');
assert.equal(sfNeedSources('拍一条橱柜怎么量尺寸的视频').hard,false);
assert.equal(sfNeedSources('教用户测量橱柜尺寸，给出实际净深').hard,true);
assert.equal(sfNeedSources('教用户测量橱柜尺寸并标注规格').hard,true);
assert.equal(sfNeedSources('教用户测量橱柜尺寸').hard,false);
assert.equal(sfNeedSources('比较两家品牌的价格').hard,true);
assert.equal(sfNeedSources('讲讲厨房收纳怎么更顺手').hard,false);
assert.deepEqual(sfNeedSources('真实的用户反馈和售价').metrics,['反馈','价格']);
const cases=[
 ['厨房全景',['NOAH.K01']],['双开门冰箱',['FAYVEN.X02']],
 ['厨房岛台摆放炖锅',['ROYAL.I01','ROYAL.P01']],['餐边柜旁的咖啡机',['NOAH.C01','NOAH.X03']],
 ['梳妆台拉开抽屉',['CALE.W01']],['首饰中岛与珍珠首饰盘',['NINI.I01','NINI.P01']],
 ['双烤箱厨墙',['NINI.X05']],['书房书桌和办公椅',['CALE.X03','CALE.X04']],
 ['沙发与茶几',['ROYAL.X04','ROYAL.X07']],['打开储物高柜',['FAYVEN.X01']]
];
for(const [subject,ids] of cases){
 const r=sfMatchShot(book,{subject});
 assert.deepEqual(r.assets,ids,subject);assert.equal(r.gap,'',subject);
}
const match=(subject,extra={},ctx={})=>sfMatchShot(book,{subject,...extra},ctx);
for(const [s,id] of [['开门展示衣柜','NOAH.W01'],['开门看看橱柜','NOAH.K01'],['厨房里打开抽屉','NOAH.K01'],['打开冰箱','FAYVEN.X02']]){
 const r=match(s);assert.equal(r.assets[0],id);assert.ok(r.gap);
}
assert.equal(match('餐边柜',{props:['奶白双头咖啡机']}).assets[0],'NOAH.C01');
assert.equal(match('餐桌',{props:['粉杏弧背餐椅']}).assets[1],'NINI.X09');
assert.ok(match('ROYAL.I01',{props:['钢琴']}).gap);
assert.ok(match('浴缸').gap);
for(const text of ['沙发旁摆一盏台灯','厨房全景，洗菜池居中','餐边柜摆一台微波炉','书桌旁放一台打印机','餐边柜滑轨拉出来','拉开餐边柜的滑轨','柜门弹开','伸手拉动烤箱门','咖啡机水箱提起','高柜双门打开，随后拉开抽屉']){
 assert.ok(match(text).gap,text);
}
assert.equal(match('沙发旁不摆台灯').gap,'');
assert.equal(match('梳妆台滑轨缓缓滑出').motion,'drawer');
assert.equal(match('梳妆台滑轨缓缓滑出').gap,'');
assert.equal(match('梳妆台，推回滑轨').pose,'close');
assert.equal(match('梳妆台静置，不要拉出滑轨').motion,'still');
assert.equal(match('餐边柜，镜头沿滑轨横移').motion,'still');
assert.ok(match('岛台',{props:['ROYAL.P99 双耳炖锅']}).gap);
assert.ok(match('储物高柜',{motion:'drawer',visual:'打开柜门'}).gap);
assert.ok(match('不明物件',{}, {override:'ROYAL.I01'}).gap);
assert.ok(match('岛台',{visual:'镜头绕到洗碗机'}).gap);
assert.ok(match('NINI.Z99').gap);
assert.ok(match('石纹岛台',{assets:['../file.glb']}).gap);
assert.ok(match('Royal 岛台',{}, {series:'NINI'}).gap);
assert.ok(match('岛台',{}, {override:'NINI.W01'}).gap);
assert.equal(match('岛台',{asset:'NOAH.W01'}).assets[0],'ROYAL.I01');
assert.equal(match('岛台',{}, {override:'FAYVEN.I01'}).assets[0],'FAYVEN.I01');
assert.equal(sfRank(book,'NINI 衣柜')[0].row.id,'NINI.W01');
const series=items=>sfCastTimeline(book,items.map(([subject,visual,motion,pose,props],i)=>({index:i+1,subject,visual,motion,pose,props,view:'wide',move:'push'})));
const board=series([['储物高柜','高柜双门打开'],['同一件','保持全景'],['高柜','合拢双门'],['同一件','继续看细节']]);
assert.deepEqual(board.map(s=>s.assets[0]),Array(4).fill('FAYVEN.X01'));
assert.deepEqual(board.map(s=>[s.cast[0].from,s.cast[0].to]),[[0,1],[1,1],[1,0],[0,0]]);
for(const s of board){
 assert.equal(s.gap,'');assert.ok(s.camera.azimuth>0&&s.camera.span<38000);
 assert.ok(s.camera.look.every(Number.isInteger));assert.equal(s.camera.lens,44);
}
assert.ok(series([['衣柜','正面展示'],['同一件','打开这扇门']])[1].gap);
assert.ok(series([['高柜','从外部看'],['高柜','保持','doors','hold']])[1].gap);
assert.ok(series([['厨房','三件同框','still','show',['岛台','餐桌']]])[0].gap);
const kitchen=series([['厨房全景','岛台上摆放炖锅','still','show',['石纹岛台']]])[0];
assert.equal(kitchen.gap,'');
const counter=kitchen.cast.find(i=>i.id==='ROYAL.I01'),pot=kitchen.cast.find(i=>i.id==='ROYAL.P01');
assert.equal(pot.pedestal,0);assert.deepEqual(pot.at,[counter.at[0]-620,counter.at[1]+25,920]);
for(const [description,ids] of [
 ['皇家岛台上放着双耳炖锅',['ROYAL.I01','ROYAL.P01']],
 ['皇家石纹岛台+炖锅',['ROYAL.I01','ROYAL.P01']],
 ['餐边柜上放一台咖啡机',['NOAH.C01','NOAH.X03']],
 ['书桌配一把办公椅',['CALE.X03','CALE.X04']]
]){
 const s=match(description);
 assert.deepEqual([...s.assets].sort(),ids,description);assert.equal(s.gap,'');
}
assert.equal(match('餐椅缓缓向后移').motion,'chair');
const island=series([['岛台','摆放炖锅']])[0];
assert.equal(island.gap,'');assert.equal(island.cast[1].at[2],920);
const cup=series([['咖啡餐边柜','展示外观','still','show',['咖啡机']]])[0];
assert.equal(cup.cast[1].at[2],880);
assert.equal(cup.gap,'');
console.log('PASS · intent, source limits, ranking, subject before action, multi-object casting, swept volume, cuts and unsupported actions');
