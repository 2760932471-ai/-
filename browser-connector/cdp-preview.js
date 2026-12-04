import {prepareCdpControls} from './cdp-preview-rules.js';

// Chrome serializes this function into the exact document authorized in the popup.
export async function previewInDocument(entryUrl,mapping,controls){
 const compact=value=>value.replace(/\s+/gu,' ').trim();
 const read=el=>compact(el.innerText||'');
 const visible=el=>el.checkVisibility?el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):!!el.getClientRects().length;
 const one=selector=>{
  const elements=document.querySelectorAll(selector);
  if(elements.length!==1||!visible(elements[0]))throw Error('CDP 页面控件缺失、不可见或匹配多处，请核对页面映射。');
  return elements[0];
 };
 const valueControl=rule=>{
  const el=one(rule.input);
  if(el.disabled||el.readOnly||!(el instanceof HTMLSelectElement||el instanceof HTMLInputElement&&['text','number','search'].includes(el.type)))throw Error('条件未对应到可编辑的筛选控件。');
  return el;
 };
 const previewButton=(allowDisabled=false)=>{
  const el=one(mapping.previewButton);
  if(!(el instanceof HTMLButtonElement)||el.type!=='button'||(!allowDisabled&&(el.disabled||el.getAttribute('aria-disabled')==='true'))||
   !/^(?:预览|预览人群|人群预览|预估人数|预览人数|计算人数|查询人数|更新预览|preview|preview audience|audience preview)$/iu.test(read(el)))throw Error('此页面无法确认独立的预览按钮；需要保存或发布的页面请交给运营处理。');
  return el;
 };
 const version=()=>{
  const els=document.querySelectorAll(mapping.resultVersion);
  if(els.length>1)throw Error('页面上的预览完成标识不唯一。');
  return els[0]&&visible(els[0])?read(els[0]):'';
 };
 try{
  if(top!==self||location.href!==entryUrl)throw Error('授权的 CDP 地址已变化，请重新绑定页面。');
  previewButton(true);
  if(controls.length>1&&!mapping.logic)throw Error('缺少页面实际生效的 AND 逻辑映射。');
  const inputs=controls.map(valueControl);
  if(new Set(inputs).size!==controls.length)throw Error('多条规则对应同一个页面控件，请核对配置。');
  for(const rule of controls){
   const el=valueControl(rule);
   // Use the native setter so controlled fields also receive the user-level change.
   const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;
   Object.getOwnPropertyDescriptor(proto,'value').set.call(el,rule.control);
   el.dispatchEvent(new Event('input',{bubbles:true}));
   el.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(controls.some(rule=>valueControl(rule).value!==rule.control))throw Error('页面未采用全部圈选条件。');
  const previous=version(),button=previewButton();
  button.click();
  const deadline=Date.now()+90000;
  while(Date.now()<deadline){
   if(location.href!==entryUrl)throw Error('预览页面发生跳转，请核对登录状态和页面地址。');
   const current=version();
   if(current&&current!==previous){
    const rows=[...document.querySelectorAll(mapping.appliedRows)];
    if(rows.some(el=>!visible(el)))throw Error('部分已生效条件不可见，无法核对。');
    const appliedRows=rows.map(read);
    const matches=appliedRows.map(row=>controls.find(control=>control.text===row));
    if(matches.length!==controls.length||matches.some(rule=>!rule)||new Set(matches).size!==controls.length)throw Error('CDP 实际生效的条件与委托不一致，请核对后重新预览。');
    if(controls.length>1&&(!mapping.logic||!/^(?:and|且|和|并且|全部满足|同时满足)$/iu.test(read(one(mapping.logic)))))throw Error('无法确认页面上所有条件同时生效。');
    const countText=read(one(mapping.count));
    if(!/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/u.test(countText))throw Error('CDP 预览没有返回可核对的人数。');
    const count=Number(countText.replaceAll(',',''));
    if(!Number.isSafeInteger(count))throw Error('CDP 预览人数超出可核对范围。');
    let dataUpdatedAt=null;
    if(mapping.dataUpdatedAt){
     const timestamps=document.querySelectorAll(mapping.dataUpdatedAt);
     if(timestamps.length>1)throw Error('数据更新时间匹配多处，请核对页面映射。');
     if(timestamps[0]&&visible(timestamps[0]))dataUpdatedAt=read(timestamps[0])||null;
    }
    return {conditions:matches.map(rule=>rule.condition),appliedRows,count,dataUpdatedAt,observedAt:new Date().toISOString()};
   }
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('CDP 未返回本次预览的完成标识，请检查页面后再试。');
 }catch(error){return {error:error.message};}
}

const busy=new Set();
export async function runCdpPreview(pair,cmd,sender){
 if(!pair?.target||cmd.entryUrl!==pair.entryUrl||sender.tab?.windowId!==pair.windowId)throw Error('请在同一窗口绑定当前工作空间和已登录的 CDP 页面。');
 const target=pair.target;
 if(busy.has(target.id))throw Error('此 CDP 页面正在执行另一项预览，请稍后再试。');
 const controls=prepareCdpControls(cmd.mapping,cmd.conditions);
 busy.add(target.id);
 try{
  const tab=await chrome.tabs.get(target.id);
  if(tab.windowId!==pair.windowId||tab.url!==pair.entryUrl)throw Error('已绑定的 CDP 页面发生变化，请重新授权。');
  const [reply]=await chrome.scripting.executeScript({target:{tabId:target.id,documentIds:[target.doc]},func:previewInDocument,args:[pair.entryUrl,cmd.mapping,controls]});
  if(!reply?.result||reply.result.error)throw Error(reply?.result?.error||'CDP 未返回可验证的预览结果，请重新授权页面。');
  const {cdpPair:active}=await chrome.storage.session.get('cdpPair');
  if(active?.target?.doc!==target.doc||active.target.id!==target.id||active.workspace!==pair.workspace||active.doc!==pair.doc||active.entryUrl!==pair.entryUrl)throw Error('CDP 连接已变更，请重新预览。');
  return reply.result;
 }finally{busy.delete(target.id);}
}
