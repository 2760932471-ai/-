function sfPageURL(v){
 if(typeof v!=='string'||v.length>480||/[\\#?\s]/.test(v))fail('请粘贴不带查询参数和令牌的 HTTPS 公开详情页。',422);
 let url;
 try{url=new URL(v)}catch{fail('请检查网址。',422)}
 const route=({'www.sfygroup.com':/^\/products\/[a-zA-Z0-9_-]+\/\d+\.html$/, 'www.douyin.com':/^\/video\/[0-9]{10,24}\/?$/, 'www.xiaohongshu.com':/^\/(?:explore|discovery\/item)\/[0-9a-f]{24}\/?$/})[url.hostname];
 if(!(route instanceof RegExp)||url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||!route.test(url.pathname))fail('仅限索菲亚官网产品详情、抖音视频或小红书笔记的公开原文。',422);
 return url.href;
}
async function sfRequestRead(env,owner,body,link=null){
 if(!sfId(body.nonce)||body.confirmed!==true)fail('请先确认公开访问权限。',400);
 const url=sfPageURL(body.url),now=Date.now(),id=crypto.randomUUID();
 await sfQuery(env,"INSERT OR IGNORE INTO sf8_jobs(id,owner,kind,state,created,updated,nonce,data) SELECT ?,?,'read','queued',?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM sf8_jobs WHERE owner=? AND kind='read' AND state IN ('queued','rendering') AND updated>?)",id,owner,now,now,body.nonce,JSON.stringify({url,...(link?{link}:{})}),owner,now-180000).run();
 const row=await sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? AND nonce=?',owner,body.nonce).first();
 if(!row)fail('有读取任务正在执行，请稍后再试。');
 return sfReply(sfPublic(row,true));
}
function sfCleanPage(body,target){
 const title=sfWords(body.title,90),text=sfWords(body.text,1200);
 if(sfPageURL(body.url)!==target||!title||text.length<24||sfBlocked.test(title+text)||!Number.isInteger(body.scrolls)||body.scrolls<0||body.scrolls>6)fail('来源或正文不可核实。',422);
 if(text.replaceAll(title,'').replace(/\s/g,'').length<20||/请先登录|登录后(?:查看|可见)|安全验证|验证码|拒绝访问|access denied|bad gateway|service unavailable|人机验证|请输入密码/i.test(title+' '+text))fail('未收到可核实的公开正文。',422);
 return {title,text,url:target,scrolls:body.scrolls,readAt:Date.now()};
}
