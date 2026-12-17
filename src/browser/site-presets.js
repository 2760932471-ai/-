import {allReportSites,reportEntries} from './report-sites.js';
import {navigationUrl} from './report-navigation.js';

// A role stays tied to its provider. The operator can choose the actual report
// or BI tenant without allowing a task or a redirect to relabel another site.
const taobaoLogin='https://login.taobao.com/member/login.jhtml';
export const independentLogin=endpoint=>taobaoLogin+'?redirectURL='+encodeURIComponent(endpoint);
const providers={
 '1688':{hosts:['www.1688.com','s.1688.com','detail.1688.com'],login:['login.1688.com','login.taobao.com']},
 tmall:{hosts:['www.tmall.com','list.tmall.com','detail.tmall.com'],login:['login.taobao.com','login.tmall.com']},
 dmp:{hosts:['dmp.taobao.com','dmp.alimama.com'],login:['login.taobao.com','havanalogin.taobao.com','login.alimama.com']},
 sycm:{hosts:['sycm.taobao.com'],login:['login.taobao.com','havanalogin.taobao.com']},
 bi:{hosts:['*.ecbis.cn'],login:['login.ecbis.cn']},
 chanmama:{hosts:['www.chanmama.com'],login:['www.chanmama.com']}
};
export const sitePresets=[
 {site:'1688',name:'1688',endpoint:'https://www.1688.com/',loginUrl:'https://login.1688.com/member/signin.htm',description:'搜索货源、读取报价与商品图'},
 {site:'tmall',name:'天猫',endpoint:'https://www.tmall.com/',loginUrl:taobaoLogin,description:'搜索商品、查看买家评价'},
 ...allReportSites.map(({site,name,endpoint,description})=>({site,name,endpoint,description,
  loginUrl:site==='dmp'||site==='sycm'?taobaoLogin:endpoint}))
].map(row=>({...row,preset:true,configRevision:1}));
export const presetFor=site=>sitePresets.find(r=>r.site===site);
export function validatePreset({site,endpoint,loginUrl}){
 const {hosts,login}=providers[site];
 const target=new URL(endpoint),auth=new URL(loginUrl);
 const allowed=site==='bi'?/^(?:[a-z0-9-]+\.)*ecbis\.cn$/.test(target.hostname):hosts.includes(target.hostname);
 if(!allowed||!login.includes(auth.hostname)&&target.hostname!==auth.hostname)
  throw Object.assign(Error('该入口代表'+presetFor(site).name+'，业务域名限 '+hosts.join('、')+'，登录页可使用业务域名或 '+login.join('、')+'。其他服务请使用「添加网站」。'),{status:400,code:'INVALID_BROWSER_SITE'});
 if(site==='chanmama'&&[target,auth].some(url=>navigationUrl(reportEntries.chanmama,url.href)!==url.href))
  throw Object.assign(Error('蝉妈妈仅支持官网首页或商品榜单的固定网址。请移除筛选参数，登录可直接使用网站入口。'),{status:400,code:'INVALID_BROWSER_SITE'});
}
export function presetLogin({endpoint,loginUrl}){
 return loginUrl===taobaoLogin?independentLogin(endpoint):loginUrl;
}
