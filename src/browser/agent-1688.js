import {readOfferCards} from '../../public/offer-cards.js';
import {readOfferDetail} from '../../browser-connector/offer-detail.js';
import {embeddedOfferCandidates,offerPhotos} from '../../public/offer-photos.js';
import {cleanOffers,isSourcingQuery,offerFacts,sourcingURL} from '../../public/sourcing.js';
import {privateWebSubject} from '../../public/goal-language.js';
import {publicOfferDetail} from '../taskflows/offer-search.js';

// Runs in the page. Verify the document and read its offers in one evaluation.
// Only the canonical URL and the fixed, bundled readers are injected.
function inspect(entry,readCards,readDetail,embedded){
 const expected=new URL(entry),here=new URL(location.href);
 const text=document.title+' '+(document.body?.innerText||'').slice(0,2000);
 if(/Access denied|403 Forbidden|拒绝访问/i.test(text))return {blocked:'restricted'};
 if(/^(login|passport)\.(?:1688|taobao|tmall)\.com$/.test(here.hostname))return {blocked:'login'};
 if(here.origin!==expected.origin)return {blocked:'changed'};
 if(/安全验证|请完成.{0,8}验证|滑动验证|拖动滑块/.test(text))return {blocked:'verification'};
 if(/访问受限|访问异常/.test(text))return {blocked:'restricted'};
 if(/请先登录|登录后(?:可见|查看)|扫码登录/.test(text)||
  [...document.querySelectorAll('input[type=password]')].some(el=>el.getClientRects().length))return {blocked:'login'};
 if(here.pathname!==expected.pathname||here.username||here.password)return {blocked:'changed'};
 if(readCards){
  if(here.searchParams.getAll('keywords').length!==1||here.searchParams.get('keywords')!==expected.searchParams.get('keywords'))
   return {blocked:'changed'};
  return {entry,rows:readCards()};
 }
 const sku=expected.pathname.match(/^\/offer\/(\d+)\.html$/)[1];
 const detail=readDetail(sku);
 if(!detail)return {blocked:'changed'};
 const photos=[...detail.white,...embedded(sku),...detail.photos].filter(src=>typeof src==='string'&&src.length<=2048)
  .map(src=>src.split(/[?#]/)[0]).slice(0,48);
 // Keep only Product offers for this SKU. Never export scripts, page text,
 // account data or prices from recommendations. Preserve CNY and tier context.
 const quotes=[];
 const sameItem=value=>{
  try{
   const u=new URL(value,here);
   return u.origin===here.origin&&u.pathname===here.pathname&&!u.username&&!u.password;
  }catch{return false;}
 };
 const quantity=q=>q&&({unitCode:q.unitCode,unitText:q.unitText,value:q.value,minValue:q.minValue});
 for(const script of document.querySelectorAll('script[type="application/ld+json"]')){
  try{
   const data=JSON.parse(script.textContent);
   for(const item of [data['@graph']||data].flat()){
    if(item?.['@type']!=='Product'||item.url&&!sameItem(item.url)||typeof item.name!=='string')continue;
    for(const o of [item.offers].flat()){
     if(!o||!sameItem(o.url||item.url)||quotes.length>=12)continue;
     const s=o.priceSpecification,seller=o.seller;
     quotes.push({'@type':'Product',url:entry,name:item.name.slice(0,160),offers:{
      price:o.price,lowPrice:o.lowPrice,priceCurrency:o.priceCurrency,eligibleQuantity:quantity(o.eligibleQuantity),
      priceSpecification:s&&{price:s.price,priceCurrency:s.priceCurrency,referenceQuantity:quantity(s.referenceQuantity),eligibleQuantity:quantity(s.eligibleQuantity)},
      seller:typeof seller==='string'?seller:{name:seller?.name,identifier:seller?.identifier?.value||seller?.identifier}
     }});
    }
   }
  }catch{}
 }
 return {entry,photos,facts:detail.facts,quotes};
}

function safe(value){
 return typeof value==='string'&&!privateWebSubject(value)&&!/(?:https?:\/\/|[<>]|微信|收件人|会员名|账号|订单号|cookie\b|bearer\s)/i.test(value);
}
function images(...values){
 return offerPhotos(...values).map(src=>src.split('?')[0]);
}
function offers(rows){
 if(!Array.isArray(rows))return [];
 return cleanOffers(rows.slice(0,40).filter(r=>safe(r?.title)).map(r=>({
  title:r.title,url:r.url,price:r.price,terms:safe(r.terms)?r.terms:'',repurchase:r.repurchase,
  quoteNotes:Array.isArray(r.quoteNotes)?r.quoteNotes.filter(safe):[],
  photos:images(r.photo,r.photos),supplierName:safe(r.supplierName)?r.supplierName:undefined,
  supplierId:safe(String(r.supplierId??''))?r.supplierId:undefined
 })));
}
function detailResult(page,sku){
 const photos=images(page.photos),facts=offerFacts(page.facts).filter(safe);
 const json=JSON.stringify(Array.isArray(page.quotes)?page.quotes.slice(0,12):[]).replaceAll('<','\\u003c');
 const {quote}=publicOfferDetail('<script type="application/ld+json">'+json+'</script>',sku);
 const [selected]=quote?offers([quote]):[];
 return {sku,photo:photos[0]||'',photos,facts,...(selected?{quote:selected}:{})};
}

export function createAgent1688({openSession,delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 async function challenge(driver){
  try{return await driver?.blocked?.()===true;}catch{return false;}
 }
 async function collect(entry,sku){
  const readers=sku?'null,'+readOfferDetail+','+embeddedOfferCandidates:String(readOfferCards);
  const expression='('+inspect+')('+JSON.stringify(entry)+','+readers+')';
  let session,obstacle='';
  try{
   session=await openSession('1688');
   await session.open(entry);
   let rows=[],best;
   for(let i=0;i<7;i++){
    if(i)await delay(550);
    const page=await session.evaluate(expression);
    if(page?.blocked||page?.entry!==entry){
     obstacle=page?.blocked||'changed';
     throw Error();
    }
    if(sku){
     const current=detailResult(page,sku);
     best=best?{...best,...(current.quote?{quote:current.quote}:{}),facts:offerFacts([...best.facts,...current.facts]),
      photos:images(best.photos,current.photos),photo:best.photo||current.photo}:current;
     if(best.photo&&(best.facts.length||i>=2))break;
    }else{
     rows=cleanOffers([...rows,...offers(page.rows)]);
     if(rows.length>=12)break;
     if(i>=1&&i<5)await session.scroll('down');
    }
   }
   // A login iframe may overlay otherwise valid-looking offers. Don't deliver
   // the obscured background to the task even if it contains usable prices.
   if(await session.blocked?.()){
    obstacle='challenge';
    throw Error();
   }
   return sku?best:rows;
  }catch(error){
   if(error?.code==='BROWSER_BUSY')throw Error('1688 浏览器正在使用中，请完成当前操作后重试。');
   if(['login','verification','challenge'].includes(obstacle)||await challenge(session)){
    const reason=obstacle==='login'?'登录':obstacle==='verification'?'验证':'登录或验证';
    const prompt='1688 需要'+reason+'，请点击「接管浏览器」处理后继续任务。';
    try{await session.handoff?.(prompt);}
    catch{throw Error('1688 页面暂时无法接管，请在工作台的「连接器」中重新打开 1688。');}
    throw Error(prompt);
   }
   if(obstacle==='restricted')throw Error('1688 限制访问当前页面，请检查访问范围。');
   if(obstacle==='changed')throw Error('1688 页面与本次商品或搜索词不一致，未使用该页。');
   throw Error(/超时/.test(error?.message)?'1688 页面读取超时，请稍后重试。':'agent-browser 未能读取 1688 页面，请检查网络或页面状态。');
  }finally{
   try{await session?.close();}catch{throw Error('1688 浏览器会话未正常结束，请稍后重试。');}
  }
 }
 return {
  async search(query){
   if(!isSourcingQuery(query,{literalQuery:true})||privateWebSubject(query)||/[:@\\?#&=\u0000-\u001f]|(?:微信|手机号|地址|订单号|账号|密码|姓名|收件人)\s*：/.test(query))
    throw Error('请使用不含链接或私密信息的 1688 商品词。');
   return collect(sourcingURL(query));
  },
  async detail(sku){
   if(typeof sku!=='string'||!/^\d{1,24}$/.test(sku))throw Error('1688 商品编号无效');
   return collect('https://detail.1688.com/offer/'+sku+'.html',sku);
  }
 };
}
