export function studySourcesCurrent(brief,sites){
 return brief.bindings.every(binding=>sites.some(site=>site.ready&&site.id===binding.id&&
  site.revision===binding.revision&&site.executorId===binding.executorId&&site.executorRevision===binding.executorRevision));
}

function failure(summary=''){
 if(/登录|验证码|验证页面/.test(summary))return '需要登录或验证';
 if(/地区|地域|区域/.test(summary))return '地区限制';
 if(/预算|上限/.test(summary))return '达到调查预算';
 if(/权限|授权/.test(summary))return '缺少授权';
 if(/配置已变化/.test(summary))return '连接已变更';
 return '未读到可核对的页面';
}

// Only the runtime can bind an investigation to a registered site or a public
// search. A model proposal cannot supply a URL, browser action or credentials.
export async function collectStudySources({study,local,sites,request,workspaceOnly,readSite,web,publicAllowed,model,reserveCall,check,record},
 {roles,matchesSite,collect,phase,seen=new Set(),retry=false}){
 const rows=[],attempts=[],bindings=[];
 const attempt=async(source,count,status,detail={})=>{
  const entry={source,count,status:count?'取得相关记录':status,...detail};
  attempts.push(entry);await record({phase,...entry});
 };
 const targets=roles.filter(r=>study.sites.includes(r.id));
 for(const role of targets){
  if(workspaceOnly||retry)break;
  const possible=sites.filter(site=>matchesSite(site,role));
  if(!possible.length&&!role.domain)continue;
  const named=possible.filter(site=>request.includes(site.name));
  const matches=named.length?named:possible;
  if(matches.length!==1){
   await attempt(role.name,0,matches.length?'有多个网站，请指定账号':'未登记网站');continue;
  }
  const site=matches[0];
  if(!site.ready){
   await attempt(site.name,0,'网站或执行浏览器未就绪');continue;
  }
  const question=role.browserQuestion||'只读查询「'+study.subject+'」'+study.scope+'。'+role.question+'。逐条引用含品类、款式、期间与指标的原文。不要导出或修改数据。';
  check();
  let result;
  try{result=await readSite(site,question,role.id);}catch{check();}
  if(result?.status!=='succeeded'){
   await attempt(site.name,0,failure(result?.summary));continue;
  }
  const before=rows.length;
  for(const file of result.artifacts||[]){
   const observation=file.browserObservation;
   if(!observation?.snapshotId||typeof file.body!=='string')continue;
   const quotes=!model&&observation.snapshotOnly?[file.body]:observation.quotes||[];
   for(const quote of quotes){
    if(!file.partial&&file.body.includes(quote))collect(rows,study,{role:role.id,source:site.name,siteId:site.id,
     snapshotId:observation.snapshotId,observedAt:observation.observedAt},quote);
   }
  }
  if(rows.length>before){
   const {id,revision,executorId,executorRevision}=site;
   bindings.push({id,revision,executorId,executorRevision});
  }
  await attempt(site.name,rows.length-before,model?'页面缺少相关记录':'入口无相关内容，点击筛选需连接分析模型',
   {mode:model?'investigate':'snapshot'});
 }
 const localStart=rows.length;
 for(const file of retry?[]:local.slice(0,8)){
  collect(rows,study,{source:file.source||'工作空间资料',ref:file.id},file.text);
 }
 if(!retry&&(local.length||workspaceOnly))await attempt('工作空间资料',rows.length-localStart,'缺少相关记录');
 const missing=()=>targets.filter(role=>!rows.some(item=>item.kinds.includes(role.id)));
 if(web&&publicAllowed&&study.publicSearch&&!workspaceOnly){
  const privateHosts=new Set(['dmp.taobao.com','ecbis.cn','1688.com']);
  for(const site of sites){
   try{privateHosts.add(new URL(site.endpoint).hostname);}catch{}
  }
  const isPublic=url=>{
   const {protocol,hostname,username,password}=new URL(url);
   return protocol==='https:'&&!username&&!password&&![...privateHosts].some(host=>hostname===host||hostname.endsWith('.'+host));
  };
  for(const role of missing()){
   if(!missing().includes(role))continue;
   if(seen.size>=4)break;
   const query=role.query||[study.subject,study.scope,role.terms].join(' ');
   const before=rows.length;
   let hits=[],pages=0,reads=0;
   try{
    check();hits=await web.search(query,{reserveCall});
    for(const hit of hits){
     if(seen.size>=4||reads>=(role.maxReads||4))break;
     if(seen.has(hit.url)||!/^https:\/\//i.test(hit.url))continue;
     if(!isPublic(hit.url))continue;
     seen.add(hit.url);reads++;
     check();const page=await web.read(hit.url,{reserveCall});
     if(page?.body&&isPublic(page.url)){
      pages++;
      collect(rows,study,{source:new URL(page.url).hostname,url:page.url,...(role.query?{role:role.id}:{})},page.body);
     }
     if(seen.size>=4||rows.length>before||pages>=2)break;
    }
   }catch{check();}
   await attempt(role.publicName||(role.id==='demand'?'公开市场资料':'公开竞品资料'),rows.length-before,
    hits.length?'未核实相关正文':'未获取搜索结果',{query,pages});
  }
 }
 check();
 return {rows,attempts,bindings};
}
