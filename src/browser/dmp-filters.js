import {navigationLabel} from './report-navigation.js';

// Only these visible business filters can leave the DMP market board.
// Recheck the same vocabulary at the receiving end of the Chrome link.
const categoryPath=/^[\u4e00-\u9fff]{2,12}(?:\/[\u4e00-\u9fff]{2,12}){0,4}$/;
const periodName=/^(?:近[1-9]\d{0,2}[天日]|单日|按日|按天|日|天|昨日|昨天|本周|上周|本月|上月|自定义)$/;
export function marketFilters(value){
 const fields={};
 if(typeof value?.category==='string'&&categoryPath.test(value.category)&&navigationLabel('分析类目 · '+value.category))fields.category=value.category;
 if(['店铺','宝贝','商品'].includes(value?.subject))fields.subject=value.subject;
 if(typeof value?.period==='string'&&periodName.test(value.period))fields.period=value.period;
 if(Object.keys(fields).length)return fields;
}

const datePattern=/^\d{4}-\d\d-\d\d$/;
const rangePattern=/^分析周期[:：](\d{4}-\d\d-\d\d)(?:[~～至—](\d{4}-\d\d-\d\d))?(?:对比周期[:：]\d{4}-\d\d-\d\d[~～至—]\d{4}-\d\d-\d\d)?$/;
const calendar='[aria-label="统计日期"],[aria-label="选择日期"],[aria-label="榜单日期"],[class*="calendar" i],[class*="date-picker" i],[class*="datepicker" i],.ant-picker-panel';
const categoryMenu='[role=listbox],[role=tree],[role=menu],[class*="cascader-menu" i],[class*="cascader-panel" i]';
const periodMenu='[role=listbox],[role=menu],.next-menu,.ant-select-dropdown,[class*="dropdown" i]';
const option='[role=option],[role=treeitem],[role=menuitem],li,button,[role=button],[mx-click],[mx-mouseover],[mx-mouseenter],[data-action],[onclick]';
const excluded='[data-username],[data-nickname],[data-account-id],[data-shop-id],a[href],[download],[form],[formaction],[type=reset],form,fieldset,[contenteditable],input,textarea,select,summary,[disabled],[aria-disabled=true],.disabled,[class$="-disabled"],[class*="-disabled "]';
const groupNames=new Set(['分析类目','分析周期','榜单主体','榜单类型']);

// A date beside "近7天" is an end date, not a statistical day. A
// same-day reporting caption may establish a date on a single-day view.
// Never use the text of an editable field, a comparison period or a bare
// day-of-month as evidence of the data period.
export function dmpMarketControls(visible,label,marked){
 const targets=new Map(),fields={},conflicts=new Set(),captions=new Set(),dates=new Set();
 const set=(key,value)=>{
  if(fields[key]&&fields[key]!==value)conflicts.add(key);
  else fields[key]=value;
 };
 const eligible=node=>{
  if(!node||!visible(node)||node.closest(excluded)||node.querySelector(excluded+',a,button')||getComputedStyle(node).pointerEvents==='none')return false;
  // A child caption is not a complete control. Never promote it to a
  // read-only option if the surrounding button says something different.
  const control=node.closest('a,button,[role=button],[role=link],[onclick],[mx-click],[data-action]');
  return !control||control===node||label(control)===label(node);
 };
 const add=(node,text,selected=false)=>{
  if(eligible(node)&&navigationLabel(text))targets.set(node,{label:text,selected});
 };
 const selected=node=>marked(node)||node.matches('[aria-checked=true],[aria-current=date]');
 const groups=new Map();
 const group=(name,root)=>{
  if(!groups.has(name))groups.set(name,new Set());
  groups.get(name).add(root);
 };
 for(const node of document.querySelectorAll('div,span,p,em,b,dt,strong,label,[aria-label]')){
  const aria=node.getAttribute('aria-label');
  if(!groupNames.has(aria)&&(node.textContent.length>160||!/(分析类目|分析周期|榜单主体|榜单类型)/.test(node.textContent)))continue;
  if(!visible(node)||node.closest('nav,aside,footer,form,[role=menu],table,[role=grid],[role=table]'))continue;
  if(groupNames.has(aria))group(aria,node);
  // Some dashboard templates render the caption as a direct text node.
  const prefix=node.firstChild;
  if(prefix?.nodeType===Node.TEXT_NODE&&node.firstElementChild){
   const key=prefix.textContent.trim().replace(/[:：]$/,'');
   if(groupNames.has(key))for(const child of node.children)group(key,child);
  }
  const text=label(node),caption=text.match(rangePattern);
  if(caption){
   captions.add(caption[1]+'|'+(caption[2]||caption[1]));
   continue;
  }
  const name=text.replace(/[:：]$/,'');
  if(!groupNames.has(name))continue;
  let peer=node;
  while(peer.parentElement&&peer.parentElement!==document.body&&label(peer.parentElement)===text)peer=peer.parentElement;
  // Stop before a neighbouring filter. The subject and period can
  // consist of two inline controls, or a single shared wrapper.
  let sibling=peer.nextElementSibling;
  const size={'分析类目':1,'分析周期':2,'榜单主体':2,'榜单类型':4}[name];
  for(let i=0;i<size&&sibling;i++,sibling=sibling.nextElementSibling){
   if(/^(?:分析类目|分析周期|榜单主体|榜单类型|价格带|人群|属性)/.test(label(sibling)))break;
   group(name,sibling);
  }
 }
 for(const [name,roots] of groups){
  for(const root of roots){
   if(!visible(root)||root.closest(excluded))continue;
   const choices=[root,...root.querySelectorAll(option+',span,div,[role=radio],[role=tab],[aria-haspopup],[role=combobox]')];
   for(const node of choices){
    if(node.textContent.length>80||!visible(node)||node.closest(categoryMenu+',table,[role=grid]'))continue;
    const text=label(node);
    if(!text||groupNames.has(text))continue;
    if(node.parentElement&&root!==node&&targets.has(node.parentElement)&&label(node.parentElement)===text)continue;
    if(node.matches('a,button,[role=button],[role=link],[onclick],[mx-click],[data-action]')&&!eligible(node))continue;
    const active=selected(node)||[...node.children].some(child=>visible(child)&&label(child)===text&&selected(child));
    if(name==='分析类目'){
     if(!marketFilters({category:text})||/^(?:选择类目|全部类目|请选择)$/.test(text))continue;
     if(node!==root&&!node.matches(option+',[role=combobox],[aria-haspopup]')&&label(root)!==text)continue;
     set('category',text);
     add(node,'分析类目');
    }else if(name==='分析周期'){
     if(periodName.test(text)){
      set('period',text);
      add(node,'分析周期');
     }else if(datePattern.test(text)&&navigationLabel(text)){
      dates.add(text);
      add(node,'选择日期');
     }
    }else if(name==='榜单主体'&&/^(店铺|宝贝|商品)$/.test(text)){
     if(active)set('subject',text);
     add(node,'榜单主体 · '+text,active);
    }else if(name==='榜单类型'&&/^(销量明星|搜索热门|营销明星|热销新品)榜?$/.test(text))add(node,text,active);
   }
  }
 }
 for(const key of conflicts)delete fields[key];
 const market=marketFilters(fields);
 if(!market||!groups.has('分析类目')&&!groups.has('榜单主体'))return {targets:new Map()};
 for(const node of document.querySelectorAll(option+',[data-date],[role=gridcell][title],td[title]')){
  if(node.textContent.length>28||!node.closest(categoryMenu+','+periodMenu+','+calendar)||!eligible(node))continue;
  const text=label(node);
  const tree=node.closest(categoryMenu);
  if(groups.has('分析类目')&&tree&&/^[\u4e00-\u9fff]{2,12}$/.test(text)&&
    (/^(?:分析|商品|行业)?(?:类目|品类)(?:筛选|选择)?$/.test(tree.getAttribute('aria-label'))||
      tree.closest('[class*="cascader" i]'))){
   add(node,'类目 · '+text,selected(node));
  }else if(groups.has('分析周期')&&periodName.test(text)&&node.closest(periodMenu)){
   add(node,'分析周期 · '+text,selected(node));
  }else if(groups.has('分析周期')&&node.closest(calendar)){
   const day=node.getAttribute('data-date')||node.title||node.getAttribute('aria-label');
   if(datePattern.test(day)&&navigationLabel(day)&&(text===day||/^\d\d?$/.test(text)&&Number(text)===Number(day.slice(-2))))add(node,day,selected(node));
  }
 }
 let day;
 if(captions.size===1&&/^(?:单日|按日|按天|日|天|昨日|昨天|近1[天日])$/.test(market.period)){
  const [start,end]=[...captions][0].split('|');
  if(start===end&&navigationLabel(start)&&(!dates.size||dates.size===1&&dates.has(start)))day=start;
 }
 // The popover and the underlying result grid are independent scroll
 // regions. Keep the scroller in Chrome, with the same live option check
 // as a click. Prefer the last (deepest) visible cascading column.
 let pane;
 for(const [node,{label:text}] of targets){
  const kind=text.startsWith('类目 · ')?'category':text.startsWith('分析周期 · ')?'period':null;
  if(!kind)continue;
  const menu=node.closest(kind==='category'?categoryMenu:periodMenu);
  for(let el=node.parentElement;el&&el!==document.body;el=el.parentElement){
   if(!menu?.contains(el)&&!el.matches('[class*="cascader" i],[class*="dropdown" i]'))break;
   if(el.clientHeight>0&&el.scrollHeight>el.clientHeight+1&&/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)){
    pane={kind,node:el};break;
   }
  }
 }
 return {market,targets,day,pane};
}
