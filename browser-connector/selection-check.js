import {readTmallPage} from './tmall-page.js';

// This user-initiated activeTab probe stays in the popup. It has no access
// to a workspace, never calls the workbench relay, and stores no page data.
export function checkMonitor(){
 if(location.protocol!=='https:'||!location.hostname.endsWith('.ecbis.cn'))return 'changed';
 const text=document.body?.innerText||'';
 if(/请先登录|扫码登录|登录已失效|请完成验证|请拖动滑块|请滑动验证/.test(text))return 'login';
 if(/监控中的店铺|上新数/.test(text)){
  const visible=el=>el.getClientRects().length&&!el.closest('[hidden],[aria-hidden=true]')&&
   (!el.checkVisibility||el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  for(const el of document.querySelectorAll('a[href],[data-tmall-item-id]')){
   if(!visible(el)||!el.querySelector('img'))continue;
   if(!el.href&&/^\d{5,22}$/.test(el.getAttribute('data-tmall-item-id')))return 'linked';
   if(el.origin==='https://detail.tmall.com'&&el.pathname==='/item.htm'&&!el.username&&!el.password){
    const ids=new URL(el.href).searchParams.getAll('id');
    if(ids.length===1&&/^\d{5,22}$/.test(ids[0]))return 'linked';
   }
  }
  return 'monitor';
 }
 return /上新监控/.test(text)?'workbench':'loading';
}

const results={
 home:'本机已打开天猫首页。商品页能否读到已售，需在具体商品页检查。',
 sold:'已识别天猫主商品和已售原文。任务采集还需要对应的边界 BI 上新记录和两站授权。',
 noSold:'商品标题可见，未找到可唯一对应的已售。任务会保留上新记录，不会记为零销量。',
 login:'当前页需要登录或验证。请在网页上完成后重新检查。',
 challenge:'网站要求验证或限制访问。请在原页处理，插件不会自动拖动滑块。',
 workbench:'已打开边界 BI 工作台。请进入上新监控检查具体商品。',
 linked:'上新监控中可见天猫商品标识。任务还会逐项核对店铺、上新日和授权。',
 monitor:'上新监控已打开，暂未发现天猫直链。双站授权后的选品任务还会尝试从带日期的商品图核对同店天猫详情。',
 unsupported:'请在天猫首页、天猫商品详情或边界 BI 上新监控页检查。',
 loading:'页面还没有可识别的内容。请确认网页加载完成、主商品和已售是否可见。',
 changed:'检查期间标签页或商品已切换，请在原页重新检查。',
 unavailable:'未能读取当前页。请检查本机网络、插件权限和浏览器错误提示后重试。'
};
export async function checkCurrentPage(api){
 try{
  const [tab]=await api.tabs.query({active:true,currentWindow:true});
  if(!tab?.url||tab.incognito)return results.unavailable;
  const url=new URL(tab.url);
  if(url.protocol!=='https:'||url.username||url.password||url.port)return results.unsupported;
  if(['login.taobao.com','login.tmall.com'].includes(url.hostname))return results.login;
  const bi=url.hostname.endsWith('.ecbis.cn');
  if(!bi&&!['www.tmall.com','detail.tmall.com'].includes(url.hostname))return results.unsupported;
  const [read]=await api.scripting.executeScript({target:{tabId:tab.id},...(bi?{func:checkMonitor}:
   {func:readTmallPage,args:[{listing:true,probe:'localStatus'}]})});
  const current=await api.tabs.get(tab.id);
  if(current.pendingUrl||!current.active||current.url!==tab.url)return results.changed;
  const status=bi?read?.result:read?.result?.mismatch?'changed':read?.result?.status;
  return Object.hasOwn(results,status)?results[status]:results.loading;
 }catch{return results.unavailable;}
}
const button=globalThis.document?.getElementById('check-selection');
if(button)button.onclick=async()=>{
 button.disabled=true;
 try{document.getElementById('selection-status').textContent=await checkCurrentPage(chrome);}
 finally{button.disabled=false;}
};
