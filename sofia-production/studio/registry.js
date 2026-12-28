// One registry for the employee, director, catalogue and task form. These are
// construction constraints. No finished lines or timing tracks are stored here.
export const SF_SKILLS = [
 ['remodel','家居改造六步','适合拆解旧方案，展示重新搭建后的实际操作。','从日常的一个小麻烦出发。保留原来有用的部分，用同一个动作在改造前后各验证一次。',
  ['传统方案','暴露痛点','拆除旧方案','逐步搭建新方案','动画验证功能','展示最终效果'],
  [['old'],['obstruct'],['remove'],['install'],['test'],['after']]],
 ['result','效果倒叙','适合开头直接呈现价值，随后倒叙。','以结果动作开场，回到旧场景定位原因，最后回到同一机位验证变化。',
  ['结果前置','回看原状','定位原因','替换设计','复验并收尾'],
  [['test','after'],['old'],['obstruct'],['convert'],['test','after']]],
 ['compare','双方案对比','适合让两种不同的做法接受同一次测试。','不靠空泛的形容词。先明确测试动作，比较两次操作路径，再给出适用条件。',
  ['明确测试','方案甲实测','方案乙实测','适用条件'],
  [['old'],['obstruct'],['test'],['after']]],
 ['route','使用动线','适合用生活动线串起三维细节。','以使用者的真实顺序带出设计。从取用到归位，每一镜只解决一件事。',
  ['进入场景','准备取用','执行动作','物品归位','回看动线'],
  [['after'],['extend'],['lift'],['return'],['after']]],
 ['check','自测清单','适合把尺寸选择变成观众能照做的测试。','提出一个常见误区。把静态、活动范围、取放、复位按检查顺序组织起来，清楚指出实测边界。',
  ['提出问题','检查静态摆放','试活动空间','检验取放','复位检查','给出清单'],
  [['obstruct'],['old'],['extend'],['lift'],['return'],['after']]]
].map(([id,name,summary,instructions,steps,actions])=>({id,name,summary,instructions,steps,actions,version:1,skillId:'copy.video',verified:false,
 origin:id==='remodel'
  ?{type:'user',label:'用户在 P7 提出的六步流程',evidence:'咖啡角做过内部试片，投放效果未验证',quote:steps.join(' → ')}
  :{type:'hypothesis',label:'项目内部创作假设',evidence:'暂无可追溯的视频、账号或研究，投放效果未验证',quote:null},
 observedAt:null,examples:[],contra:({remodel:'没有拆装步骤时避免硬套六步。',result:'结果无法从画面看清时，先交代问题。',compare:'改变视角或比例会让对照失真。',route:'动作先后无关时不必强加动线。',check:'未经核准的尺寸不能充当验收标准。'})[id]
}));
export const SF_SCENES = {
 coffee:{id:'coffee',name:'餐边柜 · 咖啡角',match:'咖啡(?:角|机|台|区)|水箱.{0,8}(?:上提|取出|换水)|餐边柜.{0,12}(?:加水|冲泡|咖啡)',object:'咖啡机和可上提的水箱',old:'机身置于固定台面上方的矮搁板下',obstruction:'水箱上提时被搁板挡住',fix:'保留搁板，撤去固定垫板，依次装滑轨与拉出式置机托板，咖啡机随托板拉出后再上提水箱',part:'水箱',carrier:'置机托板'},
 wardrobe:{id:'wardrobe',name:'衣柜 · 抽屉分格',match:'衣柜抽屉|首饰抽屉|衣帽间.*分格',object:'衣柜抽屉与叠放的配饰盒',old:'盒子堆叠在没有分隔的抽屉里',obstruction:'下层的盒子被上层压住，不能直接向上取出',fix:'取走叠放的盒子，再为抽屉安装分格，每格平放一个配饰盒，拉开抽屉后可单独提取',part:'配饰盒',carrier:'分格抽屉'}
};

export function sfAction(scene,action){
 if(!scene)return '针对本条素材原创合乎物理的拍摄动作';
 if(scene.rebuilt)return scene.motions[action]||null;
 const {old,obstruction,fix,part,carrier,id}=scene;
 return ({old,obstruct:obstruction,remove:id==='coffee'?'移开咖啡机、移走固定垫板':'移开叠放的配饰盒',install:fix.split('，').slice(1,-1).join('，')+'，放回物品',convert:fix,test:'拉出'+carrier+'，向上取走'+part+'，放回并归位',extend:'向外拉出'+carrier,lift:'提起'+part,return:'放回'+part+'，推回'+carrier,after:'改造后的整体近景和使用空间'})[action];
}

// A reconstructed demonstration must never authorize the old product file.
// Each brief identifies a question and a motion envelope, not a script.
export const SF_SERIES=[
 ['ROYAL','Royal 皇家','royal','皇家|royal|拉开餐椅|餐椅.{0,12}(?:岛台|通道)|岛台.{0,12}餐椅',
  ['ROYAL.I01','ROYAL.T01','ROYAL.S01','ROYAL.K01'],'餐椅拉开以后，去岛台的路还通吗？','compare',
  '石纹岛台、双片支撑餐桌、环抱餐椅与深木高柜','桌椅收拢，岛台旁保留一条可见的通道','椅背拉出会占用这条路',
  '镜头固定，桌与岛台不动。比较同一把椅子收拢和拉开后留下的空间，不给净宽结论。','餐椅贴地连续向外滑动','椅背停在展开位置，观察通道','同一把椅子沿原路收回','餐椅|餐桌|岛台|餐厨|通道|皇家|royal'],
 ['FAYVEN','Fayven Master','fayven','fayven|联动储物|双门高柜|门篮',
  ['FAYVEN.X01'],'双门同时打开时，门篮怎样跟着移动？','result',
  '双列高柜、左右门与门篮','双门合拢，储物篮收在柜内','要看见门篮展开后占的地方',
  '左右门同帧起止，门篮固定在对应门板上。仅观察示意模型的开合。','两扇门同步向外转开','保持双门展开，查看篮筐与柜身的关系','门篮随左右门同步合拢','双门|高柜|门篮|联动|fayven'],
 ['CALE','卡乐','cale','卡乐|\\bcale\\b|梳妆.{0,10}(?:抽屉|床尾)|床尾.{0,8}抽屉',
  ['CALE.W01'],'床尾放梳妆台，抽屉能不能顺手拉开？','check',
  '衣柜、梳妆抽屉、床尾','抽屉收拢，床尾在对面','抽屉和床尾会占用同一段空间',
  '抽屉拉到一半停顿，再全开，观察床尾相对距离并复位。','梳妆抽屉沿滑轨拉开一半并停顿','再全开，保持床尾在画面内','抽屉沿滑轨收回','抽屉|床尾|梳妆|卡乐|\\bcale\\b'],
 ['NINI','NINI','nini','nini|首饰中岛|首饰盘|珍珠托盘',
  ['NINI.I01','NINI.P01'],'首饰盘从中岛拿起来，放回去顺手吗？','route',
  '首饰中岛、珍珠首饰盘','首饰盘平放在中岛台面上','取放时需要看清托盘边缘和放置位置',
  '整盘垂直提起、短暂停留再放回。首饰始终由盘面承托。','珍珠与托盘一起提离台面','展示托盘与台面的相对位置','原位落稳，不穿过台面','托盘|首饰|珍珠|nini'],
 ['NOAH','诺亚','noah','诺亚|noah|双头咖啡机',
  ['NOAH.C01','NOAH.X03'],'咖啡机摆上餐边柜，杯子放哪里？','route',
  '餐边柜、双头咖啡机和杯子','咖啡机与杯子在柜面上','摆放关系容易被正面视角遮住',
  '机器与柜体不动，镜头同轴侧移展示杯子和操作面。水箱结构未核实，不拍提取。','相机同侧缓缓横移','观察杯位与柜面留空，物件保持静止','镜头沿原路复位','咖啡|餐边柜|杯子|诺亚|noah']
].map(([series,name,id,match,assets,question,recommend,object,old,obstruction,fix,extend,lift,back,subject])=>({
 series,name,id,match,assets,question,recommend,object,old,obstruction,fix,subject,rebuilt:true,revision:'demo-1',
 motions:{old,obstruct:old+'。'+obstruction,convert:extend+'，'+lift+'，'+back,
  test:extend+'，'+lift+(id==='royal'?'，保持拉开':'，'+back),after:id==='royal'?'保持当前椅子位置，观察剩余空间':'保持当前状态，展示整体关系',
  extend,lift,return:back}
}));
export const SF_BRIEFS=SF_SERIES.map(s=>({id:'studio-'+s.id,title:s.question,excerpt:s.old+'。'+s.obstruction+'。',angle:s.fix,
 rights:'仅供内部动作示意',platform:'内部选题',origin:'studio',usable:true,scene:s.id,revision:1}));
export function sfFormula(id){
 return SF_SKILLS.find(f=>f.id===String(id).replace(/^script\./,''))||null;
}
export function sfScene(source){
 const s=[source.title,source.excerpt,source.angle].join(' ');
 const preset=SF_SERIES.find(item=>source.id==='studio-'+item.id);
 if(preset)return preset;
 return [...SF_SERIES,...Object.values(SF_SCENES)].find(v=>new RegExp(v.match,'i').test(s))||null;
}
export function sfAssetList(inventory){
 return inventory.map(({id,name,series,kind})=>{
  const template=SF_SERIES.find(r=>r.assets.includes(id));
  return {id,name,series,kind,original:'缺原件',rights:'仅内部预览',template:template?.id||null,revision:template?.revision||null};
 });
}
function sfRecommend(text,scene){
 if(/先看效果|倒叙|先看结果/.test(text))return ['result','先把结果给观众看，再回到原位置解释原因。'];
 if(/对照|两种|前后对比|哪种|通道|路还通|剩多少/.test(text))return ['compare','需要比较同一空间的两种状态，保持机位和比例才看得清。'];
 if(/清单|自测|下单前|怎么检查/.test(text))return ['check','问题可以拆成几个观众自己能做的检查。'];
 if(/路径|动线|取放顺序/.test(text))return ['route','按实际取用、停留和复位的顺序展示。'];
 if(scene?.recommend)return [scene.recommend,scene.obstruction+'，'+sfFormula(scene.recommend).summary];
 if(/改造|换装|拆掉|重做/.test(text)||scene)return ['remodel','素材包含原有阻碍和可以拆开讲的改造过程。'];
 return ['check','先整理素材里能核对的细节，避免补写未经证实的效果。'];
}
export function sfPlan(source,choice={}){
 const goal=String(choice.goal||'').trim().slice(0,180), audience=String(choice.audience||'').trim().slice(0,48)||'正在做家居决策的用户';
 const platform=['抖音','小红书'].includes(choice.platform)?choice.platform:'抖音';
 const summary=[source.title,source.excerpt,source.angle].join(' ');
 const detected=sfScene(source),requested=choice.series,target=goal?sfScene({title:goal}):null;
 const scene=(!requested||requested==='auto')?detected:SF_SERIES.find(v=>v.series===requested)||null;
 const [recommend,why]=sfRecommend(goal+' '+source.title,scene);
 const method=sfFormula(choice.formula);
 const formula=method?.id||recommend;
 const reason=method?'沿用你手选的「'+method.name+'」。'+method.summary:why;
 let gap='';
 if(scene&&target&&target.id!==scene.id&&!(scene.id==='noah'&&target.id==='coffee'))gap='创作要求和选题所属的场景不一致。请核对素材或仅写脚本。';
 else if(!scene)gap='未匹配到对应题材的场景，可先出脚本与拍摄建议。';
 else if(scene.rebuilt){
  if(detected?.id!==scene.id&&!new RegExp(scene.subject,'i').test(summary))gap='素材和所选系列的可用动作不一致，请改选题或仅写脚本。';
  else if(detected?.rebuilt&&detected.id!==scene.id)gap='题材与当前系列不匹配，请确认选题，不能替换原系列。';
  else if(!new RegExp(({royal:'餐椅|椅背|餐桌|通道|落座',fayven:'高柜|门篮|双门|柜门',cale:'梳妆|抽屉|床尾',nini:'珠宝|珍珠|首饰|托盘',noah:'咖啡|操作面|杯位|杯子'})[scene.id]).test(goal+' '+summary))gap='当前系列未验证这件家具的动作，仅可建议分镜。';
  else if(formula==='remodel')gap='该系列尚无拆装动作，可更换公式或只交分镜。';
  else if(scene.id==='noah'&&/水箱|换水|加水|托板/.test(goal+(source.id==='studio-noah'?'':summary)))gap='诺亚咖啡机水箱的独立运动尚未核实，仅支持摆放展示。';
  else if(/实测|毫米|真实尺寸|(?:承诺|保证|标准|确认|实际|检测|测量).{0,4}(?:净宽|尺寸|通行)|符合规范|原件|原版模型/.test(goal))gap='缺少原始模型或已核尺寸。可先交分镜，不能用示意模型作实测。';
 }
 const need=choice.lookup===true||/最新|最近|原文|核实|求证|查证|出处|热榜|官网|近期|实测|参数|核对/.test(goal)||!(source.excerpt||source.angle);
 const question=need?(goal||'核实当前素材的原文和可见产品信息'):'现有摘录足以规划结构示意';
 const mode=need?((choice.url||source.url)?'read':'missing'):'reuse';
 const browser={mode,question,reason:({reuse:'已授权摘录足以写作，本次不访问网页。',missing:'缺公开详情链接。可补充已授权原文，或保留缺口，仅按现有材料写稿。',read:'只核对这一条公开详情页的可见正文，不推断视频节奏或投放数据。'})[mode]};
 return {version:1,skill:'copy.video',source:{id:source.id,revision:source.revision},goal:goal||source.title,platform,audience,
  formula,recommend,reason,recommendReason:why,manual:!!method,series:scene?.series||null,scene,canFilm:!!scene&&!gap,gap,browser};
}
