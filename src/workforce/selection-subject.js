export const bathroomParent=/^(?:卫浴|卫浴用品|卫浴洁具|卫浴五金|淋浴设备|淋浴器)$/;
export const parentOf=(name,target)=>name&&name!==target&&(
 name.length>=2&&target.endsWith(name)||/花洒$/.test(target)&&bathroomParent.test(name));
const normalize=value=>String(value||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const words=Intl.Segmenter&&new Intl.Segmenter('zh-Hans',{granularity:'word'});

// A qualifier and product noun sometimes occur apart or in reverse order.
// Only retain a lead when both full parts appear in ONE product title. This
// never expands a taxonomy grant, a keyword or a quantitative sales claim.
export function titleLead(title,category,path){
 const label=normalize(title),target=normalize(category);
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
