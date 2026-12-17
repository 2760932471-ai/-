export const bathroomParent=/^(?:卫浴|卫浴用品|卫浴洁具|卫浴五金|五金卫浴|淋浴设备|淋浴器)$/;
export const parentOf=(name,target)=>name&&name!==target&&(
 name.length>=2&&target.endsWith(name)||/花洒$/.test(target)&&bathroomParent.test(name));
const normalize=value=>String(value||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const words=Intl.Segmenter&&new Intl.Segmenter('zh-Hans',{granularity:'word'});

// Use one window for the briefing and the actual BI date filter. A
// separate market comparison in the question may cover a different period.
export function listingWindowDays(brief){
 const clauses=String(brief||'').split(/[。；;，,！!？?\n]+/).map(normalize);
 const range=/(?:近|过去)([1-9]\d?|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])[天日]/;
 const scope=clauses.find(s=>/边界bi|上新监控|监控店铺|店铺上新|上新|上架/.test(s)&&range.test(s));
 const duration=(scope||clauses.find(s=>range.test(s)))?.match(range)?.[1];
 if(!duration)return 3;
 if(Number(duration))return Number(duration);
 const digit=c=>'零一二三四五六七八九'.indexOf(c==='两'?'二':c);
 const [tens,ones]=duration.split('十');
 return ones===undefined?digit(tens):(tens?digit(tens):1)*10+(ones?digit(ones):0);
}

// A department is a search boundary, not a product name and not proof
// that the store sells any given item. Match the leaf, not a breadcrumb
// containing an unrelated item or a marketing word in the shop name.
export const defaultSelectionCategory='卫浴五金';
export const bathroomScope=value=>/^(?:卫浴五金|五金卫浴)(?:配件)?$/.test(normalize(value));
const branch=/^(?:家装主材|家居建材|家具建材|厨房卫浴|厨卫|卫浴|卫浴用品|卫浴洁具|浴室用品|家装五金|卫生间用品)$/;
const goods=/(?:手持|恒温|增压|头顶|顶喷)?花洒|淋浴(?:器|喷头|柱|软管|滑杆|套装|龙头)|水龙头|(?:厨房|厨用|面盆|浴缸|洗手盆|洗脸盆|冷热|入墙|抽拉|水槽|卫浴|台盆|浴室柜|洗衣机)龙头|角阀|地漏|毛巾(?:架|杆|环|挂钩)|浴巾架|马桶(?:盖|刷|配件|喷枪|水件)|妇洗器|顶喷|下水器|面盆下水|水槽下水|浴室柜|(?:浴室|卫生间|卫浴|淋浴|洗手间)(?:免打孔|壁挂|打孔|不锈钢|太空铝|防水|吸盘|挂墙式)*(?:置物架|挂件|挂钩|收纳架|纸巾盒|纸巾架|肥皂盒|皂架|镜柜|扶手|拖把夹|拖把架)/;
const accessory=/喷头|软管|龙头|喷枪|挂件|挂钩|置物架|收纳架|纸巾架|纸巾盒|皂盒|皂托|转接头|分水器|拖把夹|拖把架|滑杆|三通阀|止水阀|水嘴/;
const waterFilters=/^(?:家装主材\/)?(?:卫浴五金|五金卫浴)\/(?:过滤器\/)?净水器$/;
const leafOf=path=>normalize(path).split(/[/>＞·]/).filter(s=>s&&!/^(?:全部|全部类目|不限|未知|未标注|[-—]+)$/.test(s)).at(-1)||'';
export function sinkCategory(path){
 const value=normalize(path);
 if(/配件|下水器|皂液|沥水|清洁|五金工具|五金\/工具|甲醛/.test(value))return '';
 const leaf=leafOf(value.replace(/^.*(?:…|\.{3})[>\/›]*/,'').replace(/›/g,'/'));
 if(/^(?:厨盆|洗菜盆|洗菜池)(?:单品|单盆)$/.test(leaf))return '水槽单品';
 if(/^(?:厨盆|洗菜盆|洗菜池)套餐$/.test(leaf))return '水槽套餐';
 return /^(?:水槽单品|水槽套餐)$/.test(leaf)?leaf:'';
}
// Unknown intermediate names can be useful. Known incompatible leaves
// cannot be used to reach an unrelated department, even on model advice.
export function categoryRoute(label,category){
 const value=normalize(label),target=normalize(category);
 if(!value||!target||/甲醛|五金\/?工具|毛衣|(?:\(|（)\d+(?:\)|）)$/.test(value))return false;
 const sink=sinkCategory(value);
 if(/^水槽(?:单品|套餐)?$/.test(target)){
  if(sink)return target==='水槽'||sink===target;
  return !/套餐|单品|配件|下水|龙头|皂液|沥水|清洁|花洒|地漏|马桶|卫浴五金/.test(value);
 }
 if(/^(?:卫浴五金|五金卫浴)/.test(target)||departmentProduct(target,'卫浴五金')){
  if(sink||/(?:^|\/)厨房(?:龙头)?(?:\/|$)|水槽|厨盆|洗菜盆/.test(value))return false;
  if(/花洒/.test(target)&&!/^卫浴五金/.test(target)){
   if(/龙头|地漏|马桶|毛巾架/.test(value))return false;
   if(!/配件|套装|套餐/.test(target)&&/花洒(?:套装|配件|套餐)/.test(value))return false;
  }
 }
 return true;
}
// Explicit requests and the two roles of a planned open search are
// deliberately distinct. A page title or a model response grants neither.
export function sinkScopeFor(process,siteId){
 const target=normalize(process?.category);
 if(/^水槽(?:单品|套餐)?$/.test(target))return target;
 if(!bathroomScope(target)||process.channelGuide!=='muyaju'||process.scopeSource!=='employee'||
    process.kitchenSinks!==true||!process.research?.sweep)return '';
 const mission=process.research.sources?.find(s=>s.id===siteId&&s.sweep&&s.subject==='product');
 if(siteId==='agent-browser-sycm'&&mission?.category==='水槽单品')return '水槽单品';
 if(siteId==='agent-browser-dmp'&&mission?.fallbackCategory==='水槽')return '水槽';
 return '';
}
// An explicit sink request still needs evidence of the actual item. The
// brief alone cannot identify a single basin, a kit or its accessories.
export const requiresProductSubject=process=>process?.scopeSource==='employee'||/^水槽(?:单品|套餐)?$/.test(normalize(process?.category));
// The employee and the independent reviewer must see the same narrow
// exceptions as the reader. A plan never proves the site was actually read.
export function stationCategories(process){
 if(!bathroomScope(process?.category))return;
 const sycm=sinkScopeFor(process,'agent-browser-sycm');
 const dmp=sinkScopeFor(process,'agent-browser-dmp');
 if(!sycm&&!dmp)return;
 return {...(sycm?{'agent-browser-sycm':'仅核实水槽单品，剔除套餐和配件。'}:{}),
  ...(dmp?{'agent-browser-dmp':'优先卫浴五金，切换失败时只允许引用已核实类目的厨房水槽。单品和套餐分别判断，不能作为花洒的依据。'}:{})};
}
export function kitchenSinkPath(path){
 const value=normalize(path).replace(/[>›]+/g,'/');
 return /^(?:家装主材\/)?(?:厨房\/(?:厨盆\/水槽\/)?|厨盆\/水槽\/)[^/]+$/.test(value)?sinkCategory(value):'';
}
export function sinkRow(path,item,target='水槽'){
 const leaf=sinkCategory(path),title=normalize(item);
 if(!title||!/^水槽(?:单品|套餐)?$/.test(target))return false;
 if(leaf?target!=='水槽'&&leaf!==target:!!leafOf(path))return false;
 if(!/(?:水槽|洗菜(?:盆|池)|厨盆|洗碗池|大单槽|厨房单槽)/.test(title))return false;
 if(/配件|清洁剂|除臭|防霉|防溅|密封条|挡水|滤网|塞子|皂液器|沥水篮|置物架|水槽店|清除剂|毛衣|水槽(?:清洁|过滤|垫|架|盖|刷|贴)/.test(title))return false;
 const type=leaf||target;
 const contents=title.replace(/(?:不含|不带|不配|不送|不包含|无)(?:冷热|抽拉|厨房)?水?龙头/g,'');
 const bundle=/套餐|套装|组合装|(?:带|含|[+配送])(?:冷热|抽拉|厨房)?水?龙头/.test(contents);
 if(/下水器|下水管|龙头|喷头|沥水架/.test(contents)&&
    !/(?:水槽|厨盆|单槽|双槽|洗菜盆)(?:套装|套餐|组合装)|(?:含|带|配|送|\+)(?:(?:冷热|抽拉|厨房)?水?龙头|下水器)/.test(contents))return false;
 if(type==='水槽单品'&&bundle)return false;
 if(type==='水槽套餐'&&/水槽单品|单盆不含/.test(title))return false;
 return !!leaf||target==='水槽'||title.includes(target);
}
export function departmentProduct(value,path){
 const name=normalize(value);
 const product=name.match(goods)?.[0];
 if(product)return product;
 if(waterFilters.test(normalize(path)))return name.match(/净水器|过滤器/)?.[0]||'';
 // Generic accessories need a specific context on the same record.
 if(departmentCategory(path)||/卫浴五金|五金卫浴|浴室|卫生间/.test(name))
  return name.match(accessory)?.[0]||'';
 return '';
}
export function departmentCategory(path){
 const leaf=leafOf(path);
 return bathroomScope(leaf)||goods.test(leaf)||/^(?:龙头|淋浴设备|卫浴挂件|卫浴配件|卫浴水暖五金)$/.test(leaf)||
  waterFilters.test(normalize(path));
}
export function departmentBranch(path){
 return branch.test(leafOf(path));
}
// Shared ordering for the two sites' different category pickers. Never
// prefer an unrelated leaf merely because it starts with the word 卫浴.
export function departmentPriority(name){
 const leaf=leafOf(name);
 if(bathroomScope(leaf))return 6;
 if(departmentCategory(leaf))return 5;
 if(!departmentBranch(leaf))return 0;
 if(/^卫浴|浴室|卫生间/.test(leaf))return 4;
 return leaf==='厨房卫浴'?3:1;
}
export function departmentRow(path,item){
 const leaf=leafOf(path),name=normalize(item);
 // A wide or missing category needs a recognizable item on this very row.
 // A mismatching leaf must never inherit relevance from the page title.
 if(leaf&&!departmentBranch(leaf)&&!departmentCategory(path))return false;
 return name?!!departmentProduct(name,path):departmentCategory(path);
}

// A qualifier and product noun sometimes occur apart or in reverse order.
// Only retain a lead when both full parts appear in ONE product title. This
// never expands a taxonomy grant, a keyword or a quantitative sales claim.
export function titleLead(title,category,path){
 const label=normalize(title),target=normalize(category);
 if(/^水槽(?:单品|套餐)?$/.test(target))return sinkRow(path,label,target);
 if(bathroomScope(target))return !!label&&departmentRow(path,label);
 if(!label||target.length<4||target.length>24||!/^[\p{L}\d]+$/u.test(target))return false;
 const leaf=normalize(path).split('/').at(-1);
 if(leaf&&!leaf.includes(target)&&!parentOf(leaf,target))return false;
 if(/配件|套装|套餐|套件|组合装|件套|适用|专用|替换件|收纳架/.test(label))return false;
 if(label.includes(target))return true;
 if(!words)return false;
 for(const {index} of words.segment(target)){
  if(index<2||index>target.length-2)continue;
  const before=target.slice(0,index),after=target.slice(index);
  if(before!==after&&label.includes(before)&&label.includes(after))return true;
 }
 return false;
}
