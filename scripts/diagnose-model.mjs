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
 const target=process.argv[2]||'gpt-6.3-astra';
 const matches=data.models.filter(m=>m.provider==='api'&&m.enabled!==false&&(m.model===target||m.id===target));
 if(matches.length!==1){
  console.error('当前目录下没有唯一匹配的 API 模型。请在工作台的模型配置页点「总控联调」。');
  return false;
 }
 const model=matches[0];
 validateModel(model);
 console.log('总控 v'+supervisorVersion+' · '+model.model+' · '+new URL(model.endpoint).hostname+' · 单次超时 '+modelTimeout(model)/1000+' 秒');
 console.log('固定示例，仅调用对话模型，可能产生费用。不会启动任务、访问 1688 或出图。');
 const result=await diagnoseModel(model,{progress:async row=>{
  if(row.status==='running')console.log(row.startedAt+' '+row.phase+'…');
  else console.log((row.failure?'未通过':'通过')+' · '+modelCallDetail(row,{verbose:true}));
 }});
 console.log(result.summary.split('\n')[0]);
 return result.status==='succeeded';
}
try{if(!await main())process.exitCode=1;}
catch{console.error('无法读取工作台配置或执行联调。请确认 DATA_DIR 和模型配置，或从工作台模型页运行。');process.exitCode=1;}
