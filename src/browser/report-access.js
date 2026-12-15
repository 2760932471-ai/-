// Bundled into the isolated page. Return a fixed state, never page contents,
// login parameters, an IP address, a user name or a challenge value.
export function dashboardState(site) {
 const host=location.hostname;
 const visible=el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&
  (!el.checkVisibility||el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
 const text=(document.body?.innerText||'').replace(/\s+/g,' ').trim().slice(0,8000);
 if(/^(?:403 Forbidden|Access Denied|拒绝访问)|ERR_(?:CONNECTION|PROXY|TUNNEL|NAME|TIMED)/i.test(text))return 'network';
 if(/not allowed by domain filter/i.test(text))return 'domain';
 if(/^(?:login|passport|havanalogin|qrlogin|captcha|nocaptcha|punish|sec|aq|security)\./i.test(host)||
    /_+tmd_+\/(?:punish|verify)|\/nocaptcha\//.test(location.pathname)||
    /(?:^|\/)(?:login|signin|captcha|verify)(?:[./?#]|$)/i.test(location.pathname+location.hash)||
    /请先登录|登录后(?:才可|可见|查看)|扫码登录|请完成.{0,8}验证|请拖动滑块|滑动验证|安全验证|请重新登录/.test(text)||
    Array.from(document.querySelectorAll('input[type=password],iframe[src*="login."],iframe[src*="captcha"],iframe[src*="_tmd_"],#nocaptcha')).some(visible))return 'login';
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
 const blank=text.replace(/(?:加载中|正在加载|请稍候|loading|please wait|达摩盘|生意参谋|边界\s*BI|[.·…\s])/gi,'')==='';
 const waiting=Array.from(document.querySelectorAll('[aria-busy=true],[role=progressbar],.ant-spin-spinning,.next-loading-tip,.loading,.spinner,#loading')).some(visible);
 const report=Array.from(document.querySelectorAll('table tr td,[role=row] [role=cell],[role=gridcell]')).some(visible);
 if(!report&&(blank||waiting&&text.length<100||busy.test(text)&&text.length<28))return 'loading';
 return 'ready';
}

export const dashboardProblems={
 network:'网站无法访问。请检查当前执行设备能否打开该网站。',
 domain:'登录组件被域名策略拦截，可改用「淘宝独立登录」。',
 region:'边界 BI 显示当前网络在中国大陆以外或登录地区受限。请在符合网站要求的大陆网络上使用本机浏览器。',
 account:'边界 BI 尚未识别账号。请确认页面显示了账号和有权访问的报表，再保存。',
 permission:'当前页面提示没有权限，请核对账号和报表访问权限。'
};
export const reportIds=['sycm','dmp','bi'];
