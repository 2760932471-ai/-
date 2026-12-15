import {reportEntries,dmpLocation} from './report-sites.js';
import {dashboardState,reportPopup} from './report-access.js';

// Legacy Alibaba link buttons sometimes use a no-op href with an event
// handler. Nothing else in a javascript: URL may be executed by a click.
export function dmpButtonLink(node){
 const href=node.getAttribute('href')?.trim();
 return !href||href==='#'||/^javascript:\s*(?:void\s*\(\s*0\s*\))?\s*;?$/i.test(href);
}

// Runs only in the extension's isolated world. A proposal and its click
// must agree, including the document, URL and the visible control's label.
// Do not send shop names, page text, links or merchant code to the worker.
export function dmpStep(action='observe'){
 const entry=reportEntries.dmp;
 const locationType=dmpLocation(entry,location.href);
 if(window!==window.top||!locationType)return 'changed';
 const gate=dashboardState('dmp');
 if(['login','permission','region'].includes(gate))return gate;
 if(['network','domain'].includes(gate))return 'unavailable';
 if(reportPopup())return 'popup';
 const visible=el=>el.getClientRects().length&&
  !el.closest('[hidden],[inert],[aria-hidden="true"],[disabled],[aria-disabled="true"],[contenteditable],form,fieldset,table,[role=grid],[role=table],[role=dialog],[download],footer')&&
  (el.checkVisibility?el.checkVisibility({opacityProperty:true,visibilityProperty:true}):
   getComputedStyle(el).visibility!=='hidden');
 const label=el=>(el.innerText||'').replace(/[\s\u200b-\u200d\ufeff]/g,'');
 const candidates=new Map();
 // Alibaba pages may have regular buttons, delegated actions on a div,
 // or links containing a labelled span. Keep the innermost matching node.
 const names=new Set(['进入后台','进入达摩盘','市场排行','市场排行榜','市场排名','竞争分析','竞争洞察','市场洞察','市场竞争']);
 for(const node of document.querySelectorAll('button,a,[role=button],[role=link],[role=menuitem],div,span,li,strong,b,i,p')){
  if(node.childElementCount>8||node.textContent.length>90)continue;
  // Hidden icon labels and tracking spans are common on the shop card.
  // Only the complete visible label counts, never a substring match.
  if(!/[进市竞]/.test(node.textContent)||!visible(node))continue;
  const title=label(node);
  if(!names.has(title))continue;
  const list=candidates.get(title)||[];
  if(list.length&&list.at(-1).contains(node))list.pop();
  list.push(node);
  candidates.set(title,list);
 }
 const choose=(titles,kind)=>{
  for(const title of titles){
   const nodes=candidates.get(title);
   if(!nodes)continue;
   if(nodes.length!==1)return 'ambiguous';
   const el=nodes[0];
   const control=el.closest('button,[role=button],[role=link],[role=menuitem],a,[mx-click],[data-action]')||el;
   if(!visible(control)||label(control)!==title||control.querySelector('input,select,textarea,form,[contenteditable]')||
      control.matches('button[form],button[formaction],button[type=reset]')||getComputedStyle(control).pointerEvents==='none')return 'ambiguous';
   const link=el.closest('a[href]');
   if(link){
    if(!['','_self','_blank'].includes(link.target.toLowerCase()))return 'ambiguous';
    if(!dmpButtonLink(link)){
     const path=dmpLocation(entry,link.href);
     if(!path||kind==='rank'&&path!=='report')return 'unapproved';
    }
   }
   const proposal=kind+'-'+titles.indexOf(title);
   if(action==='observe')return proposal;
   if(action!==proposal)return 'changed';
   // Dispatch on the visible label so both a delegated and direct handler
   // receive the same bubbling event. The next page is checked independently.
   el.click();
   return 'clicked';
  }
 };
 if(gate==='dmpPortal'||locationType==='portal'){
  const enter=choose(['进入后台','进入达摩盘'],'enter');
  if(enter)return enter;
 }
 if(gate==='loading')return 'loading';
 if(locationType==='report'&&gate!=='dmpPortal')return 'report';
 if(gate==='dmpPortal')return 'portal';
 if(/(?:请先登录|立即登录|账号登录|扫码登录|登录达摩盘)/.test(document.body?.innerText||''))return 'login';
 const rank=choose(['市场排行','市场排行榜','市场排名'],'rank');
 if(rank)return rank;
 const menu=choose(['竞争分析','竞争洞察','市场洞察','市场竞争'],'menu');
 if(menu)return menu;
 return locationType;
}

// Some market-rank versions render plain lists or segmented buttons instead
// of ARIA tabs. Require a unique group of known sibling labels, the selected
// state and a single adjacent visible report. Never follow an arbitrary link.
export function dmpBoard(titles,visible,label){
 const names=/^(?:热销新品榜?|搜索热门榜?|搜索榜|销量明星榜?|销量榜|营销明星榜?|营销榜)$/;
 const controls='li,button,span,div,a,[role=tab],[role=button]';
 const forbidden='form,fieldset,table,[role=table],[role=grid],[role=dialog],[aria-hidden=true],[inert],[contenteditable],[download],[disabled],[aria-disabled=true]';
 const active=node=>node.matches('[aria-selected=true],[aria-pressed=true],[aria-current=true],[aria-current=page],[data-active=true]')||
  /(?:^|[\s_-])(?:active|selected|current|cur|checked|on)(?:$|[\s_-])/i.test(node.className);
 const groups=new Map();
 for(const el of document.querySelectorAll(controls)){
  if(el.textContent.length>32||!titles.includes(el.textContent.replace(/\s+/g,''))||!visible(el)||el.closest(forbidden))continue;
  let node=el;
  // Text, wrapper and control may be nested several levels deep.
  while(node.parentElement&&label(node.parentElement)===label(node)&&node.parentElement.matches(controls))node=node.parentElement;
  const group=node.parentElement;
  if(!group||groups.has(group)||group.children.length>24)continue;
  const choices=[...group.children].filter(t=>t.matches(controls)&&visible(t)&&names.test(label(t)));
  if(new Set(choices.map(label)).size<2)continue;
  const targets=choices.filter(t=>titles.includes(label(t)));
  if(!targets.length)continue;
  groups.set(group,{choices,targets});
 }
 if(!groups.size)return;
 if(groups.size!==1)return {condition:'ambiguous'};
 const [[group,{choices,targets}]]=groups;
 if(targets.length!==1)return {condition:'ambiguous'};
 const target=targets[0];
 const marked=choices.filter(t=>active(t)||[...t.querySelectorAll(controls)].some(c=>visible(c)&&active(c)));
 if(marked.length>1)return {condition:'ambiguous'};
 const title=label(target);
 const button=target.querySelector('button,a,[role=button],[role=tab],[mx-click]')||target;
 const link=button.closest('a[href]');
 if(target.closest(forbidden)||button.closest(forbidden)||button.hasAttribute('form')||
    button.matches('[formaction],button[type=reset]')||target.querySelector('input,textarea,select,[contenteditable],form')||
    link&&!dmpButtonLink(link)||target.querySelectorAll('a,button').length>1||
    !visible(button)||label(button)!==title)return {condition:'ambiguous'};
 if(marked[0]!==target)return {target:button,title,selected:false};
 let root=group.parentElement;
 while(root){
  const tables=[...root.querySelectorAll('table,[role=table],[role=grid]')].filter(visible);
  if(tables.length===1)return {root,title,selected:true};
  if(tables.length>1)return {condition:'ambiguous'};
  root=root.parentElement;
 }
 return {selected:true,title};
}
