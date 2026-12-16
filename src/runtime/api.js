// HTTP and the single-file preview use the same workspace-local contract.
export async function runtimeRequest(platform,route,method,input,{role='viewer',id}={}){
 const {pathname,searchParams:p}=new URL(route,'http://local.invalid/');
 const admin=role==='operator';
 const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
 if(method!=='GET'&&!admin)fail('仅本空间经营负责人可登记反馈、核销或调整执行策略。',403);
 const options={};
 if(p.has('before'))options.before=Number(p.get('before'));
 if(p.has('limit'))options.limit=Number(p.get('limit'));
 if(pathname==='/runtime/settings'&&method==='GET')return {...platform.runtimeSettings(),canManage:admin};
 if(pathname==='/runtime/routing'){
  if(method==='GET')return platform.routing();
  if(method==='PUT')return platform.saveRouting(input);
 }
 if(pathname==='/runtime/growth'&&method==='POST')return platform.changeGrowth(input,id);
 if(pathname==='/runtime/guide'&&method==='PUT')return platform.saveGuide(input);
 if(pathname==='/runtime/usage'&&method==='GET')return platform.usage(null,options);
 if(pathname==='/runtime/reconcile'&&method==='POST'){
  if(input.confirmed!==true)fail('请核对账单后确认。');
  return platform.reconcile(input.id,{...input,operator:id});
 }
 const match=pathname.match(/^\/runtime\/goals\/([^/]+)(?:\/(usage|outcomes))?$/);
 if(match){
  const goalId=decodeURIComponent(match[1]);
  if(method==='GET'){
   if(match[2]==='usage')return platform.usage(goalId,options);
   return {...platform.mission(goalId),canManage:admin};
  }
  if(method==='POST'&&match[2]==='outcomes')return platform.saveOutcome(goalId,input);
 }
 fail('运行记录接口不存在',404);
}
