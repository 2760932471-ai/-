// Regenerate the read-only presentation using a throwaway platform. All
// external adapters are replaced only here, never in the running workbench.
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readBusinessTable} from '../public/business-csv.js';
import {period} from './fixtures/muyaju/data.mjs';
import {simulateGrowth} from './fixtures/muyaju/growth.mjs';
import {simulateSelection} from './fixtures/muyaju/run.mjs';
import {scenarios,checkScenario,verifyDemo,matchSources} from './fixtures/muyaju/verify.mjs';
import {renderReport} from './fixtures/muyaju/report.mjs';

function reading(files,name,label,match){
 const source=files.find(f=>f.name.includes(label));
 const row=source&&readBusinessTable(source.csv).rows.find(match);
 return row?{name,value:row[1]+' · '+row[4]+' '+row[5],range:row[2]}:{name,value:'未提供成交表',range:'无对应记录'};
}
export async function demoReport(){
 let sample,counts;
 const checks=[];
 for(const scene of scenarios){
  const root=await mkdtemp(join(tmpdir(),'muyaju-rehearsal-'));
  try{
   const result=await simulateSelection(root,{...scene.params,images:!sample});
   const {files}=result;
   const o=checkScenario(result,scene);
   if(!sample){
    sample=result;
    counts=verifyDemo(result);
   }else matchSources(result);
   const review=result.goal.flow.supervision.verdict;
   checks.push({name:scene.name,note:scene.note,decision:o.decision,review:review.reason,
    state:review.state,answer:review.responses[0]?.resolution,stopReason:review.stopReason,
    reason:o.crossChecks[0]?.text||'缺少同款成交数据，暂时不能核实。',readings:[
     reading(files,'达摩盘','热销新品',r=>r[1]==='A17'&&r[2]===period),
     reading(files,'生意参谋','商品成交',r=>r[1]!=='B26')]});
   console.log('  ✓ '+scene.name+' · '+({advance:'交采购核实',verify:'补证',hold:'暂缓'})[o.decision]);
  }finally{await rm(root,{recursive:true,force:true});}
 }
 console.log('已核对 '+counts.items+' 条结论、'+counts.references+' 处引用，去重后 '+counts.distinct+' 条记录。');
 const workspace=await mkdtemp(join(tmpdir(),'muyaju-roles-'));
 try{
  const {exhibit}=await simulateGrowth(workspace);
  console.log('  ✓ 新岗位与方法复核上架、复用、缺证据保留缺口、观察后立项');
  return renderReport(sample,checks,counts,exhibit);
 }finally{await rm(workspace,{recursive:true,force:true});}
}
const {html}=await demoReport();
const dir=new URL('../deliverables/',import.meta.url);
await mkdir(dir,{recursive:true});
await writeFile(new URL('muyaju-selection-demo.html',dir),html);
console.log('已生成离线演示 deliverables/muyaju-selection-demo.html，全部使用模拟数据。');
