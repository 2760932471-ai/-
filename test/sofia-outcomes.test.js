import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sfIndex,sfMotionIntent,sfResolveTransition,sfCastTimeline,sfObserveAngle,sfCompareView} from '../sofia-production/studio/shot-library.js';
import {SF_PREFERENCES,sfPreference,sfBriefSlots,sfPlan} from '../sofia-production/studio/registry.js';

const models=['双炉背光收纳墙','双门冷藏柜','浮光格栅岛台'];
const base='0'.repeat(64);
const book=sfIndex(['FAYVEN.K01','FAYVEN.X02','FAYVEN.I01'].map((id,i)=>({
 id,name:models[i],kind:'示意样本',file:'glb/'+id+'.glb',sha:base,fit:{base,sha:'1'.repeat(64)},
 dims:[[3,.6,2],[.9,.7,1.9],[2,.8,.9]][i]
})));
function script(closed=true,end='回到入口机位，柜门与抽屉均已关闭。镜头缓慢横移，路线标记串联冷藏区、水槽、岛台。'){
 const parts=[
  [0,'冷藏柜靠左，岛台在前。标记通道路线。'],
  [1,'冷藏柜双门打开，停留后关闭。','doors','cycle'],
  [2,'镜头缓缓推近岛台切配区。'],
  [0,closed?'右侧抽屉沿滑轨拉出，停留后推回。':'沿滑轨拉出抽屉。','drawer',closed?'cycle':'open'],
  [0,end]
 ];
 return parts.map(([hero,visual,motion='still',pose='show'],i)=>({index:i+1,subject:models[hero],props:models.filter((_,k)=>k!==hero),
  visual,caption:'第'+(i+1)+'段口播保持原样。',motion,pose,frames:i?120:96,start:i?96+120*(i-1):0,view:i===4||!i?'wide':'medium',move:i===4?'slide':'push'}));
}
const cast=(shots,goal='做一条展示厨房动线的视频')=>sfCastTimeline(book,shots,{goal,reconcile:true});
test('D1/F2 24 秒原稿，末镜只描述状态。未受影响的四镜、路线和相机持续有效',()=>{
 const input=script(),saved=structuredClone(input),old=sfCastTimeline(book,input,{goal:'做一条展示厨房动线的视频'});
 const fixed=cast(input);
 assert.deepEqual(input,saved);
 assert.deepEqual(fixed.slice(0,4),old.slice(0,4));
 assert.deepEqual(fixed.map(x=>x.gap||''),['','','','','']);
 assert.equal(fixed.at(-1).pose,'show');
 assert.equal(fixed[3].pose,'cycle');
 assert.equal(fixed[4].actor,null);
 assert.ok(fixed[4].cast.every(x=>x.from===0&&x.to===0));
 assert.equal(fixed[4].visual,input[4].visual);assert.ok(fixed[4].camera.path);
 assert.equal(fixed[4].view,'wide');assert.equal(fixed[4].move,'slide');assert.equal(fixed[4].start+fixed[4].frames,576);
 for(const state of ['已经合上','保持原位','仍然保持关闭','均已关闭']){
  const last=cast(script(true,'抽屉'+state+'，镜头横移。')).at(-1);
  assert.ok(!last.gap);assert.equal(last.actor,null,state);
 }
});
test('D2/D3 仍开、明确复位、锁定展开与其他部件',()=>{
 const actual=cast(script(false)).at(-1);
 assert.equal(actual.pose,'close');assert.ok(!actual.gap,actual.gap);
 assert.equal(actual.cast.find(x=>x.rig==='drawer').from,1);
 assert.ok(cast(script(false),'全程展示内部').at(-1).gap);
 const push='现在把抽屉推回，镜头横移。';
 assert.equal(sfMotionIntent({visual:push}).explicit,'drawer');
 assert.equal(cast(script(false,push)).at(-1).pose,'close');
 assert.ok(cast(script(true,push)).at(-1).gap);
 assert.deepEqual(sfResolveTransition({from:0,target:0}),{from:0,to:0,pose:'show'});
 assert.equal(sfResolveTransition({from:1,target:0,frames:90}).pose,'close');
 assert.ok(sfResolveTransition({from:1,target:0,frames:10}).blocked);
 assert.ok(sfMotionIntent({visual:'托盘已放回原位，镜头推近。'}).projected.visual);
 const extra=sfIndex([{id:'NINI.P01',name:'新展柜首饰盘',file:'glb/NINI.P01.glb',sha:base,dims:[.3,.2,.06]}]);
 const views=['提起首饰盘','首饰盘已归位，镜头拉远'].map((visual,i)=>({visual,index:i+1,subject:'新展柜首饰盘',frames:96,view:'medium',move:'slide',motion:i?'still':'tray',pose:i?'show':'open'}));
 const take=sfCastTimeline(extra,views,{goal:'绘图工具',reconcile:true});
 assert.equal(take[1].pose,'close');assert.ok(!take[1].gap,take[1].gap);
});
test('H1/H2 新增渠道、人群、自定义、复用与安全边界',()=>{
 assert.ok(SF_PREFERENCES.platform.options.length>=12);assert.ok(SF_PREFERENCES.audience.options.length>=10);
 for(const platform of [...SF_PREFERENCES.platform.options,'新媒体体验厅 · 竖屏','抖音精选与视频号']){
  const input={platform,audience:'独立策展人、带孩子的到访者'};
  const plan=sfPlan({title:'介绍橱柜'},input);
  assert.equal(plan.platform,input.platform);assert.equal(plan.audience,input.audience);
 }
 const groups=[...SF_PREFERENCES.audience.options,'异地食堂的后厨人员、社区志愿者',SF_PREFERENCES.audience.options.join('、')];
 for(const platform of [...SF_PREFERENCES.platform.options,'高校讲堂互动屏'])for(const audience of groups){
  const q=sfBriefSlots('做一条介绍橱柜的视频。渠道：'+platform+'。目标人群：'+audience);
  assert.deepEqual(q,{platform,audience});
  for(const {id:formula} of SF_SKILLS){
   const plan=sfPlan({title:'介绍橱柜',excerpt:'已授权的参考文字'},{...q,formula});
   assert.deepEqual([plan.platform,plan.audience,plan.formula,plan.browser.mode],[platform,audience,formula,'reuse']);
  }
 }
 for(const [key,{max,maxEach=max}] of Object.entries(SF_PREFERENCES)){
  if(key==='duration'){
   for(const preset of SF_PREFERENCES.duration.options)assert.equal(sfPreference(key,preset),preset);
   for(const v of ['3','91','2.5','-15','四百','7到20','12 秒\n','3 秒到 5 秒','中'.repeat(maxEach)])assert.equal(sfPreference(key,v),'');
   continue;
  }
  assert.equal(sfPreference(key,'中'.repeat(maxEach)).length,maxEach);
  assert.equal(sfPreference(key,'中'.repeat(maxEach+1)),'');
  for(const v of ['中'.repeat(max+1),'\u202e隐藏方向','\t',' ','其他'])assert(!sfPreference(key,v));
 }
 assert.deepEqual(sfBriefSlots('请写一条视频，渠道：校园中庭屏幕，目标人群：刚入学的师生'),{platform:'校园中庭屏幕',audience:'刚入学的师生'});
 assert.deepEqual(sfBriefSlots('发在微信视频号'),{platform:'微信视频号'});
 assert.deepEqual(sfBriefSlots('别发在微信视频号'),{});
 for(const val of ['其他','x'.repeat(57),'','<svg>','https://foo.invalid','sk-'+'q'.repeat(21),'13800138000','demo@example.com'])assert.equal(sfPreference('platform',val),'');
});

test('同一委托的多个发布渠道共有一条稿，检查列表和每项的独立边界',()=>{
 const list=['甲'.repeat(56),'乙'.repeat(56),'丙'.repeat(56),'展'.repeat(9)].join('、');
 assert.equal(list.length,180);
 assert.equal(sfPreference('platform',list),list);
 assert.equal(sfPreference('platform',list+'厅'),'');
 assert.equal(sfPreference('platform','A'.repeat(57)+'、抖音'),'');
 assert.equal(sfPreference('platform',' 微信视频号，抖音;YouTube、youtube、校园大屏 '),'微信视频号、抖音、YouTube、校园大屏');
 for(const bad of ['抖音、其他','抖音、','小红书、、抖音','抖音、https://example.com','抖音、demo@example.com'])
  assert.equal(sfPreference('platform',bad),'');
 assert.deepEqual(sfBriefSlots('做一条视频，发到抖音和小红书、微信视频号。'),{platform:'抖音、小红书、微信视频号'});
 assert.deepEqual(sfBriefSlots('平台：抖音，小红书，目标人群：店主'),{platform:'抖音、小红书',audience:'店主'});
 assert.deepEqual(sfBriefSlots('别发在抖音和小红书。'),{});
 assert.deepEqual(sfBriefSlots('渠道：线下门店，目标人群：抖音和小红书的创作者'),{platform:'线下门店',audience:'抖音和小红书的创作者'});
 assert.deepEqual(sfBriefSlots('发到抖音还是小红书？'),{});
});

import {sfCreative as C} from '../sofia-production/studio/creative.js';
import {SF_ANGLES,SF_SKILLS} from '../sofia-production/studio/registry.js';

test('E1 E2 一个写稿技能，自选视角与组织方式独立，片段数不跟随结构',()=>{
 assert.deepEqual(SF_ANGLES.map(a=>a.name),['生活矛盾型','细节洞察型','反常识型','沉浸体验型','设计拆解型']);
 assert.equal(SF_SKILLS.length,5);
 assert.equal(new Set(SF_ANGLES.map(a=>a.method)).size,5);
 const example=[
  ['我在擦灶台，他正好来找抹布。','问了三次借过，才发现我们都站在同一扇柜门前。'],
  ['手上沾了面粉，我试着用小指拉开抽屉。','把手下面那个窄缝，到底留给谁用？'],
  ['柜子往上再加一层，常用的盘子就更好拿了吗？','先看看踮起脚能不能碰到最下边那只碗。'],
  ['雨停了，屋里还听得见檐下滴水。','我悄悄合上柜门，等水壶烧开。'],
  ['从侧边看看这组转角柜。','上层隔板往后退了一截，下面刚好能放进高锅。']
 ].map(lines=>({lines}));
 for(const [i,a] of example.entries())for(const [j,b] of example.entries())assert.equal(C.duplicate(a,b),i===j);
 const full={lines:['揭开锅盖，蒸汽散了。把盖子往哪儿放？试着单手接住它，顺手落在身旁的小托架上。']};
 for(const n of [2,3,4,5,6])assert.equal(C.segment(full,n).join(''),C.voice(full));
 assert.equal(C.segment(full,7).join(''),C.voice(full));
 const longer={lines:Array.from({length:16},(_,i)=>'观察第'+(i+1)+'处位置的边界。')};
 assert.deepEqual(C.segment(longer,16),longer.lines);
 assert.equal(C.segment(longer,17),null);
});
test('E3 E4 同义物件换词不能充作新稿，续集可延续元素，不能原文照搬',()=>{
 const a={lines:['冰箱取菜，到水槽洗净。','在岛台上切好，转到灶台下锅。']};
 const b={lines:['打开冷藏柜，洗菜区正好在背后。','中岛摆菜，再回炉灶。']};
 assert(C.duplicate(a,b));assert(!C.duplicate(a,b,true));assert(C.duplicate(a,a,true));
 const X={lines:['开会前就有人排队了。'],theme:{events:['取号','候诊','问诊'],items:['小票','病历夹']}};
 const Y={...X,lines:['换个标题，把前面的情节重复一遍。']};
 assert(C.duplicate(X,Y));
});
test('D3 静态资产、物理动效和真实规格分别验收',()=>{
 assert.equal(C.representation('外观示意','无须喷水，镜头沿着花洒上移。'),null);
 assert.equal(C.representation('介绍花洒','水流从喷头连续喷出。').kind,'effect');
 assert.equal(C.representation('标注真实安装尺寸','镜头从侧面推进。').kind,'source');
 assert.equal(C.representation('把手的细节','只看外部','doors').kind,'rig');
 assert.equal(C.representation('快闪店纸模示意','绕着模型拍。'),null);
});

test('D3 动效、原厂尺寸与镜头的归属分开，整体要求不能丢失或污染其他镜头',()=>{
 const shots=[{index:1,visual:'入口远景'},{index:2,visual:'特写花洒喷水'},{index:3,visual:'镜头横移至浴巾架'}];
 const intent=[{subject:'浴室柜'},{subject:'花洒'},{subject:'浴巾架'}];
 const a=C.scopeLimits('花洒喷水，然后展示浴巾架',shots,intent);
 assert.deepEqual([...a.byShot.keys()],[2]);
 assert(!a.outstanding.length);
 const b=C.scopeLimits('展示浴巾架的原厂尺寸',shots,intent);
 assert.equal(b.byShot.get(2).kind,'effect');
 assert.equal(b.byShot.get(3).kind,'source');
 assert(!b.byShot.has(1));
 const clean=shots.map(x=>({...x,visual:'静态示意'}));
 assert.equal(C.scopeLimits('不要喷水',clean,intent).byShot.size,0);
 assert.equal(C.scopeLimits('第1镜演示点亮',clean,intent).byShot.get(1).kind,'effect');
 const global=C.scopeLimits('核实安装尺寸',clean,intent);
 assert.equal(global.byShot.size,0);
 assert.equal(global.outstanding[0].kind,'source');
 assert.deepEqual(sfBriefSlots('给我看看'),{});
});

test('D3 F2 仅省略分镜擅加的装饰特效，保留用户承诺、主动作、测量和真实缺口',()=>{
 const shot={subject:'陶杯',visual:'镜头缓慢靠近陶杯，背景叠加蒸汽特效。',motion:'still',pose:'show'};
 const direct=(copy={},promises=['展示陶杯外观'])=>C.playableVisual({...shot,...copy},promises);
 assert.equal(direct(),'镜头缓慢靠近陶杯。');
 for(const p of ['要让蒸汽升起','我要看一场特效','点亮灯带','标注安装尺寸','请保留装饰动画']){
  assert.equal(direct({},[p]),shot.visual);
 }
 for(const copy of [{motion:'doors'},{pose:'cycle'},{missing:'素材不足'},{phase:'蒸汽升起'},
    {visual:'镜头缓慢靠近陶杯，蒸汽从杯中升起。'},{visual:'背景叠加蒸汽特效。'},
    {visual:'展示陶杯标注真实尺寸，背景叠加蒸汽特效。'},{visual:'推动柜门，背景叠加蒸汽特效。'}]){
  assert.equal(direct(copy),copy.visual??shot.visual);
 }
});

import {sfPanelVoice} from '../sofia-production/studio/shot-panels.js';
import {sfBuiltLayout} from '../sofia-production/studio/forge-recipes.js';
import {sfMakeGeometry} from '../sofia-production/studio/forge-mesh.js';

test('P15-回归 在第 3 镜逗号处切镜，定稿连续才允许跨镜，阅读时间完整覆盖',()=>{
 const lines=[...'甲乙丙丁戊己'].map((ch,i)=>ch.repeat(i===5?30:31)+(i===2?'，':'。'));
 const script={lines},captions=C.segment(script,6);
 assert.equal(C.voice(script).length,191);
 assert.deepEqual(captions,lines);
 const shots=captions.map((caption,i)=>({index:i+1,caption,start:i*172,frames:172}));
 assert(!C.terminal(shots[2].caption));assert(C.linked(script,shots,2));
 assert(!C.linked(script,shots,5));assert(!C.linked(script,[...shots].reverse(),2));
 const changed=structuredClone(shots);changed[3].caption=changed[3].caption.slice(1);
 assert(!C.linked(script,changed,2));
 const broken=lines.slice();broken[5]='末尾还是没有下文，';
 assert(!C.linked({lines:broken},broken.map((caption,i)=>({index:i+1,caption})),2));
 const board={shots,frames:1032},track=C.readingTrack(script,board);
 assert.equal(track.map(c=>c.text).join(''),lines.join(''));
 let start=0;
 for(const c of track){
  assert.equal(c.start,start);assert(c.frames>0&&c.text.length<=21);start+=c.frames;
 }
 assert.equal(start,board.frames);board.readingTrack=track;
 assert.equal(shots.map(s=>sfPanelVoice(board,s)).join(''),lines.join(''));
 assert.equal(C.segment({lines:[lines.join('')+'完。']},6),null);
});
test('P15-回归 不拆标点、代理对或小数，非法结尾不放行',()=>{
 const script={lines:['沿窗看过去，灯光照在墙上。','用一张宽度约为1.25米的图说明变化。','看看转角另一侧的颜色🌿。']};
 for(const n of [3,4,5,6]){
  const pieces=C.segment(script,n);
  assert.equal(pieces.join(''),C.voice(script));
  assert(pieces.some(s=>s.includes('1.25')));
  assert(pieces.every(s=>s.isWellFormed()&&!/^[，。！]/.test(s)));
 }
 for(const t of ['还有，','再把','需要将。','<标题>','符号\\','内容{结构}','未完成…',''])assert(!C.terminal(t));
});
test('P15-回归 两种布局独立建模，可校验复用，专用软垫不对模型输出开放',()=>{
 const a=sfBuiltLayout('一字形沙发'),b=sfBuiltLayout('转角沙发');
 const one=sfMakeGeometry(a,true),two=sfMakeGeometry(b,true);
 assert(one.dims[0]>2*one.dims[1]&&two.dims[1]>2*one.dims[1]);
 assert.notDeepEqual(one.bytes,two.bytes);
 for(const layout of [a,b]){
  const g=sfMakeGeometry(layout,true);
  assert.deepEqual(g.bytes,sfMakeGeometry(structuredClone(layout),true).bytes);
  assert.equal(Buffer.from(g.bytes).subarray(0,4).toString(),'glTF');
  assert(g.bytes.length<1900000&&g.svg.includes('<polygon'));
  assert.throws(()=>sfMakeGeometry(layout),/不支持的形状/);
 }
});

import {sfScreen as screen} from '../sofia-production/studio/screenproof.js';
test('W1 看口播原文及前后联系，不能用自称逻辑完整的标签加分',()=>{
 const script={title:'桌面为什么总是放不下书？',lines:['台灯占了多少桌面？','台灯底座占一角，壁灯底座在墙上。','想给书留出桌面，就先看壁灯。']};
 const traced={opening:'台灯占了多少桌面',proof:'台灯底座占一角，壁灯底座在墙上',answer:'留出桌面，就先看壁灯'};
 const quality=screen.story(script,'台灯和壁灯',traced);
 assert.equal(quality.traced,true);
 const missing=screen.story({...script,lines:['我今天大概又迟到了。',...script.lines.slice(1)]},'台灯和壁灯',traced);
 assert.equal(missing.traced,false);
 assert.equal(missing.isolated,true);
 assert.ok(quality.score>missing.score);
});
test('V1 逐字对应实际口播片段，即使切在名词中间也能对应',()=>{
 const script={lines:['先看天蓝色的折叠架。','折叠架靠墙。']};
 const cuts=[{caption:'先看天蓝色的折'},{caption:'叠架。'},{caption:'折叠架靠墙。'}];
 const mapping=screen.map(script,cuts,[{line:1,anchor:'折叠架'},{line:2,anchor:'折叠架'}]);
 assert.deepEqual(mapping.map(a=>a.map(v=>v.line)),[[1],[1],[2]]);
});
test('V3 画面需求与口头建议分开，不能用空镜代替互动和可见的通路变化',()=>{
 for(const s of ['搭档回过身去，两人相视一笑。','人物出镜讲解。','镜头拍到演员入镜。','主持人扭过头看向嘉宾。','他冲着她笑了。'])assert.ok(screen.actor(s),s);
 for(const s of ['抬头看看顶喷的位置。','无需人物出镜，保留全景。','两个人都能看清摆放位置吗？','转身看看墙上的灯。','只用静物，不要演员入镜。'])assert.equal(screen.actor(s),false,s);
 assert.ok(screen.route('换一边以后，走道被挡住了。'));
 assert.equal(screen.route('这段是柜门特写。'),false);
});

test('W1 同一主题、同一标题，重复开头和结尾不能掩盖无关的中段',()=>{
 const title='水杯放哪里才顺手？';
 const first='水杯放在桌面的哪一侧？',end='常用的水杯就放在右手边。';
 const rank=middle=>screen.story({title,lines:[first,middle,end]},'介绍水杯',
  {opening:first,proof:middle,answer:end});
 const yes=rank('桌面左边摆着书，右手边空着。'),no=rank('昨天傍晚在河边看见一只松鼠。');
 assert.equal(yes.bridge,true);
 assert.equal(no.detour,true);
 assert.ok(yes.score>no.score);
});

test('同样的静物有不同观察需要时，取景跟随可执行的视角，保持旧有镜头与绑定不变',()=>{
 const b=[{x:0,y:0,z:0,w:1190,h:500,d:810}];
 const camera={look:[0,0,250],lens:55,span:1800,pitch:12,azimuth:17};
 const shot={view:'wide',motion:'still',move:'slide',camera,visual:'从正上方俯拍，完整显示轮廓。'};
 const full=sfObserveAngle(shot,b);
 assert.equal(full.pitch,74);
 assert.equal(full.azimuth,5);
 assert.ok(full.span>2100);
 assert.equal(sfObserveAngle({...shot,visual:'视觉中心在上方。'},b),camera);
 assert.equal(sfObserveAngle({...shot,visual:'避免俯拍，保持平视。'},b).pitch,4);
 assert.equal(sfObserveAngle({...shot,visual:'斜侧方看连接点。'},b).azimuth,29);
 assert.equal(sfObserveAngle({...shot,visual:'正面微俯拍。'},b).pitch,24);
 assert.equal(sfObserveAngle({...shot,visual:'低机位拍摄。'},b).pitch,3);
 assert.equal(sfObserveAngle({...shot,visual:'小幅推进。',caption:'从上往下看，边缘在哪？'},b).pitch,74);
 assert.equal(sfObserveAngle({...shot,motion:'doors'},b),camera);
 assert.equal(sfObserveAngle({...shot,assembly:'group'},b),camera);
 assert.equal(sfObserveAngle({...shot,camera:{...camera,path:'trail'}},b).pitch,12);
 assert.equal(camera.pitch,12);
});

import {visibleTraits,measureArchive} from '../sofia-production/studio/measure.mjs';
test('verified appearance uses transformed geometry, not the item name or the source labels',()=>{
 const p=(lo,hi,label='unknown')=>({lo,hi,label});
 const legA=p([0,0,0],[.2,1,1]),legB=p([1.8,0,0],[2,1,1]);
 const span=p([0,1,0],[2,1.07,1]);
 const base=[legA,legB,span];
 const has=(arr,pattern)=>visibleTraits(arr).visible.some(line=>pattern.test(line));
 assert.ok(has(base,/中间留空/));
 assert.ok(!has([...base,p([.9,.04,0],[1.1,.2,.1])],/中间留空/));
 assert.ok(has([...base,p([0,1.4,0],[2,1.46,1])],/分层/));
 assert.ok(!has([...base,p([0,1.4,0],[2,1.46,1]),p([0,0,1],[2,1.5,1.1])],/分层/));
 const panels=[p([0,0,0],[.45,.8,.2]),p([.46,0,0],[.92,.8,.2])];
 assert.ok(has(panels,/对齐/));
 assert.ok(!has([...panels,p([0,0,.2],[1,.8,.22])],/对齐/));
 const curve=[p([0,0,.5],[.4,1,1]),p([.4,0,0],[.9,1,.5]),p([.9,0,.5],[1.3,1,1])];
 assert.ok(has(curve,/弧线/));
 assert.ok(!has(curve.slice(1),/弧线/));
 assert.ok(!has(curve,/unknown/));
 assert.throws(()=>measureArchive({rows:[],digest:'',size:3},[Buffer.from('123')]),/hash/);
 assert.throws(()=>visibleTraits([p([1,0,0],[1,1,1],'do not accept')]),/volume/);
});

test('比较镜头按明确观察方向对齐，模型高度引起的默认机位差异不影响对比',()=>{
 const a={visual:'整体入镜',camera:{lens:46,pitch:17,azimuth:12}};
 const b={visual:'整体轮廓',camera:{lens:44,pitch:7,azimuth:12}};
 assert.deepEqual(sfCompareView([a,b]),a.camera);
 const fromAbove={...b,visual:'从正上方俯视'};
 assert.deepEqual(sfCompareView([a,fromAbove]),{lens:46,pitch:74,azimuth:5});
 assert.equal(sfCompareView([{...a,visual:'低机位拍摄'},fromAbove]),null);
});
import {sfLinkedDraft,sfClearanceClaim} from '../sofia-production/studio/screenproof.js';
test('V2 单份回复按原文绑定，允许明确编号漏镜，拒绝错位拼接和歧义',()=>{
 const words=['先看看靠墙的边。','这一端有什么？','对照摆放位置。'];
 const rows=words.map((caption,i)=>({caption,subject:'置物架',view:i===1?'detail':'wide'}));
 const merged=sfLinkedDraft({shots:rows});
 assert.deepEqual(merged.lines,words);
 assert.deepEqual(merged.show.map(r=>r.mode),['shape','detail','shape']);
 const partial={lines:words,shots:[{...rows[0],index:1},{...rows[2],index:3}]};
 assert.deepEqual(sfLinkedDraft(partial).show.map(v=>v.line),[1,3]);
 const conflict={lines:[...words.slice(0,2),'另一份结尾。'],shots:rows};
 for(const bad of [{shots:[null,rows[0]]},{lines:words,shots:rows.slice(0,2)},conflict,
    {...partial,shots:[partial.shots[0],partial.shots[0]]},{...partial,shots:[rows[0],partial.shots[1]]},
    {lines:words,shots:[{index:4,subject:'置物架'}]},{candidates:[],shots:rows}])
   assert.equal(sfLinkedDraft(bad),null);
});
test('V2 摆放后的空间结论需要现场依据，不能误拦核对建议',()=>{
 for(const advice of ['先核对门口会不会变窄。','检查是否挡住走道。','过道会更窄吗？','看看柜门能打开多大。','未必能放得下。','先核对能否摆下其他设备。','需要给门口留出过道。','预先留出一条通道。','要在桌上留出底座的位置。','试试这里能不能放下水杯。','桌面放不下台灯时，看看壁灯。','万一放不下，还能调换吗？','挡路的话先看看现场。','量一下再看是否挡路。','拿卷尺量一量，能不能转身要自己试试。','不能保证这边就能转身。','能多放几件吗','这里能多放几件吗？'])
  assert.equal(sfClearanceClaim(advice),false,advice);
 for(const claim of ['两边一样齐又占地方又挡路。','弧线刚好给中间留出过道。','旁边刚好放下一个花盆。','这样进门就变窄了。','操作台会挤占门口空间。','它把通道压得更窄。','这款肯定放得下。','这种布局肯定比另一种好转身。','如果门口窄了转身都得侧着身。','两边能多摆两盆绿植。'])
  assert.equal(sfClearanceClaim(claim),true,claim);
});
import {sfContraryShape} from '../sofia-production/studio/screenproof.js';
test('V3 按已测量轮廓识别说明错配，不凭名字推断',()=>{
 const level=['横向延伸，从上方看前沿近似齐平'];
 const curved=['从上方看，多段部件排成弧线，两端比中间更靠前'];
 const step=['从上方看一端向前伸出，另一端较浅'];
 for(const [a,va] of [level,curved,step].entries()){
  for(const [b,vb] of [level,curved,step].entries()){
   assert.equal(sfContraryShape(va[0],vb),a!==b);
  }
 }
 assert.equal(sfContraryShape('前沿在一条直线上。',[]),false);
 assert.equal(sfContraryShape('前缘是弧线吗？',level),false);
 assert.equal(sfContraryShape('前沿不是笔直的。',curved),false);
 assert.equal(sfContraryShape('两端都靠前。',level),false);
});
import {sfSpokenSeconds} from '../sofia-production/studio/screenproof.js';
test('A1 自动时长给口播留停顿，已约定的总时长与定稿局部修改不受影响',()=>{
 const line='打开柜子之前，先看看正面有哪些能用到的地方。';
 assert.ok(sfSpokenSeconds(line,2,true)>4.5);
 assert.equal(sfSpokenSeconds(line,2,false),2);
 assert.equal(sfSpokenSeconds('看这里。',4,true),4);
 assert.equal(sfSpokenSeconds('由近处看向远处。',null,false),2);
 assert.equal(sfSpokenSeconds(line+line,9,true),6);
});

import {sfBeatDraft,sfCorrectedDraft,sfUnprovenEffect} from '../sofia-production/studio/screenproof.js';
test('V2 口播和实物成对传入，不能把两份不同的稿子拼起来',()=>{
 const beats=[{caption:'看一下边缘。',subject:'示意件'},{caption:'形状相同吗？',subject:'另一件',mode:'detail',zone:'top'}];
 const first={title:'外形',beats};
 const draft=sfBeatDraft(first);
 assert.deepEqual(draft.lines,beats.map(o=>o.caption));
 assert.equal(draft.show[0].mode,'shape');
 assert.equal(draft.show[1].zone,'top');
 assert.equal(draft.show[1].line,2);
 for(const key of ['voice','lines','narration','show','shots'])assert.equal(sfBeatDraft({...first,[key]:[]}),null);
 assert.equal(sfBeatDraft(first,true),null);
 assert.equal(sfBeatDraft({beats:[beats[0],{caption:' ',subject:'示意件'}]}),null);
 assert.equal(sfBeatDraft(draft),null);
 const legacy={lines:draft.lines};
 assert.equal(sfBeatDraft(legacy),legacy);
});
test('V2 非实测画面不能保证适用范围、空间或主观效果，可以实地核对',()=>{
 for(const s of ['它其实更适合小户型。','它能拉伸视觉宽度。','房间看上去更宽敞。','所有这些都适合所有家庭。'])
  assert.equal(sfUnprovenEffect(s),true,s);
 for(const s of ['是否适合小户型，要看具体情况。','这能拉伸视觉宽度吗？','拿到现场核实。','从上面看两端齐平。'])
  assert.equal(sfUnprovenEffect(s),false,s);
});
test('V2 保留可用段落，完整纠正问题才允许同一委托局部重写',()=>{
 const lines=['甲','这个东西适合所有人。','丙'];
 const revised={script:{lines:['甲','核对轮廓。','丙']},readiness:3,screen:{links:[1,2,3],pending:[]}};
 const ok=(params={},pending=[{line:2}])=>sfCorrectedDraft({lines},{pending},{...revised,...params});
 assert.ok(ok());
 assert.equal(ok({},[]),false);
 assert.equal(ok({},[{line:2},{line:3}]),false);
 assert.equal(ok({readiness:2}),false);
 assert.equal(ok({screen:{links:[1,2],pending:[]}}),false);
 assert.equal(ok({screen:{links:[1,2,3],pending:[{line:1}]}}),false);
 assert.equal(ok({script:{lines:['这个东西','适合所有人！','甲']}}),false);
});

import {sfTakeOptions,sfVisibleCount,sfUnsupportedAxis} from '../sofia-production/studio/screenproof.js';
test('V2 每组分镜对应一稿，保留原编号，拒绝拼接',()=>{
 const a={title:'从侧面看',idea:'形状',shots:['甲。','乙。'].map(caption=>({caption,subject:'试件',visual:'整体入镜'}))};
 const b={title:'从上看',idea:'观察',shots:['丙。','丁。'].map(caption=>({caption,subject:'另一件',visual:'横移'}))};
 const options=sfTakeOptions({takes:[a,b]});
 assert.deepEqual(options.map(o=>o.position),[1,2]);
 assert.deepEqual(options.map(o=>o.draft.lines),[['甲。','乙。'],['丙。','丁。']]);
 assert.equal(sfTakeOptions({takes:[a,b],shots:a.shots}).length,0);
 assert.equal(sfTakeOptions({takes:[a,b,a]}).length,0);
 assert.deepEqual(sfTakeOptions({takes:[{...a,lines:['偷换']},b]}).map(o=>o.position),[2]);
 assert.equal(sfTakeOptions({takes:[{...a,shots:[null,null]}]}).length,0);
});
test('V2 观察视角与画面物件数都需满足可见条件',()=>{
 const top=['从上方看一端向前伸出，另一端较浅'];
 for(const t of ['看它前端高低位置。','一端靠前，高低错落很明显。','这就叫高低差。'])assert.ok(sfUnsupportedAxis(t,top));
 for(const t of ['最左边靠前。','没有明显高低差。','这是高低差吗？'])assert.equal(sfUnsupportedAxis(t,top),false);
 assert.equal(sfUnsupportedAxis('两端不一样高。',['两端有高低差']),false);
 assert.equal(sfVisibleCount('三款产品并排同时展示。'),3);
 assert.equal(sfVisibleCount('俯拍两款产品整体。'),2);
 assert.equal(sfVisibleCount('一起看这两件事。'),1);
 assert.equal(sfVisibleCount('这三款依次看。'),1);
});

import {sfMatchingObservation} from '../sofia-production/studio/screenproof.js';
test('同一实物有多条测量依据时只切换到唯一符合的那一条',()=>{
 const records=['横向展开，宽度大于高度','从上方看，两头向前，整体为弧线'];
 assert.equal(sfMatchingObservation('看两端曲线。',records[0],records),records[1]);
 assert.equal(sfMatchingObservation('看看宽度。',records[1],records),records[0]);
 assert.equal(sfMatchingObservation('看两端曲线。','没测量过',records),'');
 assert.equal(sfMatchingObservation('曲线有多高？',records[0],[...records,'边缘也是弧形']),records[0]);
 assert.equal(sfMatchingObservation('宽度和底脚位置。',records[1],records),records[1]);
 assert.equal(sfMatchingObservation('看两端曲线。',records[0],[records[0]]),records[0]);
});
import {sfSourcePhrase} from '../sofia-production/studio/screenproof.js';
test('V2 口播引用外形时只回显原测量资料，不能倒转方向和混淆物体',()=>{
 const facts=['从上方看，一端向前伸出，另一端较浅','横向展开，宽度大于高度'];
 assert.equal(sfSourcePhrase('从上方看，一端向前伸出。另一端较浅！',facts),facts[0]);
 assert.equal(sfSourcePhrase('一端向前伸出',facts),facts[0]);
 assert.equal(sfSourcePhrase('一端向后伸出',facts),'');
 assert.equal(sfSourcePhrase('伸出',facts),'');
 assert.equal(sfSourcePhrase('宽度小于高度',facts),'');
 assert.equal(sfSourcePhrase('一端向前伸出',[]),'');
 assert.equal(sfSourcePhrase('一端向前伸出',[...facts,'额外一端向前伸出，方向未定']),'');
 assert.equal(sfSourcePhrase(null,facts),'');
 assert.equal(sfUnsupportedAxis('中间最高两边低。',facts),true);
 assert.equal(sfUnsupportedAxis('两头比中间低。',facts),true);
 for(const t of ['左右两端没有高低差。','中间和边缘高度相同。','两侧一样高。','两头不存在任何落差。'])
  assert.equal(sfUnsupportedAxis(t,facts),true,t);
 for(const t of ['不能断言两头没有高低差。','两侧有没有高低差？','前端没有向外突出。'])
  assert.equal(sfUnsupportedAxis(t,facts),false,t);
 assert.equal(sfContraryShape('两端向后收，中间向前凸。',['两端比中间更靠前']),true);
 assert.equal(sfContraryShape('看中间是否靠前。',['两端比中间更靠前']),false);
 for(const t of ['拿起来像握住一团棉花。','这种线条让它坐起来仿佛被包围。','你就能到店里秒选出喜欢的那一款。'])
  assert.ok(sfUnprovenEffect(t),t);
 for(const t of ['前沿看起来像一段弧线。','握起来什么感觉，要自己试试。','看起来软，也不代表用起来感觉轻松。'])
  assert.equal(sfUnprovenEffect(t),false,t);
 assert.equal(sfUnsupportedAxis('从顶上看谁两头翘得高。',facts),true);
 for(const t of ['弧线防磕碰','小巧省空间','这个放在角落好打理','人走路完全不用侧身'])assert.equal(sfUnprovenEffect(t),true,t);
});

test('外观观测不能替客户决定接触感受和适配人群',()=>{
 for(const line of ['穿在身上就贴合你的身形。','踩上去整个人都被温柔包裹。','这是专门给手指长的你准备的。','躺下最放松。','专为老年人设计。','选它准没错。','买这款保证不会后悔。'])
  assert.ok(sfUnprovenEffect(line),line);
 for(const line of ['要不要亲自试试放松的感觉？','看起来更厚。','不代表背起来更轻松。','握在手里舒不舒服，最好自己试。','喜欢曲线可以选这种。','喜欢这款可以到店看看。','不代表买这类就一定不会错。'])
  assert.ok(!sfUnprovenEffect(line),line);
});

import {sfWholeSentence,sfUtteranceCuts} from '../sofia-production/studio/screenproof.js';
test('V2 先成句再适配画幅，不能通过截断文案塞进一镜',()=>{
 for(const tail of ['比','前后','没有','这就','所以才','比中间更'])assert.equal(sfWholeSentence('那边显得比较长，这一头'+tail),false);
 const lines=['请先观察这件物品的边缘，找出最接近自己的一端，再看看它的另一端有没有同样的变化。','再观察下一件。'];
 const cuts=sfUtteranceCuts(lines,C.segment);
 assert.deepEqual(cuts.map(v=>v.sourceLine),[1,1,2]);
 assert.equal(cuts.map(v=>v.caption).join(''),lines.join(''));
 assert.equal(cuts.at(-1).caption,lines[1]);
 assert.ok(cuts.every(v=>v.caption.length<=32));
 const longer=lines.concat(lines,lines);
 assert.equal(sfUtteranceCuts(longer,C.segment).map(v=>v.caption).join(''),longer.join(''));
 assert.equal(sfUtteranceCuts(longer.concat(longer),C.segment),null);
 assert.equal(sfUtteranceCuts(lines,()=>['故意少几个字。']),null);
 assert.equal(sfWholeSentence(lines[0]),true);
});

import {sfEvidenceProgress,sfProjectionOverreach} from '../sofia-production/studio/screenproof.js';
test('独立检查口播和摄影说明。平面测量不支持虚构部件重合或高低差',()=>{
 const facts=['从上方看前沿近似齐平'];
 assert.equal(sfProjectionOverreach('声称框边和门板的投影完全重合。',facts),true);
 assert.equal(sfProjectionOverreach('从俯视图中看出一侧更高。',facts),true);
 assert.equal(sfProjectionOverreach('两端比中间靠前。',facts),false);
 assert.equal(sfProjectionOverreach('两条边并不完全重合。',facts),false);
 assert.equal(sfProjectionOverreach('这两条边完全重合吗？',facts),false);
 assert.equal(sfProjectionOverreach('两条边完全重合。',['两条边完全重合']),false);
 assert.equal(sfUnprovenEffect('这种摆法最省空间。'),true);
 assert.equal(sfUnprovenEffect('只看外形无法判断哪种更省空间。'),false);
});
test('同一款不同观察点可以递进，疑问与回扣不算重复，口播不带栏目标签',()=>{
 const a=['看图片总是弄混？','看前面这条边。','再看后面伸出的部分。','去店里从上方拍张照。'];
 const links=a.map((v,i)=>({line:i+1,subject:'支架',observed:i===2?'背面延伸':'前沿齐平'}));
 const general=sfEvidenceProgress(a,links);
 assert.ok(general>sfEvidenceProgress(a,links.map(r=>({...r,observed:'前沿齐平'}))));
 assert.ok(general>sfEvidenceProgress([...a.slice(0,-1),'结论：肯定是这种。'],links));
 const short=links.slice(0,2);
 assert.ok(sfEvidenceProgress(['认识这个吗？','到店对照一下。'],short)>
  sfEvidenceProgress(['认识这个吗？','一下就能看出来。'],short));
 assert.equal(sfEvidenceProgress(a,[]),0);
 assert.equal(sfEvidenceProgress(a),0);
});
test('俯身观察、俯瞰和单侧深浅使用可见轮廓方向，不干预指定平视',()=>{
 const b=[{x:0,y:0,z:0,w:1390,h:455,d:875}];
 const camera={look:[0,0,240],lens:52,span:1450,pitch:12,azimuth:18};
 const s={view:'wide',motion:'still',move:'slide',camera,visual:'中间开始推近。'};
 for(const caption of ['这次从高处往下看。','俯身看一下。','俯瞰就能发现。','一头深一头浅。','左右两头都向前突出。']){
  assert.ok(sfObserveAngle({...s,caption},b).pitch>=50);
 }
 assert.equal(sfObserveAngle({...s,caption:'一头深一头浅。',visual:'正面平视。'},b).pitch,4);
});

import {fingerprintLayouts} from '../sofia-production/studio/measure.mjs';
test('重复使用装配件时，以实际模型字节匹配可见证据，名称不能替代文件摘要',()=>{
 const one=fingerprintLayouts();
 assert.equal(Object.getPrototypeOf(one),null);
 assert.deepEqual(one,fingerprintLayouts());
 assert.ok(Object.keys(one).length>2);
 for(const [name,sha] of Object.entries(one)){
  assert.ok(name.trim());assert.match(sha,/^[a-f0-9]{64}$/);
 }
 assert.equal(new Set(Object.values(one)).size,Object.keys(one).length);
});

test('仅有单件证据时，优先选讲清适用范围的稿子，不把疑问和否定当结论',()=>{
 const links=[{line:1,subject:'样件甲',observed:'外框连续'},{line:2,subject:'样件乙',observed:'外框中断'}];
 const score=end=>sfEvidenceProgress(['外框有什么差异？',end],links);
 assert.ok(score('图中只要外框中断，就是第二款。')>score('只要外框中断，就是第二款。'));
 assert.ok(score('只要外框中断，就是第二款吗？')>score('只要外框中断，就是第二款。'));
 assert.ok(score('并非只要外框中断，就是第二款。')>score('只要外框中断，就是第二款。'));
});
test('相同物件如提供新依据可以复现，同一套依据连续重复会降低选稿优先级',()=>{
 const lines=['观察边沿。','找到另一件。','对照第一件。','另一件也能看见。'];
 const entries=['平直','折弯','平直','折弯'].map((observed,i)=>({line:i+1,subject:i%2?'样件乙':'样件甲',observed}));
 const newer=structuredClone(entries);newer[3].observed='一侧开口';
 assert.ok(sfEvidenceProgress(lines,newer)>sfEvidenceProgress(lines,entries));
});
