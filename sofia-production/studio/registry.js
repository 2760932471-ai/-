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
 const goal=String(choice.goal||'').trim().slice(0,180), audience=sfPreference('audience',choice.audience)||'未指定人群';
 const platform=sfPreference('platform',choice.platform)||'未指定渠道';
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
 const duration=sfPreference('duration',choice.duration)||sfBriefDuration(goal)||sfBriefDuration(source.platform==='brief'?source.excerpt:'');
 const lengthSeconds=parseInt(duration,10);
 return {version:1,skill:'copy.video',...(duration?{duration}:{}),...(lengthSeconds?{lengthSeconds}:{}),source:{id:source.id,revision:source.revision},goal:goal||source.title,platform,audience,
  ...(platform!=='未指定渠道'?{channels:sfChannels(platform)}:{}),
  formula,recommend,reason,recommendReason:why,manual:!!method,series:scene?.series||null,scene,canFilm:!!scene&&!gap,gap,browser};
}

// Delivery preferences are plain text. They never grant a reader or publishing
// capability. The same limits and selectable values are used on both sides.
export const SF_PREFERENCES=Object.freeze({
 platform:{max:180,maxEach:56,options:['抖音','小红书','微信视频号','快手','哔哩哔哩（B站）','微信公众号','微博','知乎','YouTube','TikTok','Instagram Reels','线下门店']},
 duration:{max:16,options:['10 秒','15 秒','20 秒','30 秒','40 秒','45 秒','60 秒','90 秒','由总控决定']},
 audience:{max:120,options:['首次装修的年轻家庭','准备翻新厨房的家庭','正在做全屋定制的业主','小户型住户','有孩子的家庭','与父母同住的家庭','独居青年','租房人群','设计师与装修从业者','门店到访顾客']}
});
// Preserve the original string contract for old approvals and discussion
// records. Split only the channel field, never punctuation in an audience.
export function sfChannels(input){
 if(typeof input!=='string'||input.length>SF_PREFERENCES.platform.max)return [];
 const values=input.normalize('NFC').split(/[、，,；;\n]/u);
 const seen=new Set(),out=[];
 for(const raw of values){
  const part=raw.trim(),k=part.normalize('NFKC').toLowerCase();
  if(!part||part.length>SF_PREFERENCES.platform.maxEach||/^(?:其他|其它|其他渠道|其他人群|自定义)$/u.test(part)||/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\ufeff<>]|(?:https?|file|javascript):|www\.|\b(?:api[_ -]?key|bearer|authorization|password)\b|sk-[a-zA-Z0-9_-]{14,}|\d{11}|[\w.+-]+@[\w-]+\./iu.test(k))return [];
  if(!seen.has(k))out.push(part);
  seen.add(k);
 }
 return out;
}
// Seconds are a production constraint. Never read a sample's run time, a
// shot hold or a reference's length as a request about the new deliverable.
export const SF_LENGTH_HINT='单条视频支持 4–90 秒。可输入整秒或分秒，例如 60 秒、1 分 30 秒，也可以交给总控。';
function sfDurationNumber(input){
 const v=input.normalize('NFKC').trim();
 if(v==='半分钟')return 30;
 // Parse a single duration, never an interval, a clock or two choices.
 const minute=v.match(/^(?:一|1)\s*分钟?\s*(半(?:钟)?|(?:\d{1,2}|[一二三四五六七八九两十]{1,3})\s*秒钟?)?$/u);
 if(minute){
  const rest=minute[1];
  return 60+(!rest?0:rest.startsWith('半')?30:sfDurationNumber(rest));
 }
 const m=v.match(/^(?:(\d{1,3})|([一二三四五六七八九两]?)十([一二三四五六七八九]?)|([一二三四五六七八九两]))\s*(?:秒钟?|s)?$/iu);
 if(!m)return NaN;
 const digit=x=>x==='两'?2:'零一二三四五六七八九'.indexOf(x||'零');
 return m[1]?Number(m[1]):m[4]?digit(m[4]):10*(digit(m[2])||1)+digit(m[3]);
}
export function sfBriefDuration(input){
 const text=String(input||'').normalize('NFKC').replace(/\s+/gu,'');
 const found=new Set();
 for(const part of text.split(/[,。；;!?！？]/u)){
  if(/(?:不要|别做|不超过|至少|最多|参考|示例|原片|缩到|每镜|第.{1,3}镜|片头|开头|片尾|停留|停顿|倒计时|前\d|后\d|[-–~～至到或]\d|[一二三四五六七八九十](?:到|至|或|[-–~～])|\d\.\d)/u.test(part))continue;
  const matches=[...part.matchAll(/(?:\d+|[一二三四五六七八九两十]+)(?:分钟(?:半|(?:\d+|[一二三四五六七八九两十]+)秒钟?)?|分(?:半(?:钟)?|(?:\d+|[一二三四五六七八九两十]+)秒钟?)|秒钟?|s(?![a-z]))|半分钟/giu)];
  if(matches.length!==1)continue;
  const m=matches[0],before=part.slice(0,m.index),after=part.slice(m.index+m[0].length);
  if(!/(?:^$|片长|总长|时长|长度|成片|视频|短片|整条|(?:做|拍|剪|制|出)(?:个|一条|一个)?|一条|控制在|约)(?:为|要|是|大概|约|:)?$/u.test(before)&&
     !/^(?:左右)?(?:的)?(?:短?视频|短片|宣传片|片子|成片)/u.test(after))continue;
  if(/^(?:内|后|前|里|展示|停|讲完|镜头|转场|看完|钟?到)/u.test(after)&&!/^(?:片长|时长|总长)/.test(before))continue;
  found.add(sfPreference('duration',m[0]));
 }
 return found.size===1?[...found][0]:'';
}
export function sfPreference(k,v){
 if(!Object.hasOwn(SF_PREFERENCES,k)||typeof v!=='string'||/[\u0000-\u001f\u007f-\u009f]/.test(v))return '';
 if(k==='platform')return sfChannels(v).join('、');
 if(k==='duration'){
  if(v.length>SF_PREFERENCES.duration.max)return '';
  if(/^(?:由总控决定|总控决定|自动|由你定|不限|你决定|交给总控)$/.test(v.trim()))return '由总控决定';
  const n=sfDurationNumber(v);
  return Number.isInteger(n)&&n>=4&&n<=90?n+' 秒':'';
 }
 const t=v.normalize('NFC').trim();
 if(t.length>SF_PREFERENCES[k].max||/^(?:其他|其它|其他渠道|其他人群|自定义)$/.test(t)||
   /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\ufeff<>]|(?:https?|file|javascript):|www\.|\b(?:api[_ -]?key|bearer|authorization|password)\b|sk-[a-zA-Z0-9_-]{14,}|\d{11}|[\w.+-]+@[\w-]+\./iu.test(t))return '';
 return t;
}
// Only fill slots the user actually specified. A source's publication
// channel is not the destination and past tasks confer no new authority.
export function sfBriefSlots(text){
 text=String(text??'');
 const found={};
 // Join consecutive explicit channel names only. A following instruction,
 // a custom audience or a negated choice is never parsed as another channel.
 const names=[...SF_PREFERENCES.platform.options,'视频号','B站'].sort((a,b)=>b.length-a.length);
 const options=names.map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
 const pair=new RegExp('('+options+')\\s*(?:[，,；;]|以及|还有|和|与|及)\\s*(?=(?:'+options+'))','gu');
 const lists=text.replace(/(?:(?:发布渠道|投放渠道|渠道|平台)\s*(?:[：:]|是|为)\s*|发布到|发布在|投放到|用于|发到|发在)[^。！？\n]+/gu,
  whole=>whole.replace(/^(.*?)(?=[，,；;](?:目标人群|目标用户|目标客户|受众|人群|给|面向|针对)|$)/u,front=>front.replace(pair,'$1、')));
 for(const line of lists.split(/[，,。；;！\n]/)){
  const slot=line.trim().match(/^(发布渠道|投放渠道|渠道|平台|目标人群|目标用户|目标客户|受众|人群)\s*(?:[：:]|是|为)\s*(.+)$/);
  if(!slot)continue;
  const k=/渠道|平台/.test(slot[1])?'platform':'audience';
  (found[k]??=new Set()).add(sfPreference(k,slot[2]));
 }
 if(!found.platform){
  const plural=lists.match(/(?:发布到|发布在|投放到|用于|发到|发在)([^，,。；;！\n]+)/gu)||[];
  if(plural.length===1&&!/(?:不要|不发|先别|改发|或者|还是|渠道未定|暂不|不投放|别发)/.test(text)){
   const explicit=plural[0].replace(/^(?:发布到|发布在|投放到|用于|发到|发在)/,'');
   const parts=sfChannels(explicit);
   if(parts.length>=2&&parts.every(v=>names.includes(v)))found.platform=new Set([parts.join('、')]);
  }
  const channels=names;
  const destinations=channels.filter(v=>['发到','发在','发布到','发布在','投放到','用于'].some(prefix=>text.includes(prefix+v)&&!text.includes('不'+prefix+v)&&!text.includes('别'+prefix+v)&&!text.includes('不要'+prefix+v)));
  if(!found.platform&&destinations.length===1&&!/(?:不要|不发|先别|改发|或者|还是|、|渠道未定|暂不|不投放|别发)/.test(lists))found.platform=new Set(destinations);
 }
 if(!found.audience){
  const group=text.split(/[，,。；;！\n]/).map(x=>x.trim().match(/^(?:主要)?(?:面向|给|针对|做给|拍给)([^，,。；;！\n]{2,100}?)(?:看)?$/)?.[1]).filter(x=>x&&
    !/^(?:我|他|她|我们|大家)(?:$|做|写|拍|来|设计|看|分析|选|准备|推荐|帮)/.test(x)&&!/(?:视频|内容|口播|画面|方案|文案|脚本|素材|分镜|渠道|短片|或者|还是|先别|暂不)/.test(x));
  if(group.length===1&&sfPreference('audience',group[0]))found.audience=new Set(group);
 }
 return Object.fromEntries(Object.entries(found).filter(([,values])=>values.size===1&&![...values].includes('')).map(([k,vs])=>[k,[...vs][0]]));
}

// One copy.video skill. An angle describes what interests the audience.
// A structure describes the order of the story. Neither fixes the shot count.
export const SF_ANGLES=[
 ['conflict','生活矛盾型','从同时发生、互相妨碍的两个生活需求开场，展示谁要让步、为什么，再落到一个可观察的变化。'],
 ['detail','细节洞察型','只跟踪一个常被忽略的小物件或动作，讲清它在哪一刻让人腾不出手，最后回答这个小问题。'],
 ['counter','反常识型','从一句习惯性判断入手，给出一个看得见的反例，说明在哪些条件下应该换个判断。'],
 ['experience','沉浸体验型','用第一人称进入一个具体时刻。用声音、触感、停顿或视线转移讲经历，不列操作清单。'],
 ['design','设计拆解型','从一个使用结果反推结构，按层次或部件讲出设计取舍，说明不同选择各适合谁。']
].map(([id,name,method])=>({id,name,method,origin:'用户提出的创作角度',skillId:'copy.video',version:1}));

// Editorial structures are guidance, never timelines, action tables or
// claims about performance. Keep sfFormula() restricted to the five
// historical rig presets. Source notes and adaptations live in spec 019.
export const SF_STORY_FORMS=[
 ['aida','兴趣到行动','观众刚接触主题','用一个意外细节抓住注意 → 揭开它与眼前选择的关系 → 给一个试法','别用空泛诱惑和催单代替理由。','Buffer · AIDA'],
 ['pas','麻烦从哪来','日常小事反复受阻','还原一处麻烦 → 指出具体代价和原因 → 示范可行的改法','不渲染焦虑，不凭空许诺效果。','Buffer · PAS'],
 ['bab','前后之间','有可核实的变化','给出原状 → 亮出同一条件下的变化 → 补上关键一步','没有前后证据时换一种讲法。','Buffer · BAB'],
 ['fab','细节有什么用','观众想知道一处设计的意义','点出独有细节 → 说明它改变哪一步 → 落到谁该怎样核对','不能从外形推断体验、效果或优劣。','Buffer · FAB'],
 ['scqa','意外卡在哪','日常预期遇到例外','进入熟悉情境 → 引出意外 → 聚焦一个疑问 → 用证据解开','没有矛盾就不编冲突。','Buffer · SCQA'],
 ['tas','两种说法都对吗','面对两种不同判断','先讲一种理由 → 给出反例 → 找到各自成立的条件','不为对比硬凑第二方。','Buffer · TAS'],
 ['proof4p','先给观众看','有可展示的结果','让人看见目标 → 点出要验证什么 → 当场给依据 → 邀请复核','没有证据就不许诺。','Buffer · 4P'],
 ['acca','把误会讲透','概念影响实际判断','指出容易弄错的地方 → 说明原因 → 给出判断依据 → 换个例子自测','不能停在解释名词。','Copyhackers · ACCA'],
 ['quest','替观众追问','不同处境需要不同建议','认出处境 → 说中顾虑 → 解释关键取舍 → 让观众决定下一步','不贴标签，不把人群当结论。','Copyhackers · QUEST'],
 ['star','一件事讲到底','有一条可追溯的经历或过程','跟住一个主角或物件 → 走到转折 → 用结局回答起因','没有记录就不装作亲历。','Copyhackers · Star Story Solution'],
 ['hook','悬念与揭晓','短时间内展示一个发现','开场亮明看点 → 展示最有说服力的细节 → 兑现开头并给出做法','不卖关子拖延答案。','TikTok for Business · 短视频结构改编'],
 ['highlight','亮点前置','关键一幕能独立吸引人','先看最精彩的一刻 → 解释为什么值得看 → 带着新发现再看一次','不假称有留存数据，不重复播报。','YouTube 帮助 · 精彩片段建议改编']
].map(([id,name,summary,instructions,contra,label])=>({
 id,name,summary,instructions,contra,steps:instructions.split(' → '),skillId:'copy.video',version:1,verified:false,
 origin:{type:'reference',label,evidence:'写法参考，未验证本次投放效果'}
}));
export const sfNarrative=id=>SF_STORY_FORMS.find(v=>v.id===id);

// Use the same task-level explanation in the worker and in the discussion.
// Match a quoted cue by absolute offsets in the locked script. Captions
// can be cut or joined between shots. Never guess from a repeated word.
export function sfTurnShot(lines,shots,ref){
 if(!Array.isArray(lines)||!Array.isArray(shots)||!Number.isSafeInteger(ref?.line)||
   ref.line<1||ref.line>lines.length||!lines.every(s=>typeof s==='string')||
   typeof ref.words!=='string'||!ref.words.trim()||
   !shots.every((s,i)=>s?.index===i+1&&typeof s.caption==='string')||
   lines.join('')!==shots.map(s=>s.caption).join(''))return;
 const from=ref.line-1,line=lines[from],local=line.indexOf(ref.words);
 if(local<0||local!==line.lastIndexOf(ref.words))return;
 const start=lines.slice(0,from).join('').length+local,end=start+ref.words.length;
 let offset=0;
 for(const shot of shots){
  const next=offset+shot.caption.length;
  if(offset<=start&&end<=next)return shot.gap?undefined:shot;
  offset=next;
 }
}

// Recommendations apply to an open commission. They do not change
// the legacy production template or grant permission to modify a script.
export function sfGuideIntent(text,choice={},canShowChange=true){
 if(choice.free||choice.storyForm||choice.formula&&!['auto','remodel'].includes(choice.formula)||choice.angle==='experience'&&choice.formula!=='remodel')return null;
 const raw=String(text||'').normalize('NFKC').replace(/\s+/gu,'');
 const negative=/(?:不用|不要|不采用|不想|不套|不按|不走|别用|别按|别套|排除|拒绝)[^，,。！？!?；;]{0,13}(?:六步|拆装|改造)/u.test(raw);
 const want=raw.replace(/(?:不用|不要|不想|不做|别做|不需要|不采用|别用|拒绝|排除)[^，,。！？!?；;]{0,24}/gu,'');
 const explicit=choice.formula==='remodel'||!negative&&/家居改造六步|改造六步(?:法|流程)|(?:用|按|采用)六步(?:法|改造)/u.test(want);
 if(!explicit&&(!/避坑|防踩(?:坑|雷)|避雷|别踩(?:坑|雷)|少踩坑|躲坑|避开.{0,5}(?:误区|坑)|防翻车/u.test(want)||
   /沉浸|氛围短片|情节|微电影|故事|自由叙事|倒叙|效果倒叙|使用动线|双方案对比|反转短剧/u.test(want)))return null;
 const staticOnly=/(?:不(?:用|要|做|需要)|别)(?:拍|做)?(?:演示|演动作|展示动作)|只(?:拍|要|做|展示|讲)(?:静态|静物|外形)/u.test(raw);
 const retail=/选购|购买|怎么买|买前|下单前|怎么选|挑选|选款|辨别|分辨|选材|清单|自测|只(?:看|讲|拍|展示)|不(?:要|用|做)演示|静态|静物/u.test(want);
 const short=choice.lengthSeconds>0&&choice.lengthSeconds<12;
 const change=explicit||!negative&&!staticOnly&&!short&&canShowChange&&(!retail||/改造|重做|重新布置|换个摆法|调整布局/u.test(want));
 const reason=change?'从一个日常麻烦讲起，改一处，再用同一个动作检查效果。':
  negative?'按要求省去改造过程，给出可以现场核对的办法。':
  staticOnly?'按要求只展示外形，指出现场可以核对的细节。':
  short?'片子较短，集中讲一个容易漏掉的检查。':
  !canShowChange?'现有模型可展示外形，适合指出现场该检查的位置。':
  '重点是选之前怎样辨别，先指出容易漏看的地方，再给出具体检查方法。';
 return {version:1,preferred:change?'remodel':'check',reason,...(negative?{exclude:'remodel'}:{}),
  ...(explicit?{explicit:true}:{}),...(short?{compact:true}:{})};
}

export function sfProductNotice(v,proposed=true){
 if(!v)return '';
 if(v.problem==='conflict')return '「'+v.asked+'」与指定系列不一致。请改选对应系列或调整委托中的产品名。';
 if(v.problem==='ambiguous')return '「'+v.asked+'」可能指多件产品。请指定系列或完整产品名。';
 if(v.problem)return '没有找到「'+v.asked+'」对应的产品。请改选系列或核对资产库里的名称。';
 if(v.match==='near'){
  const subject=v.products?.length?v.products.map(r=>r.name).join('、'):(v.count+' 件可选');
  return '「'+v.asked+'」最接近库内的 '+v.series+'。'+(proposed?'本次拟用 ':'本次选用 ')+v.series+' · '+subject+(proposed?'，可改选。':'。');
 }
 if(v.products?.length)return '指定产品　'+v.products.map(r=>r.name).join('、')+(v.series?' · '+v.series:'');
 return '选用 '+v.series+' 系列 · '+v.count+' 件可选';
}

export function sfReviewNote(j){
 const s=j.taskStatus,d=j.editorial;
 if(!s)return '';
 if(j.correction&&s.code==='unsupported'){
  const {selection:v,used,available}=j.correction;
  const wanted=v.match==='near'?'委托里的「'+v.asked+'」最接近库内的 '+v.series:v.products.length?'指定的是'+v.products.map(p=>p.name).join('、'):'指定的是 '+v.series+' 系列';
  return wanted+'。原稿却选了 '+used.map(p=>p.series+' 的「'+p.name+'」').join('、')+'，画面没通过检查。原稿和回执都已保留。'+
   (available?'可沿用原委托、渠道、人群和时长重新策划。查看新计划不收费。':'');
 }
 if(s.canRebuild)return '我会沿用已确认的口播，重新选择能拍出来的画面，并核对前后镜。你不用修改参数，也不会增加调用。';
 if(s.code==='unsupported'&&j.assist?.reading){
  const note=d?.consult?d.message:'我已核对分镜和可用资产，保留定稿。';
  return note+' '+j.assist.cause+'。字幕与口播已单独排好，可以先试听。原任务没有进入渲染。';
 }
 if(s.code==='unsupported'&&d?.consult)return d.message;
 if(s.code==='unsupported'&&d?.replan?.gaps?.length){
  const steps=[...new Set(d.replan.gaps.map(g=>g.index))].sort((a,b)=>a-b);
  const voice=steps.map(k=>d.screen?.links?.find(l=>l.line===k)?.anchor).filter(Boolean);
  const where=voice.length?'「'+voice[0]+'」':'第 '+steps[0]+' 镜的内容';
  return '原稿已保存。换过构图和拍法后，现有素材仍不能准确展示'+where+'。我没有改动定稿，也没有追加费用。'+
   '如果接受改动口播，可以告诉我想保留的重点。具体检查记录在执行步骤里。';
 }
 return s.detail;
}
