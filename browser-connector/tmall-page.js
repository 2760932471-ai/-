// Serialized by chrome.scripting.executeScript. References live only in the
// extension's isolated world for this document, never in site-controlled HTML.
export async function readTmallPage({entryUrl,action,snapshotId,ref,value,nextId,probe=false}){
 const key='__workbenchTmallObservation';
 const productUrl=href=>{
  try{
   const url=new URL(href);
   const [id,...extra]=url.searchParams.getAll('id');
   if(url.origin==='https://detail.tmall.com'&&!url.username&&!url.password&&url.pathname==='/item.htm'&&
     !extra.length&&/^\d{1,22}$/.test(id))return url.origin+'/item.htm?id='+id;
  }catch{}
  return null;
 };
 const search=entryUrl?.startsWith('https://list.tmall.com/search_product.htm?q=');
 const matches=()=>{
  if(!search)return !!entryUrl&&productUrl(location.href)===entryUrl;
  const url=new URL(location.href),terms=url.searchParams.getAll('q');
  if(url.origin!=='https://list.tmall.com'||url.pathname!=='/search_product.htm'||terms.length!==1||!terms[0])return false;
  return url.origin+url.pathname+'?'+new URLSearchParams({q:terms[0]})===entryUrl;
 };
 const changed={error:'天猫已离开指定商品或搜索结果，请核对登录和页面。'};
 if(!matches())return changed;
 const visible=el=>el.isConnected&&!!el.getClientRects().length&&!el.closest('[hidden],[aria-hidden="true"]')&&
  (el.checkVisibility?el.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(el).visibility!=='hidden');
 const clean=(s,n)=>String(s||'').replace(/\s+/g,' ').replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[a-z]+|(?:\+?86[- ]?)?1[3-9](?:[ -]?\d){9}|(?:\d[ -]?){8,}\d|(?:手机|微信|电话|地址|收件人|昵称|用户名|订单号|买家|旺旺)\s*[:：]\s*\S+/gi,'[已隐藏]').trim().slice(0,n);
 function obstacle(){
  const text=(document.body?.innerText||'').slice(0,7000);
  if([...document.querySelectorAll('input[type=password],iframe[src*="login.taobao.com"],iframe[src*="login.tmall.com"]')].some(visible)||
    /请先登录|登录后.{0,8}(?:评论|评价)|扫码登录/.test(text))return '请在 Chrome 的天猫页面完成登录后重试。';
  if(/请完成.{0,8}验证|访问.{0,6}(?:受限|限制)|仅限中国大陆|请拖动滑块|please\s+(?:drag the slider|slide)\s+to verify|verify to ensure normal access|Access denied|403 Forbidden/i.test(text)||
   [...document.querySelectorAll('#nocaptcha,iframe[src*="captcha"],iframe[src*="_tmd_"]')].some(visible))return '天猫页面需要验证或访问受限，请在 Chrome 中处理后重试。';
  return '';
 }
 const blockedResult=blocked=>({blocked,text:'',controls:[],tables:[]});
 const reviewRows='[data-review-item],.rate-grid tr,.rate-list .rate-item,[class*="Comment--"],[class*="commentItem--" i],[class*="reviewItem--" i]';
 function labelOf(el){
  if(!visible(el)||el.closest('a,form,[disabled],[aria-disabled="true"],[contenteditable],input,textarea,select,[role="link"]')||
     el.closest(reviewRows)||el.querySelector('button,a,input,form,[role="button"],[role="tab"]'))return '';
  const label=(el.innerText||'').replace(/\s+/g,'');
  // Only review navigation, never generic "more", review writing or store actions.
  if(!/^(?:查看|展开|进入)?(?:全部|累计|所有|用户|买家|商品|宝贝|更多)?(?:评价|评论|追评)(?:[(（]?[0-9.]{1,7}[千万wWkK]?\+?[)）]?)?[>›»→]?$/.test(label))return '';
  const unsafe=/发布|发表|提交|写评价|修改|删除|回复|购买|收藏|加购|订单|支付|问大家|点赞|关注/;
  if(unsafe.test([el.getAttribute('aria-label'),el.title,el.parentElement?.closest('button,[role="button"]')?.innerText].join('')))return '';
  return label;
 }
 function candidates(){
  const rows=[],seen=new Set();
  for(const link of document.querySelectorAll('a[href*="detail.tmall.com/item.htm"]')){
   if(!visible(link))continue;
   const url=productUrl(link.href);
   if(!url||seen.has(url))continue;
   const titleNode=[...link.querySelectorAll('[class*="title" i],[data-title]')].find(visible);
   const image=[...link.querySelectorAll('img[alt]')].find(visible);
   const title=clean(titleNode?.innerText||link.title||link.innerText.trim()||image?.alt,96);
   if(!title)continue;
   seen.add(url);rows.push([title,url]);
   if(rows.length>=20)break;
  }
  return rows.length?[[['商品标题','天猫链接'],...rows]]:[];
 }
 function reviews(){
  const excluded='[class*="reply" i],[data-merchant-reply],[data-review-author],[class*="nickname" i],[class*="userName" i],[class*="author--" i],button,script,style';
  // A counter, seller response or profile may be nested inside a content field.
  function visibleText(node){
   const tree=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
   const pieces=[];
   while(tree.nextNode()){
    const parent=tree.currentNode.parentElement;
    if(parent&&visible(parent)&&!parent.closest(excluded))pieces.push(tree.currentNode.data);
   }
   return pieces.join('');
  }
  const rows=[['评价内容','SKU','日期']];
  for(const row of document.querySelectorAll(reviewRows)){
   if(!visible(row))continue;
   const field=(selector,n)=>{
    for(const node of row.querySelectorAll(selector)){
     if(!visible(node)||node.closest(excluded))continue;
     const text=clean(visibleText(node),n);
     if(text)return text;
    }
    return '';
   };
   const content=field('[data-review-content],.tm-rate-fulltxt,.rate-content,[class*="content--" i],[class*="commentContent--" i],[class*="reviewContent--" i]',120);
   if(!content)continue;
   const sku=field('[data-review-sku],.rate-sku,[class*="sku--" i],[class*="skuInfo--" i]',72);
   const date=field('[data-review-date],.tm-rate-date,time,[class*="date--" i]',36);
   rows.push([content,sku,date]);
   if(rows.length===30)break;
  }
  while(JSON.stringify(rows).length>4900)rows.pop();
  return rows.length>1?[rows]:[];
 }
 function buttons(){
  const items=[];
  for(const el of document.querySelectorAll('button,[role="button"],[role="tab"],[class*="tab" i],[class*="viewAll" i],[class*="showAll" i],[class*="show-all" i],[class*="showRate" i],[class*="reviewBtn" i],[class*="commentBtn" i]')){
   const label=labelOf(el);
   if(!label||items.some(item=>item.el.contains(el)))continue;
   items.push({el,label});
   if(items.length>=60)break;
  }
  return items;
 }
 // A handoff can expose a status code but never the page's actual message.
 // Do not act, return page data or invalidate any outstanding snapshot.
 if(probe){
  const blocked=obstacle();
  const readable=!blocked&&!!(search?candidates().length:reviews().length||buttons().length);
  if(readable||probe!=='status')return {readable};
  return {readable,reason:!blocked?'unreadable':blocked.includes('登录')?'login':'verification'};
 }
 const prior=globalThis[key];
 globalThis[key]=null;
 if(action!==undefined){
  if(search||!prior||!snapshotId||prior.id!==snapshotId||prior.entryUrl!==entryUrl)return {error:'页面快照已过期，请重新观察。'};
  const blocked=obstacle();
  if(blocked)return blockedResult(blocked);
  if(action==='click'){
   const item=prior.refs.get(ref);
   if(!item||labelOf(item.el)!==item.label)return {error:'当前评价控件已失效，请重新观察。'};
   item.el.click();
  }else if(action==='scroll'&&['up','down'].includes(value)){
   window.scrollBy({top:value==='down'?600:-600,behavior:'instant'});
  }else return {error:'仅允许查看评价或上下滚动。'};
 }
 const wait=()=>new Promise(resolve=>setTimeout(resolve,200));
 const deadline=Date.now()+3200;
 if(action)await wait();
 while(true){
  if(!matches())return changed;
  const blocked=obstacle();
  if(blocked)return blockedResult(blocked);
  const tables=search?candidates():reviews();
  const items=search||tables.length?[]:buttons();
  if(tables.length||(!action&&items.length)||Date.now()>=deadline){
   const refs=new Map(items.map((item,i)=>['r'+i,item]));
   globalThis[key]={entryUrl,id:nextId,refs};
   const controls=[...refs].map(([ref,{label}])=>({ref,label,actions:['click']}));
   const text=search?(tables.length?'天猫搜索结果中的可见商品链接。':'未找到可核对的天猫商品链接。'):
    (tables.length?'商品评价区可见 '+(tables[0].length-1)+' 条记录。':'尚未读到可见评论，请查找评价入口或向下滚动。');
   return {tables,text,controls,blocked:''};
  }
  await wait();
 }
}
