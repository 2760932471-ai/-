// Only these fixed descriptions may leave the relay. The extension or an
// interrupted tab can return arbitrary data, including account information.
export const pluginIssues=Object.freeze({
 disconnected:'Chrome 插件连接已断开。请在当前工作空间重新连接插件。',
 grant:'尚未授权。请在 Chrome 插件中勾选该网站。',
 workspace:'工作台标签页或空间已切换。请回到原工作空间重新连接插件。',
 pluginPermission:'Chrome 插件缺少访问权限。请允许插件访问工作台和所选网站。',
 pluginMissing:'未检测到 Chrome 插件。请启用或重新加载插件并刷新工作台。',
 busy:'插件正在处理该网站的其他请求，请稍后重试。',
 timeout:'等待 Chrome 插件响应超时，请保持工作台和网站标签页打开后重试。',
 lease:'本次接管已过期，请重新接管浏览器。',
 login:'请在 Chrome 完成网站登录或验证。',
 portal:'进入后台后仍停在首页，请确认店铺及市场排行入口。',
 ambiguous:'旧版插件或固定报表模式无法区分入口，请更新插件并授权总控浏览。',
 popup:'报表控件受遮挡，可能是固定栏、浮层或弹窗。请在原 Chrome 标签页核对。',
 accountChoice:'有多个店铺或账号入口，无法确认唯一的授权店铺。请在 Chrome 中确认店铺。',
 multipleTabs:'操作同时打开了多个网站标签页，无法确认任务对应的页面。请保留本次任务所需的标签页。',
 unapproved:'页面地址未通过只读报表校验，已停止读取。请核对插件版本、网站域名和报表路径。',
 changed:'报表标签页已关闭或地址已变化，请重新打开。',
 loading:'报表还在加载，请等表格显示后再试。',
 region:'当前网络受网站地区限制，请使用网站允许的网络或授权导出表。',
 permission:'当前账号无权查看此报表，请核对店铺与权限。',
 empty:'未找到可核对的表格，请检查筛选条件、表头和入口。',
 unavailable:'暂时无法读取，请检查插件权限和报表地址。'
});

// Only site-specific, transient failures are eligible for a graceful gap.
// A revoked grant, different account or disconnected bridge is never retried.
export const temporaryReportIssue=issue=>['timeout','busy','loading','changed','empty'].includes(issue);
