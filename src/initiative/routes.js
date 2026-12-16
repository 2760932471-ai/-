import {requireExperienceOperator} from '../workforce/experience-management.js';

export async function handleInitiativeRoute({url,req,res,platform,operator,body,json}) {
  const route = url.pathname.match(/^\/api\/operations\/initiative(?:\/(count|mode|scan)|\/([\w-]+)\/decision)?$/);
  if (!route) return false;
  const actor = requireExperienceOperator(operator(req));
  const [,resource,id] = route;
  const service = platform.initiative;
  if (req.method === 'GET' && !resource && !id) {
    json(res,200,{...service.view(),canReview:true});
  } else if (req.method === 'GET' && resource === 'count') {
    json(res,200,service.notifications());
  } else if (req.method === 'PUT' && resource === 'mode') {
    const input = await body(req);
    json(res,200,await service.configure({mode:input?.mode,focus:input?.focus,generation:input?.generation},actor));
  } else if (req.method === 'POST' && resource==='scan') {
    const input=await body(req);
    json(res,200,await service.requestScan({generation:input?.generation}));
  } else if (req.method === 'POST' && id) {
    const input = await body(req);
    json(res,200,await service.act(id,{action:input?.action,revision:input?.revision,note:input?.note},actor));
  } else {
    json(res,405,{error:'请求方法无效'});
  }
  return true;
}
