import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sfIndex,sfMotionIntent,sfResolveTransition,sfCastTimeline} from '../sofia-production/studio/shot-library.js';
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
 for(const [key,{max}] of Object.entries(SF_PREFERENCES)){
  assert.equal(sfPreference(key,'中'.repeat(max)).length,max);
  for(const v of ['中'.repeat(max+1),'\u202e隐藏方向','\t',' ','其他'])assert(!sfPreference(key,v));
 }
 assert.deepEqual(sfBriefSlots('请写一条视频，渠道：校园中庭屏幕，目标人群：刚入学的师生'),{platform:'校园中庭屏幕',audience:'刚入学的师生'});
 assert.deepEqual(sfBriefSlots('发在微信视频号'),{platform:'微信视频号'});
 assert.deepEqual(sfBriefSlots('别发在微信视频号'),{});
 for(const val of ['其他','x'.repeat(57),'','<svg>','https://foo.invalid','sk-'+'q'.repeat(21),'13800138000','demo@example.com'])assert.equal(sfPreference('platform',val),'');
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
 assert.equal(C.segment(full,7),null);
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
