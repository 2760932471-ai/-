// Bundled into the isolated page. Return a fixed state, never page contents,
// login parameters, an IP address, a user name or a challenge value.
export function dashboardState(site) {
 const host=location.hostname;
 const visible=el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&
  (!el.checkVisibility||el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
 const text=(document.body?.innerText||'').replace(/\s+/g,' ').trim().slice(0,8000);
 if(/^(?:403 Forbidden|Access Denied|拒绝访问|502 Bad Gateway|504 Gateway Time-out)|ERR_(?:CONNECTION|PROXY|TUNNEL|NAME|TIMED)/i.test(text))return 'network';
 if(/not allowed by domain filter/i.test(text))return 'domain';
 if(/^(?:login|passport|havanalogin|qrlogin|captcha|nocaptcha|punish|sec|aq|security)\./i.test(host)||
    /_+tmd_+\/(?:punish|verify)|\/nocaptcha\//.test(location.pathname)||
    /(?:^|\/)(?:login|signin|captcha|verify)(?:[./?#]|$)/i.test(location.pathname+location.hash)||
    /请先登录|登录后(?:才可|可见|查看)|扫码登录|请完成.{0,8}验证|请拖动滑块|滑动验证|安全验证|请重新登录/.test(text)||
    Array.from(document.querySelectorAll('input[type=password],iframe[src*="login."],iframe[src*="passport.taobao.com"],iframe[src*="captcha"],iframe[src*="_tmd_"],#nocaptcha')).some(visible))return 'login';
 if(site==='bi'){
  const region=text.match(/IP\s*归属地\s*[:：]?\s*([^|，,。]{1,45})/i)?.[1]||'';
  const restricted=/(?:仅限|只允许|请使用|仅支持|不在|非|限制为|必须在)\s*(?:中国)?(?:大陆|境内)(?:地区|网络|IP|登录|访问|使用)?|境外(?:IP|网络|登录).{0,10}(?:禁止|受限|不支持|无法)/i;
  const outside=/新加坡|Singapore|香港|澳门|台湾|日本|韩国|美国|加拿大|马来西亚|德国|澳大利亚|英国|境外|海外|Hong Kong|Taiwan|Japan|United States/i;
  // A valid account with an active report can also display an overseas IP.
  // Only treat it as a gate when the account is still unresolved or denied.
  const noUser=/(?:您好|你好|欢迎)[,，：: ]*\s*(?:--+|—+|未登录)/.test(text);
  if(restricted.test(text)||outside.test(region)&&(noUser||/无法登录|访问受限|登录失败|禁止访问/.test(text)))return 'region';
  if(noUser)return 'account';
 }
 if(/(?:无权访问|暂无权限|未开通(?:权限|服务)|账号无权限|尚未开通服务)/.test(text))return 'permission';
 const busy=/(?:加载中|正在加载|请稍候|loading|please wait)/i;
 const blank=text.replace(/(?:加载中|正在加载|请稍候|loading|please wait|达摩盘|生意参谋|边界\s*BI|蝉妈妈|[.·…\s])/gi,'')==='';
 const waiting=Array.from(document.querySelectorAll('[aria-busy=true],[role=progressbar],.ant-spin-spinning,.next-loading-tip,.loading,.spinner,.mx-loading,#loading')).some(visible);
 const report=Array.from(document.querySelectorAll('table tr td,[role=row] [role=cell],[role=gridcell]')).some(visible);
 if(!report&&(blank||waiting&&text.length<100||busy.test(text)&&text.length<28))return 'loading';
 if(site==='dmp'&&/进入后台|进入达摩盘/.test(text)&&
    (!report||/退出账[号户]|退出登录/.test(text)||text.includes('进入后台')&&text.includes('进入达摩盘')))return 'dmpPortal';
 return 'ready';
}

// Guided tours often render in an offset portal without role=dialog. Only
// an explicit exit label can identify one. A generic "next" is never enough.
export function guideExits(root){
 const exits=new Set();
 if(!root||!/(?:关闭|跳过)\s*(?:新手)?(?:引导|指引)/.test(root.innerText||''))return [];
 const nodes=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 for(let text=nodes.nextNode();text;text=nodes.nextNode()){
  if(!/[导引]/.test(text.data))continue;
  for(let el=text.parentElement;el&&el!==root;el=el.parentElement){
   if(el.textContent.length>60)break;
   if(!/^(?:关闭|跳过)(?:新手)?(?:引导|指引)$/.test(el.innerText?.replace(/\s+/g,'')))continue;
   const action=el.closest('button,a,[role=button],[mx-click],[data-action]')||el;
   if(root.contains(action)&&action.getClientRects().length)exits.add(action);
   break;
  }
 }
 return [...exits];
}

// A dialog's text (which may include account or verification information)
// never leaves the page. A true sentinel denotes an obstruction with no
// unique dialog that the guided reader can safely inspect.
export function reportPopup(obstruction){
 const drawn=node=>{
  if(!node.getClientRects().length||node.checkVisibility&&!node.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
  const box=node.getBoundingClientRect();
  return box.height>0&&box.width>0&&box.bottom>0&&box.right>0&&box.top<innerHeight&&box.left<innerWidth;
 };
 const modals='dialog[open],[role=alertdialog],[role=dialog],[aria-modal=true],.ant-modal,.next-dialog,.el-dialog,.mx-dialog,.arco-modal,.semi-modal,.modal,.layui-layer-dialog';
 const sycm=location.hostname==='sycm.taobao.com';
 const panels=sycm?',.oui-dialog,.oui-modal,.rc-dialog,.sycm-dialog,.sycm-modal,.sycm-popup,.next-dialog-inner,.ant-tour,.driver-popover,[class*="notice-modal" i],[class*="guide-popup" i],[class*="announcement-popup" i]':'';
 // The marketplace renders the tiny "问 数据不一致" help badge with
 // the same class as its notices. Do not treat it as a document-wide
 // modal. The actual target still has to pass its own hit test.
 const helpBadge=el=>{
  if(!sycm||!el.matches('.sycm-popup')||el.matches(modals+',.dialog,.popup,[aria-modal]')||
     el.querySelector(modals+',input,textarea,select,button,a,form,iframe,[contenteditable],[role=button],[aria-label],[title],.icon-close,.close-btn')||
     !/^问?数据不一致[?？]?$/.test(el.innerText?.replace(/\s+/g,'')))return false;
  const rect=el.getBoundingClientRect();
  return rect.width<=240&&rect.height<=80&&rect.left>innerWidth/2&&rect.top>innerHeight/2&&
   ['fixed','absolute'].includes(getComputedStyle(el).position);
 };
 const dialogs=[...document.querySelectorAll(modals+panels)].filter(el=>drawn(el)&&!helpBadge(el));
 // Compact notices can be mounted outside the modal tree. Only a
 // recognizable corner/guide panel with an exit merits inspection.
 if(sycm)for(const panel of document.querySelectorAll('.danmu,.danmaku,.sycm-danmu,.sycm-danmaku,[class*="danmu-" i],[class*="danmaku-" i],.sycm-notice,.sycm-guide')){
  if(dialogs.includes(panel)||!drawn(panel)||!['fixed','absolute'].includes(getComputedStyle(panel).position)||
     !panel.querySelector('button,[role=button],[aria-label*="关闭"],[title*="关闭"],.icon-close,.close-btn,.danmu-close,.danmaku-close'))continue;
  dialogs.push(panel);
 }
 if(sycm)for(const exit of document.querySelectorAll('.oui-dialog-close,.oui-modal-close,.rc-dialog-close,.sycm-modal-close,.next-dialog-close,.ant-modal-close,[aria-label="关闭弹窗"]')){
  if(!drawn(exit)||dialogs.some(d=>d.contains(exit)))continue;
  const panel=exit.closest('.dialog,.popup,[class*="popover" i],[class*="modal" i]:not([class*="close" i])');
  if(panel&&drawn(panel)&&['fixed','absolute'].includes(getComputedStyle(panel).position))dialogs.push(panel);
 }
 for(const exit of guideExits(document.body)){
  if(!drawn(exit)||dialogs.some(el=>el.contains(exit)))continue;
  for(let el=exit.parentElement;el&&el!==document.body;el=el.parentElement){
   if(el.matches('main,nav,table,[role=main],[role=grid],[role=table]'))break;
   if(!el.matches('[role=tooltip],.ant-tour,.driver-popover')&&!['fixed','absolute'].includes(getComputedStyle(el).position))continue;
   if(!drawn(el)||!/(?:下一步|上一步|\d\s*[/／]\s*\d)/.test(el.innerText))continue;
   dialogs.push(el);
   break;
  }
 }
 if(dialogs.length){
  // A UI kit may nest a role=dialog inside a modal shell. Inspect
  // the whole shell so actions outside the inner panel are not missed.
  const outer=dialogs.filter(el=>!dialogs.some(other=>other!==el&&other.contains(el)));
  return outer.length===1?outer[0]:true;
 }
 // A separate mask may be the only mounted part during an animation.
 // A portal-mounted menu or a calendar is a report control, not a modal.
 const masks='.ant-modal-mask,.next-overlay-backdrop,.v-modal,.el-overlay,.modal-backdrop,.arco-modal-mask,.mask,.overlay,.backdrop';
 const menus='[role=menu],[role=tree],[role=listbox],.next-menu,.ant-select-dropdown,.ant-picker-panel,.calendar,[class*="cascader" i]';
 const stack=document.elementsFromPoint(innerWidth/2,innerHeight/2);
 for(const el of stack){
  if(el===document.body||el===document.documentElement)break;
  const position=getComputedStyle(el).position;
  if(position!=='fixed'&&position!=='absolute')continue;
  const box=el.getBoundingClientRect();
  if(!drawn(el))continue;
  if(el.matches(menus)||el.querySelector(menus))continue;
  if(el.matches('.dialog,.popup'))return el;
  if(box.width<innerWidth*.65||box.height<innerHeight*.65)continue;
  if(el.matches(masks)||position==='fixed'&&!el.matches('main,nav,[role=main]')&&
     !el.querySelector('main,nav,table,[role=main],[role=table],[role=grid]')&&
     (!el.childElementCount||stack.some(other=>!el.contains(other)&&!other.contains(el)))){
   if(obstruction)obstruction.mask=true;
   return true;
  }
 }
}

// Never return a network trace. For a stalled login show at most one
// recognizable provider hostname that the configured filter does not cover.
// No scanning, automatic allow-list changes, URLs or response contents.
export const resourceHost=/^(?:[a-z][a-z-]{0,22}\.){1,3}(?:taobao\.com|tmall\.com|alibaba\.com|alimama\.com|alipay\.com|aliyun\.com|alicdn\.com|tbcdn\.cn|aliyuncs\.com|alipayobjects\.com)$/;
export function missingResource(allowed,pattern){
 const omitted=value=>{
  try{
   const url=new URL(value,location.href),host=url.hostname;
   if(url.protocol==='https:'&&!url.port&&pattern.test(host)&&
    !allowed.some(name=>name===host||name.startsWith('*.')&&host.endsWith(name.slice(1))))return host;
  }catch{}
 };
 for(const el of document.querySelectorAll('iframe[src],script[src],link[rel=stylesheet][href]')){
  if(el.localName==='iframe'&&!el.getClientRects().length)continue;
  const host=omitted(el.src||el.href);
  if(host)return host;
 }
 for(const entry of performance.getEntriesByType('resource').slice(-90)){
  if(!['fetch','xmlhttprequest','script','iframe'].includes(entry.initiatorType))continue;
  const host=omitted(entry.name);
  if(host)return host;
 }
 return '';
}

export const dashboardProblems={
 dmpPortal:'当前是达摩盘首页。确认店铺后，请点「返回网站」打开报表。未登录请点「前往登录页」。',
 dmpHomeSlow:'达摩盘首页仍在加载。未登录请点「前往登录页」，已登录可点「返回网站」直接打开报表。',
 dmpReportSlow:'达摩盘报表仍在加载。请点「达摩盘首页」核对店铺。若首页可用，请核对报表网址和权限。',
 returnToReport:'当前仍在其他页面。完成登录后，请点「返回网站」再保存。',
 network:'网站无法访问。请检查当前执行设备能否打开该网站。',
 domain:'登录组件被域名策略拦截，可改用「淘宝独立登录」。',
 region:'边界 BI 显示当前网络在中国大陆以外或登录地区受限。请在符合网站要求的大陆网络上使用本机浏览器。',
 account:'边界 BI 尚未识别账号。请确认页面显示了账号和有权访问的报表，再保存。',
 permission:'当前页面提示没有权限，请核对账号和报表访问权限。'
};
export const reportIds=['sycm','dmp','bi','chanmama'];
