import {reportView} from './report-sites.js';
import {navigationLabel,navigationUrl} from './report-navigation.js';
import {dmpButtonLink} from './dmp-navigation.js';
import {readReport,reportTables} from './report-page.js';
import {dashboardState} from './report-access.js';

// Brief, read-only feedback on the actual merchant tab. A closed shadow
// tree keeps the message out of the page projection and the model context.
function screenStatus(text){
 const last=globalThis.muyajuStatus;
 clearTimeout(last?.timer);
 last?.host.remove();
 if(!text)return;
 const host=document.createElement('div');
 host.style.cssText='position:fixed;right:20px;bottom:22px;pointer-events:none;z-index:2147483647';
 const note=document.createElement('div');
 note.setAttribute('role','status');
 note.style.cssText='font:14px/1.6 system-ui,sans-serif;color:white;background:#16315a;padding:9px 16px;border-radius:10px;box-shadow:0 4px 18px #00173424';
 note.textContent='工作台 · '+text;
 host.attachShadow({mode:'closed'}).append(note);
 document.documentElement.append(host);
 globalThis.muyajuStatus={host,timer:setTimeout(()=>host.remove(),15000)};
}
export function screenFeedback(session,done){
 const state=globalThis.muyajuScreen;
 if(!state||state.session!==session||state.href!==location.href)return;
 if(done){
  delete globalThis.muyajuScreen;
  screenStatus('本轮浏览结束，结果请看工作台');
 }else screenStatus('总控正在查看此页 · '+state.refs.size+' 个可用入口');
}

// Only the isolated world retains DOM nodes. A handle is valid for one
// observation, for the same exact document, href and visible control.
const screenVisible=node=>node?.getClientRects().length&&
 !node.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[disabled],[contenteditable],form,fieldset,dialog,[role=dialog],footer')&&
 (node.checkVisibility?node.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(node).visibility!=='hidden');
// Alibaba menu headings often end in an icon-font glyph or a chevron.
// Strip decoration, but preserve every word for the action safety check.
const screenLabel=node=>node.innerText?.replace(/[\s\u200b-\u200d\ufeff\ue000-\uf8ff]+/g,'').replace(/[▾▴▼▲⌄⌃∨∧›»>]+$/,'')||'';
const marked=node=>node.matches('[aria-selected=true],[aria-pressed=true],[aria-current=page],[data-active=true]')||
 /(?:^|[\s_-])(?:selected|active|current|on|cur)(?:$|[\s_-])/i.test(node.className);
const menuTrigger='[aria-haspopup=menu],[aria-haspopup=true],[mx-mouseover],[mx-mouseenter]';
const surfaceTargets='button,a,[role=button],[role=tab],[role=link],[role=menuitem],[role=treeitem],[role=option],[aria-haspopup=listbox],[mx-click],[data-action],[onclick],'+menuTrigger;
const menuRegion='nav,[role=menu],[role=menubar],[role=navigation],[role=menuitem],'+menuTrigger;
const storeEntry=/^进入(?:店铺|店铺后台|店铺工作台|后台|商家后台|工作台|本店)$/;
const viewport=node=>{
 const {left,top,right,bottom}=node.getBoundingClientRect();
 if(right<=0||left>=innerWidth||bottom<=0||top>=innerHeight)return false;
 for(let parent=node.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
  if(getComputedStyle(parent).overflowY==='visible')continue;
  const bounds=parent.getBoundingClientRect();
  if(bottom<=bounds.top||top>=bounds.bottom)return false;
 }
 return true;
};

// Merchant dashboards commonly keep the document fixed and scroll a menu
// or the content pane. Publish only progress, never a selector or DOM path.
function screenScroll(){
 const root=document.scrollingElement||document.documentElement;
 let node=root,score=root.scrollHeight>root.clientHeight+1?innerWidth*innerHeight:0;
 for(const el of document.querySelectorAll('main,section,article,nav,aside,div,ul,ol,[role=grid],[role=menu],[role=listbox],[role=tree]')){
  if(el.clientHeight<60||el.scrollHeight<=el.clientHeight+1||!screenVisible(el)||!viewport(el)||
     !/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY))continue;
  const menu=el.matches('[role=listbox],[role=tree],.menu,.dropdown-menu')||el.closest(menuRegion);
  const weight=(menu?2*innerWidth*innerHeight:0)+el.clientHeight*el.clientWidth;
  if(weight>score){node=el;score=weight;}
 }
 const position=Math.max(0,Math.min(10000000,Math.round(node.scrollTop)));
 return {node,info:{up:position>0,down:node.scrollHeight-node.clientHeight>node.scrollTop+1,position}};
}

function menuContext(node){
 const region=node.closest('section,article,[role=group],[role=region],li');
 const heading=region?.querySelector(':scope > :is(h1,h2,h3,h4,[role=heading])');
 // Context may include account details. Keep only recognizable business
 // headings, never the card text or arbitrary metadata.
 const title=screenVisible(heading)?screenLabel(heading):'';
 return /^(?:市场|行业|交易|成交|销量|销售|搜索|热搜|热销|新品|商品|货品|竞店|竞品|品牌|品类|类目|机会|价格|需求|店铺|流量|人群|营销|洞察|分析|排行|趋势|监控|上新|热门|榜单|榜){1,5}$/.test(title)?title:'';
}

function screenActions(entry){
 const groups=new Map();
 const shopCards=new Set();
 for(const el of document.querySelectorAll(surfaceTargets+',li,div,span')){
  if(el.childElementCount>8||el.textContent.length>75||!screenVisible(el))continue;
  let node=el.closest(surfaceTargets)||el;
  // Some headers own an entire dropdown, including hidden links. Use the
  // visible title within that menu, never a substring of a link or button.
  if(el.parentElement===node&&node.matches(menuTrigger+',[role=menuitem]')&&!node.matches('a,button,[role=button],[role=link]')&&
     node.querySelector('[role=menu],ul,ol')&&screenLabel(node)===screenLabel(el))node=el;
  if(!node.matches(surfaceTargets+',li')&&getComputedStyle(node).cursor!=='pointer'&&!node.closest(menuRegion+',[role=tablist]'))continue;
  if(!screenVisible(node)||node.closest('label,summary,[data-username],[data-nickname],table,[role=table],[role=grid],[download],[form],[formaction],[type=reset]')||
     node.querySelector('input,select,textarea,form,[contenteditable],button,a')||getComputedStyle(node).pointerEvents==='none')continue;
  const text=screenLabel(node);
  if(text!==screenLabel(el))continue;
  const category=node.matches('[role=option],[role=treeitem],li')&&node.closest('[role=listbox],[role=tree]');
  const label=category&&/^(?:商品|行业)?(?:类目|品类)(?:筛选|选择)?$/.test(category.getAttribute('aria-label'))&&
    /^[\u4e00-\u9fff]{2,10}$/.test(text)?'类目 · '+text:text;
  if(!navigationLabel(label))continue;
  const link=node.closest('a[href]');
  if(link&&(!['','_self','_blank'].includes(link.target.toLowerCase())||
     !dmpButtonLink(link)&&!navigationUrl(entry,link.href)))continue;
  if(storeEntry.test(label)||label==='进入达摩盘'){
   const card=node.closest('[data-shop-id],[data-account-id],article,section,li,[role=group],.shop-card,.account-card');
   if(card&&(card.matches('[data-shop-id],[data-account-id],.shop-card,.account-card')||
     /旗舰店|专营店|专卖店|店铺名称|店铺名|账号名称/.test(card.innerText)))shopCards.add(card);
   if(shopCards.size>1)return {condition:'ambiguous'};
  }
  const list=groups.get(label)||[];
  if(list.some(item=>item.node===node||item.node.contains(node)))continue;
  list.push({node,label,href:link?.href,link,selected:marked(node)});
  groups.set(label,list);
  if(groups.size>=100)break;
 }
 const items=[];
 for(const [name,choices] of groups){
  if(choices.length>1&&storeEntry.test(name))return {condition:'ambiguous'};
  for(const [i,item] of choices.entries()){
   if(choices.length>1&&!item.selected){
    const suffix='（'+(i+1)+'）',heading=menuContext(item.node);
    const labelled=heading&&name+' · '+heading+suffix;
    item.label=navigationLabel(labelled)?labelled:name+suffix;
    if(!navigationLabel(item.label))continue;
   }
   if(item.selected||viewport(item.node))items.push(item);
  }
 }
 return {items:items.slice(0,60)};
}

function screenGate(site,entry){
 if(window!==window.top)return 'changed';
 const state=dashboardState(site);
 if(state==='account'||state==='login')return 'login';
 if(['loading','permission','region'].includes(state))return state;
 if(!['ready','dmpPortal'].includes(state))return 'unavailable';
 if(!navigationUrl(entry,location.href))return 'unapproved';
}

export async function observeScreen(site,entry,session,selector){
 const problem=screenGate(site,entry);
 if(problem)return {condition:problem};
 const url=navigationUrl(entry,location.href),href=location.href;
 const {items,condition}=screenActions(entry);
 if(condition)return {condition};
 const portal=dashboardState(site)==='dmpPortal'||site==='dmp'&&location.pathname==='/'&&!location.hash;
 const headings=[...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter(screenVisible).map(screenLabel).filter(navigationLabel).slice(0,4);
 const active=items.filter(i=>i.selected).map(i=>i.label);
 const board=active.filter(label=>/^(热销新品榜?|搜索热门榜?|搜索榜|销量明星榜?|销量榜|营销明星榜?|营销榜)$/.test(label));
 const section=active.concat(headings).slice(0,5);
 let tables=[];
 if(!portal){
  const page=await readReport(entry,reportTables,navigationUrl,null,site==='bi',false,{observeOnly:true});
  tables=page.tables||[];
 }
 if(location.href!==href||screenGate(site,entry))return {condition:'changed'};
 const previous=globalThis.muyajuScreen;
 const signature=JSON.stringify(tables);
 // A tab may be highlighted before its previous rows are replaced.
 const pending=previous?.session===session?previous.pending:null;
 const stale=pending===signature&&tables.length;
 if(stale)tables=[];
 if(site==='dmp'&&board.length===1&&tables.length===1){
  const rows=tables[0];
  if(rows[0].length<12&&!rows[0].some(name=>/榜单/.test(name)))rows.forEach((row,i)=>row.push(i?board[0]:'榜单'));
 }
 // The selector is a projection constraint only. It cannot select or
 // click a menu. Suppress other boards before sending data off the tab.
 const requested=reportView(site,selector,true);
 if(requested?.explicit)tables=reportTables(tables,requested,false,false);
 const controls=[];
 const refs=new Map();
 for(const item of items){
  if(item.selected)continue;
  const ref=crypto.randomUUID();
  refs.set(ref,item);
  controls.push({ref,label:item.label,actions:['click']});
 }
 const {node:scroller,info:scroll}=screenScroll();
 globalThis.muyajuScreen={session,refs,href,scroller,signature,pending:stale||signature==='[]'?pending:null};
 return {condition:'ok',url,section,controls,tables,portal,scroll,stale:!!stale};
}

export async function interactScreen(site,entry,session,ref,scroll){
 const state=globalThis.muyajuScreen;
 const problem=screenGate(site,entry);
 if(problem)return problem;
 if(!state||state.session!==session||state.href!==location.href)return 'changed';
 const item=state.refs.get(ref);
 state.refs.clear();
 if(!ref&&['up','down'].includes(scroll)){
  const {node,info}=screenScroll();
  if(state.scroller!==node||!info[scroll])return 'changed';
  const distance=Math.max(1,Math.min(600,Math.floor(node.clientHeight*.8)));
  node.scrollBy({top:scroll==='up'?-distance:distance,behavior:'instant'});
  return 'acted';
 }
 if(!item||scroll)return 'changed';
 const {items,condition}=screenActions(entry);
 if(condition)return condition;
 const current=items.find(i=>i.node===item.node&&i.label===item.label&&!i.selected&&i.href===item.href);
 if(!current)return 'changed';
 screenStatus('总控选择了「'+current.label+'」');
 state.pending=state.pending||state.signature;
 const {node,link}=current;
 if((node.closest(menuRegion)||/^(市场|市场洞察|货品|商品|行业|经营|竞店监控|品类|类目)$/.test(current.label))&&!storeEntry.test(current.label)){
  // Hover menus often use delegated mouseover or framework mouseenter.
  // If a submenu appears, give the new choices back before any further click.
  node.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,view:window}));
  node.dispatchEvent(new MouseEvent('mouseenter',{view:window}));
  if(node.parentElement?.matches(menuTrigger+',[role=menuitem]')&&node.parentElement.querySelector('[role=menu],ul,ol'))
   node.parentElement.dispatchEvent(new MouseEvent('mouseenter',{view:window}));
  await new Promise(resolve=>setTimeout(resolve,160));
  if(state!==globalThis.muyajuScreen||state.href!==location.href||screenGate(site,entry))return 'changed';
  const next=screenActions(entry);
  if(next.condition)return next.condition;
  if(next.items.some(candidate=>!items.some(i=>i.node===candidate.node&&i.label===candidate.label))||
     screenScroll().node!==state.scroller)return 'acted';
  if(!next.items.some(i=>i.node===node&&i.label===item.label&&i.href===item.href&&!i.selected))return 'changed';
 }
 const target=link?.getAttribute('target');
 // Keep ordinary links in the task tab even when the page uses noopener.
 if(target?.toLowerCase()==='_blank')link.setAttribute('target','_self');
 try{node.click();}
 finally{if(target?.toLowerCase()==='_blank')link.setAttribute('target',target);}
 return 'acted';
}
