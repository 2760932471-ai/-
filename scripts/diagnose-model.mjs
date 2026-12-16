import '../src/environment.js';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {diagnoseModel} from '../src/workforce/model-diagnostic.js';
import {modelTimeout,validateModel} from '../src/workforce/model.js';
import {modelCallDetail,supervisorVersion} from '../public/deliberation.js';

async function main(){
 const dir=process.env.DATA_DIR||fileURLToPath(new URL('../.data',import.meta.url));
 const data=JSON.parse(await readFile(path.join(dir,'platform.json'),'utf8'));
 const args=process.argv.slice(2);
 const studyOnly=args.includes('--study');
 const dispatch=args.includes('--dispatch');
 if(dispatch&&studyOnly){
  console.error('请分开运行分工联调与调查设计联调。');
  return false;
 }
 const requested=args.filter(arg=>arg!=='--study'&&arg!=='--dispatch');
 if(dispatch&&requested.length!==1){
  console.error('请指定要测试的模型，例如 npm run diagnose:model -- --dispatch MODEL_ID。');
  return false;
 }
 const target=requested[0]||'gpt-6.3-astra';
 const matches=data.models.filter(m=>m.provider==='api'&&m.enabled!==false&&(m.model===target||m.id===target));
 if(matches.length!==1){
  console.error('当前目录下没有唯一匹配的 API 模型。请在工作台的模型配置页点「总控联调」。');
  return false;
 }
 const model=matches[0];
 validateModel(model);
 console.log('总控 v'+supervisorVersion+' · '+model.model+' · '+new URL(model.endpoint).hostname+' · 单次超时 '+modelTimeout(model)/1000+' 秒');
 if(dispatch){
  console.log('使用三条模拟任务核验岗位分工，可能产生模型费用。不会访问商家网站、创建任务或使用已有业务资料。');
  const {diagnoseDispatch}=await import('./diagnose-dispatch.mjs');
  const result=await diagnoseDispatch(model,{progress:row=>console.log((row.passed?'通过':'未通过')+' · '+row.label+' · '+row.outcome+' · '+row.calls+' 次调用')});
  return result.passed;
 }
 console.log((studyOnly?'仅复测调查设计。':'固定示例。')+'方案未通过字段核验时最多修正一次，可能产生模型费用。不会启动任务、访问 1688 或出图。');
 const result=await diagnoseModel(model,{studyOnly,progress:async row=>{
  if(row.status==='running')console.log(row.startedAt+' '+row.phase+'…');
  else console.log((row.revisable?'首轮未采纳':row.failure?'未通过':'通过')+' · '+modelCallDetail(row,{verbose:true}));
 }});
 console.log(result.summary.split('\n')[0]);
 return result.status==='succeeded';
}
try{if(!await main())process.exitCode=1;}
catch{console.error('无法读取工作台配置或执行联调。请确认 DATA_DIR 和模型配置，或从工作台模型页运行。');process.exitCode=1;}
