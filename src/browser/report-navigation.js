// Shared by the isolated reader and the workbench. A guided grant covers
// read-only navigation on the approved origin, not arbitrary outbound links.
// Only a stable route can become a citation. Never return query values.
export function navigationUrl(entry,href){
 try{
  const u=new URL(href);
  if(u.origin!==new URL(entry).origin||u.protocol!=='https:'||u.username||u.password||
    [...u.searchParams.keys()].some(k=>!['spm','scm'].includes(k)))return '';
  if(u.hash&&!/^#!?\//.test(u.hash))return '';
  const path=u.pathname+u.hash;
  if(path.length>240||!/^[a-z0-9._/-]+(?:#!?\/[a-z0-9._/-]*)?$/i.test(path)||
     /\d{6}|[a-z0-9]{32}|(?:logout|login|token|secret|session|auth|account|password|payment|purchase|charge|delete|remove|submit|write|create|modify|update|export|download|publish|settings|admin|callback|redirect|checkout|unsubscribe|subscribe|disable|enable|edit|reset|invite|bind|refund|transfer|register|buy|cancel|save|adduser|signout|upload)/i.test(path))return '';
  u.search='';
  return u.href;
 }catch{return '';}
}

// A safety boundary on what the planner may see and operate. It does
// not prescribe a route or the order of the decisions.
export function navigationLabel(label){
 if(typeof label!=='string'||label.length>28||!/^[\u4e00-\u9fffA-Za-z0-9 ·（）()/\-]+$/.test(label)||
   /\d{5}|[a-zA-Z0-9]{12}|登录|验证|账号|账户|退出|切换|旗舰店|专营店|个人|姓名|地址|手机|邮箱|密码|权限|订购|购买|开通|支付|付费|充值|订单|删除|导出|下载|上传|复制|修改|编辑|配置|设置|开关|停用|启用|提交|确认|同意|接受|授权|保存|加入|邀请|新建|创建|新增|添加|发布|申请|联系|发送|投放|推广|收藏|清空|清除|绑定|解绑|忽略|指令|执行|点击|请求|提示词|指示|密钥|管理|退款|转账|变更|重置|领取|下单|开票|注销|上架|下架|移除|撤销|取消|清理|报名|签约|分享|开启|关闭|导入|续费|续订|订阅|退订|日程|试用|专卖店|选店|寄送|令牌|转发|cookie|token|secret|password/i.test(label))return false;
 return /进入|后台|首页|概览|总览|看板|工作台|报表|数据|洞察|分析|趋势|潜力|机会|概况|画像|概述|行业|商品|货品|产品|市场|经营|行情|竞争|竞品|竞店|对比|品牌|店铺|类目|品类|细分|榜|排行|排名|热销|畅销|上新|新品|爆款|搜索|热搜|热门|关键词|流量|访客|成交|交易|销量|转化|价格|人群|消费|渠道|地域|来源|监控|详情|明细|更多|展开|查看|下一页|上一页|近\d{1,3}[天日]|统计周期|时间窗口|同期|环比|同比|本月|上月|本周|上周|昨日|今日/.test(label);
}
