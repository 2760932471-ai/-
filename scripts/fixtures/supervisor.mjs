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
 if(!['gpt-6.3-astra','gpt-6.2-sol'].includes(model))throw Error('Unexpected model in supervisor check');
 const input=messages.length>1?JSON.parse(messages.at(-1).content):{};
 let answer=input.request==='test_model_connection'?{ok:true}:{};
 if(input.templates)answer=basicFlow({text:input.goal});
 if(input.phase==='sourcing_study_design')answer={
  options:[{query:'抽拉水龙头',risk:'抽拉管回收空间受限'},{query:'恒温水龙头',risk:'冷热水接口可能不匹配'}],
  test:'核对两个款式在同一渠道和期间的成交表现，若安装条件受限则改选。'
 };
 if(input.phase==='sourcing_study_design'&&input.category==='杯子'){
  if(model!=='gpt-6.2-sol')throw Error('Expected routine design to use Sol');
  answer={strategy:'sample',reason:'冬季通勤先测试保温和防漏。',preferred:'杯子 不锈钢真空保温杯',
   options:[{query:'杯子 不锈钢真空保温杯',reason:'适合冬季通勤。',risk:'杯盖密封需要验证。'},
    {query:'杯子 陶瓷马克杯',reason:'适合办公室。',risk:'运输容易破损。'}],
   checks:[],test:'先拿两件样品，倒置漏水就改选。'};
 }
 if(input.phase==='sourcing_study_design'&&input.openCategory){
  answer.options[0].reason='方便冲洗水槽角落。';
  if(process.env.FIXTURE_REVISE_STUDY==='1'){
   if(!input.correction)delete answer.test;
   else if(input.correction.includes('test 缺失'))answer.test='先拿2件样品，若抽拉管无法正常回收则换款。';
   else throw Error('Expected a specific test field correction');
  }
 }
 if(input.phase==='sourcing_offer_review'){
  const [a,b]=input.candidates;
  answer={sku:a.sku,against:b.sku,metric:'price',values:[a.price,b.price],focus:'detail'};
 }
 return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
};
