import {randomUUID} from 'node:crypto';
import {flowTemplates} from './taskflows/catalog.js';
import {validateFlow} from './taskflows/planner.js';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};

export function createFlowTemplateManager({getData,transaction,capabilityDefinitions=()=>[]}){
 return {save:(id,input)=>transaction(data=>{
  if(!input||typeof input!=='object')fail('请填写任务流内容');
  if(id&&flowTemplates.some(t=>t.id===id))fail('内置任务流请复制后编辑',409);
  data.flowTemplates??=[];
  const old=id?data.flowTemplates.find(t=>t.id===id):null;
  if(id&&!old)fail('任务流不存在',404);
  if(old&&input.revision!==(old.revision||1))fail('任务流已更新，请重新打开后编辑',409);
  const description=typeof input.description==='string'?input.description.trim():'';
  if(description.length>2000)fail('说明最多 2000 字');
  const plan=validateFlow({name:input.name,rationale:description||'用户创建的可复用任务流',nodes:input.nodes},
   {maxNodes:getData().flowSettings?.maxNodes||12,capabilityDefinitions:capabilityDefinitions()});
  const now=new Date().toISOString();
  const template={...old,...plan,id:old?.id||'template_'+randomUUID(),description,
   revision:(old?.revision||0)+1,createdAt:old?.createdAt||now,updatedAt:now,builtin:false};
  if(old)data.flowTemplates[data.flowTemplates.indexOf(old)]=template;
  else data.flowTemplates.push(template);
  return template;
 })};
}
