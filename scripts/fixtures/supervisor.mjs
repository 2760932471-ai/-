// Local CLI regression check only. The Node server sees no external responses
// except these synthetic model drafts and a blank public 1688 listing.
import dns from 'node:dns/promises';
import {syncBuiltinESMExports} from 'node:module';
import {basicFlow} from '../../src/taskflows/planner.js';
dns.lookup=async host=>{
 if(host==='api.openai.com')return [{address:'8.8.8.8',family:4}];
 throw Error('External DNS disabled in supervisor check');
};
syncBuiltinESMExports();
globalThis.fetch=async(url,options)=>{
 const {hostname,pathname}=new URL(url);
 if(hostname==='s.1688.com')return new Response('<main></main>');
 if(hostname!=='api.openai.com'||pathname!=='/v1/chat/completions')return new Response('unavailable',{status:404});
 const {model,messages}=JSON.parse(options.body);
 if(model!=='gpt-6.3-astra')throw Error('Unexpected model in supervisor check');
 const input=messages.length>1?JSON.parse(messages.at(-1).content):{};
 let answer=input.request==='test_model_connection'?{ok:true}:{};
 if(input.templates)answer=basicFlow({text:input.goal});
 if(input.phase==='sourcing_study_design')answer={
  options:[{query:'抽拉水龙头',risk:'抽拉管回收空间受限'},{query:'恒温水龙头',risk:'冷热水接口可能不匹配'}],
  test:'核对两个款式在同一渠道和期间的成交表现，若安装条件受限则改选。'
 };
 if(input.phase==='sourcing_offer_review'){
  const [a,b]=input.candidates;
  answer={sku:a.sku,against:b.sku,metric:'price',values:[a.price,b.price],focus:'detail'};
 }
 return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
};
