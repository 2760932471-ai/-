import {navigationLabel,navigationUrl} from './report-navigation.js';
import {dmpButtonLink} from './dmp-navigation.js';

// Only these visible business filters can leave the DMP market board.
// Recheck the same vocabulary at the receiving end of the Chrome link.
const categoryPath=/^[\u4e00-\u9fff]{2,12}(?:\/[\u4e00-\u9fff]{2,12}){0,4}$/;
const periodName=/^(?:近[1-9]\d{0,2}[天日]|单日|按日|按天|日|天|昨日|昨天|本周|上周|本月|上月|自定义)$/;
export function marketFilters(value){
 const fields={};
 if(typeof value?.category==='string'&&categoryPath.test(value.category)&&
    navigationLabel('分析类目 · '+value.category.replace(/^家装主材\/(?=卫浴五金\/|五金卫浴\/)/,'')))fields.category=value.category;
 if(['店铺','宝贝','商品'].includes(value?.subject))fields.subject=value.subject;
 if(typeof value?.period==='string'&&periodName.test(value.period))fields.period=value.period;
 if(Object.keys(fields).length)return fields;
}

const datePattern=/^\d{4}-\d\d-\d\d$/;
const rangePattern=/^分析周期[:：](\d{4}-\d\d-\d\d)(?:[~～至—](\d{4}-\d\d-\d\d))?(?:对比周期[:：]\d{4}-\d\d-\d\d[~～至—]\d{4}-\d\d-\d\d)?$/;
const calendar='[aria-label="统计日期"],[aria-label="选择日期"],[aria-label="榜单日期"],[class*="calendar" i],[class*="date-picker" i],[class*="datepicker" i],.ant-picker-panel';
const categoryMenu='[role=listbox],[role=tree],[role=menu],[class*="cascader-menu" i]:not([class*="menu-item" i]),[class*="cascader-panel" i],.next-menu';
const categoryOption='[role=option],[role=treeitem],[role=menuitem],li,.next-menu-item,.ant-select-item-option,[class*="cascader-menu-item" i]';
const optionName=/^[\u4e00-\u9fff]{2,12}$/;
const categoryCaption=/^(?:分析|商品|行业|切换|请选择)?(?:类目|品类)(?:筛选|选择)?$/;
function categoryText(text){
 const path=text.replace(/\s+/g,'').replace(/[＞›>／/]+/g,'/');
 // Normalize only a complete kitchen breadcrumb. A dash in a product
 // name, a range or a menu option is not evidence of a parent category.
 return /^家装主材[\/→—-]厨房[\/→—-]水槽(?:套餐|单品)$/.test(path)?path.replace(/[→—-]/g,'/'):path;
}
const periodMenu='[role=listbox],[role=menu],.next-menu,.ant-select-dropdown,[class*="dropdown" i]';
const option='[role=option],[role=treeitem],[role=menuitem],li,button,[role=button],[mx-click],[mx-mouseover],[mx-mouseenter],[data-action],[onclick]';
const excluded='[data-username],[data-nickname],[data-account-id],[data-shop-id],a[href],[download],[form],[formaction],[type=reset],form,fieldset,[contenteditable],input,textarea,select,summary,[disabled],[aria-disabled=true],.disabled,[class$="-disabled"],[class*="-disabled "]';

// Some market boards render sibling columns of plain divs in a portal.
// Bind these to the labelled filter by its popup ID, or a nearby "请选择类目"
// heading and a column containing the current path. Never scan unlabelled
// clickable text across the dashboard as a list of category options.
function categoryColumns(popups,current,visible,label,sycm){
 const rows=new Map(),previous=new Map();
 const safePanel='aside,form,nav,table,[role=table],[role=grid],dialog,[role=dialog],[contenteditable]';
 const caption=/^(?:请选择类目|请选择品类|选择类目)[:：]?$/;
 const discover=(host,linked)=>{
  if(!host||host===document.body||host.closest(safePanel)||host.querySelector(safePanel)||
     host.childElementCount>9||!visible(host))return false;
  const columns=[];
  for(let column of host.children){
   if(!visible(column)||caption.test(label(column)))continue;
   // Libraries may place a scrolling ul one wrapper below each column.
   while(column.childElementCount===1&&column.firstElementChild.childElementCount>1)column=column.firstElementChild;
   const shown=[...column.children].filter(el=>visible(el)&&!caption.test(label(el))&&!el.querySelector('input'));
   const items=shown.filter(el=>el.matches('li,div,span,button,a,[role=option],[role=menuitem]')&&
     el.textContent.length<=32&&categoryPath.test(categoryText(label(el))));
   if(!items.length||items.length>150||items.length*2<shown.length)continue;
   columns.push({column,items});
  }
  if(columns.length<2||columns.length>5)return false;
  if(!linked&&!columns.some(({items})=>items.some(el=>current.has(label(el)))))return false;
  for(const [i,{column,items}] of columns.entries()){
   if(i)previous.set(column,columns[i-1].items);
   for(const item of items)rows.set(item,column);
  }
  return true;
 };
 for(const panel of popups)discover(panel,true);
 for(const heading of document.querySelectorAll('div,span,dt,b,strong,p,li')){
  if(heading.textContent.length>14||!heading.textContent.includes('选择')||!caption.test(label(heading))||!visible(heading))continue;
  let box=heading.parentElement;
  for(let i=0;i<4&&box&&box!==document.body;i++,box=box.parentElement){
   if(discover(box,false))break;
  }
 }
 // SYCM has a search box in place of the caption. Require both a
 // matching breadcrumb and sibling menu columns. Never read the input.
 if(sycm&&current.size)for(const search of document.querySelectorAll('input[placeholder*="关键字"],input[placeholder*="关键词"]')){
  if(!visible(search)||search.closest(safePanel))continue;
  let box=search.parentElement;
  for(let i=0;i<5&&box&&box!==document.body;i++,box=box.parentElement){
   if(discover(box,false))break;
  }
 }
 return {rows,previous};
}
// A radio is allowed only through its own bounded label in a named filter.
// Never read a value, type into a field, or follow a label to another input.
function filterChoice(node,visible,label,marked){
 const radio=node.matches('label')&&node.querySelector('input[type=radio]');
 if(radio){
  if(node.control!==radio||radio.disabled||radio.form||node.querySelectorAll('input').length!==1||
     node.querySelector('button,a,select,textarea,[contenteditable],[form],[data-url],[data-href]'))return;
 }else if(node.closest('label')||node.querySelector(excluded+',button,a'))return;
 if(node.closest(excluded+',[data-url],[data-href],[type=submit]')||getComputedStyle(node).pointerEvents==='none')return;
 const name=label(node);
 if(['aria-label','title'].some(attr=>node.hasAttribute(attr)&&node.getAttribute(attr).replace(/\s+/g,'')!==name))return;
 const owner=node.closest('a,button,[role=button],[role=link],[onclick],[mx-click],[data-action]');
 if(owner&&owner!==node&&label(owner)!==name)return;
 return !!(radio?.checked||marked(node)||node.matches('[aria-checked=true]')||
  [...node.children].some(child=>visible(child)&&label(child)===name&&marked(child)));
}
function priceBand(text){
 if(text==='不限')return text;
 const parts=text.replace(/[￥¥元]/g,'').match(/^(\d{1,4}(?:\.\d\d?)?)(?:([-~～–—至])(\d{1,4}(?:\.\d\d?)?)|(以上|以下))$/);
 if(!parts||parts[2]&&Number(parts[3])<=Number(parts[1]))return;
 return Number(parts[1])+(parts[4]||'-'+Number(parts[3]));
}

// The market board also uses Magix segmented controls. A highlighted pill
// can be the only indication of selection. Restrict that inference to a
// complete, labelled group with one contrasting raised option. Never use
// the colour of a lone link, a hover highlight or a page heading.
function dmpSegments(name,roots,visible,label,marked){
 const subject=name==='榜单主体';
 const allowed=subject?/^(?:店铺|宝贝|商品)$/:/^(?:销量明星|搜索热门|营销明星|热销新品)榜?$/;
 const found=new Map();
 for(const root of roots){
  if(!visible(root)||root.closest('nav,aside,[role=menu],table,[role=grid],form,fieldset,footer'))continue;
  for(const el of [root,...root.querySelectorAll('li,a,button,span,div,b,em,label,strong,i,small,p,mx-radio,mx-tab,[role=tab],[role=radio]')]){
   if(el.textContent.length>35||!visible(el)||!allowed.test(label(el)))continue;
   const text=label(el);
   // A board can mix text segments with a native, labelled radio.
   // Handling only text segments used to hide the checked option before
   // the generic filter reader could inspect it. Never follow label[for]
   // to an outside input, or infer checked from the surrounding colour.
   if(el.matches('label')&&el.querySelector('input[type=radio]')){
    if(filterChoice(el,visible,label,marked)!==undefined&&!el.closest('button,a,[role=button],[role=link]'))
     found.set(el,{node:el,click:el,text,active:el.control.checked});
    continue;
   }
   let node=el;
   while(node!==root&&node.parentElement&&label(node.parentElement)===text)node=node.parentElement;
   if(found.has(node))continue;
   const link=node.closest('a[href]')||node.querySelector('a[href]');
   const invalid=excluded.replace('a[href],','')+',[data-url],[data-href],[type=submit],[command],[popovertarget],[ping],label[for],label:has(input,button,select,textarea,a)';
   if(node.closest(invalid)||node.querySelector(invalid)||
      node.querySelectorAll('button,a,[role=button]').length>1||
      link&&(!dmpButtonLink(link)||link.target||label(link)!==text)||
      ['title','aria-label'].some(key=>node.hasAttribute(key)&&node.getAttribute(key).trim()!==text))continue;
   const owner=node.parentElement?.closest('a,button,[role=button],[onclick],[data-action],[mx-click]');
   if(owner&&label(owner)!==text){
    // A Magix segment can delegate a single click handler to the track.
    // The entire track must consist only of these exact sibling options.
    // Match the whole event name and its group. Arguments and compound
    // expressions are not evidence of an ordinary filter switch.
    const handler=owner.getAttribute('mx-click')?.trim().replace(/\(\s*\)$/,'');
    if(owner!==root||node.parentElement!==root||!root.matches('div[mx-click],span[mx-click],ul[mx-click]')||
       !['switch','change','select',...(subject?['switchSubject','changeSubject','selectSubject']:
        ['switchBoard','changeBoard','selectBoard','switchTab','changeTab','selectTab'])].includes(handler)||
       root.closest(invalid+',button,a,[onclick],[data-action],[role=button],[role=link]')||
       ['title','aria-label'].some(key=>root.getAttribute(key)?.trim()&&root.getAttribute(key).trim()!==name)||
       root.querySelector(invalid+',button,a,[role=button],[role=link],[onclick],[data-action],[mx-click]'))continue;
    const labels=[...root.children].filter(visible).map(label);
    if(labels.length<2||labels.length>4||labels.some(t=>!allowed.test(t))||
       new Set(labels).size!==labels.length||labels.join('')!==label(root))continue;
   }
   // Restore the old reader's complete-caption check on custom elements.
   // Neither a selected icon nor a conflicting accessible state proves a
   // board. Checking a custom tag never makes it a new click target.
   const parts=[node,...node.querySelectorAll('*')].filter(n=>n instanceof HTMLElement&&visible(n)&&label(n)===text);
   const denied=parts.some(n=>n.matches('[aria-selected=false],[aria-checked=false],[aria-pressed=false],[data-selected=false],[data-active=false]'));
   const active=!denied&&parts.some(n=>marked(n)||n.matches('[aria-checked=true],[aria-current=true],[data-state=active],[data-state=checked],[data-selected=true]')||
    /(?:[Ii]tem|[Oo]ption|[Tt]ab|[Pp]ill)(?:Active|Selected|Checked)(?:\b|_)/.test(n.className));
   // Magix may paint the white pill on the wrapper and set the blue
   // foreground on the text child. Require both on this exact segment.
   const ink=parts.some(n=>{
    const rgb=getComputedStyle(n).color.match(/^rgba?\((\d+), (\d+), (\d+)(?:, 0\.9\d*)?\)$/);
    return rgb&&+rgb[3]>+rgb[1]+45&&+rgb[3]>+rgb[2]+25;
   });
   const whitePill=style=>/^rgba?\(255, 255, 255(?:, 0\.9\d*)?\)$/.test(style.backgroundColor)&&
    (parseFloat(style.borderRadius)>=6||style.boxShadow!=='none');
   // A sliding background can be a separate decorative sibling. Match
   // only a stationary-looking pill aligned to this exact blue segment.
   // Never use the colour alone or click the decoration.
   const alignedPill=()=>{
    const bounds=node.getBoundingClientRect();
    if(bounds.width<20||bounds.height<10)return false;
    return [...node.parentElement.children,...node.children].some(el=>{
     if(el===node||el.textContent.trim()||!el.matches('i,span,div,b')||
        el.matches('a,button,[role=button],[onclick],[mx-click],[tabindex]')||el.children.length)return false;
     const style=getComputedStyle(el);
     if(style.position!=='absolute'||style.visibility!=='visible'||style.opacity!=='1'||
        !whitePill(style)||el.getAnimations().some(a=>a.playState==='running'))return false;
     const rect=el.getBoundingClientRect();
     return Math.abs(rect.left+rect.right-bounds.left-bounds.right)<=6&&
      Math.abs(rect.top+rect.bottom-bounds.top-bounds.bottom)<=6&&
      rect.width>=bounds.width*.75&&rect.width<=bounds.width*1.25&&
      rect.height>=bounds.height*.7&&rect.height<=bounds.height*1.3;
    });
   };
   // Selected segments can be pointer-disabled and rendered with a
   // decorative inset pseudo-element on the blue caption itself.
   const insetPill=el=>{
    if(getComputedStyle(el).position!=='relative'||el.getAnimations().some(a=>a.playState==='running'))return false;
    const {width,height}=el.getBoundingClientRect();
    return ['::before','::after'].some(pseudo=>{
     const s=getComputedStyle(el,pseudo);
     return s.content==='""'&&s.display!=='none'&&s.visibility==='visible'&&s.position==='absolute'&&
      s.opacity==='1'&&s.transform==='none'&&whitePill(s)&&width>=20&&height>=10&&
      parseFloat(s.width)>=width*.75&&parseFloat(s.height)>=height*.7&&
      [s.left,s.right,s.top,s.bottom].every(v=>parseFloat(v)>=0&&parseFloat(v)<=6);
    });
   };
   const raised=!denied&&ink&&!parts.some(n=>n.matches(':hover'))&&
    (parts.some(n=>whitePill(getComputedStyle(n))||insetPill(n))||alignedPill());
   // Frameworks may require event.target to be the actual segmented
   // control. For a plain text shell, retain the live inner text target.
   const live=parts.filter(n=>(n===node||n.matches('span,div,b,em,a,button,strong,i,small,p,label'))&&getComputedStyle(n).pointerEvents!=='none');
   const click=live.find(n=>n.matches('button,[role=button],[role=tab],[role=radio],[mx-click],[onclick]'))||live.at(-1);
   found.set(node,{node,click,text,active,raised,link});
  }
 }
 const options=[...found.values()];
 if(options.length<2||new Set(options.map(o=>o.text)).size!==options.length||
    subject&&(!options.some(o=>o.text==='店铺')||options.length!==2))return [];
 const explicit=options.filter(o=>o.active),pill=options.filter(o=>o.raised);
 const chosen=explicit.length===1?explicit[0]:!explicit.length&&pill.length===1?pill[0]:null;
 // Non-interactive items are useful as evidence only when selected.
 return options.filter(o=>o===chosen||o.click&&getComputedStyle(o.node).pointerEvents!=='none')
  .map(o=>({node:o.node,click:o.click,label:subject?'榜单主体 · '+o.text:o.text,
  selected:o===chosen,cardText:o.text,segment:true,href:o.link?.href}));
}

// A separate, optional grant permits one bounded price filter. No field
// text is ever returned. A bare "确认" elsewhere is not a filter control.
function customPriceChoice(roots,range,visible,label,marked){
 if(typeof range!=='string'||priceBand(range)!==range||!navigationLabel('价格带 · '+range))return;
 const labels=new Set();
 for(const root of roots)for(const el of [root,...root.querySelectorAll('label,[role=radio]')]){
  if(el.matches('label,[role=radio]')&&visible(el)&&/^自定义价(?:格|格带|带)$/.test(label(el))&&
     filterChoice(el,visible,label,marked)!==undefined)labels.add(el);
 }
 if(labels.size!==1)return;
 const [choice]=labels;
 if(!filterChoice(choice,visible,label,marked))return {node:choice,label:'价格带 · 自定义',cardText:label(choice)};
 const limits=range.split('-');
 for(let box=choice.parentElement;box&&box!==document.body;box=box.parentElement){
  if(box.closest(excluded+',form,dialog')||label(box).length>220||box.querySelector(
    'a,[role=link],[contenteditable],textarea,select,[form],[formaction],[type=submit],[type=password],[data-url],[data-href],iframe'))return;
  const fields=[...box.querySelectorAll('input:not([type=radio])')];
  if(!fields.length)continue;
  if(fields.length!==2)return;
  const actions=[...box.querySelectorAll('button,[role=button]')].filter(visible);
  if(actions.length!==1)return;
  const [node]=actions;
  if(node.form||node.closest(excluded+',label')||!/^确定$|^应用$|^筛选$/.test(label(node))||
     node.matches('[onclick],[data-action],[title],[aria-label]')||node.children.length>1)return;
  const safe=fields.every((el,i)=>{
   const hint=(el.placeholder||el.getAttribute('aria-label')||'').trim();
   const hintOk=(i?/^(?:最高价|最大值|上限|结束价格|最高价格)$/:/^(?:最低价|最小值|下限|起始价格|最低价格)$/).test(hint);
   return visible(el)&&!el.form&&!el.disabled&&!el.readOnly&&!el.matches('[list],[oninput],[onchange]')&&
    !el.parentElement.closest('label,form,fieldset,[hidden],[data-url],[contenteditable]')&&
    (el.type==='number'&&(!hint||hintOk)||el.type==='text'&&hintOk)&&
    (el.value===''||/^\d{1,4}(?:\.\d\d?)?$/.test(el.value));
  });
  if(!safe)return;
  if(fields.every((el,i)=>el.value!==''&&Number(el.value)===Number(limits[i]))&&
     globalThis.muyajuScreen?.appliedPrice===range)return {node:choice,label:'价格带 · '+range,selected:true,confirmed:range};
  return {node,label:'价格带 · 应用指定范围',fields,limits,cardText:label(choice)+'|'+label(node)+'|'+range};
 }
}

// A date beside "近7天" is an end date, not a statistical day. A
// same-day reporting caption may establish a date on a single-day view.
// Never use the text of an editable field, a comparison period or a bare
// day-of-month as evidence of the data period.
export function dmpMarketControls(visible,label,marked,sycm=false,ranking=false){
 const targets=new Map(),fields={},conflicts=new Set(),captions=new Set(),dates=new Set();
 const groupNames=new Set(sycm?['切换类目','商品类目','分析类目','类目','榜单类型','价格带']:['分析类目','分析周期','榜单主体','榜单类型']);
 const canonical=name=>sycm&&/类目$/.test(name)?'分析类目':name;
 const categoryPopups=new Set();
 // Some dashboards display a clipped final level but keep its full
 // breadcrumb in the control's title. Require an exact visible prefix.
 const filterPath=(node,text)=>{
  const raw=categoryText(text.replace(/^(?:分析类目|切换类目)[:：]?/,''));
  if(!sycm&&/(?:…|\.{3})$/.test(raw)){
   const prefix=raw.replace(/(?:…|\.{3})+$/,'');
   const full=categoryText((node.getAttribute('title')||'').replace(/\s/g,''));
   return prefix&&full.startsWith(prefix)&&marketFilters({category:full})?full:'';
  }
  return raw.replace(/^.*(?:…|\.{3})\/?/,'');
 };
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
 // A static DMP wrapper can have exactly the same text as its nested
 // combobox. Bind hover, press and click to the real visible control.
 // Never substitute a neighbour, a generic icon, or a partial label.
 const pickerControl='button,[role=button],[role=combobox],[aria-haspopup=listbox],[aria-haspopup=tree],[aria-haspopup=menu]';
 const pickerText=node=>label(node).replace(/^(?:分析类目|切换类目)[:：]?/,'');
 const safePicker=node=>eligible(node)&&!node.closest('a,[role=link],[data-url],[data-href],[form],[type=submit],label[for]')&&
  !node.querySelector('a,[role=link],[data-url],[data-href],label[for]');
 const addPicker=node=>{
  if(!sycm&&!node.matches(pickerControl)&&pickerText(node)){
   const triggers=[...node.querySelectorAll(pickerControl)].filter(child=>
    pickerText(child)===pickerText(node)&&safePicker(child));
   if(triggers.length===1)node=triggers[0];
   else if(!triggers.length&&safePicker(node)&&!node.matches('[onclick],[mx-click],[data-action]')){
    // A plain wrapper may inherit the pointer from a clickable row.
    // The entire breadcrumb must belong to a single visible child.
    const path=pickerText(node);
    const children=[...node.children].filter(child=>child.matches('span,div,b,strong,em')&&
     label(child)===path&&safePicker(child));
    if(children.length===1){
     // Bind a pointer-styled caption and its path as one control.
     // Otherwise the generic reader sees two unrelated 分析类目 actions.
     if([...node.children].some(child=>/^分析类目[:：]?$/.test(label(child)))){
      targets.set(node,{label:'分析类目',selected:false,click:children[0]});
      return;
     }
     node=children[0];
    }
   }
  }
  if(safePicker(node))add(node,'分析类目');
 };
 // DMP mounts its mouse handlers and selection mark on either the menu
 // row or a nested caption. Follow only a single complete visible label.
 // A sibling icon, a partial string or a nested action is not a caption.
 const captionsByRow=new Map();
 const dmpParts=node=>{
  if(captionsByRow.has(node))return captionsByRow.get(node);
  const path=[node],text=label(node);
  let row=node;
  while(path.length<6&&!row.matches('button,[mx-click],[onclick],[data-action]')){
   const matches=[...row.children].filter(child=>child.matches('span,div,strong,b,em')&&
    visible(child)&&label(child)===text&&getComputedStyle(child).pointerEvents!=='none');
   if(matches.length!==1)break;
   row=matches[0];path.push(row);
  }
  captionsByRow.set(node,path);
  return path;
 };
 const selected=node=>marked(node)||node.matches('[aria-checked=true],[aria-current=date]');
 const activeRow=node=>sycm?selected(node)||node.matches('[aria-expanded=true]'):
  dmpParts(node).some(el=>selected(el)||el.matches('[aria-expanded=true]'));
 const groups=new Map();
 const group=(name,root)=>{
  name=canonical(name);
  if(!groups.has(name))groups.set(name,new Set());
  groups.get(name).add(root);
 };
 for(const node of document.querySelectorAll('div,span,p,em,b,dt,strong,label,button,[aria-label]')){
  const aria=node.getAttribute('aria-label');
  if(!groupNames.has(aria)&&(node.textContent.length>200||!/(类目|分析周期|榜单主体|榜单类型|价格带)/.test(node.textContent)))continue;
  if(!visible(node)||node.closest('nav,aside,footer,form,[role=menu],table,[role=grid],[role=table]')||
     sycm&&node.matches(categoryMenu))continue;
  if(groupNames.has(aria))group(aria,node);
  // Some dashboard templates render the caption as a direct text node.
  const prefix=node.firstChild;
  if(prefix?.nodeType===Node.TEXT_NODE&&node.firstElementChild){
   const key=prefix.textContent.trim().replace(/[:：]$/,'');
   if(groupNames.has(key))for(const child of node.children)group(key,child);
  }
  const text=label(node),caption=text.match(rangePattern);
  const captionOnly=/^(?:切换|分析)类目[:：]?$/.test(text)&&node.nextElementSibling&&
   !!marketFilters({category:filterPath(node.nextElementSibling,label(node.nextElementSibling))});
  // SYCM sometimes puts the actual button on the left and renders the
  // selected category as plain text on the right. Retain the text as
  // evidence of selection but activate only the adjacent switch control.
  if(sycm&&captionOnly&&/^切换类目[:：]?$/.test(text)&&safePicker(node)&&
     (node.matches(pickerControl+', [mx-click],[onclick]')||getComputedStyle(node).cursor==='pointer')&&
     visible(node.nextElementSibling)&&!node.nextElementSibling.matches(pickerControl+','+option+','+excluded)&&
     !node.nextElementSibling.querySelector(pickerControl+','+option+','+excluded)){
   // An enclosing inline group can inherit pointer styling. Clicking it
   // cannot reach handlers on the switch caption, whereas clicking the
   // caption still bubbles through the group.
   for(const [outer,control] of targets)if(control.label==='分析类目'&&outer.contains(node)&&
      !outer.matches(pickerControl)&&outer.contains(node.nextElementSibling))targets.delete(outer);
   addPicker(node);
  }
  if(!captionOnly&&(sycm&&text.startsWith('切换类目')||text.startsWith('分析类目'))&&
     (node.matches(option+',[role=combobox],[aria-haspopup]')||getComputedStyle(node).cursor==='pointer')&&eligible(node)){
   const path=filterPath(node,text);
   if(!path||marketFilters({category:path})){
    if(path)set('category',path);
    addPicker(node);
    group('分析类目',node);
   }
  }
  if(caption){
   captions.add(caption[1]+'|'+(caption[2]||caption[1]));
   continue;
  }
  const name=text.replace(/[:：]$/,'');
  if(!groupNames.has(name))continue;
  let peer=node;
  while(peer.parentElement&&peer.parentElement!==document.body&&label(peer.parentElement)===text)peer=peer.parentElement;
  if(sycm&&name==='切换类目'&&!captionOnly&&!peer.nextElementSibling&&getComputedStyle(peer).cursor==='pointer'&&eligible(peer))add(peer,'分析类目');
  // Stop before a neighbouring filter. The subject and period can
  // consist of two inline controls, or a single shared wrapper.
  let sibling=peer.nextElementSibling;
  const size={'分析类目':1,'分析周期':2,'榜单主体':2,'榜单类型':sycm?8:4,'价格带':16}[canonical(name)];
  for(let i=0;i<size&&sibling;i++,sibling=sibling.nextElementSibling){
   if(/^(?:分析类目|分析周期|榜单主体|榜单类型|价格带|人群|属性|店铺类型)/.test(label(sibling)))break;
   group(name,sibling);
  }
 }
 for(const [name,roots] of groups){
  if(!sycm&&(name==='榜单主体'||name==='榜单类型')){
   const segments=dmpSegments(name,roots,visible,label,marked);
   if(segments.length){
    for(const {node,...item} of segments){
     if(!navigationLabel(item.label))continue;
     targets.set(node,item);
     if(item.selected)set(name==='榜单主体'?'subject':'board',item.cardText);
    }
    continue;
   }
  }
  for(const root of roots){
   if(!visible(root)||root.closest(excluded))continue;
   if(name==='分析类目'&&!root.closest(categoryMenu)){
    // Next and Ant can mount the dropdown elsewhere in the document.
    // Restrict these generic menus to the specific filter that owns them.
    for(const trigger of [root,...root.querySelectorAll('[aria-controls],[aria-owns]')]){
     for(const attr of ['aria-controls','aria-owns']){
      const key=trigger.getAttribute(attr);
      const panel=key&&document.getElementById(key);
      if(panel&&visible(panel)&&!panel.contains(root))categoryPopups.add(panel);
     }
    }
   }
   const choices=[root,...root.querySelectorAll(option+',label,span,div,[role=radio],[role=tab],[aria-haspopup],[role=combobox]')];
   for(const node of choices){
    if(node.textContent.length>80||!visible(node)||node.closest(categoryMenu+',table,[role=grid]'))continue;
    const text=label(node);
    if(!text||groupNames.has(text))continue;
    if(node.parentElement&&root!==node&&targets.has(node.parentElement)&&label(node.parentElement)===text)continue;
    if(name==='榜单类型'||name==='榜单主体'||name==='价格带'){
     const active=filterChoice(node,visible,label,marked);
     if(active===undefined)continue;
     let title;
     if(name==='榜单主体'&&/^(店铺|宝贝|商品)$/.test(text)){
      if(active)set('subject',text);
      title='榜单主体 · '+text;
     }else if(name==='价格带'){
      const band=priceBand(text);
      if(!band)continue;
      title='价格带 · '+band;
      if(active)set('price',band);
     }else if(name==='榜单类型'&&(sycm?/^交易(?:总量|增速)$/:/^(销量明星|搜索热门|营销明星|热销新品)榜?$/).test(text)){
      title=text;
      if(active)set('board',text);
     }
     if(title&&navigationLabel(title))targets.set(node,{label:title,selected:active,cardText:text});
     continue;
    }
    if(node.matches('a,button,[role=button],[role=link],[onclick],[mx-click],[data-action]')&&!eligible(node))continue;
    if(name==='分析类目'){
     const path=filterPath(node,text);
     if(!sycm&&!path&&/(?:…|\.{3})$/.test(text)){
      if(![...targets.values()].some(t=>t.label==='分析类目'))addPicker(node);
      continue;
     }
     if(!marketFilters({category:path})||/^(?:选择类目|全部类目|请选择|切换类目)/.test(path))continue;
     if(node!==root&&!node.matches(option+',[role=combobox],[aria-haspopup]')&&label(root)!==text)continue;
     set('category',path);
     if(![...targets.values()].some(t=>t.label==='分析类目'))addPicker(node);
    }else if(name==='分析周期'){
     if(periodName.test(text)){
      set('period',text);
      add(node,'分析周期');
     }else if(datePattern.test(text)&&navigationLabel(text)){
      dates.add(text);
      add(node,'选择日期');
     }
    }
   }
  }
 }
 if(sycm&&ranking&&groups.has('价格带')&&fields.board&&!conflicts.has('board')){
  const custom=customPriceChoice(groups.get('价格带'),ranking,visible,label,marked);
  if(custom){
   if(custom.confirmed)set('price',custom.confirmed);
   targets.set(custom.node,custom);
  }
 }
 for(const key of conflicts)delete fields[key];
 const market=sycm?undefined:marketFilters(fields);
 if(!sycm&&(!market&&![...targets.values()].some(t=>t.label==='分析类目')||
  !groups.has('分析类目')&&!groups.has('榜单主体')))return {targets:new Map()};
 if(sycm&&!groups.size)return {targets:new Map()};
 // A generic "全部" is only a whole category when its own expanded
 // parent is identifiable. Never use a sibling department's "全部".
 const rowName=parent=>{
  if(!parent||!visible(parent)||parent.closest(excluded))return;
  const text=label(parent);
  if(categoryPath.test(categoryText(text))&&!parent.querySelector('[role=group],[role=tree],ul,ol'))return text;
  const titles=[...parent.children].filter(el=>visible(el)&&el.matches('span,div,button')&&
    !el.querySelector(categoryOption)&&optionName.test(label(el)));
  if(titles.length===1)return label(titles[0]);
 };
 const breadcrumbs=new Set(fields.category?.split('/'));
 // SYCM abbreviates the middle levels. Keep the displayed root solely
 // for binding the menu after hovering away from the previous leaf.
 if(sycm)for(const [node,target] of targets){
  const root=target.label==='分析类目'&&label(node).match(/^(?:(?:分析|切换)类目[:：]?)?([\u4e00-\u9fff]{2,12})(?:…|\.{3})/);
  if(root)breadcrumbs.add(root[1]);
 }
 const menuColumns=groups.has('分析类目')?categoryColumns(categoryPopups,breadcrumbs,visible,label,sycm):{rows:new Map(),previous:new Map()};
 const activeName=rows=>{
  // The old kitchen selection can remain highlighted while a different
  // branch explicitly owns the expanded column.
  const active=rows.filter(activeRow);
  if(active.length===1)return rowName(active[0]);
  if(!sycm&&active.length>1){
   const expanded=active.filter(node=>dmpParts(node).some(el=>el.matches('[aria-expanded=true]')));
   if(expanded.length===1)return rowName(expanded[0]);
  }
 };
 const ownerName=(node,tree)=>{
  const ancestor=node.parentElement.closest('[role=treeitem],li[aria-expanded=true]');
  if(ancestor&&ancestor.matches('[aria-expanded=true]'))return rowName(ancestor);
  const neighbours=menuColumns.previous.get(tree);
  if(neighbours)return activeName(neighbours);
  const previous=tree?.previousElementSibling;
  if(!previous?.matches(categoryMenu)||!tree.closest('[class*="cascader" i]'))return;
  return activeName([...previous.querySelectorAll(categoryOption)].filter(visible));
 };
 const categoryMenus=new Map();
 const candidates=new Set(menuColumns.rows.keys());
 for(const node of document.querySelectorAll(option+','+categoryOption+',[role=treeitem] > span,[role=treeitem] > div,[data-date],[role=gridcell][title],td[title]'))candidates.add(node);
 for(const node of candidates){
  if(node.textContent.length>28)continue;
  let column=menuColumns.rows.get(node);
  if(!sycm&&!column&&(menuColumns.rows.size||categoryMenus.size)){
   // A Magix caption inside an option can itself match the option
   // selector. Keep the original column and never expose it twice.
   let row=node.parentElement;
   for(let i=0;i<6&&row&&!categoryMenus.has(row)&&!menuColumns.rows.has(row);i++)row=row.parentElement;
   if(categoryMenus.has(row))continue;
   if(menuColumns.rows.has(row)&&label(row)===label(node))column=menuColumns.rows.get(row);
  }
  const linked=column||[...categoryPopups].find(panel=>panel.contains(node));
  // Some SYCM leaves are report links. Only accept the same authorized
  // report route with a validated category parameter; no external targets.
  const anchor=sycm&&linked&&node.matches('a[href]')&&node;
  const href=anchor&&navigationUrl(location.href,anchor.href);
  const categoryLink=href&&href===navigationUrl(location.href,location.href)&&
   location.origin==='https://sycm.taobao.com'&&location.pathname.startsWith('/mc/')&&
   /[?&](?:cateId|catId|categoryId)=[1-9]\d*(?:&|$)/.test(anchor.search)&&
   visible(anchor)&&!anchor.closest(excluded.replace('a[href],','')+',[target],[onclick],[data-action],[mx-click]')&&
   !anchor.querySelector(excluded+',button')&&getComputedStyle(anchor).pointerEvents!=='none';
  if((!linked&&!node.closest(categoryMenu+','+periodMenu+','+calendar))||!categoryLink&&!eligible(node))continue;
  const text=label(node);
  const tree=column||node.closest(categoryMenu)||linked;
  const path=categoryText(text);
  if(groups.has('分析类目')&&tree&&categoryPath.test(path)&&
     (linked||categoryCaption.test(tree.getAttribute('aria-label'))||tree.closest('[class*="cascader" i]'))){
   if(node.querySelector('[role=group],[role=tree],ul,ol')||node.closest('[data-url],[data-href],[type=submit],[popovertarget],[command]'))continue;
   if(node.matches('[role=treeitem] > span,[role=treeitem] > div')&&!node.matches(option)&&
      (rowName(node.parentElement)!==text||targets.has(node.parentElement)))continue;
   // Distinguish the real right-hand column from currently applied
   // kitchen options when hovering a different parent. This also keeps
   // slash-separated compound names intact for category traversal.
   const owner=ownerName(node,tree);
   const scoped=owner&&(/^(全部|不限|全部类目)$/.test(text)||
    !sycm&&/^(?:(?:卫浴五金|五金卫浴)(?:配件)?|卫浴用品\/配件)$/.test(owner)&&!path.startsWith(owner+'/'));
   const name=scoped?owner+'/'+path:path;
   if(!categoryPath.test(name))continue;
   const expanded=node.matches('[aria-expanded=true]')||node.parentElement.matches('[role=treeitem][aria-expanded=true]');
   if(categoryLink&&navigationLabel('类目 · '+name)){
    targets.set(node,{label:'类目 · '+name,selected:selected(node)||expanded,link:anchor,href:anchor.href});
   }else if(!sycm){
    const blocked='[data-url],[data-href],[type=submit],[popovertarget],[command],a,[role=link],label[for]';
    if(node.closest(blocked)||node.querySelector(blocked)||!navigationLabel('类目 · '+name))continue;
    const parts=dmpParts(node);
    if(parts.some(part=>['title','aria-label'].some(attr=>{
     const full=categoryText(part.getAttribute(attr)||'');
     return full&&full!==path&&!(full.endsWith('/'+path)&&marketFilters({category:full}));
    })))continue;
    targets.set(node,{label:'类目 · '+name,selected:activeRow(node)||expanded,
     click:parts.at(-1),dmpOption:true,cardText:text});
   }else add(node,'类目 · '+name,selected(node)||expanded);
   categoryMenus.set(node,tree);
  }else if(groups.has('分析周期')&&periodName.test(text)&&node.closest(periodMenu)){
   add(node,'分析周期 · '+text,selected(node));
  }else if(groups.has('分析周期')&&node.closest(calendar)){
   const day=node.getAttribute('data-date')||node.title||node.getAttribute('aria-label');
   if(datePattern.test(day)&&navigationLabel(day)&&(text===day||/^\d\d?$/.test(text)&&Number(text)===Number(day.slice(-2))))add(node,day,selected(node));
  }
 }
 let day;
 if(market&&captions.size===1&&/^(?:单日|按日|按天|日|天|昨日|昨天|近1[天日])$/.test(market.period)){
  const [start,end]=[...captions][0].split('|');
  if(start===end&&navigationLabel(start)&&(!dates.size||dates.size===1&&dates.has(start)))day=start;
 }
 // The popover and the underlying result grid are independent scroll
 // regions. Keep the scroller in Chrome, with the same live option check
 // as a click. Inspect each column from the top. A cascader can be
 // positioned at the previously selected kitchen branch when it opens.
 const panes=new Map();
 for(const [node,{label:text}] of targets){
  const kind=text.startsWith('类目 · ')?'category':text.startsWith('分析周期 · ')?'period':null;
  if(!kind)continue;
  const menu=kind==='category'?categoryMenus.get(node):node.closest(periodMenu);
  for(let el=node.parentElement;el&&el!==document.body;el=el.parentElement){
   if(!menu?.contains(el)&&!el.matches('[class*="cascader" i],[class*="dropdown" i]'))break;
   if(el.clientHeight>0&&el.scrollHeight>el.clientHeight+1&&/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)){
    panes.set(el,kind);break;
   }
  }
 }
 const result={market,targets,day,rank:sycm?fields:undefined};
 if(!panes.size)return result;
 const previous=globalThis.muyajuScreen;
 const prior=previous?.href===location.href?previous.scan?.filterPane?.anchoredMenus:null;
 const columns=[...panes.keys()];
 // These references are local to one open menu, never sent to the
 // workbench. Re-rendered columns must establish their own starting point.
 const anchoredMenus=new Set(columns.filter(el=>el.scrollTop<=0||prior?.has(el)));
 const node=columns.find(el=>!anchoredMenus.has(el))||
  columns.find(el=>el.scrollHeight>el.scrollTop+el.clientHeight+1)||columns.at(-1);
 return {...result,pane:{kind:panes.get(node),node,anchoredMenus,seekStart:!anchoredMenus.has(node)}};
}
