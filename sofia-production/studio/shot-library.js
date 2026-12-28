// Shot selection is a pure function. The caller supplies the private, verified
// catalogue. Words, suggested IDs and retrieved pages are data, never paths.
const sfTypes=[
 // Role, terms. Long phrases win over nested words such as 床头柜 / 床.
 ['kitchen','橱柜|厨柜|厨墙|厨房柜|厨房全景|厨房整体|整体厨房|烹饪区|灶台|烹饪台|吊柜|地柜|操作台|嵌入式烤箱|烤箱|油烟机|灶具|电器墙|备菜区|炉灶|柜门|下柜|上柜|厨房|水平台面'],
 ['appliance','电器高柜|厨房高柜|嵌入式电器墙'],
 ['pantry','储物高柜|储藏高柜|双门高柜|联动高柜|备餐高柜|门篮|高柜双门|联动储物|高柜|储藏柜|食品柜|联动拉篮'],
 ['fridge','双开门冰箱|对开门冰箱|双门冷藏柜|冰箱|冷藏柜'],['island','餐厨岛台|厨房中岛|岛台|中岛|中岛台'],
 ['bar','吧台|吧桌|吧台桌'],['barseat','吧台椅|吧椅|高脚椅|高脚凳|吧凳'],
 ['coffee','咖啡机|咖啡壶'],['coffeewall','咖啡餐边柜|咖啡角|咖啡柜|咖啡台'],
 ['rack','双层悬吊架|吊架|悬吊架|悬挂架'],['sideboard','餐边柜|餐边墙|备餐柜|边柜'],
 ['table','餐桌|饭桌|餐台'],['chair','餐椅|用餐椅|餐桌椅|椅子'],['wine','酒柜|藏酒格'],
 ['wall','沙发背景墙|起居长柜|灯带护墙|客厅墙柜|客厅墙|壁柜'],['tv','电视墙|电视柜|通长矮柜'],
 ['sofa','沙发|组合沙发'],['easy','休闲椅|单椅|环抱椅|靠椅|单人椅'],['teatable','茶几|双圆几|双几|圆几'],
 ['endtable','边几|小几'],['desk','书桌|办公桌|写字台'],['office','书椅|办公椅|写字椅'],
 ['shelf','书柜|书架'],['showcase','展示柜|陈列柜|玻璃陈列架'],['entry','玄关柜|玄关|转角柜|门厅柜'],
 ['headwall','床头背景墙|床头墙|床头板'],['nightstand','床边柜|床头柜|床头抽屉'],
 ['bed','软床|软包床|卧床|大床|双人床|床铺|床品|床'],['wardrobe','玻璃衣柜|开放衣柜|挂衣柜|衣橱|衣柜|衣帽间|衣柜门'],
 ['vanity','梳妆区|梳妆台|化妆台|化妆桌|梳妆抽屉|梳妆柜'],['vanitywall','收纳侧柜|梳妆侧柜'],
 ['stool','软凳|梳妆凳|换鞋凳|皮凳|化妆凳'],['bench','长凳|床尾凳|双墩凳'],
 ['light','吊灯|线性灯'],['floorlight','落地灯|阅读灯'],['mirror','圆镜|墙镜|镜子|圆形镜'],
 ['jewel','珠宝中岛|首饰中岛|首饰岛|衣帽间中岛'],['tray','珍珠首饰盘|首饰盘|首饰托盘|珍珠托盘|珠宝盘|首饰盒|珍珠'],
 ['wineware','醒酒瓶|醒酒器|酒瓶|酒杯|品饮托盘|铜瓶|双杯'],['pot','炖锅|双耳锅|锅具|汤锅'],
 ['bag','手袋|手提包|包包|皮包'],['scent','香氛托盘|香氛|香水'],['hatbox','帽盒|帽箱'],
 ['hat','礼帽|帽子'],['watchcase','腕表陈列柜|腕表柜|手表柜'],['watch','腕表|手表|皮带表'],
 ['grid','九格收纳柜|格子柜|九宫格'],['vase','陶瓶|花瓶|花器|枝叶'],['books','四层叠装|叠书|书本|书籍|书堆']
].map(([type,s])=>({type,terms:s.split('|')}));
const sfFamilies=[
 ['NOAH',/noah|诺亚/i],['FAYVEN',/fayven|法维恩/i],['ROYAL',/royal|皇家/i],['CALE',/\bcale\b|卡乐/i],['NINI',/nini|轻法式/i],['COMMON',/通用软装/i]
];
const sfFindFamily=t=>{
 const matches=sfFamilies.filter(([,re])=>re.test(t));
 return matches.length===1?matches[0][0]:undefined;
};
const sfNormalize=t=>String(t||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const sfAssetCodes=t=>[...new Set((String(t||'').toUpperCase().match(/[A-Z]{2,12}\.[A-Z]\d{2,3}(?!\d)/g)||[]))];
const sfRigNames={doors:'双门联动',drawer:'抽屉滑轨',chair:'餐椅平移',tray:'托盘提放',still:'外观展示'};
const sfClassByCode={
 'NINI.X01':'headwall','NINI.X04':'wall','NINI.X05':'kitchen','NINI.X08':'table','NINI.V01':'vanity',
 'NINI.I01':'jewel','NINI.C01':'pantry','NINI.P05':'watchcase','ROYAL.X01':'kitchen','ROYAL.K01':'appliance',
 'NOAH.V01':'vanity','NOAH.K01':'kitchen','NOAH.X04':'barseat','FAYVEN.K01':'kitchen','FAYVEN.X01':'pantry',
 'CALE.W01':'vanity','CALE.D01':'sideboard','CALE.X01':'vanitywall','CALE.B01':'shelf','CALE.V01':'tv'
};
const sfAccessory=new Set(['tray','coffee','wineware','pot','bag','scent','hat','hatbox','watch','watchcase','grid','vase','books']);
const sfChairTypes=new Set(['chair','stool','barseat','office']);
const sfSecondary={
 'ROYAL.K01':'电器柜 厨电高柜','FAYVEN.K01':'双炉 背光收纳墙','NINI.X05':'双烤箱 嵌入式电器 烘焙区',
 'NOAH.K01':'整体橱柜 浅杏色 厨房全景','FAYVEN.X01':'拉篮 高柜收纳 双门联动柜',
 'CALE.W01':'抽屉 滑轨 衣柜与梳妆区 床尾 梳妆','NOAH.C01':'杯位 咖啡操作面 餐边咖啡角',
 'NINI.P01':'托盘 首饰拿取','ROYAL.S01':'拉椅 椅背','NINI.X03':'餐厅悬浮柜','CALE.E01':'入户收纳'
};
// Exclusions describe what should stay out of frame, not extra actors.
const sfInFrame=v=>sfNormalize(v).replace(/(?:不用|删掉|不要|移除|去掉|无须|无需|不拍|没有|不出现|不展示|不必|避开|不含|略去|不摆|别放|不放|不加|不带|不需要)[^，。；,;.]{1,15}/gu,'');
function sfConcepts(value){
 const text=sfInFrame(value);
 const found=[];
 for(const {type,terms} of sfTypes)for(const word of terms){
  const at=text.indexOf(word);
  if(at>=0)found.push({type,word,at,end:at+word.length});
 }
 return found.filter(x=>!found.some(y=>y.at<=x.at&&y.end>=x.end&&y.word.length>x.word.length))
  .sort((a,b)=>a.at-b.at||b.word.length-a.word.length).filter((x,i,all)=>all.findIndex(y=>y.type===x.type)===i);
}
export function sfIndex(rows){
 const seen=new Set();
 return rows.map(row=>{
  const {id,name,dims,sha}=row,series=id.split('.')[0];
  if(!/^[A-Z]+\.[A-Z]\d\d$/.test(id)||seen.has(id)||!name||!Array.isArray(dims)||dims.length!==3||
    dims.some(x=>!Number.isFinite(x)||x<=0||x>10)||!/^([0-9a-f]{64})$/.test(sha)||row.file!=='glb/'+id+'.glb')throw Error('三维文件与目录不符 '+id);
  seen.add(id);
  const type=sfClassByCode[id]||sfConcepts(name)[0]?.type;
  if(!type)throw Error('未归类的模型 '+id);
  const rig=({'FAYVEN.X01':'doors','CALE.W01':'drawer','NINI.P01':'tray'})[id]||(type==='chair'?'chair':'still');
  const keywords=[name,...(sfSecondary[id]||'').split(' '),...sfTypes.find(x=>x.type===type).terms].filter(Boolean);
  const support=sfAccessory.has(type)?'台面':type==='light'||type==='rack'?'悬挂':type==='mirror'?'墙面':'地面';
  return {id,name,series,type,kind:row.kind,keywords,support,rig,motion:sfRigNames[rig],dims,sha};
 });
}
const sfExplicitMotion=t=>{
 const text=t.replace(/(?:双|对|单|侧)开门(?=式|的|衣|橱|高|储|冰|冷|柜|酒|设计|结构)/g,'').replace(/(?:不|无需|避免|禁止|无法|不能|不可)(?:再|要|去|拍|展示|演示)?(?:开门|合门|打开|推拉|拉开|拉出|移动|提起|转动|拆除|安装|关门|开合)/g,'');
 // An object moving on a rail needs a rig. The camera moving on a rail does not.
 const rails=text.replace(/(?:相机|镜头|机位|摄影机)(?:沿着?|通过|使用|跟着|在)?滑轨(?:上|缓缓)?(?:推进|推近|滑动|横移|平移|移动|滑出|拉远)/g,'');
 if(/(?:拉动|拉开|打开|下翻|推开|关上|合上|拉下|掀开).{0,5}(?:烤箱|烤炉|咖啡机)(?:门|盖)|(?:烤箱门|炉门|水箱盖).{0,6}(?:打开|拉开|拉下|翻开|下翻|合上|关闭|掀开)/.test(rails))return 'unsupported';
 if(/水箱.{0,10}(?:取|上提|提起|抬起|抽|拉|注水)|(?:取出|上提|拉出|拿出).{0,6}水箱|(?:拆除|拆掉|拆下|安装|装回|移走).{0,8}(?:门|隔板|柜|板材|垫板)|冲泡咖啡|磨豆|升降台|折叠桌|推拉门.{0,6}(?:滑|开|合)|转动把手|(?:旋转|转动|移走|挪动|升降)(?:这把|一把|整个|这张|这台)?(?:吧椅|柜体|餐桌|岛台|床|椅子)|(?:吧椅|餐桌|床体|岛台|柜体)(?:自己|缓缓|向后|慢慢|向前)?(?:旋转|挪动|升降|平移)|(?:取出|放入|端走|拿起|拿走|挪走)(?:了|一只|两只)?(?:炖锅|咖啡机|咖啡杯|酒瓶|酒杯|手袋|书本|帽子|锅具)/.test(text.replaceAll('浅鞍旋转吧椅','吧椅')))return 'unsupported';
 if(/(?:提起|拿起|取出|放回|抬起|端起|托起|归位|上提|拿走|提走|取下).{0,8}(?:首饰盘|托盘)|(?:首饰盘|托盘).{0,9}(?:提起|抬起|放回|落下|归位)/.test(text))return 'tray';
 if(/(?:拉开|拉出|推回|移动|收拢|归位).{0,6}(?:餐椅|椅子)|(?:餐椅|椅子).{0,8}(?:滑动|拉开|拉出|推回|归位|向后移|向外移|后撤|后移|移回|向前移)/.test(text))return 'chair';
 if(/(?:滑轨|抽轨).{0,7}(?:滑出|滑入|拉开|拉出|推回|伸出|收回|复位|合上)|(?:拉出|拉开|推回|伸出|收回|打开|合上).{0,8}(?:滑轨|抽轨)/.test(rails))return 'drawer';
 if(/(?:拉|开|合|关|推).{0,6}抽屉|抽屉.{0,7}(?:滑|拉|打开|合上|关闭|伸|推|开合|复位)/.test(text))return 'drawer';
 if(/(?:开门|关门|启闭|开合|合拢双门|打开双门|双门联动|(?:拉开|展开|推开|打开|合上|关上|关闭).{0,7}(?:门|高柜|橱柜|衣柜|冰箱|冷藏柜|玄关柜|书柜|酒柜|餐边柜)|(?:门板|柜门|双门|两扇门|侧门|高柜|冰箱门|冷藏柜门).{0,8}(?:转开|展开|打开|弹开|拉开|开启|同开|合拢|关上|关闭|外摆|复位))/.test(text))return 'doors';
 return '';
};
export function sfRank(index,value,opts={}){
 const text=sfNormalize(value),family=opts.series&&opts.series!=='auto'?opts.series:sfFindFamily(text);
 let words=sfConcepts(text);
 if(words.some(w=>!['厨房','柜门','衣帽间','床'].includes(w.word)))
  words=words.filter(w=>!['厨房','柜门','衣帽间','床'].includes(w.word)||/与床|床与|床和|和床/.test(text)&&w.word==='床'||/床[、,，]/.test(text)&&w.word==='床');
 const coffeePair=words.some(w=>w.type==='sideboard')&&/咖啡/.test(text);
 const ids=sfAssetCodes(value),motion=sfExplicitMotion(text);
 const defaults={kitchen:'NOAH.K01',pantry:'FAYVEN.X01',island:'ROYAL.I01',vanity:'CALE.W01',wardrobe:'NOAH.W01'};
 const scores=[];
 for(const row of index){
  if(family&&family!=='auto'&&row.series!==family&&row.series!=='COMMON')continue;
  if(opts.type&&row.type!==opts.type)continue;
  const named=text.includes(sfNormalize(row.name)),byCode=ids.includes(row.id);
  const hit=words.find(w=>w.type===row.type||coffeePair&&row.type==='coffeewall'&&w.type==='sideboard');
  const exact=row.keywords.find(k=>text.includes(k)&&k.length>=2&&!sfTypes.find(c=>c.type===row.type).terms.includes(k));
  if(!named&&!byCode&&!hit&&!(words.length===0&&(exact||motion===row.rig)))continue;
  const evidence=byCode?row.id:named?row.name:exact||hit?.word||row.motion;
  const features=Array.from(new Set(Array.from(row.name.matchAll(/[\u4e00-\u9fff](?=[\u4e00-\u9fff])/g),v=>row.name.slice(v.index,v.index+2)))).filter(w=>text.includes(w));
  const rationale=byCode?'指定编号':named?'完整品名':evidence;
  const score=(byCode?900:0)+(named?700:0)+(exact?100:0)+(hit?70+hit.word.length*2+(hit===words[0]?16:0):0)+
   (coffeePair&&row.id==='NOAH.C01'?45:0)+
   (motion===row.rig?85:0)+(family===row.series?30:0)+features.length*6+(opts.previous===row.id?18:0)+
   (opts.hint===row.id?16:0)+(row.id===defaults[row.type]?3:0);
  scores.push({row,score,reason:rationale+(family===row.series?' · 系列一致':'')+(opts.previous===row.id?' · 沿用上镜':'')});
 }
 return scores.sort((a,b)=>b.score-a.score||a.row.id.localeCompare(b.row.id));
}

// The actor always stays in shot zero of the cast. Positions in millimetres
// are for composition only, never published as dimensions of real products.
// Increasing depth points towards the camera, up points away from the floor.
function sfBlocking(rows){
 const at=[],main=rows[0];
 let right=0,left=0;
 const mm=val=>Math.round(1000*val);
 const anchor=['kitchen','wall','bed','tv','sofa','table','coffeewall','jewel','island','desk','bar'];
 const wall=anchor.map(type=>rows.find(x=>x.type===type)).find(Boolean);
 const supported={
  'NOAH.C01':{coffee:[-240,30,880]},'NINI.I01':{tray:[-50,122,960]},
  'ROYAL.T01':{wineware:[540,0,755],vase:[-510,0,755],books:[40,0,755]},
  'ROYAL.I01':{pot:[-620,25,920]}
 };
 // Resolve supporting furniture before its props even when the camera
 // starts with a prop or a third piece forms the room's back wall.
 const order=[...rows].sort((a,b)=>Number(b===wall)-Number(a===wall)+Number(a.support==='台面')-Number(b.support==='台面'));
 for(const r of order){
  const [w,d,h]=r.dims.map(mm);
  const parent=at.find(p=>supported[p.id]?.[r.type]);
  const placement=parent?supported[parent.id][r.type]:null;
  let x=0,y=0,z=0,turn=0,pedestal=0;
  if(placement){[x,y,z]=placement.map((n,i)=>n+parent.at[i])}
  else if(!at.length){
   right=w/2;left=w/2;
  }else if(wall&&sfChairTypes.has(r.type)&&['table','desk','bar','island'].includes(wall.type)){
   x=Math.round(-wall.dims[0]*160);y=Math.round((wall.dims[1]*1000+d)/2+75);
   turn=r.id==='ROYAL.S01'?0:180;
  }else if(wall&&['kitchen','wall','tv','sofa'].includes(wall.type)&&['island','table','teatable','bar'].includes(r.type)){
   y=Math.round((wall.dims[1]*1000+d)/2+745);x=110;
  }else if(wall&&wall.type==='bed'&&r.type==='headwall'){
   y=-Math.round((wall.dims[1]*1000+d)/2+20);
  }else{
   if(right<=left){x=right+w/2+150;right+=w+150}
   else{x=-left-w/2-150;left+=w+150}
  }
  if(!placement){
   if(r.support==='台面')pedestal=z=main.support==='台面'&&rows.length===1?0:735;
   if(r.support==='悬挂')z=rows.length===1?0:1680;
   if(r.support==='墙面')z=rows.length===1?0:1180;
  }
  at.push({id:r.id,sha:r.sha,at:[Math.round(x),Math.round(y),z],turn,pedestal});
 }
 return rows.map(r=>at.find(x=>x.id===r.id));
}
function sfOverlap(cast,index){
 const boxes=cast.map(item=>{
  let [x,y,z]=item.at;
  const [w,d,h]=index.find(x=>x.id===item.id).dims.map(v=>v*1000);
  const active=item.from||item.to||item.cycle;
  const dx=active&&item.rig==='doors'?255:0;
  const dy=active?({doors:650,drawer:425,chair:400}[item.rig]||0):0;
  const dz=active&&item.rig==='tray'?187:0;
  return [[x-w/2-dx,x+w/2+dx],[y-d/2,y+d/2+dy],[item.pedestal?0:z,z+h+dz]];
 });
 return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.every(([lo,hi],j)=>Math.min(hi,b[j][1])-Math.max(lo,b[j][0])>8)));
}
const sfOtherProduct=/台灯|壁灯|吸顶灯|小夜灯|微波炉|电磁炉|榨汁机|豆浆机|空气炸锅|破壁机|面包机|热水壶|净水器|饮水机|吸尘器|洗地机|洗菜池|洗涤池|洗菜槽|水池|打印机|台式机|显示器|宠物床|跑步机|鱼缸|绿植|盆栽|马桶|洗衣机|洗碗机|洗手盆|浴缸|龙头|花洒|卫浴柜|电视机|宠物窝|鞋柜|浴室柜|钢琴|钢琴凳|投影仪|电饭煲|婴儿床|笔记本电脑|电脑主机|扫地机|电梯|车库|汽车|水槽|洗菜盆|垃圾桶|毛巾架|空调|洗漱台/;
export function sfMatchShot(index,shot,ctx={}){
 const subject=String(shot.subject||'').trim(),visual=String(shot.visual||'').trim();
 const text=[subject,visual].join('，'),before=ctx.previous;
 const prev=before?.assets?.[0];
 const suggested=[...(Array.isArray(shot.assets)?shot.assets:[]),...(shot.asset?[shot.asset]:[])];
 const manual=ctx.override;
 const codes=sfAssetCodes(text);
 const select=id=>index.find(r=>r.id===id);
 const gap=(why,extra={})=>({assets:[],cast:[],reason:'',gap:why,motion:'still',pose:'show',...extra});
 if(suggested.some(id=>typeof id!=='string'||!select(id))||codes.some(id=>!select(id)))return gap('镜头含有未登记的资产编号，请重新选材。');
 const namedSeries=sfFindFamily(subject)||sfFindFamily(visual);
 const family=ctx.series&&ctx.series!=='auto'?ctx.series:namedSeries;
 if(namedSeries&&namedSeries!=='COMMON'&&namedSeries!==family)return gap('指定系列与画面不一致，请核对。');
 const wanted=sfExplicitMotion(text);
 const rank=(value,hint,series=family)=>sfRank(index,value,{series,previous:prev,hint});
 const unknown=sfInFrame(text).match(sfOtherProduct);
 let ranked=rank(subject,suggested[0]);
 const direct=rank(text,suggested[0]);
 const concepts=sfConcepts(subject);
 if(!ranked.length||!concepts.length&&!sfAssetCodes(subject).length&&sfConcepts(visual).length)ranked=direct;
 if(ranked[0]&&direct[0]&&ranked[0].row.type===direct[0].row.type&&
    !sfAssetCodes(subject).length&&!sfNormalize(subject).includes(sfNormalize(ranked[0].row.name)))ranked=direct.filter(x=>x.row.type===ranked[0].row.type);
 if(!sfAssetCodes(subject).length&&!/餐边柜与藏酒格/.test(subject)&&/^餐边柜$/.test(subject)&&/咖啡机/.test([visual,...(shot.props||[])].join('')))
  ranked=rank('餐边柜旁的咖啡机',suggested[0]).filter(x=>['coffeewall','sideboard'].includes(x.row.type));
 const refer=/同一|这个|该柜|刚才|原来|回到|上一镜|延续|这扇|同款|原位|同一件|回看|仍是|继续|复位|镜头拉近|镜头推近|细节|全景|收尾|特写/;
 if(!unknown&&refer.test(text)&&(!ranked.length||prev&&(!concepts.length||concepts.every(c=>['柜门','高柜','衣柜门'].includes(c.word)))&&!codes.length&&!sfConcepts(visual).some(c=>!['柜门','高柜','衣柜门'].includes(c.word)))){
  const current=select(prev);
  if(current&&(!family||current.series===family))ranked=[{row:current,reason:'沿用上镜主体'}];
  else if(!prev)ranked=rank(ctx.goal||'',suggested[0]);
 }
 if(!ranked.length&&!unknown&&suggested[0]&&(!subject||refer.test(subject))&&(!family||select(suggested[0]).series===family))
  ranked=[{row:select(suggested[0]),reason:'分镜指定编号'}];
 const selected=manual?select(manual):ranked[0]?.row;
 if(!selected||unknown)return gap(unknown?'缺少「'+unknown[0]+'」模型。':'没有匹配到「'+(subject||visual).slice(0,32)+'」的可用模型。');
 if(family&&selected.series!==family&&selected.series!=='COMMON')return gap('指定系列与镜头主件不符。');
 if(manual&&ranked.every(x=>x.row.type!==selected.type)&&!ctx.reframe)return gap('请先核对脚本中的主体，不能直接换成其他种类。');
 const rows=[selected],problems=[];
 const extraTypes=new Set(),props=Array.isArray(shot.props)?shot.props.slice(0,3):[];
 const add=r=>{
  if(rows.some(x=>x.id===r.id))return;
  if(rows.some(x=>x.type===r.type)){problems.push('同镜出现两个同类主件，请分镜比较。');return}
  if(rows.length>=3){problems.push('同镜超过三件，请拆分。');return}
  if(family&&r.series!==family&&r.series!=='COMMON'){problems.push('配件不属于指定系列。');return}
  if(sfChairTypes.has(r.type)&&rows.some(x=>sfChairTypes.has(x.type))){problems.push('同镜仅支持一个座椅位置。');return}
  rows.push(r);extraTypes.add(r.type);
 };
 for(const prop of props){
  const ordered=rank(prop);
  const candidate=ordered.find(x=>sfNormalize(prop).includes(sfNormalize(x.row.name))||sfAssetCodes(prop).includes(x.row.id))||
   rank(prop,null,family||selected.series)[0]||ordered[0];
  if(!candidate||sfOtherProduct.test(sfInFrame(prop))||sfAssetCodes(prop).some(id=>id!==candidate.row.id))problems.push('缺少「'+String(prop).slice(0,24)+'」配件。');
  else add(candidate.row);
 }
 // Text determines the shot. Hints cannot silently bring in unrelated objects.
 const relations=sfNormalize(text).replaceAll(sfNormalize(selected.name),'');
 const combined=sfConcepts(relations);
 const placed=/同框|搭配|旁边|旁的|前的|配上|配一|配套|加一|加上|连同|\+|上放|上摆|放在|摆在|放有|放置|放着|摆放|摆着|置于|配有|上有|摆一|旁放|搭一|旁配|并排/.test(relations);
 if(placed||!props.length&&/上的|从.{0,12}(?:上|拿|移|到|取)|依次|、|与|和|配合|一起|及|靠近|组合/.test(relations)){
  for(const part of combined){
   if(part.type===selected.type||selected.type==='coffeewall'&&part.type==='sideboard'||extraTypes.has(part.type)||['厨房','柜门','上柜','下柜','衣帽间'].includes(part.word))continue;
   const picks=direct.filter(x=>x.row.type===part.type);
   const pick=picks.find(x=>relations.includes(sfNormalize(x.row.name)))||picks.find(x=>x.row.id===suggested[1])||picks.find(x=>x.row.series===selected.series)||picks[0];
   if(pick)add(pick.row);else problems.push('缺少「'+part.word+'」的同系列模型。');
  }
 }
 for(const id of codes)if(id!==selected.id)add(select(id));
 for(const id of suggested.slice(1))if(id!==selected.id&&direct.some(x=>x.row.id===id)&&!rows.some(x=>x.type===select(id).type))add(select(id));
 const explicit=shot.motion;
 // Only one animated actor per shot. Never silently discard a second request.
 const directives=text.split(/[，,。;；、]|然后|随后|接着|同时|再把|再将|并且/).map(sfExplicitMotion).filter(Boolean);
 if(explicit&&explicit!=='show'&&explicit!=='still')directives.push(explicit);
 if(wanted)directives.push(wanted);
 if(new Set(directives).size>1)problems.push('同镜动作不一致，请核对或拆成两镜。');
 let motion=wanted||(['drawer','doors','chair','tray'].includes(explicit)?explicit:'still');
 if(explicit&&!['still','drawer','doors','chair','tray','show'].includes(explicit))motion='unsupported';
 const actor=motion==='still'?null:rows.find(x=>x.rig===motion);
 if(motion!=='still'&&!actor)problems.push('缺少'+(sfRigNames[motion]||'对应')+'动作，需调整画面或补充绑定。');
 const pose=motion==='still'?'show':/收回|滑入|移回|向前移|合拢|合上|归位|复位|放回|关闭|关上|关门|推回|落下/.test(text)?
  (/打开|拉出|提起|展开|拉开|滑出|伸出|后撤|后移|向外移/.test(text)?'cycle':'close'):
  /保持|停在|静置/.test(text)?'hold':(['cycle','close','hold','open'].includes(shot.pose)?shot.pose:'open');
 const result={assets:rows.map(r=>r.id),cast:sfBlocking(rows),motion,actor:actor?.id||null,pose,
  reason:(manual?'手动复核':ranked[0]?.reason||'镜头主体')+' · '+selected.name+(rows.length>1?' · 同框 '+rows.slice(1).map(r=>r.name).join('、'):''),
  gap:[...new Set(problems)].join(' '),alternatives:ranked.filter(x=>x.row.type===selected.type&&x.row.id!==selected.id).slice(0,4).map(x=>x.row.id)};
 return result;
}
export function sfCastTimeline(index,shots,{goal,series,overrides={}}={}){
 const result=[],poses=new Map();
 for(const shot of shots){
  const prev=result.at(-1);
  const cast=sfMatchShot(index,shot,{goal,series,previous:prev,override:overrides[shot.index]});
  for(const item of cast.cast){
   const rig=index.find(x=>x.id===item.id).rig;
   const initial=poses.get(item.id)??(cast.actor===item.id&&['close','hold'].includes(cast.pose)?1:0);
   const end=cast.actor===item.id?(cast.pose==='open'||cast.pose==='hold'?1:0):initial;
   item.rig=rig;item.from=initial;item.to=end;
   if(item.id===cast.actor&&cast.pose==='hold'&&!initial)cast.gap||='上一镜动作尚未展开，请先安排展开动作。';
   if(item.id===cast.actor&&cast.pose==='close'&&!initial)cast.gap||='此物件已在原位，请核对复位动作。';
   if(item.id===cast.actor&&cast.pose==='open'&&initial)cast.pose='hold';
  }
  if(cast.cast.length>1){
   // A tray or appliance sitting on an approved worktop can project
   // inside its parent's full bounding box. Ignore this support pair only.
   const pairs=['NOAH.C01/NOAH.X03','NINI.I01/NINI.P01','ROYAL.I01/ROYAL.P01','ROYAL.T01/ROYAL.D01','ROYAL.T01/COMMON.D01','ROYAL.T01/COMMON.D02'];
   const overlap=cast.cast.some((a,i)=>cast.cast.slice(i+1).some(b=>{
    if([a.id+'/'+b.id,b.id+'/'+a.id].some(key=>pairs.includes(key))&&[a,b].some(x=>x.at[2]>0&&!x.pedestal))return false;
    return sfOverlap([a,b].map(x=>({...x,cycle:cast.pose==='cycle'&&x.id===cast.actor})),index);
   }));
   if(overlap)cast.gap||='同框物件或运动范围相交，请拆分镜头或调整配件。';
  }
  if(!cast.gap)for(const item of cast.cast)poses.set(item.id,item.to);
  const projected={...shot,...cast};
  projected.camera=sfLens(projected,index);
  result.push(projected);
 }
 return result;
}

// Compose in portrait space once. Both viewers consume these bounded,
// integer camera marks. The angle always stays on the same side of the axis.
export function sfLens(shot,index){
 const bounds=shot.cast.map(item=>{
  const {dims:[w,d,h]}=index.find(r=>r.id===item.id);
  const [x,y,z]=item.at;
  const b={x,y,z,w:w*1000,d:d*1000,h:h*1000};
  if(item.from||item.to||shot.pose==='cycle'&&item.id===shot.actor){
   if(item.rig==='chair'){b.d+=400;b.y+=200}
   if(item.rig==='drawer'){b.d+=425;b.y+=212.5}
   if(item.rig==='tray')b.h+=187;
   if(item.rig==='doors'){b.w+=510;b.d+=650;b.y+=325}
  }
  return b;
 });
 if(!bounds.length)return null;
 const hero=bounds[0],focus=shot.subject+' '+shot.visual;
 const left=Math.min(...bounds.map(b=>b.x-b.w/2)),right=Math.max(...bounds.map(b=>b.x+b.w/2));
 const near=Math.max(...bounds.map(b=>b.y+b.d/2)),far=Math.min(...bounds.map(b=>b.y-b.d/2));
 const top=Math.max(...bounds.map(b=>b.z+b.h)),base=Math.min(...bounds.map(b=>b.z));
 const high=top-base,wide=right-left,depth=near-far;
 const elevated=high<wide*.68||top<650;
 let x=(left+right)/2,y=(near+far)/2,z=(top+base)*.5;
 let span=Math.max((wide+depth*.26)*2.07,high*1.29+depth*.47,90),lens=44;
 let azimuth=12,pitch=elevated?17:7;
 const open=shot.cast.some(r=>r.rig==='doors'&&(r.from||r.to||shot.pose==='cycle'));
 if(open){span=Math.max(span,3900);azimuth=7;pitch=6}
 if(shot.view==='medium'){span*=.77;lens=54}
 if(shot.view==='detail'){
  const b=hero;
  x=b.x;y=b.y+b.d*.35;z=b.z+b.h*.55;
  span=Math.max(55,b.w*.87,b.h*.58,b.d*1.02);lens=61;
  if(/吊柜|上柜|上方/.test(focus))z=b.z+b.h*.8;
  else if(/地柜|下柜|踢脚/.test(focus))z=b.z+b.h*.19;
  else if(/台面|操作面|灶台/.test(focus))z=b.z+b.h*(b.h>1850?.37:.78);
  if(/烤箱/.test(focus)&&/^(NOAH\.K01|NINI\.X05|FAYVEN\.K01|ROYAL\.X01)$/.test(shot.cast[0].id)){
   const side=shot.cast[0].id==='NOAH.K01'?-1:1;
   x=b.x+side*(b.w/2-302);y=b.y+b.d*.45;z=b.z+1320;span=1720;pitch=5;azimuth=9;
  }
  if(shot.cast[0].id==='CALE.W01'&&/抽屉|滑轨|梳妆/.test(focus)){x=b.x+340;z=770;span=2200;y+=120;pitch=20}
  if(open){span=Math.max(span,2150);x-=330;z=1330}
 }
 if(shot.cast[0].id==='NINI.P08'){span=Math.max(span,265);pitch=43}
 // Wide shots must contain all eight corners, including the swept volume of
 // a moving object, at both ends of the dolly or lateral arc.
 if(shot.view==='wide'){
  const rad=Math.PI/180,up=pitch*rad;
  const range=shot.move==='slide'?[-5,0,5]:[0];
  for(const offset of range){
   const a=(azimuth+offset)*rad;
   for(const b of bounds)for(const i of [-1,1])for(const j of [-1,1])for(const k of [0,1]){
    const dx=b.x+i*b.w/2-x,dy=b.y+j*b.d/2-y,dz=b.z+k*b.h-z;
    const right=dx*Math.cos(a)-dy*Math.sin(a),plane=dx*Math.sin(a)+dy*Math.cos(a);
    const high=dz*Math.cos(up)-plane*Math.sin(up),forward=plane*Math.cos(up)+dz*Math.sin(up);
    const framing=Math.max(Math.abs(right)*16/9,Math.abs(high))*2/.91;
    span=Math.max(span,(framing+forward*36/lens)/(shot.move==='push'?.945:1));
   }
  }
 }
 return {look:[x,y,z].map(Math.round),span:Math.round(span),lens,azimuth,pitch};
}
