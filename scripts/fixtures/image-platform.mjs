// Explicit browser-test preload only. npm start never loads this module.
import dns from 'node:dns/promises';import {syncBuiltinESMExports} from 'node:module';
const lookup=dns.lookup;dns.lookup=async(host,options)=>host==='api.openai.com'?[{address:'8.8.8.8',family:4}]:lookup(host,options);syncBuiltinESMExports();
const request=globalThis.fetch;
globalThis.fetch=async(url,options)=>{if(new URL(url).hostname!=='api.openai.com')return request(url,options);if(new URL(url).pathname==='/v1/models'&&!options.body)return Response.json({data:[{id:'gpt-image-2.6-flare'},{id:'gpt-image-2.6-sunburst'}]});const p=JSON.parse(options.body);
 if(new URL(url).pathname==='/v1/chat/completions'){
  if(p.model!=='gpt-6.3-astra')throw Error('unexpected model');
  const input=p.messages.length>1?JSON.parse(p.messages.at(-1).content):{};
  const answer=input.request==='test_model_connection'?{ok:true}:input.phase==='compose_method'?{
   name:'试销记录复核',criteria:[{id:'repeat',question:'候选商品在本季是否有复购？',test:'按商品核对试销台账的复购订单'}],
   operations:[{id:'probe',capability:'evidence.collect',objective:'读取试销记录',query:'试销台账',satisfies:['repeat']}]
  }:input.goal?{name:'本季选品分析',rationale:'核对当季需求和小批量试销数据',nodes:[
   {id:'evidence',title:'核对资料',objective:'核对已有资料',acceptance:'保留来源',capability:'evidence.collect',dependsOn:[]},
   {id:'analysis',title:'分析方向',objective:'分析本季试销方向',acceptance:'提供有来源的结论',capability:'analysis.reason',dependsOn:['evidence']},
   {id:'summary',title:'汇总',objective:'核验分析结果',acceptance:'实际交付可检查',capability:'result.compile',dependsOn:['analysis']}
  ]}:{};
  return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
 }
 if(p.prompt.includes('服务拒绝测试'))return new Response('{}',{status:403});return Response.json({data:[{b64_json:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII='}]});};
