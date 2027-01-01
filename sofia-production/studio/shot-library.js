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
// A catalogue constraint is separate from the decision to continue a series
// of stories. Inspect exact product names in the visitor's own stock first.
const sfExcludedName=(s,at)=>/(?:不(?:要|用|选|拍|做|含|是)|别(?:用|选|拍|做)|排除|拒绝|不包括|不要使用|不展示|不要展示)(?:再|使用|选择|展示|选用|用)?[「“"『]*$/u.test(s.slice(Math.max(0,at-12),at));
function sfExactProducts(text,index){
 const s=sfNormalize(text);
 const found=[];
 for(const row of index){
  const tag=sfNormalize(row.name);
  if(!tag||tag.length<2)continue;
  let at=s.indexOf(tag);
  while(at!==-1){
   const word=/^[a-z0-9]+$/.test(tag);
   if(!sfExcludedName(s,at)&&(!word||!/[a-z0-9]/.test((s[at-1]||'')+(s[at+tag.length]||''))))
    found.push({row,at,to:at+tag.length});
   at=s.indexOf(tag,at+tag.length);
  }
 }
 return [...new Set(found.filter(v=>!found.some(other=>other.at<=v.at&&other.to>=v.to&&
  (other.at<v.at||other.to>v.to))).map(v=>v.row))];
}
// Exactly one insertion, deletion, substitution or transposition. A near
// suggestion is local to a commitment and never becomes an asset alias.
function sfOneLetter(a,b){
 if(a.length>b.length)return sfOneLetter(b,a);
 if(a===b||a.length<3||b.length<4||b.length-a.length>1)return false;
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 if(a.length<b.length)return a.slice(i)===b.slice(i+1);
 return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
}
export function sfProductRange(text,index,choice){
 const raw=String(text||'').normalize('NFKC'),s=sfNormalize(raw);
 const families=[...new Set(index.map(r=>r.series).filter(v=>v&&v!=='COMMON'))];
 const explicit=choice&&choice!=='auto'?choice:'';
 const codes=sfAssetCodes(raw).filter(id=>!sfExcludedName(s,s.indexOf(sfNormalize(id))));
 const names=sfExactProducts(raw,index).filter(r=>{
  // Personal models often inherit a category as a name. If the same
  // catalogue contains variants, a broad mention can refer to any of them.
  // Keep an explicit model reference, quoted name or unique product binding.
  const tag=sfNormalize(r.name);
  if(!r.made||!/^\p{Script=Han}+$/u.test(tag)||
    !index.some(v=>v!==r&&sfNormalize(v.name).endsWith(tag)&&sfNormalize(v.name)!==tag))return true;
  const before=s.slice(0,s.indexOf(tag)),after=s.slice(before.length+tag.length);
  if(/(?:我的模型|库里的?|指定|使用|选用|用|只拍|同款|原来那款|模型|[「“"『])$/.test(before)||/^(?:[」”"』]|这款|这个模型)/.test(after))return true;
  return !/^(?:和|与|或|、|等|及|还有)/.test(after)&&!/(?:和|与|或|、|及|还有)$/.test(before);
 });
 const exact=[...new Set([...index.filter(r=>codes.includes(r.id)),...names])];
 const products=exact.map(({name,id,sha})=>({id,name,...(sha?{sha}:{})}));
 const unknown=codes.find(id=>!exact.some(v=>v.id===id));
 const base={version:1,products};
 const problem=(reason,asked)=>({...base,problem:reason,asked,match:'review'});
 if(unknown)return problem('unknown',unknown);
 if(exact.some((r,i)=>exact.some((v,j)=>i!==j&&sfNormalize(r.name)===sfNormalize(v.name))))return problem('ambiguous',exact[0].name);
 const named=new Set(),other=new Set();
 let asked='',near='';
 for(const m of raw.matchAll(/[a-z][a-z0-9_-]{1,24}/gi)){
  const word=m[0].toUpperCase(),at=m.index;
  if(sfExcludedName(sfNormalize(raw.slice(0,at)),sfNormalize(raw.slice(0,at)).length))continue;
  if(exact.some(r=>sfNormalize(r.name)===sfNormalize(word)))continue;
  if(families.includes(word)){named.add(word);continue}
  const after=raw.slice(at+m[0].length).trimStart();
  const labelled=/^[」”"』]?\s*(?:的|这个|这款)?\s*(?:系列|这款产品|这款模型)/u.test(after);
  const contextual=/(?:指定|选择|选用|使用|用|介绍|主推|拍)\s*[「“"『]?\s*$/.test(raw.slice(0,at))&&
   /^(?:[」”"』]?\s*(?:拍|制作|做一|而不|就行|[，。！,]|$))/.test(after)&&families.some(k=>sfOneLetter(word,k));
  if(labelled||contextual)other.add(word);
 }
 for(const r of sfFamilies){
  const [family,re]=r;
  if(!families.includes(family))continue;
  const m=s.match(re);
  if(m&&!/[a-z0-9]/i.test(m[0])&&!sfExcludedName(s,m.index)&&
    !/^(?:风格|风的|风装修|风搭配|氛围|设计风)/.test(s.slice(m.index+m[0].length)))named.add(family);
 }
 // A quoted catalogue label is explicit even if it is not Latin.
 for(const m of s.matchAll(/[「“"『]([^」”"』]{2,24})[」”"』]的?系列/gu)){
  const label=m[1];
  if(!/[\u4e00-\u9fff]/u.test(label)||sfExcludedName(s,m.index)||exact.some(r=>sfNormalize(r.name)===label))continue;
  if(!sfFindFamily(label))other.add(label);
 }
 const actual=[...new Set(exact.filter(r=>r.series!=='COMMON').map(r=>r.series))];
 if(!explicit&&other.size){
  asked=[...other][0];
  const peers=families.filter(k=>{
   if(!sfOneLetter(asked,k))return false;
   const at=s.indexOf(sfNormalize(k));
   return at<0||!sfExcludedName(s,at);
  });
  if(named.size||other.size>1||peers.length>1)return problem('ambiguous',asked);
  if(!peers.length||/必须完全一致|完全同名|严格匹配|不得替换|不接受近似/.test(s))return problem('unknown',asked);
  near=peers[0];
 }
 if(!explicit&&named.size>1&&!(actual.length>1&&[...named].every(f=>actual.includes(f))))return problem('ambiguous',[...named].join('、'));
 const family=explicit||near||(named.size===1?[...named][0]:'')||(actual.length===1?actual[0]:'');
 if(family&&actual.some(k=>k!==family))return problem('conflict',exact.map(r=>r.name).join('、'));
 if(!family&&!products.length)return null;
 return {...base,match:explicit?'manual':near?'near':products.length?'product':'exact',series:family||null,
  ...(asked?{asked}:{}),count:products.length||index.filter(r=>r.series===family).length};
}
// Keep the original words for audit. Send the model only names and the
// resolved scope. File paths, private ids and asset digests stay local.
function sfProductBrief(plan){
 const s=plan.selection;
 if(!s||s.problem)return {};
 return {product:{series:s.series,products:s.products.map(p=>p.name),matchedBy:s.match,
  rule:'按这里核准的产品选材。使用所列完整品名，无指定品名时从同系列中挑合适的实物。通用小件只能辅助。勿把委托里的近似拼写当成另一个品牌或在标题中重复。'}};
}
function sfStockInRange(row,s){
 return !s||row.series==='COMMON'||(s.series?row.series===s.series:s.products.some(p=>p.id===row.id));
}
// Check names in both the submitted direction and its resolved models.
// A successful role lookup alone could replace an explicitly named object.
export function sfProductProblem(s,index,{text='',subjects=[],ids=null,complete=true}={}){
 if(!s)return '';
 if(s.problem)return '指定的产品范围尚未确定。';
 const mentioned=subjects.filter(x=>typeof x==='string').join('，');
 const full=[text,mentioned].join('。').normalize('NFKC');
 const codes=sfAssetCodes(full),names=sfExactProducts(full,index);
 const shown=ids===null?sfExactProducts(mentioned,index).map(r=>r.id).concat(sfAssetCodes(mentioned)):ids;
 const known=new Map(index.map(r=>[r.id,r]));
 const used=new Set([...codes,...names.map(r=>r.id),...shown]);
 for(const id of used){
  const item=known.get(id);
  if(!item||!sfStockInRange(item,s))return '引用了指定范围以外的产品。请从本次产品清单重新选择。';
 }
 if(s.series){
  const familyTokens=new Set(index.map(r=>r.series).filter(k=>k!=='COMMON'));
  for(const m of full.matchAll(/[A-Za-z][A-Za-z0-9_-]*/g)){
   const k=m[0].toUpperCase();
   if(k!==s.series&&(familyTokens.has(k)||k===s.asked&&s.match==='near'||
      /^\s*(?:这个|的)?系列/.test(full.slice(m.index+m[0].length)))&&!sfExcludedName(full,m.index))
    return '稿件提到的系列和本次核准的产品不一致。请沿用目录名称。';
  }
 }
 if(!complete)return '';
 if(s.products.some(p=>!shown.includes(p.id)||p.sha&&known.get(p.id)?.sha!==p.sha))
  return '没有完整展示指定产品。请保留对应实物，重新安排可见的细节。';
 if(s.series&&!shown.some(id=>known.get(id)?.series===s.series))
  return '缺少所选系列的主体。辅助物件不能代替本次指定产品。';
 return '';
}
function sfCommissionRows(index,selection,text){
 if(!selection||selection.problem)return [];
 const family=selection.series;
 const products=selection.products.map(v=>v.id);
 const candidates=index.filter(r=>products.length?products.includes(r.id):r.series===family);
 if(products.length)return candidates;
 const hits=sfRank(candidates,text,{series:family}).map(v=>v.row);
 if(hits.length||sfConcepts(text).length)return hits;
 // When only a group is named, give the author actual choices with
 // different uses. A movement is offered only after a staging check.
 const seen=new Set();
 const sorted=candidates.slice().sort((a,b)=>Number(!a.fit&&a.rig==='still')-Number(!b.fit&&b.rig==='still'));
 return sorted.filter(r=>!seen.has(r.type)&&seen.add(r.type));
}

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
  if(row.made===true){
   if(!/^MAKE-[a-f0-9]{24}$/.test(id)||seen.has(id)||!name||row.file!=='made/'+id+'.glb'||
     !Array.isArray(dims)||dims.length!==3||dims.some(v=>!Number.isFinite(v)||v<=0||v>3.61)||
     !/^[a-f0-9]{64}$/.test(sha)||!['wall','floor','counter'].includes(row.mount))throw Error('自建模型记录不符');
   seen.add(id);
   return {made:true,id,name,sha,dims,series:'COMMON',type:'self-'+id,kind:'自主建模',support:row.support,mount:row.mount,inShots:row.inShots,
    keywords:[...new Set([name,...row.aliases||[]].map(sfNormalize))],rig:'still',motion:'静态示意'};
  }
  if(!/^[A-Z]+\.[A-Z]\d\d$/.test(id)||seen.has(id)||!name||!Array.isArray(dims)||dims.length!==3||
    dims.some(x=>!Number.isFinite(x)||x<=0||x>10)||!/^([0-9a-f]{64})$/.test(sha)||row.file!=='glb/'+id+'.glb')throw Error('三维文件与目录不符 '+id);
  seen.add(id);
  const type=sfClassByCode[id]||sfConcepts(name)[0]?.type;
  if(!type)throw Error('未归类的模型 '+id);
  const rig=({'FAYVEN.X01':'doors','CALE.W01':'drawer','NINI.P01':'tray'})[id]||(type==='chair'?'chair':'still');
  const keywords=[name,...(sfSecondary[id]||'').split(' '),...sfTypes.find(x=>x.type===type).terms].filter(Boolean);
  const support=sfAccessory.has(type)?'台面':type==='light'||type==='rack'?'悬挂':type==='mirror'?'墙面':'地面';
  const fit=row.fit?.base===sha&&sfKitRoles[id]&&/^[a-f0-9]{64}$/.test(row.fit.sha)?{sha:row.fit.sha,label:({'FAYVEN.I01':'切配板','FAYVEN.X02':'联动双门与冷藏内胆','FAYVEN.K01':'水槽、龙头与餐具抽屉'})[id]}:null;
  return {id,name,series,type,kind:row.kind,keywords,support,rig,motion:sfRigNames[rig],dims,sha,...(fit?{fit}:{})};
 });
}
// Keep the object for catalogue lookup. Only strip the state predicate from
// action detection, never from the script, the evidence or the render notes.
function sfPositionWords(text,closed=new Set()){
 return String(text||'').replace(/(冰箱门|冷藏柜门|门板|柜门|双门|两扇门|侧门|抽屉|门)(?:始终|全程|一直|依然|仍然|继续|仍|都|均)?(?:保持(?:在|为)?|维持(?:在)?|处于|仍处于|一直|始终|仍然)(?:完全|紧密)?(?:关闭|关着|闭合|关好|合拢|合上|关上)(?:的?状态)?/gu,(_,part)=>{
  closed.add(part==='抽屉'?'drawer':'doors');
  return part;
 });
}
// A verb and its object must live in one clause. In particular a static
// mounting detail followed by a second subject does not install that subject.
const sfMotionClause=t=>{
 const text=t.replace(/(?:双|对|单|侧)开门(?=式|的|衣|橱|高|储|冰|冷|柜|酒|设计|结构)/g,'').replace(/(?:不|无需|避免|禁止|无法|不能|不可)(?:再|要|去|拍|展示|演示)?(?:开门|合门|打开|推拉|拉开|拉出|移动|提起|转动|拆除|安装|关门|开合)/g,'');
 // An object moving on a rail needs a rig. The camera moving on a rail does not.
 const rails=text.replace(/(?:相机|镜头|机位|摄影机)(?:沿着?|通过|使用|跟着|在)?滑轨(?:上|缓缓)?(?:推进|推近|滑动|横移|平移|移动|滑出|拉远)/g,'');
 if(/(?:拉动|拉开|打开|下翻|推开|关上|合上|拉下|掀开).{0,5}(?:烤箱|烤炉|咖啡机)(?:门|盖)|(?:烤箱门|炉门|水箱盖).{0,6}(?:打开|拉开|拉下|翻开|下翻|合上|关闭|掀开)/.test(rails))return 'unsupported';
 if(/水箱.{0,10}(?:取|上提|提起|抬起|抽|拉|注水)|(?:取出|上提|拉出|拿出).{0,6}水箱|(?:拆除|拆掉|拆下|安装|装回|移走).{0,8}(?:门|隔板|柜|板材|垫板)|冲泡咖啡|磨豆|升降台|折叠桌|推拉门.{0,6}(?:滑|开|合)|转动把手|(?:旋转|转动|移走|挪动|升降)(?:这把|一把|整个|这张|这台)?(?:吧椅|柜体|餐桌|岛台|床|椅子)|(?:吧椅|餐桌|床体|岛台|柜体)(?:自己|缓缓|向后|慢慢|向前)?(?:旋转|挪动|升降|平移)|(?:取出|放入|端走|拿起|拿走|挪走)(?:了|一只|两只)?(?:炖锅|咖啡机|咖啡杯|酒瓶|酒杯|手袋|书本|帽子|锅具)/.test(text.replaceAll('浅鞍旋转吧椅','吧椅')))return 'unsupported';
 if(/(?:提起|拿起|取出|放回|抬起|端起|托起|归位|上提|拿走|提走|取下).{0,8}(?:首饰盘|托盘)|(?:首饰盘|托盘).{0,9}(?:提起|抬起|放回|落下|归位)/.test(text))return 'tray';
 if(/(?:拉开|拉出|推回|移动|收拢|归位|往外拉|向外拉).{0,6}(?:餐椅|椅子)|(?:餐椅|椅子).{0,8}(?:滑动|拉开|拉出|拉到|拉至|往外拉|向外拉|推回|归位|向后移|向外移|后撤|后移|移回|向前移)/.test(text))return 'chair';
 if(/(?:滑轨|抽轨).{0,7}(?:滑出|滑入|拉开|拉出|推回|伸出|收回|复位|合上)|(?:拉出|拉开|推回|伸出|收回|打开|合上).{0,8}(?:滑轨|抽轨)/.test(rails))return 'drawer';
 if(/(?:拉|开|合|关|推).{0,6}抽屉|抽屉.{0,7}(?:滑|拉|打开|合上|关闭|伸|推|开合|复位)/.test(text))return 'drawer';
 if(/(?:开门|关门|启闭|开合|合拢双门|打开双门|双门联动|(?:拉开|展开|推开|打开|合上|关上|关闭).{0,7}(?:门|高柜|橱柜|衣柜|冰箱|冷藏柜|玄关柜|书柜|酒柜|餐边柜)|(?:门板|柜门|双门|两扇门|侧门|高柜|冰箱门|冷藏柜门).{0,8}(?:转开|展开|打开|弹开|拉开|开启|同开|合拢|关上|关闭|外摆|复位))/.test(text))return 'doors';
 return '';
};
const sfExplicitMotion=t=>{
 const actions=String(t||'').split(/[。？！；，,\n;!?]/u).map(sfMotionClause).filter(Boolean);
 return actions.includes('unsupported')?'unsupported':actions[0]||'';
};
function sfMadeHits(index,value){
 const text=sfInFrame(value);
 const found=index.filter(r=>r.made).map(row=>({row,word:row.keywords.filter(k=>text.includes(k)).sort((a,b)=>b.length-a.length)[0]})).filter(x=>x.word);
 return found.filter(x=>!found.some(y=>x!==y&&y.word.length>x.word.length&&y.word.includes(x.word)&&!text.replaceAll(y.word,'').includes(x.word)));
}
function sfUnmatched(index,value){
 let text=sfInFrame(value);
 for(const {row} of sfMadeHits(index,text))for(const word of [...row.keywords].sort((a,b)=>b.length-a.length))text=text.replaceAll(word,'');
 return text;
}
export function sfRank(index,value,opts={}){
 const text=sfNormalize(value),family=opts.series&&opts.series!=='auto'?opts.series:sfFindFamily(text);
 let words=sfConcepts(text);
 if(words.some(w=>!['厨房','柜门','衣帽间','床'].includes(w.word)))
  words=words.filter(w=>!['厨房','柜门','衣帽间','床'].includes(w.word)||/与床|床与|床和|和床/.test(text)&&w.word==='床'||/床[、,，]/.test(text)&&w.word==='床');
 const coffeePair=words.some(w=>w.type==='sideboard')&&/咖啡/.test(text);
 const ids=sfAssetCodes(value),motion=sfExplicitMotion(text);
 const defaults={kitchen:'NOAH.K01',pantry:'FAYVEN.X01',island:'ROYAL.I01',vanity:'CALE.W01',wardrobe:'NOAH.W01'};
 const scores=[],made=sfMadeHits(index,text);
 for(const row of index){
  if(family&&family!=='auto'&&row.series!==family&&row.series!=='COMMON')continue;
  if(opts.type&&row.type!==opts.type)continue;
  if(row.made){
   const match=made.find(x=>x.row===row);
   if(match)scores.push({row,score:(text===match.word?1400:text.startsWith(match.word)?845:170)+match.word.length,reason:'自主建模 · '+match.word});
   continue;
  }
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
   // Keep a freestanding comparison prop outside the same swept volume
   // used in sfOverlap. Never waive collision checks for this placement.
   const aisle=r.support==='台面'&&at.some(v=>rows.find(q=>q.id===v.id)?.rig==='doors')?405:150;
   if(right<=left){x=right+w/2+aisle;right+=w+aisle}
   else{x=-left-w/2-aisle;left+=w+aisle}
  }
  if(!placement){
   if(r.support==='台面')pedestal=z=main.support==='台面'&&rows.length===1?0:735;
   if(r.support==='悬挂')z=rows.length===1?0:1680;
   if(r.support==='墙面')z=r.made?Math.max(200,Math.min(1240,2220-h)):rows.length===1?0:1180;
  }
  at.push({id:r.id,sha:r.sha,...(r.made?{mount:r.mount}:{}),at:[Math.round(x),Math.round(y),z],turn,pedestal});
 }
 const mountBase=Math.min(0,...at.map(item=>{
  const r=rows.find(v=>v.id===item.id);
  return item.mount==='wall'?0:item.at[1]-r.dims[1]*500-50;
 }));
 for(const item of at)if(item.mount==='wall'){
  item.at[1]=Math.round(mountBase+rows.find(v=>v.id===item.id).dims[1]*500);
 }
 return rows.map(r=>at.find(x=>x.id===r.id));
}
// A thin horizontal floor layer can support a composition. Classify it
// by verified geometry and placement language, never by a SKU. The
// motion envelope and overlap checks below remain authoritative.
function sfGroundPlane(cast,shot,index,anchors){
 if(cast.cast.length<2||cast.assembly||cast.cast.some(v=>v.fit||v.pedestal||v.at[2]!==0))return;
 const text=[shot.visual,shot.caption,...shot.props||[]].join('。');
 if(!/(?:地面|地板|地毯|地垫|脚下|铺|底下|放在.{1,12}上|脚.{0,10}(?:边|落点)|边缘|包边|毯边|垫边)/u.test(text)||
    /(?:并排|分屏|单独摆放|并列展示|放在旁边|不铺)/u.test(text))return;
 const rows=cast.cast.map(x=>index.find(r=>r.id===x.id));
 const layers=rows.filter(({dims:[w,d,h],made,mount,rig})=>made&&mount==='floor'&&
  rig==='still'&&h<=.04&&Math.min(w,d)>=Math.max(.45,15*h));
 if(layers.length!==1)return;
 const plane=layers[0],base=rows.filter(r=>r!==plane);
 if(base.some(r=>r.support!=='地面'&&r.mount!=='floor'))return;
 const point=sfBlocking(base);
 if(point.some(x=>x.at[2]||x.pedestal))return;
 const [w,d,h]=plane.dims.map(v=>Math.ceil(v*1000));
 if(point.length===1){
  // A tighter shot may drop the reference object, not move what stays.
  const prev=anchors.get(point[0].id);
  if(prev){point[0].at=[prev.x,prev.y,0];point[0].turn=prev.turn}
 }
 // Decline a support relation if there is no common footprint.
 if(!point.every(({at:[x,y]},i)=>Math.abs(x)<w/2+base[i].dims[0]*500-8&&
    Math.abs(y)<d/2+base[i].dims[1]*500-8))return;
 const result=cast.cast.map(item=>{
  if(item.id===plane.id)return {...item,at:[0,0,0],turn:0};
  const {at:[x,y],turn}=point.find(p=>p.id===item.id);
  return {...item,at:[x,y,h],turn};
 });
 cast.cast=result;
 for(const p of point)anchors.set(p.id,{x:p.at[0],y:p.at[1],turn:p.turn});
}

function sfOverlap(cast,index){
 const boxes=cast.map(item=>{
  let [x,y,z]=item.at;
  const [w,d,h]=index.find(x=>x.id===item.id).dims.map(v=>v*1000);
  const active=item.from||item.to||item.cycle;
  const dx=active&&item.rig==='doors'?(item.fit?85:255):0;
  const dy=active?({doors:650,drawer:425,chair:400}[item.rig]||0):0;
  const dz=active&&item.rig==='tray'?187:0;
  return [[x-w/2-dx,x+w/2+dx],[y-d/2,y+d/2+dy],[item.pedestal?0:z,z+h+dz]];
 });
 return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.every(([lo,hi],j)=>Math.min(hi,b[j][1])-Math.max(lo,b[j][0])>8)));
}
// Bare support surfaces are supplied by the stage. A named table, wall
// cabinet or shelf still needs an actual object and its usual checks.
const sfMountWord=w=>({'桌面':'counter','台面':'counter','地面':'floor','地板':'floor','墙面':'wall','墙壁':'wall'})[sfNormalize(w)];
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
 const actionWords=ctx.positionAware===false?text:sfPositionWords(text);
 const wanted=sfExplicitMotion(actionWords);
 const rank=(value,hint,series=family)=>sfRank(index,value,{series,previous:prev,hint});
 const unknown=sfUnmatched(index,text).match(sfOtherProduct);
 let ranked=rank(subject,suggested[0]);
 const direct=rank(text,suggested[0]);
 const concepts=sfConcepts(subject);
 if(!ranked.length||!ranked[0].row.made&&!concepts.length&&!sfAssetCodes(subject).length&&sfConcepts(visual).length)ranked=direct;
 if(ranked[0]&&direct[0]&&ranked[0].row.type===direct[0].row.type&&
    !sfAssetCodes(subject).length&&!sfNormalize(subject).includes(sfNormalize(ranked[0].row.name)))ranked=direct.filter(x=>x.row.type===ranked[0].row.type);
 if(!sfAssetCodes(subject).length&&!/餐边柜与藏酒格/.test(subject)&&/^餐边柜$/.test(subject)&&/咖啡机/.test([visual,...(shot.props||[])].join('')))
  ranked=rank('餐边柜旁的咖啡机',suggested[0]).filter(x=>['coffeewall','sideboard'].includes(x.row.type));
 const refer=/同一|这个|该柜|刚才|原来|回到|上一镜|延续|这扇|同款|原位|同一件|回看|仍是|继续|复位|镜头拉近|镜头推近|细节|全景|收尾|特写/;
 if(!unknown&&!ranked[0]?.row.made&&refer.test(text)&&(!ranked.length||prev&&(!concepts.length||concepts.every(c=>['柜门','高柜','衣柜门'].includes(c.word)))&&!codes.length&&!sfConcepts(visual).some(c=>!['柜门','高柜','衣柜门'].includes(c.word)))){
  const current=select(prev);
  if(current&&(!family||current.series===family))ranked=[{row:current,reason:'沿用上镜主体'}];
  else if(!prev)ranked=rank(ctx.goal||'',suggested[0]);
 }
 if(!ranked.length&&!unknown&&suggested[0]&&(!subject||refer.test(subject))&&(!family||select(suggested[0]).series===family))
  ranked=[{row:select(suggested[0]),reason:'分镜指定编号'}];
 const selected=manual?select(manual):ranked[0]?.row;
 if(!wanted&&!selected?.made&&selected?.name!==subject&&/^(玄关|厨房|衣帽间).{1,}/.test(subject)&&
  !sfConcepts(subject.replace(/^(玄关|厨房|衣帽间)/,'')).length&&concepts.length===1&&['玄关','厨房','衣帽间'].includes(concepts[0].word)&&
  !/全景|入口|空间|整体|全貌|布局|特写|细节|回看|收纳|视角|场景|动线|区域|全局|全屋/.test(subject))return gap('该空间内缺少「'+subject.slice(0,24)+'」的具体模型。');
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
  if(selected.made&&sfMountWord(prop)===selected.mount)continue;
  const ordered=rank(prop);
  const candidate=ordered.find(x=>sfNormalize(prop).includes(sfNormalize(x.row.name))||sfAssetCodes(prop).includes(x.row.id))||
   rank(prop,null,family||selected.series)[0]||ordered[0];
  if(!candidate||sfOtherProduct.test(sfUnmatched(index,prop))||sfAssetCodes(prop).some(id=>id!==candidate.row.id))problems.push('缺少「'+String(prop).slice(0,24)+'」配件。');
  else add(candidate.row);
 }
 // Text determines the shot. Hints cannot silently bring in unrelated objects.
 for(const {row} of sfMadeHits(index,text))add(row);
 const relations=sfUnmatched(index,text).replaceAll(sfNormalize(selected.name),'');
 if(rows.some(r=>r.made)&&/喷水|水流喷|出水|流水演示|打开水阀|转动阀|通电|点亮|亮起|按下开关|花洒.{0,6}(?:卸下|拆下|拧开|转动|升降|取下|取出|开关|拉出)|(?:拿起|取下|转动|拿下|打开|放回|握住).{0,6}(?:喷头|花洒|台灯|壁灯)|(?:旋转|打开|拉开|取下|点亮|拧开|开合|按压|折叠|运动)(?:示意)?$/.test(sfInFrame(text).replace(/(?:无需|没有|不|避免)(?:演示|展示|实际)?(?:出水|喷水|流水|通电|点亮)/g,'')))
  problems.push('自建模型仅支持静态外观和运镜，当前动作需要单独绑定。');
 const combined=sfConcepts(relations);
 const placed=/同框|搭配|旁边|旁的|前的|配上|配一|配套|加一|加上|连同|\+|上放|上摆|放在|摆在|放有|放置|放着|摆放|摆着|置于|配有|上有|摆一|旁放|搭一|旁配|并排/.test(relations);
 if(placed||!props.length&&/上的|从.{0,12}(?:上|拿|移|到|取)|依次|、|与|和|配合|一起|及|靠近|组合/.test(relations)){
  for(const part of combined){
   if(selected.made&&sfConcepts(selected.name).some(c=>c.type===part.type)&&
      !index.some(r=>!r.made&&r.type===part.type&&relations.includes(sfNormalize(r.name))))continue;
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
 const directives=actionWords.split(/[，,。;；、]|然后|随后|接着|同时|再把|再将|并且/).map(sfExplicitMotion).filter(Boolean);
 if(explicit&&explicit!=='show'&&explicit!=='still')directives.push(explicit);
 if(wanted)directives.push(wanted);
 if(new Set(directives).size>1)problems.push('同镜动作不一致，请核对或拆成两镜。');
 let motion=wanted||(['drawer','doors','chair','tray'].includes(explicit)?explicit:'still');
 if(explicit&&!['still','drawer','doors','chair','tray','show'].includes(explicit))motion='unsupported';
 const actor=motion==='still'?null:rows.find(x=>x.rig===motion);
 if(motion!=='still'&&!actor)problems.push('缺少'+(sfRigNames[motion]||'对应')+'动作，需调整画面或补充绑定。');
 const pose=motion==='still'?'show':/收回|滑入|移回|向前移|合拢|合上|归位|复位|放回|关闭|关上|关门|推回|落下/.test(actionWords)?
  (/打开|拉出|提起|展开|拉开|滑出|伸出|后撤|后移|向外移/.test(actionWords)?'cycle':'close'):
  /保持|停在|静置/.test(actionWords.replace(/保持(?:画面|镜头|构图|机位|视角|焦距|主体|物件|物体|主体和部件)(?=在画|在镜|完整入画|不变|居中|稳定|清晰|和部件)/gu,''))?'hold':(['cycle','close','hold','open'].includes(shot.pose)?shot.pose:'open');
 const result={assets:rows.map(r=>r.id),cast:sfBlocking(rows),motion,actor:actor?.id||null,pose,
  reason:(manual?'手动复核':ranked[0]?.reason||'镜头主体')+' · '+selected.name+(rows.length>1?' · 同框 '+rows.slice(1).map(r=>r.name).join('、'):''),
  gap:[...new Set(problems)].join(' '),alternatives:ranked.filter(x=>x.row.type===selected.type&&x.row.id!==selected.id).slice(0,4).map(x=>x.row.id)};
 return result;
}

// An assembly is supplemental geometry keyed to the hash of an existing
// member. It does not change that member or make the same rig available on
// every cabinet. Missing/other families continue through the normal matcher.
const sfKitRoles={'FAYVEN.X02':'doors','FAYVEN.I01':'still','FAYVEN.K01':'drawer'};
const sfBasin=/水槽|洗涤池|洗菜槽|洗菜池|洗菜盆|厨房水池|水龙头|洗菜区|洗涤区/;
const sfFitTerms=t=>sfInFrame(t).replace(/\bsink\.01\b/gi,'厨房水槽')
 .replace(/fayven\.([ikx]\d\d)-f1\b/gi,(_,c)=>({'k01':'双炉背光收纳墙带水槽','i01':'浮光格栅岛台切配板','x02':'双门冷藏柜带内胆'})[c]||_);
const sfFitWords=shot=>[shot.subject,...(shot.props||[]),shot.visual].filter(Boolean).map(sfFitTerms).join('，');
function sfKitchenSet(index,shots,{series,goal,overrides,positionAware,matchFit}){
 const compatible=index.filter(r=>sfKitRoles[r.id]&&r.fit);
 if(compatible.length!==3||series&&series!=='auto'&&series!=='FAYVEN')return;
 const find=id=>compatible.find(r=>r.id===id);
 const [cold,prep,wall]=['FAYVEN.X02','FAYVEN.I01','FAYVEN.K01'].map(find);
 const texts=shots.map(s=>positionAware?sfPositionWords(sfFitWords(s)):sfFitWords(s));
 const compatibleText=t=>!sfFamilies.some(([f,rx])=>f!=='FAYVEN'&&rx.test(t))&&
  !index.some(x=>!find(x.id)&&t.includes(sfNormalize(x.name)))&&
  !sfAssetCodes(t).some(code=>!find(code));
 // Water fixtures are static. A kitchen basin may include a matching faucet,
 // but its presence cannot satisfy a request to show flow or a moving tap.
 const withoutFixtures=v=>v.replace(/水槽|洗菜池|洗涤池|洗菜槽|厨房水池|洗菜盆|水龙头|洗涤龙头|龙头/g,'');
 const unsupportedTap=/(?:打开|转动|拧开|拉出|旋转|开关|关闭|关掉|扳动|摇动|开合).{0,4}龙头|龙头.{0,4}(?:打开|关闭|转动|旋转|开合|喷水|流水|放水)/;
 const valid=texts.map((v,i)=>compatibleText(v)&&!sfOtherProduct.test(withoutFixtures(v))&&
  !unsupportedTap.test(v)&&(!v.includes('龙头')||sfBasin.test(v)||/厨|洗菜|洗涤|双炉/.test(v))&&
  !/卫浴|卫生间|洗漱|阳台|淋浴|茶水间|客厅|衣帽|浴室|出水|水流|放水|拆卸|拆除|旋转龙头|打开龙头|拆下|推拉门/.test(v)&&
  (!overrides?.[shots[i].index]||find(overrides[shots[i].index]))&&
  !(shots[i].assets||[]).some(code=>!find(code)));
 const signal=texts.filter((t,i)=>valid[i]).join('，');
 const wash=sfBasin.test(signal);
 const coldWork=/(冰箱|冷藏柜)/.test(signal)&&shots.some((s,i)=>valid[i]&&(s.motion==='doors'||sfExplicitMotion(texts[i])==='doors'));
 const slide=/(双炉背光收纳墙|浮光格栅岛台|双门冷藏柜|FAYVEN\.[IKX]0[12])/i.test(signal)&&
  shots.some((s,i)=>valid[i]&&(s.motion==='drawer'||sfExplicitMotion(texts[i])==='drawer'));
 const explicitFit=!!find(matchFit)||shots.some((s,i)=>valid[i]&&/fayven\.(?:k01|i01|x02)-f1\b/i.test([s.subject,...(s.props||[]),s.visual].join(' ')));
 if(!wash&&!coldWork&&!slide&&!explicitFit)return;
 if(!/岛台|备菜|洗菜|水槽|洗涤池|洗涤区|冷藏柜|冰箱|厨|双炉背光收纳墙|FAYVEN\./i.test(signal))return;
 const island=/岛台|中岛|砧板|菜板|切配|切菜|FAYVEN\.I01/i.test(signal);
 const fridge=/冷藏柜|冰箱|FAYVEN\.X02/i.test(signal);
 const hasWall=wash||slide||/厨墙|灶台|炉灶|双炉|炉墙|FAYVEN\.K01/i.test(signal);
 const walk=island&&fridge&&hasWall&&/动线|路线|过道|通道|让路|占位|走位|走一遍|路径|碰头|交错|错身/.test(signal+goal);
 const layout={'FAYVEN.X02':[-1550,0,0],'FAYVEN.K01':[540,0,0],'FAYVEN.I01':[-35,1950,0]};
 const actors=[...(fridge?[cold]:[]),...(hasWall?[wall]:[]),...(island?[prep]:[])];
 const identify=t=>{
  if(!t)return;
  const exact=compatible.find(r=>t.includes(sfNormalize(r.name))||sfAssetCodes(t).includes(r.id));
  if(exact)return exact;
  if(/冷藏柜|冰箱|冷藏区|取菜/.test(t))return cold;
  if(/岛台|中岛|砧板|切菜板|案板|菜板|切配/.test(t))return prep;
  if(sfBasin.test(t)||hasWall&&/龙头/.test(t)||/灶|抽屉|厨房|厨墙|烹饪台|厨柜|橱柜|操作台|炉墙|双炉|备菜台|洗菜/.test(t))return wall;
 };
 if(!actors.length)return;
 return (shot,i)=>{
  const t=texts[i],subject=sfFitTerms(shot.subject);
  if(!valid[i]||!identify(t)||!actors.includes(identify(t)))return;
  if(sfConcepts(t).some(c=>!['kitchen','fridge','island'].includes(c.type)))return;
  if((shot.props||[]).some(v=>!identify(sfFitTerms(v))))return;
  const manual=find(overrides?.[shot.index]),hero=manual||identify(subject)||identify(t);
  if(!actors.includes(hero)||manual&&identify(subject)&&manual!==identify(subject))return;
  const directives=t.split(/[，,。;；、]|然后|随后|接着|同时/).map(sfExplicitMotion).filter(Boolean);
  const explicit=shot.motion||'still';
  if(explicit!=='show'&&explicit!=='still')directives.push(explicit);
  if(new Set(directives).size>1||directives.some(d=>!['doors','drawer'].includes(d)))return;
  let motion=directives[0]||'still';
  const actor=motion==='doors'?cold:motion==='drawer'?wall:null;
  if(actor&&!actors.includes(actor)||motion==='doors'&&!/冷藏|冰箱|FAYVEN\.X02/i.test(t))return;
  if(motion==='drawer'&&/岛台(?:的|上|旁的)?抽屉|冰箱抽屉|冷藏柜抽屉/.test(t)&&!/厨墙|双炉|炉墙|地柜/.test(t))return;
  const position=motion==='still'?'show':/收回|归位|复位|合上|关闭|关上|推回/.test(t)?
    (/打开|拉出|拉开|滑出|伸出|开启/.test(t)?'cycle':'close'):
    ['cycle','hold','close','open'].includes(shot.pose)?shot.pose:/保持打开/.test(t)?'hold':'cycle';
  const rows=[hero,...actors.filter(a=>a!==hero)];
  const cast=rows.map(r=>({id:r.id,sha:r.sha,fit:r.fit.sha,rig:sfKitRoles[r.id],turn:0,pedestal:0,at:layout[r.id]}));
  const evidence=rows.map(r=>r.name+'（'+r.fit.label+'）');
  const detail=sfBasin.test(t)||sfBasin.test(shot.caption||'');
  const overview=shot.view==='wide'&&(!actor||/回看|全景|全貌/.test(t))||/全景|俯视全局/.test(subject);
  const route=walk&&/动线|路线|虚线|过道|通道|让路|占位|走位|路径|碰头|脚印|站位|错身|两人|第二个|二人|两个人|交错|会车/.test(t+(shot.caption||''));
  let focus=overview?'room':motion==='doors'?'cold':motion==='drawer'?'drawer':detail?'wash':hero===cold?'cold':hero===prep?'prep':'hob';
  if(motion==='drawer')focus='drawer';
  if(motion==='doors')focus='cold';
  // A destination named in the caption is not the start of a tracking shot.
  if(positionAware&&hero===cold&&!actor&&!overview&&sfPositionWords(shot.visual)!==shot.visual)focus='cold';
  if(!actor&&walk&&i===shots.length-1&&route)focus='room';
  const marker=route?(/让路|占位|会车|两人|两个人|第二个|二人|碰头|错身|交错|另一个/.test(t+(shot.caption||''))?'share':'trail'):'';
  return {assets:rows.map(r=>r.id),cast,motion,actor:actor?.id||null,pose:position,
   reason:'按原稿自动补件 · '+evidence.join('、')+(marker?'。地面标识为动线示意。':'。')+'示意模型，不作为实物配置依据。',
   gap:'',alternatives:[],assembly:{focus,marker,walk}};
 };
}
// Coordinates are shared, in millimetres. Track between work zones with an
// eased centre move. No pivot crosses behind the joinery or through a wall.
function sfCastBounds(shot,index){
 return shot.cast.map(item=>{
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
}
function sfWideSpan(shot,bounds,{x,y,z,lens,azimuth,pitch,span},portrait=false){
 const rad=Math.PI/180,up=pitch*rad;
 const range=shot.move==='slide'?[-5,0,5]:[0];
 for(const offset of range){
  const a=(azimuth+offset)*rad;
  for(const b of bounds)for(const i of [-1,1])for(const j of [-1,1])for(const k of [0,1]){
   const dx=b.x+i*b.w/2-x,dy=b.y+j*b.d/2-y,dz=b.z+k*b.h-z;
   const right=dx*Math.cos(a)-dy*Math.sin(a),plane=dx*Math.sin(a)+dy*Math.cos(a);
   const high=dz*Math.cos(up)-plane*Math.sin(up),forward=plane*Math.cos(up)+dz*Math.sin(up);
   const framing=portrait?Math.max(Math.abs(right)*16/9/.937,high/.736,-high/.49)*2:
    Math.max(Math.abs(right)*16/9,Math.abs(high))*2/.91;
   span=Math.max(span,(framing+forward*36/lens)/(shot.move==='push'?.945:1));
  }
 }
 return span;
}
// Centre the projected left/right edges, not the origin of the island.
// The cabinetry is one metre behind the focus and is taller than the island.
// Use the same portrait gate and swept bounds as other wide library shots.
function sfKitchenOverview(shot,index,mark){
 const bounds=sfCastBounds(shot,index);
 const a=mark.azimuth*Math.PI/180;
 let [x,y,z]=mark.look;
 const sides=bounds.flatMap(b=>[-1,1].flatMap(i=>[-1,1].map(j=>
  b.x+i*b.w/2-(b.y+j*b.d/2-y)*Math.tan(a))));
 x=Math.round((Math.min(...sides)+Math.max(...sides))/2);
 const span=Math.ceil(sfWideSpan(shot,bounds,{...mark,x,y,z,span:mark.span}));
 return {...mark,look:[x,y,z],span};
}
function sfKitchenCamera(s,index,frameKitchen){
 const {focus,marker,walk}=s.assembly;
 const level=s.view==='detail'?.78:s.view==='wide'?1.14:1;
 let [x,y,z,span,lens,azimuth,pitch]=({
  room:[-30,1005,720,8840,46,7,68],
  cold:[-1495,300,1080,3680,54,12,20],
  wash:[-390,91,920,2200,55,17,43],
  prep:[-535,1830,850,2490,49,11,49],
  drawer:[1045,807,596,2780,52,8,72],
  hob:[361,83,976,2530,55,12,39]
 })[focus];
 const extra={};
 if(focus!=='room')span=Math.round(span*level);
 if(focus==='drawer'||focus==='cold')span=Math.max(span,focus==='drawer'?2630:3530);
 if(focus==='room'&&s.cast.length===1){[x,y]=s.cast[0].at;span=s.cast[0].id==='FAYVEN.X02'?3700:6700;pitch=29}
 const text=s.visual+' '+s.caption;
 if(focus==='wash'&&/切配|砧板|切菜|菜板|转到|拿到|到岛台|移向岛台/.test(text)&&s.cast.some(c=>c.id==='FAYVEN.I01')){
  extra.end=[-507,1840,883];span=Math.max(span,2780);pitch=54;
 }else if(focus==='cold'&&sfBasin.test(text)&&s.cast.some(c=>c.id==='FAYVEN.K01')){
  extra.end=[-562,137,996];span=Math.max(span,3680);pitch=30;
 }
 if(walk&&marker){
  extra.path=marker;
  if(focus==='room'&&marker==='share'){pitch=74;span=7750;azimuth=6}
  if(focus==='drawer')span=Math.max(span,3110);
 }
 const mark={look:[x,y,z],span,lens,azimuth,pitch,...extra};
 return frameKitchen&&focus==='room'?sfKitchenOverview(s,index,mark):mark;
}

// Map a desired state, an explicit movement and the camera separately. The
// resolver only changes action metadata. It does not rewrite any descriptions.
export function sfResolveTransition({from,target,action='show',explicit=false,locked=false,frames=0}){
 if(![0,1].includes(from)||![0,1,undefined].includes(target))return {blocked:'没有可核实的部件初始位置。'};
 const unchanged={from,to:from,pose:'show'};
 if(action==='cycle')return locked?{blocked:'动作与持续展示要求冲突。'}:{from,to:0,pose:from?'close':'cycle'};
 if(explicit&&action==='close'&&!from)return {blocked:'要求拍摄复位，但前镜已在原位，无法无缝演示。'};
 if(explicit&&action==='open'&&from)return {from,to:1,pose:'hold'};
 const to=target??(action==='close'?0:action==='open'||action==='hold'?1:from);
 if(locked&&(from!==to||to===0))return {blocked:'需持续展示展开状态，不能强行收回。'};
 if(target===undefined)return {...unchanged,to,pose:action};
 if(from===to)return unchanged;
 if(!explicit&&frames<24)return {blocked:'原时长内无法连续完成状态变化。'};
 return {from,to,pose:to?'open':'close'};
}
// Positions after a verb are not necessarily preconditions. Interpret
// actions in their own clause, independent of a camera or reference move.
export function sfActPath(text){
 const path=[];
 for(const match of String(text||'').matchAll(/打开|拉出|拉到|拉至|向外拉|往外拉|提起|展开|拉开|滑出|伸出|后撤|后移|向外移|拿起|取出|端起|抬起|推开|开门|收回|滑入|移回|向前移|合拢|合上|归位|复位|放回|关闭|关上|关门|推回|落下/gu)){
  const side=/收回|滑入|移回|向前移|合拢|合上|归位|复位|放回|关闭|关上|关门|推回|落下/u.test(match[0])?0:1;
  if(path.at(-1)!==side)path.push(side);
 }
 return path;
}
function sfPartText(t){
 return String(t||'').replace(/(?:向|往)(?:画面)?(?:左|右|上|下|前|后)(?:侧|方|边)?(?=(?:缓缓|缓慢|慢慢|直线|平稳|水平|逐渐|沿轨道)*(?:拉出|滑出|拉开|推回|移回|拉到|拉至|打开|提起|放回))/gu,'')
  .replace(/(?:缓慢|缓缓|平稳|慢慢|逐渐|直线|水平|沿轨道)地?(?=拉出|滑出|拉开|推回|移回|拉到|拉至|打开|提起|放回)/gu,'');
}
export function sfMotionIntent(shot){
 const closed=new Set(),open=new Set();
 const original=String(shot.visual||'');
 // Read the predicate and its subject(s) within one clause. Do not strip
 // verbs such as 现在把…推回, or conflate a camera move with a part move.
 const visual=original.replace(/((?:冰箱门|冷藏柜门|门板|柜门|双门|两扇门|侧门|抽屉|餐椅|椅子|托盘|首饰盘|门)(?:(?:与|和|及|、|跟)(?:柜门|门板|抽屉|门|椅子|托盘))*)(?:均|都|各自|也|仍然|仍|一直|全程|始终)*(?:已经|已然|已|处于|保持(?:在|为)?|维持(?:在)?|仍处于|停在|处在)(?:完全|紧密|在|于)?(关闭|关着|闭合|关好|合拢|合上|关上|收回|推回|归位|原位|原处|复位|打开|展开|开启|拉开|拉出)(?:的?状态)?/gu,
  (_,parts,state)=>{
   const bucket=/^(?:打开|展开|开启|拉开|拉出)$/.test(state)?open:closed;
   if(/门/.test(parts))bucket.add('doors');
   if(/抽屉/.test(parts))bucket.add('drawer');
   if(/椅/.test(parts))bucket.add('chair');
   if(/盘/.test(parts))bucket.add('tray');
   return parts;
  });
 const cameraFree=visual.replace(/(?:镜头|摄影机|相机|机位)(?:缓慢|缓缓|逐渐|向左|向右|继续|慢慢|平稳地?)?(?:推回|推近|拉开|拉远|横移|平移|移动|推进|回到|滑动|滑出)/g,'');
 const explicit=sfExplicitMotion(sfPartText(cameraFree));
 const rig=shot.motion;
 const observed=(closed.has(rig)&&shot.pose==='close'||open.has(rig)&&['open','hold'].includes(shot.pose))&&
  !explicit&&!shot.lockAction;
 return {closed,open,explicit,projected:{...shot,visual:cameraFree,...(observed?{motion:'still',pose:'show'}:{})}};
}
function sfReconcileActor(cast,intent,shot,history){
 if(!cast.actor||shot.lockAction||cast.gap||cast.motion==='still')return;
 const visual=sfPartText(intent.projected.visual);
 const clauses=visual.split(/[，,。！？!?；;\n]/u);
 const active=clauses.filter(s=>sfExplicitMotion(s)===cast.motion);
 if(!active.length)return;
 // Never infer travel from a reference to the last frame.
 if(active.every(s=>/(?:保持|沿用|维持|仍在|停留在|处于|停在).{0,12}(?:拉出|展开|打开|提起|滑出|伸出)/u.test(s))){
  cast.pose='hold';return;
 }
 if(/(?:不许|不能|禁止|不可|不要|无需|没有|避免|未曾|并未|并不|别再|不得).{0,6}(?:拉|推|滑|开|关|收|合|放|提|抬|移)/u.test(visual))return;
 const path=sfActPath(clauses.filter(s=>!sfExplicitMotion(s)||sfExplicitMotion(s)===cast.motion).join('。')).join('');
 const previous=history.get(cast.actor);
 if(path==='10'){cast.pose='cycle';return}
 if(path==='01'||path.length>2){cast.gap='单镜无法按指定顺序完成全部动作。';return}
 const stops=/(?:停在|停留|停住|停下|静止|不动|保持|定格|拉到|拉至|维持|停顿)/u.test(visual);
 if(path==='1'&&(cast.pose==='hold'||stops)&&previous!==1)cast.pose='open';
 if(path==='0'&&cast.pose!=='close'&&previous===1)cast.pose='close';
}
function sfApplyState(cast,intent,history,index,shot,goal){
 const fixes=[];
 const touched=new Set([...intent.closed,...intent.open]);
 const rigs=cast.cast.map(c=>({c,rig:c.fit?c.rig:index.find(x=>x.id===c.id)?.rig}));
 for(const rig of touched){
  const items=rigs.filter(x=>x.rig===rig);
  if(items.length!==1)continue;
  const item=items[0].c;
  const actor=cast.actor===item.id,target=intent.closed.has(rig)?0:1;
  if(intent.open.has(rig)&&intent.closed.has(rig))return '同一部件的目标状态互相冲突。';
  if(actor&&intent.explicit===rig){
   if((cast.pose==='open'||cast.pose==='hold')!==!!target)return '同一部件的动作与目标位置冲突。';
   continue;
  }
  if(actor&&shot.lockAction)return '指定的动作不能被自动替换。';
  const from=history.get(item.id)??target;
  const step=sfResolveTransition({from,target,frames:shot.frames,
   locked:/全程|始终|一直|持续|不能|不要/.test(goal||'')&&/(?:全程|始终|一直|持续).{0,9}(?:展示内部|展示内侧|敞开|打开|展开|拉开|内部可见)|(?:不要|不得|不能)(?:收回|关上|关闭|复位)/.test(goal)});
  if(step.blocked)return step.blocked;
  if(step.pose!=='show'&&cast.actor&&!actor)return '原镜已有主体动作，无法同时驱动两个部件。';
  if(!history.has(item.id))history.set(item.id,from);
  if(step.pose!=='show'){cast.actor=item.id;cast.motion=rig;cast.pose=step.pose;}
  else if(actor){cast.actor=null;cast.motion='still';cast.pose='show';}
  fixes.push({id:item.id,rig,...step});
 }
 if(fixes.length)cast.continuity=fixes;
}

export function sfCastTimeline(index,shots,{goal,series,overrides={},fit=true,frameKitchen=true,positionAware=true,reconcile=false,matchFit}={}){
 const intents=reconcile?shots.map(sfMotionIntent):null;
 const kit=fit&&sfKitchenSet(index,intents?intents.map(x=>x.projected):shots,{goal,series,overrides,positionAware,matchFit});
 const result=[],poses=new Map(),anchors=new Map();
 const hasKitchen=fit&&Object.keys(sfKitRoles).every(id=>index.some(v=>v.id===id&&v.fit));
 for(const shot of shots){
  const prev=result.at(-1);
  const intent=intents?.[result.length],current=intent?.projected||shot;
  const assembled=kit&&kit(current,result.length);
  // Keep aliases local to each shot so different finishes don't become
  // additional props in both shots. Preserve intentional continuity.
  const scoped=index.filter(r=>!r.made||!r.inShots||r.inShots.includes(shot.index)||r.id===overrides[shot.index]);
  const related=prev&&index.find(r=>r.made&&r.id===prev.assets?.[0]);
  if(related&&!scoped.includes(related)&&!sfMadeHits(scoped,sfFitWords(shot)).length&&
     /同一|这个|刚才|原来|上一镜|延续|同款|原位|回看|仍是|继续|细节|特写/.test(shot.subject||''))scoped.push(related);
  const cast=assembled||sfMatchShot(scoped,current,{goal,series,previous:prev,override:overrides[shot.index],positionAware});
  const closed=new Set();
  if(intent){
   const previous=new Map(poses);
   if(!overrides[shot.index])sfReconcileActor(cast,intent,shot,previous);
   const problem=sfApplyState(cast,intent,previous,index,shot,goal);
   if(problem)cast.gap||=problem;
   else if(!cast.gap)for(const [id,state] of previous)poses.set(id,state);
  }else if(positionAware)sfPositionWords(shot.visual,closed);
  if(!assembled&&hasKitchen&&cast.gap){
   const request=sfFitWords(shot);
   if(sfBasin.test(request)){
    const other=sfUnmatched(scoped,request).replace(/水槽|洗菜池|洗涤池|洗菜槽|厨房水池|洗菜盆|水龙头|洗涤龙头|龙头/g,'').match(sfOtherProduct);
    if(other)cast.gap='厨房水槽已备好，仍缺少「'+other[0]+'」模型。';
    else if(/出水|放水|水流|流水|喷水|(?:打开|转动|拧开|拉出|旋转|开关|关闭|关掉|扳动|摇动).{0,4}龙头|龙头.{0,4}(?:打开|关闭|转动|旋转|开合)/.test(request))
     cast.gap='已有厨房水槽和固定龙头，尚不支持出水或操控龙头。可改拍洗菜区与切配台的位置。';
    else if(/卫浴|浴室|洗漱|洗手间|卫生间|淋浴|阳台/.test(request))
     cast.gap='当前水槽为厨房组件，不能代替本镜的洁具。';
    else if(/缺少「(?:洗菜池|洗涤池|洗菜槽|水池|龙头|水槽|洗菜盆)」/.test(cast.gap))
     cast.gap='已有厨房水槽，需与兼容的双炉厨墙搭配。请核对系列、同框配件和动作。';
   }
  }
  if(intent&&!assembled&&!shot.lockAction&&!overrides[shot.index])sfGroundPlane(cast,shot,index,anchors);
  for(const item of cast.cast){
   const rig=item.fit?item.rig:index.find(x=>x.id===item.id).rig;
   const initial=poses.get(item.id)??(cast.actor===item.id&&['close','hold'].includes(cast.pose)?1:0);
   const end=cast.actor===item.id?(cast.pose==='open'||cast.pose==='hold'?1:0):initial;
   item.rig=rig;item.from=initial;item.to=end;
   if(closed.has(rig)&&cast.cast.filter(v=>v.rig===rig).length===1){
    if(item.id===cast.actor&&cast.pose!=='close')cast.gap||='同一部件要求保持关闭又要展开，请核对动作。';
    if(item.id!==cast.actor&&initial)cast.gap||='上一镜部件仍展开，本镜要求保持关闭，请先安排复位。';
   }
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
  if(intent&&!cast.continuity)delete projected.continuity;
  if(!assembled)delete projected.assembly;
  projected.camera=assembled?sfKitchenCamera(projected,index,frameKitchen):sfLens(projected,index);
  result.push(projected);
 }
 if(kit){
  const fitted=new Set(result.flatMap(s=>s.cast.filter(x=>x.fit).map(x=>x.id)));
  for(const s of result)if(s.cast.some(c=>fitted.has(c.id)&&!c.fit))
   s.gap||='相邻镜头需要同一版组件，请核对这一镜的主体、配件与动作。';
 }
 return result;
}

// Compose in portrait space once. Both viewers consume these bounded,
// integer camera marks. The angle always stays on the same side of the axis.
// A view name alone (e.g. medium) does not express vantage. Preserve
// signed and explicitly edited takes. For a new, static subject use the
// approved text and measured bounds, never a product name or hardcoded set.
function sfRequestedView(s){
 const v=(s.visual||'').replace(/(?:不要|不作|无需|不用|避免|不采用|禁止)[^，。；！？]*/g,'');
 const spoken=s.caption||'';
 const planView=/前沿|前缘|前边缘|向前伸|往前伸|伸出去|(?:一端|一头|一侧|一边).{0,4}深|弧线|弧度|占地|占位|进深|深浅|前后错开|(?:两端|两头|两边).{0,7}(?:靠前|突出|前探)/.test(spoken)&&
  !/正面|平视|仰拍|低角度|侧面|低机位/.test(v);
 const above=planView||/(?:俯拍|俯视|俯瞰|俯看|下俯|俯身看|顶视|鸟瞰|正上方|垂直向下|从上(?:面|方|往下|向下)看)/.test(v)||
  /(?:从上(?:面|方|往下|向下)看|俯视|俯瞰|俯看|俯身看|往下俯|从高处往下看)/.test(spoken);
 const steep=/垂直俯|垂直向下|正上方|正俯|顶视|鸟瞰|从上(?:面|方|往下|向下)看/.test(v+' '+spoken);
 const shallow=/微俯|略俯|略高|轻微俯|稍高/.test(v);
 const oblique=/斜侧|侧前|侧方|侧面|侧视|斜前/.test(v);
 const straight=/正视|正对|正面(?:平视|视角|镜头)|平视正面|正前方/.test(v);
 const low=/贴地|低机位|低角度|从底部看|仰拍/.test(v);
 const elevated=/高机位|高角度/.test(v);
 const flat=/水平视角|平视/.test(v);
 if(!above&&!oblique&&!straight&&!low&&!elevated&&!flat&&!shallow)return null;
 // Conflicting instructions are intentionally left to the regular camera.
 if((low||flat)&&above||low&&elevated)return null;
 const pitch=low?3:shallow?24:above?(steep?74:56):elevated?38:flat?4:null;
 const azimuth=oblique?29:straight||above?5:null;
 return {pitch,azimuth};
}
// Choose an observation point only when adjacent evidence is staged with
// exactly the same default composition. Source wording is preserved so the
// ordinary asset binder can reproduce the effective camera on every load.
function sfSingleFitting(s){
 return s.assembly?.focus==='room'&&!s.assembly.walk&&!s.assembly.marker&&s.cast?.length===1&&s.cast[0].fit&&
  s.motion==='still'&&s.view==='wide'&&!s.camera?.end&&!s.camera?.path;
}
export function sfSuggestViews(shots,positions,brief,instructions=''){
 const locked=/(?:机位|视角|角度|运镜|镜头|构图|固定|静帧|静止|静物不动|不动|长镜|一镜到底|不切|留白|不转|不变|同款对照|同框对比|前后对比|对比图|正面|侧面|俯|仰|平视|正视|透视|鸟瞰|航拍)/u;
 if(!brief||brief.mode==='experience'||locked.test(instructions)||positions.length!==shots.length)return [];
 const exact=s=>JSON.stringify([s.cast,s.view,s.move,s.camera]);
 const eligible=(s,i)=>{
  const refs=positions[i];
  if(!s?.camera||s.camera.path||s.camera.end||s.cast?.length!==1||s.motion!=='still'||
   s.view!=='wide'||s.pose!=='show'||(s.assembly&&!sfSingleFitting(s))||s.guide||s.gap||s.quote||s.actor||s.continuity||
   s.cast[0].from||s.cast[0].to||s.visual.length>190||locked.test(s.visual)||sfRequestedView(s))return false;
  if(refs.length!==1||refs[0].mode!=='shape'||refs[0].zone||refs[0].witness&&refs[0].witness!=='appearance')return false;
  return !/(?:同一|对比|并列|同框|复现|回到|开场|定格|保持|首尾|之前|之后|不要|不必|避免|禁止|不换|不切)/u.test(s.visual);
 };
 const proposals=[];
 for(let i=1;i<shots.length;i++){
  const prev=shots[i-1],s=shots[i];
  if(!eligible(prev,i-1)||!eligible(s,i)||exact(prev)!==exact(s))continue;
  const ref=positions[i][0];
  if(ref.line===positions[i-1][0].line||positions[i+1]?.some(l=>l.line===ref.line))continue;
  const key=ref.line===brief.turn.line;
  const focus=ref.observed||s.caption;
  // Front elevation keeps alignments legible. Oblique viewpoints reveal
  // depth without crossing the axis. Keep the opening and its callback.
  const front=/(?:上下|左右|上沿|下沿|齐平|竖直|对齐|一排|排成|间隔|两旁|高度)/u.test(focus);
  const depth=/(?:里面|内侧|外侧|纵深|上面|侧边|两边|两侧|层次|侧边|拐角|转角)/u.test(focus);
  if(!key&&!front&&!depth||i===shots.length-1&&!key)continue;
  if(!key&&(positions[i+1]?.some(l=>l.line===brief.turn.line)||proposals.at(-1)?.index===i))continue;
  const cue=s.partFocus?.length?'从斜前方轻微俯视，观察选定部位。':front?'从正面平视看清相对位置。':depth?'从斜前方略高处观察轮廓。':'从斜前方观察整体结构。';
  proposals.push({index:s.index,cue});
 }
 return proposals;
}
// Only the optional candidate may fail here. Validation of the approved
// board and the final render take happen independently in the caller.
export function sfTryViews(task,edits,{bind,take,canUse}){
 if(!edits.length)return;
 try{
  const draft=structuredClone(task);
  for(const e of edits)draft.board.shots[e.index-1].visual+=' '+e.cue;
  bind(draft,draft.board);
  if(!canUse(draft))return;
  const before=take(task.board),after=take(draft.board),original=[];
  for(const {index} of edits){
   const mark=after.shots[index-1].camera,prior=before.shots[index-1].camera;
   if(!mark||!prior||![mark.azimuth,mark.pitch,mark.span].every(Number.isFinite)||
      !Number.isSafeInteger(mark.span)||mark.span<60||mark.span>38000||
      JSON.stringify(mark)===JSON.stringify(prior)||mark.span>prior.span*1.4)return;
   original.push({index,azimuth:prior.azimuth,pitch:prior.pitch,span:prior.span});
   before.shots[index-1].camera=mark;
  }
  // Do not adopt any incidental changes to assets, timing, poses or text.
  if(JSON.stringify(before)!==JSON.stringify(after))return;
  const proof=structuredClone(draft);
  bind(proof,proof.board);
  if(!canUse(proof)||JSON.stringify(take(proof.board))!==JSON.stringify(after))return;
  return {board:draft.board,before:original};
 }catch{return}
}
export function sfCompareView(shots){
 const first=shots[0].camera;
 const asks=shots.map(sfRequestedView).filter(Boolean);
 const view={lens:first.lens};
 for(const key of ['pitch','azimuth']){
  // A size-based default should not break a like-for-like comparison.
  // Only different explicit viewing directions justify separate angles.
  const values=new Set(asks.map(r=>r[key]).filter(v=>v!=null));
  if(values.size>1)return null;
  view[key]=values.size?[...values][0]:first[key];
 }
 return view;
}
export function sfObserveAngle(s,bounds){
 const mark=s.camera;
 if(!mark||!bounds?.length||s.motion!=='still'||mark.end||mark.path||s.assembly)return mark;
 const requested=sfRequestedView(s);
 if(!requested)return mark;
 const v=s.visual||'';
 const lens=mark.lens,pitch=requested.pitch??mark.pitch,azimuth=requested.azimuth??mark.azimuth;
 const look=[...mark.look];
 let span=mark.span;
 const full=s.view==='wide'||s.view==='medium'&&/全貌|完整|全景|整体外形|整体轮廓|整个轮廓/.test(v);
 if(full){
  const [x,y,z]=look;
  span=Math.ceil(sfWideSpan(s,bounds,{x,y,z,lens,pitch,azimuth,span:60}));
 }
 // Respect the station's integer gate. A frame that is too large
 // still goes to the existing overlap/size check instead of cropping.
 return {...mark,look,span,pitch,azimuth};
}

export function sfLens(shot,index){
 const bounds=sfCastBounds(shot,index);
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
 if(shot.view==='detail'&&shot.cast[0].mount==='wall'&&/花洒|顶喷/.test(focus)){
  const b=hero,hand=/手持|手喷/.test(focus),low=/混水|阀体|软管/.test(focus);
  z=b.z+b.h*(low ? .36 : hand ? .66 : .89);y=b.y+b.d*.2;
  span=Math.max(500,b.w*2.25,b.h*.46);pitch=low?7:hand?3:0;
 }
 if(shot.cast[0].id==='NINI.P08'){span=Math.max(span,265);pitch=43}
 // Wide shots must contain all eight corners, including the swept volume of
 // a moving object, at both ends of the dolly or lateral arc.
 if(shot.view==='wide'){
  span=sfWideSpan(shot,bounds,{x,y,z,lens,azimuth,pitch,span});
 }
 return {look:[x,y,z].map(Math.round),span:Math.round(span),lens,azimuth,pitch};
}

// These two optional presentation cues never enter sfTake. Neither cue
// counts as evidence for a performance, an aisle or a measured clearance.
export function sfStudioLight(mode,request=''){
 if(/(?:灯光|打光|布光|照明|侧光|光线|光源|背光|光照|柔光|日光|逆光|暖光|冷光|反光|夜景|剪影|调色|颜色|色温|色差|原色|原样|原貌|保持原光|同一束光|原来的光|固定光|亮度|曝光|阴影|明暗|材质|通透|透光)/u.test(request))return null;
 return mode==='experience'||mode==='appeal'?'soft':mode==='story'?'late':mode==='learn'||mode==='decision'?'day':null;
}
export function sfWalkingStudy(s,row,request=''){
 const item=s.cast?.[0];
 if(!item||s.cast.length!==1||item.id!==row?.id||item.sha!==row.sha||!/^[0-9a-f]{64}$/.test(row.sha)||
   (row.made?row.mount!=='floor'||item.mount!=='floor':row.support!=='地面')||
   item.pedestal||item.fit||item.turn!==0||item.from!==0||item.to!==0||
   item.at?.length!==3||!item.at.every(Number.isSafeInteger)||item.at[2]!==0||
   s.motion!=='still'||s.action!=='show'||s.pose!=='show'||s.view!=='wide'||s.guide||s.assembly||
   s.gap||s.actor||s.quote||!s.camera||s.camera.end||s.camera.path||!['push','slide','hold'].includes(s.move)||
   !Number.isSafeInteger(s.frames)||s.frames<72||sfRequestedView(s))return null;
 const text=s.caption||'',all=[request,text,s.visual].join('。');
 if(!/(?:试走|走一(?:遍|趟|圈)|走两步|走几步|来回走|走走看)/u.test(text)||
    /(?:空镜|无人|不要人|不加人|不含人|不出镜|不许人|(?:没有|不|别|禁止|避免|无须|无需|取消).{0,8}(?:人(?:物|体|影|形|像|出镜)|角色|行人|演员|模特|动[画作物]|走|示意)|纯(?:产品|静物|物件|空景)|只(?:要|拍|展示|看|有|保留|呈现).{0,5}(?:物|品|模型|主体|静物)|真人|实拍|实测|实际尺寸|尺寸标注|特写|俯拍|俯视|平视|侧拍|正面|仰拍|角度不变|(?:固定|同一|不变|不动|机位|锁定|镜头不动|角度不改).{0,5}(?:机位|镜头|构图|视角|不变|锁定|不动)|(?:保持|沿用|保留|改变).{0,6}(?:机位|镜头|角度|构图)|对比|对照|相同视角|同机位|左右分屏|第一人称|第一视角)/u.test(all)||
    /(?:测过|实景|足够|证明|保证|肯定|绝对|一定能|不会|完全能|轻松|通行|走得|走不|能走|走过去|试走了|挡住|堵|碰到|撞|卡住|放得|放不|左右|向[左右]|逆时针|顺时针|全程|通道|厘米|毫米|米宽|公分|多人|两人|孩子|小孩|儿童|轮椅|老人|抱|背着|提着|拿着|捧|拎|搬|推着|拉着|端着|跨过|伸手|触碰|抬腿|跑步|蹲下|坐下|上下楼|走一圈)/u.test(text+'。'+s.visual))return null;
 const [w,d,h]=row.dims||[];
 if(![w,d,h].every(Number.isFinite)||w<.55||w>3.65||d<.32||d>2.2||h<.40||h>2.6)return null;
 // One open bend around an external corner, on an otherwise empty set.
 // Do not imply a full lap, a floor plan or a pass/fail threshold.
 const radius=.77,approach=Math.min(d*.4,.54),distance=approach+radius*Math.PI/2+w*.9;
 const steps=Math.ceil(distance/.51);
 if((steps+1)*24>s.frames*2.55||s.frames>24*10)return null;
 const camera=sfWalkView(s,w,d,h,radius,approach);
 if(!camera||camera.span>38000)return null;
 return {kind:'walking',label:'试走示意 · 请到现场核对',dims:[w,d,h],radius,approach,steps,distance,camera};
}
// Portrait staging of two distinct volumes. A single box for the whole
// move would also include its empty corners and waste most of the frame.
function sfWalkView(s,w,d,h,r,approach){
 const [cx,cy]=s.cast[0].at,lens=50;
 const bounds=[{x:cx,y:cy,z:0,w:w*1000,d:d*1000,h:h*1000}];
 function body(x,y){
  bounds.push({x:cx+1000*x,y:cy+1000*y,z:0,w:900,d:900,h:1700});
 }
 body(-w/2-r,d/2-approach);
 for(let i=0;i<=6;i++)body(-w/2-r*Math.cos(i*Math.PI/12),d/2+r*Math.sin(i*Math.PI/12));
 body(.4*w,d/2+r);
 // For each camera, solve the projected edges for a common look point.
 // The narrower lower half leaves room for two lines of subtitles.
 let best=null;
 for(const azimuth of [-22,-39,-54,-63])for(const pitch of [39,48]){
  const a=azimuth*Math.PI/180,p=pitch*Math.PI/180;
  const sa=Math.sin(a),ca=Math.cos(a),sp=Math.sin(p),cp=Math.cos(p);
  let right=-Infinity,left=Infinity,top=-Infinity,bottom=Infinity;
  for(const b of bounds)for(const i of [-1,1])for(const j of [-1,1])for(const k of [0,1]){
   const x=b.x+i*b.w/2-cx,y=b.y+j*b.d/2-cy,z=k*b.h;
   const plane=x*sa+y*ca,u=x*ca-y*sa,v=z*cp-plane*sp;
   const depth=(plane*cp+z*sp)*36/lens;
   right=Math.max(right,u+.937*9/32*depth);left=Math.min(left,u-.937*9/32*depth);
   top=Math.max(top,v+.368*depth);bottom=Math.min(bottom,v-.245*depth);
  }
  const u=(right+left)/2,v=(top*.245+bottom*.368)/.613;
  const z=Math.min(h*.5,.78)*1000,plane=(z*cp-v)/sp;
  const look=[cx+ca*u+sa*plane,cy-sa*u+ca*plane,z].map(Math.round);
  const span=Math.ceil(sfWideSpan(s,bounds,{x:look[0],y:look[1],z:look[2],lens,azimuth,pitch,span:60},true));
  // Keep a readable front as well as a path. A slight elevation lets
  // viewers separate the actor in front from the object behind them.
  const cost=span*(1+.0015*Math.abs(azimuth+40)+.005*(48-pitch));
  if(!best||cost<best.cost)best={cost,mark:{look,lens,azimuth,pitch,span}};
 }
 return best?.mark;
}

// A static model may have a separate, verified version with additional
// parts. Its catalogue entry is the only vocabulary for this check.
function sfPartExcluded(clause,part){
 const i=clause.indexOf(part);
 if(i<0)return false;
 return /(?:不要|不用|不含|不带|不加|不装|不拍|不看|不选|不可|禁止|没有|无须|无需|避免|取消|去掉|除去|除开|其余|别加|别拍|省去|无(?!论|疑|关|意)|未装|缺少|不显示|不展示|不出现|不包括|不需要|还没|拿走|拆掉|拆除|移走)[^。！？；]{0,12}$/u.test(clause.slice(0,i))||
  /^(?:以外|除外|之外|不在|没有|不装|无需|不用|缺失|缺少|不出现|不要|先别|不入镜|去掉|拆除|移走|不存在|还没|不需要|不拍)/u.test(clause.slice(i+part.length));
}
function sfFittingParts(row){
 return (row?.fit?.label||'').split(/[、和与及，,]/u).map(v=>v.trim()).filter(v=>v.length>1);
}
export function sfFittingAllowed(row,...text){
 const terms=sfFittingParts(row);
 if(!terms.length||!row?.fit?.sha)return false;
 // An otherwise relevant edition can contain another part that is
 // expressly forbidden. It is an indivisible, signed asset.
 const clauses=text.join('。').split(/[，,。！？；!?;]/u);
 return !clauses.some(c=>/(?:不添|禁止|避免|不要|不带|不用|不加|不要增加|别加|不含).{0,6}(?:配件|补件|附件)/u.test(c)||
  terms.some(part=>sfPartExcluded(c,part)));
}
export function sfNamedParts(caption,row){
 if(!caption)return [];
 const terms=sfFittingParts(row);
 const clauses=caption.split(/[，,。！？；!?;]/u);
 return terms.filter(part=>clauses.some(c=>c.includes(part)&&!sfPartExcluded(c,part)));
}
export function sfBindVisibleParts(index,requests,decisions,options,request=''){
 const required=new Map();
 for(const s of decisions){
  if(s.gap||!s.cast?.length||s.cast.some(v=>v.fit))continue;
  for(const item of s.cast){
   const row=index.find(r=>r.id===item.id&&r.sha===item.sha);
   const parts=sfNamedParts(s.caption,row);
   if(!parts.length)continue;
   if(!required.has(item.id))required.set(item.id,new Map());
   required.get(item.id).set(s.index,parts);
  }
 }
 for(const [id,cues] of required){
  // Keep the edition consistent across the whole timeline. Ask the normal
  // assembly code to bind a verified variant. Never build filenames here.
  const row=index.find(r=>r.id===id);
  const group=decisions.flatMap((s,i)=>s.cast?.some(c=>c.id===id)?[i]:[]);
  if(group.some(i=>decisions[i].cast.length!==1||decisions[i].motion!=='still'||
      decisions[i].gap||decisions[i].pose!=='show'||decisions[i].actor||decisions[i].assembly||
      decisions[i].cast[0].from||decisions[i].cast[0].to||decisions[i].cast[0].turn||
      decisions[i].cast[0].pedestal||decisions[i].cast[0].at[2]||options.overrides?.[decisions[i].index]))continue;
  const groupRequests=group.map(i=>requests[i]);
  if(!sfFittingAllowed(row,request,...groupRequests.flatMap(s=>[s.visual,s.caption])))continue;
  const staged=sfCastTimeline(index,groupRequests,{...options,matchFit:id});
  if(staged.some((s,i)=>s.index!==decisions[group[i]].index||s.gap||s.cast?.length!==1||s.cast[0].id!==id||
   s.cast[0].fit!==row.fit.sha||s.motion!=='still'||s.pose!=='show'||s.actor||s.camera?.path||s.camera?.end)){
   for(const i of group){
    const s=decisions[i],parts=cues.get(s.index);
    if(parts)s.gap||='口播提到的'+parts.join('、')+'尚未匹配到当前主体的配套模型。';
   }
   continue;
  }
  for(const [j,i] of group.entries()){
   const s=staged[j],parts=cues.get(s.index);
   delete s.partFocus;
   if(parts)s.partFocus=parts;
   decisions[i]=s;
  }
 }
}
