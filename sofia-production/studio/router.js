export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url),p=url.pathname;
  if(p.startsWith('/sofia-media/v1/')&&typeof SF_MEDIA_FILES!=='undefined')return sfPinnedMedia(req,env,url,SF_MEDIA_FILES);
  const human=p.startsWith(sfRoot+'/'),machine=p.startsWith(sfNode+'/'),released=p==='/sofia-run'&&typeof SF_RELEASED_RUN!=='undefined'&&SF_RELEASED_RUN,
   front=p==='/sofia-film'||!!released||(p==='/sofia-motion'||/^\/sofia-run-[a-z0-9-]{1,32}$/.test(p))&&typeof assets!=='undefined'&&Object.hasOwn(assets,p);
  if(!human&&!machine&&!front){
   if(p==='/api/goals'&&req.method==='POST'&&req.headers.get('x-workspace-id')==='sofia'){
    try{const response=await sfGoalBridge(req,env,url);if(response)return response}
    catch(e){return e.code==='SITE_STORAGE'?httpError(e.message,e.status||409):httpError('视频任务未提交，请重新核对。',503)}
   }
   return prior.fetch(req,env,ctx);
  }
  if(env.SOFIA_VIDEO_MODE!=='demo'||url.protocol!=='https:'||env.SOFIA_SITE_TRIALS!=='fayven-v4')return httpError('当前站点未启用索菲亚试拍。',404);
  if(front){
   if(!['GET','HEAD'].includes(req.method))return httpError('仅允许查看。',405);
   if(p==='/sofia-film'&&url.searchParams.get('view')==='assets'&&!url.searchParams.has('job')){
    const q=new URLSearchParams();
    for(const key of ['set','series','model','proof','try','photo','category','action','example','edition']){
     const v=url.searchParams.get(key);
     if(v&&/^[\w.-]{1,80}$/.test(v))q.set(key,v);
    }
    return new Response(null,{status:302,headers:{Location:'/#ai-config/assets'+(q.size?'?'+q:''),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
   }
   const res=asset(p,req.method);
   res.headers.set('cache-control','private, no-store');
   res.headers.set('referrer-policy','no-referrer');
   res.headers.set('content-security-policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
   return res;
  }
  if(url.search)return httpError('请求路径不正确。',400);
  try{
   return await (machine?sfMachine(req,env,url):sfVisitor(req,env,ctx,url));
  }catch(e){
   if(e.code==='SITE_STORAGE'||e.code==='SF_SHOTS'||e.code==='SF_BRIEF_CHANGED')return httpError(e.message,e.status||409);
   return httpError('服务暂时不可用，请刷新查看记录。请勿重复付费调用。',503);
  }
 }
};
