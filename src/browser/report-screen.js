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
const screenLabel=node=>node.innerText?.replace(/[\s\u200b-\u200d\ufeff]+/g,'').trim()||'';
const marked=node=>node.matches('[aria-selected=true],[aria-pressed=true],[aria-current=page],[data-active=true]')||
 /(?:^|[\s_-])(?:selected|active|current|on|cur)(?:$|[\s_-])/i.test(node.className);
const surfaceTargets='button,a,[role=button],[role=tab],[role=link],[role=menuitem],[mx-click],[data-action],[onclick]';

function screenActions(entry){
 const groups=new Map();
 for(const el of document.querySelectorAll(surfaceTargets+',li,div,span')){
  if(el.childElementCount>8||el.textContent.length>75||!screenVisible(el))continue;
  const node=el.closest(surfaceTargets)||el;
  if(!node.matches(surfaceTargets+',li')&&getComputedStyle(node).cursor!=='pointer'&&!node.closest('nav,[role=navigation],[role=tablist]'))continue;
  if(!screenVisible(node)||node.closest('label,summary,[data-username],[data-nickname],table,[role=table],[role=grid],[download],[form],[formaction],[type=reset]')||
     node.querySelector('input,select,textarea,form,[contenteditable],button,a')||getComputedStyle(node).pointerEvents==='none')continue;
  const label=screenLabel(node);
  if(!navigationLabel(label)||label!==screenLabel(el))continue;
  const link=node.closest('a[href]');
  if(link&&(!['','_self','_blank'].includes(link.target.toLowerCase())||
     !dmpButtonLink(link)&&!navigationUrl(entry,link.href)))continue;
  const list=groups.get(label)||[];
  if(list.some(item=>item.node===node||item.node.contains(node)))continue;
  list.push({node,label,href:link?.href,link,selected:marked(node)});
  groups.set(label,list);
  if(groups.size>=100)break;
 }
 const items=[];
 for(const [name,choices] of groups){
  if(choices.length===1)items.push(choices[0]);
  else if(/^进入/.test(name))return {condition:'ambiguous'};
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
 const requested=reportView(site,selector);
 if(requested?.explicit)tables=reportTables(tables,requested,false,false);
 const controls=[];
 const refs=new Map();
 for(const item of items){
  if(item.selected)continue;
  const ref=crypto.randomUUID();
  refs.set(ref,item);
  controls.push({ref,label:item.label,actions:['click']});
 }
 globalThis.muyajuScreen={session,refs,href,signature,pending:stale||signature==='[]'?pending:null};
 return {condition:'ok',url,section,controls,tables,portal,stale:!!stale};
}

export function interactScreen(site,entry,session,ref,scroll){
 const state=globalThis.muyajuScreen;
 const problem=screenGate(site,entry);
 if(problem)return problem;
 if(!state||state.session!==session||state.href!==location.href)return 'changed';
 const item=state.refs.get(ref);
 state.refs.clear();
 if(!ref&&['up','down'].includes(scroll)){
  window.scrollBy({top:scroll==='up'?-600:600,behavior:'instant'});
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
 const target=link?.getAttribute('target');
 // Keep ordinary links in the task tab even when the page uses noopener.
 if(target?.toLowerCase()==='_blank')link.setAttribute('target','_self');
 try{node.click();}
 finally{if(target?.toLowerCase()==='_blank')link.setAttribute('target',target);}
 return 'acted';
}
