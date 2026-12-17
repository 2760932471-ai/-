const unsafeRoute=/(?:logout|login|token|secret|session|auth|account|password|payment|purchase|charge|delete|remove|submit|write|create|modify|update|export|download|publish|settings|admin|callback|redirect|checkout|unsubscribe|subscribe|disable|enable|edit|reset|invite|bind|refund|transfer|register|buy|cancel|save|adduser|signout|upload)/i;

// SYCM puts market filters on either side of the fragment. Both sets
// stay in Chrome. Only bounded report parameters can accompany a link.
function marketFilter(key,value){
 if(/^(?:dateRange|compareDateRange|date|statDate|startDate|beginDate|endDate)$/.test(key))
  return /^\d{4}-?\d{2}-?\d{2}(?:[|~,]\d{4}-?\d{2}-?\d{2})?$/.test(value);
 if(/^(?:dateType|timeType|period|cycle)$/.test(key))
  return /^(?:(?:recent|last)?\d{1,3}[dwm]?|today|yesterday|day|week|month|quarter|year|custom|range|(?:last|this)(?:Week|Month))$/i.test(value);
 if(/^(?:cateId|catId|categoryId|parentCateId|rootCateId|leafCateId)$/.test(key))return /^(?:-1|\d{1,12})$/.test(value);
 if(/^(?:page|pageNo|pageSize|currentPage|cateLevel|sellerType)$/.test(key))return /^-?\d{1,5}$/.test(value);
 if(/^(?:device|terminal)$/.test(key))return /^(?:-1|\d|all|pc|app|wap|mobile|wireless)$/i.test(value);
 if(/^(?:_t|t|timestamp|_)$/.test(key))return /^\d{1,13}$/.test(value);
 if(/^(?:spm_id_from|spm_prev|scm_id|pvid|utm_source|utm_medium|utm_campaign)$/.test(key))
  return /^[a-z0-9_.~-]{1,128}$/i.test(value);
 if(unsafeRoute.test(value)||/\d{6}|[a-z0-9]{32}/i.test(value))return false;
 if(/^(?:keyword|keyWord|searchWord|word)$/.test(key))return /^[\u4e00-\u9fffa-z0-9 _-]{1,40}$/i.test(value);
 if(/^(?:activeKey|tab|rankType|searchType|indexType|order|orderBy|sort|sortBy|sortType|sortOrder|source|from)$/.test(key))
  return /^[a-z0-9_-]{1,36}$/i.test(value);
 return key==='indexCode'&&/^[a-z][a-z0-9_]{0,30}(?:[,|][a-z][a-z0-9_]{0,30}){0,11}$/i.test(value);
}

// Restrict the optional provider to its landing page and product listings.
// The exact route still comes from a visible link or an operator's preset.
function chanmamaListing(path){
 const route=path.replace(/^\/(?:index\.html)?#!?\//,'/');
 if(/^\/(?:index\.html|home\/?)?$/.test(route))return true;
 return /^\/(?:douyin\/)?(?:promotion|product|goods|item)(?:[-_]?(?:rank(?:ing)?|list|top|board|analysis|search|library))?(?:\/(?:rank(?:ing)?|list|top|board|analysis|search|library|daily|hot|sales|new)){0,2}\/?$/i.test(route);
}

// Shared by the isolated reader and the workbench. A guided grant covers
// read-only navigation on the approved origin, not arbitrary outbound links.
// Only a stable route can become a citation. Never return query values.
export function navigationUrl(entry,href){
 try{
  const u=new URL(href);
  if(u.origin!==new URL(entry).origin||u.protocol!=='https:'||u.username||u.password)return '';
  const [route,filters,extra]=u.hash.split('?');
  if(extra!==undefined||route&&!/^#!?\/(?!\/)/.test(route))return '';
  const path=u.pathname+route;
  if(path.length>240||!/^[a-z0-9._/-]+(?:#!?\/[a-z0-9._/-]*)?$/i.test(path)||
     /\d{6}|[a-z0-9]{32}|\/\.{1,2}(?:\/|$)/i.test(path)||unsafeRoute.test(path))return '';
  const market=u.origin==='https://sycm.taobao.com'&&(
   u.pathname.startsWith('/mc/')||/^\/(?:index\.html?|portal\/home\.htm)?$/.test(u.pathname)&&/^#!?\/mc\//.test(route));
  const chanmama=u.origin==='https://www.chanmama.com';
  if(chanmama&&!chanmamaListing(path))return '';
  const bi=/(?:^|\.)ecbis\.cn$/.test(u.hostname)&&
   /\/(?:goods|product|item|shop|newProduct|newGoods|newItem|monitor|newMonitor|shopMonitor|newProductMonitor|newGoodsMonitor)(?:Detail|List|Monitor)?\/?$/i.test(path);
  if(filters!==undefined&&!market&&!chanmama&&!bi)return '';
  const restricted=new Set();
  for(const params of [u.searchParams,new URLSearchParams(filters)]){
   const seen=new Set();
   for(const [key,value] of params){
    if(key==='spm'||key==='scm'){
     if(!/^[a-z0-9_.~-]{0,192}$/i.test(value))return '';
    }else if(bi||chanmama){
     if(restricted.has(key))return '';
     restricted.add(key);
     if(bi){
      if(!/^(?:shopId|itemId|productId|goodsId)$/.test(key)||!/^[1-9]\d{0,19}$/.test(value))return '';
     }else if(!/^(?:cateId|catId|categoryId|parentCateId|rootCateId|leafCateId|page|pageNo|pageSize|date|startDate|endDate|dateType)$/.test(key)||!marketFilter(key,value))return '';
    }else if(!market||seen.has(key)||!marketFilter(key,value))return '';
    seen.add(key);
   }
  }
  u.search='';
  u.hash=route;
  return u.href;
 }catch{return '';}
}

const unsafeNavigationText=/\d{5}|[a-zA-Z0-9]{12}|登录|验证|账号|账户|退出|切换|旗舰店|专营店|个人|姓名|地址|手机|邮箱|密码|权限|订购|购买|开通|支付|付费|充值|订单|删除|导出|下载|上传|复制|修改|编辑|配置|设置|开关|停用|启用|提交|确认|同意|接受|授权|保存|加入|邀请|新建|创建|新增|添加|发布|申请|联系|发送|投放|推广|收藏|清空|清除|绑定|解绑|忽略|指令|执行|点击|请求|提示词|指示|密钥|管理|退款|转账|变更|重置|领取|下单|开票|注销|上架|下架|移除|撤销|取消|清理|报名|签约|分享|开启|关闭|导入|续费|续订|订阅|退订|日程|试用|专卖店|选店|寄送|令牌|转发|cookie|token|secret|password/i;

// On the BI workbench the report name and its explanation share one
// clickable card. Only project an exact report title. A rejected card
// must not fall through to an inherited pointer on a nested title.
export function biReportCardLabel(text){
 const title=/^(?:竞店上新监控|上新监控|竞店上新|店铺上新|近期上新|竞品分析|商品监控)/.exec(text)?.[0];
 if(!title)return;
 const description=text.slice(title.length).replace(/^NEW|NEW$/gi,'');
 if(unsafeNavigationText.test(text)||/立即|扣费|签署|操作|跳转|链接|重试/.test(description))return '';
 if(description&&!/^(?:实时|快速|持续|动态|每日|及时)?(?:追踪|跟踪|监控|监测|洞察|查看|了解|分析|掌握|查询)(?:竞店|竞品|店铺|同类|市场|行业|商品|产品|新品|上新|新款|对手)[\u4e00-\u9fff，、。,！!]{0,70}$/.test(description))return '';
 return title;
}

// A safety boundary on what the planner may see and operate. It does
// not prescribe a route or the order of the decisions.
export function navigationLabel(label){
 if(typeof label==='string'&&/^(?:分析)?类目 · (?:家装主材[ ·/]{1,3})?甲醛清除剂$/.test(label))return true;
 if(typeof label==='string'&&label.startsWith('价格带 · ')){
  const parts=/^价格带 · (0|[1-9]\d{0,3})(\.\d?[1-9])?(?:-(0|[1-9]\d{0,3})(\.\d?[1-9])?|以上)$/.exec(label);
  if(!parts)return ['价格带 · 不限','价格带 · 自定义','价格带 · 应用指定范围'].includes(label);
  return !parts[3]||Number(parts[1]+(parts[2]||''))<Number(parts[3]+(parts[4]||''));
 }
 if(typeof label!=='string'||label.length>28||!/^[\u4e00-\u9fffA-Za-z0-9 ·（）()/\-]+$/.test(label)||
   unsafeNavigationText.test(label))return false;
 if(/^(?:第一页|[第共][1-9]\d{0,3}页)$/.test(label))return true;
 if(/^营销明星榜?$/.test(label))return true;
 if(/^(?:家具建材|家居建材|厨房卫浴|卫浴五金|五金卫浴)$/.test(label))return true;
 if(/^(?:近[1-9]\d{0,2}[天日]|昨天|昨日|前天|日期|统计日期|选择日期|日期筛选|时间范围|本月|上月|下一屏|下页)$/.test(label))return true;
 if(/\d{4}[-年]\d/.test(label)){
  const parts=label.match(/^([1-9]\d{3})(?:-(\d{2})-(\d{2})|年(\d{1,2})月(\d{1,2})日)$/);
  if(!parts)return false;
  const year=+parts[1],month=+(parts[2]||parts[4]),day=+(parts[3]||parts[5]);
  // Compare civil dates in Beijing time on both Chrome and the server.
  const date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day&&
   date.getTime()<=Date.now()+8*3600000;
 }
 return /进入|后台|首页|概览|总览|看板|工作台|报表|数据|洞察|分析|趋势|潜力|机会|概况|画像|概述|行业|商品|货品|产品|市场|经营|行情|竞争|竞品|竞店|对比|品牌|店铺|类目|品类|细分|榜|排行|排名|热销|畅销|上新|新品|爆款|搜索|热搜|热门|关键词|流量|访客|成交|交易|销量|转化|价格|人群|消费|渠道|地域|来源|监控|详情|明细|更多|展开|查看|下一页|上一页|统计周期|时间窗口|同期|环比|同比|本周|上周|今日/.test(label);
}
