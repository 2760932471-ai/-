// Identify the subject from the selected item first. A search query can describe
// a category or property the selected SKU does not actually have.
const apparel=/打底衫|针织衫|毛衣|卫衣|外套|羽绒服|连衣裙|衬衫|上衣|T恤/i;
const packaged=/饲料原料|预混料|饲料|粗提物|袋装|瓶装|盒装/;
const accessory=/太阳镜|墨镜|老花镜|近视眼镜|眼镜|花洒|水龙头|露营灯|角阀|灯具/;
function subject(text){
 for(const [pattern,style] of [[apparel,'apparel'],[packaged,'packaged'],[accessory,'general']]){
  const label=String(text).match(pattern)?.[0];
  if(label)return {style,label};
 }
 return null;
}

export function whiteBackground(text){
 let white=false;
 for(const part of text.split(/[，,。；;\n]/)){
  // A white-background source photo does not specify the finished background.
  const instruction=part
   .replace(/(?:基于|依据|根据|参照|参考|用|拿|把|以|上传的?)(?:所附|提供的|这张)?(?:商品)?(?:纯)?白底(?:商品)?(?:参考图|照片|原图|实拍图?|图)/g,'')
   .replace(/(?:原图|货图|素材|参考图|供应商图片)(?:的背景)?(?:本来|原本)?[为是]?(?:纯)?(?:白底|白色背景)|白底(?:原图|素材|参考图)/g,'');
  if(/(?:不要|不用|去掉|取消|避免|别用|不做|告别|拒绝).{0,5}(?:白底|白色背景|白背景)|(?:白底|白色背景|白背景).{0,6}(?:换成|改成|改为)|(?:背景|底色).{0,5}(?:换成|改成|改为)(?![^，。；]{0,3}(?:白色|白底|纯白))/.test(instruction))white=false;
  else if(/白底|白色背景|白背景|背景.{0,6}(?:白色|纯白)|纯白底色/.test(instruction))white=true;
 }
 return white;
}

const concepts={
 apparel:{name:'服饰杂志主图',direction:'按服饰画册拍摄，用完整轮廓与衣袖的自然走向组织画面。平铺时衣肩贴合台面，挂拍或上身时依据衣架或人体支撑形成自然垂坠。以服装本色选择能拉开明暗的背景色，柔和侧光表现面料实际可见的纹理，阴影引向主体。'},
 packaged:{name:'包装商品主图',direction:'用产品静物摄影突出包装正面，保留外形、标签、图案和原有文字。借用包装上的一种颜色做低饱和背景，台面与背景形成两个明度层次，用柔和轮廓光勾出袋身或瓶身边缘。不虚构包装背面、内装物或配料，不用功效图示。'},
 general:{name:'商品广告主图',direction:'选择最能辨认商品的视角，以偏轴构图建立一个焦点；从实物提取一种强调色，以前后台面的明暗差、定向侧光与自然投影衬出轮廓。道具必须和实际用途相关，商品已经清楚时留白。'}
};

export function mainImageLayout(brief,facts=[],productName='',hasReference=false,edits=[]){
 const fields=String(brief).split(/[，,；;。\n]/).map(v=>v.trim());
 const campaign=fields.map(v=>v.match(/^(?:活动名称|活动文案|活动)[：:]\s*([^。；]{1,32})$/)?.[1]).filter(Boolean).at(-1);
 const price=fields.map(v=>v.match(/^(?:确认售价|活动价|到手价)[：:\s]*[¥￥]?([1-9]\d{0,6}(?:\.\d{1,2})?|0\.\d{1,2})元?$/)?.[1]).filter(Boolean).at(-1);
 const points=facts.filter(f=>!f.startsWith('商品品类')&&f.length<=32).slice(0,2);
 const selected=subject(productName);
 const product=productName?selected:subject(brief);
 const concept=concepts[product?.style||'general'];
 const instructions=[brief,...edits].join('；');
 const white=whiteBackground(instructions);
 const textFree=/(?:不要|不用|不加|不放|去掉|禁止)(?:任何|所有|叠加)?(?:文字|文案|标题|字)|无字(?:图|版|主图)?|纯产品图/.test(instructions);
 let name=concept.name,direction=concept.direction;
 if(white){
  name='白底商品展示';
  direction='按用户指定的白底拍摄，保留完整轮廓、真实色彩和自然立体感。用拍摄角度、比例、安全边距与柔和方向光塑造主体。';
 }else if(campaign||price){
  name='活动价格主图';
  direction+=' 在商品之外预留一块完整留白排活动信息，价格与标题有清晰大小对比。';
 }else if(points.length||/卖点|功能展示|细节特写/.test(instructions)){
  name='卖点特写主图';
  direction+=' 选一个可见且有依据的细节作为次要焦点，以局部光照或克制的特写强调，保持一个完整主体。';
 }
 const captions=points.map(p=>p.replace(/^(.+?)颜色[：:]\s*(.+)$/,'$2$1').replace(/^款式[：:]\s*/,''));
 const title=selected?.label||(!productName&&product?.label);
 const copy=[title&&'品类标题「'+title+'」',campaign&&'活动名称「'+campaign+'」',price&&'零售价格「¥'+price+'」',...captions.map(p=>'商品特点「'+p+'」')].filter(Boolean);
 const typography=textFree?'画面不叠加文字，保留实物包装原有标识。':
  copy.length?'以下为可用文案：'+copy.join('、')+'。优先选一个短标题，必要时配一条有依据的副文案，按原文排版；手机缩略图上仍能辨认商品，文字避开主体。':
  '没有已确认的文案，依靠画面构图完成设计。';
 const reference=hasReference?'以所附商品原图为实物依据，保留同款商品的版型或包装、结构、配色和标志。重新设计画面中的摆放、背景和布光，不沿用供应商原图的页面排版、水印或装饰。':'';
 return {name,prompt:[reference,'制作一张面向商品列表的方形电商主图。设计方向：'+name+'。',direction,typography,
  '本次明确的背景、构图或版式修改优先。采购价、预计售价、销量、未经证实的性能与营销承诺均不作为上图文案。'].filter(Boolean).join('\n')};
}
