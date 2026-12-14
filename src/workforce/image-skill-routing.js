import {requestParts,workspaceSourcesOnly,privateWebSubject} from '../../public/goal-language.js';
import {whiteBackground} from './main-image-layout.js';
import {discoverPublicMethod} from './public-skill-methods.js';

// Keywords are evaluated locally. Only public category and technique vocabulary
// is used for discovery, never a product listing, brief, attachment or SKU.
const families = [
  {id:'apparel', label:'服装', match:/服装|服饰|毛衣|针织衫|打底衫|衬[衣衫]|上衣|大衣|外套|羽绒服|卫衣|夹克|连衣裙|牛仔裤|长裤|短裙|[TtＴ]恤|运动裤|\b(?:apparel|clothing|sweater|shirt|dress|trousers)\b/i,
    terms:['apparel','garment','clothing','服装','服饰','衣物'], method:'服装摄影', guidance:'保留实拍中的领口、袖长、下摆与可见织纹。'},
  {id:'pet_food', label:'宠物食品与饲料', match:/猫粮|狗粮|宠物食品|宠物罐头|饲料|预混料|pet food|animal feed/i,
    terms:['pet food','feed packaging','packaged food','宠物食品','饲料','食品包装'], method:'袋装食品与饲料静物', guidance:'保持袋身或罐体的实际形态，正面呈现原有标签，保留商标、规格和封口。仅在商品原图已有依据时呈现内装物。'},
  {id:'food', label:'食品饮品', match:/食品|饮品|饼干|茶叶|饮料|巧克力|面包|果汁|坚果|冻干|水果|酸奶|咖啡豆|牛奶|\b(?:food|beverage|coffee beans|cookie|chocolate)\b/i,
    terms:['food','beverage','食品','饮品','食物'], method:'食品商品静物', guidance:'包装实拍保留原有标签与份量，散装食品按实际形态和数量摆放。用柔和侧光表现表面纹理，画面只呈现有依据的食材。'},
  {id:'electronics', label:'数码电器', match:/耳机|充电器|充电宝|蓝牙音箱|路由器|显示器|电动牙刷|数码|电器|电子产品|键盘|鼠标|露营灯|\b(?:electronics|headphones|charger|keyboard|speaker)\b/i,
    terms:['electronics','device','gadget','数码','电器','电子产品'], method:'数码产品静物', guidance:'以参考图可核对的实际面板为主视角，用边缘光分开机身和背景。保留真实按键、接口和屏幕状态，配件仅展示参考图中可见的件数。'},
  {id:'packaging', label:'包装商品', match:/袋装|瓶装|盒装|罐装|包装袋|包装盒|化妆水|洗发水|护肤品|\b(?:bottled|packaging|packaged|cosmetics)\b/i,
    terms:['packaging','bottle','packshot','包装','瓶身'], method:'包装商品静物', guidance:'主包装正面完整，结合材质控制反光。保留原有标识、标签、封口和图案，不重绘背面成分。'},
  // These categories supply search vocabulary but do not claim a local specialist.
  {id:'jewelry',label:'珠宝首饰',match:/珠宝|首饰|项链|耳环|戒指|手链|\b(?:jewelry|jewellery|necklace|earrings?)\b/i,terms:['jewelry','jewellery','gemstone','珠宝','首饰']},
  {id:'glassware',label:'玻璃器皿',match:/玻璃器皿|玻璃杯|水晶杯|高脚杯|\b(?:glassware|wine glass)\b/i,terms:['glassware','glass','玻璃','玻璃器皿']},
  {id:'footwear',label:'鞋靴',match:/运动鞋|跑鞋|球鞋|高跟鞋|皮鞋|短靴|鞋靴|\b(?:footwear|shoes?|sneakers?)\b/i,terms:['footwear','shoe','sneaker','鞋靴','鞋']},
  {id:'watches',label:'手表',match:/腕表|手表|\b(?:watches|wristwatch)\b/i,terms:['watch','timepiece','腕表','手表']}
];

const generic={id:'general',label:'通用商品',terms:[]};
const techniques=[
  {match:/焦点堆[栈叠]|景深合成|focus stack/i,terms:['focus stacking','焦点堆栈','景深合成']},
  {match:/偏振|polariz/i,terms:['cross polarization','polarization','偏振']},
  {match:/微距|macro/i,terms:['macro photography','macro lens','micro photography','微距']},
  {match:/暗场|dark.field/i,terms:['dark field','暗场']},
  {match:/逆光|轮廓光|背光|backlit/i,terms:['backlighting','backlight','rim light','逆光','轮廓光','背光']},
  {match:/胶片|复古风|复古感|film look/i,terms:['film photography','film look','胶片','复古']},
  {match:/水下|underwater/i,terms:['underwater','水下']},
  {match:/悬浮|爆炸图|分解图|exploded view/i,terms:['exploded view','exploded diagram','分解图','爆炸图','悬浮']}
];

const facets=[
  {id:'support',label:'承托与接触阴影',terms:['flat lay','flat-lay','flatlay','contact shadow','contact shadows','接触阴影','平铺'],guidance:'核对承托面与接触阴影，接触位置、重力方向和透视一致。'},
  {id:'light',label:'柔光',terms:['softbox','diffused light','diffused lighting','soft lighting','soft light','柔光','柔和侧光','漫射光'],guidance:'使用大面积柔光塑造明暗，保留商品边缘与暗部层次。'},
  {id:'fidelity',label:'实物还原',terms:['original color','true color','true-to-life','preserve texture','color accuracy','真实色彩','保留纹理','颜色还原','原有颜色'],guidance:'按参考图核对可见的颜色、轮廓、比例和表面细节。'},
  {id:'reflection',label:'反光控制',terms:['polarizing filter','polarizer','cross polarization','reflection control','control reflections','反光控制','偏振','控反光'],guidance:'调整光源或偏振方向，保留材质所需的高光，避免反光遮住标签和轮廓。'},
  {id:'macro',label:'细节近摄',terms:['focus stacking','macro shot','macro photography','macro lens','微距','焦点堆栈','景深合成'],guidance:'对单一可核实细节做近摄，使辨认商品的关键部位同时清楚。'},
  {id:'hierarchy',label:'图文层次',terms:['typographic hierarchy','visual hierarchy','headline placement','图文层次','文字层级','标题位置'],guidance:'如允许加字，先在缩略图下检查标题与主体的视觉顺序，副文案弱化一级。无字图只突出商品轮廓。'},
  {id:'framing',label:'构图留白',terms:['negative space','clean background','safe margin','uncluttered background','留白','安全边距','干净背景'],guidance:'为商品边缘与附加文字留出明确空间，检查缩略图中主体仍然完整可辨。'}
];

function classifySubject(productName, category, brief) {
  const hits=text=>families.filter(family=>family.match.test(text));
  for (const field of [productName, category]) {
    const matches=hits(field||'');
    if (matches.length) return matches[0];
  }
  if (productName || category) return generic;
  const matches=hits(brief);
  return matches.length===1 ? matches[0] : generic;
}

const poses=[
  {id:'flat',pattern:/平铺|摊平|flat[ -]?lay/i,guide:'将衣服真实平铺于台面，衣肩和躯干自然塌下。俯拍压平的领口、衣袖和下摆，保留贴面的接触阴影。'},
  {id:'model',pattern:/模特|真人[穿上]|上身(?:图|照|效果|展示|穿搭)?|试穿|on[ -]model/i,guide:'由真人模特穿着，肩部、袖笼和衣摆须随人体受力，保留实际版型与合身程度。'},
  {id:'hanger',pattern:/挂拍|衣架|悬挂拍摄|on (?:a )?hanger/i,guide:'使用可见且有实际承托作用的衣架，肩线贴住衣架，衣袖与下摆顺重力垂下。'}
];
function apparelPose(text) {
  let pose;
  const excluded=new Set();
  for (const clause of text.split(/[，,。；;\n]/)) {
    for (const poseType of poses) {
      const found=poseType.pattern.exec(clause);
      if (!found) continue;
      if (/(?:不要|不用|避免|别用|取消|不想要|拒绝|去掉|不做|改掉).{0,4}$/.test(clause.slice(0,found.index)) ||
          /^(?:图|照)?(?:换成|改成|改为)/.test(clause.slice(found.index+found[0].length))) {
        excluded.add(poseType.id);
        if (pose===poseType) pose=undefined;
      } else {
        excluded.delete(poseType.id);
        pose=poseType;
      }
    }
  }
  return pose || [poses[0],poses[2],poses[1]].find(p=>!excluded.has(p.id));
}

function onlinePreference(text) {
  let requested=false, disabled=false;
  for (const clause of text.split(/[，,。；;\n]/)) {
    if (/(?:不要|不允许|禁止|不必|不用|不|别)(?:再|去)?(?:联网|上网|外搜|网上|全网)|仅用(?:本地|库内)|只用(?:本地|库内)|offline only/i.test(clause)) {disabled=true;requested=false;}
    else if (/全网|联网|上网|网上|从网[上络]|externa[l]|search (?:the )?web/i.test(clause)) {requested=true;disabled=false;}
  }
  return {requested,disabled};
}

function taxonomyTerm(value) {
  // Optional field from a public catalog taxonomy; free-text product names
  // and user-entered categories are never substituted for it.
  return typeof value==='string' && !sensitiveLabel.test(value) && /^(?:[\p{Script=Han}]{2,14}|[a-z]{2,16}(?:[ -][a-z]{2,16}){0,3})$/u.test(value) ? value : '';
}

const nonCategory=/厂家|批发|热卖|直销|新品|型号|货号|颜色|厂供|现货|旗舰|定制|工厂|品牌|款式|包装|快递|官方|供应|商家|专用|便携|礼品|赠品|包邮|新款|图片|商品|同款|正品|抢购|专业|推荐|规格|链接|发货|高档|男女|适用|特别|特殊|原装|升级|装饰|包税|配件/;
const sensitiveLabel=/内部|私密|代号|客户|秘密|保密|未发布|未发售|测试|待发布|私域|project|confidential|secret|internal|unreleased/i;
const segmenter=new Intl.Segmenter('zh-CN',{granularity:'word'});

function publicListingNoun(publicTitle) {
  if (typeof publicTitle!=='string'||!publicTitle||publicTitle.length>250||sensitiveLabel.test(publicTitle)) return '';
  const label=publicTitle.normalize('NFKC')
    .replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]+/gi,' ')
    .replace(/【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)/g,' ')
    .replace(/[\w.-]*\d[\w.-]*/g,' ');
  // Only transmit a single lexical word from a confirmed public listing.
  // Prefer its Chinese product noun over suffixes such as a style/color code.
  const words=Array.from(segmenter.segment(label),part=>part.segment);
  const chinese=words.filter(word=>/^[\p{Script=Han}]{2,8}$/u.test(word)&&!nonCategory.test(word));
  if (chinese.length) return chinese.at(-1);
  const english=words.filter(word=>/^[a-z][a-z]{2,20}$/i.test(word)&&!/^[A-Z]+$/.test(word)&&
    !/^(new|model|style|series|edition|gift|size|pack|holes?|premium|portable|black|white|pcs|sale|free|shipping|handmade|suppl(?:y|ier)|for|with)$/i.test(word));
  return english.at(-1)?.toLowerCase()||'';
}

function publicRequestedCategory(brief, online) {
  if (!online) return '';
  const field=brief.match(/(?:商品品类|商品类别|公开品类|公开类目|category)\s*[：:]\s*([^,，。;；!?！？\n]{2,48})(?=$|[,，。;；!?！？\n])/i)?.[1]?.trim().toLowerCase();
  return field && !sensitiveLabel.test(field) ? taxonomyTerm(field) : '';
}

export function classifyImageRequest({productName='', category='', publicCategory='', publicProductName='', brief='', edits=[], kind='main', allowWeb=true}={}) {
  const family=classifySubject(productName, category||publicCategory, brief);
  const text=[brief,...edits].join('；');
  let technique;
  for (const clause of text.split(/[，,。；;\n]/)) {
    const mentions=techniques.map(item=>({item,hit:item.match.exec(clause)}))
      .filter(mention=>mention.hit).sort((a,b)=>a.hit.index-b.hit.index);
    for (const {item,hit} of mentions) {
      const cancelled=/(?:不要|不用|不做|避免|取消|去掉|别用).{0,4}$/.test(clause.slice(0,hit.index)) ||
        /^(?:摄影)?(?:改为|改成|换成)/.test(clause.slice(hit.index+hit[0].length));
      if (!cancelled) technique=item;
      else if (technique===item) technique=undefined;
    }
  }
  const preference=onlinePreference(text);
  const requested=requestParts(text);
  const explicit=publicRequestedCategory(requested.requested,preference.requested);
  const taxonomy=taxonomyTerm(publicCategory) || (family===generic ? publicListingNoun(publicProductName) || explicit : '');

  const requestedSpecialty=technique || /特殊(?:布光|摄影|拍法)|摄影技法|特殊场景/.test(text);
  const restricted=allowWeb===false||preference.disabled||workspaceSourcesOnly(requested.requested,requested.excluded)||privateWebSubject(text);
  const layoutStudy=kind==='main'&&/(?:参考|借鉴|找|看|研究|调研).{0,10}(?:主图模板|主图版式|封面设计)/.test(requested.requested);
  const shouldSearch=!restricted&&(preference.requested||layoutStudy||!family.method||!!requestedSpecialty);
  const terms=family.terms.length ? family.terms : (taxonomy ? [taxonomy] : ['product photography','product photo','product mockup','商品摄影','产品摄影','商品主图']);
  const subject=family.terms[0]||taxonomy||'';
  const output=kind==='detail'?'detail':'main';
  const white=whiteBackground(text);
  const pose=family.id==='apparel'?apparelPose(text):undefined;
  // No cross-product reuse when the subject or the requested technique is ambiguous.
  const matchKey=(family!==generic||taxonomy)&&!(requestedSpecialty&&!technique)
    ? ['image-v1',family.id,taxonomy,output,pose?.id||'',white?'white':'',technique?.terms[0]||''].join('|') : '';
  return {family,categoryLabel:(family===generic && taxonomy)||family.label,kind:output,technique,shouldSearch,restricted,matchKey,terms,
    canReuse:!!matchKey&&!restricted&&!preference.requested&&!edits.length,
    query:[subject,technique?.terms[0],kind==='detail'?'product detail photography':layoutStudy?'product photography layout typography':'product photography', 'SKILL.md'].filter(Boolean).join(' '),
    white,pose,
    explicitComposition:/俯拍|仰拍|角度|占比|占画面|焦距|镜头|特写|平铺|[0-9]+\s*(?:度|%|mm)/i.test(text)};
}

function localMethod(intent) {
  const {family,kind,pose,white}=intent;
  const detail=kind==='detail';
  const name=(family.method||'商品静物摄影')+' · '+(detail?'详情图':'主图');
  const parts=[
    family.guidance||'参照已确认的商品外观，通过真实承托面、接触阴影和清楚的轮廓展示形态。',
    pose?.guide,
    white?'成品使用用户指定的白色背景，用接触阴影区分边缘。':'',
    detail?'以实际可见的结构、标签或材质为细节焦点，局部方向与商品整体一致。':'保证列表缩略尺寸下可辨认主体，构图与文案避开关键部位。'
  ];
  return {id:'image.'+(family.method?family.id:'general')+'.'+kind,name,source:'local',category:family.id,kind,
    discovery:'not_needed',reason:'按'+intent.categoryLabel+'和'+(detail?'详情展示':'列表主图')+'匹配'+(family.method?'本地专项方法':'通用方法')+'。',guidance:parts.filter(Boolean).join('\n')};
}

function techniqueParameters(parameters={}, intent) {
  const notes=[];
  if (!intent.explicitComposition&&!intent.pose) {
    if (Number.isFinite(parameters.cameraAngleDegrees)) notes.push('参考机位角度 '+parameters.cameraAngleDegrees+'°');
    if (Number.isFinite(parameters.subjectCoveragePercent)) notes.push('参考主体占幅 '+parameters.subjectCoveragePercent+'%');
    if (Number.isFinite(parameters.focalLengthMm)) notes.push('参考摄影焦距 '+parameters.focalLengthMm+' mm');
  }
  if (!intent.explicitComposition && Number.isFinite(parameters.lightAngleDegrees)) notes.push('参考布光角度 '+parameters.lightAngleDegrees+'°');
  return notes;
}

export async function selectImageSkill(input, services={}) {
  const intent=classifyImageRequest(input);
  const local=localMethod(intent);
  const accepted=intent.canReuse && services.acceptedMethods?.slice(0,50).find(previous=>
    previous?.source==='web' && previous.matchKey===intent.matchKey && previous.sourceUrl && previous.revision &&
    Array.isArray(previous.matchedFacetIds) && previous.matchedFacetIds.some(id=>facets.some(f=>f.id===id)));
  if (accepted) return publicSelection(local,intent,accepted,'reused');
  const request={category:'商品摄影',scopeKey:intent.matchKey,query:intent.query,subjectTerms:intent.terms,
    techniqueTerms:intent.technique?.terms,facets,allowWeb:intent.shouldSearch};
  let found;
  try {
    if (services.resolveMethod) {
      found=await services.resolveMethod(request);
    } else if (intent.shouldSearch) {
      if (!services.search||!services.read) return {...local,discovery:'unavailable',reason:local.reason+'当前无可用的公开检索服务。'};
      found=await discoverPublicMethod(request,services);
    }
  } catch {
    return {...local,discovery:'unavailable',reason:local.reason+'公开检索未完成，已采用本地方法。'};
  }
  if (found) return publicSelection(local,intent,found,found.fromLibrary?'library':'hit');
  if (intent.restricted) return {...local,discovery:'restricted',reason:local.reason+'本次仅使用本地方法。'};
  if (!intent.shouldSearch) return local;
  return {...local,discovery:'miss',reason:local.reason+'公开检索未找到正文可核对的适配技能。'};
}

function publicSelection(local,intent,found,discovery) {
  const adopted=facets.filter(facet=>found.matchedFacetIds.includes(facet.id));
  const instructions=[...adopted.map(f=>f.guidance),...techniqueParameters(found.parameters,intent)];
  const reason=discovery==='reused'?'沿用当前工作空间已验收的同类图片技能版本':
    discovery==='library'?'从工作空间技能库找到适配的摄影方法':'已从公开技能正文核对适用于'+intent.categoryLabel+'的拍摄方法';
  return {...local,id:found.id,name:found.name,source:'web',discovery,fromLibrary:discovery==='library',matchKey:intent.matchKey,sourceUrl:found.sourceUrl,
    revision:found.revision,parameters:found.parameters||{},
    matchedFacetIds:adopted.map(f=>f.id),reason:reason+'，本图采用'+adopted.map(f=>f.label).join('、')+'。',
    guidance:[local.guidance,...instructions,'本次明确的摆放、背景、文字和用光要求优先。'].join('\n')};
}
