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

// A visible next control is evidence that the scroll boundary is not
// the end of the report. Never expose pager text, URLs or selectors.
function screenMore(){
 const pager='[class*="pagination" i],[class*="paginator" i],[class*="pager" i],[aria-label*="分页"],[aria-label*="翻页"],[aria-label*="pagination" i]';
 const drawn=node=>node.getClientRects().length&&!node.closest('[hidden],[aria-hidden=true]')&&
  (node.checkVisibility?node.checkVisibility({opacityProperty:true,visibilityProperty:true}):getComputedStyle(node).visibility!=='hidden');
 const disabled=node=>node.closest('[disabled],[aria-disabled=true],[inert],.disabled,[class$="-disabled"],[class*="-disabled "]');
 const forward=node=>node.matches('[rel~=next]')||[node.innerText,node.getAttribute('aria-label'),node.title].some(
  s=>s&&s.length<50&&/^(?:下一页|下页|下一屏|下一批|加载更多|显示更多|查看更多(?:数据|商品|记录)|(?:go to )?next(?: page)?|load more)/i.test(s.trim()));
 for(const node of document.querySelectorAll('button,a,[role=button],[rel~=next],[aria-label],[title],[mx-click],[onclick],[data-action]')){
  if(forward(node)&&drawn(node)&&!disabled(node))return true;
 }
 const regions=new Set(document.querySelectorAll(pager));
 for(const current of document.querySelectorAll('[aria-current=page]')){
  if(!current.closest(pager)&&/^\d{1,6}$/.test(screenLabel(current)))
   regions.add(current.closest('nav,ul,ol,[role=navigation]')||current.parentElement);
 }
 for(const region of regions){
  if(region.parentElement?.closest(pager)||!drawn(region))continue;
  let ended=false,active=0,last=0;
  for(const node of region.querySelectorAll('button,a,[role=button],li,span,[aria-current],[title],[aria-label]')){
   if(!drawn(node))continue;
   if(forward(node)||/(?:^|[-_ ])next(?:$|[-_ ])/i.test(node.className)){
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
 const candidates=surfaceTargets+',article,li,div,span,p,h1,h2,h3,h4,h5,h6,[role=heading]';
 for(const node of document.querySelectorAll(candidates)){
  if(node.textContent.length>160||cards.some(card=>card.contains(node))||
     !/上新|监控|竞品/.test(node.textContent)||!screenVisible(node))continue;
  const text=screenLabel(node),label=biReportCardLabel(text);
  if(label===undefined||node.parentElement?.closest(surfaceTargets))continue;
  if(!node.matches(surfaceTargets)){
   // A decorative frame may itself contain the actual link. Its href
   // must be checked on the link, not inferred from the frame.
   if(node.querySelector(surfaceTargets))continue;
   if(getComputedStyle(node).cursor!=='pointer'&&
      !node.matches('[class*="card" i],[class*="tile" i],[class*="item" i]'))continue;
  }
  cards.push(node);
  if(!label||!navigationLabel(label)||getComputedStyle(node).pointerEvents==='none'||
     node.closest('label,summary,[data-username],[data-nickname],table,[role=table],[role=grid],[download],[form],[formaction],[type=reset],[type=submit],[data-href],[data-url]')||
     node.querySelector(surfaceTargets+',input,select,textarea,form,[contenteditable],[tabindex],[data-href],[data-url]')||
     ['aria-label','title'].some(name=>node.hasAttribute(name)&&node.getAttribute(name).trim()!==label))continue;
  const link=node.closest('a[href]');
  if(link&&(!['','_self','_blank'].includes(link.target.toLowerCase())||!navigationUrl(entry,link.href)))continue;
  const list=groups.get(label)||[];
  list.push({node,label,link,href:link?.href,selected:marked(node),cardText:text});
  groups.set(label,list);
 }
 return cards;
}

function screenActions(entry,site){
 const filters=site==='dmp'?dmpMarketControls(screenVisible,screenLabel,marked):{};
 const groups=new Map();
 const cards=site==='bi'?biWorkCards(entry,groups):[];
 const shopCards=new Set();
 for(const [node,item] of filters.targets||[]){
  const list=groups.get(item.label)||[];
  if(!list.some(other=>other.node.contains(node)))list.push({node,...item});
  groups.set(item.label,list);
 }
 for(const el of document.querySelectorAll(surfaceTargets+',li,div,span')){
  if(el.childElementCount>8||el.textContent.length>75||cards.some(card=>card.contains(el))||!screenVisible(el))continue;
  let node=el.closest(surfaceTargets)||el;
  // Some headers own an entire dropdown, including hidden links. Use the
  // visible title within that menu, never a substring of a link or button.
  if(el.parentElement===node&&node.matches(menuTrigger+',[role=menuitem]')&&!node.matches('a,button,[role=button],[role=link]')&&
     node.querySelector('[role=menu],ul,ol')&&screenLabel(node)===screenLabel(el))node=el;
  if(!node.matches(surfaceTargets+',li')&&getComputedStyle(node).cursor!=='pointer'&&!node.closest(menuRegion+',[role=tablist]'))continue;
  if(!screenVisible(node)||node.closest('label,summary,[data-username],[data-nickname],table,[role=table],[role=grid],[download],[form],[formaction],[type=reset]')||
     node.querySelector('input,select,textarea,form,[contenteditable],button,a')||getComputedStyle(node).pointerEvents==='none')continue;
  const text=screenLabel(node);
  if(text!==screenLabel(el)||filters.targets?.has(node)||filters.targets?.has(el))continue;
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
 return {items:items.slice(0,60),market:filters.market,marketDay:filters.day,filterPane:filters.pane};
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
function noticeClose(dialog,session){
 if(dialog===true||!session||dialog.matches('[role=alertdialog]')||dialog.closest('form,fieldset,a,[inert],[contenteditable]')||
    dialog.querySelector('a[href],form,fieldset,label,input,select,textarea,iframe,object,embed,canvas,table,[role=grid],[role=alertdialog],[role=link],[role=checkbox],[role=radio],[role=switch],[role=combobox],[contenteditable],[download],[form],[formaction],[onclick]'))return;
 const text=screenLabel(dialog);
 if(!text||text.length>1200||/登录|验证|扫码|账号|账户|商家身份|店铺选择|切换店铺|权限|确认|同意|隐私|协议|授权|接受|条款|合同|绑定|开通|续费|充值|订阅|订购|支付|付费|购买|扣费|收费|试用|删除|退出|提交|申请|设置|启用|停用|领取|保存|发布|不再|下次|已读|密码|验证码|手机|cookie|consent|accept|sign.?in|login|purchase|verify|password|subscribe|payment/i.test(text))return;
 const header=dialog.querySelector('h1,h2,h3,h4,[role=heading],.ant-modal-title,.next-dialog-header,.el-dialog__title,.modal-title,.title');
 let title=header&&header.getClientRects().length?screenLabel(header):
  dialog.getAttribute('aria-label')||dialog.innerText?.trim().split('\n',1)[0].trim();
 const actions='button,[role=button],[data-action],[mx-click],.ant-modal-close,.next-dialog-close,.el-dialog__headerbtn,[aria-label="关闭"],[title="关闭"]';
 let close=tourClose(dialog,text,actions);
 if(close)title='分步引导';
 else{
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
 if(!labels.length||!labels.every(s=>/^(?:关闭(?:弹窗|公告)?|(?:关闭|跳过)(?:新手)?(?:指引|引导)|close|×|✕|✖)$/i.test(s)))return;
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

function screenGate(site,entry,dismissFor){
 if(window!==window.top)return 'changed';
 const state=dashboardState(site);
 if(state==='account'||state==='login')return 'login';
 if(['loading','permission','region'].includes(state))return state;
 if(!['ready','dmpPortal'].includes(state))return 'unavailable';
 if(!navigationUrl(entry,location.href))return 'unapproved';
 const popup=reportPopup();
 if(popup){
  globalThis.muyajuScreen?.refs.clear();
  if(noticeClose(popup,dismissFor))return 'loading';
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
  if(getComputedStyle(el).position==='fixed')return true;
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

export async function observeScreen(site,entry,session,selector){
 // Manual login checks have no selector and must not operate the page.
 const problem=screenGate(site,entry,selector&&session);
 if(problem)return {condition:problem};
 const url=navigationUrl(entry,location.href),href=location.href;
 const {items,condition,market,marketDay,filterPane}=screenActions(entry,site);
 if(condition)return {condition};
 const portal=dashboardState(site)==='dmpPortal'||site==='dmp'&&location.pathname==='/'&&!location.hash;
 const headings=[...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter(screenVisible).map(screenLabel).filter(navigationLabel).slice(0,4);
 const active=items.filter(i=>i.selected).map(i=>i.label);
 const board=active.filter(label=>/^(热销新品榜?|搜索热门榜?|搜索榜|销量明星榜?|销量榜|营销明星榜?|营销榜)$/.test(label));
 const section=active.concat(headings).slice(0,5);
 const previous=globalThis.muyajuScreen;
 const resume=previous?.session===session&&previous.href===href&&previous.scroller?.scrollTop===previous.top&&
  previous.scan?.offset&&[...previous.scan.targets].every(table=>table.isConnected);
 const scan={offset:resume&&!filterPane?previous.scan.offset:0,elements:[],targets:new Set(),inView:viewport,filterPane};
 let tables=[];
 if(!portal&&!filterPane){
  const page=await readReport(entry,reportTables,navigationUrl,null,site==='bi',false,{observeOnly:true,viewportScan:scan});
  tables=page.tables||[];
 }
 if(location.href!==href)return {condition:'changed'};
 const afterRead=screenGate(site,entry,selector&&session);
 if(afterRead)return {condition:afterRead};
 const signature=JSON.stringify(tables);
 // A tab may be highlighted before its previous rows are replaced.
 const target=scan.targets.size===1?[...scan.targets][0]:null;
 // A highlighted DMP period end is still part of an aggregate. A date
 // printed in each source row is handled independently by reportRowDay.
 const selectedDay=market?.period&&!marketDay?undefined:selectedReportDate(target,href,marketDay);
 const same=previous?.session===session;
 const dayChanged=same&&selectedDay&&selectedDay!==previous.selectedDay;
 const pending=same&&(previous.pending||(dayChanged?previous.signature:null));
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
  const ref=crypto.randomUUID();
  refs.set(ref,item);
  controls.push({ref,label:item.label,actions:['click']});
 }
 if(stale)scan.targets.clear();
 const {node:scroller,info:scroll}=screenScroll(scan);
 if(!portal&&screenMore())scroll.more=true;
 await staticReportDigest({entry,site,board,requested,scroller,scroll,tables,day}).catch(()=>{});
 const anchored=scroll.report&&(!scroll.up||same&&previous.anchored&&previous.scroller===scroller&&
  previous.selectedDay===selectedDay&&JSON.stringify(previous.market)===JSON.stringify(market));
 globalThis.muyajuScreen={session,refs,href,selectedDay,market,marketDay,anchored,scroller,top:scroller.scrollTop,scan,signature,pending:stale||signature==='[]'?pending:null};
 // Scope stored rows by the actual filters without disclosing their values.
 const scope=new URL(href);
 const [route,fragmentQuery]=scope.hash.split('?');
 const filters=new URLSearchParams(fragmentQuery);
 for(const params of [scope.searchParams,filters]){
  for(const name of ['spm','scm','page','pageNo','currentPage','_t','timestamp','_'])params.delete(name);
  params.sort();
 }
 scope.hash=route+(filters.size?'?'+filters:'');
 const parts=[scope.href,section];
 if(market)parts.push(market);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
 if(location.href!==href||day&&day!==selectedReportDate(target,href,marketDay))return {condition:'changed'};
 const afterDigest=screenGate(site,entry,selector&&session);
 if(afterDigest)return {condition:afterDigest};
 if(market){
  const latest=dmpMarketControls(screenVisible,screenLabel,marked);
  if(JSON.stringify(latest.market)!==JSON.stringify(market)||latest.day!==marketDay||latest.pane?.node!==filterPane?.node)return {condition:'changed'};
 }
 const scopeHash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 // Local settling hints for the extension. A stable empty shell is
 // different from a report explicitly marked as still loading.
 return {condition:'ok',url,section,controls,tables,portal,scroll,scopeHash,stale:!!stale,...(market?{market}:{}),
  ...(scan.pending?{loadingRows:true}:{}),...(scan.tableShell&&!tables.length?{tableShell:true}:{})};
}

export async function interactScreen(site,entry,session,ref,scroll){
 const state=globalThis.muyajuScreen;
 const live=state?.session===session&&state?.href===location.href;
 const valid=live&&(ref?state.refs.has(ref)&&!scroll:['up','down'].includes(scroll));
 const problem=screenGate(site,entry,valid&&session);
 if(problem)return problem;
 if(!live)return 'changed';
 const item=state.refs.get(ref);
 state.refs.clear();
 if(!ref&&['up','down'].includes(scroll)){
  if(state.market){
   const live=dmpMarketControls(screenVisible,screenLabel,marked);
   if(JSON.stringify(live.market)!==JSON.stringify(state.market)||live.day!==state.marketDay||live.pane?.node!==state.scan.filterPane?.node)return 'changed';
  }
  // Scrolling a previous day's rows must not masquerade as a data refresh.
  if(state.selectedDay&&state.pending===state.signature&&state.signature!=='[]')return 'changed';
  const {node,info}=screenScroll(state.scan);
  if(state.scroller!==node||!info[scroll]||state.top!==node.scrollTop)return 'changed';
  // Drain the current viewport first. Repeated observations from the
  // worker's stability check must never advance a batch on their own.
  // On a resumed DMP ranking the first upward command seeks the start
  // of the selected pane. Subsequent scrolls still overlap the viewport.
  if(scroll==='up'&&state.market&&info.report&&!state.anchored){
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
 const {items,condition,market,marketDay}=screenActions(entry,site);
 if(condition)return condition;
 if(JSON.stringify(state.market)!==JSON.stringify(market)||marketDay!==state.marketDay)return 'changed';
 const sameControl=i=>i.node===item.node&&i.label===item.label&&!i.selected&&i.href===item.href&&i.cardText===item.cardText;
 const current=items.find(sameControl);
 if(!current)return 'changed';
 if(coveredControl(current.node))return 'popup';
 screenStatus('总控选择了「'+current.label+'」');
 state.pending=state.pending||state.signature;
 state.scan.offset=0;
 const {node,link}=current;
 if((node.closest(menuRegion)||current.label.startsWith('类目 · ')||/^(市场|市场洞察|货品|商品|行业|经营|竞店监控|品类|类目)$/.test(current.label))&&!storeEntry.test(current.label)){
  // Hover menus often use delegated mouseover or framework mouseenter.
  // If a submenu appears, give the new choices back before any further click.
  const beforeHover=screenScroll().node;
  node.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,view:window}));
  node.dispatchEvent(new MouseEvent('mouseenter',{view:window}));
  if(node.parentElement?.matches(menuTrigger+',[role=menuitem]')&&node.parentElement.querySelector('[role=menu],ul,ol'))
   node.parentElement.dispatchEvent(new MouseEvent('mouseenter',{view:window}));
  await new Promise(resolve=>setTimeout(resolve,160));
  if(state!==globalThis.muyajuScreen||state.href!==location.href)return 'changed';
  const afterHover=screenGate(site,entry,session);
  if(afterHover)return afterHover;
  const next=screenActions(entry,site);
  if(next.condition)return next.condition;
  // A framework may recreate unrelated controls on hover. Compare
  // their semantics and the same menu scroller before/after hover.
  // The actual click still requires the original live element below.
  if(next.items.length>items.length||next.items.some(candidate=>!items.some(i=>
     i.label===candidate.label&&i.href===candidate.href&&i.selected===candidate.selected))||
     screenScroll().node!==beforeHover)return 'acted';
  if(!next.items.some(sameControl))return 'changed';
  if(coveredControl(node))return 'popup';
 }
 const target=link?.getAttribute('target');
 // Keep ordinary links in the task tab even when the page uses noopener.
 if(target?.toLowerCase()==='_blank')link.setAttribute('target','_self');
 try{node.click();}
 finally{if(target?.toLowerCase()==='_blank')link.setAttribute('target',target);}
 return 'acted';
}
