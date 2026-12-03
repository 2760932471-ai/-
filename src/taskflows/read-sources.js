// These bindings are generated from the current user's request. A saved template,
// tool response or model proposal cannot grant access to an additional source.
export function readSourceUrls(contract,primary){
 return [primary,...(contract?.readFallbacks?.[primary]||[])];
}

export function completeReading(file,urls){
 return typeof file?.body==='string'&&urls.includes(file.reading?.requestedUrl)&&
  file.body.length>0&&file.reading.characters===file.body.length;
}

export async function readBoundSource(node,contract,read){
 const urls=readSourceUrls(contract,node.readUrl);
 const next=node.investigation?.nextReadUrl;
 const index=next&&urls.includes(next)?urls.indexOf(next):0;
 const url=urls[index],result=await read(url);
 if(result.status==='succeeded'&&result.artifacts?.some(file=>completeReading(file,[url]))){
  return {...result,investigation:{readUrl:url},summary:index?'已从指定备用链接读取正文：'+url:result.summary};
 }
 const reason=result.status==='succeeded'?'缺少可核对的完整正文':result.summary;
 const failure={status:'needs_input',summary:url+' — '+reason,missing:[url+' — '+reason],artifacts:[],
  failureKind:result.failureKind||'invalid_result',investigation:{readUrl:url}};
 if(['unavailable','transient'].includes(result.failureKind)&&index+1<urls.length){
  failure.nextReadSource=urls[index+1];
  failure.investigation.nextReadUrl=failure.nextReadSource;
  failure.summary+='。下一次读取指定备用链接：'+failure.nextReadSource;
 }
 return failure;
}
