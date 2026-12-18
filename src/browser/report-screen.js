import {reportView} from './report-sites.js';
import {navigationLabel,navigationUrl,biReportCardLabel} from './report-navigation.js';
import {dmpMarketControls} from './dmp-filters.js';
import {dmpButtonLink} from './dmp-navigation.js';
import {readReport,reportTables} from './report-page.js';
import {dashboardState,reportPopup,guideExits} from './report-access.js';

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
  delete globalThis.muyajuBiWindow;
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
 /(?:^|[\s_-])(?:selected|active|current|on|cur|checked)(?:$|[\s_-])/i.test(node.className);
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

const pager='[class*="pagination" i],[class*="paginator" i],[class*="pager" i],[aria-label*="分页"],[aria-label*="翻页"],[aria-label*="pagination" i]';
const inactive='[disabled],[aria-disabled=true],[inert],.disabled,[class$="-disabled"],[class*="-disabled "]';
const pagerOutside='form,fieldset,aside,table,[role=grid],[role=table],dialog,[role=dialog],[class*="calendar" i],[class*="picker" i],[class*="carousel" i],[class*="tour" i],[aria-label*="日期"]';
const pageNumber=text=>Number(/^(?:第)?([1-9]\d{0,3})(?:页)?$/.exec(text)?.[1]||0);
const pagerArrow=/(?:^|[\s_-])next(?:[-_]page)?(?:$|\s)/i;

// A link may change the page, never the category, dates or sort order.
// Also used for checkpoint scope. Only the digest leaves the browser.
function reportScope(href,page){
 const scope=new URL(href);
 const [route,fragmentQuery]=scope.hash.split('?');
 const filters=new URLSearchParams(fragmentQuery);
 for(const params of [scope.searchParams,filters]){
  for(const name of ['page','pageNo','currentPage']){
   if(page&&params.has(name)&&Number(params.get(name))!==page)return '';
   params.delete(name);
  }
  for(const name of ['spm','scm','_t','timestamp','_'])params.delete(name);
  params.sort();
 }
 scope.hash=route+(filters.size?'?'+filters:'');
 return scope.href;
}

// Bind only the product report's own pager. The adjacent date selector,
// page-size dropdown and bare numbers elsewhere are never page handles.
function sycmPager(entry){
 const isCurrent=node=>marked(node)||node.matches('[aria-current=true],[data-current=true],.cur')||
  /(?:[pP]age|[nN]umber|[iI]tem)(?:Active|Selected|Current)(?:$|[_-])/.test(node.className)||
  (parseFloat(getComputedStyle(node).borderBottomWidth)>0&&
   getComputedStyle(node).borderBottomStyle==='solid'&&parseFloat(getComputedStyle(node).borderTopWidth)===0);
 const grids=[...document.querySelectorAll('table,[role=grid],[role=table]')].filter(grid=>{
  if(!screenVisible(grid)||grid.closest('aside,[class*="calendar" i]'))return false;
  const header=grid.querySelector('thead,tr,[role=row]');
  return header&&/排名|商品|宝贝|店铺|关键词/.test(screenLabel(header))&&
   /支付|成交|交易|搜索|访客|销量|流量/.test(screenLabel(header));
 });
 if(!grids.length)return;
 const regions=new Set(document.querySelectorAll(pager));
 for(const current of document.querySelectorAll('[aria-current=page],[aria-current=true],[data-current=true],.cur,[aria-selected=true],[data-active=true],[class*="active" i],[class*="current" i],[class*="selected" i]')){
  if(current.textContent.length>12||current.closest(pagerOutside)||!isCurrent(current)||!pageNumber(screenLabel(current)))continue;
  // Some SYCM templates supply neither a pager class nor ARIA. A compact
  // row enclosing the highlighted number between both arrows is sufficient.
  let box=current.parentElement;
  for(let depth=0;box&&box!==document.body&&depth<4;depth++,box=box.parentElement){
   if(box.textContent.length>300||box.querySelector('table,[role=grid],[role=table]'))break;
   if(/上(?:一)?页.*下(?:一)?页/.test(screenLabel(box))){regions.add(box);break;}
  }
  if(current.matches('[aria-current=page]')&&![...regions].some(r=>r.contains(current)))
   regions.add(current.closest('nav,ul,ol,[role=navigation]')||current.parentElement);
 }
 // A custom footer can have only an underline on the current number.
 for(const el of document.querySelectorAll('a,button,li,span,div,[role=button]')){
  if(el.textContent.length>14||!el.textContent.includes('下')||!/^下(?:一)?页[>＞›»]*$/.test(screenLabel(el)))continue;
  if(el.closest(pagerOutside))continue;
  let box=el.parentElement;
  for(let depth=0;box&&box!==document.body&&depth<4;depth++,box=box.parentElement){
   if(box.textContent.length>300||box.querySelector('table,[role=grid],[role=table]'))break;
   if(/上(?:一)?页.*\d.*下(?:一)?页/.test(screenLabel(box))){regions.add(box);break;}
  }
 }
 const viable=[...regions].filter(region=>screenVisible(region)&&!region.closest(pagerOutside)&&
  /\d/.test(screenLabel(region))&&region.childElementCount>0&&
  grids.some(grid=>grid.compareDocumentPosition(region)&Node.DOCUMENT_POSITION_FOLLOWING));
 const matches=viable.filter(region=>!viable.some(other=>other!==region&&other.contains(region)));
 if(matches.length!==1)return;
 const [region]=matches;
 const numbers=new Set(),candidates=[],nextNames=/^(?:下一页|下页|next(?:page)?)$/i;
 let disabledNext=false;
 for(const el of region.querySelectorAll('button,a,li,span,div,[role=button],[aria-current],[rel~=next]')){
  if(el.textContent.length>32||el.closest('label,select,[role=option],[role=listbox],[role=combobox],'+pagerOutside))continue;
  const text=screenLabel(el).replace(/^[>＞›»]+|[>＞›»]+$/g,''),number=pageNumber(text);
  const titles=[el.title,el.getAttribute('aria-label')].filter(Boolean).map(s=>s.replace(/\s/g,''));
  const next=nextNames.test(text)||!text&&(titles.some(s=>nextNames.test(s))||el.matches('[rel~=next]')||
   pagerArrow.test(el.className));
  if(!number&&!next||!el.getClientRects().length||el.closest('[hidden],[aria-hidden=true]'))continue;
  if(number&&isCurrent(el))numbers.add(number);
  if(!screenVisible(el)||el.closest(inactive)||el.querySelector(inactive)){
   if(next)disabledNext=true;
   continue;
  }
  if(getComputedStyle(el).pointerEvents==='none'||!el.matches('button,a,li,[role=button],[mx-click],[onclick],[rel~=next]')&&
     getComputedStyle(el).cursor!=='pointer')continue;
  const danger='[form],[formaction],[type=reset],[type=submit],[download],[contenteditable],[data-url],[data-href],[popovertarget],[command],[target],input,select,textarea';
  if(el.closest(danger)||el.querySelector(danger+',a,button,[role=button]')||
     titles.some(s=>next?!nextNames.test(s):pageNumber(s)!==number))continue;
  if(el.closest('[data-action]')&&!/^(?:next|first|page|next[-_]?page|first[-_]?page|go[-_]?to[-_]?page)$/i.test(
   el.closest('[data-action]').getAttribute('data-action')))continue;
  const owner=el.closest('a,button,[role=button],li,[onclick],[mx-click]');
  if(owner&&owner!==el&&screenLabel(owner)!==screenLabel(el))continue;
  const link=el.closest('a[href]');
  if(link&&navigationUrl(entry,link.href)!==navigationUrl(entry,location.href))continue;
  if(candidates.some(item=>item.node.contains(el)))continue;
  candidates.push({node:el,number,next,link,href:link?.href});
 }
 if(numbers.size!==1)return;
 const [current]=numbers,items=[],labels=['第'+current+'页'];
 const total=Number(screenLabel(region).match(/共([1-9]\d{0,3})页/)?.[1]);
 const last=candidates.filter(c=>c.number).at(-1);
 const tail=last?.node.closest('li')||last?.node;
 const ellipsis=tail?.previousElementSibling;
 const end=total||(ellipsis&&/^(?:…+|\.{3})$/.test(screenLabel(ellipsis))?last.number:0);
 if(end>=current)labels.push('共'+end+'页');
 const add=(label,list)=>{
  if(list.length!==1)return;
  const [item]=list,page=label==='第一页'?1:current+1;
  if(item.href&&reportScope(item.href,page)!==reportScope(location.href))return;
  items.push({...item,label,page,cardText:current+'|'+screenLabel(item.node)});
 };
 if(current>1)add('第一页',candidates.filter(i=>i.number===1));
 const next=candidates.filter(i=>i.next);
 if(!disabledNext&&end!==current&&next.length<=1){
  const neighbour=candidates.filter(i=>i.number===current+1);
  // A corner help bubble can sit on the next arrow even at the scroll
  // limit. Bind only the same pager's single unobstructed successor.
  if(next.length&&viewport(next[0].node)&&coveredControl(next[0].node)&&neighbour.length===1&&
     viewport(neighbour[0].node)&&!coveredControl(neighbour[0].node))add('下一页',neighbour);
  if(!items.some(i=>i.page===current+1))add('下一页',next);
  if(!items.some(i=>i.page===current+1))add('下一页',neighbour);
 }
 return {items,labels,current,grid:grids.length===1?grids[0]:null};
}

// A visible next control is evidence that the scroll boundary is not
// the end of the report. Never expose pager text, URLs or selectors.
function screenMore(sycm=false){
 const drawn=node=>node.getClientRects().length&&!node.closest('[hidden],[aria-hidden=true]')&&
  (node.checkVisibility?node.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(node).visibility!=='hidden');
 const disabled=node=>node.closest(inactive);
 const forward=node=>node.matches('[rel~=next]')||[node.innerText,node.getAttribute('aria-label'),node.title].some(
  s=>s&&s.length<50&&/^(?:下一页|下页|下一屏|下一批|加载更多|显示更多|查看更多(?:数据|商品|记录)|(?:go to )?next(?: page)?|load more)/i.test(s.trim()));
 for(const node of document.querySelectorAll('button,a,[role=button],[rel~=next],[aria-label],[title],[mx-click],[onclick],[data-action]')){
  if(sycm&&node.closest(pagerOutside))continue;
  if(forward(node)&&drawn(node)&&!disabled(node))return true;
 }
 const regions=new Set(document.querySelectorAll(pager));
 for(const current of document.querySelectorAll('[aria-current=page]')){
  if(!current.closest(pager)&&/^\d{1,6}$/.test(screenLabel(current)))
   regions.add(current.closest('nav,ul,ol,[role=navigation]')||current.parentElement);
 }
 for(const region of regions){
  if(region.parentElement?.closest(pager)||!drawn(region)||sycm&&region.closest(pagerOutside))continue;
  let ended=false,active=0,last=0;
  for(const node of region.querySelectorAll('button,a,[role=button],li,span,[aria-current],[title],[aria-label]')){
   if(!drawn(node))continue;
   if(forward(node)||(sycm?pagerArrow:/(?:^|[-_ ])next(?:$|[-_ ])/i).test(node.className)){
    if(!disabled(node))return true;
    ended=true;
   }
   const n=screenLabel(node).match(/^(?:第)?(\d{1,6})(?:页)?$/);
   if(!n)continue;
   if(marked(node))active=Number(n[1]);
   if(!disabled(node))last=Math.max(last,Number(n[1]));
  }
  if(active&&last>active)return true;
  const total=screenLabel(region).match(/^(?:第)?(\d{1,6})页?(?:\/|of|[,，])共?(\d{1,6})页?$/i);
  if(total&&Number(total[1])!==Number(total[2]))return true;
  if(!ended&&!total)return true;
 }
 return false;
}

// Merchant dashboards commonly keep the document fixed and scroll a menu
// or the content pane. Publish only progress, never a selector or DOM path.
function screenScroll(scan){
 const root=document.scrollingElement||document.documentElement;
 const report=!!scan?.targets.size&&!scan?.filterPane;
 let node=root,score=root.scrollHeight>root.clientHeight+1?innerWidth*innerHeight:0;
 if(scan?.filterPane)node=scan.filterPane.node;
 else if(report){
  // When a projected table is visible, its own pane takes priority over
  // unrelated sidebars. Multiple grids can each have their own scrollbar.
  const panes=new Set();
  for(const table of scan.targets){
   for(let parent=table;parent&&parent!==root;parent=parent.parentElement){
    if(parent.clientHeight>0&&parent.scrollHeight>parent.clientHeight+1&&
       /^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)){
     panes.add(parent);
     break;
    }
   }
  }
  node=[...panes].find(el=>el.scrollHeight-el.clientHeight>el.scrollTop+1)||[...panes][0]||root;
 }else if(scan?.dmpAnchor?.isConnected){
  // Before any product rows are visible, a persistent navigation tree
  // otherwise outweighs the report. Follow the ranking controls' own
  // scrolling pane. Do not read the table until it enters the viewport.
  // A fixed filter row need not share a scroll parent with the ranking.
  // Prefer the sole product table over a tall sidebar. Its data is read
  // on the next observation only after the rows enter the visible pane.
  const [grid]=scan.dmpGrids?.size===1?scan.dmpGrids:[];
  for(let parent=grid||scan.dmpAnchor.parentElement;parent&&parent!==root;parent=parent.parentElement){
   if(parent.clientHeight>=60&&parent.scrollHeight>parent.clientHeight+1&&
      /^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)&&
      screenVisible(parent)&&viewport(parent)){node=parent;break;}
  }
 }else for(const el of document.querySelectorAll('main,section,article,nav,aside,div,ul,ol,[role=grid],[role=menu],[role=listbox],[role=tree]')){
  if(el.clientHeight<60||el.scrollHeight<=el.clientHeight+1||!screenVisible(el)||!viewport(el)||
     !/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY))continue;
  const menu=el.matches('[role=listbox],[role=tree],.menu,.dropdown-menu')||el.closest(menuRegion);
  const weight=(menu?2*innerWidth*innerHeight:0)+el.clientHeight*el.clientWidth;
  if(weight>score){node=el;score=weight;}
 }
 const position=Math.max(0,Math.min(10000000,Math.round(node.scrollTop)));
 const info={up:position>0||!!scan?.offset,down:!!scan?.next||node.scrollHeight-node.clientHeight>node.scrollTop+1,position};
 if(scan?.filterPane)info.filter=scan.filterPane.kind;
 // Inspect each menu column from the start, without reversing at its end.
 if(typeof scan?.filterPane?.seekStart==='boolean')info[scan.filterPane.seekStart?'down':'up']=false;
 if(report)info.report=true;
 // A footer can be many screens below a short ranking. Once the bottom
 // of its unique grid is visible, scrolling the document would lose the
 // rows before we can validate the next page. A nested pane, queued row
 // batch or virtual grid must still be drained in the usual way.
 if(report&&node===root&&!scan.next&&scan.targets.size===1&&scan.targets.has(scan.pagedGrid)&&
    !scan.pagedGrid.closest('[aria-rowcount],[data-virtual],[data-has-more],[class*="virtual" i]')&&
    scan.pagedGrid.getBoundingClientRect().bottom<=innerHeight)info.down=false;
 if(scan?.truncated)info.truncated=true;
 if(report&&node!==root){
  const rect=node.getBoundingClientRect();
  if(rect.top<0||rect.bottom>innerHeight)info.truncated=true;
 }
 return {node,info};
}

function menuContext(node){
 const region=node.closest('section,article,[role=group],[role=region],li');
 const heading=region?.querySelector(':scope > :is(h1,h2,h3,h4,[role=heading])');
 // Context may include account details. Keep only recognizable business
 // headings, never the card text or arbitrary metadata.
 const title=screenVisible(heading)?screenLabel(heading):'';
 return /^(?:市场|行业|交易|成交|销量|销售|搜索|热搜|热销|新品|商品|货品|竞店|竞品|品牌|品类|类目|机会|价格|需求|店铺|流量|人群|营销|洞察|分析|排行|趋势|监控|上新|热门|榜单|榜){1,5}$/.test(title)?title:'';
}

// BI renders the entire app tile as the action. Visit outer nodes first,
// including framework-delegated cards where the heading has no listener.
// Keep both description and destination local for the pre-click check.
function biWorkCards(entry,groups){
 const cards=[];
 const headings='h1,h2,h3,h4,h5,h6,div,span,p,strong,b,[role=heading]';
 const candidates=surfaceTargets+',section,article,li,'+headings;
 const tileClass='[class*="card" i],[class*="tile" i]',itemClass='[class*="item" i]';
 const appLabel=text=>biReportCardLabel(text.replace(/^NEW(?=上新监控)/i,'')
  .replace(/(?:→|➜|NEW!)$/i,'').replace(/\.(?=(?:NEW)?$)/i,'。'));
 const competition=/竞争分析/.test(document.body.innerText);
 // Workbench layout groups can have their own focus, active class,
 // accessible name or pointer policy. Those belong to the group, not
 // its child app. Only skip a group whose accessible text is innocuous.
 // A tooltip can repeat either the whole tile or its visible explanation.
 // Accept only that same vetted caption, never arbitrary metadata.
 const caption=text=>text.replace(/\s+/g,'').replace(/^NEW|NEW$/gi,'').replace(/[。.]$/,'');
 const names=(el,text,label,group=false)=>['aria-label','title'].every(key=>{
  const name=el.getAttribute(key)?.trim();
  if(!name||name===label)return true;
  if(group&&/^(?:工作台|竞争分析|应用列表|功能模块|竞争分析(?:应用|列表)|上新监控)$/.test(name))return true;
  if(!competition||label!=='上新监控'||text.length<=15)return false;
  const title=caption(text);
  return title===caption(name)||title===label+caption(name);
 });
 const safeGroup=(node,owner,text,label)=>{
  for(let el=owner.parentElement;el&&node.contains(el);el=el.parentElement){
   if(!names(el,text,label,true)||el.matches('[aria-current=page],[aria-pressed=true],[aria-selected=true],[data-active=true]'))return false;
  }
  return true;
 };
 // A decorative SVG that opted out of keyboard focus is not an extra
 // control. Keep rejecting focusable children, links and hidden actions.
 const icon=el=>el.matches('svg[tabindex="-1"][aria-hidden=true]')&&
  !el.matches('[role]:not([role=img]):not([role=presentation]),[aria-label],[title],[href]')&&
  !el.querySelector('[href],foreignObject,[tabindex]');
 const sibling=el=>{
  const name=screenLabel(el);
  // Some workbenches put a visible, noninteractive watermark after the
  // tile inside the module. Descend to the separate app in that case.
  // Never strip text from the clickable tile or send the stamp as a ref.
  if(el.matches('div[aria-hidden=true],span[aria-hidden=true]')&&!el.childElementCount&&
     [...el.classList].some(c=>/^water[-_]?mark$/i.test(c))&&
     !el.matches('[title],[aria-label],[tabindex],[role],'+unsafeCard)&&
     !/上新|监控|购买|支付|权限|开通|授权|导出|下载|新增|删除|设置|申请|订购|点击|订阅|操作|付费/.test(name)){
   const style=getComputedStyle(el);
   return style.pointerEvents==='none'&&/^(?:absolute|fixed)$/.test(style.position);
  }
  return name==='工作台'||/^AI助手[\u4e00-\u9fff，。、！!]{0,80}$/.test(name)||
   el.matches(tileClass+','+itemClass)&&appLabel(name);
 };
 for(const node of document.querySelectorAll(candidates)){
  if(node.textContent.trim().length>240||cards.some(card=>card.contains(node))||
     !/上新|监控|竞品/.test(node.textContent)||!screenVisible(node))continue;
  const text=screenLabel(node),label=appLabel(text);
  if(label===undefined||node.parentElement?.closest(surfaceTargets))continue;
  let owner=node;
  if(!node.matches(surfaceTargets)){
   // A decorative frame may itself contain the actual link. Its href
   // must be checked on the link, not inferred from the frame.
   if(node.querySelector(surfaceTargets))continue;
   const delegated=label==='上新监控'&&text.length>15&&competition;
   const pointer=getComputedStyle(node).cursor==='pointer';
   const titleLine=delegated&&[...node.childNodes].some(part=>part.nodeType===Node.TEXT_NODE&&part.textContent.trim()===label);
   if(!pointer&&!titleLine&&
      !node.matches('[class*="card" i],[class*="tile" i],[class*="item" i],[class*="module" i],[class*="application" i]')&&
      !(delegated&&[...node.querySelectorAll(headings)].some(c=>screenVisible(c)&&screenLabel(c)===label)))continue;
   // A grid with several app tiles is not one malformed report. Only
   // descend through an inert grid of independently labelled applications.
   if(!label&&!pointer&&node.childElementCount>1&&!node.matches(tileClass)&&names(node,text,label,true)&&
      !node.matches('[data-href],[data-url]')&&[...node.children].every(sibling)&&
      [...node.children].map(screenLabel).join('')===text)continue;
   // A framework event registered on a child never sees a click directed
   // to the enclosing layout. Prefer a complete visible card over a layout
   // wrapper, including when the cursor style is inherited. Never choose
   // a fragment of the title or an adjacent card.
   if(label==='上新监控'){
    const surfaces=[node,...node.querySelectorAll('div,article,li,section')].filter(el=>
     screenVisible(el)&&screenLabel(el)===text);
    const pointing=el=>getComputedStyle(el).cursor==='pointer';
    const tile=el=>[...el.classList].some(name=>/(?:card|tile)$/i.test(name));
    // Focusable custom cards often sit under an inert .item or .module.
    // Bind the complete card itself, not the surrounding focus container.
    const focus=surfaces.filter(el=>el.matches('[tabindex="0"],[tabindex="-1"]'));
    // A list wrapper can itself contain 'item' or 'card' in its class.
    // Prefer the actual full child tile, so both it and a delegated
    // ancestor receive the bubbling click. Don't descend to fragments.
    const child=delegated&&!pointer&&(surfaces.slice(1).find(pointing)||
     surfaces.slice(1).findLast(el=>el.matches(tileClass+','+itemClass)));
    owner=child||(focus.length===1&&focus[0])||surfaces.find(el=>pointing(el)&&tile(el))||(!pointer&&surfaces.find(pointing))||
     surfaces.find(tile)||surfaces.find(el=>el.matches(tileClass+','+itemClass))||
     (delegated&&!pointer?surfaces.at(-1):node);
   }
  }
  cards.push(node);
  if(!label||!navigationLabel(label)||getComputedStyle(owner).pointerEvents==='none'||
     owner.closest('label,summary,'+unsafeCard)||
     node.querySelector(surfaceTargets+',input,select,textarea,form,[contenteditable],[data-href],[data-url]')||
     [...node.querySelectorAll('[tabindex]')].some(el=>el!==owner&&!icon(el))||
     node!==owner&&!safeGroup(node,owner,text,label)||!names(owner,text,label))continue;
  const link=node.closest('a[href]');
  if(link&&(link.hasAttribute('ping')||!['','_self','_blank'].includes(link.target.toLowerCase())||!navigationUrl(entry,link.href)))continue;
  // Some BI builds delegate to the title inside the white app card. Only
  // retain a single non-interactive title in the verified competition tile.
  // A new view must revalidate both nodes and all text before a retry.
  let biTitle;
  if(label==='上新监控'&&competition&&text.length>15&&!link&&!owner.matches(surfaceTargets)){
   const labels=[...owner.querySelectorAll(headings)].filter(el=>screenVisible(el)&&screenLabel(el)===label);
   const heading=labels.at(-1);
   if(heading&&labels.every(el=>el.contains(heading))&&getComputedStyle(heading).pointerEvents!=='none'&&
      !heading.closest('label,summary,form,[data-url],[data-href],[data-action],[data-username],[data-nickname]')&&
      !owner.querySelector('label,summary,[data-username],[data-nickname],[aria-label]:not([aria-label="上新监控"]),[title]:not([title="上新监控"])'))
    biTitle=heading;
  }
  const list=groups.get(label)||[];
  // "active" on a descriptive launcher may indicate a highlighted app.
  // A selected tab / current route remains non-actionable.
  const launcher=label==='上新监控'&&competition&&text.length>15&&!owner.matches(surfaceTargets)&&
   !owner.closest('[role=tab],[aria-selected=true],[aria-pressed=true],[aria-current=page],[data-active=true]');
  list.push({node:owner,label,link,href:link?.href,selected:!launcher&&marked(owner),cardText:text,biEntry:true,biTitle});
  groups.set(label,list);
 }
 return cards;
}

const unsafeCard='[download],[form],[formaction],[type=reset],[type=submit],[data-href],[data-url],[data-username],[data-account-id],[data-nickname],table,[role=table],[role=grid],form,fieldset,[disabled],[aria-disabled=true],[contenteditable]';
const incompatibleCard=node=>node.closest(unsafeCard)||node.querySelector(unsafeCard+',textarea,select,iframe,object,embed')||
 getComputedStyle(node).pointerEvents==='none';

// The selector on the product ranking has a category strip and cascading
// checkboxes. Hovering a branch opens it without checking all descendants.
// Read a leaf back from its checkbox. An expanded branch alone proves nothing.
const channelCategory=/^(?:家具建材|家居建材|厨房卫浴|卫浴五金|五金卫浴)$/;
function channelControls(){
 const targets=new Map(),section=[];
 const option='[role=option],[role=treeitem],[role=menuitem],[role=menuitemcheckbox],[role=checkbox],li,label,[class*="cascader-menu-item" i]';
 const menu='[role=listbox],[role=tree],[role=menu],ul,ol,[class*="cascader" i],[class*="category" i],[class*="cate-" i]';
 for(const el of document.querySelectorAll(option+',button,span,div,[role=button],[role=tab]')){
  if(el.textContent.length>20||!screenVisible(el))continue;
  const label=screenLabel(el);
  if(!channelCategory.test(label))continue;
  const owner=el.closest('li,[role=treeitem],[role=option],[role=menuitem],[class*="cascader-menu-item" i]')||
   el.closest(option+',button,[role=button],[role=tab]')||el;
  if(targets.has(owner)||!screenVisible(owner)||screenLabel(owner)!==label||incompatibleCard(owner)||
     owner.closest('a')||owner.querySelector('a,button,[role=link]')||
     !owner.matches(option+',button,[role=button],[role=tab]')&&!owner.closest(menu)&&getComputedStyle(owner).cursor!=='pointer')continue;
  const inputs=owner.querySelectorAll('input');
  const input=inputs[0];
  if(input&&(!input.matches('[type=checkbox]')||inputs.length!==1||input.form||input.disabled)||
     owner.matches('label')&&owner.control!==input||
     [...owner.querySelectorAll('label')].some(item=>item.control&&item.control!==input)||
     owner.closest('label')?.control&&owner.closest('label').control!==input)continue;
  const leaf=/^(卫浴五金|五金卫浴)$/.test(label);
  const checkRole='[role=checkbox],[role=menuitemcheckbox]';
  const role=owner.matches(checkRole)?owner:owner.querySelector(checkRole);
  const checked=input?input.checked&&!input.indeterminate:role?role.getAttribute('aria-checked')==='true':
   owner.matches('[aria-checked=true],[aria-selected=true],[aria-pressed=true],[data-checked=true]')||
   !owner.matches('[aria-selected=false],[aria-checked=false],[aria-pressed=false],[data-checked=false]')&&
   /(?:^|[\s_-])(?:checked|selected)(?:$|[\s_-])/i.test(owner.className);
  // A colored parent often means a remembered category with a closed
  // submenu. It still needs a hover before the actual leaf can be verified.
  const selected=leaf?checked:owner.matches('[aria-expanded=true]');
  if(leaf&&checked){
   const siblings=owner.parentElement;
   if([...siblings.querySelectorAll('input[type=checkbox]:checked,[role=checkbox][aria-checked=true],[aria-selected=true],li.active,li.selected')]
       .some(other=>!owner.contains(other)&&screenVisible(other.closest('label,li,[role=option]')||other)))section.push('多类目');
   section.push(label);
  }
  const checkboxLabel=input?.labels?.length===1?input.labels[0]:null;
  if(checkboxLabel&&!owner.contains(checkboxLabel))continue;
  const click=leaf&&(checkboxLabel||role||input)||owner;
  if(leaf&&!checked&&click!==owner&&!screenVisible(click))continue;
  targets.set(owner,{label,selected,cardText:label,click,branch:!leaf,hoverOnly:!leaf&&!!(input||role)});
 }
 // A collapsed category filter can show an applied breadcrumb instead of
 // the checkbox. Restrict it to a labelled, non-editable filter summary.
 for(const node of document.querySelectorAll('[aria-label="已选类目"],[aria-label="已选分类"],[aria-label="已选商品类目"],[data-selected-category]')){
  if(node.textContent.length>64||!screenVisible(node)||incompatibleCard(node)||node.closest('a,[role=option],li')||
     node.querySelector('a,button,input,[role=checkbox]'))continue;
  const selected=screenLabel(node).match(/^(?:已选(?:商品)?(?:类目|分类)[:：]?)?(?:(?:家居建材|家具建材)[/>›](?:厨房卫浴[/>›])?)?(卫浴五金|五金卫浴)$/);
  if(selected)section.push(selected[1]);
 }
 return {targets,section};
}

// Boundary BI's shop selector is distinct from login/account choices.
// Keep shop names and card text off the control channel. Only a validated
// report row can carry the visible commercial name as a business dimension.
function biMonitor(entry,listingAccess,ranking){
 // Match only local, visible shop labels. No shop name, account data or
 // catalogue text is exported as a browser action.
 const topic=typeof ranking==='string'&&ranking.startsWith('bi:')?ranking.slice(3):'';
 const group=topic&&[/卫浴|浴室|淋浴|花洒|浴缸|浴霸|喷头|水龙头/,/厨房|厨具|水槽|洗菜盆/,
  /除醛|甲醛|除味|净化|活性炭/,/置物|收纳|挂钩|拖把|清洁|墙夹/].find(re=>re.test(topic));
 const targets=new Map(),section=[],rows=[],shops=[],links=[];
 const biActions=[];
 const state=globalThis.muyajuBiWindow||{ids:new Map(),offset:0};
 // These controls scroll a known pane only. Never activate a button, select
 // a shop or follow a link by guessing where the two independent lists are.
 const scrollPane=node=>{
  for(let p=node?.parentElement;p&&p!==document.body;p=p.parentElement){
   if(p.clientHeight>0&&p.scrollHeight>p.clientHeight+1&&
      /^(auto|scroll|overlay)$/.test(getComputedStyle(p).overflowY)&&screenVisible(p)&&viewport(p))return p;
  }
 };
 const paneControls=(node,kind)=>{
  if(!node||targets.has(node))return;
  const top=node.scrollTop,cardText=[kind,top,node.clientHeight,node.scrollHeight].join('|');
  const add=(label,direction)=>biActions.push({node,label:kind+label,cardText,
   biPane:node,biDirection:direction,top});
  if(top>1)add('列表顶部','top');
  if(node.scrollHeight-node.clientHeight>top+1)add('下一屏','next');
 };
 const visibleText=document.body.innerText.replace(/\s+/g,'');
 const monitoring=(/监控中的店铺/.test(visibleText)||/上新监控|竞店上新/.test(visibleText)&&
  /添加时间[:：]|上新数|(?:newGoods|newItem|newProduct|monitor)/i.test(visibleText+location.pathname+location.hash))&&
  !/切换账号|切换店铺|选择登录/.test(visibleText);
 const reject=/开通|购买|授权|登录|添加监控|关注|取消|移除|删除|导出|修改|编辑|支付|设置|订阅|账户|账号|上传|提交|保存|下载|申请|领取|充值|复制|二维码|分享/;
 const safe=node=>screenVisible(node)&&!incompatibleCard(node)&&!node.closest('label,summary')&&!node.querySelector('input,label,button,[role=button],a[href]')&&
  !reject.test([screenLabel(node),node.title,node.getAttribute('aria-label')].join(' '));
 const validLink=node=>{
  const link=node.closest('a[href]');
  if(!link||!['','_self','_blank'].includes(link.target.toLowerCase())||!navigationUrl(entry,link.href)||
     link.hasAttribute('onclick')||link.hasAttribute('ping'))return;
  return link;
 };
 if(monitoring){
  for(const node of document.querySelectorAll('button,a[href],li,[role=option],[role=button],[data-shop-id],[data-store-id],div')){
   if(node.textContent.length>160||!screenVisible(node)||shops.some(s=>s.node.contains(node)))continue;
   const text=screenLabel(node);
   const name=text.match(/^(?:天猫|淘宝)?([\u4e00-\u9fffA-Za-z0-9·_-]{1,40}店)[（(]\d{1,5}[)）](?:添加时间[:：].{0,80})?$/)?.[1];
   if(!name||!safe(node)||node.closest('a[href]')&&!validLink(node))continue;
   if(!node.matches('button,a,li,[role=option],[role=button],[data-shop-id],[data-store-id],[class*="shop" i],[class*="store" i],[class*="item" i]')&&
      getComputedStyle(node).cursor!=='pointer')continue;
   const selected=marked(node)||node.matches('[aria-checked=true],[aria-current=true],[data-state=selected],[data-selected=true]')||
    /(?:Item|Shop|Store|Card)(?:Active|Selected|Current)(?:\b|_)/.test(node.className);
   const style=getComputedStyle(node);
   const border=style.borderTopColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
   const highlighted=border&&parseFloat(style.borderTopWidth)>0&&+border[3]>+border[1]+70&&+border[3]>+border[2]+40&&
    style.backgroundColor!=='rgba(0, 0, 0, 0)'&&!node.matches(':hover,[aria-selected=false],[aria-checked=false]');
   const hint=topic&&text.includes(topic)?'同类':group&&group.test(text)?'相关':'';
   const identity=JSON.stringify([name,node.getAttribute('data-shop-id')||node.getAttribute('data-store-id')]);
   if(!state.ids.has(identity))state.ids.set(identity,state.ids.size+1);
   const ordinal=state.ids.get(identity);
   if(ordinal>9999)continue;
   const title=hint+'监控店铺（'+ordinal+'）';
   const link=validLink(node);
   const displayed=text.match(/[（(](\d{1,5})[)）]/)?.[1];
   shops.push({name,selected,node,displayed,highlighted,ordinal,title});
   state.visited??=new Set();
   if(selected)state.visited.add(ordinal);
   targets.set(node,{label:title,cardText:text,selected,link,href:link?.href,biShopSeen:state.visited.has(ordinal),biShop:identity});
   if(selected)section.push(title);
  }
 }
 const root=document.scrollingElement||document.documentElement;
 if(!shops.some(s=>s.selected)&&shops.filter(s=>s.highlighted).length===1){
  const chosen=shops.find(s=>s.highlighted);
  chosen.selected=true;
  state.visited.add(chosen.ordinal);
  Object.assign(targets.get(chosen.node),{selected:true,biShopSeen:true});
  section.push(chosen.title);
 }
 const shopPane=scrollPane(shops[0]?.node)||(shops.length&&root.scrollHeight>root.clientHeight+1&&
  shops.some(s=>!viewport(s.node))?root:null);
 if(monitoring){
  const total=visibleText.match(/监控中的店铺(\d{1,4})家/);
  if(total)section.push('监控店铺共'+total[1]+'家');
  paneControls(shopPane,'监控店铺');
 }
 const active=shops.filter(s=>s.selected);
 const shop=active.length===1?active[0].name:'';
 const sold=node=>{
  const pattern=/(?:^|[\s，,。])已售\s*[:：]?\s*(\d[\d,.]{0,8}\s*[万千]?\s*\+?)(?:件|笔)?(?=$|[\s，,。])/;
  if(node.innerText.split('已售').length!==2)return;
  const group=[...node.querySelectorAll('div,span,p,b,strong')].find(el=>screenVisible(el)&&viewport(el)&&
   /^已售/.test(el.innerText.trim())&&pattern.test(el.innerText));
  return (group?.innerText||node.innerText).match(pattern)?.[1]?.trim();
 };
 const titleOf=node=>{
  const heading=node.querySelector('h1,h2,h3,h4,[class*="title" i],[class*="goods-name" i],[class*="product-name" i],[data-product-name]');
  const image=node.querySelector('img[alt]:not([alt*="二维码"],[class*="qr" i])');
  const title=(screenVisible(heading)?heading.innerText:screenVisible(image)?image.alt:node.title)?.trim();
  if(title&&title.length<=100&&!reject.test(title)&&!/^(?:新品|查看详情|商品详情|(?:产品|商品|宝贝|新品)?(?:主图|图片?|封面)(?:片)?\s*\d*|image|product)$/i.test(title))return title;
 };
 const addRow=(node,title,day,count,name)=>{
  if(!title||!count&&!(name&&day))return;
  const cells=[name,title,day,count||''];
  rows.push({node,cells});
  return cells;
 };
 // Detail numbers belong only to their own product panel. Avoid unrelated
 // "已售" figures in sidebars, recommendations, footers or account panels.
 if(visibleText.includes('已售')){
  const panels='[class*="product-detail" i],[class*="goods-detail" i],[class*="item-detail" i],[class*="productDetail" i],[class*="goodsDetail" i],[class*="itemDetail" i],article';
  for(const panel of document.querySelectorAll(panels+',main')){
   if(!screenVisible(panel)||!viewport(panel)||panel.closest('form,[aria-busy=true],table')||
      panel.querySelector(panels)||panel.querySelectorAll('h1,h2,h3,h4').length>1||
      panel.innerText.length>2500||panel.innerText.split('已售').length!==2)continue;
   const count=sold(panel);
   if(count)addRow(panel,titleOf(panel),'',count,'');
  }
 }
 if(monitoring){
  // Every run of images must be associated with a visible listing date,
  // never the shop's 添加时间, and never an inferred date from a URL.
  const dates=[];
  for(const el of document.querySelectorAll('h2,h3,h4,div,span,p,strong,time,[role=heading]')){
   if(el.textContent.length>45||!screenVisible(el)||dates.some(d=>d.el.contains(el)))continue;
   const match=screenLabel(el).match(/^(\d{4}年\d{1,2}月\d{1,2}日|\d{4}-\d\d-\d\d)[(（]?上新数[:：]?\d{1,4}[）)]?$/);
   if(match&&navigationLabel(match[1]))dates.push({el,day:match[1],daily:screenLabel(el).match(/上新数[:：]?(\d{1,4})/)?.[1]});
  }
  let external=false,unknown=false;
  const productImage='img:not([alt*="二维码"],[class*="qr" i],[class*="icon" i])';
  const productCard='[class*="goods-item" i],[class*="product-card" i],[class*="goods-card" i],[class*="goodsItem" i],[class*="productItem" i],[class*="item-card" i],[class*="itemCard" i],[class*="goodsCard" i]';
  const qr='[class*="qrcode" i],[class*="qr-code" i],[class*="qr_icon" i],[aria-label*="二维码"],[title*="二维码"]';
  const pictures=node=>[...node.querySelectorAll(productImage)].filter(img=>!img.closest(qr)&&
    Math.min(img.getBoundingClientRect().width,img.getBoundingClientRect().height)>36);
  for(const image of document.querySelectorAll(productImage)){
   if(!screenVisible(image)||!viewport(image)||image.closest(qr+',nav,aside,header,footer,form,table,[aria-busy=true]'))continue;
   const date=dates.findLast(d=>d.el.compareDocumentPosition(image)&Node.DOCUMENT_POSITION_FOLLOWING);
   if(!date)continue;
   let group=date.el,related=false;
   for(let depth=0;depth<4&&group&&group!==document.body;depth++,group=group.parentElement){
    if(group.nextElementSibling?.contains(image)||group.parentElement!==document.body&&group.parentElement?.contains(image)){
     related=true;break;
    }
   }
   if(!related)continue;
   const node=image.parentElement.closest('a[href],[data-tmall-item-id],'+productCard+',li,article,[role=button]')||image.parentElement;
   if(node.contains(date.el)||!safe(node))continue;
   if(node.querySelectorAll(productImage).length!==1){
    const main=pictures(node);
    if(main.length!==1||main[0]!==image)continue;
   }
   const title=titleOf(node),count=sold(node);
   const anchor=node.closest('a[href]');
   // Never click an off-site link. Bind the visible listing to one product
   // ID, not to tracking parameters, a redirect, shop totals or QR codes.
   const direct=anchor?.origin==='https://detail.tmall.com'&&anchor.pathname==='/item.htm'&&
    !anchor.username&&!anchor.password&&!anchor.matches('[onclick],[ping],[download]');
   const declaredIds=[node,image].flatMap(el=>[el.dataset.tmallItemId,
    el.matches('[data-platform="tmall" i],[data-platform="天猫"]')&&el.dataset.itemId]).filter(Boolean);
   if(new Set(declaredIds).size>1){unknown=true;continue;}
   const declared=declaredIds[0];
   if(listingAccess&&shop&&!count&&(direct||!anchor&&declared)&&
      !node.matches('[onclick]')&&!image.matches('[onclick]')){
    const ids=direct?new URL(anchor.href).searchParams.getAll('id'):[declared];
    if(direct&&declared&&declared!==ids[0]){unknown=true;continue;}
    if(ids.length===1&&/^\d{5,22}$/.test(ids[0])&&!/^1[3-9]\d{9}$/.test(ids[0])){
     const id=ids[0],day=date.day;
     const listing={id,day,shop};
     const cells=[shop,title||'',day,'',id,''];
     const key=Date.parse(day.replace(/[年月]/g,'/').replace(/日$/,'').replace(/-/g,'/'));
     rows.push({node,cells,displayed:active[0].displayed,daily:date.daily});
     links.push({node,key,cells,listing,cardText:JSON.stringify([shop,day,id,title,screenLabel(node),image.currentSrc])});
     continue;
    }
   }
   // Some dated Tmall tiles have a framework click listener only. Require
   // a real product image in a product grid and two live grants. Retain
   // the actual pixels' URL in this document only. Never click an overlay.
   if(!anchor&&!declared&&!count&&shop&&topic&&
      !image.closest('a,button,[onclick],[data-action],[data-url],[data-href],label,[role=link]')&&
      !node.querySelector('a,button,[onclick],[data-action],input,[role=link]')&&
      (node.matches(productCard)||node.querySelector(qr)&&pictures(node.parentElement).length>1)&&
      getComputedStyle(image).cursor==='pointer'&&image.complete&&image.naturalWidth>60&&
      Math.min(image.getBoundingClientRect().width,image.getBoundingClientRect().height)>60&&
      /^https:\/\/(?:[a-z\d.-]+\.)?alicdn\.com\//i.test(image.currentSrc)){
    if(!listingAccess){external=true;continue;}
    const day=date.day,cells=[shop,title||'',day,'','',''];
    const url=new URL(image.currentSrc);
    const source=JSON.stringify([shop,day,url.origin,url.pathname]);
    rows.push({node,cells,source,asset:[url.origin,url.pathname],displayed:active[0].displayed,daily:date.daily});
    links.push({node,cells,source,image,key:Date.parse(day.replace(/[年月]/g,'/').replace(/日$/,'')),
     cardText:JSON.stringify([shop,day,title,image.currentSrc,screenLabel(node)])});
    continue;
   }
   const cells=addRow(node,title,date.day,count,shop);
   if(cells&&shop&&topic)Object.assign(rows.at(-1),{displayed:active[0].displayed,daily:date.daily});
   const link=validLink(node);
   if(!link){
    const anchor=node.closest('a[href]');
    if(anchor&&anchor.origin!==location.origin)external=true;
    else unknown=true;
    continue;
   }
   const route=new URL(link.href);
   if(!/(?:goods|product|item)(?:detail)?\/?$/i.test(route.pathname+route.hash.split('?')[0])||
      links.some(item=>item.link?.href===link.href))continue;
   const key=Date.parse(date.day.replace(/[年月]/g,'/').replace(/日$/,'').replace(/-/g,'/'));
   links.push({node,link,key,cells,cardText:[shop,date.day,title,screenLabel(node),image.currentSrc].join('|')});
  }
  const productPane=scrollPane(dates[0]?.el)||(dates.length&&root.scrollHeight>root.clientHeight+1?root:null);
  if(productPane!==shopPane){
   paneControls(productPane,'上新商品');
   if(productPane)section.push('上新商品第'+(1+Math.round(productPane.scrollTop/Math.max(1,Math.floor(.8*Math.min(productPane.clientHeight,innerHeight)))))+'屏');
  }
  // Keep the 12-item projection contract. A second batch is still a fresh
  // observation with fresh handles, even without a change in scrollTop.
  const offset=state.offset<rows.length?state.offset:0;
  if(offset||rows.length>12)section.push('上新商品第'+(1+offset/12)+'批');
  if(rows.length>offset+12){
   const node=rows[offset+11].node;
   biActions.push({node,label:'上新商品下一批',biBatch:offset+12,
    cardText:JSON.stringify([shop,offset,rows.length,rows[offset+11].cells])});
  }
  rows.splice(0,offset);
  rows.splice(12);
  links.filter(l=>!l.cells||rows.some(r=>r.cells===l.cells)).sort((a,b)=>b.key-a.key).slice(0,12).forEach(({node,link,cardText,cells,listing,source,image},i)=>{
   if(source){
    if(links.filter(l=>l.source===source).length!==1){unknown=true;return;}
    cells[5]=String(i+1);
    targets.set(node,{label:'上新商品已售（'+(i+1)+'）',picture:{shop,day:cells[2],number:cells[5]},image,source,cardText});
   }else if(listing){
    cells[5]=String(i+1);
    targets.set(node,{label:'上新商品已售（'+(i+1)+'）',listing,cardText});
   }else{
    if(topic&&cells)cells.push('',String(i+1));
    targets.set(node,{label:'近期上新商品（'+(i+1)+'）',cardText,link,href:link.href,
     ...(topic&&cells&&shop?{biLocal:{shop,day:cells[2],title:cells[1],number:String(i+1)}}:{})});
   }
  });
  if(external)section.push('上新商品需跨站');
  if(unknown)section.push('商品详情链接未明');
 }
 return {targets,section,rows,monitoring,biActions};
}

function screenActions(entry,site,listingAccess,ranking){
 const filters=site==='dmp'||site==='sycm'?dmpMarketControls(screenVisible,screenLabel,marked,site==='sycm',ranking):
  site==='chanmama'?channelControls():site==='bi'?biMonitor(entry,listingAccess,ranking):{};
 const pages=site==='sycm'&&!filters.pane?sycmPager(entry):undefined;
 const groups=new Map();
 for(const item of pages?.items||[])groups.set(item.label,[item]);
 const categoryTargets=new Set();
 const inCategory=el=>{
  for(let node=el;node;node=node.parentElement)if(categoryTargets.has(node))return true;
  return false;
 };
 const cards=site==='bi'?biWorkCards(entry,groups):[];
 const segments=[...(filters.targets||[])].filter(([,item])=>item.segment).map(([node])=>node);
 const shopCards=new Set();
 for(const [node,item] of filters.targets||[]){
  if(item.label.startsWith('类目 · ')||item.label==='分析类目')categoryTargets.add(node);
  const list=groups.get(item.label)||[];
  if(!list.some(other=>other.node.contains(node)))list.push({node,...item});
  groups.set(item.label,list);
 }
 for(const el of document.querySelectorAll(surfaceTargets+',li,div,span')){
  if(el.childElementCount>8||el.textContent.length>75||cards.some(card=>card.contains(el))||!screenVisible(el))continue;
  if(site==='chanmama'&&channelCategory.test(screenLabel(el)))continue;
  if(categoryTargets.size&&inCategory(el))continue;
  if(segments.some(node=>node.contains(el)))continue;
  if(site==='sycm'&&filters.rank&&/^(?:交易总量|交易增速|价格带)$/.test(screenLabel(el))&&
     [...filters.targets.values()].some(t=>t.label===screenLabel(el)||t.label.startsWith(screenLabel(el)+' · ')))continue;
  if(site==='bi'&&/^(?:查看)?(?:商品|产品|宝贝)(?:详情|明细)$/.test(screenLabel(el))){
   // A report-level 明细 button opens another report dimension. A product
   // card may instead launch an external shop. Never follow it by label.
   const reportButton=el.closest('button,[role=tab],[role=menuitem]');
   if(filters.monitoring||!screenLabel(el).endsWith('明细')||!reportButton||
      reportButton.closest('a,[onclick],[data-url],[data-href],[data-item-id],[data-tmall-item-id],article,figure,li')||
      reportButton.parentElement?.querySelector('img,[data-item-id],[data-tmall-item-id]'))continue;
  }
  if(site==='bi'&&/^(?:监控店铺|上新商品)(?:列表顶部|下一屏|下一批)$/.test(screenLabel(el)))continue;
  if(site==='bi'&&(el.closest('[class*="goods-item" i],[class*="product-card" i],[class*="goods-card" i]')||
     [...filters.targets.keys()].some(owner=>owner.contains(el))))continue;
  let node=el.closest(surfaceTargets)||el;
  // Some headers own an entire dropdown, including hidden links. Use the
  // visible title within that menu, never a substring of a link or button.
  if(el.parentElement===node&&node.matches(menuTrigger+',[role=menuitem]')&&!node.matches('a,button,[role=button],[role=link]')&&
     node.querySelector('[role=menu],ul,ol')&&screenLabel(node)===screenLabel(el))node=el;
  if(!node.matches(surfaceTargets+',li')&&getComputedStyle(node).cursor!=='pointer'&&!node.closest(menuRegion+',[role=tablist]'))continue;
  if(!screenVisible(node)||node.closest('label,summary,[data-username],[data-nickname],table,[role=table],[role=grid],[download],[form],[formaction],[type=reset]')||
     node.querySelector('input,select,textarea,form,[contenteditable],button,a')||getComputedStyle(node).pointerEvents==='none')continue;
  const raw=screenLabel(node);
  if(site==='sycm'&&(node.closest(pager)||/^(?:第[一\d]+页|共\d+页|下一页|下页|上一页)/.test(raw)))continue;
  const text=(site==='sycm'||site==='dmp')?raw.replace(/^(市场排行|市场排名|市场榜单)NEW$/i,'$1'):raw;
  if(raw!==screenLabel(el)||filters.targets?.has(node)||filters.targets?.has(el))continue;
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
  list.push({node,label,href:link?.href,link,selected:marked(node),cardText:raw});
  groups.set(label,list);
  if(groups.size>=100)break;
 }
 const items=[];
 for(const [name,choices] of groups){
  // SYCM also has a global 商品 navigation item. The ranking's tab
  // wins only when we can identify a unique in-report tab.
  if(site==='sycm'&&name==='商品'&&choices.length>1){
   const tabs=choices.filter(({node})=>node.matches('[role=tab]')||node.closest('[role=tablist]'));
   if(tabs.length===1)choices.splice(0,choices.length,tabs[0]);
  }
  if(choices.length>1&&storeEntry.test(name))return {condition:'ambiguous'};
  for(const [i,item] of choices.entries()){
   if(choices.length>1&&!item.selected){
    const suffix='（'+(i+1)+'）',heading=menuContext(item.node);
    const labelled=heading&&name+' · '+heading+suffix;
    item.label=navigationLabel(labelled)?labelled:name+suffix;
    if(!navigationLabel(item.label))continue;
   }
   if(item.selected||item.page||item.segment||item.biEntry||viewport(item.node))items.push(item);
  }
 }
 if(filters.biActions){
  const prior=globalThis.muyajuBiWindow?.entry;
  if(!filters.monitoring&&prior&&prior.href===location.href&&!prior.retried&&
     ![...document.querySelectorAll('table,[role=grid],[role=table]')].some(screenVisible)){
   const entries=items.filter(i=>/^(?:竞店|店铺|近期)?上新/.test(i.label));
   const item=entries[0];
   if(entries.length===1&&item.label==='上新监控'&&item.biTitle&&item.biTitle===prior.heading&&
      item.node===prior.owner&&item.cardText===prior.text){
    item.label='上新监控 · 标题';
    item.click=item.biTitle;
   }
  }
  // Keep the twelve product slots and pane controls ahead of shops on
  // very wide screens. Previously inspected shops yield to new ones.
  const priority=i=>i.listing||i.picture||i.biLocal||i.biEntry?0:i.biShopSeen===false?1:i.biShopSeen?3:2;
  items.sort((a,b)=>priority(a)-priority(b));
  items.unshift(...filters.biActions);
 }
 return {items:items.slice(0,60),market:filters.market,marketDay:filters.day,filterPane:filters.pane,pages,
  extra:filters.section,rank:filters.rank,rows:filters.rows};
}

// A tour must have an explicit exit, a step counter and only tour navigation.
// Never follow "next" or infer that closing a business prompt is harmless.
function tourClose(dialog,text,actions){
 const exits=guideExits(dialog);
 if(exits.length!==1||!/(?:下一步|上一步)/.test(text))return;
 const counter=text.match(/^(?:第)?([1-9]\d?)[/／]([1-9]\d?)(?!\d)/);
 if(!counter||+counter[1]>+counter[2])return;
 const [exit]=exits;
 if(!exit.matches('button,span,div,a,[role=button]')||!/^(?:关闭|跳过)(?:新手)?(?:引导|指引)$/.test(screenLabel(exit)))return;
 if(dialog.querySelector('[type=submit],[type=reset],[data-url],[data-href],[role=menuitem],[role=option],[role=tab],[command],[popovertarget]'))return;
 for(const control of dialog.querySelectorAll(actions+',a,[tabindex]')){
  if(control===exit)continue;
  if(!/^(?:下一步|上一步)$/.test(screenLabel(control)))return;
  if(['title','aria-label','data-action','mx-click'].some(attr=>control.hasAttribute(attr)&&
      !/^(?:下一步|上一步|next|prev|previous)$/.test(control.getAttribute(attr))))return;
 }
 return exit;
}

// No dialog content or handles are sent to the planner.
function noticeClose(dialog,session,site){
 const sycm=site==='sycm'&&location.hostname==='sycm.taobao.com';
 if(dialog===true||!session||dialog.matches('[role=alertdialog]')||dialog.closest('form,fieldset,a,[inert],[contenteditable]')||
    !sycm&&dialog.querySelector('a[href]')||
    dialog.querySelector('form,fieldset,label,input,select,textarea,iframe,object,embed,canvas,table,[role=grid],[role=alertdialog],[role=link],[role=checkbox],[role=radio],[role=switch],[role=combobox],[contenteditable],[download],[form],[formaction],[onclick]'))return;
 const text=screenLabel(dialog);
 if(!text||text.length>1200||/登录|验证|扫码|账号|账户|商家身份|店铺选择|切换店铺|权限|确认|同意|隐私|协议|授权|接受|条款|合同|绑定|开通|续费|充值|订阅|订购|支付|付费|购买|扣费|收费|试用|删除|退出|提交|申请|设置|启用|停用|领取|保存|发布|不再|下次|已读|密码|验证码|手机|cookie|consent|accept|sign.?in|login|purchase|verify|password|subscribe|payment/i.test(text))return;
 if(/选择店铺|选择主体|选择身份|更换店铺|商家选择|是否继续|扫码|权益到期|续订|隐私政策|服务到期|风险提示|签署|签约|退出/.test(text))return;
 const header=dialog.querySelector('h1,h2,h3,h4,[role=heading],.ant-modal-title,.next-dialog-header,.el-dialog__title,.modal-title,.title,.oui-dialog-title,.oui-modal-title,.rc-dialog-title');
 let title=header&&header.getClientRects().length?screenLabel(header):
  dialog.getAttribute('aria-label')||dialog.innerText?.trim().split('\n',1)[0].trim();
 const icon='.oui-dialog-close,.oui-modal-close,.rc-dialog-close,.sycm-modal-close,.ant-modal-close,.next-dialog-close,.el-dialog__headerbtn,.ant-tour-close,.driver-popover-close-btn,.icon-close,.close-btn,.danmu-close,.danmaku-close';
 const actions='button,[role=button],[data-action],[mx-click],[aria-label="关闭"],[title="关闭"]'+(sycm?','+icon+',[aria-label="关闭弹窗"],[aria-label="Close"],[aria-label="关闭弹幕"],[title="关闭弹幕"]':',.ant-modal-close,.next-dialog-close,.el-dialog__headerbtn');
 const bubble=sycm&&/^(?:弹幕(?:提醒|提示|通知)?|问?数据不一致[?？]?|新手引导|新手指引|操作指引|使用指南)$/.test(title);
 const update=bubble||sycm&&/^(?:生意参谋|市场排行|市场洞察|交易分析|商品分析|商品排行|搜索排行|搜索分析|平台|系统|版本|产品|功能|数据|指标|行业)?(?:功能)?(?:改版|更新|升级|调整|优化|迁移|上新|上线|新版)?(?:公告|通知|说明|介绍|提示|指南|指引|引导|功能上线|新功能上线|新功能介绍|新版本介绍|版本更新|功能更新)$/.test(title)&&
  !/^(?:通知|说明|介绍|提示|指南|指引|引导)$/.test(title);
 const dismiss=/^(?:关闭(?:弹窗|公告|窗口|弹幕)?|(?:关闭|跳过)(?:新手)?(?:指引|引导)|close|×|✕|✖|X)$/i;
 const understood=/^(?:我知道了|知道了|我已知晓)$/;
 let close=tourClose(dialog,text,actions);
 if(close)title='分步引导';
 else if(update){
  const controls=[...dialog.querySelectorAll(actions+',a,[tabindex]')].filter(el=>!el.parentElement.closest(actions+',a')&&el.getClientRects().length);
  const exits=controls.filter(el=>dismiss.test(screenLabel(el)||el.getAttribute('aria-label')||el.title)||el.matches(icon));
  if(exits.length>1||controls.some(el=>!exits.includes(el)&&!understood.test(screenLabel(el))&&
     !/^(?:查看详情|了解详情|查看介绍|查看公告|查看更新|了解更多|查看教程|前往查看)$/.test(screenLabel(el))))return;
  close=exits[0]||(!bubble&&controls.length===1&&text.length>title.length+5&&controls[0]);
  if(!close||close.closest('a[href]')||close.querySelector('a[href]'))return;
 }
 else{
  if(dialog.querySelector('a[href]'))return;
  if(dialog.querySelector('a:not([role=button])')||!title||!/^(?:(?:系统|平台|版本更新|功能更新|产品更新)?公告|系统通知|版本更新|产品更新|功能更新|新功能介绍|新手指引|新手引导|新手教程|操作指引|使用指南)$/.test(title))return;
  const found=[...dialog.querySelectorAll(actions)].filter(el=>!el.parentElement.closest(actions));
  if(found.length!==1)return;
  [close]=found;
 }
 if(!(close instanceof HTMLElement)||close.matches('[aria-labelledby],[aria-describedby],[command],[popovertarget],[data-url],[data-href]')||
    close.closest('[disabled],[aria-disabled=true],[inert],[hidden],[aria-hidden=true],[type=submit],[type=reset]')||
    close.querySelector('button,[role=button],[mx-click],[data-action]')||
    close.checkVisibility&&!close.checkVisibility({opacityProperty:true,visibilityProperty:true}))return;
 const labels=[close.textContent,close.title,close.getAttribute('aria-label')].map(s=>s?.replace(/\s+/g,'')).filter(Boolean);
 if(!sycm&&labels.some(s=>/^(?:X|关闭弹幕)$/i.test(s)))return;
 if(!labels.length&&!(update&&close.matches(icon))||!labels.every(s=>dismiss.test(s)||update&&understood.test(s)))return;
 if(['data-action','mx-click'].some(attr=>close.hasAttribute(attr)&&close.getAttribute(attr)!=='close'))return;
 const {x,y,width,height}=close.getBoundingClientRect();
 if(!width||!height||!close.contains(document.elementFromPoint(x+width/2,y+height/2)))return;
 // The isolated world survives reader reinjection. A notice that persists
 // or reappears in the same session must not create a click loop.
 if(globalThis.muyajuNotices?.session!==session)globalThis.muyajuNotices={session,attempts:new Map()};
 const {attempts}=globalThis.muyajuNotices;
 if(attempts.has(title))return Date.now()-attempts.get(title)<800; // allow a closing animation to settle
 attempts.set(title,Date.now());
 close.click();
 screenStatus('已点击关闭，正在重新核对页面');
 return true;
}

function screenGate(site,entry,dismissFor,obstruction){
 if(window!==window.top)return 'changed';
 const state=dashboardState(site);
 if(state==='account'||state==='login')return 'login';
 if(['loading','permission','region'].includes(state))return state;
 if(!['ready','dmpPortal'].includes(state))return 'unavailable';
 if(!navigationUrl(entry,location.href))return 'unapproved';
 const popup=reportPopup(obstruction);
 if(popup){
  globalThis.muyajuScreen?.refs.clear();
  if(noticeClose(popup,dismissFor,site)){
   if(obstruction)obstruction.closing=true;
   return 'loading';
  }
  return 'popup';
 }
}

// A small unlabelled floating window may cover only one button. Native
// node.click() ignores hit testing, so never dispatch behind that layer.
function coveredControl(node){
 const {left,right,top,bottom}=node.getBoundingClientRect();
 const x=(Math.max(left,0)+Math.min(innerWidth,right))/2;
 const y=(Math.max(top,0)+Math.min(innerHeight,bottom))/2;
 for(let el=document.elementFromPoint(x,y);el&&!el.contains(node)&&!node.contains(el);el=el.parentElement){
  const position=getComputedStyle(el).position;
  if(position==='fixed'||position==='sticky'&&location.hostname==='sycm.taobao.com')return true;
 }
 return false;
}

// Only a selected full date in a uniquely labelled report filter can
// supply a missing column. URL filters may veto it, never supply it.
function selectedReportDate(table,href,marketDay){
 if(!table||document.querySelectorAll('table,[role=table],[role=grid]').length!==1)return;
 const groups=[...document.querySelectorAll('[aria-label="统计日期"],[aria-label="报表统计日期"],[aria-label="榜单日期"]')].filter(screenVisible);
 if(groups.length>1||!groups.length&&!marketDay||groups[0]?.closest('table,[role=grid],[role=table],[aria-busy=true]'))return;
 const selected=[...document.querySelectorAll('button,a,li,[role=button],[role=tab],[role=option],[role=radio],[aria-current=date]')]
  .filter(n=>screenVisible(n)&&(marked(n)||n.matches('[aria-checked=true],[aria-current=date]')));
 const matches=selected.filter(n=>groups[0]?.contains(n));
 // A read-only date caption on SYCM may have no pressed button. Require
 // the full visible caption under the report date label AND a matching
 // single-day filter. Never read an input or infer a day from a URL.
 const caption=groups[0];
 const node=matches[0]||caption,label=node?node.innerText?.trim():marketDay;
 if(caption&&!matches.length){
  const url=new URL(href);
  if(url.hostname!=='sycm.taobao.com'||url.pathname!=='/mc/free/search_rank'||
     !label||caption.querySelector('input,select,textarea,button,a,[role=option],[role=tab],[role=button]')||
     caption.matches('input,select,textarea,button,a,[role=option],[role=tab],[role=button]')||
     url.searchParams.get('dateType')!=='day'||url.searchParams.get('dateRange')!==label+'|'+label)return;
 }else if(caption&&matches.length!==1)return;
 if(!navigationLabel(label)||node?.matches('[aria-pressed=false],[aria-selected=false],[aria-checked=false]'))return;
 const parts=label.match(/^(\d{4})(?:-(\d\d)-(\d\d)|年(\d{1,2})月(\d{1,2})日)$/);
 if(!parts)return;
 const day=[parts[1],(parts[2]||parts[4]).padStart(2,'0'),(parts[3]||parts[5]).padStart(2,'0')].join('-');
 if(marketDay&&day!==marketDay)return;
 for(const control of [node,groups[0]].filter(Boolean)){
  const id=control.getAttribute('aria-controls');
  if(id&&!document.getElementById(id)?.contains(table))return;
 }
 const period=/近\d+[天日周月]|最近\d+|过去\d+|本周|上周|本月|上月|昨日|昨天|今日|前天|\d{4}[-年/.]\d/;
 if(selected.some(n=>n!==node&&period.test(screenLabel(n)))||
    [...document.querySelectorAll('h1,h2,h3,[role=heading]')].some(n=>screenVisible(n)&&period.test(screenLabel(n))))return;
 const header=table.querySelector('tr,[role=row]');
 if(!header||/日期|时间|周期|期间|窗口|月份|季度|统计日|统计周|统计月|上架日|上新日/.test(header.innerText)||period.test(screenLabel(header)))return;
 const target=new URL(href);
 for(const params of [target.searchParams,new URLSearchParams(target.hash.split('?')[1])]){
  if((params.has('startDate')||params.has('beginDate'))!==params.has('endDate'))return;
  for(const [key,value] of params){
   if(key==='compareDateRange')return;
   if(/^(?:dateType|timeType|period|cycle)$/.test(key)&&value!=='day')return;
   if(/^(?:dateRange|date|statDate|startDate|beginDate|endDate)$/.test(key)&&
      value.split(/[|~,]/).some(date=>date!==day&&date!==day.replaceAll('-','')))return;
  }
 }
 return day;
}

function datedRows(rows,day){
 return rows.map((row,i)=>[...row,i?day:'统计日期']);
}

// An optional comparison of a fully rendered native table. No extra rows
// leave the page. If completeness is uncertain the normal scroll scan wins.
async function staticReportDigest({entry,site,board,requested,scroller,scroll,tables,day}){
 if(!scroll.report||scroll.up||!scroll.down||scroll.truncated||scroll.more||tables.length!==1||
    document.readyState!=='complete'||scroller.scrollTop!==0||document.querySelectorAll('table,[role=table],[role=grid],[role=treegrid]').length!==1)return;
 const table=document.querySelector('table');
 if(!table||table.matches('[role]')||table.tBodies.length!==1||table.tFoot||table.rows.length<2||table.rows.length>3001||
    !table.rows[0].matches('tr')||![...table.rows[0].cells].every(c=>c.tagName==='TH')||
    document.querySelector('[aria-busy=true],[aria-rowcount],[aria-rowindex],[rel~=next],[rel~=prev],[role=progressbar],[data-has-more],[data-virtual],[data-lazy],[aria-label*="分页"],[aria-label*="翻页"],[aria-label*="pagination" i],[class*="paginat" i],[class*="pager" i],[class*="virtual" i],[class*="lazy" i],[class*="infinite" i],[class*="skeleton" i],[class*="load-more" i]')||
    window.onscroll||document.onscroll)return;
 for(const el of document.querySelectorAll('button,a,[role=button],[aria-label],[title],[aria-current=page]')){
  const label=screenLabel(el);
  if(/^(?:上一页|下一页|上一屏|下一屏|加载更多|prev(?:ious)?|next|loadmore)/i.test(label)||
     /上一页|下一页|加载更多|prev(?:ious)? page|next page|load more/i.test(el.getAttribute('aria-label')||el.title)||
     el.matches('[aria-current=page]')&&/^\d+$/.test(label))return;
 }
 const root=document.scrollingElement||document.documentElement;
 for(let el=table;el;el=el.parentElement){
  const style=getComputedStyle(el);
  if(el.scrollTop||el.onscroll||el.onwheel||style.transform!=='none'||style.contentVisibility!=='visible'||
     ['absolute','fixed'].includes(style.position))return;
 }
 const box=table.getBoundingClientRect(),style=getComputedStyle(table);
 const bottom=scroller===root?scroller.scrollHeight-parseFloat(getComputedStyle(document.body).marginBottom):
   scroller.getBoundingClientRect().top+scroller.clientTop+scroller.scrollHeight;
 const spacing=style.borderCollapse==='collapse'?0:parseFloat(style.borderSpacing.split(' ').at(-1));
 if(style.display!=='table'||box.top<0||!Number.isFinite(bottom)||Math.abs(box.bottom-bottom)>2||spacing>10)return;
 let last=box.top+parseFloat(style.borderTopWidth);
 for(const row of table.rows){
  const rect=row.getBoundingClientRect(),css=getComputedStyle(row);
  if(!screenVisible(row)||css.display!=='table-row'||css.position!=='static'||css.transform!=='none'||
     rect.height<=0||Math.abs(rect.top-last-spacing)>2||row.cells.length!==table.rows[0].cells.length)return;
  last=rect.bottom;
 }
 if(Math.abs(box.bottom-last-spacing-parseFloat(style.borderBottomWidth))>2)return;
 const watch=new MutationObserver(()=>{changed=true;});
 let changed=false;
 watch.observe(table,{subtree:true,childList:true,attributes:true,characterData:true});
 try{
  const scan={digest:[],elements:[],inView:()=>true};
  await readReport(entry,reportTables,navigationUrl,null,site==='bi',false,{observeOnly:true,viewportScan:scan});
  let rows=scan.digest;
  if(scan.truncated||rows.length!==table.rows.length)return;
  if(site==='dmp'&&board.length===1&&rows[0].length<12&&!rows[0].some(h=>/榜单/.test(h)))
   rows.forEach((r,i)=>r.push(i?board[0]:'榜单'));
  if(requested?.explicit){
   const filtered={digest:[]};
   reportTables([rows],requested,false,false,filtered);
   if(filtered.truncated||filtered.digest.length!==rows.length)return;
   rows=filtered.digest;
  }
  if(day)rows=datedRows(rows,day);
  if(JSON.stringify(rows.slice(0,tables[0].length))!==JSON.stringify(tables[0]))return;
  const unique=new Map(rows.slice(1).map(r=>[JSON.stringify(r),r]));
  const bytes=new TextEncoder().encode(JSON.stringify([rows[0],...unique.values()]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  if(changed||!table.isConnected||scroller.scrollTop||screenGate(site,entry))return;
  scroll.contentHash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  scroll.contentRows=unique.size;
 }finally{watch.disconnect();}
}

// Bind one explicitly displayed window, never the comparison period,
// current clock, calendar end date or an item's time on sale.
function rankingWindow(site){
 const periods=new Set();
 for(const node of document.querySelectorAll('div,span,p,em,b,strong,dt')){
  if(node.textContent.length>100||!screenVisible(node)||node.closest('nav,aside,table,form,[role=grid],[role=table]'))continue;
  const match=screenLabel(node).match(/^(统计时间|分析周期|统计周期|统计日期|数据时间)[:：]?(\d{4}-\d\d-\d\d)[~～至—–-](\d{4}-\d\d-\d\d)(?:对比周期[:：]\d{4}-\d\d-\d\d[~～至—–-]\d{4}-\d\d-\d\d)?$/);
  if(!match||!navigationLabel(match[2])||!navigationLabel(match[3])||match[2]>=match[3])continue;
  if(site==='dmp'&&match[1]!=='分析周期')continue;
  periods.add(match[2]+'~'+match[3]);
 }
 return periods.size===1?[...periods][0]:'';
}

async function biDigest(value){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(hash,0,12),v=>String.fromCharCode(97+(v>>4),97+(v&15))).join('');
}
export async function observeScreen(site,entry,session,selector,listingAccess=false,ranking=false){
 // Manual login checks have no selector and must not operate the page.
 const problem=screenGate(site,entry,selector&&session);
 if(problem)return {condition:problem};
 const url=navigationUrl(entry,location.href),href=location.href;
 if(site==='bi'&&globalThis.muyajuBiWindow?.session!==session)
  globalThis.muyajuBiWindow={session,ids:new Map(),offset:0};
 const {items,condition,market,marketDay,filterPane,extra,rank,rows:cards,pages}=screenActions(entry,site,listingAccess,ranking);
 if(condition)return {condition};
 const portal=dashboardState(site)==='dmpPortal'||site==='dmp'&&location.pathname==='/'&&!location.hash;
 const headings=[...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter(screenVisible).map(screenLabel)
  .filter(label=>navigationLabel(label)&&(site!=='chanmama'||!channelCategory.test(label))&&
    !(site==='dmp'&&items.some(i=>i.segment&&!i.selected&&i.label===label))).slice(0,4);
 const active=items.filter(i=>i.selected).map(i=>i.label);
 const board=active.filter(label=>/^(热销新品榜?|搜索热门榜?|搜索榜|销量明星榜?|销量榜|营销明星榜?|营销榜)$/.test(label));
 const context=rank?.category?['分析类目 · '+rank.category]:[];
 const section=[...new Set(context.concat(extra||[],active,headings))].filter(label=>navigationLabel(label)&&
  !/^(?:第|共)\d+页$/.test(label)).slice(0,pages?10:12);
 const previous=globalThis.muyajuScreen;
 const resume=previous?.session===session&&previous.href===href&&previous.scroller?.scrollTop===previous.top&&
  previous.scan?.offset&&[...previous.scan.targets].every(table=>table.isConnected);
 const study=ranking&&['sycm','dmp','chanmama'].includes(site);
 const windowText=study?rankingWindow(site):'';
 const scan={ranking:study?site:'',offset:resume&&!filterPane?previous.scan.offset:0,elements:[],targets:new Set(),inView:viewport,filterPane};
 if(study&&pages?.grid)scan.pagedGrid=pages.grid;
 if(site==='dmp'&&market&&!portal&&!filterPane){
  const anchor=items.find(item=>item.segment&&item.label.startsWith('热销新品'))||
   items.find(item=>item.segment||item.label==='榜单主体 · 宝贝');
  if(anchor)scan.dmpAnchor=anchor.node;
 }
 let tables=[];
 if(!portal&&!filterPane){
  const page=await readReport(entry,reportTables,navigationUrl,null,site==='bi',false,{observeOnly:true,viewportScan:scan});
  tables=page.tables||[];
  if(cards?.length&&(!tables.length||site==='bi'&&ranking&&cards.some(card=>card.daily))){
   const linked=cards.some(row=>row.cells[4]||row.cells[5]);
   const raw=linked?[['店铺名称','商品名称','上新日期','已售','天猫商品ID','上新序号'],
    ...cards.map(({cells})=>cells.length===4?[...cells,'','']:cells)]:
    [['店铺名称','商品名称','上新日期','已售'],...cards.map(row=>row.cells)];
   if(cards.some(card=>card.source)){
    raw[0].push('上新图标识');
    await Promise.all(cards.map(async({source,node},i)=>{
     const picture=items.find(item=>item.node===node&&item.source===source)?.picture;
     raw[i+1].push(source&&picture?(picture.key=await biDigest(source)):'');
    }));
   }
   // Context counters describe the shop panel and the day's launches.
   // They are dimensions, never a product sales measure.
   if(cards.some(row=>row.daily||row.displayed)){
    raw[0].push('店铺旁计数','当日上新数');
    cards.forEach(({daily,displayed},i)=>raw[i+1].push(displayed||'',daily||''));
   }
   tables=reportTables([raw],null,true,false);
   if(tables.length)for(const card of cards)scan.targets.add(card.node);
  }
 }
 if(location.href!==href)return {condition:'changed'};
 const afterRead=screenGate(site,entry,selector&&session);
 if(afterRead)return {condition:afterRead};
 // The left shop count, the date badge and the shop-bound image key can
 // change while the previous grid is still displayed. Only a new product
 // grid can authorize another detail. The asset path stays in this document.
 const signature=JSON.stringify(cards?.length&&tables[0]?.[0]?.slice(0,4).join('|')==='店铺名称|商品名称|上新日期|已售'?
  cards.map(({asset,cells})=>asset||(cells[4]?['id',cells[4]]:[cells[1],cells[3]])):tables);
 // A tab may be highlighted before its previous rows are replaced.
 const target=scan.targets.size===1?[...scan.targets][0]:null;
 // A highlighted DMP period end is still part of an aggregate. A date
 // printed in each source row is handled independently by reportRowDay.
 const selectedDay=market?.period&&!marketDay?undefined:selectedReportDate(target,href,marketDay);
 const same=previous?.session===session;
 const dayChanged=same&&selectedDay&&selectedDay!==previous.selectedDay;
 const pending=same&&(previous.pending||(dayChanged?previous.signature:null));
 // A framework may scroll the old rows into a different viewport before
 // its page marker changes. Require both a fresh grid and the intended page.
 const turning=same&&previous.turning&&JSON.stringify(previous.rank)===JSON.stringify(rank)&&
  previous.turning!==pages?.current?previous.turning:0;
 const stale=(!!turning||pending===signature)&&tables.length;
 if(stale)tables=[];
 // Only append unambiguous selected filters to a single product ranking.
 // Do this after stale-grid detection so a filter change can't turn the
 // previous rows into new data. An advertised band is never a SKU price.
 if(rank&&(active.includes('商品')||rank.board&&rank.category&&!active.includes('店铺')&&!active.includes('内容'))&&tables.length===1&&scan.targets.size===1){
  const rows=tables[0],header=rows[0];
  if(header.some(h=>/^(?:商品|宝贝)(?:标题|名称|信息)?$/.test(h))){
   const append=(name,value,existing)=>{
    if(!value||header.length>=12||header.some(h=>existing.test(h)))return;
    // Preserve the same row count under the server's projection budget.
    if(JSON.stringify(rows).length+rows.length*(value.length+3)>4800)return;
    rows.forEach((r,i)=>r.push(i?value:name));
   };
   // Keep the established column order, reserving the last available
   // column for the applied category when the report is already wide.
   if(header.length<11||!rank.category||header.some(h=>/类目|品类/.test(h)))
    append('价格带',rank.price!=='不限'&&rank.price,/价格带|价格区间/);
   append('类目',rank.category,/类目|品类/);
   append('榜单类型',rank.board,/榜单/);
  }
 }
 if(site==='dmp'&&board.length===1&&tables.length===1){
  const rows=tables[0];
  if(rows[0].length<12&&!rows[0].some(name=>/榜单/.test(name)))rows.forEach((row,i)=>row.push(i?board[0]:'榜单'));
 }
 if(study&&tables.length===1&&scan.targets.size===1&&!marketDay){
  const rows=tables[0],header=rows[0];
  const add=(field,value,existing)=>{
   if(!value||header.length>=12||header.some(h=>existing.test(h))||
    JSON.stringify(rows).length+rows.length*(value.length+3)>4800)return;
   rows.forEach((r,i)=>r.push(i?value:field));
  };
  if(header.some(h=>/^(?:商品|宝贝)(?:名称|标题|信息)?$/.test(h))){
   add('统计周期',windowText,/统计周期|统计窗口|时间窗口|日期/);
   if(site==='dmp'){
    add('类目',market?.category,/类目|品类/);
    add('统计窗口',/^(?:近\d+[天日]|本周|上周|本月|上月)$/.test(market?.period)?market.period:'',/统计周期|统计窗口|时间窗口|日期/);
   }
  }
 }
 // The selector is a projection constraint only. It cannot select or
 // click a menu. Suppress other boards before sending data off the tab.
 const requested=reportView(site,selector,true);
 if(requested?.explicit)tables=reportTables(tables,requested,false,false);
 let day;
 if(selectedDay&&tables.length===1&&tables[0][0].length<12&&!scan.truncated){
  const dated=datedRows(tables[0],selectedDay);
  if(reportTables([dated],null,site==='bi',false)[0]?.length===dated.length){
   day=selectedDay;
   tables=[dated];
   if(!section.includes(day))section.splice(4,1,day);
  }
 }
 const controls=[];
 const refs=new Map();
 for(const item of items){
  if(item.selected)continue;
  if(tables.length&&item.biTitle&&item.click===item.biTitle)continue;
  if(stale&&(item.page||item.biLocal||item.biBatch))continue;
  if(item.listing&&!tables.some(([header,...rows])=>header[4]==='天猫商品ID'&&rows.some(row=>
   row[0]===item.listing.shop&&row[2]===item.listing.day&&row[4]===item.listing.id&&row[5])))continue;
  if(item.picture&&(!item.picture.key||!tables.some(([header,...rows])=>rows.some(row=>
   row[header.indexOf('上新图标识')]===item.picture.key&&row[5]===item.picture.number))))continue;
  const ref=crypto.randomUUID();
  refs.set(ref,item);
  controls.push({ref,label:item.label,actions:['click']});
 }
 if(stale)scan.targets.clear();
 const {node:scroller,info:scroll}=screenScroll(scan);
 if(!portal&&(pages?.items.some(i=>i.label==='下一页')||screenMore(site==='sycm')))scroll.more=true;
 await staticReportDigest({entry,site,board,requested,scroller,scroll,tables,day}).catch(()=>{});
 const anchored=scroll.report&&(!scroll.up||same&&previous.anchored&&previous.scroller===scroller&&
  previous.selectedDay===selectedDay&&JSON.stringify(previous.market)===JSON.stringify(market));
 // Opening a scrollable picker can hide the entire old grid. Preserve
 // its fingerprint until we actually see the applied category's new rows.
 const lastGrid=signature!=='[]'?signature:same&&previous.href===href?previous.lastGrid:undefined;
 globalThis.muyajuScreen={session,refs,listingAccess,ranking,turning,lastGrid,
  appliedPrice:same&&previous.ranking===ranking?previous.appliedPrice:undefined,href,selectedDay,market,marketDay,rank,anchored,scroller,top:scroller.scrollTop,scan,signature,pending:stale||signature==='[]'?pending:null};
 // Scope stored rows by the actual filters without disclosing their values.
 const parts=[reportScope(href),section];
 if(windowText)parts.push(windowText);
 if(market)parts.push(market);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
 if(location.href!==href||study&&rankingWindow(site)!==windowText||day&&day!==selectedReportDate(target,href,marketDay))return {condition:'changed'};
 const afterDigest=screenGate(site,entry,selector&&session);
 if(afterDigest)return {condition:afterDigest};
 if(site==='chanmama'&&JSON.stringify(channelControls().section)!==JSON.stringify(extra))return {condition:'changed'};
 if(market||rank){
  const latest=dmpMarketControls(screenVisible,screenLabel,marked,site==='sycm',ranking);
  if(JSON.stringify(latest.market)!==JSON.stringify(market)||JSON.stringify(latest.rank)!==JSON.stringify(rank)||
    latest.day!==marketDay||latest.pane?.node!==filterPane?.node)return {condition:'changed'};
 }
 const scopeHash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 const biShops=site==='bi'&&ranking?await Promise.all(items.filter(item=>item.biShop).map(async item=>
  ({index:Number(item.label.match(/（(\d+)）/)?.[1]),key:await biDigest(item.biShop)}))):[];
 // Pagination describes the position within this report. It must not
 // split a single report into multiple filter scopes or checkpoint keys.
 if(pages){
  if(JSON.stringify(pages.labels)!==JSON.stringify(sycmPager(entry)?.labels))return {condition:'changed'};
  section.push(...pages.labels);
 }
 // Local settling hints for the extension. A stable empty shell is
 // different from a report explicitly marked as still loading.
 // On Boundary BI the workbench navigation paints before the account's
 // app permissions and competition cards. Give the shell the same bounded
 // settling time as an empty table.
 if(site==='bi'&&!tables.length&&!controls.some(c=>/上新|监控店铺/.test(c.label))&&
    /工作台|竞争分析/.test(document.body.innerText))scan.tableShell=true;
 return {condition:'ok',url,section,controls,tables,portal,scroll,scopeHash,stale:!!stale,...(market?{market}:{}),
  ...(biShops.length?{biShops}:{}),
  ...(scan.pending?{loadingRows:true}:{}),...(scan.tableShell&&!tables.length?{tableShell:true}:{})};
}

export async function interactScreen(site,entry,session,ref,scroll,keepMonitor=false,expires=Infinity){
 const expired=()=>Date.now()>=expires;
 if(expired())return 'loading';
 const state=globalThis.muyajuScreen;
 const live=state?.session===session&&state?.href===location.href;
 const valid=live&&(ref?state.refs.has(ref)&&!scroll:['up','down'].includes(scroll));
 const item=valid&&ref?state.refs.get(ref):null;
 const sycmFilter=site==='sycm'&&item&&!item.fields&&(item.page||item.label.startsWith('价格带 · '));
 // A filter click can coincide with a short-lived mask or the exit
 // animation of a notice. Consume the original handle, never replay
 // a click. Revalidate the same document, scope and control below.
 let obstruction={};
 let problem=screenGate(site,entry,valid&&session,obstruction);
 for(let i=0;sycmFilter&&problem&&(obstruction.mask||obstruction.closing)&&i<4;i++){
  await new Promise(resolve=>setTimeout(resolve,150));
  if(expired())return 'loading';
  if(state!==globalThis.muyajuScreen||state.href!==location.href)return 'changed';
  obstruction={};
  problem=screenGate(site,entry,session,obstruction);
 }
 if(problem)return problem;
 if(expired())return 'loading';
 if(!live)return 'changed';
 state.refs.clear();
 if(!ref&&['up','down'].includes(scroll)){
  if(state.market||state.rank){
   const live=dmpMarketControls(screenVisible,screenLabel,marked,site==='sycm',state.ranking);
   if(JSON.stringify(live.market)!==JSON.stringify(state.market)||JSON.stringify(live.rank)!==JSON.stringify(state.rank)||
      live.day!==state.marketDay||live.pane?.node!==state.scan.filterPane?.node)return 'changed';
  }
  // Scrolling a previous day's rows must not masquerade as a data refresh.
  if(state.selectedDay&&state.pending===state.signature&&state.signature!=='[]')return 'changed';
  const {node,info}=screenScroll(state.scan);
  if(state.scroller!==node||!info[scroll]||state.top!==node.scrollTop)return 'changed';
  // Drain the current viewport first. Repeated observations from the
  // worker's stability check must never advance a batch on their own.
  // On a resumed ranking or a return from a completed DMP study
  // branch, seek the controls at the top, never skip a picker column.
  const returnToFilters=site==='dmp'&&state.scan.ranking==='dmp'&&!info.filter&&
   (info.report||state.scan.dmpAnchor?.isConnected);
  if(scroll==='up'&&state.market&&(returnToFilters||info.report&&!state.anchored)){
   state.scan.offset=0;
   node.scrollTo({top:0,behavior:'instant'});
   return 'acted';
  }
  if(scroll==='down'&&state.scan.next){state.scan.offset=state.scan.next;return 'acted';}
  if(scroll==='up'&&state.scan.offset){state.scan.offset=0;return 'acted';}
  state.scan.offset=0;
  const distance=Math.max(1,Math.min(600,Math.floor(Math.min(node.clientHeight,innerHeight)*.8)));
  node.scrollBy({top:scroll==='up'?-distance:distance,behavior:'instant'});
  return 'acted';
 }
 if(!item||scroll)return 'changed';
 const {items,condition,market,marketDay,rank}=screenActions(entry,site,state.listingAccess,state.ranking);
 if(condition)return condition;
 if(JSON.stringify(state.market)!==JSON.stringify(market)||JSON.stringify(state.rank)!==JSON.stringify(rank)||marketDay!==state.marketDay)return 'changed';
 const sameTarget=i=>i.node===item.node&&i.label===item.label&&i.href===item.href&&i.cardText===item.cardText&&
  i.click===item.click&&i.hoverOnly===item.hoverOnly&&i.image===item.image&&i.biShop===item.biShop&&i.dmpOption===item.dmpOption;
 const sameControl=i=>!i.selected&&sameTarget(i);
 const current=items.find(sameControl);
 if(expired())return 'loading';
 if(!current)return 'changed';
 if(site==='bi'&&(current.biPane||current.biBatch)){
  const window=globalThis.muyajuBiWindow;
  if(window?.session!==session||!current.node.isConnected)return 'changed';
  window.offset=current.biBatch||0;
  if(current.biPane){
   const pane=current.biPane;
   if(pane.scrollTop!==current.top)return 'changed';
   const step=Math.max(1,Math.floor(.8*Math.min(pane.clientHeight,innerHeight)));
   pane.scrollTo({top:current.biDirection==='top'?0:pane.scrollTop+step,behavior:'instant'});
  }
  return 'acted';
 }
 // A pinned SYCM toolbar can overlap an otherwise visible band, or a
 // bottom-right help widget can cover the pager. Move the report, never
 // the overlay. If a target has changed or remains covered, do not click.
 const sycmControls=site==='sycm'?[current.node,...(current.fields||[])]:[];
 const blocked=sycmControls.find(el=>!viewport(el)||coveredControl(el));
 const center=(current.page||current.segment||current.biEntry)&&!viewport(current.node)||
  blocked&&(sycmFilter||current.fields||current.label==='分析类目');
 if(center||blocked){
  if(center)(blocked||current.node).scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
  await new Promise(resolve=>setTimeout(resolve,blocked?180:100));
  if(expired())return 'loading';
  if(state!==globalThis.muyajuScreen||state.href!==location.href||!viewport(current.node))return 'changed';
  const gate=screenGate(site,entry,session);
  if(gate)return gate;
  const fresh=screenActions(entry,site,state.listingAccess,state.ranking);
  if(fresh.condition||state.marketDay!==fresh.marketDay||JSON.stringify(state.rank)!==JSON.stringify(fresh.rank)||
     JSON.stringify(state.market)!==JSON.stringify(fresh.market)||
     !fresh.items.some(i=>i.page===current.page&&sameControl(i)))return 'changed';
  if(blocked&&sycmControls.some(el=>!viewport(el)||coveredControl(el)))return 'popup';
 }
 if(coveredControl(current.node)||current.biTitle&&current.click&&coveredControl(current.click))return 'popup';
 if(current.fields){
  // Revalidate the two numeric controls, their radio and the only permitted
  // confirmation before every write. No Enter key, form submission or paste.
  const match=()=>{
   if(expired()||site!=='sycm'||!state.ranking||state!==globalThis.muyajuScreen||state.href!==location.href||
      screenGate(site,entry,session)||coveredControl(current.node))return false;
   const {targets,rank}=dmpMarketControls(screenVisible,screenLabel,marked,true,state.ranking);
   const live=targets.get(current.node);
   return JSON.stringify(rank)===JSON.stringify(state.rank)&&live?.fields?.every((f,i)=>f===item.fields[i]&&
    live.limits[i]===item.limits[i]&&!coveredControl(f));
  };
  const setValue=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  for(const [i,field] of current.fields.entries()){
   if(!match())return 'changed';
   setValue.call(field,current.limits[i]);
   field.dispatchEvent(new Event('input',{bubbles:true}));
   if(!match())return 'changed';
   field.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(!match()||!current.fields.every((el,i)=>el.value===current.limits[i]))return 'changed';
  state.pending=state.pending||state.signature;
  state.appliedPrice=state.ranking;
  state.scan.offset=0;
  current.node.click();
  return 'acted';
 }
 if(current.picture){
  if(keepMonitor!=='biListing'||site!=='bi'||!state.listingAccess||!item.picture?.key||
     !viewport(current.image)||coveredControl(current.image)||!current.image.isConnected)return 'changed';
  const box=current.image.getBoundingClientRect();
  if(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)!==current.image)return 'changed';
  current.image.click();
  return {picture:item.picture};
 }
 if(current.listing&&state.listingAccess&&site==='bi')return {listing:current.listing};
 if(site==='bi'&&keepMonitor&&current.biLocal)return {biLocal:{...current.biLocal,href:current.href}};
 if(site==='bi'&&globalThis.muyajuBiWindow?.session===session)globalThis.muyajuBiWindow.offset=0;
 if(site==='sycm'&&current.label.startsWith('价格带'))delete state.appliedPrice;
 screenStatus('总控选择了「'+current.label+'」');
 const picker=current.label==='分析类目',categoryItem=current.label.startsWith('类目 · ');
 // Opening/closing the menu or hovering a parent does not change the grid.
 if(!picker&&!categoryItem)state.pending=state.pending||state.signature;
 state.turning=current.page||0;
 state.scan.offset=0;
 const {node,link}=current;
 if(!current.page&&(current.branch||node.closest(menuRegion)||picker||categoryItem||/^(市场|市场洞察|货品|商品|行业|经营|竞店监控|品类|类目)$/.test(current.label))&&!storeEntry.test(current.label)){
  // Hover menus often use delegated mouseover or framework mouseenter.
  // If a submenu appears, give the new choices back before any further click.
  const beforeHover=screenScroll().node;
  const alreadyExpanded=picker&&node.getAttribute('aria-expanded')==='true';
  const caption=current.dmpOption?current.click:node;
  if(current.dmpOption&&(!node.contains(caption)||!viewport(caption)||coveredControl(caption)))return 'changed';
  const box=caption.getBoundingClientRect();
  const mouse={bubbles:true,view:window,clientX:box.x+box.width/2,clientY:box.y+box.height/2};
  // Mouseenter does not bubble. Enter the live row and the caption,
  // while sending each bubbling event once, from the caption.
  const path=[caption];
  while(path[0]!==node)path.unshift(path[0].parentElement);
  if((picker||categoryItem)&&typeof PointerEvent!=='undefined'){
   caption.dispatchEvent(new PointerEvent('pointerover',{...mouse,pointerType:'mouse'}));
   if(current.dmpOption)for(const part of path)part.dispatchEvent(new PointerEvent('pointerenter',{...mouse,pointerType:'mouse',bubbles:false}));
  }
  caption.dispatchEvent(new MouseEvent('mouseover',mouse));
  for(const part of path)part.dispatchEvent(new MouseEvent('mouseenter',{...mouse,bubbles:false}));
  if(picker||categoryItem)caption.dispatchEvent(new MouseEvent('mousemove',mouse));
  if(node.parentElement?.matches(menuTrigger+',[role=menuitem]')&&node.parentElement.querySelector('[role=menu],ul,ol'))
   node.parentElement.dispatchEvent(new MouseEvent('mouseenter',{view:window}));
  await new Promise(resolve=>setTimeout(resolve,current.dmpOption?360:160));
  if(expired())return 'loading';
  if(state!==globalThis.muyajuScreen||state.href!==location.href)return 'changed';
  const afterHover=screenGate(site,entry,session);
  if(afterHover)return afterHover;
  const next=screenActions(entry,site,state.listingAccess,state.ranking);
  if(next.condition)return next.condition;
  // A framework may recreate unrelated controls on hover. Compare
  // their semantics and the same menu scroller before/after hover.
  // The actual click still requires the original live element below.
  // A category picker can repaint a toolbar or price tab on hover. Only
  // its own menu or an expanded trigger confirms that the menu opened.
  const menu=list=>list.filter(i=>i.label.startsWith('类目 · ')).map(i=>i.label).join('|');
  // A stale aria-expanded=true on a closed filter is not a new action.
  // A newly exposed menu on hover/press must not be toggled closed again.
  const opened=list=>!!menu(list)&&menu(list)!==menu(items)||
   !alreadyExpanded&&node.getAttribute('aria-expanded')==='true';
  // A DMP row can gain an active class merely by hovering. Wait for
  // different choices or an applied breadcrumb, not a highlight alone.
  const dmpChanged=after=>after.market?.category!==market?.category||
   after.items.filter(i=>i.dmpOption).map(i=>i.cardText).join('|')!==items.filter(i=>i.dmpOption).map(i=>i.cardText).join('|');
  if(current.hoverOnly||(current.dmpOption?dmpChanged(next):picker?opened(next.items):
     next.items.length>items.length||next.items.some(candidate=>!items.some(i=>
      i.label===candidate.label&&i.href===candidate.href&&i.selected===candidate.selected))||
     screenScroll().node!==beforeHover))return 'acted';
  const stillLive=current.dmpOption?sameTarget:sameControl;
  if(!next.items.some(stillLive))return 'changed';
  if(coveredControl(node)||coveredControl(caption))return 'popup';
  if(picker||current.dmpOption){
   if(expired())return 'loading';
   if(current.dmpOption)state.pending=state.pending||state.lastGrid||state.signature;
   caption.dispatchEvent(new MouseEvent('mousedown',{...mouse,buttons:1,cancelable:true}));
   if(caption.isConnected&&screenVisible(caption))caption.dispatchEvent(new MouseEvent('mouseup',mouse));
   await new Promise(resolve=>setTimeout(resolve,80));
   if(expired())return 'loading';
   if(state!==globalThis.muyajuScreen||state.href!==location.href)return 'changed';
   const gate=screenGate(site,entry,session);
   if(gate)return gate;
   const afterPress=screenActions(entry,site,state.listingAccess,state.ranking);
   if(afterPress.condition)return afterPress.condition;
   if(current.dmpOption?dmpChanged(afterPress):opened(afterPress.items))return 'acted';
   if(!afterPress.items.some(stillLive)||coveredControl(node)||coveredControl(caption))return 'changed';
  }
 }
 if(expired())return 'loading';
 if(state!==globalThis.muyajuScreen||state.href!==location.href)return 'changed';
 if(categoryItem)state.pending=state.pending||state.lastGrid||state.signature;
 const target=link?.getAttribute('target');
 // Keep ordinary links in the task tab even when the page uses noopener.
 if(target?.toLowerCase()==='_blank')link.setAttribute('target','_self');
 if(site==='bi'&&current.biTitle&&globalThis.muyajuBiWindow?.session===session)
  globalThis.muyajuBiWindow.entry={owner:node,heading:current.biTitle,text:current.cardText,href:location.href,retried:!!current.click};
 try{(current.click||node).click();}
 finally{if(target?.toLowerCase()==='_blank')link.setAttribute('target',target);}
 // A pager need not reset document scroll. If centering its button moved
 // this same grid fully off screen, return to the table for the new read.
 const grid=state.scan.pagedGrid;
 if(current.page&&grid?.isConnected&&!expired()&&state===globalThis.muyajuScreen&&
    state.href===location.href&&grid.getBoundingClientRect().bottom<=0)
  grid.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
 return 'acted';
}
