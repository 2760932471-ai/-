export const bathroomParent=/^(?:卫浴|卫浴用品|卫浴洁具|卫浴五金|五金卫浴|淋浴设备|淋浴器)$/;
export const parentOf=(name,target)=>name&&name!==target&&(
 name.length>=2&&target.endsWith(name)||/花洒$/.test(target)&&bathroomParent.test(name));
const normalize=value=>String(value||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const words=Intl.Segmenter&&new Intl.Segmenter('zh-Hans',{granularity:'word'});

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
