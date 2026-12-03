const categories=new Set(['missing_input','authorization','unavailable','invalid_result','transient','unknown_outcome','budget','execution']);

// Use the protocol outcome for recovery. Display messages can change with the provider.
export function classifyFlowFailure(error,result){
 if(categories.has(error?.failureKind))return error.failureKind;
 if(categories.has(result?.failureKind))return result.failureKind;
 if(error){
  const status=error.status??error.statusCode;
  if(status===401||status===403)return 'authorization';
  if(status===408||status===429||status>=500&&status<=599||
   error.name==='TimeoutError'||['ETIMEDOUT','ECONNRESET','EAI_AGAIN'].includes(error.code))return 'transient';
  return 'execution';
 }
 if(result?.status==='needs_capability')return 'unavailable';
 if(result?.status==='needs_input')return 'missing_input';
 return null;
}
