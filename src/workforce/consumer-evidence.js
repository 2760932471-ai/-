import {readBusinessTable} from '../../public/business-csv.js';

export function tmallProductUrl(value){
 try{
  const url=new URL(value);
  const id=url.searchParams.get('id');
  if(url.origin!=='https://detail.tmall.com'||url.username||url.password||url.pathname!=='/item.htm'||! /^\d{1,22}$/.test(id)||url.searchParams.getAll('id').length!==1)return null;
  return url.origin+'/item.htm?id='+id;
 }catch{return null;}
}

export function cleanReview(value,length=480){
 return String(value||'').replace(/\s+/g,' ').replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[a-z]+|(?:\+?86[- ]?)?1[3-9](?:[ -]?\d){9}|(?:\d[ -]?){8,}\d|(?:手机|微信|电话|地址|收件人|昵称|用户名|订单号|买家|旺旺)\s*[:：]\s*\S+/gi,'[已隐藏]').trim().slice(0,length);
}

// Keep contact/account columns out of analysis prompts, including when other
// skills run alongside consumer insight on the same upload.
export function safeBusinessMaterial(text,kind){
 if(kind!=='table')return text.split(/\r?\n/).map(line=>/^\s*(天猫|买家|用户|消费者)?(评价|评论|追评|问大家|提问|购前问题)(内容|原文)?\s*[:：]/.test(line)?cleanReview(line,650):line).join('\n');
 let table;
 try{table=readBusinessTable(text,{maxChars:60000,maxRows:3000});}catch{return '';}
 const keep=table.header.map((s,i)=>/昵称|姓名|店小二|用户名|用户ID|会员ID|旺旺|淘宝号|手机|电话|邮箱|订单号|收件|收货地址|地址信息|买家账号|账号|信用卡|证件号|微信号|^user(?:name|id)?$|^phone$|^e-?mail$/i.test(s)?-1:i).filter(i=>i>=0);
 if(!keep.length)return '';
 const encode=v=>/[,"\r\n]/.test(v)?'"'+v.replaceAll('"','""')+'"':v;
 const feedback=table.header.some(s=>comment.test(s)||presale.test(s)||/类型/.test(s));
 if(!feedback&&keep.length===table.header.length)return text;
 return [table.header,...table.rows].map((row,index)=>keep.map(i=>{
  const label=table.header[i];
  if(index&&/^(?:天猫)?(?:商品|宝贝|产品|竞品|详情|商品详情)?(?:链接|地址|URL)$/i.test(label)){
   const link=tmallProductUrl(row[i]);if(link)return link;
  }
  return encode(index&&feedback&&(comment.test(label)||presale.test(label)||/^(内容|原文|正文|SKU|规格|型号)$/i.test(label))?cleanReview(row[i]):row[i]);
 }).join(',')).join('\n');
}

const comment=/^(?:天猫|买家|用户|消费者|商品|客户)?(?:评价|评论|反馈|追评)(?:原文|内容|正文|详情|文本)?$|^(?:购买体验|使用体验|review|comment|ratecontent)$/i;
const presale=/^(?:问大家|问答|提问|问题|咨询|购前问题)(?:原文|内容|正文)?$/;
export function reviewTableRows(header,rows){
 const columns=header.map(s=>s.replace(/\s+/g,''));
 const link=columns.findIndex(s=>/^(?:天猫)?(?:商品|宝贝|产品|竞品|详情|商品详情)?(?:链接|地址|URL)$/i.test(s));
 const identifier=columns.findIndex(s=>/^天猫(?:商品|宝贝)?(?:编号|ID)$/i.test(s));
 const sku=columns.findIndex(s=>/^(SKU(?:名称|信息|规格)?|规格|型号|商品属性|版本|颜色分类|款式)$/i.test(s));
 const date=columns.findIndex(s=>/^(?:评价|评论|发布)?(?:日期|时间)$/.test(s));
 const kind=columns.findIndex(s=>/^(?:内容|反馈|样本)?类型$/.test(s));
 const content=columns.flatMap((s,i)=>comment.test(s)||presale.test(s)||kind>=0&&/^(内容|原文|正文)$/.test(s)?[i]:[]);
 return rows.flatMap(cells=>content.flatMap(i=>{
  const text=cleanReview(cells[i]);
  if(!text||text.length<2||/^(?:此用户|用户|买家|系统)?(?:未填写|没有填写|默认好评|系统默认|未及时评价|暂无评价|[好中差]评$)|^[\s….*⭐★！。~]+$/.test(text))return [];
  if(kind>=0&&/商家回复|客服|卖家回复|广告/.test(cells[kind]))return [];
  const item=tmallProductUrl(cells[link])||tmallProductUrl('https://detail.tmall.com/item.htm?id='+cells[identifier]);
  return [{text,...(item?{item}:{}),sku:cleanReview(cells[sku],80),date:cleanReview(cells[date],36),
   kind:presale.test(columns[i])||kind>=0&&/问答|提问|购前|问大家|咨询/.test(cells[kind])?'购前提问':'使用评价'}];
 }));
}

export function reviewSamples(evidence){
 const seen=new Set(),samples=[],bySku=new Map();
 let duplicates=0,omitted=0;
 for(const row of evidence){
  let rows=[];
  if(row.kind==='table'){
   try{const table=readBusinessTable(row.text,{maxChars:60000,maxRows:3000});rows=reviewTableRows(table.header,table.rows);}catch{continue;}
  }else{
   for(const line of row.text.split(/\r?\n/)){
    const match=line.match(/^\s*(?:[-•]|\d+[.、])?\s*((?:天猫|买家|用户|消费者)?(?:评价|评论|追评|问大家|提问|购前问题)(?:内容|原文)?)\s*[:：]\s*(.+)/);
    if(match)rows.push(...reviewTableRows([match[1]],[[match[2]]]));
   }
  }
  for(const record of rows){
   const item=tmallProductUrl(row.source)||record.item;
   const key=JSON.stringify([item,record.kind,record.sku,record.text.replace(/\s/g,'')]);
   if(seen.has(key)){duplicates++;continue;}
   seen.add(key);
   if(samples.length>=120){omitted++;continue;}
   const sku=record.sku||'规格未标注';
   const group=JSON.stringify([item,sku]);
   const counts=bySku.get(group)||{sku,...(item?{item}:{}),reviews:0,questions:0};
   counts[record.kind==='使用评价'?'reviews':'questions']++;
   bySku.set(group,counts);
   samples.push({id:row.id+'-'+samples.length,title:record.kind,source:item||cleanReview(row.source,140),...record,
    materialTitle:cleanReview(row.title,160),...(row.observedAt?{observedAt:row.observedAt}:{})});
  }
 }
 const reviews=samples.filter(x=>x.kind==='使用评价').length;
 const scope={reviews,questions:samples.length-reviews,duplicates,omitted,bySku:[...bySku.values()],
   truncated:!!omitted||evidence.some(row=>row.truncated),basis:'同商品、规格、类型、正文去重，仅代表本次可读样本。'};
 return {evidence:samples,scope};
}

// Only public product words from the user's request may be sent to search.
// Neither a model-supplied URL nor free-form text from an attachment is a target.
export function tmallSearchUrl(term){
 const query=typeof term==='string'?term.trim():'';
 if(query.length<2||query.length>36||!/^[\p{L}\p{N} ·-]+$/u.test(query)||/\d{8}|手机号|收件人|用户名|微信|密码|地址|订单号|^([去在]?[搜查找看]*)?(?:天猫|评论|评价|商品|消费者洞察|选品|产品|买家|链接|同款)+$/i.test(query))return null;
 const url=new URL('https://list.tmall.com/search_product.htm');
 url.searchParams.set('q',query);
 return url.href;
}

export function tmallTableProducts(materials){
 const products=new Set();
 for(const row of materials){
  if(row.kind!=='table')continue;
  let table;
  try{table=readBusinessTable(row.text,{maxChars:60000,maxRows:3000});}catch{continue;}
  for(const [index,label] of table.header.entries()){
   const id=/^天猫(?:商品|宝贝)?(?:编号|ID)$/i.test(label);
   if(!id&&!/^(?:天猫)?(?:商品|宝贝|产品|竞品|详情|商品详情)?(?:链接|地址|URL)$/i.test(label))continue;
   for(const values of table.rows){
    const v=values[index];
    const url=tmallProductUrl(id&&/^\d{1,22}$/.test(v)?'https://detail.tmall.com/item.htm?id='+v:v);
    if(url)products.add(url);
   }
  }
 }
 return [...products];
}
