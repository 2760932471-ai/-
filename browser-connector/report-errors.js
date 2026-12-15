// An external page may receive only these messages. Chrome errors can
// contain tab URLs, query strings and other private browser details.
const messages = {
 report_grant: '当前工作空间的授权已变更或未包含该网站。请重新连接插件，勾选所需网站。',
 report_permission: 'Chrome 已取消工作台或报表网站的访问权限。请重新连接插件并允许访问。',
 report_workspace: '工作台标签页或工作空间已切换，请从原工作空间重新连接。',
 report_request: '报表连接请求无效，请在当前工作空间重新连接。',
 report_busy: '插件正在操作这个网站，请稍后重试。',
 report_lease: '本次接管已结束，请从任务页重新接管浏览器。',
 report_unavailable: 'Chrome 插件暂时无法完成操作，请确认工作台和网站标签页均已打开后重试。'
};

export function reportError(code) {
 return Object.assign(Error(messages[code]), {code});
}

export function reportFailure(error) {
 const code = typeof error?.code === 'string' && Object.hasOwn(messages, error.code) ? error.code : 'report_unavailable';
 return {installed: true, code, error: messages[code]};
}
